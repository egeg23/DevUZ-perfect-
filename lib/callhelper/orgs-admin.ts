import { boxKey } from "@/lib/callhelper/box-store";
import { forgetOrg, orgOf } from "@/lib/callhelper/api-store";
import { isOrgPlan, keyHash, keyHint, newOrgKey, orgGate, usageMonth, type Org, type OrgPlan } from "@/lib/callhelper/orgs";
import type { Party } from "@/lib/callhelper/party";
import { wowProgress } from "@/lib/callhelper/tariffs";
import { serviceClient } from "@/lib/supabase";

/**
 * Колл-центры CallHelper для блока владельца в /admin/callhelper: список,
 * выдача ключа, тариф. Ключ возвращается только из `createOrg` и
 * `reissueKey`, один раз; в базе его нет.
 */

export type OrgRowView = Org & {
  boxEnrolled: boolean | null;
  contact: string;
  keyHint: string;
  createdAt: string;
  usedMinutes: number;
  /** Доступ сейчас: «ok» или причина отказа. */
  access: string;
  minutesLeft: number | null;
  /** Минуты компании за всё время, по всем операторам: счёт до тарифа WOW. */
  totalMinutes: number;
  /** Можно ли поставить тариф WOW: уже стоит или набралось `CALLHELPER_WOW.afterMinutes` минут. */
  wowOpen: boolean;
};

export async function listOrgs(now: Date = new Date()): Promise<OrgRowView[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data, error } = await db
    .from("callhelper_orgs")
    .select("id, name, contact, key_hint, plan, operators, trial_started_at, paid_until, active, created_at, login")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error || !data?.length) return [];
  const ids = data.map((r) => r.id as string);
  const { data: used } = await db.from("callhelper_usage").select("org_id, month, seconds").in("org_id", ids).limit(2000);
  // Ограничиваем длину URL при полном списке из 200 компаний.
  const boxPages = await Promise.all(Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) =>
    db.from("stats_snapshots").select("key").in("key", ids.slice(i * 50, i * 50 + 50).map(boxKey)).eq("payload->>enrolled", "true"),
  ));
  const boxError = boxPages.some((page) => page.error);
  const box = new Set(boxPages.flatMap((page) => (page.data ?? []).map((row) => row.key)));
  const month = usageMonth(now);
  const { data: packRows } = await db.from("callhelper_payments").select("org_id, pack_minutes").in("org_id", ids).eq("kind", "pack").eq("status", "paid").eq("pack_month", month);
  return data.map((r) => {
    const org = orgOf(r as Parameters<typeof orgOf>[0]);
    const seconds = (used ?? [])
      .filter((u) => u.org_id === org.id && (org.plan === "trial" || u.month === month))
      .reduce((sum, u) => sum + (Number(u.seconds) || 0), 0);
    const packs = (packRows ?? []).filter((p) => p.org_id === org.id).reduce((sum, p) => sum + (Number(p.pack_minutes) || 0), 0);
    const gate = orgGate(org, seconds, now.getTime(), packs);
    const total = (used ?? []).filter((u) => u.org_id === org.id).reduce((sum, u) => sum + (Number(u.seconds) || 0), 0);
    return {
      ...org,
      boxEnrolled: boxError ? null : box.has(boxKey(org.id)),
      contact: String(r.contact ?? ""),
      keyHint: String(r.key_hint ?? ""),
      createdAt: String(r.created_at ?? ""),
      usedMinutes: Math.floor(seconds / 60),
      access: gate.ok ? "ok" : gate.reason,
      minutesLeft: gate.ok ? gate.minutesLeft : null,
      totalMinutes: Math.floor(total / 60),
      wowOpen: org.plan === "wow" || wowProgress(total).open,
    };
  });
}

/** Кабинет сразу с входом: регистрация кодом из бота (signup-store.ts). */
export type OrgAccount = { login: string; passHash: string; phone: string; party: Party; inn: string; ownerName: string };

