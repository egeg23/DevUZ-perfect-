import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { countryOf, openAiCountry, yandexCountry } from "@/lib/callhelper/openai-region";
import { OTHER_REGION, REGIONS, cleanClosed, closedFromOpen, countryOpen, regionName } from "@/lib/callhelper/regions";
import { YandexAiError, yandexAiVerdict, yandexHint } from "@/lib/callhelper/yandex-ai";

/**
 * Регионы CallHelper (владелец, 22.12.2026: «Сделай так, чтобы я мог выбрать
 * регионы с доступом. Надо обкатать сначала все, потом вводить ограничения»).
 */
const at = (ip: string) => new Headers({ "x-real-ip": ip });

test("по умолчанию открыты все; закрытая страна закрыта, незнакомая — вместе с «Остальными»", () => {
  for (const code of [...REGIONS, "BR", ""]) assert.equal(countryOpen(code, []), true, code);
  assert.deepEqual([countryOpen("RU", ["RU"]), countryOpen("KZ", ["RU"]), countryOpen("BR", [OTHER_REGION]), countryOpen("", [OTHER_REGION]), countryOpen("KZ", [OTHER_REGION])], [false, true, false, false, true]);
  assert.deepEqual(closedFromOpen([...REGIONS, OTHER_REGION]), []);
  assert.deepEqual(closedFromOpen(REGIONS.filter((c) => c !== "DE")), ["DE", OTHER_REGION]);
  assert.deepEqual(cleanClosed(["KZ", "XX", "KZ", 5, null]), ["KZ"], "мусор из базы или формы не закрывает ничего");
  assert.deepEqual([cleanClosed(null), cleanClosed("RU")], [[], []]);
  assert.equal(countryOf(at("213.230.64.1")), "UZ");
  assert.equal(countryOf(at("77.88.8.8")), "RU");
  assert.equal(countryOf(new Headers({ "x-forwarded-for": "8.8.8.8" })), "");
  assert.deepEqual([regionName("RU", "ru"), regionName("PL", "pl")], ["Россия", "Polska"]);
});

test("закрытый регион: нет регистрации, покупки и новых звонков, кабинет остаётся; база молчит — открыто", () => {
  for (const route of ["signup", "buy"]) assert.match(readFileSync(`app/api/callhelper/${route}/route.ts`, "utf8"), /regionOpen\(request\.headers\)\)\) return Response\.json\(\{ error: "region_closed" \}/);
  const api = readFileSync("lib/callhelper/api.ts", "utf8");
  assert.equal(api.split("req.regionOpen()").length, 2, "проверка одна, на новом звонке");
  assert.match(api, /if \(route === "POST calls"\) \{\s*if \(req\.regionOpen && !\(await req\.regionOpen\(\)\)\) return fail\(403, "region_closed"\)/);
  assert.match(readFileSync("extension/callhelper/panel.mjs", "utf8"), /region_closed:/);
  const store = readFileSync("lib/callhelper/regions-store.ts", "utf8");
  assert.match(store, /if \(error\) return kept\?\.closed \?\? \[\]/);
  const actions = readFileSync("app/admin/callhelper/actions.ts", "utf8");
  for (const name of ["saveRegions", "checkRegionsAi"]) assert.match(actions, new RegExp(`export async function ${name}\\([^)]*\\)[^{]*\\{\\s*(?:const staff = )?await requireRole\\("admin"\\)`), name);
});

test("Россия и Беларусь в OpenAI не идут: фразы там пишет модель Яндекса, а без неё — сценарий", async () => {
  for (const code of ["RU", "BY"]) assert.equal(openAiCountry(code), false, code);
  const store = readFileSync("lib/callhelper/api-store.ts", "utf8");
  assert.match(store, /if \(!region\) return yandexCountry\(countryOf\(headers\)\) \? yandexStore : scriptOnlyStore;/);
  assert.deepEqual(["RU", "BY", "UA", "KZ", ""].map(yandexCountry), [true, true, false, false, false], "Украине модель Яндекса не подходит");
  const yandex = store.slice(store.indexOf("const yandexStore"), store.indexOf("export function apiStoreFor"));
  assert.doesNotMatch(yandex, /OpenAi|anthropic/i, "у этой дороги нет запасной через OpenAI или Claude");
  const { apiStoreFor } = await import("@/lib/callhelper/api-store");
  const { EXAMPLE_SCRIPT } = await import("@/lib/callhelper/script");
  const before = process.env.CALLHELPER_PROVIDER;
  process.env.CALLHELPER_PROVIDER = "openai";
  try {
    // Ключа нет: оператор видит ответ сценария, ошибки нет.
    const got = [];
    for await (const e of apiStoreFor(at("77.88.8.8")).suggestStream!(EXAMPLE_SCRIPT, [{ who: "client", text: "Это дорого" }])) got.push(e);
    assert.equal(got.length, 1);
    assert.ok("source" in got[0] && got[0].source === "code");
  } finally {
    if (before === undefined) delete process.env.CALLHELPER_PROVIDER;
    else process.env.CALLHELPER_PROVIDER = before;
  }
});

test("модель Яндекса: ключ и каталог в заголовках, хранение запросов выключено, ответ по словам, отказ — словом", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const say = (body: string, status = 200) => (async (url: string, init: RequestInit) => ((seen = { url, init }), new Response(body, { status }))) as unknown as typeof fetch;
  const ask = { key: "ключ", folder: "b1g", system: "правила", prompt: "разговор", maxTokens: 60, timeoutMs: 1000 };
  const usage: number[][] = [];
  const parts: string[] = [];
  const sse = ['{"choices":[{"delta":{"role":"assistant","content":""}}]}', '{"choices":[{"delta":{"content":"Понимаю, "}}]}', '{"choices":[{"delta":{"content":"посчитаем?"}}]}', '{"choices":[],"usage":{"prompt_tokens":90,"completion_tokens":7,"prompt_tokens_details":{"cached_tokens":40}}}', "[DONE]"].map((d) => `data: ${d}\n\n`).join("");
  for await (const d of yandexHint({ ...ask, fetcher: say(sse), onUsage: (...n) => usage.push(n) })) parts.push(d);
  assert.deepEqual([parts, usage], [["Понимаю, ", "посчитаем?"], [[90, 7, 40]]]);
  const { url, init } = seen as unknown as { url: string; init: RequestInit };
  assert.equal(new URL(url).host, "ai.api.cloud.yandex.net");
  const h = init.headers as Record<string, string>;
  assert.deepEqual([h.Authorization, h["x-folder-id"], h["x-data-logging-enabled"]], ["Api-Key ключ", "b1g", "false"]);
  assert.equal(JSON.parse(String(init.body)).model, "gpt://b1g/aliceai-llm-flash");
  await assert.rejects(async () => {
    for await (const _ of yandexHint({ ...ask, fetcher: say("{}", 403) })) void _;
  }, (e) => e instanceof YandexAiError && e.code === "access");
  assert.deepEqual([200, 401, 402, 403, 404, 429, 503].map(yandexAiVerdict), ["ok", "key", "money", "access", "model", "down", "down"]);
});
