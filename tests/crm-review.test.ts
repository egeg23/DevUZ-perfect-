import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { reviewLeads, reviewOffice } from "@/lib/admin/crm-review";
import { reviewDict } from "@/content/admin-panel/crm-review";
import { PANEL_LOCALES, pick } from "@/lib/admin/i18n";

const now = new Date("2026-12-21T05:00:00Z");
const before = "2026-11-15T12:00Z";
const row = { office: "uz_ge", status: "taken", priority: "warm", created_at: before, assigned_staff_id: "a", request_no: null };
const entry = { label: "Test", movedAt: before, ownerId: "a", askedAt: null, snoozedUntil: null };

test("очереди руководителей разделены, неизвестный офис и менеджер не допущены", () => {
  for (const office of ["pl", "uz_ge"] as const) {
    assert.equal(reviewOffice({ role: "head", office }), office);
    assert.equal(reviewOffice({ role: "manager", office }), null);
  }
  assert.equal(reviewOffice({ role: "head", office: "all" }), null);
  assert.equal(reviewOffice({ role: "head" }), null);
  assert.equal(reviewOffice({ role: "admin", office: "all" }), "all");
  for (const locale of PANEL_LOCALES) assert.ok(pick(reviewDict, locale).title);
});

test("свободные, просроченные, отложенные и отключённые не дублируются", () => {
  const groups = reviewLeads([
    { ...row, id: "idle" }, { ...row, id: "hot", priority: "hot" },
    { ...row, id: "hold" }, { ...row, id: "given", assigned_staff_id: "b" },
    { ...row, id: "off", assigned_staff_id: "retired" },
    { ...row, id: "won", status: "won" }, { ...row, id: "lost", status: "lost" },
    { ...row, id: "free", status: "new", assigned_staff_id: null },
    { ...row, id: "recent", status: "new", assigned_staff_id: null, created_at: now.toISOString() },
  ], [
    ...["idle", "hot", "given", "won", "lost"].map(id => ({ ...entry, id })),
    { ...entry, id: "hold", snoozedUntil: "2026-12-28T05:00Z" },
  ], new Set(["a", "b"]), now);
  assert.deepEqual(groups.idle.map(r => r.id), ["hot", "idle"]);
  assert.deepEqual(groups.free.map(r => r.id), ["free"]);
  assert.deepEqual(groups.planned.map(r => r.id), ["hold"]);
  assert.deepEqual(groups.inactive.map(r => r.id), ["off"]);
});

test("страница работает без операций записи или исходящих запросов к клиентам", () => {
  for (const path of ["lib/admin/crm-review-store.ts", "app/admin/leads/review/page.tsx"]) {
    const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\.(insert|update|delete|upsert)\(|sendMessage\(|queueOutreach\(/);
  }
  const store = readFileSync("lib/admin/crm-review-store.ts", "utf8");
  assert.match(store, /office !== "pl" && opens\(staff, "\/admin\/prospect"\)/);
  assert.match(store, /withOffice\(office,/);
  assert.match(store, /\.is\("closed_reason", null\)\.is\("sent_at", null\)/);
});
