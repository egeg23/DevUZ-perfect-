import Anthropic from "@anthropic-ai/sdk";

import { record } from "@/lib/admin/audit";
import { opens } from "@/lib/admin/roles";
import { asInet } from "@/lib/net";
import { setStatus, type ActionSource } from "@/lib/admin/ownership";
import {
  CLOSE_TEXT,
  canClose,
  closesLead,
  isCloseReason,
  mayClose,
  maySkip,
  type CloseReason,
} from "@/lib/admin/touch-close";
import { todayInTashkent } from "@/lib/admin/pulse";
import {
  OUTREACH_SYSTEM,
  OUTREACH_TOOL,
  canContact,
  isStopError,
  messageProblems,
  notCheckedProblem,
  type MessageProblem,
  outreachPrompt,
  outreachFindings,
  outreachHooks,
  outreachProof,
  routeFor,
  type Reason,
  type Route,
  type RouteKind,
} from "@/lib/admin/outreach";
import { recordManualInbound, TALK_FRESH_MS } from "@/lib/admin/outreach-talk-store";
import type { Staff } from "@/lib/admin/session";
import { AUTOPILOT_SENDER } from "@/lib/admin/autopilot";
import type { Finding } from "@/lib/audit/checks";
import { contactsFrom, normalizePhone, type Contacts } from "@/lib/audit/contacts";
import { hostOf } from "@/lib/audit/pitch";
import { BATCH_CAP, auditDeep, type ProspectRow, type Walked } from "@/lib/audit/batch";
import { probe, recheck } from "@/lib/audit/fetch";
import { factCheck, type DroppedFinding } from "@/lib/audit/verify";
import { AUTO_PROTO, autoPrototype } from "@/lib/proto/auto";
import { markAutoSent } from "@/lib/proto/store";
import { WRITE_MYSELF_MAX, WRITE_MYSELF_NOTE, mayWriteMyself } from "@/lib/admin/write-myself";
import { checkFresh } from "@/lib/admin/check-fresh";
import { LETTER_TEXTS, letterProblems, renderLetter, theses } from "@/lib/admin/letter-texts";
import { chooseVariant } from "@/lib/admin/letter-texts-store";
import { translateLetter } from "@/lib/admin/letter-translate";
import type { HelloLang } from "@/lib/admin/hello-first";
import type { Reference } from "@/lib/audit/proof";
import { newRequestNo } from "@/lib/qualify/engine";
import {
  NOSITE_SYSTEM,
  NOSITE_TOOL,
  manualNoSiteDraft,
  nositeProblems,
  nositePrompt,
} from "@/lib/admin/outreach-nosite";
import { effortFor } from "@/lib/model-limits";
import { modelTrouble, modelTroubleSays } from "@/lib/model-trouble";
import type { TouchError, TouchFail } from "@/lib/admin/touch-errors";
import { serviceClient } from "@/lib/supabase";
import { anthropic } from "@/lib/model-road";

/**
 * Кто пишет касание: сотрудник — или автопрогон (lib/admin/autopilot.ts).
 *
 * У автопрогона нет строки в staff, и касание ничьё, пока клиент не
 * ответил: claimed_by пустой, лида нет, письмо подписано AUTOPILOT_SENDER.
 * Путь письма при этом тот же самый — проверка сайта по факту, модель,
 * проверка перед отправкой: правило владельца не знает исключений для
 * машины.
 */
export type Autopilot = { readonly autopilot: true; readonly id: ""; readonly display_name: string };

export const AUTOPILOT: Autopilot = { autopilot: true, id: "", display_name: AUTOPILOT_SENDER };

export type Writer = Pick<Staff, "id" | "display_name"> | Autopilot;

export function isAutopilot(writer: Writer): writer is Autopilot {
  return "autopilot" in writer && writer.autopilot === true;
}

/** claimed_by и touched_by: у автопрогона — пусто. */
const ownerId = (writer: Writer): string | null => (isAutopilot(writer) ? null : writer.id);

/**
 * Проспекты: хранение, подготовка сообщения и очередь отправки.
 *
 * Отправляет не сайт, а процесс скаута: пользовательская сессия Telegram
 * живёт там. Сайт кладёт задание в очередь и на этом заканчивает свою
 * часть — так ни отправка не ждёт страницы, ни страница отправки.
 */

/**
 * Письма — Соннет, и это измеренное решение, а не догадка.
 *
 * Замер 21 сентября на шести настоящих находках: та же проверка, что стоит
 * перед отправкой, не нашла претензий ни к одному письму ни у Опуса, ни у
 * Соннета (6/6 против 6/6), при цене $0.0095 против $0.024 за письмо и
 * ответе быстрее на секунду. Хайку в том же замере провалил два письма из
 * шести — поэтому его здесь нет.
 *
 * Своя переменная, а не общая ANTHROPIC_MODEL: у чата на сайте задача
 * другая — там продажа, и менять его модель заодно с письмами нельзя.
 */
const MODEL = process.env.OUTREACH_MODEL || "claude-sonnet-5-5";

export type ProspectStatus = "new" | "contacting" | "sending" | "sent" | "failed" | "skipped" | "manual";

export type Prospect = {
  id: string;
  created_at: string;
  /**
   * Адрес и домен — только у тех, у кого сайт есть.
   *
   * Половина малого бизнеса в Ташкенте живёт в инстаграме, и именно ему наш
   * разговор нужнее всего. Разбирать у такой компании нечего, но написать
   * есть о чём — от ниши.
   */
  url: string | null;
  host: string | null;
  label: string | null;
  score: number | null;
  findings: Finding[];
  contacts: Contacts;
  draft: string | null;
  message: string | null;
  /** Ниша по классификатору — по ней подбирался наш пример в письме. */
  niche: string | null;
  /**
   * Обход сайта, по которому написано письмо.
   *
   * Хранится ради проверки перед отправкой: она пересобирает тот же промпт,
   * и без этих строк отбивала письмо за числа, которые сама же и велела
   * назвать — например, за номер в адресе страницы.
   */
  walked: Walked | null;
  status: ProspectStatus;
  target: string | null;
  target_kind: RouteKind | null;
  manual_note: string | null;
  claimed_by: string | null;
  claimed_name: string | null;
  /**
   * Кто на самом деле написал и когда.
   *
   * Отдельно от `claimed_by`: та ставится на подготовке письма и остаётся,
   * даже если письмо так и не ушло. По ней считать касания нельзя — она
   * отвечает на «кто взял», а не на «кто написал».
   */
  touched_by: string | null;
  touched_at: string | null;
  sent_at: string | null;
  /** С какого рабочего аккаунта ушло (work-accounts: accountOf, sentFrom). */
  sent_via: string | null;
  /** Когда перечитали переписку и нашли там своё сообщение. */
  delivered_at: string | null;
  /** Почему подтвердить не вышло. Пусто — значит подтвердилось. */
  delivery_note: string | null;
  failure: string | null;
  lead_id: string | null;
  /**
   * Касание закрыто человеком: «Клиент отказался» или «Игнорирует»
   * (lib/admin/touch-close). Статус при этом остаётся «отправлено» —
   * написали на самом деле.
   */
  closed_reason: CloseReason | null;
  closed_at: string | null;
  closed_name: string | null;
  /**
   * Прототип, собранный заранее (lib/proto/auto): ссылка, которую письмо даёт
   * вместо обещания, и сколько раз клиент её открыл. Нет ссылки — почему
   * (proto_note), чтобы менеджер видел, что машина пробовала.
   */
  proto_url: string | null;
  proto_note: string | null;
  proto_opens: number;
  proto_opened_at: string | null;
  /**
   * Проверка по факту перед письмом (lib/audit/verify.ts): когда сайт
   * перепроверили и что не повторилось — в письмо это не пошло. null —
   * письмо писалось до правила или не писалось вовсе.
   */
  checked_at: string | null;
  check_dropped: DroppedFinding[];
  /** Касание автопрогона (lib/admin/autopilot.ts): ничьё, пока клиент не ответил. */
  autopilot_at: string | null;
  /**
   * Касание в два шага (lib/admin/hello-first.ts): когда ушло «Здравствуйте»
   * и когда после ответа клиента ушёл кружок или письмо. Есть первое, нет
   * второго — письмо ждёт ответа.
   */
  hello_at: string | null;
  pitch_at: string | null;
  /**
   * Каким текстом писалось письмо (lib/admin/letter-texts.ts): text:<id> —
   * свой или общий, auto:<ключ> — заход автопрогона, null — письмо модели.
   * По нему проверка перед отправкой и статистика A/B.
   */
  letter_variant: string | null;
};

const COLUMNS =
  "id, created_at, url, host, label, score, findings, contacts, draft, message, niche, walked, status, target, target_kind, manual_note, claimed_by, touched_by, touched_at, sent_at, sent_via, delivered_at, delivery_note, failure, lead_id, closed_reason, closed_at, proto_url, proto_note, checked_at, check_dropped, autopilot_at, hello_at, pitch_at, letter_variant, staff:claimed_by (display_name), closer:closed_by (display_name), protos!protos_prospect_id_fkey (auto, opens, opened_at)";

