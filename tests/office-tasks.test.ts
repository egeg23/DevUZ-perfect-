import assert from "node:assert/strict";
import { test } from "node:test";

import { currentOffice, withOffice } from "@/lib/admin/office-context";
import type { Task } from "@/lib/admin/tasks";

test("задачи двух офисов — раздельные проходы, адресаты и проверка исполнителя и проекта", async (t) => {
  // Перехватываем все вызовы до загрузки клиента базы и бота.
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "stub";
  process.env.TELEGRAM_API_BASE = "https://bot.invalid";
  process.env.TELEGRAM_BOT_TOKEN = "stub";
  const claimed = new Set<string>();
  const scans: string[] = [];
  const sent: string[] = [];
  const bell: string[] = [];
  const unexpected: string[] = [];
  let subscribed = false;
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.host === "bot.invalid") {
      if (!url.pathname.endsWith("/getMe")) sent.push(`${await currentOffice()}:${(await req.json()).chat_id}`);
      return Response.json({ ok: true, result: { message_id: 1 } });
    }
    const office = req.headers.get("x-devuz-office");
    const table = url.pathname.split("/").pop();
    if (office !== "uz_ge" && office !== "pl") {
      unexpected.push(req.url);
      return Response.json([]);
    }
    const chat = office === "pl" ? 111 : 222;
    const shared = table === "staff" || table === "push_subscriptions";
    const filter = shared ? `in.(${office},all)` : `eq.${office}`;
    if (req.method !== "POST" && url.searchParams.get("office") !== filter) unexpected.push(req.url);
    if (table === "staff") return Response.json([{ id: office, telegram_user_id: chat, is_active: true, role: "head" }]);
    if (table === "projects") return Response.json([{ id: office, title: office }]);
    if (table === "push_subscriptions") return Response.json(subscribed ? [{ id: office, staff_id: office }] : []);
    if (table === "staff_bell" && req.method === "POST") {
      bell.push(`${office}:${(await req.json()).staff_id}`);
      return Response.json([]);
    }
    if (table === "staff_task_events" && req.method === "GET") return Response.json([]);
    if (table === "staff_tasks" && req.method === "GET") {
      if (url.searchParams.get("select") === "id") return Response.json([]);
      scans.push(office);
      return Response.json([{
        id: office, office, title: office, body: "", status: "in_work", creator_id: office, assignee_id: office,
        updated_at: "2026-10-04T05:00:00Z", due_at: "2026-10-05T05:00:00Z",
      }]);
    }
    if (table === "staff_tasks" && req.method === "PATCH" && url.searchParams.get("overdue_sent_at") === "is.null") {
      if (claimed.has(office)) return Response.json([]);
      claimed.add(office);
      return Response.json([{ id: office }]);
    }
    unexpected.push(req.url);
    return Response.json([]);
  };

  const { afterAct, createTasks, runTaskSweep } = await import("@/lib/admin/task-store");
  const { pushInFlight } = await import("@/lib/admin/push-mirror");
  const { subscribedChats, forgetPushChats } = await import("@/lib/admin/push-store");
  const now = new Date("2026-10-05T07:00:00Z");
  await withOffice("all", async () => {
    await afterAct({ office: "private", tg_chat: 333, tg_message_id: 4 } as Task, 1, now);
    assert.deepEqual(await runTaskSweep(now), { assigned: 0, steps: 0, nudges: 2, errors: [] });
    assert.equal((await runTaskSweep(now)).nudges, 0);
    await pushInFlight();
  });
  assert.deepEqual(scans, ["uz_ge", "pl", "uz_ge", "pl"]);
  assert.deepEqual(sent.sort(), ["pl:111", "uz_ge:222"]);
  assert.deepEqual(bell.sort(), ["pl:pl", "uz_ge:uz_ge"]);

  subscribed = true;
  forgetPushChats();
  for (const office of ["pl", "uz_ge"] as const) {
    await withOffice(office, async () => {
      const chats = await subscribedChats();
      assert.deepEqual([...chats.keys()], [office === "pl" ? 111 : 222]);
      assert.equal(await subscribedChats(), chats);
      const actor = { id: office, office, role: "head" } as Parameters<typeof createTasks>[1];
      const other = office === "pl" ? "uz_ge" : "pl";
      const input = { title: "Test", body: "", due: null, projectId: null, assigneeIds: [office] };
      assert.deepEqual(await createTasks({ ...input, assigneeIds: [office, other] }, actor, ""), { ok: false, reason: "assignee" });
      assert.deepEqual(await createTasks({ ...input, projectId: other }, actor, ""), { ok: false, reason: "project" });
    });
  }
  assert.deepEqual(unexpected, []);
});
