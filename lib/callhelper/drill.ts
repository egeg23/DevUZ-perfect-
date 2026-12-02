import type { Count, OperatorStats, OrgStats } from "@/lib/callhelper/stats";

/**
 * Подробности главного числа «Обзора» кабинета: нажали на плитку — строки
 * по операторам, значение команды для сравнения, лучший и отстающий и
 * то, что объясняет число (дни, этапы, слова). Только расчёт, без вида:
 * его рисует components/callhelper/cabinet-drill.tsx.
 */

export const DRILL_KEYS = [
  "calls",
  "talk",
  "avg",
  "score",
  "stages",
  "record",
  "banned",
  "must",
] as const;
export type DrillKey = (typeof DRILL_KEYS)[number];

/** Чем больше, тем хуже: запрещённое и пропущенные обязательные фразы. */
const WORSE_IF_MORE: ReadonlySet<DrillKey> = new Set(["banned", "must"]);
/** Объём работы, а не оценка: меньше звонков — не «отстаёт», у оператора может быть полсмены. */
const VOLUME: ReadonlySet<DrillKey> = new Set(["calls", "talk"]);
/** Значение — доля 0–100: полоса от 100, а не от самого большого. */
const PERCENT: ReadonlySet<DrillKey> = new Set(["score", "stages", "record"]);

export type DrillRow = {
  name: string;
  value: number;
  /** Доля полосы 0–1. */
  share: number;
  /** Доля от всей команды (звонки, минуты), 0–100. */
  part: number | null;
  /** best/worst — лучший и отстающий; most — больше всех (объём, не оценка); low — запись ниже порога. */
  mark: "best" | "worst" | "most" | "low" | null;
};

export type Drill = {
  key: DrillKey;
  rows: DrillRow[];
  /** Значение команды той же мерой, что у строк; null — сравнивать не с чем. */
  team: number | null;
  /** Доля полосы для значения команды (метка на полосах). */
  teamShare: number | null;
  percent: boolean;
  worseIfMore: boolean;
  /** Дни по убыванию: для звонков и минут. */
  days: { day: string; calls: number; seconds: number }[];
  /** Что объясняет число: этапы, слова, фразы. */
  lines: Count[];
  /** Прошлый период той же мерой; null — нет. */
  prev: number | null;
  /** Составные части оценки: для «Качества». */
  parts: {
    stages: number | null;
    record: number | null;
    clean: number | null;
    must: number | null;
  } | null;
};

/** Порог, ниже которого предупреждение о записи подсвечивается. */
export const RECORD_LOW = 90;

function valueOf(key: DrillKey, o: OperatorStats): number | null {
  switch (key) {
    case "calls":
      return o.calls;
    case "talk":
      return Math.round(o.seconds / 60);
    case "avg":
      return o.avgSeconds;
    case "score":
      return o.score;
    case "stages":
      return o.stagesRate;
    case "record":
      return o.recordRate;
    case "banned":
      return o.bannedCalls;
    case "must":
      return o.errors
        .filter((e) => e.kind === "must")
        .reduce((a, e) => a + e.count, 0);
  }
}

function teamOf(key: DrillKey, s: OrgStats): number | null {
  switch (key) {
    case "calls":
      return s.calls;
    case "talk":
      return Math.round(s.seconds / 60);
    case "avg":
      return s.avgSeconds;
    case "score":
      return s.score;
    case "stages":
      return s.stagesRate;
    case "record":
      return s.recordRate;
    case "banned":
      return s.bannedCalls;
    case "must":
      return s.mustMissedCalls;
  }
}

const shareOfCalls = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 100) : null;

export function drillOf(key: DrillKey, s: OrgStats): Drill {
  const percent = PERCENT.has(key);
  const worseIfMore = WORSE_IF_MORE.has(key);
  const raw = s.operators
    .map((o) => ({ name: o.name, value: valueOf(key, o) }))
    .filter((r): r is { name: string; value: number } => r.value !== null);
  raw.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "ru"));
  const team = teamOf(key, s);
  const sum =
    key === "calls" || key === "talk" || key === "banned" || key === "must";
  const max = percent
    ? 100
    : Math.max(1, ...raw.map((r) => r.value), sum || team === null ? 0 : team);
  // Лучший и отстающий — только когда есть с кем сравнивать и они разные.
  const distinct = new Set(raw.map((r) => r.value)).size > 1;
  const best = distinct ? (worseIfMore ? raw[raw.length - 1] : raw[0]) : null;
  const worst = distinct ? (worseIfMore ? raw[0] : raw[raw.length - 1]) : null;
  const rows: DrillRow[] = raw.map((r) => ({
    name: r.name,
    value: r.value,
    share: Math.max(0, Math.min(1, r.value / max)),
    part:
      key === "calls"
        ? shareOfCalls(r.value, s.calls)
        : key === "talk"
          ? shareOfCalls(r.value, Math.round(s.seconds / 60))
          : null,
    mark: VOLUME.has(key)
      ? r === raw[0] && distinct
        ? "most"
        : null
      : key === "avg"
        ? null
        : key === "record" && r.value < RECORD_LOW
          ? "low"
          : worseIfMore
            ? r.value > 0 && r === worst
              ? "worst"
              : null
            : r === best
              ? "best"
              : r === worst
                ? "worst"
                : null,
  }));
  const days =
    key === "calls" || key === "talk"
      ? [...s.byDay]
          .filter((d) => d.calls > 0)
          .sort(
            (a, b) =>
              (key === "calls" ? b.calls - a.calls : b.seconds - a.seconds) ||
              b.day.localeCompare(a.day),
          )
          .slice(0, 3)
      : [];
  const lines =
    key === "stages"
      ? s.stuck
      : key === "banned"
        ? s.errors
            .filter((e) => e.kind === "banned")
            .map(({ label, count }) => ({ label, count }))
        : key === "must"
          ? s.errors
              .filter((e) => e.kind === "must")
              .map(({ label, count }) => ({ label, count }))
          : [];
  const prev =
    key === "calls"
      ? s.prev.calls
      : key === "talk"
        ? Math.round(s.prev.seconds / 60)
        : key === "score"
          ? s.prev.score
          : null;
  const whole = s.withSummary || s.calls;
  const parts =
    key === "score"
      ? {
          stages: s.stagesRate,
          record: s.recordRate,
          clean: whole
            ? Math.round(((whole - s.bannedCalls) / whole) * 100)
            : null,
          must: whole
            ? Math.round(((whole - s.mustMissedCalls) / whole) * 100)
            : null,
        }
      : null;
  return {
    key,
    rows,
    team: sum ? null : team,
    teamShare:
      sum || team === null ? null : Math.max(0, Math.min(1, team / max)),
    percent,
    worseIfMore,
    days,
    lines,
    prev: prev ? prev : null,
    parts,
  };
}
