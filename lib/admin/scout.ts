import { record } from "@/lib/admin/audit";
import type { Staff } from "@/lib/admin/session";
import { serviceClient } from "@/lib/supabase";

export const SIGNAL_STATUSES = ["new", "answered", "ignored", "converted"] as const;

export type Signal = {
  id: string;
  created_at: string;
  chat_title: string | null;
  message_link: string | null;
  author_username: string | null;
  excerpt: string;
  topics: string[];
  score: number | null;
  category: string | null;
  rationale: string | null;
  status: string;
  lead_id: string | null;
  expires_at: string;
};

const COLUMNS =
  "id, created_at, chat_title, message_link, author_username, excerpt, topics, score, category, rationale, status, lead_id, expires_at";

export const SIGNAL_LIST_LIMIT = 200;
export async function listSignals(status?: string): Promise<Signal[] | null> {
  const db = serviceClient();
  if (!db) return null;

  let query = db
    .from("scout_signals")
    .select(COLUMNS)
    .order("score", { ascending: false })
    .order("created_at", { ascending: false });

  if (status && (SIGNAL_STATUSES as readonly string[]).includes(status)) {
    query = query.eq("status", status);
  }

  const { data, error } = await query.limit(SIGNAL_LIST_LIMIT);
  if (error) {
    console.error("admin: не прочитал сигналы", error.message);
    return null;
  }
  return (data ?? []) as unknown as Signal[];
}

/** Статус converted ставит в том числе автоматический разбор поста.
 * Ссылку на действующий лид и ручную отметку оператора считаем отдельно.
 * Ни одно из этих событий не доказывает ответ клиента или сделку.
 */
export async function scoutCounts() {
  const db = serviceClient();
  if (!db) return null;
  const count = () => db.from("scout_signals").select("id", { count: "exact", head: true });
  const [all, fresh, answered, linked] = await Promise.all([
    count(),
    count().eq("status", "new"),
    count().not("answered_at", "is", null),
    count().not("lead_id", "is", null),
  ]);
  if ([all, fresh, answered, linked].some((result) => result.error || result.count === null)) return null;
  return { total: all.count, fresh: fresh.count, answered: answered.count, linked: linked.count };
}

export async function setSignalStatus(
  signalId: string,
  status: string,
  staff: Staff,
  ip: string,
): Promise<boolean> {
  if (status === "converted" || !(SIGNAL_STATUSES as readonly string[]).includes(status)) return false;

  const db = serviceClient();
  if (!db) return false;

  const patch: Record<string, unknown> = { status };
  if (status === "answered") {
    patch.answered_by = staff.id;
    patch.answered_at = new Date().toISOString();
  }

  const { data, error } = await db.from("scout_signals").update(patch)
    .eq("id", signalId).neq("status", status).select("id").maybeSingle();
  if (error || !data) return false;

  await record("signal.status_changed", {
    actorStaffId: staff.id,
    targetType: "signal",
    targetId: signalId,
    ip,
    meta: { to: status },
  });

  return true;
}
