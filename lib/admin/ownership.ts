import { lockedAfterPay } from "@/lib/admin/leadgen-lock";
import { seesEveryone } from "@/lib/admin/roles";
import { record } from "@/lib/admin/audit";
import { mayTake } from "@/lib/admin/lead-queue";
import { closeOfferAfterTake, nightShareFor, openQueue, queueState } from "@/lib/admin/lead-queue-store";
import { staffById, type Staff } from "@/lib/admin/session";
import { esc, sendMessage } from "@/lib/qualify/telegram";
import { talkFollowsLead } from "@/lib/admin/talk-follows-lead";
import type { ChatMessage } from "@/lib/qualify/types";
import { STATUSES } from "@/lib/admin/leads";
import { serviceClient } from "@/lib/supabase";

/**
 * Через сколько часов после взятия лида напомнить о нём, если менеджер
 * ничего не поменял.
 *
 * Четыре часа, а не сутки: лид, пришедший утром и не тронутый до вечера,
 * к следующему дню уже остыл — человек за это время написал ещё в три
 * места. Напоминание через сутки приходит вовремя только на бумаге.
 */
export const AUTO_REMINDER_HOURS = 4;

/**
 * Откуда пришло действие.
 *
 * Кнопка под брифом в Telegram и кнопка в панели делают одно и то же и
 * ходят через один и тот же код — иначе у лида было бы две несовместимые
 * истории владения. Но в журнале различать их нужно: «взял из чата, не
 * открывая карточку» и «взял, посмотрев переписку» — разные поступки, и
 * при разборе холодного лида это первое, что спрашивают.
 */
export type ActionSource = "panel" | "telegram";

export type OwnershipResult =
  | { ok: true }
  | { ok: false; reason: "offline" | "taken" | "forbidden" | "gone" | "failed" | "queued" | "share" | "paid" };

/**
 * Право менять лид: владелец или админ.
 *
 * Админ здесь не «начальник имеет право на всё», а вполне конкретный
 * случай: менеджер ушёл в отпуск, лид висит за ним, и разгрести это должен
 * кто-то ещё. Каждое такое действие попадает в журнал именем админа.
 */
export function canEdit(
  lead: { assigned_staff_id: string | null },
  staff: Staff,
): boolean {
  if (seesEveryone(staff.role)) return true;
  return lead.assigned_staff_id === staff.id;
}

/**
 * Открыть контакт и переписку: тот, за кем лид, руководитель и владелец, —
 * но свободного лида только владелец.
 *
 * Руководитель тоже стоит в очереди. Пока лид свободен, контакт без
 * «Взять себе» — это обход очереди: открыл, написал клиенту, и лид достался
 * не тому, чья очередь. Ник в карточке от него уже скрывали, а кнопка
 * «Показать контакт» оставалась — правило держалось на одном поле из двух.
 * Владелец вне очереди и видит всё.
 */
export function canReveal(lead: { assigned_staff_id: string | null }, staff: Staff): boolean {
  if (staff.role === "admin") return true;
  if (!lead.assigned_staff_id) return false;
  return canEdit(lead, staff);
}

/**
 * Видит ли сотрудник этого лида вообще.
 *
 * Менеджеру чужой взятый лид не показывается: у него своя очередь, и
 * читать чужую переписку ему незачем. Свободный виден всем — его затем и
 * держат в общей очереди.
 */
export function canSeeLead(lead: { assigned_staff_id: string | null }, staff: Staff): boolean {
  if (seesEveryone(staff.role)) return true;
  return lead.assigned_staff_id === null || lead.assigned_staff_id === staff.id;
}

/** Ник для колонки «ведёт»: по нему менеджера узнают в списке. */
export function handleOf(staff: Staff): string {
  return staff.username ? `@${staff.username}` : staff.display_name;
}

// ───────────────────────────────────────────────────────────────────────────
// Взять, отпустить, передать
// ───────────────────────────────────────────────────────────────────────────

