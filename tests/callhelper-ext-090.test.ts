import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { EXT_ID_MAX, OUTCOMES, extIdOf, toggleAction } from "../extension/callhelper/call-extras.mjs";
import { CALLHELPER_EXT_VERSION } from "@/content/callhelper-extension";
import { CALL_OUTCOMES, bookedOf, outcomeOf, type CallSummary } from "@/lib/callhelper/orgs";
import { CSV_HEAD, csvRow } from "@/lib/callhelper/export";
import { dayStats } from "@/lib/callhelper/stats";
import { EXTERNAL_ID_MAX, externalIdOf } from "@/lib/callhelper/export";

/**
 * Расширение 0.9.0 (владелец, 04.12.2026: «Делаем 1-2-3»): номер сделки или
 * звонка в АТС, горячие клавиши и итог звонка от оператора.
 */

const SUM: CallSummary = {
  seconds: 120,
  lines: 6,
  stages: [
    { name: "Знакомство", done: true },
    { name: "Запись", done: false },
  ],
  stagesDone: 1,
  objections: [],
  banned: [],
  missingMust: [],
  recordNotice: true,
};

test("номер сделки: то же правило, что у сервера", () => {
  assert.equal(EXT_ID_MAX, EXTERNAL_ID_MAX);
  for (const v of ["deal:45", "lead:123", "call-48213", "a.b_c", "", "   ", "x".repeat(121), "+7 999 123-45-67", "сделка 5", "deal 45"]) {
    const ext = extIdOf(v);
    const srv = externalIdOf(v.trim() || undefined);
    assert.equal(ext === null, srv === null, v);
  }
  assert.equal(extIdOf("  deal:45 "), "deal:45");
  assert.equal(extIdOf(""), "");
  assert.equal(extIdOf("+7 999 123-45-67"), null, "телефон с пробелами не проходит");
});

test("горячая клавиша: начать, завершить, звук программы — только кнопкой", () => {
  assert.equal(toggleAction({ view: "v-ready", inCall: false, shift: false, source: "tab" }), "start");
  assert.equal(toggleAction({ view: "v-summary", inCall: false, shift: false, source: "tab" }), "start");
  assert.equal(toggleAction({ view: "v-call", inCall: true, shift: false, source: "tab" }), "end");
  assert.equal(toggleAction({ view: "v-call", inCall: false, shift: true, source: "tab" }), "stop-shift");
  assert.equal(toggleAction({ view: "v-ready", inCall: false, shift: false, source: "system" }), "press-button");
  assert.equal(toggleAction({ view: "v-key", inCall: false, shift: false, source: "tab" }), "none");
  const manifest = JSON.parse(readFileSync("extension/callhelper/manifest.json", "utf8"));
  assert.equal(manifest.version, CALLHELPER_EXT_VERSION);
  assert.match(manifest.version, /^0\.(9|1\d)\./);
  assert.ok(manifest.commands._execute_action.suggested_key.default);
  assert.equal(manifest.commands["call-toggle"].suggested_key.default, "Alt+Shift+S");
  const sw = readFileSync("extension/callhelper/sw.js", "utf8");
  assert.match(sw, /chrome\.commands\.onCommand/);
  assert.match(sw, /call-toggle/);
});

test("итог оператора: ключи совпадают с API и главнее этапов", () => {
  assert.deepEqual(OUTCOMES.map((o) => o.key), [...CALL_OUTCOMES]);
  assert.equal(outcomeOf(undefined), undefined);
  assert.equal(outcomeOf("booked"), "booked");
  assert.equal(outcomeOf("won"), null);
  assert.equal(bookedOf(SUM), false, "без отметки — по этапам");
  assert.equal(bookedOf({ ...SUM, outcome: "booked" }), true, "отметка оператора главнее этапов");
  assert.equal(bookedOf({ ...SUM, stagesDone: 2, outcome: "refused" }), false);
  const day = "2026-12-04";
  const calls = [
    { startedAt: "2026-12-04T09:00:00Z", operator: "Анна", seconds: 120, summary: { ...SUM, outcome: "booked" as const } },
    { startedAt: "2026-12-04T10:00:00Z", operator: "Анна", seconds: 120, summary: SUM },
  ];
  const stats = dayStats(calls as never, day);
  assert.equal(stats.goal, 1, "записался — по отметке оператора");
  assert.equal(stats.dropped, 1);
  assert.equal(CSV_HEAD.at(-1), "Итог оператора");
  assert.equal(csvRow({ startedAt: calls[0].startedAt, operator: "Анна", seconds: 120, externalId: "deal:45", summary: calls[0].summary }).at(-1), "записался");
  assert.equal(csvRow({ startedAt: calls[0].startedAt, operator: "Анна", seconds: 120, externalId: null, summary: null }).length, CSV_HEAD.length);
});

test("панель: поле номера, кнопки итога, обработка клавиши", () => {
  const html = readFileSync("extension/callhelper/panel.html", "utf8");
  const js = readFileSync("extension/callhelper/panel.mjs", "utf8");
  assert.match(html, /id="ext-id"/);
  assert.match(html, /Alt\+Shift\+S/);
  assert.match(js, /external_id: externalId/);
  assert.match(js, /\/outcome`/);
  assert.match(js, /chrome\.runtime\.onMessage/);
});