export async function createOrg(input: { name: string; contact: string; plan: OrgPlan; operators: number; staffId: string | null; account?: OrgAccount }): Promise<{ id: string; key: string } | null> {
  const db = serviceClient();
  if (!db) return null;
  const key = newOrgKey();
  const { data, error } = await db
    .from("callhelper_orgs")
    .insert({
      name: input.name,
      contact: input.contact || null,
      plan: input.plan,
      operators: input.operators,
      key_hash: keyHash(key),
      key_hint: keyHint(key),
      created_by: input.staffId,
      ...(input.account
        ? {
            login: input.account.login,
            pass_hash: input.account.passHash,
            phone: input.account.phone,
            party: input.account.party,
            inn: input.account.inn || null,
            owner_name: input.account.ownerName || null,
          }
        : {}),
    })
    .select("id")
    .maybeSingle();
  if (error || !data) return null;
  return { id: data.id as string, key };
}

export async function reissueKey(orgId: string): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const key = newOrgKey();
  const { data, error } = await db
    .from("callhelper_orgs")
    .update({ key_hash: keyHash(key), key_hint: keyHint(key) })
    .eq("id", orgId)
    .select("id");
  if (error || !data?.length) return null;
  forgetOrg(orgId);
  return key;
}

export type OrgPatch = { plan: OrgPlan; operators: number; paidUntil: string | null; active: boolean };

/** Поля формы «Тариф» → правка; мусор не проходит. */
export function parseOrgPatch(raw: { plan: string; operators: string; paidUntil: string; active: string }): OrgPatch | null {
  if (!isOrgPlan(raw.plan)) return null;
  const operators = Number.parseInt(raw.operators, 10);
  if (!Number.isFinite(operators) || operators < 1 || operators > 5000) return null;
  let paidUntil: string | null = null;
  if (raw.paidUntil) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw.paidUntil)) return null;
    // До конца названного дня по Москве.
    paidUntil = new Date(`${raw.paidUntil}T23:59:59+03:00`).toISOString();
  }
  return { plan: raw.plan, operators, paidUntil, active: raw.active === "1" };
}

/**
 * Можно ли перевести на этот тариф. WOW (владелец, 30.11.2026: «доступна
 * только после 5000 минут»): только компании, у которой за всё время
 * набралось `CALLHELPER_WOW.afterMinutes` минут по всем операторам, или той,
 * что уже на нём. Новому колл-центру WOW не ставится.
 */
export function planAllowed(plan: OrgPlan, current: OrgPlan | null, totalSeconds: number): boolean {
  if (plan !== "wow" || current === "wow") return true;
  return wowProgress(totalSeconds).open;
}

async function totalSecondsOf(orgId: string): Promise<number> {
  const db = serviceClient();
  if (!db) return 0;
  const { data } = await db.from("callhelper_usage").select("seconds").eq("org_id", orgId).limit(5000);
  return (data ?? []).reduce((sum, r) => sum + (Number(r.seconds) || 0), 0);
}

/** «saved», «wow_locked» (до WOW не хватает минут) или «failed». */
export async function updateOrg(orgId: string, patch: OrgPatch): Promise<"saved" | "wow_locked" | "failed"> {
  const db = serviceClient();
  if (!db) return "failed";
  if (patch.plan === "wow") {
    const { data: row } = await db.from("callhelper_orgs").select("plan").eq("id", orgId).maybeSingle();
    if (!row) return "failed";
    const current = isOrgPlan(row.plan) ? row.plan : null;
    if (!planAllowed("wow", current, current === "wow" ? 0 : await totalSecondsOf(orgId))) return "wow_locked";
  }
  const { data, error } = await db
    .from("callhelper_orgs")
    .update({ plan: patch.plan, operators: patch.operators, paid_until: patch.paidUntil, active: patch.active })
    .eq("id", orgId)
    .select("id");
  forgetOrg(orgId);
  return !error && data?.length ? "saved" : "failed";
}
