import { normalizeHandle } from "@/lib/admin/outreach-talk";
import { contactsFrom, normalizePhone } from "@/lib/audit/contacts";
import type { serviceClient } from "@/lib/supabase";

type Db = NonNullable<ReturnType<typeof serviceClient>>;
type AutoCard = {
  office: string;
  autopilot_at: string;
  target: string;
  contacts: unknown;
  target_user_id: string | number | null;
  dispatch_by: string | null;
  dispatch_at: string | null;
};

const FAILED_CHECK = "Не удалось сверить карточку. Не связываться до проверки.";

type Identity = Pick<AutoCard, "contacts" | "target" | "target_user_id">;
type Match = "refused" | "duplicate" | "unknown" | null;
const MAX_CHECK = 20;

function keys(card: Identity) {
  const contacts = contactsFrom(card.contacts);
  const phones = new Set<string>();
  const handles = new Set<string>();
  for (const raw of [card.target, ...contacts.phones, ...contacts.whatsapp]) {
    const phone = /^[+\d\s()-]+$/.test(raw) && normalizePhone(raw);
    if (phone) phones.add(phone);
  }
  for (const raw of [card.target, ...contacts.telegram]) {
    const handle = normalizeHandle(raw);
    if (/^[a-z][a-z0-9_]{2,31}$/.test(handle)) handles.add(handle);
  }
  const peer = /^\d+$/.test(String(card.target_user_id)) ? String(card.target_user_id) : null;
  return { peer, phones, handles };
}

/** PostgREST отбирает кандидатов. У Telegram регистр не важен, а у телефона
 * возможны пробелы, дефисы и местная запись без +998. Ни LIKE, ни совпадение
 * части имени сами по себе не доказывают, что это один человек. */
export function contactChecks(card: Identity): string[] {
  const { phones, handles, peer } = keys(card);
  const filters: string[] = [];
  if (peer) filters.push(`target_user_id.eq.${peer}`);
  for (const phone of phones) {
    const digits = phone.replace(/^\+998(?=\d{9}$)|^\+/, "");
    const pattern = "*" + digits.split("").join("*") + "*";
    filters.push(`target.like.${pattern}`, `contacts->>phones.like.${pattern}`, `contacts->>whatsapp.like.${pattern}`);
  }
  for (const handle of handles) {
    filters.push(`target.ilike.*${handle}*`, `contacts->>telegram.ilike.*${handle}*`);
  }
  return filters;
}

/** Только идентификаторы для сверки внутри офиса. Вручную проверяем и дубли,
 * перед отправкой — только отказы, включая отказ по самой карточке. */
export async function contactConflict(
  db: Db, card: Identity & { office: string }, duplicateOf?: string,
): Promise<Match> {
  const checks = contactChecks(card);
  if (!checks.length || !card.office) return "unknown";
  const current = keys(card);
  let query = db.from("prospects")
    .select("target, target_user_id, closed_reason, telegram:contacts->telegram, phones:contacts->phones, whatsapp:contacts->whatsapp")
    .eq("office", card.office);
  query = duplicateOf ? query.neq("id", duplicateOf) : query.eq("closed_reason", "refused");
  const { data, error } = await query.or(checks.join(",")).limit(MAX_CHECK + 1);
  if (error || !data) return "unknown";
  let found = false;
  for (const row of data) {
    const other = keys({ target: row.target ?? "", target_user_id: row.target_user_id, contacts: row });
    const same = (current.peer && current.peer === other.peer) ||
      [...current.phones].some(p => other.phones.has(p)) ||
      [...current.handles].some(h => other.handles.has(h));
    if (!same) continue;
    if (row.closed_reason === "refused") return "refused";
    found = true;
  }
  if (data.length > MAX_CHECK) return "unknown";
  return found ? "duplicate" : null;
}

/** Карточка автопрогона без лида. Назначение означает только разбор.
 * Независимо от проверки никогда не возвращаем manual в очередь. */
export async function routeAutoCard(
  db: Db, id: string, card: AutoCard, hand: string | null, next: string | null, note: string,
): Promise<"manual" | "phone" | null> {
  if (card.office !== "uz_ge" || !card.autopilot_at || !card.target) return null;
  const contacts = contactsFrom(card.contacts);
  const keepOriginal = /^[+\d\s()-]+$/.test(card.target) && ![...contacts.phones, ...contacts.whatsapp].includes(card.target);
  const match = await contactConflict(db, card, id).catch(() => "unknown" as const);
  let reason = match === "refused" ? "Клиент уже отказался. Не связываться."
    : match === "duplicate" ? "Контакт встречается в другой карточке. Проверить дубль до связи."
    : match === "unknown" ? FAILED_CHECK : null;
  if (!reason && keepOriginal) reason = "Номер изменился после постановки в очередь. Сверить контакты.";
  if (!reason && (!hand || !/^[+\d\s()-]+$/.test(hand) || !normalizePhone(hand))) reason = "Нет подходящего номера. Сверить контакты.";

  // До UPDATE проверяем исходную бронь, автора и отсутствие лида. При гонке
  // оставляем запись тому, кто успел взять, закрыть или отправить карточку.
  const change = (patch: Record<string, unknown>) => {
    let q = db.from("prospects").update({ ...patch, dispatch_by: null, dispatch_at: null })
      .eq("id", id).eq("office", card.office).eq("status", "sending")
      .eq("target", card.target).eq("autopilot_at", card.autopilot_at).eq("ai_handling", true)
      .is("closed_reason", null).is("claimed_by", null).is("touched_by", null)
      .is("lead_id", null).is("sent_at", null).is("autopilot_replied_at", null);
    q = card.dispatch_by ? q.eq("dispatch_by", card.dispatch_by) : q.is("dispatch_by", null);
    q = card.dispatch_at ? q.eq("dispatch_at", card.dispatch_at) : q.is("dispatch_at", null);
    return q.select("id");
  };

  if (!reason && next) {
    const { data } = await change({ target_kind: "phone", target: next, failure: note.slice(0, 500) });
    return data?.length ? "phone" : null;
  }

  let head: string | null = null;
  if (!reason) {
    const heads = await Promise.resolve(db.from("staff").select("id, office")
      .eq("role", "head").eq("is_active", true).eq("office", card.office)).catch(() => null);
    // В служебном контексте officeFetch показывает также общих сотрудников.
    const local = heads?.data?.filter((row) => row.office === card.office);
    if (heads?.error || !local) reason = FAILED_CHECK;
    else if (!local.length) reason = "Нет активного руководителя офиса. Проверить назначение.";
    else if (local.length > 1) reason = "В офисе несколько руководителей. Выбрать вручную.";
    else head = String(local[0].id);
  }

  const { data } = await change({
    status: "manual", target_kind: "manual", ai_handling: false,
    target: keepOriginal ? card.target : head ? hand : null,
    ...(head ? { claimed_by: head, claimed_at: new Date().toISOString() } : {}),
    failure: [reason ?? "Руководителю на разбор. Связь с клиентом не подтверждена.", note].join(" ").slice(0, 500),
  });
  return data?.length ? "manual" : null;
}
