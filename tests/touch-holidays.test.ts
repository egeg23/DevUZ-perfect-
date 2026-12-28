import assert from "node:assert/strict";
import { test } from "node:test";

import { reportText, type DayStats } from "@/lib/admin/autopilot";
import { withOffice } from "@/lib/admin/office-context";
import { isTouchHoliday, isTouchWorkday, isWorkday, quotaOf } from "@/lib/admin/portion";
import { streamHours } from "@/lib/admin/stream";
import { messageWindow } from "@/lib/admin/tasks";

const at = (day: string, hour = "12:00") => new Date(`${day}T${hour}:00+05:00`);
const holidays = ["2026-12-31", "2027-01-01"];

test("разовая пауза касаний — ровно два дня Ташкента, не все рабочие окна", () => {
  for (const day of holidays) {
    assert.equal(isTouchHoliday(at(day, "00:00")), true);
    assert.equal(isTouchHoliday(at(day, "23:59")), true);
    assert.equal(isTouchWorkday(at(day)), false);
    assert.equal(streamHours(at(day)), false);
    assert.equal(isWorkday(at(day)), true, "общий календарь рабочей переписки не изменился");
    assert.equal(messageWindow(at(day), "uz_ge"), true);
    assert.equal(messageWindow(at(day), "pl"), true);
  }
  assert.equal(isTouchHoliday(new Date("2026-12-30T18:59:59Z")), false);
  assert.equal(isTouchHoliday(new Date("2026-12-30T19:00:00Z")), true);
  assert.equal(isTouchHoliday(new Date("2027-01-01T18:59:59Z")), true);
  assert.equal(isTouchHoliday(new Date("2027-01-01T19:00:00Z")), false);
  for (const day of ["2026-12-30", "2027-01-04", "2027-12-31"]) {
    assert.equal(isTouchWorkday(at(day)), true);
    assert.equal(streamHours(at(day)), true);
  }
  assert.equal(isTouchWorkday(at("2027-01-02")), false, "суббота по обычному расписанию порций");
  assert.equal(quotaOf(30), 6, "недельный план не переписываем");
});

test("дневной отчёт показывает факты и паузу, а не невыполнение нормы", () => {
  const stats: DayStats = {
    day: "2026-12-31", target: 20, enabled: true, sent: 1, byAccount: [],
    inFlight: 4, attempts: 5, manual: 0, dropped: 0, replies: 2,
    taken: 1, refused: 0, weekSent: 8, weekReplies: 3, replied: [],
    trouble: "synthetic",
  };
  for (const day of holidays) {
    const text = reportText({ ...stats, day }, String);
    assert.match(text, /Праздничная пауза/);
    assert.match(text, /Написали — ушло в Telegram: <b>1<\/b>/);
    assert.match(text, /Ждут отправки: 4 — после праздничной паузы/);
    assert.match(text, /Ответили: <b>2<\/b>/);
    assert.doesNotMatch(text, /Не добрали|⚠️|из 20|сбоил/);
  }
  assert.match(reportText({ ...stats, day: "2027-01-04" }, String), /из 20 ⚠️/);
});

