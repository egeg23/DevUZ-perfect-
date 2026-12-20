import { salesChat } from "@/lib/admin/office-bot";
import { currentOffice, withOffice } from "@/lib/admin/office-context";
import {
  ACTIVE_MINUTES,
  NIGHT_HEADING,
  STREAK_OUT,
  benchedNotice,
  benchedSelfNotice,
  capsShare,
  latest,
  missStreak,
  OFFER_MINUTES,
  OPEN_HEADING,
  QUEUE_ROLES,
  LOST_WINDOW_HOURS,
  activeNow,
  heldHeading,
  isLostCard,
  isWorkingHours as workingHours,
  lostHeading,
  missedNotice,
  offerHeading,
  pickNext,
  watchHeading,
  withinShare,
  type Candidate,
  type Offer,
  type Share,
} from "@/lib/admin/lead-queue";
import type { Role } from "@/lib/admin/roles";
import { wants } from "@/lib/admin/notify-prefs";
import {
  LEAD_KIND_TITLE,
  leadKindOf,
  nobodyWantsNotice,
  withFallback,
  type LeadKind,
} from "@/lib/admin/lead-kinds";
import { officeDay, officeMessageWindow, officeMidnight } from "@/lib/admin/office-time";
import { salesRecipients } from "@/lib/qualify/brief";
import { noticesOf } from "@/lib/qualify/notices";
import type { LeadOrigin } from "@/lib/qualify/origin";
import { editLeadCards, esc, sendLead, sendMessage, telegramReachable } from "@/lib/qualify/telegram";
import type { ScoredLead } from "@/lib/qualify/types";
import { serviceClient } from "@/lib/supabase";

/**
 * Очередь на тёплые лиды — то, что ходит в базу и в Telegram.
 *
 * Правила живут в `lib/admin/lead-queue.ts`, здесь — только их исполнение:
 * кому предложить, кому что написать, что закрыть.
 */

async function queueClock() {
  const office = await currentOffice();
  return {
    office,
    messageWindow: (date: Date) => officeMessageWindow(date, office),
    isWorkingHours: (date: Date) => workingHours(date, office),
  };
}

type Person = {
  id: string;
  name: string;
  /** Имя из «Команды» — для строки руководителям. */
  display: string;
  chat: string | null;
  role: string;
  /** Галочка «Новые заявки по очереди» (lib/admin/notify-prefs.ts). Снята — из очереди выходит. */
  queue: boolean;
  /** Все снятые галочки — для видов лидов (lib/admin/lead-kinds.ts). */
  off: string[] | null;
};

type Queue = {
  people: Person[];
  candidates: Candidate[];
  /** Вид лида не выбрал никто в очереди — лид идёт всем, как раньше. */
  fallback: boolean;
};

/**
 * Кто стоит в очереди — с тем, сколько у кого за месяц.
 *
 * С видом лида — только те, кто его не снял («Какие лиды присылать»):
 * предлагать тендер тому, кто тендеры не берёт, значит держать лид полчаса
 * впустую. Без вида (равная доля ночью) — все, как раньше: доля считается
 * по всей очереди, иначе снятая галочка поднимала бы человеку потолок.
 */
