import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";
import { DRILL_KEYS, drillOf } from "@/lib/callhelper/drill";
import type { OrgStats } from "@/lib/callhelper/stats";

const op = (name: string, calls: number, score: number, record: number, banned: number, must: number) => ({
  name,
  calls,
  seconds: calls * 120,
  avgSeconds: 120,
  stagesRate: score,
  recordRate: record,
  bannedCalls: banned,
  objections: [],
  errors: must ? [{ kind: "must" as const, label: "Назвать имя", count: must }] : [],
  score,
});

const stats: OrgStats = {
  days: 30,
  calls: 30,
  seconds: 3600,
  avgSeconds: 120,
  withSummary: 30,
  stagesRate: 70,
  recordRate: 90,
  bannedCalls: 3,
  mustMissedCalls: 2,
  score: 75,
  byDay: [
    { day: "2026-11-28", calls: 4, seconds: 400 },
    { day: "2026-11-29", calls: 9, seconds: 1200 },
    { day: "2026-11-30", calls: 0, seconds: 0 },
  ],
  prev: { calls: 20, seconds: 2400, score: 70 },
  operators: [op("Анна", 20, 85, 100, 0, 0), op("Игорь", 10, 60, 80, 3, 2)],
  objections: [],
  errors: [
    { kind: "banned", label: "дёшево", count: 3 },
    { kind: "must", label: "Назвать имя", count: 2 },
  ],
  stuck: [{ label: "Запись", count: 5 }],
};

test("подробности плиток: строки по операторам, лучший и отстающий", () => {
  const score = drillOf("score", stats);
  assert.deepEqual(score.rows.map((r) => [r.name, r.mark]), [["Анна", "best"], ["Игорь", "worst"]]);
  assert.equal(score.team, 75);
  assert.equal(score.prev, 70);
  assert.deepEqual(score.parts, { stages: 70, record: 90, clean: 90, must: 93 });

  const calls = drillOf("calls", stats);
  assert.deepEqual(calls.rows.map((r) => [r.name, r.mark, r.part]), [["Анна", "most", 67], ["Игорь", null, 33]], "меньше звонков — не «отстаёт»");
  assert.equal(calls.team, null, "у суммы нет метки команды");
  assert.deepEqual(calls.days.map((d) => d.day), ["2026-11-29", "2026-11-28"], "пустые дни не загруженные");

  const record = drillOf("record", stats);
  assert.equal(record.rows.find((r) => r.name === "Игорь")?.mark, "low");

  const banned = drillOf("banned", stats);
  assert.equal(banned.rows[0].name, "Игорь");
  assert.equal(banned.rows[0].mark, "worst");
  assert.equal(banned.rows[1].mark, null, "ноль запрещённых — без метки");
  assert.deepEqual(banned.lines, [{ label: "дёшево", count: 3 }]);
  assert.deepEqual(drillOf("must", stats).rows.map((r) => r.value), [2, 0]);
  assert.deepEqual(drillOf("stages", stats).lines, stats.stuck);
  assert.ok(drillOf("avg", stats).rows.every((r) => r.mark === null), "одинаковые значения — без меток");
});

test("подробности плиток: у каждой объяснение, плитка — кнопка с aria-expanded", () => {
  for (const k of DRILL_KEYS) {
    const text = T.overview.drill.explain[k];
    assert.ok(text.length > 30, k);
    assert.doesNotMatch(text, /—|–| - /, `${k}: без тире`);
  }
  const tile = readFileSync("components/callhelper/cabinet-drill.tsx", "utf8");
  assert.match(tile, /aria-expanded=\{open\}/);
  assert.match(tile, /aria-controls=\{`drill-\$\{id\}`\}/);
  assert.match(tile, /e\.key === "Escape"/, "Esc закрывает");
  const view = readFileSync("components/callhelper/cabinet-overview.tsx", "utf8");
  for (const k of DRILL_KEYS) assert.match(view, new RegExp(`<KpiTile[\\s\\S]*?id="${k}"`), `плитка ${k}`);
});