function shape(row: Record<string, unknown>): Prospect {
  const joined = row.staff as unknown;
  const person = (Array.isArray(joined) ? joined[0] : joined) as { display_name?: string } | null | undefined;
  const closer = (Array.isArray(row.closer) ? row.closer[0] : row.closer) as { display_name?: string } | null | undefined;
  return {
    id: String(row.id),
    created_at: String(row.created_at),
    url: (row.url as string | null) ?? null,
    host: (row.host as string | null) ?? null,
    label: (row.label as string | null) ?? null,
    score: (row.score as number | null) ?? null,
    findings: Array.isArray(row.findings) ? (row.findings as Finding[]) : [],
    contacts: contactsFrom(row.contacts),
    draft: (row.draft as string | null) ?? null,
    message: (row.message as string | null) ?? null,
    niche: (row.niche as string | null) ?? null,
    walked: (row.walked as Walked | null) ?? null,
    status: (row.status as ProspectStatus) ?? "new",
    target: (row.target as string | null) ?? null,
    target_kind: (row.target_kind as RouteKind | null) ?? null,
    manual_note: (row.manual_note as string | null) ?? null,
    claimed_by: (row.claimed_by as string | null) ?? null,
    claimed_name: person?.display_name ?? null,
    touched_by: (row.touched_by as string | null) ?? null,
    touched_at: (row.touched_at as string | null) ?? null,
    sent_at: (row.sent_at as string | null) ?? null,
    sent_via: (row.sent_via as string | null) ?? null,
    delivered_at: (row.delivered_at as string | null) ?? null,
    delivery_note: (row.delivery_note as string | null) ?? null,
    failure: (row.failure as string | null) ?? null,
    lead_id: (row.lead_id as string | null) ?? null,
    closed_reason: isCloseReason(String(row.closed_reason ?? "")) ? (row.closed_reason as CloseReason) : null,
    closed_at: (row.closed_at as string | null) ?? null,
    closed_name: closer?.display_name ?? null,
    proto_url: (row.proto_url as string | null) ?? null,
    proto_note: (row.proto_note as string | null) ?? null,
    checked_at: (row.checked_at as string | null) ?? null,
    check_dropped: Array.isArray(row.check_dropped) ? (row.check_dropped as DroppedFinding[]) : [],
    autopilot_at: (row.autopilot_at as string | null) ?? null,
    hello_at: (row.hello_at as string | null) ?? null,
    pitch_at: (row.pitch_at as string | null) ?? null,
    letter_variant: (row.letter_variant as string | null) ?? null,
    ...protoOpens(row.protos),
  };
}

/** Открытия прототипа, собранного заранее, — из связанных прототипов касания. */
function protoOpens(joined: unknown): { proto_opens: number; proto_opened_at: string | null } {
  const rows = (Array.isArray(joined) ? joined : joined ? [joined] : []) as {
    auto?: boolean;
    opens?: number;
    opened_at?: string | null;
  }[];
  const auto = rows.find((row) => row.auto === true);
  return { proto_opens: Number(auto?.opens ?? 0), proto_opened_at: auto?.opened_at ?? null };
}

/* ── Сохранение прогона ────────────────────────────────────────────────── */

/**
 * Разобранные сайты — в базу. Повтор того же домена не заводит вторую
 * строку и не затирает уже начатое касание: писали один раз — значит,
 * писали, и новый прогон этого не отменяет.
 */
export async function saveProspects(rows: readonly ProspectRow[]): Promise<number> {
  const db = serviceClient();
  if (!db) return 0;

  const fresh = rows
    .filter((r) => r.url && r.findings.length)
    .map((r) => ({
      url: r.url as string,
      host: hostOf(r.url as string) ?? r.url!,
      label: r.label,
      score: r.score,
      findings: r.findings,
      contacts: r.contacts,
      draft: r.draft,
    }))
    .filter((r) => r.host);
  if (!fresh.length) return 0;

  const { data, error } = await db
    .from("prospects")
    .upsert(fresh, { onConflict: "host", ignoreDuplicates: true })
    .select("id");
  if (error) {
    console.error("касания: не сохранил прогон", error.message);
    return 0;
  }
  return (data ?? []).length;
}

/**
 * Компании без сайта — списком названий и одной нишей на всех.
 *
 * Разбирать здесь нечего, поэтому и прогона нет: строки ложатся в базу
 * сразу, а письмо по каждой пишется потом, от ниши.
 *
 * Ниша одна на весь список намеренно. Менеджер добавляет их пачкой, найдя
 * десяток салонов в инстаграме, — и десять раз вписывать «барбершоп» он не
 * станет, а вписав однажды, не ошибётся в девяти оставшихся.
 */
export async function saveNoSite(
  names: readonly string[],
  niche: string,
): Promise<{ added: number; skipped: number }> {
  const db = serviceClient();
  if (!db) return { added: 0, skipped: 0 };

  const clean = [...new Set(names.map((n) => n.trim()).filter(Boolean))].slice(0, BATCH_CAP);
  const trade = niche.trim().slice(0, 120);
  if (!clean.length || !trade) return { added: 0, skipped: 0 };

  /**
   * Повтор не заводит вторую карточку.
   *
   * У сайта для этого есть домен и уникальный индекс по нему. У компании без
   * сайта уникального нет ничего: единственное, чем её узнать, — название в
   * той же нише. Сравниваем по нему, без учёта регистра и лишних пробелов, —
   * второе касание того же салона это рассылка ровно так же, как и у сайта.
   */
  const { data: seen } = await db
    .from("prospects")
    .select("label")
    .is("host", null)
    .eq("niche", trade)
    .limit(1000);
  const taken = new Set(
    (seen ?? []).map((r) => String(r.label ?? "").trim().replace(/\s+/g, " ").toLowerCase()),
  );

  const fresh = clean.filter((n) => !taken.has(n.replace(/\s+/g, " ").toLowerCase()));
  if (!fresh.length) return { added: 0, skipped: clean.length };

  const { data, error } = await db
    .from("prospects")
    .insert(fresh.map((label) => ({ url: null, host: null, label: label.slice(0, 200), niche: trade })))
    .select("id");
  if (error) {
    console.error("касания: не сохранил компании без сайта", error.message);
    return { added: 0, skipped: clean.length };
  }
  return { added: (data ?? []).length, skipped: clean.length - (data ?? []).length };
}

export async function listProspects(limit = 200): Promise<Prospect[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data } = await db.from("prospects").select(COLUMNS).order("created_at", { ascending: false }).limit(limit);
  return (data ?? []).map((row) => shape(row as Record<string, unknown>));
}

/**
 * Сколько id в одном запросе. База повторяет весь адрес запроса в заголовке
 * ответа (Content-Location), а Node не принимает заголовок длиннее 16 КБ:
 * 20.10.2026 у Дины в потоке за день набралось 405 компаний, ответ на
 * `id=in.(…)` обрывался целиком — и «Касания» писали «сегодня касаний 0»,
 * поток перестал присылать карточки, а закрытие дня в 18:00 засчитало бы
 * всем ноль. 150 id — около 6 КБ адреса.
 */
export const IDS_PER_QUERY = 150;

/** Несколько карточек разом — для порции дня: частями по IDS_PER_QUERY, а не по одной. */
export async function prospectsByIds(ids: readonly string[]): Promise<Prospect[]> {
  if (!ids.length) return [];
  const db = serviceClient();
  if (!db) return [];
  const unique = [...new Set(ids)];
  const parts: string[][] = [];
  for (let i = 0; i < unique.length; i += IDS_PER_QUERY) parts.push(unique.slice(i, i + IDS_PER_QUERY));
  const answers = await Promise.all(parts.map((part) => db.from("prospects").select(COLUMNS).in("id", part)));
  return answers.flatMap(({ data, error }) => {
    if (error) console.error("касания: не прочитал карточки", error.message);
    return (data ?? []).map((row) => shape(row as Record<string, unknown>));
  });
}

/** Что о карточке знает раздача порции: статус и кто трогал. Без письма, разбора и обхода сайта. */
export type ProspectState = Pick<Prospect, "id" | "status" | "touched_by" | "touched_at" | "claimed_by"> & { hasMessage: boolean };

/**
 * Состояние карточек — для проверок свипа, которым не нужен текст.
 *
 * Трафик базы, 23.10.2026: карточки целиком (`COLUMNS`, с разбором, письмом
 * и обходом) читались 1 386 раз за день — 44 МБ; замены порции и подготовка
 * писем смотрят только на статус, кто трогал и есть ли письмо.
 */
