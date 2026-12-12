import { strict as assert } from "node:assert";
import { test } from "node:test";
import { inspect } from "node:util";
import { runQualifyTurn, type TurnDependencies, type TurnEvent, type TurnOptions } from "@/lib/qualify/engine";
import { websiteOpenAiTurn, WebsiteOpenAiUnavailable } from "@/lib/qualify/openai-website-transport";
import type { QualifyToolInput, ScoredLead } from "@/lib/qualify/types";
import { buildSystemPrompt } from "@/lib/qualify/prompt";
import { qualifyLeadTool } from "@/lib/qualify/tool";

const input: QualifyToolInput = {
  contact_name: "", company: "Synthetic", contact_handle: "", contact_kind: "none",
  niche: "test", niche_tier: 1, expertise: "high", services: ["web-development"],
  budget: "B1", authority: "A1", need: "N1", timing: "T1", intent: "interested",
  summary: { client: "test", request: "test", niche: "test", expertise: "test", budget: "test", authority: "test", need: "test", timing: "test" },
  notes: "", opening_line: "", already_told: [], avoid_asking: [],
};
const config = { model: "synthetic-model", apiKey: "synthetic-not-a-key" };
const frame = (delta: object, finish_reason: string | null = null) => ({ choices: [{ index: 0, delta, finish_reason }] });
const plain = () => [frame({ content: "Здравствуйте, расскажите о задаче." }), frame({}, "stop"), "[DONE]"];
const qualified = (lead: unknown = input) => [
  frame({ content: "Спасибо за подробности." }),
  frame({ tool_calls: [{ index: 0, id: "call_synthetic", type: "function", function: { name: "qualify_lead", arguments: JSON.stringify(lead) } }] }),
  frame({}, "tool_calls"), "[DONE]",
];
const response = (frames: unknown[]) => new Response(frames.map(f => "data: " + (f === "[DONE]" ? f : JSON.stringify(f)) + "\n\n").join(""), { headers: { "content-type": "text/event-stream" } });

function harness(passes: unknown[][], stored: string | null = "synthetic-id", delivered = true, failures: { save?: Error; attribute?: Error; route?: Error } = {}) {
  const calls: string[] = [], requests: Record<string, unknown>[] = [], events: TurnEvent[] = [], texts: string[] = [], saved: ScoredLead[] = [];
  const unexpected = (): never => { throw new Error("unexpected external dependency"); };
  const deps: TurnDependencies = {
    anthropic: unexpected,
    websiteOpenAiTurn: (cfg, body, onText, _fetch, _egress, usage) =>
      websiteOpenAiTurn(cfg, body, onText, async (_url, init) => {
        requests.push(JSON.parse(String(init.body)));
        const next = passes.shift();
        assert.ok(next, "unexpected model call");
        return response(next);
      }, { proxied: () => false, direct: () => null }, usage),
    recordWebsiteOpenAiUsage: unexpected,
    saveLead: async (lead, _history, source, meta) => {
      calls.push("save");
      saved.push(lead);
      assert.equal(source, "chat");
      assert.match(meta?.requestNo ?? "", /^DZ-/);
      assert.equal(meta?.discount, "minute");
      if (failures.save) throw failures.save;
      return stored;
    },
    updateLead: unexpected,
    attributeAndNotify: async () => { calls.push("attribute"); if (failures.attribute) throw failures.attribute; return null; },
    owners: unexpected,
    assignToOwner: unexpected,
    sendLead: unexpected,
    briefRecipients: unexpected,
    salesRecipients: async () => { calls.push("recipients"); return []; },
    routeNewLead: async ({ leadId, lead, requestNo }) => {
      calls.push("route");
      assert.equal(leadId, stored ?? "unsaved");
      assert.equal(lead, saved[0]);
      assert.ok(typeof requestNo === "string", "queue handoff must carry a request number");
      assert.match(requestNo, /^DZ-/);
      if (failures.route) throw failures.route;
      return delivered;
    },
  };
  const run = (alreadyQualified = false, context: Partial<Pick<TurnOptions, "locale" | "history" | "channelNote" | "websiteOpenAi">> = {}) => runQualifyTurn({
    history: [{ role: "user", content: "Синтетический запрос на разработку сайта" }],
    locale: "ru", source: "chat", websiteOpenAi: config, alreadyQualified,
    discount: "minute", ...context, onText: value => texts.push(value), onEvent: event => events.push(event),
  }, deps);
  return { run, calls, requests, events, texts, saved };
}

test("website engine: real SSE transport, original prompt, score and queue handoff", async () => {
  const h = harness([qualified()]);
  const result = await h.run();
  assert.equal(result.qualified, true);
  assert.equal(result.delivered, true);
  assert.equal(result.lead?.score, 100);
  assert.match(result.lead?.notes ?? "", /30%/);
  assert.deepEqual(h.calls, ["save", "attribute", "recipients", "route"]);
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].store, false);
  assert.equal(h.events[0]?.type, "qualified");
  assert.ok(h.texts.join("").includes(result.requestNo!));
});

test("website engine: normal reply has no lead effects", async () => {
  const h = harness([plain()]);
  assert.deepEqual(await h.run(), { qualified: false });
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.events, []);
  assert.match(h.texts.join(""), /расскажите/);
});