/**
 * Взять лида себе.
 *
 * Условие `assigned_staff_id is null` стоит в самом update, а не в
 * отдельной проверке перед ним. Это и есть весь смысл: два менеджера,
 * нажавшие кнопку одновременно, — обычное дело в первые минуты после
 * горячего лида, и «прочитать, потом записать» отдало бы лида обоим.
 * Здесь проигравший получает честное «уже взят», а не молчаливую перезапись
 * чужого имени.
 */
export async function takeLead(
  leadId: string,
  staff: Staff,
  ip: string,
  via: ActionSource = "panel",
): Promise<OwnershipResult> {
  const db = serviceClient();
  if (!db) return { ok: false, reason: "offline" };

  // Очередь: лид, предложенный другому, в его полчаса не берёт никто, кроме
  // владельца. Проверка здесь, а не в кнопке: взять лида можно и из бота, и
  // из панели, и запрет, живущий в одном из них, обходился бы другим.
  const queue = await queueState(leadId);
  // Ночной лид — по равной доле: счёт за месяц нужен только ему, и только
  // тем, кто в очереди. Владелец вне её, у «Без лимита лидов» потолка нет.
  const share = queue.fairShare ? await nightShareFor(staff) : null;
  const verdict = mayTake({
    office: staff.office,
    role: staff.role,
    staffId: staff.id,
    offers: queue.offers,
    openedAt: queue.openedAt,
    now: new Date(),
    share,
    waitingSince: queue.openedAt,
  });
  if (!verdict.ok) return { ok: false, reason: verdict.reason };

  const now = new Date().toISOString();
  const { data, error } = await db
    .from("leads")
    .update({
      assigned_staff_id: staff.id,
      assigned_to: handleOf(staff),
      assigned_at: now,
      status: "taken",
    })
    .eq("id", leadId)
    .is("assigned_staff_id", null)
    .select("id, auto_reminder")
    .maybeSingle();

  if (error) {
    console.error("admin: не взял лида", error.message);
    return { ok: false, reason: "failed" };
  }
  if (!data) return { ok: false, reason: "taken" };

  // Лид из касания берут вместе с разговором: иначе ответы клиента и дожим
  // остались бы у того, кто вёл его раньше.
  const talk = await talkFollowsLead(leadId, staff.id);

  await record("lead.taken", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: leadId,
    ip,
    meta: talk ? { via, talk } : { via },
  });

  // Предложение по лиду закрывается: взял тот, кому предложено, или владелец
  // вне очереди. Иначе свип через полчаса «передал бы дальше» уже взятый лид.
  await closeOfferAfterTake(leadId, staff.id);

  // Автонапоминание ставится сразу, а не когда-нибудь потом: смысл его в
  // том, чтобы взятый и забытый лид всплыл сам.
  if (data.auto_reminder !== false) {
    await createReminder(leadId, staff, {
      dueAt: new Date(Date.now() + AUTO_REMINDER_HOURS * 3600_000).toISOString(),
      kind: "auto",
      note: "Взят в работу — что дальше?",
      ip,
    });
  }

  return { ok: true };
}

/**
 * Отдать свободного лида человеку — владелец и руководитель, с «Главной».
 *
 * Владелец, 13.10.2026: кнопка «Отдать» у строки «тёплый без хозяина» в
 * «Требует внимания». Передача (transfers.ts) свободного лида не двигает —
 * у него нет хозяина, у которого просить. Здесь, как в takeLead, условие
 * «ничей» стоит в самом update: успел взять кто-то другой — честное
 * «уже взят». Человеку — строка в Telegram, лид сразу его.
 */