test("свип касаний всех офисов в праздник не обращается к БД и не начисляет просрочки; после паузы один claim на день", async (t) => {
  const original = globalThis.fetch;
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "synthetic",
    TELEGRAM_API_BASE: "https://bot.invalid",
    TELEGRAM_BOT_TOKEN: "synthetic",
  };
  for (const [key, value] of Object.entries(env)) {
    const before = process.env[key];
    process.env[key] = value;
    t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
  }
  const claims = new Map<string, { assigned_at: string; reported_at: null }>();
  const touched: string[] = [];
  let phase: "holiday" | "workday" | "queue" = "holiday";
  let queueDay = at("2026-12-31");
  let queued = [{ id: "automatic", target: "@synthetic_auto", target_kind: "handle", host: "invalid.example", message: null, autopilot_at: "2026-12-30T09:00:00Z", claimed_by: null },
    { id: "manual", target: "@synthetic_manual", target_kind: "handle", host: "invalid.example", message: "Тест", autopilot_at: null, claimed_by: "manager" }];
  const taken: string[] = [];
  let queueFilter: string | null = null;
  let preflight = false;
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    touched.push(`${req.method} ${url.host}${url.pathname}`);
    assert.equal(url.host, "db.invalid", "проверка без реальной БД, модели и Telegram");
    assert.notEqual(phase, "holiday", "праздничный проход должен выйти до обращения к базе");
    const table = url.pathname.split("/").pop();
    if (phase === "workday") {
      if (table === "touch_portion_days" && req.method === "GET") {
        const day = url.searchParams.get("day")?.slice(3) ?? "";
        return Response.json(claims.has(day) ? [claims.get(day)] : []);
      }
      if (table === "touch_portion_days" && req.method === "POST") {
        const payload = await req.json();
        if (claims.has(payload.day)) return Response.json([]);
        claims.set(payload.day, { assigned_at: payload.assigned_at, reported_at: null });
        return Response.json([{ day: payload.day }]);
      }
      assert.equal(table, "staff");
      assert.equal(req.method, "GET");
      return Response.json([]);
    }
    if (table === "prospects" && req.method === "PATCH") {
      assert.equal(preflight, false, "праздничная проверка не сбрасывает бронь и не меняет очередь");
      const id = url.searchParams.get("id")?.slice(3);
      assert.ok(id);
      taken.push(id);
      queued = queued.filter(row => row.id !== id);
      return Response.json([{ id }]);
    }
    if (table === "prospects" && url.searchParams.get("dispatch_by") === "eq.extra") {
      return Response.json([{ office: "uz_ge", autopilot_at: "2026-12-30T09:00:00Z", phones: [], whatsapp: [], telegram: [] }]);
    }
    if (table === "prospects" && url.searchParams.get("status") === "eq.sending") {
      queueFilter = url.searchParams.get("autopilot_at");
      assert.equal(queueFilter, isTouchHoliday(queueDay) ? "is.null" : null);
      return Response.json(queueFilter ? queued.filter(row => row.autopilot_at === null) : queued);
    }
    return Response.json([]);
  };
  t.after(() => { globalThis.fetch = original; });

  const portions = await import("@/lib/admin/portion-store");
  const { feedStreams, feedStream } = await import("@/lib/admin/stream-store");
  const { runFollowups } = await import("@/lib/admin/outreach-followup");
  const { runAutopilot } = await import("@/lib/admin/autopilot-store");
  const { runBossAsks } = await import("@/lib/admin/sales-after-reply-store");
  const { runSilence } = await import("@/lib/admin/silence-store");
  const { sendStaffReport } = await import("@/lib/admin/staff-report-store");
  const { nextQueued, canDeliverHello } = await import("@/lib/admin/outreach-queue");
  const empty = { assigned: null, replaced: 0, delivered: 0, texted: 0, reported: 0 };
  for (const office of ["uz_ge", "pl"] as const) {
    await withOffice(office, async () => {
      for (const day of holidays) {
        for (const hour of ["07:00", "12:00", "18:00"]) {
          assert.deepEqual(await portions.runPortions(at(day, hour)), empty);
        }
        assert.equal(await portions.preparePortionsInBackground(at(day)), 0);
        assert.equal(await portions.prepareNextPortion(at(day)), false);
        assert.equal(await portions.deliverReplacement("synthetic", at(day)), undefined);
        assert.equal(await feedStreams(at(day)), 0);
        assert.equal(await feedStream("synthetic", at(day)), 0);
        assert.deepEqual(await runFollowups(at(day)), { queued: 0, errors: [] });
        assert.deepEqual(await runAutopilot(at(day)), { queued: 0, dropped: [], errors: [], skipped: "holiday" });
        assert.equal(await runBossAsks(at(day).getTime()), 0);
        assert.equal(await runSilence(at(day)), 0);
        assert.equal(await sendStaffReport(at(day, "18:00")), 0);
      }
    });
  }
  assert.deepEqual(touched, []);
  phase = "workday";
  for (const day of ["2026-12-30", "2027-01-04"]) {
    assert.deepEqual(await portions.assignPortions(at(day, "07:00")), { people: 0, items: 0 });
    assert.equal(await portions.assignPortions(at(day, "07:00")), null);
  }
  assert.deepEqual([...claims.keys()], ["2026-12-30", "2027-01-04"]);

  phase = "queue";
  const manual = await nextQueued(queueDay.getTime(), "extra");
  assert.equal(manual?.id, "manual", "ручное письмо не застрянет за автопрогоном");
  assert.deepEqual(queued.map(row => row.id), ["automatic"]);
  queueDay = at("2027-01-01");
  assert.equal(await nextQueued(queueDay.getTime(), "extra"), null);
  assert.equal(queueFilter, "is.null");
  assert.deepEqual(taken, ["manual"], "автопрогон не получил бронь в оба праздника");
  preflight = true;
  assert.equal(await canDeliverHello({ id: "automatic", target: "@synthetic_auto", kind: "handle",
    message: "", hello: "Тест", host: "invalid.example" }, "synthetic-user", "extra", queueDay.getTime()), false);
  assert.deepEqual(queued.map(row => row.id), ["automatic"]);
  preflight = false;
  queueDay = at("2027-01-04");
  assert.equal((await nextQueued(queueDay.getTime(), "extra"))?.id, "automatic");
  assert.deepEqual(taken, ["manual", "automatic"]);
  assert.deepEqual(queued, []);
});
