import { test } from "node:test";
import assert from "node:assert/strict";
import { openAiHint } from "@/lib/callhelper/openai-hint";

const sse = (e: object) => "data: " + JSON.stringify(e) + "\n\n";
const opts = {key:"test-key", system:"system", prompt:"prompt", maxTokens:64};
function mock(events: object[], status=200): typeof fetch {
  return async () => new Response(events.map(sse).join(""),{status});
}
async function collect(fetcher: typeof fetch) {
  let out = "";
  for await (const d of openAiHint({...opts,fetcher})) out += d;
  return out;
}
test("OpenAI preserves streaming text and usage", async () => {
  let used = false;
  const stream = openAiHint({...opts,fetcher:mock([
    {type:"response.output_text.delta",delta:"Добрый "},
    {type:"response.output_text.delta",delta:"день"},
    {type:"response.completed",response:{usage:{input_tokens:12,output_tokens:3}}}
  ]),onUsage: u => { assert.equal(u.output_tokens,3); used=true; }});
  assert.deepEqual(await stream.next(),{value:"Добрый ",done:false});
  assert.deepEqual(await stream.next(),{value:"день",done:false});
  assert.equal((await stream.next()).done,true);
  assert.equal(used,true);
});
test("OpenAI rejects interrupted and refused streams", async () => {
  await assert.rejects(collect(mock([{type:"response.output_text.delta",delta:"часть"}])), /interrupted/);
  await assert.rejects(collect(mock([{type:"response.incomplete"}])), /incomplete/);
  await assert.rejects(collect(mock([],401)), /401/);
});
test("OpenAI sends bounded requests to official API", async () => {
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(url,"https://api.openai.com/v1/responses");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model,"gpt-5.4");
    assert.equal(body.store,false);
    assert.equal(body.stream,true);
    assert.equal(body.max_output_tokens,64);
    return new Response(sse({type:"response.completed"}));
  };
  assert.equal(await collect(fetcher),"");
});

test("CallHelper OpenAI: файл идёт той же дорогой, только с подтверждениями и без прокси", async (t) => {
  const { apiStoreFor } = await import("@/lib/callhelper/api-store");
  const { collectOpenAi } = await import("@/lib/callhelper/openai");
  const before = process.env;
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    CALLHELPER_PROVIDER: "openai", CALLHELPER_OPENAI_RUNTIME_APPROVED: "1",
    CALLHELPER_OPENAI_DATA_APPROVED: "", OPENAI_API_KEY: "fake",
  };
  process.env = env;
  t.after(() => { process.env = before; });
  const seen: { model: string; input: string; max_output_tokens: number }[] = [];
  const say = "Здравствуйте, когда вам удобно принять мастера для бесплатного замера?";
  const json = JSON.stringify({ stages: [{ name: "Замер", say, words: ["замера"] }] });
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    seen.push(JSON.parse(String(init.body)));
    return new Response(sse({ type: "response.output_text.delta", delta: json }) + sse({ type: "response.completed" }));
  });
  const store = apiStoreFor(new Headers({ "x-real-ip": "213.230.64.1" }));
  const load = () => store.importScript!(Buffer.from(say + " Тест qa@example.com +7 999 111 22 33"), "txt", "test.txt");
  assert.deepEqual(await load(), { error: "import_down" });
  process.env.CALLHELPER_OPENAI_DATA_APPROVED = "1";
  process.env.HTTPS_PROXY = "https://example.invalid";
  assert.equal(await collectOpenAi("test", "test", 64, 1400, "label"), null);
  assert.equal(seen.length, 0);
  delete process.env.HTTPS_PROXY;
  const result = await load();
  assert.ok("found" in result && result.found.stages === 1);
  assert.equal(seen[0].model, "gpt-5.4-mini");
  assert.equal(seen[0].max_output_tokens, 8000);
  assert.match(seen[0].input, /\[почта\].*\[номер\]/);
  assert.doesNotMatch(seen[0].input, /qa@example|999/);
});

test("CallHelper uses only nginx's connection address, including IPv6, for OpenAI", async () => {
  const { openAiRegion } = await import("@/lib/callhelper/openai-region");
  // Тестовые сети Казахстана, Грузии, Армении и Узбекистана. Ни один адрес не вызывается.
  for (const [ip, country] of Object.entries({
    "2.72.0.1": "KZ", "31.146.0.1": "GE", "37.252.64.1": "AM", "213.230.64.1": "UZ",
    "8.8.8.8": "US", "2001:4860:4860::8888": "US",
  })) {
    assert.equal(openAiRegion(new Headers({ "x-real-ip": ip })), country, ip);
  }
  for (const ip of ["", "82.209.192.1", "77.88.8.8", "114.114.114.114", "127.0.0.1", "::1", "192.0.2.1", "bad", "8.8.8.8, 77.88.8.8"]) {
    const headers = new Headers({ "x-forwarded-for": "8.8.8.8", "cf-ipcountry": "US" });
    if (ip) headers.set("x-real-ip", ip);
    assert.equal(openAiRegion(headers), null, ip);
  }
});