export async function giveLead(
  leadId: string,
  targetId: string,
  actor: Staff,
  ip: string,
): Promise<{ ok: true; target: Staff } | { ok: false; reason: "forbidden" | "gone" | "taken" | "offline" | "failed" }> {
  if (!seesEveryone(actor.role)) return { ok: false, reason: "forbidden" };
  const db = serviceClient();
  if (!db) return { ok: false, reason: "offline" };
  const target = await staffById(targetId);
  if (!target) return { ok: false, reason: "gone" };

  const { data, error } = await db
    .from("leads")
    .update({ assigned_staff_id: target.id, assigned_to: handleOf(target), assigned_at: new Date().toISOString(), status: "taken" })
    .eq("id", leadId)
    .is("assigned_staff_id", null)
    .select("id, auto_reminder, request_no, company")
    .maybeSingle();
  if (error) {
    console.error("admin: не отдал лида", error.message);
    return { ok: false, reason: "failed" };
  }
  if (!data) return { ok: false, reason: "taken" };

  const talk = await talkFollowsLead(leadId, target.id);
  await record("lead.given", { actorStaffId: actor.id, targetType: "lead", targetId: leadId, ip, meta: { to: target.id, talk } });
  await closeOfferAfterTake(leadId, target.id);
  if (data.auto_reminder !== false) {
    await createReminder(leadId, target, {
      dueAt: new Date(Date.now() + AUTO_REMINDER_HOURS * 3600_000).toISOString(),
      kind: "auto",
      note: "Взят в работу — что дальше?",
      ip,
    });
  }
  const title = String(data.company || (data.request_no ? `№${data.request_no}` : "") || "лид");
  if (target.telegram_user_id) {
    await sendMessage(
      target.telegram_user_id,
      `🔥 <b>${esc(actor.display_name)}</b> отдал(а) вам тёплый лид <b>${esc(title)}</b>. Он уже ваш — откройте панель.`,
    ).catch(() => false);
  }
  return { ok: true, target };
}

/** Отпустить лида обратно в общую очередь. */
export async function releaseLead(
  leadId: string,
  staff: Staff,
  ip: string,
): Promise<OwnershipResult> {
  const db = serviceClient();
  if (!db) return { ok: false, reason: "offline" };

  const lead = await ownerOf(leadId);
  if (!lead) return { ok: false, reason: "gone" };
  if (!canEdit(lead, staff)) return { ok: false, reason: "forbidden" };

  const { error } = await db
    .from("leads")
    .update({
      assigned_staff_id: null,
      assigned_to: null,
      assigned_at: null,
      status: "new",
    })
    .eq("id", leadId);

  if (error) return { ok: false, reason: "failed" };

  // Висящие автонапоминания снимаются вместе с лидом: напоминать человеку
  // о том, что он больше не ведёт, — верный способ научить его не читать
  // напоминания вовсе.
  await cancelAutoReminders(leadId);

  // Отпущенный лид открыт всем. Без этого он остался бы в очереди, где
  // действующего предложения нет, — то есть его не смог бы взять никто.
  await openQueue(leadId);

  await record("lead.released", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: leadId,
    ip,
    meta: { previous_owner: lead.assigned_staff_id },
  });

  return { ok: true };
}

