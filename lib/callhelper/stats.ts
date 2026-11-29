import type { CallSummary } from "@/lib/callhelper/orgs";

/**
 * DevUz CallHelper — статистика руководителю (владелец, 29.11.2026: «вся
 * статистика по звонкам для руководителя, главные ошибки по сотрудникам»).
 *
 * Считает код по итогам звонков (`CallSummary`), без модели и без текста
 * разговоров: разговор не хранится, итог — хранится. Ошибка оператора —
 * то, что видно в итоге: не предупредил о записи, сказал запрещённое, не
 * сказал обязательное, не дошёл до этапа сценария.
 */

export type StatCall = { startedAt: string; operator: string | null; seconds: number; summary: CallSummary | null };

export type ErrorKind = "record" | "banned" | "must" | "stage";
export type StatError = { kind: ErrorKind; label: string; count: number };
export type Count = { label: string; count: number };

export type OperatorStats = {
  name: string;
  calls: number;
  seconds: number;
  avgSeconds: number;
  /** Доля пройденных этапов сценария, 0–100. */
  stagesRate: number | null;
  /** Доля звонков с предупреждением о записи, 0–100. */
  recordRate: number | null;
  bannedCalls: number;
  objections: Count[];
  errors: StatError[];
  /** Оценка звонков 0–100: этапы, запись, без запрещённого и с обязательным. */
  score: number | null;
};

export type OrgStats = {
  days: number;
  calls: number;
  seconds: number;
  avgSeconds: number;
  withSummary: number;
  stagesRate: number | null;
  recordRate: number | null;
  bannedCalls: number;
  mustMissedCalls: number;
  score: number | null;
  /** По дням, старый первым: звонки и минуты. День — по Москве. */
  byDay: { day: string; calls: number; seconds: number }[];
  /** Прошлый такой же период — для стрелок «больше / меньше». */
  prev: { calls: number; seconds: number; score: number | null };
  operators: OperatorStats[];
  objections: Count[];
  errors: StatError[];
  /** Этапы, до которых чаще всего не доходят. */
  stuck: Count[];
};

export const STAT_DAYS = [7, 30, 90] as const;
const UNNAMED = "Без имени";

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
const moscowDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

function top(map: Map<string, number>, n: number): Count[] {
  return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru")).slice(0, n).map(([label, count]) => ({ label, count }));
}
const bump = (map: Map<string, number>, key: string, by = 1) => map.set(key, (map.get(key) ?? 0) + by);

/** Оценка одного звонка по итогу: половина — этапы, по шестой — запись, без запрещённого, обязательное. */
export function callScore(s: CallSummary): number {
  const stages = s.stages.length ? s.stagesDone / s.stages.length : 1;
  const parts = [stages * 50, s.recordNotice ? 50 / 3 : 0, s.banned.length ? 0 : 50 / 3, s.missingMust.length ? 0 : 50 / 3];
  return Math.round(parts.reduce((a, b) => a + b, 0));
}

type Acc = {
  calls: number;
  seconds: number;
  withSummary: number;
  stagesDone: number;
  stagesAll: number;
  record: number;
  banned: number;
  mustMissed: number;
  score: number;
  objections: Map<string, number>;
  errors: Map<string, StatError>;
  stuck: Map<string, number>;
};
const acc = (): Acc => ({ calls: 0, seconds: 0, withSummary: 0, stagesDone: 0, stagesAll: 0, record: 0, banned: 0, mustMissed: 0, score: 0, objections: new Map(), errors: new Map(), stuck: new Map() });

function addError(a: Acc, kind: ErrorKind, label: string) {
  const key = `${kind}:${label}`;
  const hit = a.errors.get(key);
  if (hit) hit.count += 1;
  else a.errors.set(key, { kind, label, count: 1 });
}

