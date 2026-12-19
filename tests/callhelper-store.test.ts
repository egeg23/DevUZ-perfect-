import assert from "node:assert/strict";
import { test } from "node:test";

import { apiStore } from "@/lib/callhelper/api-store";
import { sessionOf } from "@/lib/callhelper/account-store";

test("сессия и кабинет за один запрос, права и месяц расхода проверяются заново", async (t) => {
  const before = process.env;
  process.env = { NODE_ENV: "test", NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid", SUPABASE_SERVICE_ROLE_KEY: "test" };
  t.after(() => { process.env = before; });
  const org = { id: "org", name: "QA", plan: "work", operators: 11, active: true };
  const session = { org_id: "org", org, expires_at: "2027-01-03T00:00:00Z", user_id: null as string | null };
  const paths: string[] = [];
  const months: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const { pathname, searchParams } = new URL(input);
    paths.push(pathname);
    if (pathname.endsWith("/callhelper_sessions")) {
      assert.match(searchParams.get("select")!, /org:callhelper_orgs\(id,name,plan,/);
      return Response.json([session]);
    }
    if (pathname.endsWith("/callhelper_users")) return Response.json([]);
    assert.ok(pathname.endsWith("/callhelper_usage"));
    const month = searchParams.get("month")!;
    months.push(month);
    return Response.json([{ seconds: month === "eq.2026-12" ? 600 : 0 }]);
  });
  const dec = new Date("2026-12-31T20:59:59Z");
  const account = await sessionOf("test", dec);
  assert.ok(account);
  assert.deepEqual(paths, ["/rest/v1/callhelper_sessions"]);
  assert.equal(await apiStore.usedSeconds(account.org, dec), 600);
  assert.equal(await apiStore.usedSeconds(account.org, dec), 600);
  assert.equal(await apiStore.usedSeconds(account.org, new Date("2026-12-31T21:00:00Z")), 0);
  assert.deepEqual(months, ["eq.2026-12", "eq.2027-01"]);
  assert.equal(await sessionOf("test", new Date(session.expires_at)), null);
  session.user_id = "disabled";
  assert.equal(await sessionOf("test", dec), null);
  session.user_id = null;
  session.org_id = "other";
  assert.equal(await sessionOf("test", dec), null);
});