export async function setStatus(
  leadId: string,
  status: string,
  staff: Staff,
  ip: string,
  via: ActionSource = "panel",
): Promise<OwnershipResult> {
  if (!(STATUSES as readonly string[]).includes(status)) {
    return { ok: false, reason: "failed" };
  }

  const db = serviceClient();
  if (!db) return { ok: false, reason: "offline" };

  const lead = await ownerOf(leadId);
  if (!lead) return { ok: false, reason: "gone" };
  if (!canEdit(lead, staff)) return { ok: false, reason: "forbidden" };
  // Лидогенерация после оплаты — только владелец и руководитель (lib/admin/leadgen-lock.ts).
  if (await lockedAfterPay(leadId, staff)) return { ok: false, reason: "paid" };

  // «Новый» у закреплённого лида — противоречие: лид «новый», но чей-то, в
  // свободных его нет, и взять его никто не может. Так 23 сентября и вышло:
  // менеджер нажала «новый», продолжая работать с лидом. Отпустить лид —
  // это «Вернуть в очередь» (releaseLead), а не смена статуса.
  if (status === "new" && lead.assigned_staff_id) return { ok: false, reason: "failed" };

  // Любая смена статуса снимает пометку «бот закрыл сам» (lib/admin/lead-tidy.ts):
  // вернули в работу — пометка больше не про этот лид. И счёт бота с нуля:
  // статус ответил на его вопрос, а «ещё в работе» подряд оборвалось.
  const { error } = await db.from("leads").update({ status, tidy_auto_lost_at: null, tidy_first_asked_at: null, tidy_wait_streak: 0 }).eq("id", leadId);
  if (error) return { ok: false, reason: "failed" };

  // Сделка закрыта в любую сторону — напоминать больше не о чем.
  if (status === "won" || status === "lost" || status === "dropped") {
    await cancelAutoReminders(leadId);
  }

  // Возврат в новые — тот же случай, что и «отпустить»: лид открыт всем, а
  // не заперт в очереди без действующего предложения.
  if (status === "new") await openQueue(leadId);

  await record("lead.status_changed", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: leadId,
    ip,
    meta: { from: lead.status, to: status, via },
  });

  return { ok: true };
}

// ───────────────────────────────────────────────────────────────────────────
// Контакт
// ───────────────────────────────────────────────────────────────────────────

export type Contact = { handle: string | null; kind: string | null };

/**
 * Показать контакт клиента.
 *
 * Отдельным действием, а не полем в общем запросе, — именно поэтому в
 * lib/admin/leads.ts контакта нет вовсе. Разница не косметическая: пока
 * контакт приезжает вместе со списком, «кто видел контакты» означает «все,
 * кто открывал панель», и журнал бесполезен. Здесь у каждого раскрытия
 * есть имя, время и лид.
 *
 * Смотреть может только владелец лида или админ.
 */
export async function revealContact(
  leadId: string,
  staff: Staff,
  ip: string,
): Promise<Contact | null> {
  const db = serviceClient();
  if (!db) return null;

  const lead = await ownerOf(leadId);
  if (!lead || !canReveal(lead, staff)) return null;

  const { data } = await db
    .from("leads")
    .select("contact_handle, contact_kind")
    .eq("id", leadId)
    .maybeSingle();

  if (!data) return null;

  await db
    .from("leads")
    .update({ contact_revealed_at: new Date().toISOString(), contact_revealed_by: staff.id })
    .eq("id", leadId);

  await record("lead.contact_revealed", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: leadId,
    ip,
  });

  return {
    handle: (data.contact_handle as string | null) ?? null,
    kind: (data.contact_kind as string | null) ?? null,
  };
}

/**
 * Показать переписку с клиентом целиком.
 *
 * Тем же способом, что и контакт, и по той же причине. Полный разговор —
 * самое чувствительное, что у нас есть про клиента: там его оборот, его
 * сроки и то, что он думает о прошлом подрядчике. В выборке карточки
 * переписки нет намеренно (см. lib/admin/leads.ts), чтобы она не читалась
 * мимоходом; здесь у каждого чтения есть имя, время и лид.
 *
 * Раньше этот вопрос решался иначе: стенограмма уходила вторым сообщением
 * в общий чат отдела продаж — то есть её читали все и навсегда, а кто
 * именно прочитал, узнать было нельзя. Отсюда она убрана, и без этой
 * функции менеджер потерял бы контекст, за которым туда и заглядывал.
 */
export async function revealTranscript(
  leadId: string,
  staff: Staff,
  ip: string,
): Promise<ChatMessage[] | null> {
  const db = serviceClient();
  if (!db) return null;

  const lead = await ownerOf(leadId);
  if (!lead || !canReveal(lead, staff)) return null;

  const { data } = await db
    .from("leads")
    .select("transcript")
    .eq("id", leadId)
    .maybeSingle();

  if (!data) return null;

  await record("lead.transcript_viewed", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: leadId,
    ip,
  });

  const transcript = data.transcript;
  return Array.isArray(transcript) ? (transcript as ChatMessage[]) : [];
}

