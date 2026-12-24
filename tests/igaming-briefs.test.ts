import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { briefCard, dropBrief, isIgamingBrief, listBriefs, readBrief } from "@/lib/igaming/briefs";
import type { Staff } from "@/lib/admin/session";

/**
 * Владелец, 24.12.2026: «Devuz work менеджеры не обрабатывают. Заявки … вижу
 * только я».
 */
const read = (path: string) => readFileSync(path, "utf8");

test("заявку devuz.work узнаём, обычную форму не трогаем", () => {
  assert.ok(isIgamingBrief("devuz-work", ""));
  assert.ok(isIgamingBrief("form", "Заявка с devuz.work (игры для онлайн-казино). Игра: Crash."));
  for (const source of ["form", "box", "leadgen", undefined]) assert.equal(isIgamingBrief(source, "Нужен сайт"), false);
});

test("заявка devuz.work уходит до лидов, очереди и менеджеров", () => {
  const route = read("app/api/lead/route.ts");
  const branch = route.indexOf("if (isIgamingBrief(");
  assert.ok(branch > 0);
  for (const step of ["await saveLead(", "await attributeAndNotify(", "await routeNewLead(", "await salesRecipients("]) {
    assert.ok(route.indexOf(step) > branch, step);
  }
  assert.match(route.slice(branch, branch + 500), /status: 502[\s\S]*return Response\.json\(\{ ok: true \}\)/);
  const store = read("lib/igaming/briefs.ts");
  assert.doesNotMatch(store, /from\("leads"\)|routeNewLead|salesRecipients/);
  assert.match(store, /eq\("role", "admin"\)/);
  assert.doesNotMatch(store, /"head"/);
});

test("список и «Убрать» — только владельцу", async () => {
  for (const role of ["manager", "head"] as const) {
    assert.deepEqual(await listBriefs({ role }), []);
    assert.equal(await dropBrief("devuz-work:00000000-0000-0000-0000-000000000000", { role } as Staff, ""), false);
  }
  assert.match(read("lib/igaming/briefs.ts"), /if \(!db \|\| staff\.role !== "admin"\) return \[\]/);
  assert.match(read("app/admin/inbox/page.tsx"), /staff\.role === "admin" \? <IgamingBriefs/);
  assert.match(read("app/api/reminders/sweep/route.ts"), /tellBriefs\(new Date\(\)\)/);
});

test("карточка: слова клиента экранируются", () => {
  const row = readBrief({ company: "<b>A</b>", contact: "a@b.c", message: "x & y", at: "2026-12-24T00:00:00Z" });
  assert.ok(row);
  const card = briefCard(row, "https://devuz.studio/admin/inbox");
  assert.match(card, /&lt;b&gt;A&lt;\/b&gt;/);
  assert.match(card, /x &amp; y/);
  assert.equal(readBrief({ company: "A" }), null);
});
