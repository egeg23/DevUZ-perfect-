import assert from "node:assert/strict";
import { test } from "node:test";
import { scoutUsage } from "@/lib/scout/usage";
import { classifyOpenAi, ScoutIncompleteError, SCOUT_OPENAI_MODEL, scoutOpenAiApproved, prepareScoutBatch, scoutProvider } from "@/lib/scout/openai-classify";

const batch = [{ key: "a", text: "Нужен сайт" }, { key: "b", text: "Обсуждаем React" }];
const v = (key: string, score = 80) => ({ key, score, category: "сайт", rationale: "тест" });
function reply(verdicts: unknown[], status = "completed") {
  return new Response(JSON.stringify({ status, model: SCOUT_OPENAI_MODEL, usage: { input_tokens: 12, output_tokens: 8 },
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ verdicts }) }] }] }));
}

test("scout OpenAI: retries only missing keys and accounts for every response", async () => {
  const inputs: string[] = [];
  const usage: number[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.store, false);
    assert.equal(body.model, SCOUT_OPENAI_MODEL);
    assert.equal(body.text.format.strict, true);
    inputs.push(body.input);
    return inputs.length === 1 ? reply([v("a")]) : reply([v("b", 0)]);
  };
  const result = await classifyOpenAi({ key: "fake", system: "synthetic", batch, fetcher,
    onUsage: u => usage.push(Number(u.input_tokens)) });
  assert.deepEqual(result.map(x => x.key), ["a", "b"]);
  assert.match(inputs[0], /\[a\]/);
  assert.doesNotMatch(inputs[1], /\[a\]/);
  assert.match(inputs[1], /\[b\]/);
  assert.deepEqual(usage, [12, 12]);
});

test("scout OpenAI: duplicate and invalid scores do not count as verdicts", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls++;
    return calls === 1 ? reply([v("a"), v("a", 90), v("b", 101), v("foreign")]) : reply([v("a"), v("b", 0)]);
  };
  const result = await classifyOpenAi({ key: "fake", system: "synthetic", batch, fetcher });
  assert.equal(calls, 2);
  assert.equal(result.length, 2);
});

test("scout OpenAI: persistent incompleteness fails explicitly", async () => {
  const fetcher: typeof fetch = async () => reply([v("a")]);
  await assert.rejects(classifyOpenAi({ key: "fake", system: "synthetic", batch, fetcher }),
    (e: unknown) => e instanceof ScoutIncompleteError && e.missing === 1);
});

test("scout OpenAI: access denial is not retried or routed elsewhere", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => { calls++; return new Response("", { status: 403 }); };
  await assert.rejects(classifyOpenAi({ key: "fake", system: "synthetic", batch, fetcher }), /HTTP 403/);
  assert.equal(calls, 1);
});

test("scout OpenAI: truncated output cannot become a negative classification", async () => {
  const fetcher: typeof fetch = async () => reply([v("a"), v("b")], "incomplete");
  await assert.rejects(classifyOpenAi({ key: "fake", system: "synthetic", batch, fetcher }), ScoutIncompleteError);
});

test("scout OpenAI: activation requires region and data review and rejects proxies", () => {
  const env = { SCOUT_PROVIDER: "openai", SCOUT_OPENAI_REGION_VERIFIED: "1", SCOUT_OPENAI_DATA_VERIFIED: "1" };
  assert.equal(scoutOpenAiApproved({}), false);
  assert.equal(scoutOpenAiApproved({ ...env, SCOUT_OPENAI_DATA_VERIFIED: "" }), false);
  assert.equal(scoutOpenAiApproved({ ...env, HTTPS_PROXY: "http://example.invalid" }), false);
  assert.equal(scoutOpenAiApproved(env), true);
  assert.equal(scoutOpenAiApproved({ ...env, SCOUT_OPENAI_MODEL, SCOUT_MIN_SCORE: "60" }), true);
  assert.equal(scoutOpenAiApproved({ ...env, SCOUT_OPENAI_MODEL: "other" }), false);
  for (const threshold of ["59", "70", "invalid", "0", "Infinity"]) {
    assert.equal(scoutOpenAiApproved({ ...env, SCOUT_MIN_SCORE: threshold }), false);
  }
  assert.equal(scoutOpenAiApproved({ ...env, SCOUT_MIN_SCORE: "" }), true);
  assert.equal(scoutOpenAiApproved({ ...env, SCOUT_MIN_SCORE: " " }), true);
});