export async function prospectStates(ids: readonly string[]): Promise<ProspectState[]> {
  if (!ids.length) return [];
  const db = serviceClient();
  if (!db) return [];
  const unique = [...new Set(ids)];
  const parts: string[][] = [];
  for (let i = 0; i < unique.length; i += IDS_PER_QUERY) parts.push(unique.slice(i, i + IDS_PER_QUERY));
  // Есть ли письмо — вторым запросом: id тех, у кого его нет. Сам текст не читаем.
  const answers = await Promise.all(
    parts.map(async (part) => {
      const [states, bare] = await Promise.all([
        db.from("prospects").select("id, status, touched_by, touched_at, claimed_by").in("id", part),
        db.from("prospects").select("id").in("id", part).or("message.is.null,message.eq."),
      ]);
      return { states, bare };
    }),
  );
  return answers.flatMap(({ states, bare }) => {
    if (states.error || bare.error) {
      console.error("касания: не прочитал состояние карточек", (states.error ?? bare.error)?.message);
      return [];
    }
    const noText = new Set((bare.data ?? []).map((r) => String((r as { id: unknown }).id)));
    return (states.data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        status: String(row.status ?? "") as Prospect["status"],
        touched_by: (row.touched_by as string | null) ?? null,
        touched_at: (row.touched_at as string | null) ?? null,
        claimed_by: (row.claimed_by as string | null) ?? null,
        hasMessage: !noText.has(String(row.id)),
      };
    });
  });
}

export async function prospectById(id: string): Promise<Prospect | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("prospects").select(COLUMNS).eq("id", id).maybeSingle();
  return data ? shape(data as Record<string, unknown>) : null;
}


/* ── Подготовка сообщения ──────────────────────────────────────────────── */

/**
 * Письмо компании без сайта моделью: первая попытка и, если не прошла
 * проверку, вторая с замечаниями; берётся та, у которой замечаний меньше.
 * null — модель не вернула текст. Ошибка модели — исключением.
 */
async function writeNoSite(label: string | null, niche: string, sender: string): Promise<string | null> {
  const prompt = nositePrompt({ label, niche, sender });
  const write = async (notes: string | null): Promise<string | null> => {
    const response = await anthropic("outreach-nosite").beta.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: [{ type: "text" as const, text: NOSITE_SYSTEM, cache_control: { type: "ephemeral" as const } }],
      messages: [
        {
          role: "user" as const,
          content: notes
            ? `${prompt}\n\nПредыдущая попытка не прошла проверку: ${notes}\nНапиши заново, исправив это.`
            : prompt,
        },
      ],
      tools: [NOSITE_TOOL as unknown as Anthropic.Beta.BetaToolUnion],
      tool_choice: { type: "tool", name: NOSITE_TOOL.name },
      ...effortFor(MODEL, "medium"),
    });
    const block = response.content.find((b) => b.type === "tool_use");
    const raw = block && block.type === "tool_use" ? (block.input as { message?: unknown }).message : null;
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
  };

  const first = await write(null);
  if (!first) return null;
  // Вторая попытка и выбор лучшей — как в обычном касании: менеджер нажал
  // и должен получить письмо, а не отказ проверки на пустом поле.
  const missed = nositeProblems(first, prompt);
  const second = missed.length ? await write(missed.map((p) => p.text).join(" ")) : null;
  const secondMissed = second ? nositeProblems(second, prompt) : null;
  return second && secondMissed && secondMissed.length <= missed.length ? second : first;
}

/**
 * Письмо компании, у которой сайта нет.
 *
 * Отдельной функцией, а не ветками внутри общей: общая держится на разборе
 * сайта — обход, находки, балл видимости, проверка чисел по анализу. Здесь
 * нет ничего из этого, и попытка провести такую карточку тем же путём
 * кончилась бы письмом про находки, которых никто не находил.
 *
 * Зацепка одна и она проверяемая: человек ищет нишу в Google и попадает к
 * конкурентам. Адресат проверяет это со своего телефона за минуту — то же
 * правило, что и в обычном касании.
 */
type PrepareOptions = { letter?: boolean; allowNoSiteTemplate?: boolean };

async function prepareNoSite(prospect: Prospect, staff: Writer, options: PrepareOptions): Promise<PrepareResult> {
  const db = serviceClient();
  if (!db) return { ok: false, why: "База недоступна.", code: "db" };
  if (canContact({ ...prospect, noSite: true }) !== "ok") {
    return { ok: false, why: "Карточка уже обработана.", code: "already" };
  }

  const niche = (prospect.niche ?? "").trim();
  // Ниша — единственное, от чего здесь можно писать. Без неё письмо вышло бы
  // про «ваш бизнес», то есть про никого.
  if (!niche) return { ok: false, why: "Не записана ниша — писать не от чего.", code: "no_niche" };

  // Автопрогон пишет письмо после ответа (LETTER_AFTER_REPLY), как у
  // компаний с сайтом: до 23.10.2026 эта ветка письмо писала всегда — две
  // попытки модели на каждую компанию без сайта, 1322 вызова за неделю, а
  // нужно оно единицам (по-русски ответившим уходит кружок). Напишет его
  // writeLetterLater, когда клиент ответит не по-русски.
  if (options.letter === false) {
    let kept = db
      .from("prospects")
      .update({
        message: null,
        niche,
        status: "contacting",
        claimed_by: prospect.claimed_by ?? ownerId(staff),
        claimed_at: new Date().toISOString(),
      })
      .eq("id", prospect.id);
    if (isAutopilot(staff)) kept = kept.is("claimed_by", null);
    const { data: saved } = await kept.select("id");
    if (isAutopilot(staff) && !saved?.length) return { ok: false, why: "Карточку уже взял сотрудник.", code: "gone" };
    return { ok: true, message: "" };
  }

  let message: string;
  try {
    const generate = () => writeNoSite(prospect.label, niche, staff.display_name);
    let written: string | null;
    if (options.allowNoSiteTemplate && !isAutopilot(staff)) {
      const draft = await manualNoSiteDraft(
        { label: prospect.label, niche, sender: staff.display_name },
        process.env.ANTHROPIC_API_KEY ? generate : undefined,
      );
      if (draft.problems.length) {
        return { ok: false, why: draft.problems.map((problem) => problem.text).join(" "), code: "problems", problems: draft.problems };
      }
      written = draft.message;
    } else {
      written = await generate();
    }
    if (!written) return { ok: false, why: "Модель не вернула сообщение.", code: "model_empty" };
    message = written;
  } catch (error) {
    return { ok: false, why: modelTroubleSays(error), ...modelFail(error) };
  }

  let save = db
    .from("prospects")
    .update({
      message,
      niche,
      status: "contacting",
      claimed_by: prospect.claimed_by ?? ownerId(staff),
      claimed_at: new Date().toISOString(),
    })
    .eq("id", prospect.id)
    .in("status", ["new", "contacting"]);
  // Автопрогон писал, а карточку тем временем взял менеджер, нажав
  // «Связаться», — письмо его, наше поверх не кладём.
  if (isAutopilot(staff)) save = save.is("claimed_by", null);
  const { data: saved, error } = await save.select("id");
  if (error) return { ok: false, why: "Не удалось сохранить черновик.", code: "db" };
  if (!saved?.length) return { ok: false, why: "Карточка уже обработана или недоступна.", code: "gone" };

  return { ok: true, message };
}

export type PrepareResult =
  | { ok: true; message: string }
  | ({ ok: false; why: string; reason?: Reason } & TouchFail);

/**
 * Отказ модели — кодом для панели: у поставщика кончились деньги, ключ не
 * принят, частота или недоступность. Всё прочее — дефект, текст как есть.
 */
function modelFail(error: unknown): TouchFail {
  const trouble = modelTrouble(error);
  if (trouble) return { code: `model_${trouble.kind}` };
  return { code: "defect", detail: error instanceof Error ? error.message : String(error) };
}

/**
 * Модель пишет первое сообщение, отталкиваясь от находок анализа.
 *
 * Сохраняется вместе с тем, кто нажал: дальше править и отправлять его
 * будет он, и лид закрепится за ним же.
 */