test("website engine: full localized prompt, history and strict tool survive provider translation", async () => {
  for (const locale of ["ru", "uz"] as const) {
    const history: TurnOptions["history"] = locale === "ru"
      ? [{ role: "user", content: "Нужен сайт для вымышленной студии" }, { role: "assistant", content: "Что должно быть на сайте?" }, { role: "user", content: "Каталог и форма заявки" }]
      : [{ role: "user", content: "Sinov studiyasi uchun sayt kerak" }, { role: "assistant", content: "Saytda nima bo'lishi kerak?" }, { role: "user", content: "Katalog va ariza shakli" }];
    const channelNote = "Synthetic context: preserve this conversation note.";
    const h = harness([plain()]);
    assert.deepEqual(await h.run(false, { locale, history, channelNote }), { qualified: false });
    const request = h.requests[0];
    const messages = request.messages as { role: string; content: string }[];
    assert.equal(messages[0].role, "system");
    assert.ok(messages[0].content.startsWith(buildSystemPrompt(locale) + "\n\n" + channelNote + "\n\n"), "full original localized prompt and context must be sent");
    assert.deepEqual(messages.slice(1), history);
    assert.deepEqual(request.tools, [{ type: "function", function: {
      name: qualifyLeadTool.name, description: qualifyLeadTool.description, parameters: qualifyLeadTool.input_schema, strict: true,
    } }]);
    assert.equal(request.parallel_tool_calls, false);
    assert.equal(request.store, false);
    assert.deepEqual(h.calls, []);
  }
});

test("website engine: invalid and incomplete qualification never reach storage or delivery", async () => {
  for (const frames of [qualified({ ...input, budget: "B9" }), qualified().slice(0, -1)]) {
    const h = harness([frames]);
    await assert.rejects(h.run(), WebsiteOpenAiUnavailable);
    assert.deepEqual(h.calls, []);
    assert.deepEqual(h.events, []);
  }
});

test("website engine: repeated qualification continues without duplicate delivery", async () => {
  const h = harness([qualified(), plain()]);
  assert.deepEqual(await h.run(true), { qualified: true });
  assert.deepEqual(h.calls, []);
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].tool_choice, "none");
  const followup = h.requests[1].messages as Record<string, unknown>[];
  assert.deepEqual(followup.slice(0, -2), h.requests[0].messages);
  assert.deepEqual(followup.at(-2), { role: "assistant", content: "Спасибо за подробности.", tool_calls: [{ id: "call_synthetic", type: "function", function: { name: "qualify_lead", arguments: JSON.stringify(input) } }] });
  assert.equal(followup.at(-1)?.role, "tool");
  assert.equal(followup.at(-1)?.tool_call_id, "call_synthetic");
  assert.match(String(followup.at(-1)?.content), /уже передан менеджеру/);
  assert.deepEqual(h.events, []);
});

test("website engine: refusal by client is archived and not distributed", async () => {
  const h = harness([qualified({ ...input, intent: "not_interested" })]);
  const result = await h.run();
  assert.equal(result.lead?.priority, "archive");
  assert.deepEqual(h.calls, ["save", "attribute"]);
  assert.match(h.texts.join(""), /Если станет актуально/);
});

test("website engine: storage-only and lost lead use honest existing closing templates", async () => {
  const saved = harness([qualified()], "synthetic-id", false);
  assert.equal((await saved.run()).delivered, true);
  assert.match(saved.texts.join(""), /Уведомление менеджеру сейчас не прошло/);
  const lost = harness([qualified()], null, false);
  assert.equal((await lost.run()).delivered, false);
  assert.match(lost.texts.join(""), /заявка сейчас не сохранилась/);
  assert.deepEqual(lost.calls, ["save", "recipients", "route"]);
});

test("website engine: delivery failure diagnostics never log contact or provider payload", async (t) => {
  const logs: unknown[][] = [];
  t.mock.method(console, "error", (...args: unknown[]) => { logs.push(args); });
  const contact = "synthetic-lost@example.invalid";
  const failure = new Error("provider echoed " + contact + " synthetic-private-payload");
  const lost = harness([qualified({ ...input, contact_kind: "email", contact_handle: contact })], null, false, { save: failure, route: failure });
  const result = await lost.run();
  assert.equal(result.delivered, false);
  assert.equal(lost.saved[0]?.contact_handle, contact);
  assert.deepEqual(lost.calls, ["save", "recipients", "route"]);
  assert.match(lost.texts.join(""), /заявка сейчас не сохранилась/);
  assert.ok(logs.some(args => args[0] === "saveLead"));
  assert.ok(logs.some(args => args[0] === "sendLead"));
  assert.ok(logs.some(args => args[0] === "lead lost: neither stored nor delivered"));
  assert.ok(!inspect(logs, { depth: null }).includes(contact));
  assert.ok(!inspect(logs, { depth: null }).includes("synthetic-private-payload"));

  const otherContact = "synthetic-partner@example.invalid";
  const stored = harness([qualified({ ...input, contact_kind: "email", contact_handle: otherContact })], "synthetic-id", true,
    { attribute: new Error("provider echoed " + otherContact + " synthetic-partner-payload") });
  assert.equal((await stored.run()).delivered, true);
  assert.equal(stored.saved[0]?.contact_handle, otherContact);
  assert.deepEqual(stored.calls, ["save", "attribute", "recipients", "route"]);
  assert.ok(logs.some(args => args[0] === "partners: привязка лида"));
  assert.ok(!inspect(logs, { depth: null }).includes(otherContact));
  assert.ok(!inspect(logs, { depth: null }).includes("synthetic-partner-payload"));
});

test("website engine: missing site config fails closed before legacy client or any side effects", async () => {
  const h = harness([]);
  await assert.rejects(h.run(false, { websiteOpenAi: undefined }), WebsiteOpenAiUnavailable);
  assert.deepEqual(h.requests, []);
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.events, []);
  assert.deepEqual(h.texts, []);
  assert.deepEqual(h.saved, []);
});
