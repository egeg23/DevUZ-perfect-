import assert from "node:assert/strict";
import { test } from "node:test";

import { createInvoice, paymentStatus } from "@/lib/callhelper/billing-store";
import type { Org } from "@/lib/callhelper/orgs";

test("Platega: сумма со скидкой, повтор ссылки и однократное продление по CONFIRMED", async (t) => {
  const now = new Date("2026-12-31T21:00:00Z");
  const org: Org = { id: "org", name: "QA", plan: "work", operators: 11, trialStartedAt: null, paidUntil: null, active: true };
  const ask = { plan: "work", operators: 11, months: 1, box: true } as const;
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid", SUPABASE_SERVICE_ROLE_KEY: "test",
    PLATEGA_MERCHANT_ID: "test-merchant", PLATEGA_API_KEY: "test-api",
  };
  const before = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => {
    for (const k of Object.keys(env)) {
      if (before[k] === undefined) delete process.env[k];
      else process.env[k] = before[k];
    }
  });
  let row: Record<string, unknown> | null = null;
  let creates = 0, checks = 0, activations = 0;
  let remote = "PENDING";
  t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    const { hostname, pathname, searchParams } = new URL(input);
    const body = JSON.parse(String(init.body || "{}"));
    if (hostname === "app.platega.io") {
      const headers = new Headers(init.headers);
      assert.equal(headers.get("X-MerchantId"), env.PLATEGA_MERCHANT_ID);
      assert.equal(headers.get("X-Secret"), env.PLATEGA_API_KEY);
      if (init.method === "POST") {
        assert.equal(pathname, "/transaction/process");
        assert.equal(body.id, row?.id);
        assert.equal(body.paymentMethod, 2);
        assert.deepEqual(body.paymentDetails, { amount: 70785, currency: "RUB" });
        assert.equal(new URL(body.return).pathname, "/claudery/callhelper/back");
        assert.equal(new URL(body.return).searchParams.get("pay"), body.id);
        creates++;
        return Response.json({ redirect: "https://pay.invalid/sbp" });
      }
      assert.equal(pathname, "/transaction/" + row?.id);
      checks++;
      return Response.json({ status: remote });
    }
    assert.equal(hostname, "db.invalid");
    if (pathname.endsWith("/callhelper_orgs")) {
      if (init.method === "PATCH") activations++;
      return Response.json([{ paid_until: null }]);
    }
    assert.equal(pathname, "/rest/v1/callhelper_payments");
    if (init.method === "POST") {
      assert.equal(body.box_month, "2027-01");
      row = { ...body, created_at: now.toISOString(), status: "pending", paid_until: null };
    } else if (init.method === "PATCH") {
      if (body.status === "paid") assert.equal(searchParams.get("status"), "eq.pending");
      Object.assign(row!, body);
    } else if (searchParams.has("pay_url")) {
      assert.equal(searchParams.get("box_month"), "eq.2027-01");
    }
    return Response.json(row ? [row] : []);
  });
  const first = await createInvoice(org, ask, "sbp", now);
  assert.ok("id" in first);
  assert.deepEqual(await createInvoice(org, ask, "sbp", now), first);
  assert.equal(creates, 1);
  assert.equal((await paymentStatus(org.id, first.id, now))?.status, "pending");
  assert.equal(activations, 0);
  remote = "CONFIRMED";
  assert.equal((await paymentStatus(org.id, first.id, now))?.status, "paid");
  assert.equal((await paymentStatus(org.id, first.id, now))?.status, "paid");
  assert.equal(checks, 2);
  assert.equal(activations, 1);
});
