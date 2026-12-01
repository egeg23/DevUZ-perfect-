import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEMO_LOGIN, DEMO_PASSWORD, demoReply, isDemoLogin } from "@/components/callhelper/cabinet-demo";

test("демо-кабинет: вход demo / demo, данные в браузере, изменения не уходят", () => {
  assert.equal(DEMO_LOGIN, "demo");
  assert.equal(DEMO_PASSWORD, "demo");
  assert.ok(isDemoLogin(" Demo ", "demo"));
  assert.ok(!isDemoLogin("demo", "Demo"));
  assert.ok(!isDemoLogin("boss@clinic.ru", "demo"));

  for (const path of ["/me", "/scripts", "/calls?limit=100", "/account", "/billing", "/payments", "/stats?days=7", "/stats/day?date=2026-11-28", "/findings", "/operators"]) {
    const reply = demoReply("GET", path);
    assert.ok(reply && Object.keys(reply).length, `демо отвечает на ${path}`);
  }
  const s = demoReply("GET", "/stats?days=30") as { stats: { byDay: { calls: number }[] } };
  assert.ok(s.stats.byDay.every((d) => d.calls > 0), "в графике нет пустых дней");
  for (const [m, p] of [["POST", "/billing"], ["POST", "/operators"], ["PUT", "/account"], ["POST", "/key"], ["PUT", "/scripts"], ["POST", "/findings/d1/apply"]]) {
    assert.equal(demoReply(m, p), null, `${m} ${p} в демо не выполняется`);
  }

  const kit = readFileSync("components/callhelper/cabinet-kit.ts", "utf8");
  assert.match(kit, /if \(isDemo\(\)\) \{[\s\S]*?demoReply\(method, path\)[\s\S]*?throw new ApiError\("demo", 403\)[\s\S]*?return reply;[\s\S]*?\}\s*const response = await fetch/, "в демо запрос кабинета до сервера не доходит");
  // Демо не заводится в базе: ни строки колл-центра, ни входа на сервере.
  for (const f of ["lib/callhelper/account-store.ts", "app/api/callhelper/login/route.ts", "lib/callhelper/api.ts"]) {
    assert.doesNotMatch(readFileSync(f, "utf8"), /DEMO_LOGIN|cabinet-demo/);
  }
});
