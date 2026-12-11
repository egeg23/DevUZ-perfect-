import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import Anthropic from "@anthropic-ai/sdk";

import { fromOpenAiResponse, toOpenAiMessages } from "@/lib/llm/openai-compat";
import {
  BUSY_MS,
  CLOSED_MS,
  RESERVE_MODEL,
  RESERVE_MODEL_FAST,
  createReserve,
  openAiFetch,
  refusalOf,
  reserveConfig,
  reserveModelFor,
  toReserveRequest,
  type Provider,
} from "@/lib/llm/reserve";
import { checkOpenAiKey, openAiVerdict, parseMain, parseOpenAiKey } from "@/lib/llm/reserve-keys";

/**
 * Две модели про запас (владелец, 11.12.2026: «сделать чтобы 2 нейросети
 * могли сосуществовать вместе, так сказать про запаса»). Anthropic может
 * отключить организацию — тогда без запасной молчит всё, что зовёт модель.
 */

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const anthropicErr = (status: number, message: string) =>
  new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message } }), {
    status,
    headers: { "content-type": "application/json" },
  });

const claudeMessage = (text: string, model = "claude-opus-5-5") =>
  new Response(
    JSON.stringify({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model,
      content: [{ type: "text", text }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 5 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

const openAiCompletion = (content: string | null, extra: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({
      id: "chatcmpl-1",
      model: "gpt-5.4-2026-03-05",
      choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content, ...extra } }],
      usage: { prompt_tokens: 120, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 20 } },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

const config = { apiKey: "sk-test", main: "claude" as Provider, strong: RESERVE_MODEL, fast: RESERVE_MODEL_FAST };

test("настройка: без ключа OpenAI запасной нет, LLM_RESERVE=off выключает, LLM_MAIN меняет местами", async () => {
  const from = (values: Record<string, string>) => (name: string) => Promise.resolve(values[name] ?? null);
  assert.equal(await reserveConfig(from({})), null);
  assert.equal(await reserveConfig(from({ OPENAI_API_KEY: "sk", LLM_RESERVE: "off" })), null);
  const on = await reserveConfig(from({ OPENAI_API_KEY: "sk" }));
  assert.deepEqual(on, { apiKey: "sk", main: "claude", strong: "gpt-5.4", fast: "gpt-5.4-mini" });
  const flipped = await reserveConfig(from({ OPENAI_API_KEY: "sk", LLM_MAIN: "OpenAI", LLM_RESERVE_MODEL: "gpt-x" }));
  assert.equal(flipped?.main, "openai");
  assert.equal(flipped?.strong, "gpt-x");
  // Хранилище не ответило — запасной нет, но и падать нечему.
  assert.equal(await reserveConfig(() => Promise.reject(new Error("db"))), null);
});

test("Haiku заменяет быстрая модель, Opus и Sonnet — сильная", () => {
  assert.equal(reserveModelFor("claude-haiku-5-5", config), RESERVE_MODEL_FAST);
  assert.equal(reserveModelFor("claude-opus-5-5", config), RESERVE_MODEL);
  assert.equal(reserveModelFor("claude-sonnet-5-5", config), RESERVE_MODEL);
  assert.equal(reserveModelFor(undefined, config), RESERVE_MODEL);
});

test("отказ поставщика отличается от дефекта запроса", () => {
  assert.equal(refusalOf(401), "closed");
  assert.equal(refusalOf(402), "closed");
  assert.equal(refusalOf(403), "closed");
  assert.equal(refusalOf(400, "Your credit balance is too low"), "closed");
  assert.equal(refusalOf(400, '{"error":{"type":"organization_on_hold"}}'), "closed");
  assert.equal(refusalOf(400, "This organization has been disabled."), "closed");
  // Наш промах с параметрами — не повод звать вторую модель.
  assert.equal(refusalOf(400, "max_tokens: field required"), null);
  assert.equal(refusalOf(404), null);
  assert.equal(refusalOf(429, "rate limit"), "busy");
  assert.equal(refusalOf(429, "You exceeded your current quota (insufficient_quota)"), "closed");
  assert.equal(refusalOf(500), "busy");
  assert.equal(refusalOf(529), "busy");
});

test("запрос для GPT-5: max_completion_tokens, без temperature и stop, без рассуждения, без хранения", () => {
  const request = toReserveRequest(
    {
      model: "claude-opus-5-5",
      max_tokens: 700,
      temperature: 0.3,
      stop_sequences: ["</x>"],
      system: [{ type: "text", text: "Ты менеджер", cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: "Привет" }],
      tools: [{ name: "qualify_lead", description: "d", input_schema: { type: "object", properties: {} } }],
      tool_choice: { type: "tool", name: "qualify_lead" },
    },
    "gpt-5.4",
  );
  assert.equal(request.max_completion_tokens, 700);
  assert.equal("max_tokens" in request, false);
  assert.equal("temperature" in request, false);
  assert.equal("stop" in request, false);
  assert.equal(request.reasoning_effort, "none");
  assert.equal(request.store, false);
  assert.deepEqual(request.tool_choice, { type: "function", function: { name: "qualify_lead" } });
  assert.deepEqual((request.messages as unknown[])[0], { role: "system", content: "Ты менеджер" });
});

test("картинка уходит в OpenAI частью сообщения, а не теряется", () => {
  const [message] = toOpenAiMessages(undefined, [
    {
      role: "user",
      content: [
        { type: "text", text: "Что на обложке?" },
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } },
      ],
    },
  ]);
  assert.deepEqual(message, {
    role: "user",
    content: [
      { type: "text", text: "Что на обложке?" },
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } },
    ],
  });
});