test("CallHelper keeps an active stream isolated from concurrent requests and the shared reserve", async (t) => {
  const { apiStore, apiStoreFor } = await import("@/lib/callhelper/api-store");
  const { EXAMPLE_SCRIPT } = await import("@/lib/callhelper/script");
  const { reserveSiteApproved } = await import("@/lib/llm/reserve");
  const before = process.env;
  process.env = {
    NODE_ENV: "test", OPENAI_API_KEY: "fake", CALLHELPER_PROVIDER: "openai",
    CALLHELPER_OPENAI_RUNTIME_APPROVED: "1", CALLHELPER_OPENAI_DATA_APPROVED: "1",
    LLM_RESERVE: "on", LLM_RESERVE_SITES: "callhelper", LLM_RESERVE_RUNTIME_APPROVED: "1", LLM_RESERVE_DATA_APPROVED: "1",
  };
  t.after(() => { process.env = before; });
  assert.equal(reserveSiteApproved("callhelper"), false);
  const seen: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(String(init.body));
    seen.push(body.model);
    const delta = body.max_output_tokens === 64 ? "нет" : "#нет\nКогда вам удобно поговорить?";
    return new Response(sse({ type: "response.output_text.delta", delta }) + sse({ type: "response.completed" }));
  });
  const allowed = apiStoreFor(new Headers({ "x-real-ip": "213.230.64.1" }));
  const lines = [{ who: "client" as const, text: "Суббота мне подходит" }];
  const iter = allowed.suggestStream!(EXAMPLE_SCRIPT, lines)[Symbol.asyncIterator]();
  assert.equal((await iter.next()).value.source, "code");
  const other = apiStoreFor(new Headers({ "x-real-ip": "82.209.192.1" }));
  assert.notEqual(other, apiStore);
  assert.notEqual(apiStoreFor(new Headers()), other, "Беларусь — модель Яндекса, неизвестная страна — только сценарий");
  assert.deepEqual(await other.importScript!(Buffer.from("test"), "txt", "test.txt"), { error: "ai_region" });
  assert.deepEqual(await other.siteFacts!("https://example.invalid"), { error: "ai_region" });
  const blocked = [];
  for await (const event of other.suggestStream!(EXAMPLE_SCRIPT, lines)) blocked.push(event);
  assert.deepEqual(blocked, [await other.suggest(EXAMPLE_SCRIPT, lines)]);
  const fallback = await other.suggest(EXAMPLE_SCRIPT, lines);
  assert.equal(fallback.source, "code");
  assert.deepEqual(seen, []);
  const events = [];
  for (let e = await iter.next(); !e.done; e = await iter.next()) events.push(e.value);
  assert.ok(events.some(e => "delta" in e));
  assert.ok(events.some(e => "source" in e && e.source === "model"));
  assert.equal((await allowed.suggest(EXAMPLE_SCRIPT, lines)).source, "model");
  assert.deepEqual(seen, ["gpt-5.4-mini", "gpt-5.4", "gpt-5.4-mini", "gpt-5.4"]);
});

test("CallHelper reserve is only used for early outages in approved countries", async (t) => {
  const { apiStoreFor } = await import("@/lib/callhelper/api-store");
  const { EXAMPLE_SCRIPT } = await import("@/lib/callhelper/script");
  const before = process.env;
  process.env = {
    NODE_ENV: "test", OPENAI_API_KEY: "fake", ANTHROPIC_API_KEY: "fake-reserve",
    CALLHELPER_PROVIDER: "openai", CALLHELPER_RESERVE: "claude",
    CALLHELPER_OPENAI_RUNTIME_APPROVED: "1", CALLHELPER_OPENAI_DATA_APPROVED: "1",
  };
  t.after(() => { process.env = before; });
  let status = 503;
  const seen: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const host = new URL(url).hostname;
    seen.push(host);
    if (host === "api.openai.com") {
      return status === 200
        ? new Response(sse({ type: "response.output_text.delta", delta: "Первая часть" }) + sse({type:"response.failed"}))
        : new Response(null, {status});
    }
    assert.equal(host, "api.anthropic.com");
    assert.doesNotMatch(String(init.body), /9991112233/);
    const events = [
      { type: "message_start", message: { role: "assistant", content: [], usage: {input_tokens:1,output_tokens:0} } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Давайте обсудим варианты?" } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: {stop_reason:"end_turn"}, usage:{output_tokens:4} },
      { type: "message_stop" },
    ];
    return new Response(events.map(e => "event: " + e.type + "\n" + sse(e)).join(""), {headers: {"content-type": "text/event-stream"}});
  });
  const call = (ip: string) => apiStoreFor(new Headers({ "x-real-ip": ip }))
    .suggest(EXAMPLE_SCRIPT, [{ who: "client", text: "Дорого, мой телефон 89991112233" }]);
  assert.equal((await call("2.72.0.1")).source, "model");
  assert.deepEqual(seen.splice(0), ["api.openai.com", "api.anthropic.com"]);
  assert.equal((await call("82.209.192.1")).source, "code");
  assert.deepEqual(seen.splice(0), []);
  for (status of [403, 400, 200]) {
    assert.equal((await call("31.146.0.1")).source, "code");
    assert.deepEqual(seen.splice(0), ["api.openai.com"]);
  }
  status = 429;
  assert.equal((await call("8.8.8.8")).source, "code");
  assert.deepEqual(seen.splice(0), ["api.openai.com"]);
});