export async function prepareOutreach(
  id: string,
  staff: Writer,
  /**
   * `letter: false` — только проверка сайта по факту, без письма: его
   * напишет свип, когда клиент ответит на «Здравствуйте» не по-русски
   * (writeLetterLater). Так готовит автопрогон (LETTER_AFTER_REPLY): его
   * письмо до ответа никто не читает, а уходит оно единицам — 10.10.2026
   * из 94 писем автопрогона за две недели 65 не понадобились.
   */
  options: PrepareOptions = {},
): Promise<PrepareResult> {
  const db = serviceClient();
  if (!db) return { ok: false, why: "База недоступна.", code: "db" };

  const prospect = await prospectById(id);
  if (!prospect) return { ok: false, why: "Такого сайта в списке уже нет.", code: "gone" };

  const noSite = !prospect.host || !prospect.url;
  const manualTemplate = noSite && options.allowNoSiteTemplate && !isAutopilot(staff);
  if (!process.env.ANTHROPIC_API_KEY && !manualTemplate) return { ok: false, why: "Нет ключа модели — сообщение некому написать.", code: "no_key" };

  /**
   * Компания без сайта: разбирать нечего, пишем от ниши.
   *
   * Ветка стоит до `canContact`: та проверяет находки и контакты с сайта,
   * которых здесь не будет никогда, и отказала бы всем таким карточкам
   * разом.
   */
  if (!prospect.host || !prospect.url) return prepareNoSite(prospect, staff, options);

  const reason = canContact({
    contacts: prospect.contacts,
    findings: prospect.findings,
    status: prospect.status,
  });
  if (reason !== "ok") return { ok: false, why: "", reason, code: reason };

  const url = prospect.url;
  const host = prospect.host;

  /**
   * Углублённый разбор — здесь, а не в пачке.
   *
   * Владелец: «можно чтобы на это уходило 30-60 секунд… главное, чтобы он был
   * прям как у топовых студий». Минута на один сайт, из которого сейчас
   * родится письмо, — это ровно та минута, которую в агентстве тратит живой
   * человек, прежде чем написать. Минута на каждый из пятидесяти сайтов в
   * пачке — это час, за который никто не сядет.
   *
   * Обход не обязателен: не вышел — пишем по одной главной.
   *
   * Проверка по факту — обязательна (lib/audit/verify.ts, правило в
   * CLAUDE.md). Сайт открывается ещё раз — до обхода, пока охрана сайта не
   * насторожилась, — как его открывает покупатель, и в письмо идёт только
   * то, что повторилось. Старые находки из пачки письму больше не основание:
   * их никто не перепроверял.
   */
  const second = await probe(url, { browser: true }).catch(() => null);
  const deep = await auditDeep({ raw: url, url, label: prospect.label, problem: null });
  const checked = await factCheck({
    findings: deep.row.report?.findings ?? [],
    home: deep.home,
    second,
    recheck,
  });
  if (!checked.ok) {
    return {
      ok: false,
      why: "Не получилось перепроверить сайт по факту: второй раз он не открылся. Без проверки письмо не пишется — попробуйте через несколько минут.",
      code: "not_verified",
    };
  }
  // В письмо идёт не всё, что повторилось: цен аудит не видит, если прайс
  // картинкой (NOT_IN_OUTREACH), — одна такая находка письма не держит.
  const findings = checked.findings;
  if (!outreachFindings(findings).length) {
    // Писать не о чем — и прежнее письмо, если было, тоже не о чем: убираем
    // его, иначе свежая отметка о проверке пропустила бы к отправке текст,
    // написанный по тому, что не подтвердилось.
    await db
      .from("prospects")
      .update({ checked_at: checked.at, check_dropped: checked.dropped, message: null })
      .eq("id", id);
    return {
      ok: false,
      why: "Проверка по факту не подтвердила ни одной находки — писать владельцу не о чем.",
      code: "nothing_confirmed",
    };
  }
  // Ниша нужна, чтобы подобрать наш проект из его же ниши. Раньше сюда
  // передавался null, и подбирать было не по чему.
  const niche = deep.row.report?.facts.niche ?? null;
  const reference = outreachProof({
    niche,
    label: prospect.label,
    host,
    hints: deep.walked?.hints ?? [],
  }).reference;

  /**
   * Прототип заранее — здесь же, пока сайт открыт и разобран: ниша и язык
   * уже известны. Собрался — письмо даёт ссылку вместо обещания. Не
   * собрался — письмо прежнее, «соберём за 12 часов».
   */
  // Сбой сборки письму не мешает: без прототипа оно просто обещает его.
  // Сейчас сборка выключена (AUTO_PROTO, владелец 07.10.2026: «только
  // вручную»): письмо обещает прототип, собирает его человек.
  const proto = AUTO_PROTO
    ? await autoPrototype({
        prospect,
        siteNiche: niche,
        lang: deep.walked?.lang ?? "ru",
      }).catch((error: unknown) => {
        console.error("прототип заранее: сбой", host, error instanceof Error ? error.message : error);
        return { url: null };
      })
    : { url: null };
  const prototype = proto.url;

  const prompt = outreachPrompt({
    host,
    label: prospect.label,
    niche,
    findings,
    draft: prospect.draft,
    sender: staff.display_name,
    walked: deep.walked,
    prototype,
    // Язык сайта снят при обходе. Не вышло обойти — пишем по-русски: это
    // не «мы решили», а «мы не знаем», и угадывать тут дороже.
    lang: deep.walked?.lang ?? "ru",
  });


  const hooks = { ...outreachHooks(findings, reference?.name ?? null, prototype), sender: staff.display_name };

  if (options.letter === false) {
    // Проверка — та же и сохраняется так же, только без письма: письмо
    // напишется по этим же находкам и обходу, когда клиент ответит.
    let verified = db
      .from("prospects")
      .update({
        message: null,
        findings,
        niche,
        walked: deep.walked ?? null,
        checked_at: checked.at,
        check_dropped: checked.dropped,
        score: deep.row.report?.score ?? prospect.score,
        status: "contacting",
        claimed_by: ownerId(staff),
        claimed_at: new Date().toISOString(),
      })
      .eq("id", id);
    if (isAutopilot(staff)) verified = verified.is("claimed_by", null);
    const { data: kept } = await verified.select("id");
    if (isAutopilot(staff) && !kept?.length) return { ok: false, why: "Карточку уже взял сотрудник.", code: "gone" };
    return { ok: true, message: "" };
  }

  const composed = LETTER_TEXTS
    ? await letterFromText({
        owner: ownerId(staff),
        host,
        label: prospect.label,
        findings,
        reference,
        sender: staff.display_name,
        lang: siteLang(deep.walked?.lang),
      })
    : { ...(await composeLetter(prompt, host, hooks)), variant: null };
  if (!composed.ok) return composed;
  const message = composed.message;

  // Что не так — покажем сотруднику рядом с текстом: правит он, а не мы.
  // Находки обхода сохраняются вместе с сообщением: на них сослалось письмо,
  // и менеджер, открыв карточку, должен видеть то же, что читает адресат.
  let save = db
    .from("prospects")
    .update({
      message,
      letter_variant: composed.variant,
      findings,
      // Ниша сохраняется вместе с письмом: по ней подобран наш пример, и
      // по ней же проверка перед отправкой поймёт, тот ли проект назван.
      niche,
      // Обход — туда же и по той же причине: проверка перед отправкой
      // пересобирает промпт, и он обязан быть тем же самым.
      walked: deep.walked ?? null,
      // Отметка о проверке — в одном обновлении с письмом, а не раньше: если
      // модель откажет, у прежнего письма не появится чужой свежей отметки.
      checked_at: checked.at,
      check_dropped: checked.dropped,
      score: deep.row.report?.score ?? prospect.score,
      status: "contacting",
      claimed_by: ownerId(staff),
      claimed_at: new Date().toISOString(),
    })
    .eq("id", id);
  // Автопрогон писал, а карточку тем временем взял менеджер, нажав
  // «Связаться», — письмо его, наше поверх не кладём.
  if (isAutopilot(staff)) save = save.is("claimed_by", null);
  const { data: saved } = await save.select("id");
  if (isAutopilot(staff) && !saved?.length) return { ok: false, why: "Карточку уже взял сотрудник.", code: "gone" };

  return { ok: true, message };
}

/**
 * Письмо моделью: две попытки, вторая — с промахами первой; из двух берётся
 * та, к которой у проверки меньше претензий.
 *
 * Одна функция на два места: подготовку касания (prepareOutreach) и письмо
 * после ответа на «Здравствуйте» (writeLetterLater) — письмо одно и то же,
 * разница только в том, когда оно пишется.
 */
async function composeLetter(
  prompt: string,
  host: string,
  hooks: Parameters<typeof messageProblems>[3],
): Promise<{ ok: true; message: string } | ({ ok: false; why: string } & TouchFail)> {
  /**
   * Один ход модели.
   *
   * `notes` — её же промахи с прошлой попытки. Возвращать их обратно дешевле,
   * чем отдавать менеджеру письмо, которое проверка потом не пропустит: он
   * нажал «связаться», а получил отказ и пустое поле.
   */
  const write = async (notes: string | null): Promise<string | null> => {
    const response = await anthropic("outreach-letter").beta.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: [{ type: "text" as const, text: OUTREACH_SYSTEM, cache_control: { type: "ephemeral" as const } }],
      messages: [
        {
          role: "user" as const,
          content: notes ? `${prompt}\n\nПредыдущая попытка не прошла проверку: ${notes}\nНапиши заново, исправив это.` : prompt,
        },
      ],
      tools: [OUTREACH_TOOL as unknown as Anthropic.Beta.BetaToolUnion],
      tool_choice: { type: "tool", name: OUTREACH_TOOL.name },
      ...effortFor(MODEL, "medium"),
    });
    const block = response.content.find((b) => b.type === "tool_use");
    const raw = block && block.type === "tool_use" ? (block.input as { message?: unknown }).message : null;
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
  };

  try {
    const first = await write(null);
    if (!first) return { ok: false, why: "Модель не вернула сообщение.", code: "model_empty" };

    // Вторая попытка на любой промах, а не только на потерянные крючки.
    // Живой прогон по aparto.uz показал почему: модель написала «созвонимся
    // на 20 минут», проверка отбила число, которого нет в анализе, — и
    // менеджер, нажав «Связаться», получил бы отказ вместо письма. Промах
    // здесь дешевле исправить, чем показать.
    const missed = messageProblems(first, prompt, host, hooks);
    // Из двух попыток берём ту, к которой у проверки меньше претензий.
    //
    // Раньше вторая побеждала просто потому, что была второй. Так у
    // менеджера оказывалось письмо, которое отправка не пропустит никогда:
    // он жал «Отправить», получал отказ и говорил, что кнопка не работает.
    // Совсем без письма оставлять тоже нельзя — он нажал «Связаться» и
    // должен что-то получить, — поэтому письмо сохраняется, а претензии
    // видны на карточке до нажатия.
    const second = missed.length ? await write(missed.map((p) => p.text).join(" ")) : null;
    const secondMissed = second ? messageProblems(second, prompt, host, hooks) : null;
    return { ok: true, message: second && secondMissed && secondMissed.length <= missed.length ? second : first };
  } catch (error) {
    // Отказ модели — не «что-то пошло не так»: менеджеру нужна фраза, по
    // которой понятно, идти к владельцу или нажать ещё раз через минуту.
    return { ok: false, why: modelTroubleSays(error), ...modelFail(error) };
  }
}

