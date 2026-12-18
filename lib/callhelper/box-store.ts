import { BOX_DAYS, BOX_MIN_OPERATORS, type BoxStatus } from "@/lib/callhelper/box";
import { serviceClient } from "@/lib/supabase";

// Тот же закрытый реестр настроек, что и у выключателя регистрации CallHelper.
export const boxKey = (orgId: string) => `callhelper-box:${orgId}`;

/** Родитель запроса — оператор. Даже тысячи звонков одного оператора дают одну строку. */
export async function workingTeam(orgId: string, now: Date, db = serviceClient()): Promise<boolean | null> {
  if (!db) return null;
  const { data, error } = await db.from("callhelper_operators")
    .select("id,callhelper_calls!inner()")
    .eq("org_id", orgId).eq("active", true)
    .eq("callhelper_calls.org_id", orgId)
    .gt("callhelper_calls.seconds", 0)
    .gte("callhelper_calls.ended_at", new Date(now.getTime() - BOX_DAYS * 86400_000).toISOString())
    .lte("callhelper_calls.ended_at", now.toISOString())
    .limit(1, { referencedTable: "callhelper_calls" })
    .limit(BOX_MIN_OPERATORS);
  return error || !data ? null : data.length >= BOX_MIN_OPERATORS;
}

export async function boxStatus(orgId: string, now: Date, db = serviceClient()): Promise<BoxStatus> {
  if (!db) return "unavailable";
  const { data, error } = await db.from("stats_snapshots").select("payload").eq("key", boxKey(orgId)).maybeSingle();
  if (error) return "unavailable";
  if (data?.payload?.enrolled !== true) return "none";
  const active = await workingTeam(orgId, now, db);
  return active === null ? "unavailable" : active ? "eligible" : "paused";
}

export async function setBoxEnrollment(orgId: string, enrolled: boolean, now = new Date(), db = serviceClient()) {
  if (!db) return "failed";
  if (enrolled) {
    const active = await workingTeam(orgId, now, db);
    if (active === null) return "failed";
    if (!active) return "box_locked";
  }
  const key = boxKey(orgId);
  const { error } = enrolled
    ? await db.from("stats_snapshots").upsert({ key, payload: { enrolled }, computed_at: now.toISOString() }, { onConflict: "key" })
    : await db.from("stats_snapshots").delete().eq("key", key);
  return error ? "failed" : "saved";
}