async function queueCandidates(now: Date, kind?: LeadKind | null): Promise<Queue> {
  const db = serviceClient();
  if (!db) return { people: [], candidates: [], fallback: false };

  const { data: staff } = await db
    .from("staff")
    .select("id, display_name, username, telegram_user_id, role, notify_off")
    .eq("is_active", true)
    .in("role", [...QUEUE_ROLES]);

  const people: Person[] = ((staff as Record<string, unknown>[] | null) ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.username ? `@${row.username}` : row.display_name ?? "—"),
    display: String(row.display_name ?? row.username ?? "—"),
    chat: typeof row.telegram_user_id === "number" ? String(row.telegram_user_id) : null,
    role: String(row.role),
    queue: wants(row.notify_off as string[] | null, "queue"),
    off: (row.notify_off as string[] | null) ?? null,
  }));
  if (!people.length) return { people, candidates: [], fallback: false };

  const ids = people.map((p) => p.id);
  const office = await currentOffice();
  const day = officeDay(now, office);
  const since = officeMidnight(day.slice(0, 7) + "-01", office).toISOString();
  const dayFrom = officeMidnight(day, office).toISOString();
  const activeFrom = new Date(now.getTime() - ACTIVE_MINUTES * 60_000).toISOString();

  const [
    { data: taken },
    { data: missed },
    { data: recent },
    { data: today },
    { data: presence },
    { data: views },
    { data: acts },
    { data: seen },
  ] = await Promise.all([
    // В Польше чтение аудита закрыто: учитываем текущие назначения за
    // месяц, включая ночные лиды без персонального предложения.
    office === "pl"
      ? db.from("leads").select("assigned_staff_id").in("assigned_staff_id", ids).gte("assigned_at", since).limit(5000)
      : db
      .from("audit_events")
      .select("actor_staff_id")
      .eq("action", "lead.taken")
      .in("actor_staff_id", ids)
      .gte("created_at", since)
      .limit(5000),
    db
      .from("lead_offers")
      .select("staff_id")
      .eq("outcome", "expired")
      .in("staff_id", ids)
      .gte("closed_at", since)
      .limit(5000),
    db
      .from("lead_offers")
      .select("staff_id, offered_at")
      .in("staff_id", ids)
      .order("offered_at", { ascending: false })
      .limit(500),
    // Сегодняшние предложения — для «трёх сгоревших подряд».
    db
      .from("lead_offers")
      .select("staff_id, outcome, offered_at")
      .in("staff_id", ids)
      .gte("offered_at", dayFrom)
      .order("offered_at", { ascending: true })
      .limit(1000),
    // На месте ли: панель (минуты и просмотры), журнал, нажатия в боте.
    db.from("panel_presence").select("staff_id, last_at").eq("day", day).in("staff_id", ids),
    db.from("panel_usage").select("staff_id, last_at").eq("day", day).in("staff_id", ids),
    office === "pl" ? { data: [] } : db
      .from("audit_events")
      .select("actor_staff_id, created_at")
      .in("actor_staff_id", ids)
      .gte("created_at", activeFrom)
      .limit(1000),
    db.from("staff").select("id, bot_seen_at").in("id", ids),
  ]);

  const count = (rows: unknown, key: string) => {
    const out = new Map<string, number>();
    for (const row of (rows as Record<string, unknown>[] | null) ?? []) {
      const id = String(row[key]);
      out.set(id, (out.get(id) ?? 0) + 1);
    }
    return out;
  };
  const takenBy = count(taken, office === "pl" ? "assigned_staff_id" : "actor_staff_id");
  const missedBy = count(missed, "staff_id");
  const lastBy = new Map<string, string>();
  for (const row of (recent as { staff_id: string; offered_at: string }[] | null) ?? []) {
    if (!lastBy.has(row.staff_id)) lastBy.set(row.staff_id, row.offered_at);
  }

  const outcomesBy = new Map<string, (string | null)[]>();
  for (const row of (today as { staff_id: string; outcome: string | null }[] | null) ?? []) {
    outcomesBy.set(row.staff_id, [...(outcomesBy.get(row.staff_id) ?? []), row.outcome]);
  }
  const activeBy = new Map<string, string | null>();
  const mark = (id: unknown, at: unknown) => {
    if (typeof at !== "string") return;
    activeBy.set(String(id), latest(activeBy.get(String(id)), at));
  };
  for (const r of (presence as Record<string, unknown>[] | null) ?? []) mark(r.staff_id, r.last_at);
  for (const r of (views as Record<string, unknown>[] | null) ?? []) mark(r.staff_id, r.last_at);
  for (const r of (acts as Record<string, unknown>[] | null) ?? []) mark(r.actor_staff_id, r.created_at);
  for (const r of (seen as Record<string, unknown>[] | null) ?? []) mark(r.id, r.bot_seen_at);

  // Без Telegram человеку не сообщить, что лид его, — и полчаса лид
  // простоял бы у того, кто о нём не знает. Снятая галочка «Новые
  // заявки по очереди» — то же самое по доброй воле: предлагать лид
  // тому, кому о нём не напишут, значит держать его полчаса впустую.
  const inQueue = people.filter((p) => p.chat && p.queue);
  const picked = withFallback(inQueue, (p) => p.off, kind);
  return {
    people,
    fallback: picked.fallback,
    candidates: picked.people
      .map((p) => ({
        id: p.id,
        taken: takenBy.get(p.id) ?? 0,
        missed: missedBy.get(p.id) ?? 0,
        lastOfferAt: lastBy.get(p.id) ?? null,
        activeAt: activeBy.get(p.id) ?? null,
        streak: missStreak(outcomesBy.get(p.id) ?? []),
      })),
  };
}

type OfferRow = Offer & { id: string };

export async function offersOf(leadId: string): Promise<OfferRow[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data } = await db
    .from("lead_offers")
    .select("id, staff_id, expires_at, outcome")
    .eq("lead_id", leadId)
    .order("offered_at", { ascending: true });
  return ((data as Record<string, unknown>[] | null) ?? []).map((row) => ({
    id: String(row.id),
    staffId: String(row.staff_id),
    expiresAt: String(row.expires_at),
    outcome: (row.outcome as string | null) ?? null,
  }));
}

