import type { CallSummary } from "@/lib/callhelper/orgs";

/** Автоответчик: звонок и минуты считаются, разговора не было (тот же смысл, что `isVoicemail` в orgs.ts; файл берёт и кабинет в браузере). */
const isVoicemail = (s: CallSummary | null | undefined) => s?.outcome === "voicemail";

/**
 * DevUz CallHelper — статистика руководителю (владелец, 29.11.2026: «вся
 * статистика по звонкам для руководителя, главные ошибки по сотрудникам»).
 *
 * Считает код по итогам звонков (`CallSummary`), без модели и без текста
 * разговоров: разговор не хранится, итог — хранится. Ошибка оператора —
 * то, что видно в итоге: не предупредил о записи, сказал запрещённое, не
 * сказал обязательное, не дошёл до этапа сценария.
 */

export type StatCall = { startedAt: string; operator: string | null; seconds: number; summary: CallSummary | null; locked?: boolean; externalId?: string | null };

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
  if (!s || isVoicemail(s)) return;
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
 * Пробный: полный разбор — у первых `open` звонков с итогом (владелец,
 * 29.11.2026: «на 5 звонках показывалось, а дальше подписку просил…
 * пусть увидят, что это работает»). У остальных итог убирается до счёта:
 * звонок и минуты считаются, в качество, ошибки и воронку он не идёт,
 * в списке дня — с замком. Порядок — по времени начала, с первого звонка.
 */
export function trialOpen(calls: readonly StatCall[], open: number): { calls: StatCall[]; shown: number; hidden: number } {
  const keep = new Set(
    calls
      .filter((c) => c.summary)
      .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
      .slice(0, open),
  );
  let hidden = 0;
  const out = calls.map((c) => {
    if (!c.summary || keep.has(c)) return c;
    hidden += 1;
    return { ...c, summary: null, locked: true };
  });
  return { calls: out, shown: keep.size, hidden };
}

/**
 * Развёрнутый день (владелец, 29.11.2026: «График сделай кликабельный, чтобы
 * при нажатии на день была развёрнутая статистика по дню… качество звонка у
 * сотрудников (на каждого отдельно, сколько записалось из разговора, сколько
 * отпали)… подумай, что хотели бы видеть операторы, а что руководитель»).
 *
 * «Записался» — звонок прошёл все этапы сценария (последний этап — цель:
 * запись, встреча, заявка). «Отпал» — остановился раньше; этап, на котором
 * встал, виден. Всё по итогам звонков, кодом.
 */
export type DayCall = {
  at: string;
  operator: string;
  seconds: number;
  score: number | null;
  goal: boolean | null;
  stoppedAt: string | null;
  objections: string[];
  flags: string[];
  /** Пробный: итог у звонка есть, но откроется после оплаты. */
  locked?: boolean;
};

export type ObjectionOutcome = { label: string; count: number; goal: number };

export type DayOperator = {
  name: string;
  calls: number;
  seconds: number;
  avgSeconds: number;
  score: number | null;
  goal: number;
  dropped: number;
  goalRate: number | null;
  recordRate: number | null;
  dropAt: Count[];
  errors: StatError[];
  objections: ObjectionOutcome[];
  best: DayCall | null;
  worst: DayCall | null;
  /** Что поправить завтра: правилами по ошибкам и возражениям, без модели. */
  advice: string[];
  /** Что получается: этапы, где оператор лучше команды. */
  strengths: string[];
};

export type DayStats = {
  day: string;
  calls: number;
  seconds: number;
  avgSeconds: number;
  withSummary: number;
  score: number | null;
  goal: number;
  dropped: number;
  goalRate: number | null;
  recordRate: number | null;
  bannedCalls: number;
  /** Этапы по порядку: сколько звонков до него дошло. */
  funnel: Count[];
  /** Звонки по часам дня по Москве, 0–23. */
  byHour: { hour: number; calls: number; goal: number }[];
  objections: ObjectionOutcome[];
  errors: StatError[];
  operators: DayOperator[];
  /** Звонки дня по времени (до 300). */
  list: DayCall[];
};

const moscowHour = (ms: number) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", hour: "2-digit", hourCycle: "h23" }).format(new Date(ms)));

function dayCall(c: StatCall): DayCall {
  const s = isVoicemail(c.summary) ? null : c.summary;
  const flags: string[] = [];
  if (s && !s.recordNotice) flags.push("не предупредил о записи");
  if (s?.banned.length) flags.push(`запрещённое: ${s.banned.join(", ")}`);
  if (s?.missingMust.length) flags.push(`не сказал: ${s.missingMust.join(", ")}`);
  const stop = s?.stages.find((st) => !st.done)?.name ?? null;
  return {
    at: c.startedAt,
    operator: (c.operator ?? "").trim() || UNNAMED,
    seconds: Math.max(0, c.seconds || s?.seconds || 0),
    score: s ? callScore(s) : null,
    goal: s ? (s.outcome ? s.outcome === "booked" : s.stages.length ? !stop : null) : null,
    stoppedAt: stop,
    objections: s?.objections ?? [],
    flags,
    ...(c.locked ? { locked: true } : {}),
  };
}

