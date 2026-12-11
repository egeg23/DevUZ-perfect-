import assert from "node:assert/strict";
import test from "node:test";
import { readWebsiteOpenAiStream } from "@/lib/qualify/openai-website-stream";
import type { QualifyToolInput } from "@/lib/qualify/types";

const model = "gpt-5.4-mini";
const encoder = new TextEncoder();
const event = (delta: object, finish_reason: string | null = null) =>
  "data: " + JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] }) + "\r\n\r\n";
const done = "data: [DONE]\r\n\r\n";
const lead: QualifyToolInput = {
  contact_name: "", company: "Synthetic", contact_handle: "", contact_kind: "none",
  niche: "test", niche_tier: 1, expertise: "high", services: ["web-development"],
  budget: "B1", authority: "A1", need: "N1", timing: "T1", intent: "interested",
  summary: { client: "test", request: "test", niche: "test", expertise: "test", budget: "test", authority: "test", need: "test", timing: "test" },
  notes: "", opening_line: "", already_told: [], avoid_asking: [],
};

function chunks(value: string) {
  const bytes = encoder.encode(value);
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
      c.close();
    },
  });
}
const qualification = JSON.stringify(lead);
const tool = (args: string) => event({ tool_calls: [{ index: 0, id: "synthetic", type: "function", function: { name: "qualify_lead", arguments: args } }] });

test("website stream: emits first text before the network finishes", async () => {
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start(c) { controller = c; } });
  const result = readWebsiteOpenAiStream(stream, model, value => {
    assert.equal(value, "Привет");
    release();
  });
  controller.enqueue(encoder.encode(event({ content: "Привет" })));
  await first;
  controller.enqueue(encoder.encode(event({}, "stop") + done));
  controller.close();
  assert.equal((await result).stop_reason, "end_turn");
});

test("website stream: split UTF-8 and tool JSON, final usage, no tool text leakage", async () => {
  const seen: string[] = [];
  const raw = event({ content: "Здравствуйте" }) + tool(qualification.slice(0, 40))
    + event({ tool_calls: [{ index: 0, function: { arguments: qualification.slice(40) } }] })
    + event({}, "tool_calls")
    + "data: " + JSON.stringify({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 25 } }) + "\n\n" + done;
  const answer = await readWebsiteOpenAiStream(chunks(raw), model, t => seen.push(t));
  assert.deepEqual(seen, ["Здравствуйте"]);
  assert.equal(answer.stop_reason, "tool_use");
  assert.deepEqual((answer.content as Array<{ input?: unknown }>)[1].input, lead);
  assert.equal((answer.usage as { output_tokens: number }).output_tokens, 25);
});

test("website stream: reject disconnect, invalid JSON, second call and truncated turn", async () => {
  for (const raw of [
    tool(qualification) + event({}, "tool_calls"),
    tool("{") + event({}, "tool_calls") + done,
    tool(qualification) + event({ tool_calls: [{ index: 1 }] }) + event({}, "tool_calls") + done,
    tool(qualification) + event({}, "length") + done,
    "data: {broken}\n\n" + done,
  ]) await assert.rejects(readWebsiteOpenAiStream(chunks(raw), model, () => {}));
});

test("website stream: refusal cannot create a qualification", async () => {
  const result = await readWebsiteOpenAiStream(chunks(event({ refusal: "refused" }) + event({}, "stop") + done), model, () => {});
  assert.equal(result.stop_reason, "refusal");
  assert.deepEqual(result.content, []);
});

test("website stream: actual model and usage emitted once after completed call, even for invalid qualification", async () => {
  const seen: unknown[] = [];
  const usage = { prompt_tokens: 120, completion_tokens: 15, prompt_tokens_details: { cached_tokens: 80 } };
  const modelFrame = "data: " + JSON.stringify({ model: "synthetic-actual", choices: [{ index: 0, delta: { content: "ok" }, finish_reason: null }] }) + "\n\n";
  const usageFrame = "data: " + JSON.stringify({ model: "synthetic-actual", choices: [], usage }) + "\n\n";
  const sink = (name: string, value: unknown) => seen.push([name, value]);
  const result = await readWebsiteOpenAiStream(chunks(modelFrame + event({}, "stop") + usageFrame + done), model, () => {}, sink);
  assert.equal(result.model, "synthetic-actual");
  assert.deepEqual(seen, [["synthetic-actual", usage]]);
  await assert.rejects(readWebsiteOpenAiStream(chunks(tool("{") + event({}, "tool_calls") + usageFrame + done), model, () => {}, sink));
  assert.equal(seen.length, 2);
  await assert.rejects(readWebsiteOpenAiStream(chunks(modelFrame + event({}, "stop") + usageFrame), model, () => {}, sink));
  assert.equal(seen.length, 2);
});