/** Состояние очереди по лиду — то, по чему решается, можно ли его взять. */
export async function queueState(
  leadId: string,
): Promise<{ offers: OfferRow[]; openedAt: string | null; fairShare: boolean }> {
  const db = serviceClient();
  if (!db) return { offers: [], openedAt: null, fairShare: false };
  const [offers, { data: lead }] = await Promise.all([
    offersOf(leadId),
    db.from("leads").select("queue_opened_at, fair_share").eq("id", leadId).maybeSingle(),
  ]);
  return {
    offers,
    openedAt: (lead?.queue_opened_at as string | null) ?? null,
    fairShare: lead?.fair_share === true,
  };
}

/**
 * Сколько взято за месяц — для потолка равной доли у ночного лида.
 *
 * Считают те же люди, что стоят в очереди: делить поровну между теми, кому
 * лид вообще может достаться, а не между всеми, кто есть в «Сотрудниках».
 */
export async function shareOf(staffId: string, now: Date = new Date()): Promise<Share> {
  const { candidates } = await queueCandidates(now);
  const total = candidates.reduce((sum, c) => sum + c.taken, 0);
  const people = candidates.length;
  return {
    mine: candidates.find((c) => c.id === staffId)?.taken ?? 0,
    total,
    people,
    // Есть ли кому уступить прямо сейчас: на месте и со своей долей не взятой.
    othersAwake: candidates.filter(
      (c) => c.id !== staffId && activeNow(c.activeAt, now) && withinShare({ mine: c.taken, total, people }),
    ).length,
  };
}

/**
 * Счёт равной доли для ночного лида — или null, если потолка у человека нет:
 * владелец или «Без лимита лидов» (capsShare). База не ответила про отметку —
 * потолок как раньше.
 */
export async function nightShareFor(staff: { id: string; role: Role }, now: Date = new Date()): Promise<Share | null> {
  if (staff.role === "admin") return null;
  const db = serviceClient();
  const { data } = db ? await db.from("staff").select("lead_unlimited").eq("id", staff.id).maybeSingle() : { data: null };
  if (!capsShare({ role: staff.role, lead_unlimited: data?.lead_unlimited === true })) return null;
  return shareOf(staff.id, now);
}

/**
 * Открыть лид по равной доле: он пришёл или его полчаса вышли в нерабочее
 * время.
 *
 * Карточка уходит сразу всем в очереди. Флаг остаётся у лида и утром: лид,
 * пришедший в 23:00 и не взятый до девяти, очередь не проходил, и начинать её
 * задним числом значило бы снова держать его полчаса у каждого.
 */
async function openNight(card: Card, now: Date): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const kind = await kindOfCard(card);
  await db
    .from("leads")
    .update({ fair_share: true, queue_opened_at: now.toISOString() })
    .eq("id", card.leadId);
  await sendLead(card.lead, card.leadId, card.requestNo, {
    to: await salesRecipients(kind),
    heading: withExtra(NIGHT_HEADING, card.heading),
    origin: card.origin,
  });
}

/** Смотрящие со стороны: чат продаж и владелец. Им карточка идёт всегда. */
async function watchers(): Promise<string[]> {
  const db = serviceClient();
  const out = new Set<string>();
  const sales = await salesChat();
  if (sales) out.add(sales);
  if (!db) return [...out];
  const { data } = await db
    .from("staff")
    .select("telegram_user_id, notify_off")
    .eq("is_active", true)
    .eq("role", "admin");
  for (const row of (data as { telegram_user_id: number | null; notify_off: string[] | null }[] | null) ?? []) {
    // Копии — для контроля, и владелец вправе от них отказаться.
    if (typeof row.telegram_user_id === "number" && wants(row.notify_off, "watch")) {
      out.add(String(row.telegram_user_id));
    }
  }
  return [...out];
}

/**
 * Предложить лид одному человеку.
 *
 * Карточка уходит ему — со сроком — и смотрящим со стороны, с пометкой, у
 * кого лид. Остальным в очереди не уходит ничего: показывать лид, который
 * взять нельзя, значит звать к спору, а не к работе.
 */
