import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { currentOffice, withOffice } from "@/lib/admin/office-context";
import { canAct, dueBucket, localInputValue, messageWindow, movedDue, parseDueText, parseLocalInput, quickDue, taskWindow } from "@/lib/admin/tasks";

const read = (file: string) => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("Варшава — сроки, быстрый перенос, границы дня, смена времени и рабочие часы", () => {
  const winter = new Date("2026-01-05T07:00Z");
  const summer = new Date("2026-07-06T07:00Z");
  assert.equal(localInputValue(winter, "pl"), "2026-01-05T08:00");
  assert.equal(localInputValue(summer, "pl"), "2026-07-06T09:00");
  assert.equal(localInputValue(summer, "all"), "2026-07-06T12:00");
  assert.equal(parseDueText("05.01 08:00", winter, "pl")?.getTime(), winter.getTime());
  assert.equal(parseLocalInput("2026-07-06T09:00", "pl")?.getTime(), summer.getTime());
  assert.equal(parseLocalInput("2026-03-29T02:30", "pl"), null);
  assert.equal(parseDueText("29.03 02:30", winter, "pl"), null);
  assert.equal(parseLocalInput("2026-10-25T02:30", "pl")?.toISOString(), "2026-10-25T00:30:00.000Z");
  assert.equal(quickDue("tomorrow", new Date("2026-03-28T15:00Z"), "pl").toISOString(), "2026-03-29T16:00:00.000Z");
  assert.equal(movedDue("3d", null, new Date("2026-10-23T16:00Z"), "pl").toISOString(), "2026-10-26T17:00:00.000Z");
  assert.equal(dueBucket({ due_at: "2026-07-06T22:15Z", status: "new" }, new Date("2026-07-06T21:15Z"), "pl"), "tomorrow");
  assert.equal(messageWindow(winter, "pl"), true);
  assert.equal(messageWindow(new Date("2026-01-05T06:59Z"), "pl"), false);
  assert.equal(messageWindow(new Date("2026-07-06T19:00Z"), "pl"), false);
  assert.equal(taskWindow(winter, "pl"), false);
  assert.equal(taskWindow(summer, "pl"), true);
  assert.equal(taskWindow(new Date("2026-07-05T08:00Z"), "pl"), false);
});

