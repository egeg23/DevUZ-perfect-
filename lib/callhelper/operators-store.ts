import type { StoredOperator } from "@/lib/callhelper/api";
import { keyHash, keyHint, newOperatorKey, type Org } from "@/lib/callhelper/orgs";
import { serviceClient } from "@/lib/supabase";

/**
 * Личные ключи операторов CallHelper (миграция 0199; владелец, 30.11.2026:
 * «Давай пофиксим то что ты указал в слабых местах»).
 *
 * Ключ `cho_…` показывается один раз, в базе — отпечаток. Отключение и новый
 * ключ действуют сразу: память процесса по этому колл-центру сбрасывается.
 * Колл-центр в ответе — через `orgByKey` из api-store (тот же кэш и та же
 * строка, что у общего ключа), чтобы не было второго разбора строки.
 */

const MINUTE = 60_000;
const TICK_MAX_S = 90;

type Row = { id: string; org_id: string; name: string; key_hint: string; active: boolean; created_at: string };
const COLS = "id, org_id, name, key_hint, active, created_at";
const opOf = (r: Row): StoredOperator => ({ id: r.id, name: r.name, keyHint: r.key_hint, active: r.active, createdAt: r.created_at });

type Cached<T> = { at: number; value: T };
const byKey = new Map<string, Cached<{ orgId: string; operator: StoredOperator } | null>>();
const counts = new Map<string, Cached<number>>();

function forget(orgId: string): void {
  counts.delete(orgId);
  for (const [hash, hit] of byKey) if (hit.value?.orgId === orgId) byKey.delete(hash);
}

export async function operatorByKeyHash(hash: string, orgById: (id: string) => Promise<Org | null>): Promise<{ org: Org; operator: StoredOperator } | null> {
  const now = Date.now();
  let hit = byKey.get(hash);
  if (!hit || now - hit.at >= MINUTE) {
    const db = serviceClient();
    if (!db) return null;
    const { data, error } = await db.from("callhelper_operators").select(COLS).eq("key_hash", hash).maybeSingle();
    if (error) return null;
    hit = { at: now, value: data ? { orgId: (data as Row).org_id, operator: opOf(data as Row) } : null };
    byKey.set(hash, hit);
    if (byKey.size > 5000) for (const [k, v] of byKey) if (now - v.at > MINUTE) byKey.delete(k);
  }
  if (!hit.value) return null;
  const org = await orgById(hit.value.orgId);
  return org ? { org, operator: hit.value.operator } : null;
}

export async function activeOperators(orgId: string): Promise<number> {
  const now = Date.now();
  const hit = counts.get(orgId);
  if (hit && now - hit.at < MINUTE) return hit.value;
  const db = serviceClient();
  if (!db) return 0;
  const { count, error } = await db.from("callhelper_operators").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("active", true);
  // База не ответила или таблицы ещё нет — общий ключ работает, как раньше.
  if (error) return 0;
  counts.set(orgId, { at: now, value: count ?? 0 });
  return count ?? 0;
}

export async function listOperators(orgId: string, now: Date): Promise<(StoredOperator & { onCall: boolean; lastCallAt: string | null })[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data } = await db.from("callhelper_operators").select(COLS).eq("org_id", orgId).order("created_at", { ascending: true }).limit(500);
  const rows = (data ?? []) as Row[];
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  // Кто на звонке и когда звонил: одним запросом по звонкам за 30 дней.
  const { data: recent } = await db
    .from("callhelper_calls")
    .select("operator_id, started_at, ended_at, last_at")
    .eq("org_id", orgId)
    .in("operator_id", ids)
    .gte("started_at", new Date(now.getTime() - 30 * 86400_000).toISOString())
    .order("started_at", { ascending: false })
    .limit(2000);
  const last = new Map<string, string>();
  const live = new Set<string>();
  for (const c of (recent ?? []) as { operator_id: string; started_at: string; ended_at: string | null; last_at: string | null }[]) {
    if (!last.has(c.operator_id)) last.set(c.operator_id, c.started_at);
    if (!c.ended_at && c.last_at && now.getTime() - Date.parse(c.last_at) < TICK_MAX_S * 1000) live.add(c.operator_id);
  }
  return rows.map((r) => ({ ...opOf(r), onCall: live.has(r.id), lastCallAt: last.get(r.id) ?? null }));
}

export async function createOperator(orgId: string, name: string): Promise<{ operator: StoredOperator; key: string } | "taken" | "failed"> {
  const db = serviceClient();
  if (!db) return "failed";
  const key = newOperatorKey();
  const { data, error } = await db
    .from("callhelper_operators")
    .insert({ org_id: orgId, name, key_hash: keyHash(key), key_hint: keyHint(key) })
    .select(COLS)
    .maybeSingle();
  if (error?.code === "23505") return "taken";
  if (error || !data) return "failed";
  forget(orgId);
  return { operator: opOf(data as Row), key };
}

export async function rotateOperatorKey(orgId: string, id: string): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const key = newOperatorKey();
  const { data, error } = await db
    .from("callhelper_operators")
    .update({ key_hash: keyHash(key), key_hint: keyHint(key) })
    .eq("id", id)
    .eq("org_id", orgId)
    .select("id")
    .maybeSingle();
  if (error || !data) return null;
  forget(orgId);
  return key;
}

export async function setOperatorActive(orgId: string, id: string, active: boolean, now: Date): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { data, error } = await db
    .from("callhelper_operators")
    .update({ active, disabled_at: active ? null : now.toISOString() })
    .eq("id", id)
    .eq("org_id", orgId)
    .select("id")
    .maybeSingle();
  if (error || !data) return false;
  forget(orgId);
  return true;
}
