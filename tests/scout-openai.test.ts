import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyOpenAi, ScoutIncompleteError, SCOUT_OPENAI_MODEL } from "@/lib/scout/openai-classify";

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
