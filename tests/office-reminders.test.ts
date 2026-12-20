import assert from "node:assert/strict";
import { test } from "node:test";

import { currentOffice, withOffice } from "@/lib/admin/office-context";
import { officeDay, officeHour, officeMessageWindow, officeMidnight } from "@/lib/admin/office-time";
import { clock, mayTake } from "@/lib/admin/lead-queue";

test("Варшава переводит часы, Ташкент остаётся в UTC+5. Границы дня и SLA локальны", () => {
  const winter = new Date("2026-12-21T07:00:00Z");
  const summer = new Date("2026-06-22T06:00:00Z");
  for (const date of [winter, summer]) {
    assert.equal(officeHour(date, "pl"), 8);
    assert.equal(officeMessageWindow(new Date(+date - 1), "pl"), false);
    assert.equal(officeMessageWindow(date, "pl"), true);
    assert.equal(officeMessageWindow(new Date(+date + 13 * 3600000), "pl"), false);
    assert.equal(clock(date, "pl"), "08:00");
  }
  assert.equal(officeDay(new Date("2026-12-20T22:30:00Z"), "pl"), "2026-12-20");
  assert.equal(officeDay(new Date("2026-12-20T22:30:00Z"), "uz_ge"), "2026-12-21");
  const length = (a: string, b: string) => (+officeMidnight(b, "pl") - +officeMidnight(a, "pl")) / 3600000;
  assert.equal(length("2026-03-29", "2026-03-30"), 23);
  assert.equal(length("2026-10-25", "2026-10-26"), 25);
  const input = {
    staffId: "other", role: "head" as const, now: new Date("2026-12-21T15:00:00Z"), openedAt: null,
    offers: [{ staffId: "first", expiresAt: "2026-12-21T15:10:00Z", outcome: null }],
  };
  assert.equal(mayTake({ ...input, office: "pl" }).ok, false);
  assert.equal(mayTake({ ...input, office: "uz_ge" }).ok, true);
});

test("напоминания и сводки идут только внутри офиса, чужая и ночная доставка исключены", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "stub";
  process.env.TELEGRAM_API_BASE = "https://bot.invalid";
  process.env.TELEGRAM_BOT_TOKEN = "stub";
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const scans: string[] = [];
  const sent: string[] = [];
  const saved: string[] = [];
  const unexpected: string[] = [];
  let claimed = false;
  let fail = false;
  let mismatch = false;
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const office = await currentOffice();
    if (url.host === "bot.invalid") {
      if (url.pathname.endsWith("/getMe")) return Response.json({ ok: true });
      const msg = await req.json();
      sent.push(office + ":" + msg.chat_id);
      if (fail) return Response.json({ ok: false }, { status: 503 });
      return Response.json({ ok: true, result: { message_id: 1 } });
    }
    const table = url.pathname.split("/").pop();
    const filter = table === "staff" || table === "push_subscriptions" ? "in.(" + office + ",all)" : "eq." + office;
    if (url.host !== "db.invalid" || office === "all" || req.headers.get("x-devuz-office") !== office ||
        (req.method !== "POST" && url.searchParams.get("office") !== filter)) unexpected.push(req.url);
    if (table === "lead_reminders" && req.method === "GET") {
      scans.push(office);
      return Response.json([{ id: "r", staff_id: "s", lead_id: "l", due_at: "2026-12-20T01:00:00Z", attempts: 0 }]);
    }
    if (table === "staff") {
      const me = { id: "s", office, role: "head", is_active: true, telegram_user_id: office === "pl" ? 11 : 22 };
      if (url.searchParams.has("role")) return Response.json([me, { ...me, id: "bad", office: "uz_ge", telegram_user_id: 33 }]);
      return Response.json([me]);
    }
    if (req.method === "HEAD" && (table === "leads" || table === "staff_tasks")) {
      return new Response(null, { headers: { "content-range": "0-0/1" } });
    }
    if (table === "leads") return Response.json([{ office: mismatch ? "uz_ge" : office }]);
    if (table === "lead_reminders" && req.method === "PATCH") {
      const patch = await req.json();
      if (patch.due_at || patch.done_at) {
        if (url.searchParams.get("staff_id") !== "eq.s" || url.searchParams.get("cancelled_at") !== "is.null") unexpected.push(req.url);
        return Response.json([{ id: "r", lead_id: "l" }]);
      }
      saved.push(office + ":" + (patch.sent_at ? "sent" : patch.cancelled_at ? "cancelled" : "attempt"));
      return Response.json([]);
    }
    if (table === "team_news_sent") {
      if (req.method === "POST") claimed = true;
      if (req.method === "DELETE") claimed = false;
      return Response.json(claimed ? [{ staff_id: "s" }] : []);
    }
    if (table === "push_subscriptions" || (req.method === "POST" && ["audit_events", "staff_bell"].includes(table ?? ""))) {
      return Response.json([]);
    }
    unexpected.push(req.url);
    return Response.json([]);
  };

  const { runLeadReminders } = await import("@/lib/admin/lead-reminder-sweep");
  const { sendPolandReports, polandPeriods } = await import("@/lib/admin/poland-report-store");
  const { pushInFlight } = await import("@/lib/admin/push-mirror");
  const { serviceClient } = await import("@/lib/supabase");
  const db = serviceClient()!;
  const run = (iso: string) => withOffice("all", () => runLeadReminders(db, () => new Date(iso)));
  await run("2026-12-22T00:00:00Z");
  assert.deepEqual(scans, []);
  assert.equal((await run("2026-12-22T05:30:00Z")).sent, 1);
  assert.equal((await run("2026-12-22T17:30:00Z")).sent, 1);
  assert.deepEqual(scans, ["uz_ge", "pl"]);
  assert.deepEqual(sent, ["uz_ge:22", "pl:11"]);
  mismatch = true;
  await run("2026-12-22T17:30:00Z");
  assert.deepEqual(saved, ["uz_ge:sent", "pl:sent", "pl:cancelled"]);
  assert.equal(sent.length, 2);
  mismatch = false;
  fail = true;
  const evening = new Date("2026-12-22T17:30:00Z");
  assert.equal((await run(evening.toISOString())).failed, 1);
  assert.equal(saved.at(-1), "pl:attempt");
  assert.equal(await sendPolandReports(evening), 0);
  assert.equal(claimed, false);
  fail = false;
  assert.equal(await sendPolandReports(evening), 1);
  assert.equal(await sendPolandReports(evening), 0);
  assert.equal(await sendPolandReports(new Date("2026-12-22T20:00:00Z")), 0);
  assert.equal(polandPeriods(new Date("2026-03-30T08:00:00Z"))[0]?.from, "2026-03-22T23:00:00.000Z");
  assert.equal(polandPeriods(new Date("2026-12-25T15:00:00Z"))[0]?.from, "2026-12-20T23:00:00.000Z");
  const { completeReminder, snoozeReminder } = await import("@/lib/admin/ownership");
  const head = { id: "s", office: "pl", role: "head" } as Parameters<typeof completeReminder>[1];
  await withOffice("pl", async () => {
    assert.equal(await snoozeReminder("r", head, 2, "", "telegram"), true);
    assert.equal(await completeReminder("r", head, "", "telegram"), true);
  });
  await pushInFlight();
  assert.ok(sent.slice(2).every((entry) => entry === "pl:11"));
  assert.deepEqual(unexpected, []);
});
