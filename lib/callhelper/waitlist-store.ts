import { serviceClient } from "@/lib/supabase";

import { WAIT_PREFIX, readWait, sortWait, type WaitRow } from "./waitlist";

/** Контакты закрытого листа ожидания CallHelper (waitlist.ts): только чтение, только владельцу. */
export async function listWait(): Promise<WaitRow[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data, error } = await db.from("stats_snapshots").select("payload").like("key", `${WAIT_PREFIX}%`).limit(500);
  if (error) return [];
  return sortWait((data ?? []).map((r) => readWait(r.payload)).filter((r): r is WaitRow => !!r));
}