async function offerTo(
  person: Person,
  card: Card,
  now: Date,
  alsoWatchers: boolean,
): Promise<boolean> {
  const db = serviceClient();
  if (!db || !person.chat) return false;

  const office = await currentOffice();
  const until = new Date(now.getTime() + OFFER_MINUTES * 60_000).toISOString();
  const { error } = await db
    .from("lead_offers")
    .insert({ lead_id: card.leadId, staff_id: person.id, offered_at: now.toISOString(), expires_at: until });
  // Отказ уникального индекса — это второй проход свипа, успевший раньше:
  // лид уже предложен, и дублировать его некому.
  if (error) {
    console.error("очередь: не выдал предложение", error.message);
    return false;
  }

  // Доставка вторична: предложение уже есть, и если карточка не дошла —
  // заблокировал бота, сеть, — через полчаса лид сам уйдёт следующему.
  await sendLead(card.lead, card.leadId, card.requestNo, {
    to: [person.chat],
    heading: withExtra(offerHeading(until, office), card.heading),
    origin: card.origin,
  });

  if (alsoWatchers) {
    const others = (await watchers()).filter((chat) => chat !== person.chat);
    if (others.length) {
      await sendLead(card.lead, card.leadId, card.requestNo, {
        to: others,
        heading: withExtra(watchHeading(person.name, until, office), card.heading),
        origin: card.origin,
      });
    }
  }
  return true;
}

/** Шапка очереди поверх своей шапки лида — например, суммы заказа с витрины. */
function withExtra(queue: string, extra: string | undefined): string {
  return extra ? `${queue}\n\n${extra}` : queue;
}

type Card = {
  leadId: string;
  lead: ScoredLead;
  requestNo: string | undefined;
  origin: LeadOrigin & { at?: string | number | Date };
  /** Своя шапка лида, если есть: сумма заказа с витрины и кому он адресован. */
  heading?: string;
  /** Вид лида (lib/admin/lead-kinds.ts). Нет — узнаётся по лиду в базе. */
  kind?: LeadKind;
};

// Владелец видит оба офиса, но очередь и сообщения руководителям
// определяет офис самого лида. Для неизвестной записи рассылки нет.
async function inLeadOffice(leadId: string, run: () => Promise<boolean>): Promise<boolean> {
  if ((await currentOffice()) !== "all") return run();
  if (!leadId || leadId === "unsaved") return withOffice("uz_ge", run);
  const db = serviceClient();
  if (!db) return false;
  const { data, error } = await db.from("leads").select("office").eq("id", leadId).maybeSingle();
  if (error || (data?.office !== "uz_ge" && data?.office !== "pl")) return false;
  return withOffice(data.office, run);
}

/**
 * Вид лида. Партнёра привязывают после записи лида (attributeAndNotify), а
 * карточку собирают до — поэтому по базе, а не только по карточке.
 */
async function kindOfCard(card: Card): Promise<LeadKind> {
  if (card.kind) return card.kind;
  const fromCard = leadKindOf({ source: card.origin.source, niche: card.lead.niche, notes: card.lead.notes });
  const db = serviceClient();
  if (!db || !card.leadId || card.leadId === "unsaved") return fromCard;
  const { data } = await db
    .from("leads")
    .select("source, niche, notes, partner_id, partner_pin")
    .eq("id", card.leadId)
    .maybeSingle();
  if (!data) return fromCard;
  card.kind = leadKindOf({
    source: (data.source as string | null) ?? card.origin.source,
    niche: data.niche as string | null,
    notes: data.notes as string | null,
    partnerId: data.partner_id as string | null,
    partnerPin: data.partner_pin as boolean | null,
  });
  return card.kind;
}

/**
 * Вид лида не выбрал никто — лид ушёл всем; руководителям и владельцу
 * («Отчёты») строка, один раз на лид (team_news_sent).
 */
async function noteNobodyWants(card: Card, kind: LeadKind): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const key = `lead-kind-nobody:${card.leadId}`;
  const { data: readers } = await db
    .from("staff")
    .select("id, telegram_user_id, notify_off")
    .eq("is_active", true)
    .in("role", ["admin", "head"]);
  const label = esc(String(card.lead.company || card.lead.contact_name || card.requestNo || "без имени"));
  for (const r of readers ?? []) {
    if (!Number(r.telegram_user_id) || !wants(r.notify_off as string[] | null, "reports")) continue;
    const { data: claimed } = await db
      .from("team_news_sent")
      .upsert({ news_id: key, staff_id: r.id }, { onConflict: "news_id,staff_id", ignoreDuplicates: true })
      .select("staff_id");
    if (!claimed?.length) continue;
    if (!(await sendMessage(Number(r.telegram_user_id), nobodyWantsNotice(LEAD_KIND_TITLE[kind].title.ru, label)))) {
      await db.from("team_news_sent").delete().eq("news_id", key).eq("staff_id", r.id);
    }
  }
}

/**
 * Запустить очередь по новому лиду.
 *
 * Возвращает `true`, если очередь взяла лид на себя: предложение выдано, и
 * дальше лид поведёт свип. `false` — очередь вести некому (в команде никого,
 * у кого есть Telegram) или негде (лид не записался в базу), и тогда
 * вызывающий рассылает карточку всем, как раньше. Лид без очереди лучше
 * лида, который никто не увидел.
 */