function outcomes(calls: DayCall[]): ObjectionOutcome[] {
  const map = new Map<string, ObjectionOutcome>();
  for (const c of calls) {
    for (const o of new Set(c.objections)) {
      const hit = map.get(o) ?? { label: o, count: 0, goal: 0 };
      hit.count += 1;
      if (c.goal) hit.goal += 1;
      map.set(o, hit);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ru")).slice(0, 8);
}

/** «4 раза», «5 раз», «21 раз». */
export function times(n: number): string {
  const d = n % 10;
  const h = n % 100;
  return `${n} ${d >= 2 && d <= 4 && (h < 12 || h > 14) ? "раза" : "раз"}`;
}

/** Советы оператору: по главным ошибкам и по возражениям, где не записываются. */
function adviceOf(errors: StatError[], objections: ObjectionOutcome[]): string[] {
  const out: string[] = [];
  for (const e of errors) {
    if (e.kind === "record") out.push(`Начинайте каждый звонок с фразы «разговор записывается»: за день пропущено ${times(e.count)}.`);
    if (e.kind === "banned") out.push(`Уберите слово «${e.label}»: прозвучало ${times(e.count)}, суфлёр подсвечивает его красным.`);
    if (e.kind === "must") out.push(`Добавьте обязательную фразу «${e.label}»: не прозвучала в ${e.count} звонках.`);
    if (e.kind === "stage") out.push(`Чаще всего звонок останавливается на этапе «${e.label}» (${times(e.count)}): читайте подсказку этапа до конца и задавайте вопрос с выбором из двух вариантов.`);
  }
  for (const o of objections) {
    if (o.count >= 2 && o.goal / o.count < 0.3) out.push(`На возражение «${o.label}» записались ${o.goal} из ${o.count}: держитесь готового ответа из суфлёра и заканчивайте его вопросом.`);
  }
  return out.slice(0, 4);
}

export function dayStats(all: readonly StatCall[], day: string): DayStats {
  const list = all
    .filter((c) => {
      const at = Date.parse(c.startedAt);
      return Number.isFinite(at) && moscowDay(at) === day;
    })
    .map((c) => (isVoicemail(c.summary) ? { ...c, summary: null } : c));
  const calls = list.map(dayCall).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const a = acc();
  for (const c of list) add(a, c);

  // Воронка: этапы в порядке сценария, сколько звонков до этапа дошло (этап пройден).
  const order: string[] = [];
  const reached = new Map<string, number>();
  for (const c of list) {
    for (const st of c.summary?.stages ?? []) {
      if (!order.includes(st.name)) order.push(st.name);
      if (st.done) bump(reached, st.name);
    }
  }
  const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, calls: 0, goal: 0 }));
  for (const c of calls) {
    const h = byHour[moscowHour(Date.parse(c.at))];
    h.calls += 1;
    if (c.goal) h.goal += 1;
  }

  const teamStage = new Map<string, number>();
  const teamStageAll = new Map<string, number>();
  for (const c of list) for (const st of c.summary?.stages ?? []) {
    bump(teamStageAll, st.name);
    if (st.done) bump(teamStage, st.name);
  }

  const names = [...new Set(calls.map((c) => c.operator))];
  const operators: DayOperator[] = names
    .map((name) => {
      const own = list.filter((c) => ((c.operator ?? "").trim() || UNNAMED) === name);
      const mine = calls.filter((c) => c.operator === name);
      const o = acc();
      for (const c of own) add(o, c);
      const judged = mine.filter((c) => c.goal !== null);
      const goal = judged.filter((c) => c.goal).length;
      const scored = mine.filter((c) => c.score !== null).sort((x, y) => (y.score ?? 0) - (x.score ?? 0));
      const errs = errorsOf(o, 3);
      const objs = outcomes(mine);
      const strengths: string[] = [];
      const myStage = new Map<string, number>();
      const myStageAll = new Map<string, number>();
      for (const c of own) for (const st of c.summary?.stages ?? []) {
        bump(myStageAll, st.name);
        if (st.done) bump(myStage, st.name);
      }
      for (const [stage, total] of myStageAll) {
        const mineRate = (myStage.get(stage) ?? 0) / total;
        const teamRate = (teamStage.get(stage) ?? 0) / (teamStageAll.get(stage) || 1);
        if (total >= 2 && mineRate >= 0.8 && mineRate > teamRate + 0.05) strengths.push(`Этап «${stage}»: ${Math.round(mineRate * 100)}% при ${Math.round(teamRate * 100)}% у команды`);
      }
      if (o.withSummary && o.record === o.withSummary) strengths.push("Каждый звонок с предупреждением о записи");
      return {
        name,
        calls: o.calls,
        seconds: o.seconds,
        avgSeconds: o.calls ? Math.round(o.seconds / o.calls) : 0,
        score: o.withSummary ? Math.round(o.score / o.withSummary) : null,
        goal,
        dropped: judged.length - goal,
        goalRate: pct(goal, judged.length),
        recordRate: pct(o.record, o.withSummary),
        dropAt: top(o.stuck, 3),
        errors: errs,
        objections: objs,
        best: scored[0] ?? null,
        worst: scored.length > 1 ? scored[scored.length - 1] : null,
        advice: adviceOf(errs, objs),
        strengths: strengths.slice(0, 3),
      };
    })
    .sort((x, y) => y.calls - x.calls || x.name.localeCompare(y.name, "ru"));

  const judged = calls.filter((c) => c.goal !== null);
  const goal = judged.filter((c) => c.goal).length;
  return {
    day,
    calls: a.calls,
    seconds: a.seconds,
    avgSeconds: a.calls ? Math.round(a.seconds / a.calls) : 0,
    withSummary: a.withSummary,
    score: a.withSummary ? Math.round(a.score / a.withSummary) : null,
    goal,
    dropped: judged.length - goal,
    goalRate: pct(goal, judged.length),
    recordRate: pct(a.record, a.withSummary),
    bannedCalls: a.banned,
    funnel: order.map((label) => ({ label, count: reached.get(label) ?? 0 })),
    byHour,
    objections: outcomes(calls),
    errors: errorsOf(a, 6),
    operators,
    list: calls.slice(-300),
  };
}

/** Пробный: только сколько звонков и минут, по часам; без разбора и итогов. */