test("доступ только владельцу, защита от устаревшей формы и атомарная история", () => {
  const legacy = { creator_id: "one", assignee_id: "two", status: "new", office: "private" } as const;
  assert.equal(canAct(legacy, "two", "take"), "not_yours");
  assert.equal(canAct(legacy, "one", "cancel"), "not_yours");
  assert.equal(canAct({ ...legacy, creator_id: "two" }, "two", "take"), null);
  const sql = read("supabase/migrations/0215_task_recovery.sql");
  assert.match(sql, /current_user <> 'service_role'/);
  assert.match(sql, /'x-devuz-office'\) is distinct from 'all'/);
  assert.match(sql, /id=p_actor and role='admin' and office='all' and is_active for share/);
  assert.match(sql, /assignee_id=p_previous and updated_at=p_version\s+and status in \('new','in_work'\) and office in \('uz_ge','pl'\)\s+for update/);
  assert.match(sql, /id=p_previous and office=item.office and not is_active for share/);
  assert.match(sql, /id=p_assignee and is_active and \(office=item.office or id=p_actor\) for share/);
  assert.match(sql, /insert into public.staff_task_events[\s\S]+insert into public.audit_events/);
  assert.match(sql, /from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.recover_office_task.*to service_role;/);
  assert.match(read("supabase/migrations/0215_task_recovery.down.sql"), /drop function if exists public\.recover_office_task/);
  const action = read("app/admin/tasks/actions.ts").split("export async function recoverTaskAction")[1];
  assert.match(action, /requireAdmin\(\)[\s\S]*staff\.office !== "all"[\s\S]*db\.rpc\("recover_office_task"[\s\S]*p_actor: staff\.id/);
  assert.doesNotMatch(action, /\.update\(|\.insert\(/);
  assert.match(read("app/admin/tasks/[id]/page.tsx"), /task.status === "cancelled"\s+\? t.statusCancelled/);
  assert.match(read("app/api/telegram/webhook/route.ts"), /staff\?\.role === "admin" && staff\.office === "all"[\s\S]+query\.message\?\.chat\.id === sender && kind === TASK_CALLBACK[\s\S]+withOffice\("all", \(\) => handleTaskButton/);
});

test("очередь задач — при отказе Telegram повтор только недоставленного адресату", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "stub";
  process.env.TELEGRAM_API_BASE = "https://bot.invalid";
  process.env.TELEGRAM_BOT_TOKEN = "stub";
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const task = {
    id: "00000000-0000-4000-8000-000000000001", office: "pl", assignee_id: "worker", creator_id: "creator", status: "in_work",
    title: "Test", body: "", due_at: "2026-10-05T05:00:00Z", updated_at: "2026-10-04T05:00:00Z",
    overdue_sent_at: null, overdue_creator_pending: false,
  };
  const sent: number[] = [];
  const bell: string[] = [];
  const unexpected: string[] = [];
  const marked: Record<string, string | null> = { staff_tasks: null, staff_task_events: null };
  let fail = 111;
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.host === "bot.invalid") {
      if (url.pathname.endsWith("/getMe")) return Response.json({ ok: true });
      const { chat_id } = await req.json();
      sent.push(chat_id);
      if (await currentOffice() !== "pl") unexpected.push("office");
      if (chat_id === fail) return Response.json({ ok: false }, { status: 503 });
      return Response.json({ ok: true, result: { message_id: 1 } });
    }
    const office = req.headers.get("x-devuz-office");
    const table = url.pathname.split("/").pop();
    if (office === "all" && table === "staff") return Response.json([
      { id: "worker", office: "pl", is_active: true },
      { id: "former", office: "pl", is_active: false },
    ]);
    if (office === "all" && table === "staff_tasks") return Response.json([
      { ...task, id: "mixed", office: "private" },
      { ...task, id: "self", office: "private", creator_id: task.assignee_id },
      { ...task, id: "inactive", assignee_id: "former" }, task,
    ]);
    if (office === "uz_ge") return Response.json([]);
    if (office !== "pl" || url.host !== "db.invalid") unexpected.push(req.url);
    if (table === "staff") return Response.json([
      { id: "worker", telegram_user_id: 111, is_active: true },
      { id: "creator", telegram_user_id: 222, is_active: true },
    ]);
    if (table === "staff_bell") {
      bell.push((await req.json()).staff_id);
      return Response.json([]);
    }
    if (req.method === "PATCH" && table && table in marked && url.searchParams.has("notified_at")) {
      const patch = await req.json();
      const old = url.searchParams.get("notified_at");
      if (old !== (marked[table] ? "eq." + marked[table] : "is.null")) unexpected.push(req.url);
      if ("notified_at" in patch) marked[table] = patch.notified_at;
      const row = table === "staff_tasks" ? task : { id: 8, task_id: task.id, actor_id: "worker", kind: "taken", notify_staff_id: "creator" };
      return Response.json(req.headers.get("Accept")?.includes("object") ? row : [row]);
    }
    if (table === "push_subscriptions" || table === "staff_task_events") return Response.json([]);
    if (table === "staff_tasks" && req.method === "GET") {
      if (url.searchParams.get("select") === "id") return Response.json([]);
      return Response.json(req.headers.get("Accept")?.includes("object") ? task : [task]);
    }
    if (table === "staff_tasks" && req.method === "PATCH") {
      if (url.searchParams.get("office") !== "eq.pl" || url.searchParams.get("id") !== "eq." + task.id) unexpected.push(req.url);
      const old = url.searchParams.get("overdue_sent_at");
      if (old !== (task.overdue_sent_at ? "eq." + task.overdue_sent_at : "is.null")) unexpected.push(req.url);
      Object.assign(task, await req.json());
      return Response.json([{ id: task.id }]);
    }
    unexpected.push(req.url);
    return Response.json([]);
  };
  const { datePrompt, dueText } = await import("@/lib/admin/task-bot");
  assert.match(dueText("2026-07-06T07:00Z", "pl"), /09:00 \(Варшава\)/);
  assert.match(datePrompt("pl"), /по Варшаве/);
  const { runTaskSweep, taskRecovery, deliverAssignment, deliverEvent } = await import("@/lib/admin/task-store");
  const { sendTaskNotice } = await import("@/lib/qualify/telegram");
  const { pushInFlight } = await import("@/lib/admin/push-mirror");
  const now = new Date("2026-10-05T07:00:00Z");
  const owner = { role: "admin", office: "all" } as Parameters<typeof taskRecovery>[0];
  assert.equal(await withOffice("pl", () => taskRecovery(owner)), null);
  assert.equal(await withOffice("all", () => taskRecovery({ ...owner, role: "head" })), null);
  const recovery = await withOffice("all", () => taskRecovery(owner));
  assert.deepEqual(recovery?.tasks.map((row) => row.id), ["mixed", "inactive"]);
  assert.equal((await runTaskSweep(now)).errors.length, 1);
  assert.equal(task.overdue_sent_at, null);
  fail = 222;
  assert.equal((await runTaskSweep(now)).errors.length, 1);
  assert.equal(task.overdue_creator_pending, true);
  fail = 0;
  assert.deepEqual((await runTaskSweep(now)).errors, []);
  assert.equal(task.overdue_creator_pending, false);
  assert.equal((await runTaskSweep(now)).nudges, 0);
  await pushInFlight();
  assert.deepEqual(sent, [111, 111, 222, 222]);
  assert.deepEqual(bell.sort(), ["creator", "worker"]);

  await withOffice("pl", async () => {
    fail = 111;
    assert.equal(await deliverAssignment(task.id), false);
    assert.equal(marked.staff_tasks, null);
    fail = 222;
    assert.equal(await deliverAssignment(task.id), true);
    assert.ok(marked.staff_tasks);
    assert.equal(await deliverEvent(8), false);
    assert.equal(marked.staff_task_events, null);
    fail = 0;
    assert.equal(await deliverEvent(8), true);
    assert.ok(marked.staff_task_events);
  });
  await pushInFlight();
  assert.equal(bell.length, 4);
  assert.deepEqual(sent.slice(4), [111, 111, 222, 222]);

  delete process.env.TELEGRAM_BOT_TOKEN;
  assert.equal(await withOffice("pl", () => sendTaskNotice(111, "Только панель")), "panel");
  await pushInFlight();
  assert.equal(bell.length, 5);
  assert.equal(sent.length, 8);
  assert.deepEqual(unexpected, []);
});