test("расход OpenAI: чтение кэша отдельно от входа, модель — та, что ответила", async () => {
  const message = fromOpenAiResponse(JSON.parse(await openAiCompletion("ok").text()), "gpt-5.4");
  assert.equal(message.model, "gpt-5.4-2026-03-05");
  assert.deepEqual(message.usage, {
    input_tokens: 100,
    output_tokens: 30,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 20,
  });
});

test("SDK Anthropic получает ответ OpenAI как ответ Claude — и с инструментом, и потоком", async () => {
  const sent: Array<{ url: string; body: Record<string, unknown>; auth: string | null }> = [];
  const fake = async (url: string, init?: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init?.body)), auth: new Headers(init?.headers).get("authorization") });
    return openAiCompletion(null, {
      tool_calls: [{ id: "call_1", type: "function", function: { name: "qualify_lead", arguments: '{"name":"Аня"}' } }],
    });
  };
  const client = new Anthropic({ apiKey: "unused", fetch: openAiFetch(config, fake), maxRetries: 0 });
  const result = await client.messages.create({
    model: "claude-haiku-5-5",
    max_tokens: 300,
    messages: [{ role: "user", content: "Меня зовут Аня" }],
    tools: [{ name: "qualify_lead", description: "d", input_schema: { type: "object", properties: {} } }],
    tool_choice: { type: "tool", name: "qualify_lead" },
  });
  assert.equal(sent[0].url, "https://api.openai.com/v1/chat/completions");
  assert.equal(sent[0].auth, "Bearer sk-test");
  assert.equal(sent[0].body.model, "gpt-5.4-mini");
  assert.equal(result.stop_reason, "tool_use");
  const call = result.content.find((b) => b.type === "tool_use");
  assert.deepEqual(call && "input" in call ? call.input : null, { name: "Аня" });

  // Чат на сайте зовёт messages.stream — текст приходит сразу весь.
  const streaming = new Anthropic({
    apiKey: "unused",
    fetch: openAiFetch(config, async () => openAiCompletion("Здравствуйте!")),
    maxRetries: 0,
  });
  const stream = streaming.messages.stream({ model: "claude-opus-5-5", max_tokens: 300, messages: [{ role: "user", content: "Привет" }] });
  const final = await stream.finalMessage();
  assert.equal(final.content[0].type === "text" ? final.content[0].text : "", "Здравствуйте!");
});