export async function startQueue(card: Card, now: Date = new Date()): Promise<boolean> {
  return inLeadOffice(card.leadId, () => startOfficeQueue(card, now));
}

async function startOfficeQueue(card: Card, now: Date): Promise<boolean> {
  if (!card.leadId || card.leadId === "unsaved") return false;

  const { messageWindow, isWorkingHours } = await queueClock();
  // С 21:00 до 08:00 карточек нет никому: лид ждёт утра. Отметка
  // queue_opened_at — чтобы утром его дослал redeliverLostCards (карточек у
  // лида нет — значит «не дошла»), уже по дневной очереди и с шапкой
  // «пришёл ночью» (владелец, 23.10.2026: «ночью уведомления не уходят»).
  if (!messageWindow(now)) {
    const db = serviceClient();
    if (!db) return false;
    await db.from("leads").update({ queue_opened_at: now.toISOString(), fair_share: false }).eq("id", card.leadId);
    return true;
  }

  // Ночью — сразу всем, с потолком равной доли. Предлагать по очереди
  // некому: полчаса у каждого спящего — это часы, за которые клиент уйдёт.
  if (!isWorkingHours(now)) {
    await openNight(card, now);
    return true;
  }

  const kind = await kindOfCard(card);
  const { people, candidates, fallback } = await queueCandidates(now, kind);
  const first = pickNext(candidates, new Set(), now);
  const person = first ? people.find((p) => p.id === first.id) : null;
  if (!person) return false;

  if (fallback) await noteNobodyWants(card, kind);
  return offerTo(person, card, now, true);
}

/**
 * Пустить лид по очереди заново — у него пропал ведущий.
 *
 * Для лидов отключённого сотрудника и для карточек, которые не дошли ни до
 * кого (redeliverLostCards). По тем же правилам, что новый лид:
 * днём — тому, у кого меньше, на полчаса; ночью — всем с потолком равной
 * доли. Иначе «лиды уволенного» стали бы тем самым входом, через который
 * ушлый менеджер забирает себе всё, — их разбирали бы, кто первый нажал.
 *
 * Прежние предложения закрываются, отметка «открыт всем» снимается: без
 * этого проверка взятия видела бы старое «открыт» и пускала бы любого.
 */
export async function requeueLead(leadId: string, heading: string, now: Date = new Date()): Promise<boolean> {
  return inLeadOffice(leadId, () => requeueInOffice(leadId, heading, now));
}

async function requeueInOffice(leadId: string, heading: string, now: Date): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;

  await db
    .from("lead_offers")
    .update({ outcome: "cancelled", closed_at: now.toISOString() })
    .eq("lead_id", leadId)
    .is("outcome", null);
  await db.from("leads").update({ queue_opened_at: null, fair_share: false }).eq("id", leadId);

  const card = await leadCard(leadId);
  if (!card) return false;
  if (await startQueue({ ...card, heading }, now)) return true;

  // Очередь вести некому — всем, как лид без очереди.
  await db.from("leads").update({ queue_opened_at: now.toISOString() }).eq("id", leadId);
  return sendLead(card.lead, card.leadId, card.requestNo, {
    to: await salesRecipients(card.kind),
    heading,
    origin: card.origin,
  });
}

/**
 * Дослать карточки, которые не дошли ни до кого (см. isLostCard).
 *
 * Лид пускается по очереди заново — по правилам текущего часа: днём тому,
 * у кого меньше, ночью всем с равной долей. Шапка говорит, что это досылка
 * и когда лид пришёл.
 *
 * Только когда Telegram отвечает: пока его нет, досылка не дойдёт так же,
 * как не дошла карточка, а днём каждая попытка выдавала бы новое
 * предложение в очереди.
 */
