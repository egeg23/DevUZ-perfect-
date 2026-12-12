import { strict as assert } from "node:assert";
import { test } from "node:test";
import { WebsiteOpenAiUnavailable, websiteOpenAiConfig, websiteOpenAiEnabled, websiteOpenAiTurn } from "@/lib/qualify/openai-website-transport";

const approved = {
  SITE_CHAT_OPENAI_ENABLED: "1",
  SITE_CHAT_OPENAI_RUNTIME_APPROVED: "1",
  SITE_CHAT_OPENAI_DATA_APPROVED: "1",
  SITE_CHAT_OPENAI_MODEL: "synthetic-model",
  OPENAI_API_KEY: "synthetic-not-a-real-key",
};
const config = { model: "synthetic-model", apiKey: "synthetic-not-a-real-key" };
const body = { system: "test", messages: [{ role: "user", content: "test" }], max_tokens: 8192 };
const direct = { proxied: () => false, direct: () => null };
const frame = (delta: object, finish_reason: string | null = null) => ({ choices: [{ index: 0, delta, finish_reason }] });
const sse = (frames: unknown[]) => new Response(frames.map(f => "data: " + (f === "[DONE]" ? f : JSON.stringify(f)) + "\n\n").join(""), { headers: { "content-type": "text/event-stream" } });

test("site OpenAI requires explicit opt-in, approvals, model and key", () => {
  assert.equal(websiteOpenAiEnabled({}), false);
  assert.deepEqual(websiteOpenAiConfig(approved), config);
  for (const key of Object.keys(approved)) {
    assert.equal(websiteOpenAiConfig({ ...approved, [key]: undefined }), null);
  }
  assert.equal(websiteOpenAiConfig({ ...approved, SITE_CHAT_OPENAI_MODEL: " " }), null);
  for (const proxy of ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"]) {
    assert.equal(websiteOpenAiConfig({ ...approved, [proxy]: "http://proxy.example.invalid" }), null);
  }
});

test("site sends official streaming request once, does not store, delivers text and usage", async () => {
  let calls = 0;
  const text: string[] = [];
  const metered: unknown[] = [];
  const result = await websiteOpenAiTurn(config, body, value => text.push(value), async (url, init) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer " + config.apiKey);
    assert.ok(init.signal);
    const request = JSON.parse(String(init.body));
    assert.equal(request.model, config.model);
    assert.equal(request.stream, true);
    assert.equal(request.store, false);
    assert.deepEqual(request.stream_options, { include_usage: true });
    assert.equal(request.max_completion_tokens, 8192);
    return sse([frame({ content: "Привет" }), frame({}, "stop"), { choices: [], usage: { prompt_tokens: 10, completion_tokens: 2 } }, "[DONE]"]);
  }, direct, (model, usage) => metered.push([model, usage]));
  assert.deepEqual(metered, [[config.model, { prompt_tokens: 10, completion_tokens: 2 }]]);
  assert.equal(calls, 1);
  assert.deepEqual(text, ["Привет"]);
  assert.equal(result.stop_reason, "end_turn");
  assert.equal((result.usage as { output_tokens: number }).output_tokens, 2);
});

test("site rejects configured proxy before fetch, even if direct dispatcher exists", async () => {
  let calls = 0;
  let directCalls = 0;
  const fetcher = async () => { calls++; return new Response(null, { status: 403 }); };
  for (const candidate of [null, {}]) {
    await assert.rejects(websiteOpenAiTurn(config, body, () => {}, fetcher, {
      proxied: () => true,
      direct: () => { directCalls++; return candidate; },
    }), WebsiteOpenAiUnavailable);
  }
  assert.equal(calls, 0);
  assert.equal(directCalls, 0);
});

test("site does not retry HTTP or truncated-stream failures or expose provider error", async () => {
  let calls = 0;
  await assert.rejects(websiteOpenAiTurn(config, body, () => {}, async () => {
    calls++;
    return new Response("synthetic private provider error", { status: 429 });
  }, direct), (error: unknown) => error instanceof WebsiteOpenAiUnavailable && error.status === 429 && !error.message.includes("private"));
  const chunks: string[] = [];
  await assert.rejects(websiteOpenAiTurn(config, body, t => chunks.push(t), async () => {
    calls++;
    return sse([frame({ content: "partial" })]);
  }, direct), WebsiteOpenAiUnavailable);
  assert.deepEqual(chunks, ["partial"]);
  assert.equal(calls, 2);
});
