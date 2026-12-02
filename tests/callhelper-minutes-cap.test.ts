import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_API_ERRORS } from "@/content/callhelper-api";
import { orgGate, type Org } from "@/lib/callhelper/orgs";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const org = (over: Partial<Org> = {}): Org => ({ id: "o1", name: "Тест", plan: "start", operators: 10, trialStartedAt: null, paidUntil: "2027-01-01T00:00:00Z", active: true, ...over });

test("свой пакет минут: вместо тарифа, сверх него подсказки встают", () => {
  const free = orgGate(org(), 600 * 60, NOW);
  assert.ok(free.ok && free.minutesIncluded === 10_000, "без лимита — тариф × места");
  const capped = orgGate(org({ minutesCap: 500 }), 120 * 60, NOW);
  assert.ok(capped.ok);
  assert.equal(capped.ok && capped.minutesIncluded, 500);
  assert.equal(capped.ok && capped.minutesLeft, 380);
  assert.deepEqual(orgGate(org({ minutesCap: 500 }), 500 * 60, NOW), { ok: false, reason: "minutes_over" });
  assert.deepEqual(orgGate(org({ minutesCap: 500, paidUntil: "2026-12-01T00:00:00Z" }), 0, NOW), { ok: false, reason: "unpaid" }, "срок важнее лимита");
});

test("«минуты кончились» понятно везде: кабинет, расширение, панель, описание API", () => {
  assert.ok(CALLHELPER_API_ERRORS.some((e) => e.code === "minutes_over"));
  assert.match(readFileSync("extension/callhelper/panel.mjs", "utf8"), /minutes_over: "/);
  assert.match(readFileSync("extension/callhelper/panel.mjs", "utf8"), /FATAL = \[[^\]]*"minutes_over"/);
  assert.equal((readFileSync("content/callhelper-page.ts", "utf8").match(/minutes_over: "/g) ?? []).length, 2);
  assert.equal((readFileSync("content/admin-panel/callhelper.ts", "utf8").match(/minutes_over: "/g) ?? []).length, 3);
  assert.match(readFileSync("lib/callhelper/api-store.ts", "utf8"), /minutes_cap/);
});