/** Язык сайта из обхода — на нём письмо и «Здравствуйте» перед ним. */
function siteLang(lang: string | null | undefined): HelloLang {
  return lang === "uz" || lang === "en" ? lang : "ru";
}

/**
 * Письмо по тексту — без модели: текст менеджера, общий или заход
 * автопрогона (lib/admin/letter-texts.ts) и тезисы из проверенных находок.
 *
 * Сайт не на русском — письмо на его языке, как раньше: язык письма решает
 * обход (letterLang), и русский текст узбекскому сайту ушёл бы после
 * «Assalomu alaykum» без перевода. Свой узбекский текст у менеджера — его
 * слова, переводятся только тезисы. Перевод — та же модель и та же проверка,
 * что у перевода на язык ответа (letter-translate).
 */
async function letterFromText(input: {
  owner: string | null;
  host: string;
  label: string | null;
  findings: readonly Finding[];
  reference: Reference | null;
  sender: string;
  lang: HelloLang;
}): Promise<({ ok: true; message: string; variant: string }) | ({ ok: false; why: string } & TouchFail)> {
  const variant = await chooseVariant(input.owner, Boolean(input.reference));
  if (!variant) return { ok: false, why: "Нет текста письма.", code: "model_empty" };
  const points = theses(input.findings, input.reference);
  if (!points.length) return { ok: false, why: "Проверка по факту не подтвердила ни одной находки — писать владельцу не о чем.", code: "nothing_confirmed" };
  const ctx = { host: input.host, label: input.label, sender: input.sender, theses: points };
  const unavailable = { ok: false as const, why: "Не получилось перевести письмо на язык сайта — попробуйте ещё раз через минуту.", code: "model_down" as const };

  if (input.lang === "uz" && variant.body_uz) {
    const block = await translateLetter(points.join("\n"), "uz", input.host);
    if (!block) return unavailable;
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    return { ok: true, message: renderLetter(variant.body_uz, { ...ctx, theses: lines }, "uz"), variant: variant.id };
  }
  const russian = renderLetter(variant.body, ctx);
  if (input.lang === "ru") return { ok: true, message: russian, variant: variant.id };
  const translated = await translateLetter(russian, input.lang, input.host);
  return translated ? { ok: true, message: translated, variant: variant.id } : unavailable;
}

/**
 * Письмо о сайте — после ответа на «Здравствуйте», по проверке, сделанной
 * при подготовке касания (prepareOutreach с `letter: false`).
 *
 * Пишет свип, а не скаут: скаут только отмечает, что письмо нужно
 * (`letter_wanted`), — модуль касаний с его обходом и сборкой прототипа
 * процессу скаута грузить незачем. Письмо — на языке сайта, как и при
 * подготовке; ответили на другом — его переведёт та же очередь, что и раньше
 * (queueHelloLetter → letter-translate).
 *
 * `retry` — модель не ответила (баланс, частота, сеть): письмо напишется
 * следующим проходом. Иначе письма не будет — проверка устарела, писать не
 * о чем, письмо не прошло проверку перед отправкой, — и разговор уходит
 * человеку, как и раньше, когда письма не было.
 */
export async function writeLetterLater(id: string): Promise<{ ok: true; message: string } | { ok: false; retry: boolean }> {
  const db = serviceClient();
  if (!db) return { ok: false, retry: true };
  const prospect = await prospectById(id);
  if (!prospect) return { ok: false, retry: false };
  if (prospect.message?.trim()) return { ok: true, message: prospect.message };
  // Компания без сайта: письмо от ниши — тем же writeNoSite, что у кнопки.
  if (!prospect.host || !prospect.url) {
    const niche = (prospect.niche ?? "").trim();
    if (!niche) return { ok: false, retry: false };
    try {
      const message = await writeNoSite(prospect.label, niche, AUTOPILOT.display_name);
      if (!message) return { ok: false, retry: true };
      await db.from("prospects").update({ message }).eq("id", id);
      return { ok: true, message };
    } catch {
      return { ok: false, retry: true };
    }
  }
  if (!checkFresh(prospect.checked_at, Date.now())) return { ok: false, retry: false };
  const findings = prospect.findings ?? [];
  if (!outreachFindings(findings).length) return { ok: false, retry: false };

  const host = prospect.host;
  const reference = outreachProof({
    niche: prospect.niche,
    label: prospect.label,
    host,
    hints: prospect.walked?.hints ?? [],
  }).reference;
  const prompt = outreachPrompt({
    host,
    label: prospect.label,
    niche: prospect.niche,
    findings,
    draft: prospect.draft,
    sender: AUTOPILOT.display_name,
    walked: prospect.walked ?? undefined,
    prototype: null,
    lang: prospect.walked?.lang ?? "ru",
  });
  const hooks = { ...outreachHooks(findings, reference?.name ?? null, null), sender: AUTOPILOT.display_name };

  const composed = LETTER_TEXTS
    ? await letterFromText({
        owner: null,
        host,
        label: prospect.label,
        findings,
        reference,
        sender: AUTOPILOT.display_name,
        lang: siteLang(prospect.walked?.lang),
      })
    : { ...(await composeLetter(prompt, host, hooks)), variant: null };
  if (!composed.ok) return { ok: false, retry: composed.code.startsWith("model_") };
  // Та же проверка, что у кнопки «Отправить»: письмо уходит без человека.
  const ready = { ...prospect, message: composed.message, letter_variant: composed.variant };
  if (sendProblems(ready, AUTOPILOT.display_name).length) return { ok: false, retry: false };

  await db.from("prospects").update({ message: composed.message, letter_variant: composed.variant }).eq("id", id);
  return { ok: true, message: composed.message };
}

/* ── Отправка ──────────────────────────────────────────────────────────── */

export type QueueResult = { ok: true; leadId: string | null } | ({ ok: false; why: string } & TouchFail);

/**
 * Поставить сообщение в очередь и завести лид.
 *
 * Лид заводится здесь, а не после доставки: владелец просил, чтобы лид
 * закреплялся за тем, кто нажал отправить. Если Telegram потом откажет,
 * лид останется с пометкой о провале — это честнее, чем лид, появившийся
 * у кого-то другого через сутки.
 */
/**
 * На чём споткнётся отправка этого письма.
 *
 * Одна функция на два места: её же зовёт кнопка «Отправить» и она же
 * рисует предупреждение под текстом. Разъехавшиеся проверка и показ — это
 * ровно то, на что жаловались менеджеры: «кнопка не работает». Она
 * работала и отказывала, но узнать об этом было неоткуда.
 *
 * Имя отправителя на проверку не влияет — в нём нет чисел, — поэтому
 * карточка может звать её и не зная, кто сейчас смотрит.
 */
// Сколько живёт проверка по факту — lib/admin/check-fresh.ts.
export { CHECK_FRESH_MS, checkFresh } from "@/lib/admin/check-fresh";

/**
 * С каким прототипом письмо писалось — по нему его и проверяем.
 *
 * Пока сборка заранее выключена (AUTO_PROTO), новое письмо обещает
 * прототип, а не даёт ссылку, — даже если ссылка у компании осталась с
 * прошлых дней. Проверять такое письмо на «нет ссылки на собранный
 * прототип» значило бы не пустить его вовсе. Письмо, написанное ещё со
 * ссылкой, проверяется со ссылкой: в нём она дословно.
 */
export function letterPrototype(prospect: Pick<Prospect, "message" | "proto_url">): string | null {
  if (!prospect.proto_url) return null;
  if (AUTO_PROTO) return prospect.proto_url;
  return (prospect.message ?? "").includes(prospect.proto_url) ? prospect.proto_url : null;
}

