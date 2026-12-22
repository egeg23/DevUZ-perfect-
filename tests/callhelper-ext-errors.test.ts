import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_EXT_VERSION } from "@/content/callhelper-extension";
import { handleApi, type ApiStore } from "@/lib/callhelper/api";
import {
  EXT_ERR_HOUR_MAX,
  addExtReport,
  cleanRaw,
  extAlertText,
  extAlerts,
  extErrDay,
  extErrRows,
  extOlder,
  extReason,
  kindCount,
  parseExtReport,
  type ExtReport,
} from "@/lib/callhelper/ext-errors";
import { keyHash, newOrgKey, type Org } from "@/lib/callhelper/orgs";
import { captureCode } from "../extension/callhelper/capture-help.mjs";
import { apiCode, browserOf, extReport, newer, versionNotice } from "../extension/callhelper/report.mjs";

// Владелец, 03.12.2026: «Делай все пункты» на «мы не видим поломок у клиентов»
// и «кто ставил архивом, сидит на старой версии».

const NOW = new Date("2026-12-03T07:00:00Z");
const KEY = newOrgKey();

test("версия на сайте = версия в manifest.json, архив пересобран", () => {
  const manifest = JSON.parse(readFileSync("extension/callhelper/manifest.json", "utf8"));
  assert.equal(CALLHELPER_EXT_VERSION, manifest.version);
});

test("отчёт: только вид, код, ответ браузера без адресов и чисел, версия и браузер", () => {
  const r = parseExtReport({
    kind: "audio",
    code: "not_allowed",
    browser_raw: "Error: tab https://crm.example.ru/call?phone=79001234567 mail ivan@example.ru +7 900 123-45-67",
    ext_version: "0.7.0",
    browser: "YaBrowser 25",
    source: "tab",
    lines: ["клиент: дорого"],
    url: "https://crm.example.ru",
  });
  assert.ok(r);
  assert.deepEqual(Object.keys(r).sort(), ["browser", "code", "ext", "kind", "raw", "source"]);
  assert.doesNotMatch(r.raw, /example|79001234567|ivan|123-45/);
  assert.equal(r.ext, "0.7.0");
  assert.equal(parseExtReport({ kind: "voice" }), null);
  assert.equal(parseExtReport({ kind: "api", code: "Bad Code!" })?.code, "other");
  assert.equal(parseExtReport({ kind: "api", browser: "<script>" })?.browser, "");
  assert.ok(cleanRaw("x".repeat(500)).length <= 160);
});

test("расширение собирает отчёт без разговора и с кодом по ответу браузера", () => {
  const body = extReport({ kind: "audio", code: captureCode(new Error("Extension has not been invoked for the current page (see activeTab permission)."), "tab"), error: new Error("at https://x.ru/a"), version: "0.8.0", browser: "Chrome 131", source: "tab" });
  assert.equal(body.code, "not_allowed");
  assert.doesNotMatch(body.browser_raw, /x\.ru/);
  assert.equal(captureCode(new Error("no_system_audio"), "system"), "no_system_audio");
  assert.equal(captureCode({ name: "NotFoundError", message: "Requested device not found" }, "mic"), "no_mic");
  assert.equal(apiCode({ code: "stt_down" }), "stt_down");
  assert.equal(apiCode(new Error("http_502")), "http_502");
  assert.equal(browserOf({ userAgentData: { brands: [{ brand: "Not_A Brand", version: "8" }, { brand: "Chromium", version: "131" }, { brand: "Google Chrome", version: "131.0.1" }] } }), "Google Chrome 131");
  assert.equal(browserOf({ userAgent: "Mozilla/5.0 Chrome/130.0 YaBrowser/25.2 Safari/537.36" }), "YaBrowser 25");
  const panel = readFileSync("extension/callhelper/panel.mjs", "utf8");
  for (const kind of ["audio", "mic", "login", "live", "api"]) assert.match(panel, new RegExp(`report\\("${kind}"`), `отчёт «${kind}» в панели`);
  // В отчёт не попадают реплики и имя оператора.
  assert.doesNotMatch(panel.slice(panel.indexOf("function report("), panel.indexOf("function showUpdate")), /lines|operator|tab\.url/);
});

