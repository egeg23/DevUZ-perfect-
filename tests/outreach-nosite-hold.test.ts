import assert from "node:assert/strict";
import { test } from "node:test";

import { prepareOutreach, sendProblems } from "@/lib/admin/outreach-store";

test("отключение Anthropic не мешает сотруднику подготовить касание без сайта", async (t) => {
  const staff = { id: "synthetic-staff", display_name: "Сотрудник" };
  const prospect = { id: "synthetic-prospect", label: "Тестовая компания", niche: "Оптовые компании", status: "new" };
  const hold = {
    type: "error",
    error: {
      type: "invalid_request_error",
      message: "This organization has been disabled. An organization admin can appeal.",
      details: { error_code: "organization_on_hold" },
    },
  };
  const saved: Record<string, unknown>[] = [];
  let calls = 0;
  let organizationHeld = true;
  let status = "new";
  let saveFails = false;
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://devuz-test.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "synthetic-key",
    ANTHROPIC_API_KEY: "synthetic-key",
    ANTHROPIC_BASE_URL: "https://anthropic.invalid",
  };
  for (const [key, value] of Object.entries(env)) {
    const original = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
  }
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === "anthropic.invalid" && url.pathname === "/v1/messages") {
      calls++;
      return Response.json(organizationHeld ? hold : {
        type: "error", error: { type: "invalid_request_error", message: "max_tokens: invalid parameter" },
      }, { status: 400 });
    }
    assert.equal(url.hostname, "devuz-test.supabase.co");
    if (url.pathname === "/rest/v1/prospects") {
      if (init?.method === "PATCH") {
        assert.equal(url.searchParams.get("status"), "in.(new,contacting)");
        if (saveFails) return Response.json({ message: "synthetic storage failure" }, { status: 500 });
        saved.push(JSON.parse(String(init.body)));
        return Response.json([{ id: prospect.id }]);
      }
      return Response.json([{ ...prospect, status }]);
    }
    // Чтение настроек маршрутизации — RPC, но на стенде секретов нет.
    assert.equal(url.pathname, "/rest/v1/rpc/app_secret");
    assert.equal(init?.method, "POST");
    return Response.json(null);
  });

  const options = { allowNoSiteTemplate: true };
  const result = await prepareOutreach(prospect.id, staff, options);
  assert.ok(result.ok);
  assert.equal(calls, 1);
  assert.match(result.message, /Сотрудник.*devuz\.studio.*Оптовые компании/);
  assert.deepEqual(sendProblems({ ...prospect, host: null, message: result.message, draft: null,
    findings: [], walked: null, proto_url: null, checked_at: null }, staff.display_name), []);
  assert.equal(saved.length, 1);
  assert.deepEqual(Object.keys(saved[0]).sort(), ["claimed_at", "claimed_by", "message", "niche", "status"]);
  assert.equal(saved[0].status, "contacting");
  assert.equal(saved[0].message, result.message);

  const background = await prepareOutreach(prospect.id, staff);
  assert.ok(!background.ok && background.code === "model_organization_disabled");
  assert.equal(saved.length, 1);

  organizationHeld = false;
  const defect = await prepareOutreach(prospect.id, staff, options);
  assert.ok(!defect.ok && defect.code === "defect");
  assert.equal(saved.length, 1);

  delete process.env.ANTHROPIC_API_KEY;
  const withoutKey = await prepareOutreach(prospect.id, staff, options);
  assert.deepEqual(withoutKey, result);
  assert.equal(calls, 3);
  assert.equal(saved.length, 2);

  saveFails = true;
  const failedSave = await prepareOutreach(prospect.id, staff, options);
  assert.ok(!failedSave.ok && failedSave.code === "db");

  status = "sent";
  const alreadySent = await prepareOutreach(prospect.id, staff, options);
  assert.ok(!alreadySent.ok && alreadySent.code === "already");
  assert.equal(saved.length, 2);
});
