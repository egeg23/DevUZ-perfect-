import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { boxPeriod, boxStatus, setBoxEnrollment, workingTeam } from "@/lib/callhelper/box-store";

test("DevUz Box: месяц закрывается в полночь Москвы, в том числе в январе и после високосного февраля", () => {
  assert.deepEqual(boxPeriod(new Date("2026-12-31T20:59:59.999Z")), {
    start: "2026-10-31T21:00:00.000Z", end: "2026-11-30T21:00:00.000Z",
  });
  assert.deepEqual(boxPeriod(new Date("2026-12-31T21:00:00Z")), {
    start: "2026-11-30T21:00:00.000Z", end: "2026-12-31T21:00:00.000Z",
  });
  assert.deepEqual(boxPeriod(new Date("2028-03-31T10:00:00Z")), {
    start: "2028-01-31T21:00:00.000Z", end: "2028-02-29T21:00:00.000Z",
  });
});

test("DevUz Box: запрашиваем порог 120 000 секунд у каждого за прошлый месяц одной компании", async () => {
  const now = new Date("2026-12-18T12:00:00Z");
  for (const count of [0, 10, 11, 12, null]) {
    const requests: unknown[] = [];
    const db = createClient("https://example.invalid", "test", { global: {
      fetch: async (url, init) => {
        requests.push([new URL(String(url)).pathname, JSON.parse(String(init?.body))]);
        return count === null ? Response.json({ message: "no data" }, { status: 400 }) : Response.json(count);
      },
    } });
    const result = await workingTeam("a", now, db);
    assert.deepEqual(requests, [["/rest/v1/rpc/callhelper_box_operators", {
      p_org: "a", p_start: "2026-10-31T21:00:00.000Z", p_end: "2026-11-30T21:00:00.000Z", p_seconds: 120000,
    }]]);
    assert.equal(result, count === null ? null : count >= 11);
  }
});

test("DevUz Box: недобор в декабре отменяет январскую скидку, выполнение в январе возвращает февральскую", async () => {
  const members = new Map<string, unknown>();
  const db = createClient("https://example.invalid", "test", { global: {
    fetch: async (url, init) => {
      const { pathname, searchParams } = new URL(String(url));
      if (pathname.endsWith("/rpc/callhelper_box_operators")) {
        const { p_start } = JSON.parse(String(init?.body));
        return Response.json(p_start === "2026-11-30T21:00:00.000Z" ? 10 : 11);
      }
      if (pathname.endsWith("/rpc/callhelper_box_status")) {
        const { p_org, p_start, p_end, p_seconds, p_min_operators } = JSON.parse(String(init?.body));
        assert.equal(p_seconds, 120000);
        assert.equal(p_min_operators, 11);
        if (!members.has("callhelper-box:" + p_org)) return Response.json("none");
        if (p_start === "2026-11-30T21:00:00.000Z") return Response.json("paused");
        return Response.json(p_end === "2027-02-28T21:00:00.000Z" ? "used" : "eligible");
      }
      const key = searchParams.get("key")?.replace(/^eq\./, "") ?? "";
      if (init?.method === "POST") {
        const row = JSON.parse(String(init.body));
        members.set(row.key, row.payload);
        return new Response(null, { status: 201 });
      }
      if (init?.method === "DELETE") {
        members.delete(key);
        return new Response(null, { status: 204 });
      }
      return Response.json(members.has(key) ? [{ payload: members.get(key) }] : []);
    },
  } });
  const dec = new Date("2026-12-31T20:59:59Z");
  const jan = new Date("2026-12-31T21:00:00Z");
  const feb = new Date("2027-01-31T21:00:00Z");
  assert.equal(await boxStatus("a", dec, db), "none");
  assert.equal(await setBoxEnrollment("a", true, dec, db), "saved");
  assert.equal(await boxStatus("a", dec, db), "eligible");
  assert.equal(await boxStatus("b", dec, db), "none");
  assert.equal(await setBoxEnrollment("b", true, jan, db), "box_locked");
  assert.equal(await boxStatus("a", jan, db), "paused");
  assert.equal(await boxStatus("a", new Date("2027-01-31T20:59:59Z"), db), "paused");
  assert.equal(await boxStatus("a", feb, db), "eligible");
  assert.equal(await boxStatus("a", new Date("2027-03-12"), db), "used");
  assert.equal(await setBoxEnrollment("a", false, feb, db), "saved");
  assert.equal(await boxStatus("a", feb, db), "none");
});

test("DevUz Box: один запрос на проверку, неизвестный ответ или сбой закрывает оплату", async () => {
  const calls: string[] = [];
  const db = createClient("https://example.invalid", "test", { global: {
    fetch: async (url) => {
      calls.push(new URL(String(url)).pathname);
      if (calls.length === 1) return Response.json("eligible");
      if (calls.length === 2) return Response.json("future-status");
      return Response.json({ message: "no data" }, { status: 400 });
    },
  } });
  for (const expected of ["eligible", "unavailable", "unavailable"]) {
    assert.equal(await boxStatus("a", new Date("2026-12-01T10:00:00Z"), db), expected);
  }
  assert.deepEqual(calls, Array(3).fill("/rest/v1/rpc/callhelper_box_status"));
});