test("модель без «рассуждение выключено» — повтор без него, один раз", async () => {
  const bodies: Record<string, unknown>[] = [];
  const fake = async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    bodies.push(body);
    if ("reasoning_effort" in body) return new Response('{"error":{"message":"Unsupported value: reasoning_effort"}}', { status: 400 });
    return openAiCompletion("ok");
  };
  const response = await openAiFetch(config, fake)("https://api.anthropic.com/v1/messages", {
    method: "POST",
    body: JSON.stringify({ model: "claude-opus-5-5", max_tokens: 50, messages: [{ role: "user", content: "x" }] }),
  });
  assert.equal(response.status, 200);
  assert.equal(bodies.length, 2);
  assert.equal("reasoning_effort" in bodies[1], false);
});

type Call = Provider;

function harness(start = 1_000_000) {
  let clock = start;
  const calls: Call[] = [];
  const switches: Array<{ to: Provider; why: unknown }> = [];
  const reserve = createReserve({ now: () => clock, onSwitch: (to, why) => void switches.push({ to, why }) });
  const answers: Record<Provider, () => Promise<Response>> = {
    claude: async () => claudeMessage("claude"),
    openai: async () => claudeMessage("openai", "gpt-5.4"),
  };
  const roads = {
    claude: async () => {
      calls.push("claude");
      return answers.claude();
    },
    openai: async () => {
      calls.push("openai");
      return answers.openai();
    },
  };
  const ask = async (main: Provider = "claude") => {
    const response = await reserve.fetcher(main, roads)("https://api.anthropic.com/v1/messages", { method: "POST", body: "{}" });
    const body = (await response.json()) as { content?: Array<{ text: string }> };
    return { status: response.status, text: body.content?.[0]?.text ?? null };
  };
  return { reserve, calls, switches, answers, ask, tick: (ms: number) => void (clock += ms) };
}

test("Claude работает — OpenAI не зовётся вовсе", async () => {
  const h = harness();
  assert.deepEqual(await h.ask(), { status: 200, text: "claude" });
  assert.deepEqual(h.calls, ["claude"]);
  assert.equal(h.reserve.state().first, "claude");
});

test("Anthropic отключил организацию — отвечает OpenAI и дальше 15 минут сразу он, потом снова пробуем Claude", async () => {
  const h = harness();
  h.answers.claude = async () => anthropicErr(400, "organization_on_hold: This organization has been disabled.");
  assert.deepEqual(await h.ask(), { status: 200, text: "openai" });
  assert.deepEqual(h.calls, ["claude", "openai"]);
  assert.equal(h.switches.at(-1)?.to, "openai");
  assert.equal(h.switches.at(-1)?.why, "closed");
  assert.equal(h.reserve.state().first, "openai");

  // Следующие запросы не тратят время на заведомый отказ.
  h.calls.length = 0;
  await h.ask();
  assert.deepEqual(h.calls, ["openai"]);

  // Прошло 15 минут, Claude ожил — вернулись, владелец узнал.
  h.tick(CLOSED_MS + 1);
  h.answers.claude = async () => claudeMessage("claude");
  h.calls.length = 0;
  assert.deepEqual(await h.ask(), { status: 200, text: "claude" });
  assert.deepEqual(h.calls, ["claude"]);
  assert.equal(h.switches.at(-1)?.to, "claude");
  assert.equal(h.reserve.state().first, "claude");
});

test("Claude перегружен или сеть оборвалась — запасная ненадолго", async () => {
  const h = harness();
  h.answers.claude = async () => anthropicErr(529, "Overloaded");
  assert.equal((await h.ask()).text, "openai");
  assert.equal(h.reserve.state().why, "busy");
  h.tick(BUSY_MS + 1);
  assert.equal(h.reserve.state().first, "claude");

  h.answers.claude = async () => {
    throw new TypeError("fetch failed");
  };
  assert.equal((await h.ask()).text, "openai");
  assert.equal(h.reserve.state().why, "network");
});

test("дефект запроса (400 о параметрах) — не повод платить второй модели", async () => {
  const h = harness();
  h.answers.claude = async () => anthropicErr(400, "messages: field required");
  assert.equal((await h.ask()).status, 400);
  assert.deepEqual(h.calls, ["claude"]);
});