export async function redeliverLostCards(
  now: Date = new Date(),
): Promise<{ resent: string[]; errors: string[] }> {
  const report = { resent: [] as string[], errors: [] as string[] };
  const { office, messageWindow } = await queueClock();
  // Ночью не досылаем: ночной лид и потерянная карточка ждут 08:00.
  if (!messageWindow(now)) return report;
  const db = serviceClient();
  if (!db) return report;

  const since = new Date(now.getTime() - LOST_WINDOW_HOURS * 3_600_000).toISOString();
  const { data: leads, error } = await db
    .from("leads")
    .select("id, request_no, status, assigned_staff_id, queue_opened_at, created_at")
    .eq("status", "new")
    .is("assigned_staff_id", null)
    .not("queue_opened_at", "is", null)
    // Лид от партнёра досылают его собственные напоминания (lib/partners/
    // priority-lead.ts); очередь сняла бы с него «открыт всем».
    .neq("source", "partner")
    .gte("created_at", since);
  if (error) {
    report.errors.push(`не прочитал лиды: ${error.message}`);
    return report;
  }
  if (!leads?.length) return report;

  const { data: notices, error: noticeError } = await db
    .from("lead_notices")
    .select("lead_id")
    .in(
      "lead_id",
      leads.map((lead) => lead.id as string),
    );
  if (noticeError) {
    report.errors.push("не прочитал историю доставки карточек");
    return report;
  }
  const delivered = new Set(((notices as { lead_id: string }[] | null) ?? []).map((row) => row.lead_id));

  const lost = leads.filter((lead) =>
    isLostCard(
      {
        status: lead.status as string | null,
        assignedStaffId: lead.assigned_staff_id as string | null,
        queueOpenedAt: lead.queue_opened_at as string | null,
        createdAt: lead.created_at as string,
        notices: delivered.has(lead.id as string) ? 1 : 0,
      },
      now,
    ),
  );
  if (!lost.length || !(await telegramReachable())) return report;

  for (const lead of lost) {
    try {
      // Пустили в очередь ночью — карточку держали до утра, а не потеряли.
      const heldAtNight = !messageWindow(new Date(lead.queue_opened_at as string));
      const heading = heldAtNight ? heldHeading(lead.created_at as string, office) : lostHeading(lead.created_at as string, office);
      if (await requeueLead(lead.id as string, heading, now)) {
        report.resent.push((lead.request_no as string | null) ?? (lead.id as string));
        console.log(`очередь: дослал карточку ${lead.request_no ?? lead.id} — она не дошла ни до кого`);
      }
    } catch (err) {
      report.errors.push(`${lead.request_no ?? lead.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return report;
}

/** Карточка лида, собранная из базы — для того, кому очередь дошла позже, и для напоминаний о лиде от партнёра. */
export async function leadCard(leadId: string): Promise<(Card & { label: string; free: boolean }) | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("leads").select("*").eq("id", leadId).maybeSingle();
  if (!data) return null;
  const row = data as Record<string, unknown>;

  const lead = {
    contact_name: String(row.contact_name ?? ""),
    company: String(row.company ?? ""),
    contact_handle: String(row.contact_handle ?? ""),
    contact_kind: row.contact_kind,
    niche: String(row.niche ?? ""),
    niche_tier: row.niche_tier,
    expertise: row.expertise,
    services: (row.services as string[] | null) ?? [],
    budget: row.budget,
    authority: row.authority,
    need: row.need,
    timing: row.timing,
    intent: row.intent,
    summary: row.summary ?? {},
    notes: String(row.notes ?? ""),
    opening_line: String(row.opening_line ?? ""),
    already_told: (row.already_told as string[] | null) ?? [],
    avoid_asking: (row.avoid_asking as string[] | null) ?? [],
    score: Number(row.score ?? 0),
    grade: row.grade,
    breakdown: (row.breakdown as Record<string, number> | null) ?? {},
    priority: row.priority,
    locale: row.locale,
  } as ScoredLead;

  return {
    leadId,
    lead,
    requestNo: (row.request_no as string | null) ?? undefined,
    origin: {
      source: (row.source as string | null) ?? null,
      tgUsername: (row.tg_username as string | null) ?? null,
      entryPath: (row.entry_path as string | null) ?? null,
      entryRef: (row.entry_ref as string | null) ?? null,
      at: (row.created_at as string | null) ?? undefined,
    },
    label: String(row.company || row.contact_name || row.request_no || "без имени"),
    free: !row.assigned_staff_id && row.status === "new",
    kind: leadKindOf({
      source: row.source as string | null,
      niche: row.niche as string | null,
      notes: row.notes as string | null,
      partnerId: row.partner_id as string | null,
      partnerPin: row.partner_pin as boolean | null,
    }),
  };
}

export type AdvanceReport = { expired: number; offered: number; opened: number; errors: string[] };

/**
 * Передать дальше лиды, чьи полчаса вышли. Зовётся свипом каждые пять минут.
 *
 * Порядок внутри — не случайный. Сначала предложение закрывается условным
 * обновлением: два одновременных прохода свипа не передадут один лид дважды,
 * второй просто не найдёт, что закрывать. Потом тот, у кого вышло время,
 * узнаёт об этом — и кнопки под его карточкой гаснут, чтобы нажатие не
 * кончалось отказом. И только потом лид уходит следующему.
 */
export async function advanceQueues(now: Date = new Date()): Promise<AdvanceReport> {
  if ((await currentOffice()) !== "all") return advanceOfficeQueue(now);
  return advanceAllOfficeQueues(now);
}

// Только для общего таймера и запроса владельца. Сами запросы всегда с office.
export async function advanceAllOfficeQueues(
  now: Date,
  onError?: (office: "uz_ge" | "pl") => void,
): Promise<AdvanceReport> {
  const failed = (error: unknown) => ({ expired: 0, offered: 0, opened: 0, errors: [String(error)] });
  const uzGe = await withOffice("uz_ge", () => advanceOfficeQueue(now)).catch(failed);
  const pl = await withOffice("pl", () => advanceOfficeQueue(now)).catch(failed);
  if (uzGe.errors.length) onError?.("uz_ge");
  if (pl.errors.length) onError?.("pl");
  return {
    expired: uzGe.expired + pl.expired,
    offered: uzGe.offered + pl.offered,
    opened: uzGe.opened + pl.opened,
    errors: [...uzGe.errors, ...pl.errors],
  };
}

async function advanceOfficeQueue(now: Date): Promise<AdvanceReport> {
  const report: AdvanceReport = { expired: 0, offered: 0, opened: 0, errors: [] };
  const { messageWindow, isWorkingHours } = await queueClock();
  // Ночью очередь стоит: «время вышло» и «лид открыт всем» — утром.
  if (!messageWindow(now)) return report;
  const db = serviceClient();
  if (!db) return report;

  const { data: due, error } = await db
    .from("lead_offers")
    .select("id, lead_id, staff_id")
    .is("outcome", null)
    .lte("expires_at", now.toISOString())
    .limit(50);
  if (error) {
    report.errors.push("не прочитал очередь предложений");
    return report;
  }

  for (const offer of (due as { id: string; lead_id: string; staff_id: string }[] | null) ?? []) {
    try {
      const { data: closed } = await db
        .from("lead_offers")
        .update({ outcome: "expired", closed_at: now.toISOString() })
        .eq("id", offer.id)
        .is("outcome", null)
        .select("id")
        .maybeSingle();
      if (!closed) continue;
      report.expired += 1;

      const card = await leadCard(offer.lead_id);
      if (!card) continue;

      const { people, candidates } = await queueCandidates(now, card.kind);
      const missedBy = people.find((p) => p.id === offer.staff_id);

      // Лид успели взять иначе — владелец вне очереди, передача: дальше
      // вести нечего, а сообщать о «вышедшем времени» некому.
      if (!card.free) continue;

      if (missedBy?.chat) {
        await sendMessage(missedBy.chat, missedNotice(card.label));
        const mine = (await noticesOf(offer.lead_id)).filter((n) => n.chatId === missedBy.chat);
        await editLeadCards(mine, offer.lead_id, "⌛ Время вышло — лид у следующего");
      }

      // Третье сгоревшее подряд за день — человек выпал из очереди до
      // завтра: ему и руководителям по строке, каждому один раз.
      const streak = candidates.find((c) => c.id === offer.staff_id)?.streak ?? 0;
      if (missedBy && streak === STREAK_OUT) await noteBenched(missedBy, now);

      // Полчаса вышли уже вечером — следующему не передаём: он, скорее всего,
      // тоже не у телефона. Лид открывается всем по равной доле.
      if (!isWorkingHours(now)) {
        await openNight(card, now);
        report.opened += 1;
        continue;
      }

      const tried = new Set((await offersOf(offer.lead_id)).map((o) => o.staffId));
      const next = pickNext(candidates, tried, now);
      const person = next ? people.find((p) => p.id === next.id) : null;

      if (person && (await offerTo(person, card, now, false))) {
        report.offered += 1;
        continue;
      }

      // Круг пройден — или следующему выдать не вышло: база отказала на
      // записи предложения. Во втором случае лид остался бы в очереди без
      // действующего предложения, то есть его не смог бы взять никто, кроме
      // владельца. Открытый лид лучше запертого.
      //
      // Круг пройден: лид открыт всем. Карточка уходит каждому заново — старые
      // копии у тех, кто пропустил, уже с погашенными кнопками.
      await db.from("leads").update({ queue_opened_at: now.toISOString() }).eq("id", offer.lead_id);
      await sendLead(card.lead, card.leadId, card.requestNo, {
        to: await salesRecipients(card.kind),
        heading: OPEN_HEADING,
        origin: card.origin,
      });
      report.opened += 1;
    } catch (error) {
      report.errors.push(`${offer.lead_id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return report;
}

/**
 * Закрыть предложение после взятия.
 *
 * Взял тот, кому предложено, — taken. Взял владелец вне очереди — cancelled:
 * у того, кому лид был предложен, шанс не пропущен, а отнят, и в счёт
 * пропущенных ему это не пойдёт.
 */
export async function closeOfferAfterTake(leadId: string, staffId: string): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const { data: open } = await db
    .from("lead_offers")
    .select("id, staff_id")
    .eq("lead_id", leadId)
    .is("outcome", null)
    .maybeSingle();
  if (!open) return;
  await db
    .from("lead_offers")
    .update({ outcome: open.staff_id === staffId ? "taken" : "cancelled", closed_at: new Date().toISOString() })
    .eq("id", open.id)
    .is("outcome", null);
}

/**
 * Снять очередь с лида: его отпустили или вернули в новые.
 *
 * Такой лид открыт всем. Пускать его по кругу заново — значит снова полчаса
 * ждать каждого, кто его уже видел, ради лида, который однажды уже был в
 * работе.
 */
export async function openQueue(leadId: string): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const now = new Date().toISOString();
  await db
    .from("lead_offers")
    .update({ outcome: "cancelled", closed_at: now })
    .eq("lead_id", leadId)
    .is("outcome", null);
  await db.from("leads").update({ queue_opened_at: now }).eq("id", leadId);
}

/**
 * Разослать новый лид: через очередь, если её есть кому вести, иначе всем.
 *
 * Одна функция на все входы — разговор с ботом, форму на сайте, заказ с
 * витрины. Разные пути доставки для одного и того же лида — это ровно то,
 * через что «ушлый» менеджер и получал лиды раньше других: через вход, где
 * очереди почему-то не оказалось.
 */
export async function routeNewLead(
  card: Card & { fallback: readonly (string | number)[] },
): Promise<boolean> {
  return inLeadOffice(card.leadId, async () => {
    if (await startQueue(card)) return true;
    return sendLead(card.lead, card.leadId, card.requestNo, {
      to: await fallbackFor(card),
      heading: card.heading,
      origin: card.origin,
    });
  });
}

/**
 * Выпал из очереди за день (три сгоревших подряд) — сказать ему и
 * руководителям с владельцем (галочка «Отчёты»). Отметка — team_news_sent,
 * ключ «queue-bench:день:кто», по читателю: два прохода свипа не повторят.
 */
async function noteBenched(person: Person, now: Date): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const key = `queue-bench:${officeDay(now, await currentOffice())}:${person.id}`;
  const claim = async (staffId: string) => {
    const { data } = await db
      .from("team_news_sent")
      .upsert({ news_id: key, staff_id: staffId }, { onConflict: "news_id,staff_id", ignoreDuplicates: true })
      .select("staff_id");
    return Boolean(data?.length);
  };
  if (person.chat && (await claim(person.id))) await sendMessage(person.chat, benchedSelfNotice());

  const { data: readers } = await db
    .from("staff")
    .select("id, telegram_user_id, notify_off")
    .eq("is_active", true)
    .in("role", ["admin", "head"]);
  const name = esc(person.display);
  for (const r of readers ?? []) {
    if (r.id === person.id || !Number(r.telegram_user_id)) continue;
    if (!wants(r.notify_off as string[] | null, "reports")) continue;
    if (!(await claim(r.id as string))) continue;
    if (!(await sendMessage(Number(r.telegram_user_id), benchedNotice(name)))) {
      await db.from("team_news_sent").delete().eq("news_id", key).eq("staff_id", r.id);
    }
  }
}

/**
 * Нажатие кнопки в боте — метка «на месте» (staff.bot_seen_at). Не чаще раза
 * в минуту: кнопки жмут пачками, а точнее минуты очереди не нужно.
 */
export async function noteBotSeen(telegramId: number, now: Date = new Date()): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const minuteAgo = new Date(now.getTime() - 60_000).toISOString();
  await db
    .from("staff")
    .update({ bot_seen_at: now.toISOString() })
    .eq("telegram_user_id", telegramId)
    .eq("is_active", true)
    .or(`bot_seen_at.is.null,bot_seen_at.lt.${minuteAgo}`);
}

/**
 * Запасной список «всем» без очереди — тоже по видам лидов: снявшему вид
 * карточка не идёт. Не сотрудник (чат продаж) — остаётся. Сотрудника с этим
 * видом нет ни одного — список как был.
 */
async function fallbackFor(card: Card & { fallback: readonly (string | number)[] }): Promise<string[]> {
  const chats = card.fallback.map(String);
  const db = serviceClient();
  if (!db || !chats.length) return chats;
  const kind = await kindOfCard(card);
  const { data, error } = await db.from("staff").select("telegram_user_id, notify_off").eq("is_active", true);
  if (error || !data) return chats;
  const offBy = new Map<string, string[] | null>();
  for (const r of data) if (typeof r.telegram_user_id === "number") offBy.set(String(r.telegram_user_id), r.notify_off as string[] | null);
  const staffChats = chats.filter((c) => offBy.has(c));
  const kept = new Set(withFallback(staffChats, (c) => offBy.get(c), kind).people);
  return chats.filter((c) => !offBy.has(c) || kept.has(c));
}
