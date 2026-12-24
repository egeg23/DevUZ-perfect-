import { serviceClient } from "@/lib/supabase";

/**
 * Сообщения себе в «Избранное» аккаунта скаута.
 *
 * Владелец, 06.11.2026, на ссылки на группы, которые бот прислал ему в личку:
 * «Перешли все сообщения на аккаунт скаута, зачем на мой? Я со своего что ль
 * подписываться буду?». Бот студии написать аккаунту скаута не может, пока
 * тот сам не открыл бота, а скаут в своё «Избранное» пишет и так (кружки,
 * circle-store). Строка `stats_snapshots` «scout-saved:<имя>» с теми же
 * текстами, что у client-outbox: `{ items: [{ kind: "text", name, text }] }`.
 * Скаут берёт строку (ключ → «scout-saved-sending:»), шлёт тексты по порядку
 * и ставит «scout-saved-sent:» или «-failed:». Чужим людям — ничего.
 */

export const SAVED_PREFIX = "scout-saved:";
/**
 * Та же очередь, но в группу с клиентом: «scout-care:<имя>» с `{ chat, items }`.
 * Кладёт только сводка обслуживания CZECHFARM (lib/czechfarm/care.ts), и скаут
 * пишет только в чат, в названии которого есть CARE_TITLE: ошибка в номере не
 * отправит сводку чужим людям.
 */
export const CARE_PREFIX = "scout-care:";
export const CARE_TITLE = "czechfarm";
/** Пауза между сообщениями: Telegram не любит пачку в один чат. */
export const SAVED_GAP_MS = 1500;
/** Предел текста одного сообщения (Telegram — 4096). */
export const SAVED_TEXT_MAX = 3500;

/** Тексты строки по порядку; мусор и пустое — мимо. */
export function savedTexts(payload: unknown): string[] {
  const items = (payload as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => (item as { kind?: unknown; text?: unknown }) ?? {})
    .filter((item) => item.kind === "text" && typeof item.text === "string")
    .map((item) => String(item.text).trim())
    .filter((text) => text.length > 0 && text.length <= SAVED_TEXT_MAX);
}

/** «scout-saved:» + sending → «scout-saved-sending:<имя>». */
const stateKey = (prefix: string, state: "sending" | "sent" | "failed", name: string) => `${prefix.slice(0, -1)}-${state}:${name}`;

/** Взять следующую строку — одну. null — нечего или база не ответила. */
export async function takeSaved(prefix = SAVED_PREFIX): Promise<{ name: string; texts: string[]; chat: string } | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data: rows, error } = await db
    .from("stats_snapshots")
    .select("key")
    .like("key", `${prefix}%`)
    .order("key")
    .limit(1);
  const key = rows?.[0]?.key ? String(rows[0].key) : null;
  if (error || !key) return null;
  const name = key.slice(prefix.length);
  // Переименование — замок: второй процесс строку уже не найдёт.
  const { data: claimed } = await db
    .from("stats_snapshots")
    .update({ key: stateKey(prefix, "sending", name) })
    .eq("key", key)
    .select("payload");
  if (!claimed?.length) return null;
  const chat = (claimed[0].payload as { chat?: unknown } | null)?.chat;
  return { name, texts: savedTexts(claimed[0].payload), chat: typeof chat === "string" ? chat : "" };
}

export async function finishSaved(name: string, sent: number, total: number, prefix = SAVED_PREFIX): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const ok = total > 0 && sent === total;
  await db
    .from("stats_snapshots")
    .update({
      key: stateKey(prefix, ok ? "sent" : "failed", name),
      payload: { sent, total, at: new Date().toISOString() },
      computed_at: new Date().toISOString(),
    })
    .eq("key", stateKey(prefix, "sending", name));
}
