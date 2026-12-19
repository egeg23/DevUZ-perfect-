import { strict as assert } from "node:assert";
import { test } from "node:test";
import { openAiFetch } from "@/lib/llm/reserve";

import { websiteOpenAiMessage, websiteOpenAiRequest } from "@/lib/qualify/openai-website-contract";
import { qualifyLeadTool } from "@/lib/qualify/tool";
import { scoreLead } from "@/lib/qualify/scoring";
import type { QualifyToolInput } from "@/lib/qualify/types";

const model = "gpt-5.4-mini"; // synthetic fixture, not a production model selection
const input: QualifyToolInput = {
  contact_name: "", company: "Synthetic", contact_handle: "", contact_kind: "none",
  niche: "test", niche_tier: 1, expertise: "high", services: ["web-development"],
  budget: "B1", authority: "A1", need: "N1", timing: "T1", intent: "interested",
  summary: { client: "test", request: "test", niche: "test", expertise: "test", budget: "test", authority: "test", need: "test", timing: "test" },
  notes: "", opening_line: "", already_told: [], avoid_asking: [],
};
const answer = (args: unknown = input, finish = "tool_calls") => ({
  id: "synthetic", model, usage: { prompt_tokens: 100, completion_tokens: 25 },
  choices: [{ finish_reason: finish, message: { content: "Уточнение", tool_calls: [
    { id: "call_synthetic", type: "function", function: { name: "qualify_lead", arguments: JSON.stringify(args) } },
  ] } }],
});

test("website: preserve system, strict tool schema, completion budget and single qualification", () => {
  const body = websiteOpenAiRequest({
    system: [{ type: "text", text: "system" }, { type: "text", text: "channel note" }],
    messages: [{ role: "user", content: "synthetic inquiry" }],
    tools: [qualifyLeadTool], max_tokens: 8192,
  }, model);
  assert.equal(body.max_completion_tokens, 8192);
  assert.equal("max_tokens" in body, false);
  assert.equal(body.parallel_tool_calls, false);
  assert.deepEqual(body.messages, [{ role: "system", content: "system\n\nchannel note" }, { role: "user", content: "synthetic inquiry" }]);
  assert.deepEqual(body.tools, [{ type: "function", function: { name: qualifyLeadTool.name, description: qualifyLeadTool.description, parameters: qualifyLeadTool.input_schema, strict: true } }]);
});

test("website: translate complete qualification with unchanged score and usage", () => {
  const result = websiteOpenAiMessage(answer(), model);
  const blocks = result.content as Array<{ type: string; input?: QualifyToolInput }>;
  assert.equal(result.stop_reason, "tool_use");
  assert.deepEqual(blocks[1].input, input);
  assert.equal(scoreLead(blocks[1].input!, "ru").score, 100);
  assert.equal(scoreLead({ ...blocks[1].input!, intent: "not_interested" }, "ru").priority, "archive");
  assert.deepEqual(result.usage, { input_tokens: 100, output_tokens: 25, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 });
});

test("website: reject incomplete or malformed lead, unexpected enum and unknown properties", () => {
  assert.throws(() => websiteOpenAiMessage(answer(input, "length"), model), /incomplete/);
  assert.throws(() => websiteOpenAiMessage(answer({ ...input, summary: {} }), model), /schema/);
  assert.throws(() => websiteOpenAiMessage(answer({ ...input, budget: "B9" }), model), /schema/);
  assert.throws(() => websiteOpenAiMessage(answer({ ...input, extra: true }), model), /schema/);
  const malformed = answer();
  malformed.choices[0].message.tool_calls[0].function.arguments = "{";
  assert.throws(() => websiteOpenAiMessage(malformed, model), /malformed/);
});

test("website: reject repeated tool calls and wrong finish reason", () => {
  const repeated = answer();
  repeated.choices[0].message.tool_calls.push(repeated.choices[0].message.tool_calls[0]);
  assert.throws(() => websiteOpenAiMessage(repeated, model), /inconsistent/);
  assert.throws(() => websiteOpenAiMessage(answer(input, "stop"), model), /inconsistent/);
});

test("website: plain answer and refusal do not create a lead", () => {
  const plain = websiteOpenAiMessage({ choices: [{ finish_reason: "stop", message: { content: "Здравствуйте" } }] }, model);
  assert.equal(plain.stop_reason, "end_turn");
  assert.deepEqual(plain.content, [{ type: "text", text: "Здравствуйте" }]);
  const refusal = websiteOpenAiMessage({ choices: [{ finish_reason: "stop", message: { refusal: "refused" } }] }, model);
  assert.equal(refusal.stop_reason, "refusal");
  assert.deepEqual(refusal.content, []);
});

test("website: preserve tool-result roundtrip for a previously qualified lead", () => {
  const body = websiteOpenAiRequest({
    messages: [{ role: "assistant", content: [{ type: "tool_use", id: "call_synthetic", name: "qualify_lead", input }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call_synthetic", content: "Already delivered" }] }],
    tools: [qualifyLeadTool], tool_choice: { type: "none" }, max_tokens: 8192,
  }, model);
  assert.equal(body.tool_choice, "none");
  assert.deepEqual(body.messages, [
    { role: "assistant", content: null, tool_calls: [{ id: "call_synthetic", type: "function", function: { name: "qualify_lead", arguments: JSON.stringify(input) } }] },
    { role: "tool", tool_call_id: "call_synthetic", content: "Already delivered" },
  ]);
});

test("direct OpenAI retains strict qualification and rejects incomplete leads before streaming", async () => {
  const request = { method: "POST", body: JSON.stringify({ model: "claude-haiku-5-5", stream: true, tools: [qualifyLeadTool] }) };
  const send = (payload: unknown) => openAiFetch({
    apiKey: "synthetic", fast: model, strong: model, main: "openai",
  }, async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.tools[0].function.strict, true);
    assert.equal(body.parallel_tool_calls, false);
    assert.equal(body.store, false);
    return Response.json(payload);
  })("https://api.anthropic.com/v1/messages", request);
  assert.match(await (await send(answer())).text(), /qualify_lead/);
  await assert.rejects(send(answer(input, "length")), /incomplete turn/);
  await assert.rejects(send(answer({})), /invalid qualification schema/);
});