export function sendProblems(
  prospect: Pick<Prospect, "host" | "label" | "niche" | "findings" | "draft" | "walked" | "message" | "proto_url" | "checked_at"> &
    Partial<Pick<Prospect, "letter_variant">>,
  sender = "менеджер",
  now = Date.now(),
): MessageProblem[] {
  const text = (prospect.message ?? "").trim();
  if (!text) return [];

  // Компания без сайта: письмо писалось от ниши, и проверка у него своя —
  // без домена, которого нет, и без баллов, которых не было.
  if (!prospect.host) {
    return nositeProblems(
      text,
      nositePrompt({ label: prospect.label, niche: prospect.niche ?? "", sender }),
    );
  }
  const host = prospect.host;

  /**
   * Письмо о сайте уходит только после проверки по факту — правило владельца
   * (lib/audit/verify.ts). Письма, написанные до правила, и те, чья проверка
   * старше трёх дней, пишутся заново: «Связаться» перепроверит сайт.
   */
  const unchecked: MessageProblem[] = checkFresh(prospect.checked_at, now)
    ? []
    : [notCheckedProblem()];

  /**
   * Письмо по тексту (свой, общий, заход автопрогона) — свои проверки:
   * балла и потерь в нём нет по просьбе владельца, а числа — только из
   * тезисов. Тезисы пересобираются из тех же находок и того же проекта, что
   * при подготовке, — с подсказками обхода, как там.
   */
  if (prospect.letter_variant) {
    const reference = outreachProof({
      niche: prospect.niche,
      label: prospect.label,
      host,
      hints: prospect.walked?.hints ?? [],
    }).reference;
    return [
      ...unchecked,
      ...letterProblems(text, {
        host,
        label: prospect.label,
        sender: sender === "менеджер" ? "" : sender,
        theses: theses(prospect.findings, reference),
        reference: reference?.name ?? null,
      }),
    ];
  }

  return [...unchecked, ...messageProblems(
    text,
    // Тот же промпт, каким письмо писалось: с нишей, обходом и языком.
    // Пересобранный «почти такой же» промпт — это проверка на другом
    // основании, и именно она отбивала письма за адрес страницы, который
    // сама же и просила назвать.
    outreachPrompt({
      host,
      label: prospect.label,
      niche: prospect.niche,
      findings: prospect.findings,
      draft: prospect.draft,
      sender,
      walked: prospect.walked,
      lang: prospect.walked?.lang ?? "ru",
      prototype: letterPrototype(prospect),
    }),
    host,
    {
      ...outreachHooks(
        prospect.findings,
        outreachProof({ niche: prospect.niche, label: prospect.label, host }).reference?.name ?? null,
        letterPrototype(prospect),
      ),
      // «менеджер» — заглушка, когда смотрящий неизвестен; приветствие тогда
      // ловится по тому, кем пишущий представляется сам.
      sender: sender === "менеджер" ? null : sender,
    },
  )];
}

export async function queueOutreach(
  id: string,
  /** null — письма пока нет: только у автопрогона, письмо после ответа (LETTER_AFTER_REPLY). */
  message: string | null,
  /** Сотрудник — или AUTOPILOT: тогда касание ничьё и лида нет до ответа клиента. */
  staff: Staff | Autopilot,
  ip: string,
): Promise<QueueResult> {
  const db = serviceClient();
  if (!db) return { ok: false, why: "База недоступна.", code: "db" };

  const prospect = await prospectById(id);
  if (!prospect) return { ok: false, why: "Такого сайта в списке уже нет.", code: "gone" };

  if (prospect.closed_reason) return { ok: false, why: "Касание уже закрыто.", code: "already_closed" };
  const reason = canContact({
    contacts: prospect.contacts,
    findings: prospect.findings,
    status: prospect.status,
    noSite: !prospect.host,
  });
  if (reason !== "ok") return { ok: false, why: reason, code: reason };

  // Компании без сайта отправлять некуда: контактов у нас нет, и скаут не
  // найдёт их сам. Такая карточка живёт отметкой «связался сам».
  const route = routeFor(prospect.contacts);
  if (!route) return { ok: false, why: "no_way", code: "no_way" };

  if (message === null && !isAutopilot(staff)) return { ok: false, why: "Нет текста письма.", code: "problems" };
  const text = (message ?? "").trim();
  // Без письма проверять нечего: уходит только «Здравствуйте», а письмо
  // пройдёт ту же проверку, когда его напишут после ответа (writeLetterLater).
  const problems = message === null ? [] : sendProblems({ ...prospect, message: text }, staff.display_name);
  if (problems.length) return { ok: false, why: problems.map((p) => p.text).join(" "), code: "problems", problems };

  // Номер заявки рождается здесь, а не в конце разговора: по нему модель
  // допишет первичку в этот самый лид, когда клиент ответит. Без номера
  // квалификация завела бы второй лид — уже ни за кем не закреплённый.
  //
  // У автопрогона лида до ответа нет (lib/admin/autopilot-reply.ts): его
  // некому закрепить, а ничейный лид без ответа клиента очередь раздала бы
  // как тёплый. Номер — тот же, лид заведётся с ним на первом ответе.
  const requestNo = newRequestNo();
  const auto = isAutopilot(staff);
  const leadId = isAutopilot(staff) ? null : await createOutreachLead(prospect, staff, text, requestNo, route);

  let update = db
    .from("prospects")
    .update({
      message: message === null ? null : text,
      target: route.target,
      target_kind: route.kind,
      // Городской номер в очередь не ставим: скаут по нему никого не найдёт,
      // а место в часовом пределе потратит. Такая карточка сразу уходит
      // человеку — звонить.
      status: route.kind === "manual" ? "manual" : "sending",
      claimed_by: ownerId(staff),
      claimed_at: new Date().toISOString(),
      // Касание засчитывается здесь, а не когда сработает очередь: работу
      // сделал человек в эту минуту, а скаут только донесёт. Если донести
      // не выйдет, карточка станет failed — такие в недельный счёт не идут.
      // Касание автопрогона — ничьё: в план недели оно никому не идёт.
      touched_by: ownerId(staff),
      touched_at: new Date().toISOString(),
      lead_id: leadId,
      request_no: requestNo,
      ai_handling: true,
      handover_reason: null,
      handled_by: null,
      failure: null,
    })
    .eq("id", id)
    .is("closed_reason", null)
    .in("status", ["new", "contacting"]);
  // Автопрогон ставит только ничью карточку: пока он писал письмо, менеджер
  // мог нажать «Связаться» — тогда карточка его.
  if (auto) update = update.is("claimed_by", null);
  const { data: queuedRows, error } = await update.select("id");
  if (error) return { ok: false, why: "Не получилось поставить в очередь.", code: "queue_failed" };
  if (!queuedRows?.length) return { ok: false, why: "Карточку уже взял сотрудник.", code: "queue_failed" };

  await record("prospect.queued", {
    actorStaffId: ownerId(staff),
    targetType: "prospect",
    targetId: id,
    ip,
    meta: { host: prospect.host, target: route.target, kind: route.kind, ...(auto ? { autopilot: true } : {}) },
  });
  return { ok: true, leadId };
}

/* ── Ручной маршрут ────────────────────────────────────────────────────── */

/**
 * Ответы модели, которые по ручному маршруту отправляет человек.
 *
 * Скаут их не забирает — в телеграм по этому маршруту писать нечего, — и без
 * этого запроса они лежали бы в очереди невидимыми. Читается одним запросом
 * на всю страницу: карточек бывает полсотни, и запрос на каждую превратил бы
 * список в минуту ожидания.
 */
export async function manualReplies(): Promise<Record<string, string>> {
  const db = serviceClient();
  if (!db) return {};

  const { data: manual } = await db
    .from("prospects")
    .select("id")
    .eq("target_kind", "manual")
    .eq("status", "sent")
    .is("closed_reason", null)
    .eq("ai_handling", true)
    .order("sent_at", { ascending: false })
    .limit(200);
  const ids = (manual ?? []).map((row) => String(row.id));
  if (!ids.length) return {};

  const { data } = await db
    .from("outreach_messages")
    .select("prospect_id, body, created_at")
    .eq("direction", "out")
    .eq("status", "queued")
    .gte("created_at", new Date(Date.now() - TALK_FRESH_MS).toISOString())
    .in("prospect_id", ids)
    .order("created_at", { ascending: true })
    .limit(200);

  const out: Record<string, string> = {};
  // Первый по времени, а не последний: отвечать надо по порядку, иначе
  // клиент получит ответ на свой второй вопрос раньше, чем на первый.
  for (const row of data ?? []) {
    const key = String(row.prospect_id);
    if (!out[key]) out[key] = String(row.body);
  }
  return out;
}

/** Из каких состояний человек может отметить, что связался сам. */
// «sending» — тоже: письмо стоит в очереди бота, а панель тут же советует
// не ждать и написать со своего аккаунта. Без отметки бот через четверть
// часа отправил бы ту же копию, и клиент получил бы два одинаковых письма.
// Отметка переводит карточку в «отправлено», и очередь её больше не берёт.
const SELF_CONTACT_FROM = ["new", "contacting", "manual", "sending"] as const;

/**
 * «Связался сам» — касание, которое человек сделал в обход скаута.
 *
 * Подключить всех менеджеров к одной сессии Telegram физически нельзя, и
 * пишут они со своих аккаунтов. Для панели это значит, что отправки она не
 * видит вовсе: письмо ушло, а карточка так и висит «новой». Второй менеджер
 * пишет тому же человеку второй раз, а недельный план не считается ни у
 * кого — потому что считать нечего.
 *
 * Отсюда отметка. Она доступна из трёх состояний, а не только с ручного
 * маршрута: связаться можно и до того, как модель написала письмо. Наличие
 * контактов при этом не проверяется — человек уже написал, и спорить с
 * фактом, потому что аудитор не нашёл на сайте телефон, панели не по чину.
 *
 * С этой минуты разговор существует: лид заводится, первое сообщение ложится
 * в ленту, касание записывается на того, кто нажал.
 */
