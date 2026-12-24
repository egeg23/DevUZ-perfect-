import { record } from "@/lib/admin/audit";
import type { Staff } from "@/lib/admin/session";
import { messageWindow } from "@/lib/admin/tasks";
import { esc } from "@/lib/proto/instant/safe";
import { sendMessage } from "@/lib/qualify/telegram";
import { absoluteUrl } from "@/lib/seo";
import { serviceClient } from "@/lib/supabase";

/**
 * Заявки с devuz.work (игры для онлайн-казино).
 *
 * Владелец, 24.12.2026: «Devuz work менеджеры не обрабатывают. Заявки … вижу
 * только я». Поэтому они не лиды: ни строки в `leads`, ни очереди, ни счёта
 * ступеней. Лежат в `stats_snapshots`, карточка и список — только роли admin.
 */

export const BRIEF_PREFIX = "devuz-work:";
/** Сайт до 24.12.2026 слал источник «form», поэтому узнаём и по началу текста. */
const BRIEF_TEXT = "Заявка с devuz.work";

export type IgamingBrief = { company: string; contact: string; message: string; at: string; told_at: string | null };
export type StoredBrief = IgamingBrief & { key: string };

export function isIgamingBrief(source: unknown, message: string): boolean {
  return source === "devuz-work" || message.startsWith(BRIEF_TEXT);
}

export function readBrief(value: unknown): IgamingBrief | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.contact !== "string" || typeof v.at !== "string") return null;
  return {
    company: typeof v.company === "string" ? v.company : "",
    contact: v.contact,
    message: typeof v.message === "string" ? v.message : "",
    at: v.at,
    told_at: typeof v.told_at === "string" ? v.told_at : null,
  };
}

export function briefCard(row: IgamingBrief, listUrl: string): string {
  return [
    "🎰 <b>Заявка с devuz.work</b> · видите только вы",
    esc(row.company || "компания не указана"),
    `Контакт: ${esc(row.contact)}`,
    row.message ? esc(row.message) : null,
    `Все заявки: ${listUrl}`,
  ]
    .filter((s) => s !== null)
    .join("\n");
}

export async function saveBrief(input: { company: string; contact: string; message: string }, now: Date = new Date()): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const key = `${BRIEF_PREFIX}${crypto.randomUUID()}`;
  const payload: IgamingBrief = { ...input, at: now.toISOString(), told_at: null };
  const { error } = await db.from("stats_snapshots").insert({ key, payload, computed_at: now.toISOString() });
  if (error) {
    console.error("devuz.work: заявка не записана", error.message);
    return null;
  }
  return key;
}

/** Список — только владельцу: проверка здесь, а не на странице. */
export async function listBriefs(staff: Pick<Staff, "role">): Promise<StoredBrief[]> {
  const db = serviceClient();
  if (!db || staff.role !== "admin") return [];
  const { data, error } = await db
    .from("stats_snapshots")
    .select("key, payload")
    .like("key", `${BRIEF_PREFIX}%`)
    .order("computed_at", { ascending: false })
    .limit(100);
  if (error) return [];
  return (data ?? []).flatMap((r) => {
    const row = readBrief(r.payload);
    return row ? [{ ...row, key: String(r.key) }] : [];
  });
}

export async function dropBrief(key: string, staff: Staff, ip: string): Promise<boolean> {
  const db = serviceClient();
  if (!db || staff.role !== "admin" || !/^devuz-work:[0-9a-f-]{36}$/.test(key)) return false;
  const { data, error } = await db.from("stats_snapshots").delete().eq("key", key).select("key");
  if (error || !data?.length) return false;
  await record("igaming.brief_dropped", { actorStaffId: staff.id, targetType: "brief", targetId: key.slice(BRIEF_PREFIX.length), ip });
  return true;
}

/**
 * Карточки владельцу: новая сразу, ночная — утром из свипа. Строка сначала
 * забирается (told_at), чтобы два прохода не послали её дважды.
 */
export async function tellBriefs(now: Date = new Date()): Promise<number> {
  if (!messageWindow(now)) return 0;
  const db = serviceClient();
  if (!db) return 0;
  const { data } = await db
    .from("stats_snapshots")
    .select("key, payload")
    .like("key", `${BRIEF_PREFIX}%`)
    .filter("payload->>told_at", "is", null)
    .limit(10);
  if (!data?.length) return 0;
  const { data: staff } = await db.from("staff").select("telegram_user_id").eq("is_active", true).eq("role", "admin");
  const chats = (staff ?? []).map((s) => Number(s.telegram_user_id)).filter(Boolean);
  let told = 0;
  for (const r of data) {
    const row = readBrief(r.payload);
    if (!row) continue;
    const { data: claimed } = await db
      .from("stats_snapshots")
      .update({ payload: { ...row, told_at: now.toISOString() } })
      .eq("key", r.key)
      .filter("payload->>told_at", "is", null)
      .select("key");
    if (!claimed?.length) continue;
    const sent = await Promise.all(
      chats.map((chat) => sendMessage(chat, briefCard(row, `${absoluteUrl("admin/inbox")}#devuz-work`)).catch(() => false)),
    );
    if (sent.some(Boolean)) told += 1;
    else await db.from("stats_snapshots").update({ payload: row }).eq("key", r.key);
  }
  return told;
}
