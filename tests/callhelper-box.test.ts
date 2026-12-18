import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { boxStatus, setBoxEnrollment, workingTeam } from "@/lib/callhelper/box-store";

test("DevUz Box: порог по операторам одной компании с завершёнными звонками, без лимита на историю звонков", async () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const orgId = "synthetic-company";
  for (const count of [0, 10, 11, 12, null]) {
    let query: URL | undefined;
    const db = createClient("https://example.invalid", "test", { global: {
      fetch: async (url) => {
        query = new URL(String(url));
        return count === null
          ? Response.json({ message: "no data" }, { status: 400 })
          : Response.json(Array.from({ length: Math.min(count, 11) }, (_, id) => ({ id })));
      },
    } });
    const result = await workingTeam(orgId, now, db);
    assert.ok(query);
    assert.equal(query.pathname, "/rest/v1/callhelper_operators");
    const q = query.searchParams;
    assert.equal(q.get("select"), "id,callhelper_calls!inner()");
    assert.equal(q.get("org_id"), "eq." + orgId);
    assert.equal(q.get("active"), "eq.true");
    assert.equal(q.get("callhelper_calls.org_id"), "eq." + orgId);
    assert.equal(q.get("callhelper_calls.seconds"), "gt.0");
    assert.deepEqual(q.getAll("callhelper_calls.ended_at"), ["gte.2026-11-18T12:00:00.000Z", "lte.2026-12-18T12:00:00.000Z"]);
    assert.equal(q.get("limit"), "11");
    assert.equal(result, count === null ? null : count >= 11);
  }
});

test("DevUz Box: участие включается с 11, при падении до 10 скидка приостанавливается, выйти можно всегда", async () => {
  const now = new Date();
  const members = new Map<string, unknown>();
  let count = 10;
  const db = createClient("https://example.invalid", "test", { global: {
    fetch: async (url, init) => {
      const { pathname, searchParams } = new URL(String(url));
      if (pathname.endsWith("/callhelper_operators")) return Response.json(Array.from({ length: count }, (_, id) => ({ id })));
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
  assert.equal(await setBoxEnrollment("a", true, now, db), "box_locked");
  assert.equal(members.size, 0);
  count = 11;
  assert.equal(await boxStatus("a", now, db), "none");
  assert.equal(await setBoxEnrollment("a", true, now, db), "saved");
  assert.equal(await boxStatus("a", now, db), "eligible");
  assert.equal(await boxStatus("b", now, db), "none");
  count = 10;
  assert.equal(await boxStatus("a", now, db), "paused");
  assert.equal(await setBoxEnrollment("a", false, now, db), "saved");
  count = 11;
  assert.equal(await boxStatus("a", now, db), "none");
});