export async function markSelfContacted(
  id: string,
  staff: Staff,
  note: string,
  ip: string,
): Promise<{ ok: true } | { ok: false; why: string; code: TouchError }> {
  const db = serviceClient();
  if (!db) return { ok: false, why: "База недоступна.", code: "db" };

  const prospect = await prospectById(id);
  if (!prospect) return { ok: false, why: "Такого сайта в списке уже нет.", code: "gone" };
  if (prospect.closed_reason) return { ok: false, why: "Касание уже закрыто.", code: "already_closed" };
  if (prospect.status === "manual" && prospect.autopilot_at) {
    // Здесь подтвердили контакт, а не отправку черновика. Создание лида
    // и изменение карточки разделять нельзя: при повторном нажатии это
    // оставляло два лида, а при ошибке вставки — отметку без лида.
    if (!prospect.claimed_by || !prospect.target || !normalizePhone(prospect.target) ||
        prospect.target_kind !== "manual" || prospect.lead_id || prospect.sent_at || prospect.touched_by ||
        !mayReview(staff, prospect.claimed_by)) {
      return { ok: false, why: "Карточка требует проверки руководителем.", code: "not_yours" };
    }
    const result = await db.rpc("confirm_manual_review", {
      p_actor: staff.id, p_prospect: id, p_claimed: prospect.claimed_by, p_target: prospect.target,
      p_autopilot_at: prospect.autopilot_at, p_note: note.trim().slice(0, 500),
      p_request_no: newRequestNo(), p_ip: asInet(ip),
    });
    if (result.error) return { ok: false, why: "Не получилось отметить.", code: "mark_failed" };
    if (result.data !== true) return { ok: false, why: "Карточка изменилась. Обновите список.", code: "already_marked" };
    return { ok: true };
  }
  if (!(SELF_CONTACT_FROM as readonly string[]).includes(prospect.status)) {
    return { ok: false, why: "По этой карточке касание уже отмечено.", code: "already_marked" };
  }

  const when = new Date().toISOString();
  const comment = note.trim().slice(0, 500);
  // Что легло в ленту: письмо, если модель его написала, иначе строка
  // менеджера. Пустая лента — это разговор, начала которого никто не знает,
  // и модель, отвечая клиенту, сослалась бы на несказанное.
  const body = (prospect.message ?? "").trim() || comment;

  // Лид заводим, если его ещё нет: с ручного маршрута он приходит уже
  // созданным в `queueOutreach`, а из «нового» и «готов текст» — нет.
  let leadId = prospect.lead_id;
  let requestNo: string | null = null;
  if (!leadId) {
    requestNo = newRequestNo();
    const route = routeFor(prospect.contacts) ?? {
      kind: "manual" as const,
      target: prospect.target ?? "",
    };
    leadId = await createOutreachLead(prospect, staff, body, requestNo, route);
    if (!leadId) return { ok: false, why: "Не получилось создать лид.", code: "mark_failed" };
  }

  const change = db
    .from("prospects")
    .update({
      status: "sent",
      sent_at: when,
      touched_by: staff.id,
      touched_at: when,
      // Маршрут становится ручным: отвечать по нему тоже будет человек, и
      // скаут не должен забирать эту переписку себе.
      target_kind: "manual",
      manual_note: comment || "Связался сам",
      claimed_by: prospect.claimed_by ?? staff.id,
      lead_id: leadId,
      ...(requestNo ? { request_no: requestNo } : {}),
      ai_handling: true,
      handover_reason: null,
      handled_by: null,
      failure: null,
    })
    .eq("id", id)
    .is("closed_reason", null)
    .eq("status", prospect.status);
  // Старая форма не может перезаписать ручную проверку автопрогона.
  if (!prospect.autopilot_at) change.is("autopilot_at", null);
  const { data: updated, error } = await change.select("id");
  if (error) return { ok: false, why: "Не получилось отметить.", code: "mark_failed" };
  // Пока человек писал, бот успел отправить своё: второе письмо в ленту не кладём.
  if (!updated?.length) return { ok: false, why: "Бот уже отправил это письмо — отмечать не нужно.", code: "bot_sent" };

  if (body) {
    await db.from("outreach_messages").insert({
      prospect_id: id,
      lead_id: leadId,
      direction: "out",
      author: "staff",
      body: body.slice(0, 4000),
      status: "sent",
      sent_at: when,
    });
  }
  // Написал сам, но со ссылкой на прототип, собранный заранее, — прототип
  // ушёл клиенту так же, как с рабочего аккаунта.
  if (body && prospect.proto_url && body.includes(prospect.proto_url)) await markAutoSent(id);

  await record("prospect.manual_sent", {
    actorStaffId: staff.id,
    targetType: "prospect",
    targetId: id,
    ip,
    meta: { host: prospect.host, target: prospect.target, note: comment.slice(0, 120) },
  });
  return { ok: true };
}

/**
 * «Напишу сам — не отправлять» на несколько писем очереди разом — галочками
 * в панели (lib/admin/write-myself.ts).
 *
 * Каждое письмо снимается тем же markSelfContacted, что и одна карточка, со
 * всеми его проверками. Чужое письмо менеджеру не снять (mayWriteMyself);
 * письмо, которое бот успел отправить, пока человек ставил галочки, — уже
 * не снять, и об этом говорится отдельно: писать такому клиенту второй раз
 * не нужно.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function writeMyself(
  ids: readonly string[],
  staff: Staff,
  ip: string,
): Promise<{ done: number; late: number; refused: number }> {
  const unique = [...new Set(ids)].slice(0, WRITE_MYSELF_MAX);
  // Один испорченный id уронил бы запрос целиком — и «не снято» все.
  const wanted = unique.filter((id) => UUID.test(id));
  const rows = new Map((await prospectsByIds(wanted)).map((p) => [p.id, p]));
  let done = 0;
  let late = 0;
  let refused = unique.length - wanted.length;
  for (const id of wanted) {
    const prospect = rows.get(id);
    if (!prospect || !mayWriteMyself({ status: "sending", claimed_by: prospect.claimed_by }, staff)) {
      refused += 1;
      continue;
    }
    if (prospect.status !== "sending") {
      if (prospect.status === "sent" && prospect.target_kind !== "manual") late += 1;
      else refused += 1;
      continue;
    }
    const result = await markSelfContacted(id, staff, WRITE_MYSELF_NOTE, ip);
    if (result.ok) done += 1;
    else if (result.code === "bot_sent") late += 1;
    else refused += 1;
  }
  return { done, late, refused };
}

/**
 * «Что ответили» — ответ клиента, перенесённый руками.
 *
 * По ручному маршруту ответ приходит менеджеру на телефон и к нам не
 * попадает ничем. Перенёс — и дальше всё как в телеграме: свип увидит
 * неотвеченное входящее, модель напишет ответ, ответ ляжет в карточку.
 * Отправит его снова человек.
 */
/** Похоже ли вставленное на наше собственное письмо: целиком или его начало. */
export function isOwnMessage(pasted: string, ours: string): boolean {
  const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
  const a = norm(pasted);
  const b = norm(ours);
  if (!a || !b) return false;
  if (a === b) return true;
  const head = b.slice(0, 80);
  return head.length >= 40 && a.includes(head);
}

export async function recordManualAnswer(
  id: string,
  body: string,
  staff: Staff,
  ip: string,
): Promise<{ ok: true } | { ok: false; why: string; code: TouchError }> {
  const text = body.trim();
  if (!text) return { ok: false, why: "Пустой ответ записывать нечего.", code: "empty_answer" };

  // Наше же письмо в поле «что ответил клиент» — так уже было с mcbro.uz:
  // скопировали из WhatsApp своё сообщение, и модель начала бы отвечать
  // самой себе, а в статистике появился ответ, которого не было.
  const prospect = await prospectById(id);
  if (!prospect) return { ok: false, why: "Такого сайта в списке уже нет.", code: "gone" };
  // Ответ клиента в чужое касание переносит только тот, кто его ведёт, —
  // правило то же, что у «Клиент отказался» (mayClose). Иначе любой
  // сотрудник мог вписать коллеге «ответ клиента», и модель отвечала бы на
  // слова, которых клиент не писал.
  if (!mayClose({ ...prospect, handled_by: await handledBy(id) }, staff)) {
    return { ok: false, why: "Это касание ведёт другой сотрудник.", code: "not_yours" };
  }
  if (prospect.message && isOwnMessage(text, prospect.message)) {
    return { ok: false, why: "Это наше же сообщение. Вставьте то, что ответил клиент.", code: "own_message" };
  }

  const hit = await recordManualInbound(id, text);
  if (!hit.matched) return { ok: false, why: "Такого сайта в списке уже нет.", code: "gone" };

  await record("prospect.manual_reply", {
    actorStaffId: staff.id,
    targetType: "prospect",
    targetId: id,
    ip,
    meta: { host: hit.host, verdict: hit.verdict },
  });
  return { ok: true };
}