// ───────────────────────────────────────────────────────────────────────────
// Напоминания
// ───────────────────────────────────────────────────────────────────────────

export type Reminder = {
  id: string;
  lead_id: string;
  staff_id: string;
  due_at: string;
  note: string | null;
  kind: string;
  done_at: string | null;
  sent_at: string | null;
  /** Сколько раз свип пытался доставить и не смог. */
  attempts: number;
};

const REMINDER_COLUMNS =
  "id, lead_id, staff_id, due_at, note, kind, done_at, sent_at, attempts";

/**
 * После скольких неудач свип перестаёт пробовать.
 *
 * Предел попыток в lib/admin/lead-reminder-sweep — здесь значение
 * нужно, чтобы карточка показала «не доставлено» ровно тогда, когда свип
 * действительно сдался, а не раньше.
 */
export const DELIVERY_GIVE_UP = 5;

export async function createReminder(
  leadId: string,
  staff: Staff,
  options: { dueAt: string; note?: string | null; kind?: "manual" | "auto"; ip?: string },
): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;

  // Интерфейс показывает блок напоминаний только владельцу лида — значит и
  // сервер обязан требовать то же. Правило, которое держится тем, что
  // кнопку не нарисовали, не держится ничем: форму отправляют и без кнопки.
  //
  // Автоматическое напоминание ставится изнутри takeLead, когда лид уже
  // закреплён, поэтому проверка ему не мешает.
  const lead = await ownerOf(leadId);
  if (!lead || !canEdit(lead, staff)) return false;

  // Повтор того же напоминания в пределах пары минут — это не второе
  // напоминание, а второе нажатие. 23 сентября кнопка «Поставить» за
  // тридцать секунд записала одно и то же 23 раза, и назавтра человеку
  // пришли бы 23 одинаковых сообщения разом.
  if (await sameReminderJustMade(leadId, staff.id, options.note ?? null)) return true;

  const { error } = await db.from("lead_reminders").insert({
    lead_id: leadId,
    staff_id: staff.id,
    due_at: options.dueAt,
    note: options.note ?? null,
    kind: options.kind ?? "manual",
  });

  if (error) {
    console.error("admin: не поставил напоминание", error.message);
    return false;
  }

  await record("reminder.created", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: leadId,
    ip: options.ip ?? null,
    meta: { due_at: options.dueAt, kind: options.kind ?? "manual" },
  });
  return true;
}

/** Окно, в котором одинаковое напоминание считается повторным нажатием. */
export const DUPLICATE_WINDOW_MS = 2 * 60_000;

async function sameReminderJustMade(leadId: string, staffId: string, note: string | null): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  let query = db
    .from("lead_reminders")
    .select("id")
    .eq("lead_id", leadId)
    .eq("staff_id", staffId)
    .is("done_at", null)
    .is("cancelled_at", null)
    .gte("created_at", new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString())
    .limit(1);
  query = note === null ? query.is("note", null) : query.eq("note", note);
  const { data } = await query;
  return Boolean(data?.length);
}

/** Живые напоминания по лиду — то, что видно в карточке. */
export async function remindersFor(leadId: string): Promise<Reminder[]> {
  const db = serviceClient();
  if (!db) return [];

  const { data } = await db
    .from("lead_reminders")
    .select(REMINDER_COLUMNS)
    .eq("lead_id", leadId)
    .is("cancelled_at", null)
    .order("due_at", { ascending: true });

  return (data ?? []) as unknown as Reminder[];
}

