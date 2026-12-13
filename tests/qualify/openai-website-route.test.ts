import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { POST } from "@/app/api/chat/route";
import { handleWebsiteChat } from "@/lib/qualify/website-chat-handler";
import { validPromise } from "@/lib/qualify/minute";
import { PROMISE_SECONDS } from "@/lib/promise-terms";

const signingKey = "synthetic-discount-key-not-production";
const approved = {
  SITE_CHAT_OPENAI_ENABLED: "1",
  SITE_CHAT_OPENAI_RUNTIME_APPROVED: "1",
  SITE_CHAT_OPENAI_DATA_APPROVED: "1",
  SITE_CHAT_OPENAI_MODEL: "synthetic-model",
  OPENAI_API_KEY: "synthetic-not-a-key",
  ANTHROPIC_API_KEY: "synthetic-legacy-not-a-key",
  DISCOUNT_SIGNING_SECRET: signingKey,
  PROMISE_MISS_EVERY: "0",
  HTTPS_PROXY: undefined, https_proxy: undefined,
  HTTP_PROXY: undefined, http_proxy: undefined,
  ALL_PROXY: undefined as string | undefined, all_proxy: undefined,
};
const request = () => new Request("https://example.invalid/api/chat", {
  method: "POST",
  headers: { "content-type": "application/json", "x-real-ip": "192.0.2.7" },
  body: JSON.stringify({ locale: "ru", messages: [{ role: "user", content: "Синтетический запрос" }] }),
});
const frame = (delta: object, finish_reason: string | null = null) => ({ choices: [{ index: 0, delta, finish_reason }] });
const encode = (f: unknown) => new TextEncoder().encode("data: " + (f === "[DONE]" ? f : JSON.stringify(f)) + "\n\n");
const decode = (chunk: Uint8Array) => JSON.parse(new TextDecoder().decode(chunk).slice(6)) as { type: string; value?: string; reason?: string; claim?: string; qualified?: boolean };

function setup(t: TestContext, respond: () => Response, overrides: Partial<typeof approved> = {}) {
  const env = { ...approved, ...overrides };
  const previous = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  globalThis.fetch = async (input) => {
    const url = String(input);
    urls.push(url);
    // Fail closed even if a regression attempts another provider or real lead delivery.
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    return respond();
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  return urls;
}

function upstream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(new ReadableStream<Uint8Array>({ start(c) { controller = c; } }), {
    headers: { "content-type": "text/event-stream" },
  });
  return {
    response,
    send: (f: unknown) => controller.enqueue(encode(f)),
    close: () => controller.close(),
  };
}

for (const enabled of [undefined, "", "0", "true"]) {
  test(`website handler: unapproved enabled value ${String(enabled)} cannot re-enable legacy`, async t => {
    const urls = setup(t, () => { throw new Error("unexpected network"); }, { SITE_CHAT_OPENAI_ENABLED: enabled });
    // Even with both approvals and both synthetic keys present, the route
    // must short-circuit before parsing or touching any downstream dependency.
    const response = await handleWebsiteChat(new Request("https://example.invalid/api/chat", {
      method: "POST",
      body: "not JSON",
    }));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "chat_disabled" });
    assert.deepEqual(urls, []);
  });
}

test("website handler: missing data approval returns the existing 503 form fallback, never legacy", async t => {
  const urls = setup(t, () => { throw new Error("unexpected network"); }, { SITE_CHAT_OPENAI_DATA_APPROVED: undefined });
  const response = await handleWebsiteChat(request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "chat_disabled" });
  assert.deepEqual(urls, []);
});

test("website handler: configured ALL_PROXY disables the route before network or legacy fallback", async t => {
  const urls = setup(t, () => { throw new Error("unexpected network"); }, { ALL_PROXY: "http://proxy.example.invalid" });
  const response = await handleWebsiteChat(request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "chat_disabled" });
  assert.deepEqual(urls, []);
});

test("website handler: provider 429 becomes unavailable SSE, not a success or legacy retry", async t => {
  const urls = setup(t, () => new Response("private synthetic upstream detail", { status: 429 }));
  const response = await handleWebsiteChat(request());
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.equal(text, 'data: {"type":"unavailable"}\n\n');
  assert.equal(urls.length, 1);
});

test("website handler: broken stream emits unavailable without done or qualification", async t => {
  const source = upstream();
  const urls = setup(t, () => source.response);
  const response = await handleWebsiteChat(request());
  source.send(frame({ content: "Неполный ответ." }));
  source.close();
  const text = await response.text();
  assert.match(text, /"type":"unavailable"/);
  assert.doesNotMatch(text, /"type":"(?:done|qualified)"/);
  assert.equal(urls.length, 1);
});

