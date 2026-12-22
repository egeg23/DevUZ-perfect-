import { countryOf } from "@/lib/callhelper/openai-region";
import { cleanClosed, countryOpen } from "@/lib/callhelper/regions";
import { serviceClient } from "@/lib/supabase";

/** Закрытые регионы — `stats_snapshots` «callhelper-regions». Нет строки или база молчит — открыты все. */
const KEY = "callhelper-regions";
const FRESH_MS = 60_000;

let kept: { at: number; closed: string[] } | null = null;

export async function closedRegions(now = Date.now()): Promise<string[]> {
  if (kept && now - kept.at < FRESH_MS) return kept.closed;
  const db = serviceClient();
  if (!db) return [];
  const { data, error } = await db.from("stats_snapshots").select("payload").eq("key", KEY).maybeSingle();
  // База не ответила: держим прошлый выбор владельца, а не открываем закрытое.
  if (error) return kept?.closed ?? [];
  kept = { at: now, closed: cleanClosed((data?.payload as { closed?: unknown } | null)?.closed) };
  return kept.closed;
}

export async function saveClosedRegions(closed: string[], now = new Date()): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { error } = await db.from("stats_snapshots").upsert({ key: KEY, payload: { closed }, computed_at: now.toISOString() }, { onConflict: "key" });
  if (!error) kept = { at: now.getTime(), closed };
  return !error;
}

/** Открыт ли CallHelper для страны, из которой пришёл запрос. */
export async function regionOpen(headers: Headers): Promise<boolean> {
  const closed = await closedRegions();
  return !closed.length || countryOpen(countryOf(headers), closed);
}