test("scout OpenAI: opaque keys and basic contact masking", () => {
  const source = [{ key: "-100123456:7", chatTitle: "Private title", text: "Нужен сайт, пишите @somebody или test@example.invalid +998 90 123 45 67 https://t.me/somebody" }];
  const p = prepareScoutBatch(source);
  assert.equal(p.batch[0].key, "s0");
  const serialized = JSON.stringify(p.batch);
  for (const privatePart of ["-100123456", "Private title", "somebody", "test@example.invalid", "123 45 67"]) {
    assert.equal(serialized.includes(privatePart), false);
  }
  assert.equal(p.restore([v("s0")])[0].key, source[0].key);
});

test("scout usage separates cached input and clamps invalid counters", () => {
  assert.deepEqual(scoutUsage({ input_tokens: 120, output_tokens: 8, input_tokens_details: { cached_tokens: 100 } }),
    { input_tokens: 20, output_tokens: 8, cache_read_tokens: 100, cache_write_tokens: 0 });
  assert.deepEqual(scoutUsage({ input_tokens: 12, output_tokens: -1, input_tokens_details: { cached_tokens: 99 } }),
    { input_tokens: 0, output_tokens: 0, cache_read_tokens: 12, cache_write_tokens: 0 });
  assert.deepEqual(scoutUsage({ input_tokens: 12, input_tokens_details: { cached_tokens: -3 } }),
    { input_tokens: 12, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0 });
  assert.deepEqual(scoutUsage({ input_tokens: NaN, output_tokens: 1.5, input_tokens_details: { cached_tokens: 2 } }),
    { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0 });
});

test("scout provider selection preserves both adapters and rejects ambiguous routing", () => {
  assert.equal(scoutProvider({}), "anthropic");
  assert.equal(scoutProvider({ SCOUT_PROVIDER: "" }), "anthropic");
  assert.equal(scoutProvider({ SCOUT_PROVIDER: "anthropic" }), "anthropic");
  assert.equal(scoutProvider({ SCOUT_PROVIDER: "openai" }), "openai");
  for (const value of ["OpenAI", "openai ", "open-ai", "claude", "auto", " "]) {
    assert.throws(() => scoutProvider({ SCOUT_PROVIDER: value }), /^Error: scout: invalid provider configuration$/);
  }
});

test("scout OpenAI: malformed successful HTTP bodies use bounded retry without losing accepted verdicts", async () => {
  for (const bad of [
    () => new Response("not JSON"),
    () => Response.json(null),
    () => Response.json({ status: "completed", output: [null, { type: "message", content: [null] }] }),
  ]) {
    let calls = 0;
    const fetcher: typeof fetch = async () => ++calls === 1 ? bad() : reply([v("a"), v("b")]);
    assert.deepEqual((await classifyOpenAi({key:"fake",system:"synthetic",batch,fetcher})).map(x=>x.key), ["a","b"]);
    assert.equal(calls, 2);
  }
  let calls = 0;
  const fetcher: typeof fetch = async () => ++calls === 1 ? reply([v("a")]) : Response.json(null);
  await assert.rejects(classifyOpenAi({key:"fake",system:"synthetic",batch,fetcher}),
    (e: unknown) => e instanceof ScoutIncompleteError && e.missing === 1);
  assert.equal(calls, 2);
});

test("scout OpenAI: refusal is not retried even when other output entries are null", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls++;
    return Response.json({status:"completed",output:[null,{type:"message",content:[null,{type:"refusal",refusal:"synthetic"}]}]});
  };
  await assert.rejects(classifyOpenAi({key:"fake",system:"synthetic",batch,fetcher}), /OpenAI refused/);
  assert.equal(calls, 1);
});

test("scout OpenAI: explicit refusal is terminal even on a non-completed response", async () => {
  for (const status of ["incomplete", "failed"]) {
    let calls = 0;
    const fetcher: typeof fetch = async () => {
      calls++;
      return calls === 1 ? Response.json({ status, output: [{ type: "message", content: [
        { type: "refusal", refusal: "synthetic" },
      ] }] }) : reply([v("a"), v("b")]);
    };
    await assert.rejects(classifyOpenAi({ key: "fake", system: "synthetic", batch, fetcher }), /OpenAI refused/);
    assert.equal(calls, 1);
  }
});
