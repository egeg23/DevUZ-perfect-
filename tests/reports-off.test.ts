/**
 * «Не в отчётах» — владелец убирает человека из отчётов по сотрудникам
 * (staff.reports_off). Владелец, 09.12.2026: «Из отчета по сотрудника убираем
 * Станислава, он идет в качестве партнера».
 *
 * Запуск: npm test
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("каждый отчёт по сотрудникам пропускает «не в отчётах»", () => {
  assert.match(read("lib/admin/staff-report-store.ts"), /\.eq\("reports_off", false\)/);
  assert.match(read("lib/admin/staff-week-store.ts"), /\.eq\("reports_off", false\)/);
  assert.match(read("lib/admin/period-report-store.ts"), /\.eq\("reports_off", false\)/);
  assert.match(read("lib/admin/silence-store.ts"), /!s\.reports_off/);
  assert.match(read("lib/admin/sales-stages-store.ts"), /!s\.reports_off/);
  assert.match(read("lib/admin/hq-store.ts"), /!s\.reports_off/);
});

test("ставит только владелец, менеджеру и руководителю, с журналом", () => {
  const team = read("lib/admin/team.ts");
  const at = team.indexOf("export async function setReportsOff(");
  const body = team.slice(at, team.indexOf("export async function", at + 10));
  assert.match(body, /if \(actor\.role !== "admin"\) return \{ ok: false, reason: "forbidden" \}/);
  assert.match(body, /\.in\("role", \["manager", "head"\]\)/);
  assert.match(body, /record\("staff\.reports_off"/);
  assert.match(read("app/admin/team/actions.ts"), /export async function setReports[\s\S]*?requireAdmin\(\)/);
  assert.match(read("app/admin/team/page.tsx"), /viewer\.role === "admin" && \(member\.role === "manager" \|\| member\.role === "head"\) \? \(\s*<ReportsBlock/);
  assert.match(read("supabase/migrations/0210_staff_reports_off.sql"), /add column if not exists reports_off boolean not null default false/);
});
