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

/** Фильтр PostgREST строится только из проверенных телефонов, имён и ID.
 * У отказавшегося адресатом мог быть @адрес, а номер остался в contacts. */
export function contactChecks(card: Pick<AutoCard, "contacts" | "target" | "target_user_id">): string[] {
  const contacts = contactsFrom(card.contacts);
  const filters = new Set<string>();
  const numbers = [card.target, ...contacts.phones, ...contacts.whatsapp];
  for (const raw of numbers) {
    if (!/^[+\d\s()-]+$/.test(raw)) continue;
    const phone = normalizePhone(raw);
    if (!phone) continue;
    for (const value of [phone, phone.slice(1)]) {
      filters.add(`target.eq.${value}`);
      filters.add(`contacts->phones.cs.["${value}"]`);
      filters.add(`contacts->whatsapp.cs.["${value}"]`);
    }
  }
  for (const raw of [card.target, ...contacts.telegram]) {
    const handle = normalizeHandle(raw);
    if (!/^[a-z][a-z0-9_]{2,31}$/.test(handle)) continue;
    filters.add(`target.ilike.@${handle}`);
    filters.add(`target.ilike.${handle}`);
    filters.add(`contacts->telegram.cs.["@${handle}"]`);
    filters.add(`contacts->telegram.cs.["${handle}"]`);
  }
  if (/^\d+$/.test(String(card.target_user_id))) filters.add(`target_user_id.eq.${card.target_user_id}`);
  return [...filters];
}

async function conflict(db: Db, id: string, card: AutoCard): Promise<string | null> {
  const checks = contactChecks(card);
  if (!checks.length) return "В карточке нет контакта для сверки.";
  const { data, error } = await db.from("prospects").select("closed_reason")
    .eq("office", card.office).neq("id", id).or(checks.join(",")).limit(20);
  if (error || !data) return FAILED_CHECK;
  if (data.some((row) => row.closed_reason === "refused")) return "Клиент уже отказался. Не связываться.";
  return data.length ? "Контакт встречается в другой карточке. Проверить дубль до связи." : null;
}

/** Карточка автопрогона без лида. Назначение означает только разбор.
 * Независимо от проверки никогда не возвращаем manual в очередь. */
export async function routeAutoCard(
  db: Db, id: string, card: AutoCard, hand: string | null, next: string | null, note: string,
): Promise<"manual" | "phone" | null> {
  if (card.office !== "uz_ge" || !card.autopilot_at || !card.target) return null;
  const contacts = contactsFrom(card.contacts);
  const keepOriginal = /^[+\d\s()-]+$/.test(card.target) && ![...contacts.phones, ...contacts.whatsapp].includes(card.target);
  let reason = await conflict(db, id, card).catch(() => FAILED_CHECK);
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