test("website handler: visible text arrives before upstream completion and cancels guarantee discount", { timeout: 5000 }, async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const source = upstream();
  const urls = setup(t, () => source.response);
  const response = await handleWebsiteChat(request());
  assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
  const reader = response.body!.getReader();
  // ReplyGuard deliberately holds the last 90 characters. Send enough safe text
  // to exercise actual client-visible output, not just an upstream token.
  source.send(frame({ content: "Здравствуйте! Расскажите подробнее о задаче. ".repeat(4) }));
  const first = await reader.read();
  assert.equal(decode(first.value!).type, "text");
  t.mock.timers.tick((PROMISE_SECONDS + 1) * 1000);
  source.send(frame({}, "stop"));
  source.send("[DONE]");
  source.close();
  const events = [];
  for (;;) {
    const item = await reader.read();
    if (item.done) break;
    events.push(decode(item.value));
  }
  assert.equal(events.some(e => e.type === "discount"), false);
  assert.deepEqual(events.at(-1), { type: "done", qualified: false });
  assert.equal(urls.length, 1);
});

test("website handler: no visible text at 20 seconds issues a signed promise discount", { timeout: 5000 }, async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const source = upstream();
  const urls = setup(t, () => source.response);
  const response = await handleWebsiteChat(request());
  const reader = response.body!.getReader();
  // A short upstream fragment is still buffered by ReplyGuard.
  source.send(frame({ content: "Здравствуйте!" }));
  t.mock.timers.tick(PROMISE_SECONDS * 1000);
  const first = decode((await reader.read()).value!);
  assert.equal(first.type, "discount");
  assert.equal(first.reason, "promise");
  assert.ok(validPromise(signingKey, first.claim));
  source.send(frame({}, "stop"));
  source.send("[DONE]");
  source.close();
  const events = [];
  for (;;) {
    const item = await reader.read();
    if (item.done) break;
    events.push(decode(item.value));
  }
  assert.ok(events.some(e => e.type === "text"));
  assert.deepEqual(events.at(-1), { type: "done", qualified: false });
  assert.equal(urls.length, 1);
});

// First production rollout: env interpolation must not reopen the route.
// Remove/update this test only with the separately approved activation PR.
test("website first deployment: all three Compose approvals are literal zero", async t => {
  const compose = readFileSync(new URL("../../docker-compose.yml", import.meta.url), "utf8");
  const flags = [
    "SITE_CHAT_OPENAI_ENABLED",
    "SITE_CHAT_OPENAI_RUNTIME_APPROVED",
    "SITE_CHAT_OPENAI_DATA_APPROVED",
  ] as const;
  const pinned = Object.fromEntries(flags.map(flag => {
    const lines = compose.split(/\r?\n/).filter(line => line.trimStart().startsWith(flag + ":"));
    assert.deepEqual(lines, ["      " + flag + ": '0'"]);
    return [flag, "0"];
  })) as Partial<typeof approved>;
  const urls = setup(t, () => { throw new Error("unexpected network"); }, pinned);
  const response = await handleWebsiteChat(new Request("https://example.invalid/api/chat", {
    method: "POST", body: "not JSON",
  }));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "chat_disabled" });
  assert.deepEqual(urls, []);
});

// Exercise the real HTTP entry point. The release lock was lifted by the
// owner on 13.12.2026; the route must now delegate to the handler, which keeps
// every gate: without OpenAI approvals and without SITE_CHAT_MODEL=claude it
// still answers 503 before reading the body.
test("website route: POST goes to the handler; closed gates still give 503 without network", async t => {
  const urls = setup(t, () => { throw new Error("unexpected network"); }, { SITE_CHAT_OPENAI_DATA_APPROVED: undefined });
  const req = new Request("https://example.invalid/api/chat", { method: "POST", body: "not JSON" });
  const response = await POST(req);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "chat_disabled" });
  assert.equal(req.bodyUsed, false);
  assert.deepEqual(urls, []);
});

test("website handler: SITE_CHAT_MODEL=claude opens the chat on Claude, not on OpenAI", async t => {
  const urls = setup(t, () => { throw new Error("unexpected network"); }, { SITE_CHAT_OPENAI_DATA_APPROVED: undefined });
  const before = process.env.SITE_CHAT_MODEL;
  process.env.SITE_CHAT_MODEL = "claude";
  t.after(() => { if (before === undefined) delete process.env.SITE_CHAT_MODEL; else process.env.SITE_CHAT_MODEL = before; });
  const response = await handleWebsiteChat(new Request("https://example.invalid/api/chat", { method: "POST", body: "not JSON" }));
  // Past the gate: the body is parsed (400), and OpenAI was never called.
  assert.equal(response.status, 400);
  assert.deepEqual(urls, []);
});