export async function completeReminder(
  reminderId: string,
  staff: Staff,
  ip: string,
  via: ActionSource = "panel",
): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;

  // В личке бот меняет только собственные напоминания сотрудника.
  let query = db
    .from("lead_reminders")
    .update({ done_at: new Date().toISOString() })
    .eq("id", reminderId)
    .is("done_at", null)
    .is("cancelled_at", null);

  if (via === "telegram" || !seesEveryone(staff.role)) query = query.eq("staff_id", staff.id);

  const { data, error } = await query.select("id, lead_id").maybeSingle();
  if (error || !data) return false;

  await record("reminder.done", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: data.lead_id as string,
    ip,
  });
  return true;
}

/**
 * Отложить напоминание.
 *
 * Отдельная функция, а не «закрыть и создать новое»: у отложенного
 * напоминания должна остаться та же строка и та же история, иначе в
 * карточке накапливается лесенка из закрытых напоминаний об одном и том
 * же, и понять по ней, сколько раз человек откладывал разговор, нельзя.
 *
 * Счётчик попыток обнуляется вместе со сроком: прошлые неудачи доставки
 * относились к прошлому сроку, и тащить их дальше — значит однажды
 * получить напоминание, которое никогда не отправят.
 */
export async function snoozeReminder(
  reminderId: string,
  staff: Staff,
  hours: number,
  ip: string,
  via: ActionSource = "panel",
): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 30) return false;

  const dueAt = new Date(Date.now() + hours * 3600_000).toISOString();

  // Ограничение для кнопки в личке — в самом UPDATE, как в completeReminder.
  let query = db
    .from("lead_reminders")
    .update({ due_at: dueAt, sent_at: null, attempts: 0, last_attempt_at: null })
    .eq("id", reminderId)
    .is("done_at", null)
    .is("cancelled_at", null);

  if (via === "telegram" || !seesEveryone(staff.role)) query = query.eq("staff_id", staff.id);

  const { data, error } = await query.select("id, lead_id").maybeSingle();
  if (error || !data) return false;

  await record("reminder.created", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: data.lead_id as string,
    ip,
    meta: { snoozed_hours: hours, due_at: dueAt },
  });
  return true;
}

/**
 * Тумблер автонапоминаний у лида.
 *
 * Выключение снимает только автоматические: то, что менеджер поставил
 * руками, система отменять не вправе — он поставил это себе, а не ей.
 */
export async function setAutoReminder(
  leadId: string,
  enabled: boolean,
  staff: Staff,
  ip: string,
): Promise<OwnershipResult> {
  const db = serviceClient();
  if (!db) return { ok: false, reason: "offline" };

  const lead = await ownerOf(leadId);
  if (!lead) return { ok: false, reason: "gone" };
  if (!canEdit(lead, staff)) return { ok: false, reason: "forbidden" };

  const { error } = await db
    .from("leads")
    .update({ auto_reminder: enabled })
    .eq("id", leadId);
  if (error) return { ok: false, reason: "failed" };

  if (!enabled) await cancelAutoReminders(leadId);

  await record("lead.auto_reminder_toggled", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: leadId,
    ip,
    meta: { enabled },
  });

  return { ok: true };
}

export async function cancelAutoReminders(leadId: string): Promise<void> {
  const db = serviceClient();
  if (!db) return;

  await db
    .from("lead_reminders")
    .update({ cancelled_at: new Date().toISOString() })
    .eq("lead_id", leadId)
    .eq("kind", "auto")
    .is("done_at", null)
    .is("sent_at", null)
    .is("cancelled_at", null);
}

// ───────────────────────────────────────────────────────────────────────────

type Owner = { assigned_staff_id: string | null; status: string };

async function ownerOf(leadId: string): Promise<Owner | null> {
  const db = serviceClient();
  if (!db) return null;

  const { data } = await db
    .from("leads")
    .select("assigned_staff_id, status")
    .eq("id", leadId)
    .maybeSingle();

  return (data as Owner | null) ?? null;
}