/**
 * Лид из касания — сразу закреплён за отправившим.
 *
 * Пишется напрямую, а не через saveLead: там квалификация ассистента с
 * баллами и грейдами, а здесь ничего этого ещё нет — есть сайт, находки и
 * человек, которому написали. Выдуманные грейды в такой строке были бы
 * враньём, поэтому все неизвестные поля стоят в худшее.
 */
async function createOutreachLead(
  prospect: Prospect,
  staff: Staff,
  message: string,
  requestNo: string,
  route: Route,
): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;

  const findings = prospect.findings.slice(0, 4).map((f) => f.title).join("; ");
  const { data, error } = await db
    .from("leads")
    .insert({
      source: "outreach",
      request_no: requestNo,
      locale: "ru",
      contact_name: prospect.label ?? prospect.host,
      company: prospect.label,
      contact_handle: route.target,
      // Раньше здесь стояло «telegram» независимо от того, куда мы на самом
      // деле собирались писать. Менеджер, открыв такой лид, шёл искать
      // адресата в телеграме, которого там не было.
      contact_kind: route.kind === "handle" ? "telegram" : "phone",
      niche: prospect.label ?? prospect.host,
      niche_tier: 3,
      expertise: "medium",
      services: ["web-development"],
      budget: "B3",
      authority: "A3",
      need: "N3",
      timing: "T3",
      intent: "exploring",
      score: 0,
      grade: "D",
      priority: "nurture",
      breakdown: {},
      summary: {
        client: prospect.label ?? prospect.host,
        request: `Холодное касание по сайту ${prospect.host}. Нашли: ${findings}.`,
        niche: prospect.label ?? prospect.host,
        expertise: "не выяснено — разговора ещё не было",
        budget: "не выяснено — разговора ещё не было",
        authority: "не выяснено — разговора ещё не было",
        need: "не выяснено — пишем первыми, запроса от клиента не было",
        timing: "не выяснено — разговора ещё не было",
      },
      notes: `Первое сообщение отправлено ${staff.display_name} с рабочего аккаунта:\n\n${message}`,
      opening_line: message,
      already_told: [`Разобрали сайт ${prospect.host}`, ...prospect.findings.slice(0, 3).map((f) => f.title)],
      avoid_asking: [],
      transcript: [{ role: "assistant", content: message }],
      status: "taken",
      assigned_staff_id: staff.id,
      assigned_to: staff.username ? `@${staff.username}` : staff.display_name,
      assigned_at: new Date().toISOString(),
    })
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("касания: не завёл лид", error.message);
    return null;
  }
  return data ? String(data.id) : null;
}

/** Кто нажал «Отвечать самому»: этой колонки нет в COLUMNS. */
async function handledBy(id: string): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("prospects").select("handled_by").eq("id", id).maybeSingle();
  return (data?.handled_by as string | null | undefined) ?? null;
}

type SkipActor = Pick<Staff, "id" | "role" | "office" | "section_access" | "sections_off">;

function mayReview(staff: SkipActor, assigned: string | null) {
  return opens(staff, "/admin/prospect") && (
    (staff.role === "admin" && staff.office === "all") ||
    (staff.role === "head" && staff.office === "uz_ge" && (!assigned || assigned === staff.id))
  );
}

/** Снять только ту карточку, которую проверили. Потеря гонки не даёт замену. */
export async function skipProspect(id: string, reason: string, staff: SkipActor): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const before = await skipAllowed(db, id, staff);
  if (!before) return false;
  const change = db
    .from("prospects")
    .update({ status: "skipped", skip_reason: reason.trim().slice(0, 300) || null })
    .eq("id", id)
    .eq("status", before.status)
    .is("closed_reason", null)
    .is("sent_at", null);
  for (const key of ["claimed_by", "touched_by", "handled_by", "autopilot_at", "lead_id"] as const) {
    if (before[key] == null) change.is(key, null);
    else change.eq(key, before[key]);
  }
  const { data, error } = await change.select("id");
  return !error && data?.length === 1;
}

async function skipAllowed(
  db: NonNullable<ReturnType<typeof serviceClient>>,
  id: string,
  staff: SkipActor,
) {
  const { data: p, error } = await db.from("prospects")
    .select("office, status, claimed_by, touched_by, handled_by, autopilot_at, lead_id")
    .eq("id", id).in("status", ["new", "contacting", "manual"]).maybeSingle();
  if (error || !p) return null;
  if (p.status === "manual" && p.autopilot_at) {
    return p.office === "uz_ge" && mayReview(staff, p.claimed_by) ? p : null;
  }
  if (staff.role === "admin" || staff.role === "head") return p;
  const { data: portion, error: portionErr } = await db
    .from("touch_portions")
    .select("staff_id")
    .eq("day", todayInTashkent(new Date()))
    .eq("prospect_id", id)
    .maybeSingle();
  if (portionErr) return null;
  return maySkip(
    { claimed_by: p.claimed_by, touched_by: p.touched_by, handled_by: p.handled_by },
    portion?.staff_id ?? null,
    staff,
  ) ? p : null;
}

/**
 * «Клиент отказался» / «Игнорирует»: касание уходит из работы.
 *
 * Что именно делается — ровно то, что иначе продолжало бы требовать
 * внимания: модель больше не отвечает и бот не дожимает (ai_handling), уже
 * поставленные в очередь дожим и ответ не уходят, лид закрывается
 * «проиграли» — это снимает автонапоминания, — а в «Касаниях» карточка
 * уходит из тех, что в работе (lib/admin/outreach-view). Статус касания не
 * трогается: написали на самом деле, и порция, план и «два в час» это
 * помнят.
 *
 * Если клиент потом всё же напишет, его ответ найдётся как обычно и придёт
 * тому, кто вёл, — см. saveInbound.
 */
export type CloseResult =
  | { ok: true; host: string | null; leadClosed: boolean }
  | { ok: false; why: string; code: TouchError };

export async function closeTouch(
  id: string,
  reason: CloseReason,
  staff: Staff,
  ip: string,
  via: ActionSource = "panel",
): Promise<CloseResult> {
  const db = serviceClient();
  if (!db) return { ok: false, why: "База недоступна.", code: "db" };
  if (!isCloseReason(reason)) return { ok: false, why: "Неизвестная причина.", code: "unknown_reason" };

  const { data: p } = await db
    .from("prospects")
    .select("id, host, label, status, closed_reason, claimed_by, touched_by, handled_by, lead_id")
    .eq("id", id)
    .maybeSingle();
  if (!p) return { ok: false, why: "Такого касания уже нет.", code: "touch_gone" };
  if (isCloseReason(String(p.closed_reason ?? ""))) {
    return {
      ok: false,
      why: `Уже отмечено: ${CLOSE_TEXT[p.closed_reason as CloseReason].label}.`,
      code: p.closed_reason === "refused" ? "closed_refused" : "closed_ignored",
    };
  }
  if (!canClose({ status: String(p.status) })) {
    return {
      ok: false,
      why:
        p.status === "sending"
          ? "Письмо ещё в очереди бота — отметьте, когда оно уйдёт."
          : "Сначала отметьте касание: «Связался сам» или «Отправить».",
      code: p.status === "sending" ? "still_queued" : "not_touched",
    };
  }
  const who = {
    claimed_by: (p.claimed_by as string | null) ?? null,
    touched_by: (p.touched_by as string | null) ?? null,
    handled_by: (p.handled_by as string | null) ?? null,
  };
  if (!mayClose(who, staff)) return { ok: false, why: "Это касание ведёт другой сотрудник.", code: "not_yours" };

  const { data: updated, error } = await db
    .from("prospects")
    .update({
      closed_reason: reason,
      letter_wanted: null,
      letter_wanted_at: null,
      boss_promised_at: null,
      closed_at: new Date().toISOString(),
      closed_by: staff.id,
      ai_handling: false,
      handover_reason: CLOSE_TEXT[reason].handover,
    })
    .eq("id", id)
    .eq("status", "sent")
    .is("closed_reason", null)
    .select("id");
  if (error) return { ok: false, why: "Не получилось отметить.", code: "mark_failed" };
  if (!updated?.length) return { ok: false, why: "Уже отмечено.", code: "already_closed" };

  // Дожим или ответ модели, стоящий в очереди скаута, после отказа уходить
  // не должен: следующее сообщение после «не пишите» — ровно то, за что
  // блокируют рабочий аккаунт.
  await db
    .from("outreach_messages")
    .update({ status: "failed", failure: `не отправлено: ${CLOSE_TEXT[reason].label}` })
    .eq("prospect_id", id)
    .eq("direction", "out")
    .eq("status", "queued");

  let leadClosed = false;
  const leadId = (p.lead_id as string | null) ?? null;
  if (leadId) {
    const { data: lead } = await db.from("leads").select("status").eq("id", leadId).maybeSingle();
    if (closesLead(lead?.status as string | undefined)) {
      leadClosed = (await setStatus(leadId, "lost", staff, ip, via)).ok;
    }
  }

  await record("prospect.closed", {
    actorStaffId: staff.id,
    targetType: "prospect",
    targetId: id,
    ip,
    meta: { host: p.host, reason, via, lead: leadId, lead_closed: leadClosed },
  });
  return { ok: true, host: (p.host as string | null) ?? (p.label as string | null) ?? null, leadClosed };
}