function add(a: Acc, c: StatCall) {
  a.calls += 1;
  a.seconds += Math.max(0, c.seconds || c.summary?.seconds || 0);
  const s = c.summary;
  if (!s) return;
  a.withSummary += 1;
  a.stagesDone += s.stagesDone;
  a.stagesAll += s.stages.length;
  a.score += callScore(s);
  if (s.recordNotice) a.record += 1;
  else addError(a, "record", "Не предупредил о записи разговора");
  if (s.banned.length) a.banned += 1;
  for (const w of s.banned) addError(a, "banned", w);
  if (s.missingMust.length) a.mustMissed += 1;
  for (const m of s.missingMust) addError(a, "must", m);
  for (const o of s.objections) bump(a.objections, o);
  // Этап, на котором звонок остановился: первый непройденный.
  const stop = s.stages.find((st) => !st.done);
  if (stop) {
    bump(a.stuck, stop.name);
    addError(a, "stage", stop.name);
  }
}

const errorsOf = (a: Acc, n: number) => [...a.errors.values()].sort((x, y) => y.count - x.count || x.label.localeCompare(y.label, "ru")).slice(0, n);

export function orgStats(calls: readonly StatCall[], now: Date, days: number): OrgStats {
  const end = now.getTime();
  const from = end - days * 86400_000;
  const prevFrom = from - days * 86400_000;
  const all = acc();
  const prev = acc();
  const people = new Map<string, Acc>();
  const perDay = new Map<string, { calls: number; seconds: number }>();
  for (let i = days - 1; i >= 0; i--) perDay.set(moscowDay(end - i * 86400_000), { calls: 0, seconds: 0 });

  for (const c of calls) {
    const at = Date.parse(c.startedAt);
    if (!Number.isFinite(at) || at > end) continue;
    if (at < from) {
      if (at >= prevFrom) add(prev, c);
      continue;
    }
    add(all, c);
    const name = (c.operator ?? "").trim() || UNNAMED;
    if (!people.has(name)) people.set(name, acc());
    add(people.get(name)!, c);
    const d = perDay.get(moscowDay(at));
    if (d) {
      d.calls += 1;
      d.seconds += Math.max(0, c.seconds || 0);
    }
  }

  const operators: OperatorStats[] = [...people.entries()]
    .map(([name, a]) => ({
      name,
      calls: a.calls,
      seconds: a.seconds,
      avgSeconds: a.calls ? Math.round(a.seconds / a.calls) : 0,
      stagesRate: pct(a.stagesDone, a.stagesAll),
      recordRate: pct(a.record, a.withSummary),
      bannedCalls: a.banned,
      objections: top(a.objections, 3),
      errors: errorsOf(a, 3),
      score: a.withSummary ? Math.round(a.score / a.withSummary) : null,
    }))
    .sort((x, y) => y.calls - x.calls || x.name.localeCompare(y.name, "ru"));

  return {
    days,
    calls: all.calls,
    seconds: all.seconds,
    avgSeconds: all.calls ? Math.round(all.seconds / all.calls) : 0,
    withSummary: all.withSummary,
    stagesRate: pct(all.stagesDone, all.stagesAll),
    recordRate: pct(all.record, all.withSummary),
    bannedCalls: all.banned,
    mustMissedCalls: all.mustMissed,
    score: all.withSummary ? Math.round(all.score / all.withSummary) : null,
    byDay: [...perDay.entries()].map(([day, v]) => ({ day, ...v })),
    prev: { calls: prev.calls, seconds: prev.seconds, score: prev.withSummary ? Math.round(prev.score / prev.withSummary) : null },
    operators,
    objections: top(all.objections, 8),
    errors: errorsOf(all, 6),
    stuck: top(all.stuck, 5),
  };
}

/**
 * Пробный: число звонков и минут — да, разбор качества — после оплаты
 * (итог звонка на пробном виден только у первого, TRIAL_LIMITS).
 */
export function lockedStats(s: OrgStats): OrgStats {
  return {
    ...s,
    stagesRate: null,
    recordRate: null,
    bannedCalls: 0,
    mustMissedCalls: 0,
    score: null,
    prev: { ...s.prev, score: null },
    operators: s.operators.map((o) => ({ ...o, stagesRate: null, recordRate: null, bannedCalls: 0, objections: [], errors: [], score: null })),
    objections: [],
    errors: [],
    stuck: [],
  };
}
