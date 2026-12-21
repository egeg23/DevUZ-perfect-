import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { projectFlags, projectReview } from "@/lib/admin/project-review";
import type { Staff } from "@/lib/admin/session";

const project = { id: "p", stage: "design", owner_staff_id: "s", owner_active: false, lead_id: null, deadline: null };
const missing = { noTasks: new Set(["p"]), noPayments: new Set(["p"]) };

test("пробелы в активном проекте, пропуск закрытых и непроверенных связей", () => {
  assert.deepEqual(projectFlags(project, 30, missing), ["inactiveOwner", "noLead", "noDeadline", "stalled", "noTasks", "noPayments"]);
  assert.deepEqual(projectFlags({ ...project, owner_active: true, lead_id: "l", deadline: "2026-12-30" }, 29, { noTasks: null, noPayments: null }), []);
  for (const stage of ["done", "cancelled", "paused"]) {
    assert.deepEqual(projectFlags({ ...project, stage }, 90, missing), []);
  }
});

test("менеджер не получает сверку, руководитель без офиса не получает общие данные", async () => {
  assert.equal(await projectReview({ role: "manager", office: "pl" } as Staff), null);
  await assert.rejects(() => projectReview({ role: "head" } as Staff), /Missing staff office/);
  const page = readFileSync("app/admin/projects/page.tsx", "utf8");
  assert.match(page, /\[projects, review, people\] = await Promise\.all\(\[\s*listProjects\(includeClosed\),\s*projectReview\(staff\),/);
  const review = readFileSync("lib/admin/project-review.ts", "utf8");
  assert.doesNotMatch(review, /\.(insert|update|upsert|delete)\(/);
  assert.match(review, /\.eq\("projects\.office", office\)/);
  assert.match(review, /\.eq\("staff_tasks\.office", office\)/);
  assert.match(review, /\.eq\("status", "won"\)\.is\("projects", null\)/);
  assert.match(review, /readPayments = staff\.role === "admin"/);
});
