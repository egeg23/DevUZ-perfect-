import { BOX_MINUTES, BOX_MIN_OPERATORS, type BoxStatus } from "@/lib/callhelper/box";
import { usageMonth } from "@/lib/callhelper/orgs";
import { serviceClient } from "@/lib/supabase";

// Тот же закрытый реестр настроек, что и у выключателя регистрации CallHelper.
export const boxKey = (orgId: string) => `callhelper-box:${orgId}`;

/** Предыдущий закрытый календарный месяц. Граница совпадает с биллингом по Москве. */
export function boxPeriod(now: Date) {
  const end = new Date(`${usageMonth(now)}-01T00:00:00+03:00`);
  const previous = usageMonth(new Date(end.getTime() - 1));
  return { start: new Date(`${previous}-01T00:00:00+03:00`).toISOString(), end: end.toISOString() };
}

export async function workingTeam(orgId: string, now: Date, db = serviceClient()): Promise<boolean | null> {
  if (!db) return null;
  const { start, end } = boxPeriod(now);
  const { data, error } = await db.rpc("callhelper_box_operators", {
    p_org: orgId, p_start: start, p_end: end, p_seconds: BOX_MINUTES * 60,
  });
  return error || !Number.isSafeInteger(data) || data < 0 ? null : data >= BOX_MIN_OPERATORS;
}

export async function boxStatus(orgId: string, now: Date, db = serviceClient()): Promise<BoxStatus> {
  if (!db) return "unavailable";
  const { data, error } = await db.from("stats_snapshots").select("payload").eq("key", boxKey(orgId)).maybeSingle();
  if (error) return "unavailable";
  if (data?.payload?.enrolled !== true) return "none";
  const active = await workingTeam(orgId, now, db);
  if (active === null) return "unavailable";
  if (!active) return "paused";
  const paid = await db.from("callhelper_payments").select("id")
    .eq("org_id", orgId).eq("box_month", usageMonth(now)).eq("status", "paid").maybeSingle();
  if (paid.error) return "unavailable";
  return paid.data ? "used" : "eligible";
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