test("обе отказали — честный ответ основной, а запасная после её отказа снова пробует основную", async () => {
  const h = harness();
  h.answers.claude = async () => anthropicErr(403, "forbidden");
  h.answers.openai = async () => anthropicErr(401, "bad key");
  assert.equal((await h.ask()).status, 403);

  // Пока основная «закрыта», первой идёт запасная, а если отказала и она —
  // всё равно спросим Claude: вдруг уже ожил.
  h.calls.length = 0;
  h.answers.claude = async () => claudeMessage("claude");
  assert.equal((await h.ask()).text, "claude");
  assert.deepEqual(h.calls, ["openai", "claude"]);
});

test("LLM_MAIN=openai: основная OpenAI, Claude — запасная", async () => {
  const h = harness();
  assert.equal((await h.ask("openai")).text, "openai");
  h.answers.openai = async () => anthropicErr(429, "You exceeded your current quota (insufficient_quota)");
  assert.equal((await h.ask("openai")).text, "claude");
  assert.equal(h.reserve.state().first, "claude");
});

test("закрытое посетителем окно чата не уводит на запасную", async () => {
  const h = harness();
  const controller = new AbortController();
  controller.abort();
  h.answers.claude = async () => {
    throw new TypeError("aborted");
  };
  await assert.rejects(
    h.reserve.fetcher("claude", {
      claude: () => h.answers.claude(),
      openai: () => h.answers.openai(),
    })("https://api.anthropic.com/v1/messages", { method: "POST", body: "{}", signal: controller.signal }),
  );
  assert.equal(h.reserve.state().first, "claude");
});

test("общая дорога зовёт запасную, а /api/health показывает, кто отвечает", () => {
  const road = read("lib/model-road.ts");
  assert.match(road, /reserve\.fetcher\(config\.main, \{ claude, openai \}\)/);
  assert.match(road, /metered\(openAiFetch\(config\), "openai"\)/);
  assert.match(read("app/api/health/route.ts"), /body\.provider = currentProvider\(\)/);
});

test("ключ OpenAI из «Настроек»: формат, ответ OpenAI словом", async () => {
  assert.equal(parseOpenAiKey("  sk-proj-" + "a".repeat(40) + "  "), "sk-proj-" + "a".repeat(40));
  assert.equal(parseOpenAiKey("sk-short"), null);
  assert.equal(parseOpenAiKey("ghp_" + "a".repeat(40)), null);
  assert.equal(parseOpenAiKey("sk-" + "a".repeat(30) + " lol"), null);
  assert.equal(parseMain("OpenAI"), "openai");
  assert.equal(parseMain("что-то"), "claude");
  assert.equal(openAiVerdict(200), "ok");
  assert.equal(openAiVerdict(401), "key");
  assert.equal(openAiVerdict(429, '{"error":{"code":"insufficient_quota"}}'), "money");
  assert.equal(openAiVerdict(503), "down");

  let seen: { url: string; auth: string | null } | null = null;
  const verdict = await checkOpenAiKey("sk-test", async (url, init) => {
    seen = { url, auth: new Headers(init.headers).get("authorization") };
    return new Response("{}", { status: 200 });
  });
  assert.equal(verdict, "ok");
  assert.deepEqual(seen, { url: "https://api.openai.com/v1/models", auth: "Bearer sk-test" });
  assert.equal(
    await checkOpenAiKey("sk-test", async () => {
      throw new TypeError("fetch failed");
    }),
    "down",
  );
});

test("«Запасная модель» — только владельцу, ключ в хранилище только после ответа OpenAI", () => {
  const actions = read("app/admin/settings/actions.ts");
  const save = actions.slice(actions.indexOf("export async function saveReserveKey"), actions.indexOf("export async function recheckReserveKey"));
  assert.match(save, /requireRole\("admin"\)/);
  assert.ok(save.indexOf("checkOpenAiKey(key)") < save.indexOf("saveAppSecret(OPENAI_KEY, key)"), "сначала проверка, потом запись");
  assert.match(save, /forgetReserveConfig\(\)/);
  assert.doesNotMatch(save, /meta: \{[^}]*\bkey\b\s*[,}]/, "в журнал — имена секретов, не значение");
  const page = read("app/admin/settings/page.tsx");
  assert.match(page, /staff\.role === "admin" \? await reserveKeyState\(\)/);
  assert.doesNotMatch(read("components/admin/reserve-key.tsx"), /defaultValue|value=\{state/);
});
