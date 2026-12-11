import test from "node:test";
import assert from "node:assert/strict";
import { openAiJson, openAiJsonConfig } from "@/lib/llm/openai-json";
import { anchorsFromReply, helpIndex, searchHelp } from "@/lib/admin/help-search";

const approved = {
  HELP_SEARCH_PROVIDER: "openai",
  HELP_SEARCH_OPENAI_RUNTIME_APPROVED: "1",
  HELP_SEARCH_OPENAI_DATA_APPROVED: "1",
  HELP_SEARCH_OPENAI_MODEL: "gpt-5.4-mini",
  OPENAI_API_KEY: "synthetic-not-a-key",
};
const input = {
  system: "Select an allowed anchor",
  question: "Synthetic question",
  name: "help_items",
  schema: { type: "object", properties: { anchors: { type: "array", items: { type: "string" } } }, required: ["anchors"], additionalProperties: false },
};

test("OpenAI JSON requires all approvals, an explicit model and key; proxy is refused", () => {
  assert.ok(openAiJsonConfig("HELP_SEARCH", approved));
  for (const name of Object.keys(approved)) {
    assert.equal(openAiJsonConfig("HELP_SEARCH", { ...approved, [name]: "" }), null, name);
  }
  for (const name of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) {
    assert.equal(openAiJsonConfig("HELP_SEARCH", { ...approved, [name]: "http://example.invalid" }), null, name);
  }
});

test("structured request uses official endpoint, no storage or redirects, filters unauthorized anchors", async () => {
  const result = await openAiJson(openAiJsonConfig("HELP_SEARCH", approved)!, input, async (url, init) => {
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    assert.equal(init.redirect, "error");
    const body = JSON.parse(String(init.body));
    assert.equal(body.store, false);
    assert.equal(body.stream, false);
    assert.equal(body.response_format.json_schema.strict, true);
    assert.equal(body.model, approved.HELP_SEARCH_OPENAI_MODEL);
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ anchors: ["accounts-staff", "leads-transfer", "leads-transfer"] }) } }] });
  });
  assert.deepEqual(anchorsFromReply(result, helpIndex("ru", "manager")), ["leads-transfer"]);
});

test("OpenAI JSON rejects errors, truncated results, refusals and broken JSON", async () => {
  const config = openAiJsonConfig("HELP_SEARCH", approved)!;
  const responses = [
    new Response("private provider detail", { status: 429 }),
    Response.json({ choices: [{ finish_reason: "length", message: { content: "{}" } }] }),
    Response.json({ choices: [{ finish_reason: "stop", message: { content: "{}", refusal: "refused" } }] }),
    Response.json({ choices: [{ finish_reason: "stop", message: { content: "{" } }] }),
  ];
  for (const response of responses) await assert.rejects(openAiJson(config, input, async () => response));
  const empty = await openAiJson(config, input, async () => Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"anchors":[]}' } }] }));
  assert.deepEqual(empty, { anchors: [] });
});

test("selected but unapproved OpenAI falls back locally, even with legacy key", async () => {
  const saved = { ...process.env };
  const originalFetch = globalThis.fetch;
  let calls = 0;
  try {
    process.env.HELP_SEARCH_PROVIDER = "openai";
    delete process.env.HELP_SEARCH_OPENAI_RUNTIME_APPROVED;
    process.env.ANTHROPIC_API_KEY = "synthetic-not-a-key";
    globalThis.fetch = async () => { calls++; throw new Error("unexpected network"); };
    const found = await searchHelp({ question: "как передать лид другому менеджеру", locale: "ru", role: "manager", useModel: true });
    assert.equal(found.by, "words");
    assert.equal(found.hits[0]?.anchor, "leads-transfer");
    assert.equal((await searchHelp({ question: "zzzzqx qqqqzz", locale: "ru", role: "manager", useModel: true })).by, "none");
    assert.equal(calls, 0);
  } finally {
    for (const name of ["HELP_SEARCH_PROVIDER", "HELP_SEARCH_OPENAI_RUNTIME_APPROVED", "ANTHROPIC_API_KEY"]) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
    globalThis.fetch = originalFetch;
  }
});

test("approved help search uses OpenAI without Anthropic key and preserves role boundary", async () => {
  const proxyNames = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"];
  const names = [...Object.keys(approved), ...proxyNames, "ANTHROPIC_API_KEY"];
  const saved = { ...process.env };
  const originalFetch = globalThis.fetch;
  let calls = 0;
  try {
    for (const name of proxyNames) delete process.env[name];
    delete process.env.ANTHROPIC_API_KEY;
    Object.assign(process.env, approved);
    globalThis.fetch = async (url, init) => {
      calls++;
      assert.equal(url, "https://api.openai.com/v1/chat/completions");
      const body = JSON.parse(String(init?.body));
      assert.doesNotMatch(body.messages[0].content, /\[accounts-staff\]/);
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"anchors":["accounts-staff","leads-transfer"]}' } }] });
    };
    const found = await searchHelp({ question: "клиент молчит, письмо не ушло", locale: "ru", role: "manager", useModel: true });
    assert.equal(found.by, "model");
    assert.deepEqual(found.hits.map(h => h.anchor), ["leads-transfer"]);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  }
});

test("help search cache is isolated by model and cannot bypass OpenAI approval", async () => {
  const proxyNames = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"];
  const names = [...Object.keys(approved), ...proxyNames, "ANTHROPIC_API_KEY"];
  const saved = { ...process.env };
  const originalFetch = globalThis.fetch;
  let calls = 0;
  try {
    for (const name of proxyNames) delete process.env[name];
    delete process.env.ANTHROPIC_API_KEY;
    Object.assign(process.env, approved);
    globalThis.fetch = async () => {
      calls++;
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"anchors":["leads-transfer"]}' } }] });
    };
    const query = { question: "zzqx xzqqx synthetic", locale: "ru" as const, role: "manager" as const, useModel: true };
    assert.equal((await searchHelp(query)).by, "model");
    assert.equal((await searchHelp(query)).by, "model");
    assert.equal(calls, 1);
    process.env.HELP_SEARCH_OPENAI_MODEL = "synthetic-other-model";
    assert.equal((await searchHelp(query)).by, "model");
    assert.equal(calls, 2);
    delete process.env.HELP_SEARCH_OPENAI_RUNTIME_APPROVED;
    assert.notEqual((await searchHelp(query)).by, "model");
    assert.equal(calls, 2);
    process.env.HELP_SEARCH_PROVIDER = "anthropic";
    assert.notEqual((await searchHelp(query)).by, "model");
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  }
});
