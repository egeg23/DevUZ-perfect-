import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { withOffice } from "@/lib/admin/office-context";
import type { Staff } from "@/lib/admin/session";

test("ручной разбор не снимается менеджером, одна отметка не создаёт вторую запись", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "stub";
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const head = { id: "h", role: "head", office: "uz_ge" } as Staff;
  const manager = { ...head, role: "manager", id: "m" } as Staff;
  const actor = { ...head, id: "owner", role: "admin", office: "all" } as Staff;
  const card = {
    id: "p", office: "uz_ge", status: "manual", target_kind: "manual", target: "+998900000000",
    claimed_by: null as string | null, autopilot_at: "2026-12-20T08:00:00Z", message: "Черновик",
    contacts: { telegram: ["@obsolete"] }, sent_at: null, touched_by: null, handled_by: null, lead_id: null,
  };
  let fail = false, consumed = false, race = false, writes = 0, calls = 0;
  const bad: string[] = [];
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const where = url.searchParams;
    if (url.host !== "db.invalid") bad.push(req.url);
    if (url.pathname === "/rest/v1/prospects" && req.method === "GET") return Response.json([{ ...card }]);
    if (url.pathname === "/rest/v1/prospects" && req.method === "PATCH") {
      const patch = await req.json();
      if (patch.status !== "skipped" || "ai_handling" in patch) bad.push("лишняя запись");
      if (race) card.claimed_by = "other";
      for (const [field, check] of [
        ["claimed_by", card.claimed_by ? "eq." + card.claimed_by : "is.null"],
        ["status", "eq.manual"], ["closed_reason", "is.null"], ["sent_at", "is.null"],
        ["autopilot_at", "eq." + card.autopilot_at],
      ]) {
        if (where.get(field) !== check) return Response.json([]);
      }
      writes++;
      return Response.json([{ id: "p" }]);
    }
    if (url.pathname === "/rest/v1/rpc/confirm_manual_review" && req.method === "POST") {
      const body = await req.json();
      calls++;
      if (body.p_claimed !== "h" || body.p_target !== card.target || body.p_note !== "Позвонил" ||
          body.p_autopilot_at !== card.autopilot_at || body.p_ip !== null ||
          req.headers.get("x-devuz-office") !== (body.p_actor === "owner" ? "all" : "uz_ge") ||
          JSON.stringify(body).includes("Черновик")) bad.push("неверные данные подтверждения");
      if (fail) return Response.json({ message: "rollback" }, { status: 400 });
      if (consumed) return Response.json(false);
      consumed = true;
      return Response.json(true);
    }
    bad.push(req.url);
    return Response.json([]);
  };

  const { markSelfContacted, skipProspect } = await import("@/lib/admin/outreach-store");
  const mark = (staff: Staff) => withOffice(staff.office!, () => markSelfContacted("p", staff, " Позвонил ", ""));
  assert.equal(await skipProspect("p", "нет связи", manager), false);
  assert.equal((await mark(head)).ok, false);
  assert.equal(writes + calls, 0);
  race = true;
  assert.equal(await skipProspect("p", "нет связи", head), false);
  assert.equal(writes, 0);
  card.claimed_by = "h";
  race = false;
  assert.equal(await skipProspect("p", "нет связи", head), true);
  assert.equal(writes, 1);
  for (const forbidden of [manager, { ...head, office: "pl" } as Staff, { ...head, id: "other" },
    { ...head, section_access: { "/admin/prospect": false } }]) {
    assert.equal((await mark(forbidden)).ok, false);
  }
  assert.equal(calls, 0);
  fail = true;
  assert.equal((await mark(head)).ok, false);
  assert.equal(consumed, false);
  fail = false;
  const results = await Promise.all([mark(head), mark(actor)]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(calls, 3);
  assert.deepEqual(bad, []);
});

test("подтверждение под блокировкой, без отправки, черновика и возврата в автопрогон", () => {
  const sql = readFileSync("supabase/migrations/0216_confirm_manual_review.sql", "utf8");
  const lock = sql.indexOf("for update;");
  assert.ok(lock > 0 && lock < sql.indexOf("insert into public.leads"));
  assert.match(sql, /current_user <> 'service_role'/);
  assert.match(sql, /s.role='head' and s.office='uz_ge' and s.id=p_claimed/);
  assert.match(sql, /s.role='admin' and s.office='all'/);
  assert.match(sql, /p.office='uz_ge' and p.status='manual'/);
  assert.match(sql, /p.closed_reason is null and p.lead_id is null and p.sent_at is null/);
  assert.match(sql, /'phone',item.target/);
  assert.match(sql, /manual_note=comment_text, ai_handling=false/);
  assert.match(sql, /if not found then raise exception/);
  assert.doesNotMatch(sql, /insert into public.outreach_messages|ai_handling=true|status='sending'/);
  const component = readFileSync("components/admin/outreach-list.tsx", "utf8");
  assert.match(component, /row.status === "manual" && \(!review \|\| canReview\)/);
});
