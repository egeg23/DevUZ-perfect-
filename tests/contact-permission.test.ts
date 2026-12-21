import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file: string) => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("перед первым касанием проверяем текущую бронь и отказы того же получателя", () => {
  const runner = read("scout/runner.mjs");
  const check = runner.indexOf("await canDeliverHello(job, String(userId), key).catch(() => false)");
  assert.ok(check > runner.indexOf("const userId = reach.verdict.userId;") && check < runner.indexOf("await client.sendMessage(userId, { message: job.hello })"));
  const queue = read("lib/admin/outreach-queue.ts").split("export async function canDeliverHello(")[1].split("\n}")[0];
  assert.match(queue, /eq\("dispatch_by", account\)/);
  assert.match(queue, /await contactConflict\(db,/);
  assert.match(queue, /target: job.target, target_user_id: userId/);
  assert.match(queue, /if \(match === null\) return true;/);
  const policy = read("lib/admin/manual-review.ts");
  assert.match(policy, /query.eq\("closed_reason", "refused"\)/);
  assert.match(policy, /if \(error \|\| !data\) return "unknown"/);
  assert.match(policy, /current.peer === other.peer/);
  assert.match(policy, /other.handles.has\(h\)/);
});

test("закрытие менеджером снимает отложенное письмо и черновик", () => {
  const store = read("lib/admin/outreach-store.ts");
  const manual = store.split("export async function manualReplies(")[1].split("\n}")[0];
  assert.match(manual, /is\("closed_reason", null\)/);
  assert.match(manual, /eq\("ai_handling", true\)/);
  assert.match(manual, /Date.now\(\) - TALK_FRESH_MS/);
  const close = store.split("export async function closeTouch(")[1];
  for (const field of ["letter_wanted", "letter_wanted_at", "boss_promised_at"]) assert.ok(close.includes(field + ": null"));
});
