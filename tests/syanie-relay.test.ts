import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { SY_HOOK_TARGET, SY_OIDC, SY_RELAY_HOOK, hookSecretOk, syRelayRequestOf, syRelayToken } from "@/lib/syanie/relay";

/**
 * Telegram «Сияния Севера» через devuz.studio (15.12.2026: с сервера клиники в
 * России api.telegram.org не отвечает). Пересылка — только Bot API этих
 * методов, вебхук — только на наш адрес, обновления — только на сайт клиники.
 */
test("сияние: пересылка Telegram — только нужные методы, вебхук только на наш адрес", () => {
  const token = "123456:" + "A".repeat(35);
  assert.deepEqual(syRelayRequestOf({ token, method: "sendMessage", body: { chat_id: "1", text: "x" } }), { token, method: "sendMessage", body: { chat_id: "1", text: "x" } });
  assert.equal(syRelayRequestOf({ token, method: "getUpdates" }), "method");
  assert.equal(syRelayRequestOf({ token: "../x", method: "getMe" }), "token");
  assert.equal(syRelayRequestOf({ token, method: "setWebhook", body: { url: "https://evil.example/hook" } }), "hook");
  assert.notEqual(typeof syRelayRequestOf({ token, method: "setWebhook", body: { url: SY_RELAY_HOOK } }), "string");
  assert.equal(SY_HOOK_TARGET, "https://siyaniye-severa.com/api/tg/hook");
  assert.ok(hookSecretOk("a".repeat(32)) && !hookSecretOk("") && !hookSecretOk(null) && !hookSecretOk("короткий"));
});

test("сияние: пропуск сервера клиники — из ключа сервиса, только задаче выкатки с main", () => {
  assert.equal(syRelayToken(""), null);
  assert.equal(syRelayToken("k1"), syRelayToken("k1"));
  assert.notEqual(syRelayToken("k1"), syRelayToken("k2"));
  assert.match(SY_OIDC.workflowRef, /syanie-app\.yml@refs\/heads\/main$/);
  const route = readFileSync(new URL("../app/api/syanie/tg/route.ts", import.meta.url), "utf8");
  assert.match(route, /secretOk\(/, "пересылка без пропуска");
  assert.ok(!/console\.(log|error)\([^)]*text/.test(route), "содержимое заявок в журнал");
  const hook = readFileSync(new URL("../app/api/syanie/tg/hook/route.ts", import.meta.url), "utf8");
  assert.match(hook, /fetch\(SY_HOOK_TARGET/, "адрес пересылки обновлений не из кода");
  const wf = readFileSync(new URL("../.github/workflows/syanie-app.yml", import.meta.url), "utf8");
  assert.match(wf, /id-token: write/);
  assert.match(wf, /api\/syanie\/relay\/token/);
  assert.match(wf, /api\/syanie\/support/);
});
