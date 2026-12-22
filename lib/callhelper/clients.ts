import { NICHES } from "@/lib/callhelper/niches";

/**
 * Клиенты CallHelper глазами владельца (22.12.2026: «добавь статистику по
 * пользователям, показывай новый пользователь или уже пользуется сервисом,
 * дата регистрации, ниша»). Только счёт, без базы: строки даёт
 * clients-store.ts.
 */

export const NEW_DAYS = 7;
export const QUIET_DAYS = 14;
const DAY = 24 * 3600_000;

/**
 * new — зарегистрировался за неделю и ещё не звонил; trying — звонит на
 * пробном; using — звонит на тарифе; quiet — звонил, но больше двух недель
 * тишина; idle — неделю как зарегистрирован, а звонков нет; off — отключён.
 */
export const CLIENT_STATES = ["new", "trying", "using", "quiet", "idle", "off"] as const;
export type ClientState = (typeof CLIENT_STATES)[number];

export type ClientRow = {
  id: string;
  name: string;
  contact: string;
  party: "person" | "company";
  plan: string;
  /** Тариф оплачен и действует; у пробного — false. */
  paidNow: boolean;
  paidUntil: string | null;
  registeredAt: string;
  state: ClientState;
  niches: string[];
  calls: number;
  calls7: number;
  lastCallAt: string | null;
  minutes: number;
  operators: number;
  paidRub: number;
};

export type ClientsInput = {
  now: Date;
  orgs: Array<{ id: string; name: string; contact: string; party: string | null; plan: string; active: boolean; createdAt: string; paidUntil: string | null }>;
  calls: Array<{ orgId: string; startedAt: string }>;
  usage: Array<{ orgId: string; seconds: number }>;
  scripts: Array<{ orgId: string; niche: string | null }>;
  operators: Array<{ orgId: string }>;
  payments: Array<{ orgId: string; amountRub: number }>;
};

const NICHE_NAME = new Map(NICHES.map((n) => [n.key, n.name]));

export function clientState(o: { active: boolean; paidNow: boolean; registeredAt: number; lastCallAt: number | null }, now: number): ClientState {
  if (!o.active) return "off";
  if (o.lastCallAt === null) return now - o.registeredAt <= NEW_DAYS * DAY ? "new" : "idle";
  if (now - o.lastCallAt > QUIET_DAYS * DAY) return "quiet";
  return o.paidNow ? "using" : "trying";
}

const group = <T extends { orgId: string }>(rows: readonly T[]): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const r of rows) out.set(r.orgId, [...(out.get(r.orgId) ?? []), r]);
  return out;
};

export function clientRows(input: ClientsInput): ClientRow[] {
  const now = input.now.getTime();
  const [calls, usage, scripts, operators, payments] = [group(input.calls), group(input.usage), group(input.scripts), group(input.operators), group(input.payments)];
  return input.orgs
    .map((o): ClientRow => {
      const at = (calls.get(o.id) ?? []).map((c) => Date.parse(c.startedAt)).filter(Number.isFinite);
      const last = at.length ? at.reduce((a, b) => Math.max(a, b)) : null;
      const paidNow = o.plan !== "trial" && !!o.paidUntil && Date.parse(o.paidUntil) > now;
      const niches = (scripts.get(o.id) ?? []).map((s) => (s.niche ? NICHE_NAME.get(s.niche) : undefined)).filter((n): n is string => !!n);
      return {
        id: o.id,
        name: o.name,
        contact: o.contact,
        party: o.party === "person" ? "person" : "company",
        plan: o.plan,
        paidNow,
        paidUntil: o.paidUntil,
        registeredAt: o.createdAt,
        state: clientState({ active: o.active, paidNow, registeredAt: Date.parse(o.createdAt), lastCallAt: last }, now),
        niches: [...new Set(niches)],
        calls: at.length,
        calls7: at.filter((t) => now - t <= 7 * DAY).length,
        lastCallAt: last === null ? null : new Date(last).toISOString(),
        minutes: Math.floor((usage.get(o.id) ?? []).reduce((sum, u) => sum + u.seconds, 0) / 60),
        operators: operators.get(o.id)?.length ?? 0,
        paidRub: (payments.get(o.id) ?? []).reduce((sum, p) => sum + p.amountRub, 0),
      };
    })
    .sort((a, b) => Date.parse(b.registeredAt) - Date.parse(a.registeredAt));
}

export type ClientsSummary = { total: number; registered7: number; registered30: number; paying: number; byState: Record<ClientState, number> };

/** Отключённые в «всего» и «зарегистрировались» не входят: это прошлые проверки и ушедшие. */
export function clientsSummary(rows: readonly ClientRow[], now: Date): ClientsSummary {
  const live = rows.filter((r) => r.state !== "off");
  const since = (days: number) => live.filter((r) => now.getTime() - Date.parse(r.registeredAt) <= days * DAY).length;
  const byState = Object.fromEntries(CLIENT_STATES.map((s) => [s, rows.filter((r) => r.state === s).length])) as Record<ClientState, number>;
  return { total: live.length, registered7: since(7), registered30: since(30), paying: live.filter((r) => r.paidNow).length, byState };
}