test("сложение по дню, строки блока и строка владельцу", () => {
  const audio: ExtReport = { kind: "audio", code: "not_allowed", raw: "NotAllowedError", ext: "0.7.0", browser: "YaBrowser 25", source: "tab" };
  let day = addExtReport(null, "org-1", "Клиника", audio, NOW);
  day = addExtReport(day, "org-1", "Клиника", { ...audio, raw: "" }, new Date(NOW.getTime() + 60_000));
  day = addExtReport(day, "org-1", "Клиника", { ...audio, kind: "api", code: "http_502" }, NOW);
  assert.equal(kindCount(day, "audio"), 2);
  assert.equal(day.items["audio|not_allowed"].raw, "NotAllowedError");
  const rows = extErrRows([day, addExtReport(null, "org-1", "Клиника", audio, new Date("2026-12-01T07:00:00Z"))]);
  assert.equal(rows.find((r) => r.kind === "audio")?.count, 3);
  assert.equal(extErrDay(new Date("2026-12-03T20:00:00Z")), "2026-12-04", "день по Ташкенту");
  const text = extAlertText("Клиника", "audio", 3, "not_allowed");
  assert.equal(text, "⚠️ CallHelper: у Клиника не открылся звук (3 раза): браузер не разрешил слушать вкладку: оператор не нажал значок CallHelper на ней");
  assert.doesNotMatch(text, /—|–| - /);
  assert.equal(extAlerts("api"), false);
  assert.equal(extReason("http_404"), "сервер ответил кодом 404");
});

test("версии: старое расширение видит строку, из магазина — что Chrome обновит сам", () => {
  assert.equal(newer("0.8.0", "0.7.12"), true);
  assert.equal(newer("0.8.0", "0.8.0"), false);
  assert.equal(newer("", "0.8.0"), false);
  assert.equal(versionNotice("0.8.0", "0.8.0", false), "");
  assert.match(versionNotice("0.9.0", "0.8.0", false), /Скачайте архив заново на странице установки и замените папку/);
  assert.match(versionNotice("0.9.0", "0.8.0", true), /Chrome обновит расширение сам в ближайшие часы/);
  assert.equal(extOlder("0.7.0", "0.8.0"), true);
  assert.equal(extOlder("0.8.0", "0.8.0"), false);
  assert.match(readFileSync("extension/callhelper/report.mjs", "utf8"), /EXT_PAGE = "https:\/\/devuz\.studio\/ru\/callhelper\/extension"/);
  assert.match(readFileSync("extension/callhelper/panel.mjs", "utf8"), /update_url/);
});

function world() {
  const org: Org = { id: "org-1", name: "Клиника", plan: "trial", operators: 1, trialStartedAt: null, paidUntil: null, active: true };
  const saved: ExtReport[] = [];
  const hits = new Map<string, number[]>();
  const store = {
    orgByKeyHash: async (hash: string) => (hash === keyHash(KEY) ? org : null),
    usedSeconds: async () => 0,
    scripts: async () => [],
    limit: (key: string, max: number, windowMs = 60_000) => {
      const t = NOW.getTime();
      const list = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
      if (list.length >= max) return false;
      list.push(t);
      hits.set(key, list);
      return true;
    },
    extErrors: { save: async (_o: Org, r: ExtReport) => void saved.push(r) },
  } as unknown as ApiStore;
  const send = (body: unknown, path = ["ext-errors"], method = "POST") =>
    handleApi({ method, path, query: new URLSearchParams(), auth: `Bearer ${KEY}`, json: async () => body, bytes: async () => new Uint8Array() }, store, NOW);
  return { saved, send };
}

test("POST /v1/ext-errors: ключ, повтор за 10 минут не пишется, не больше 20 в час", async () => {
  const w = world();
  const first = await w.send({ kind: "audio", code: "not_allowed" });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { kept: true });
  assert.deepEqual((await w.send({ kind: "audio", code: "not_allowed" })).body, { kept: false });
  assert.equal(w.saved.length, 1);
  assert.equal((await w.send({ kind: "nope" })).status, 400);
  for (let i = 1; i < EXT_ERR_HOUR_MAX; i++) assert.equal((await w.send({ kind: "api", code: `http_${400 + i}` })).status, 200);
  assert.equal((await w.send({ kind: "api", code: "http_599" })).status, 429);
  assert.equal(w.saved.length, EXT_ERR_HOUR_MAX);
  const anon = await handleApi({ method: "POST", path: ["ext-errors"], query: new URLSearchParams(), auth: null, json: async () => ({}), bytes: async () => new Uint8Array() }, {} as ApiStore, NOW);
  assert.equal(anon.status, 401);
  const me = await w.send(undefined, ["me"], "GET");
  assert.equal((me.body as { ext_latest: string }).ext_latest, CALLHELPER_EXT_VERSION);
});

test("блок «Сбои у клиентов» — только владельцу", () => {
  const page = readFileSync("app/admin/callhelper/page.tsx", "utf8");
  assert.match(page, /owner && tab === "stats" \? <Stats/);
  assert.match(page, /async function Stats\([\s\S]*?<CallHelperExtErrors/);
  assert.match(page, /const owner = staff\.role === "admin"/);
  assert.match(readFileSync("lib/callhelper/ext-errors-store.ts", "utf8"), /eq\("role", "admin"\)/);
  assert.match(readFileSync("lib/callhelper/ext-errors-store.ts", "utf8"), /messageWindow\(now\)/);
});
