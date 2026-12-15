import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import Anthropic from "@anthropic-ai/sdk";

import { openAiFetch } from "@/lib/llm/reserve";
import {
  CHAIN_BUSY_MS,
  CHAIN_CLOSED_MS,
  CHAIN_ORDER,
  SEO_SITES,
  createSeoChain,
  seoChainOn,
  seoOpenAiConfig,
  type ChainStep,
} from "@/lib/llm/seo-chain";
import { keywordResearch, REGION_BY_LOCALE, type SourceResult } from "@/lib/seo/keywords";
import { ENOUGH_RELATED, firecrawlSerp, serpPhrases } from "@/lib/seo/serp";

const read = (p: string) => readFileSync(p, "utf8");

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const ok = (text: string) =>
  new Response(
    JSON.stringify({ id: "m", type: "message", role: "assistant", model: "x", content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ type: "error", error: { type: "x", message } }), { status, headers: { "content-type": "application/json" } });

function roads(answers: Partial<Record<ChainStep, () => Response | Promise<Response>>>) {
  const calls: ChainStep[] = [];
  const steps: Partial<Record<ChainStep, Fetch>> = {};
  for (const step of CHAIN_ORDER) {
    const answer = answers[step];
    if (answer) steps[step] = async () => (calls.push(step), answer());
  }
  return { calls, steps };
}

const URL_ = "https://api.anthropic.com/v1/messages";

test("цепочка статей: порядок Anthropic → OpenAI → ProxyAPI", () => {
  assert.deepEqual([...CHAIN_ORDER], ["anthropic", "openai", "proxyapi"]);
});

test("цепочка статей: Anthropic отвечает — дальше не идём", async () => {
  const chain = createSeoChain({ log: () => {} });
  const { calls, steps } = roads({ anthropic: () => ok("a"), openai: () => ok("o"), proxyapi: () => ok("p") });
  const response = await chain.fetcher(steps)(URL_, { method: "POST", body: "{}" });
  assert.equal(response.status, 200);
  assert.deepEqual(calls, ["anthropic"]);
  assert.equal(chain.state().last, "anthropic");
});

test("цепочка статей: Anthropic отключил организацию — OpenAI, 15 минут без Anthropic", async () => {
  let now = 1_000_000;
  const chain = createSeoChain({ now: () => now, log: () => {} });
  const { calls, steps } = roads({
    anthropic: () => fail(400, "This organization has been disabled."),
    openai: () => ok("o"),
    proxyapi: () => ok("p"),
  });
  const fetcher = chain.fetcher(steps);
  assert.equal((await fetcher(URL_, {})).status, 200);
  assert.deepEqual(calls, ["anthropic", "openai"]);
  assert.equal(chain.state().skip.anthropic, now + CHAIN_CLOSED_MS);

  calls.length = 0;
  await fetcher(URL_, {});
  assert.deepEqual(calls, ["openai"], "закрытый Anthropic пропускается");

  now += CHAIN_CLOSED_MS + 1;
  calls.length = 0;
  await fetcher(URL_, {});
  assert.deepEqual(calls, ["anthropic", "openai"], "через 15 минут Anthropic снова пробуется первым");
});

test("цепочка статей: Anthropic и OpenAI отказали — ProxyAPI", async () => {
  const chain = createSeoChain({ log: () => {} });
  const { calls, steps } = roads({
    anthropic: () => fail(403, "forbidden"),
    openai: () => fail(429, "You exceeded your current quota: insufficient_quota"),
    proxyapi: () => ok("p"),
  });
  const response = await chain.fetcher(steps)(URL_, {});
  assert.equal(response.status, 200);
  assert.deepEqual(calls, ["anthropic", "openai", "proxyapi"]);
  assert.equal(chain.state().last, "proxyapi");
});

test("цепочка статей: занят (529) и обрыв сети — дальше, на 2 минуты", async () => {
  const now = 5_000;
  const chain = createSeoChain({ now: () => now, log: () => {} });
  const { calls, steps } = roads({
    anthropic: () => fail(529, "overloaded"),
    openai: () => Promise.reject(new TypeError("fetch failed")),
    proxyapi: () => ok("p"),
  });
  assert.equal((await chain.fetcher(steps)(URL_, {})).status, 200);
  assert.deepEqual(calls, ["anthropic", "openai", "proxyapi"]);
  assert.equal(chain.state().skip.anthropic, now + CHAIN_BUSY_MS);
  assert.equal(chain.state().skip.openai, now + CHAIN_BUSY_MS);
});

test("цепочка статей: ошибка запроса (400 о параметрах) дальше не идёт", async () => {
  const chain = createSeoChain({ log: () => {} });
  const { calls, steps } = roads({ anthropic: () => fail(400, "max_tokens: too large"), openai: () => ok("o") });
  assert.equal((await chain.fetcher(steps)(URL_, {})).status, 400);
  assert.deepEqual(calls, ["anthropic"]);
});

test("цепочка статей: все отказали — ответ последнего; нет ключа OpenAI — шаг пропущен", async () => {
  const chain = createSeoChain({ log: () => {} });
  const { calls, steps } = roads({ anthropic: () => fail(401, "bad key"), proxyapi: () => fail(402, "no money") });
  const response = await chain.fetcher(steps)(URL_, {});
  assert.equal(response.status, 402);
  assert.deepEqual(calls, ["anthropic", "proxyapi"]);
});

test("цепочка статей: оборванный вызывающим запрос не переключает", async () => {
  const chain = createSeoChain({ log: () => {} });
  const controller = new AbortController();
  controller.abort();
  const { calls, steps } = roads({ anthropic: () => Promise.reject(new TypeError("aborted")), openai: () => ok("o") });
  await assert.rejects(chain.fetcher(steps)(URL_, { signal: controller.signal }));
  assert.deepEqual(calls, ["anthropic"]);
});

test("цепочка статей: SDK Anthropic доходит до OpenAI переводом, когда Anthropic закрыт", async () => {
  const chain = createSeoChain({ log: () => {} });
  const seen: string[] = [];
  const openai = openAiFetch({ apiKey: "k", main: "claude", strong: "gpt-5.4", fast: "gpt-5.4-mini" }, async (url, init) => {
    seen.push(url);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, "gpt-5.4-mini");
    return new Response(
      JSON.stringify({ id: "c", model: "gpt-5.4-mini", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "Статья" } }], usage: { prompt_tokens: 3, completion_tokens: 2 } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  });
  const client = new Anthropic({
    apiKey: "unused",
    maxRetries: 0,
    fetch: chain.fetcher({ anthropic: async () => fail(400, "This organization has been disabled."), openai }),
  });
  const message = await client.messages.create({ model: "claude-haiku-5-5", max_tokens: 50, messages: [{ role: "user", content: "Тема" }] });
  assert.equal(message.content[0].type === "text" ? message.content[0].text : "", "Статья");
  assert.deepEqual(seen, ["https://api.openai.com/v1/chat/completions"]);
});

test("цепочка статей: только узлы статей, выключатели SEO_CHAIN и SEO_OPENAI", async () => {
  const secrets = (map: Record<string, string>) => async (name: string) => map[name] ?? null;
  for (const site of ["marketing-article", "razbor-article", "razbor-foreign", "razbor-tender", "outside-post"]) {
    assert.ok(SEO_SITES.has(site), site);
    assert.equal(await seoChainOn(site, secrets({})), true);
  }
  assert.equal(await seoChainOn("qualify-chat", secrets({})), false, "чат с клиентом — не статья");
  assert.equal(await seoChainOn("marketing-article", secrets({ SEO_CHAIN: "off" })), false);
  assert.equal(await seoOpenAiConfig(secrets({})), null, "нет ключа — нет шага");
  assert.equal(await seoOpenAiConfig(secrets({ OPENAI_API_KEY: "k", SEO_OPENAI: "off" })), null);
  assert.deepEqual(await seoOpenAiConfig(secrets({ OPENAI_API_KEY: "k" })), { apiKey: "k", main: "claude", strong: "gpt-5.4", fast: "gpt-5.4-mini" });
});

test("цепочка статей: подключена в дороге к модели до общей дороги и в /api/health", () => {
  const road = read("lib/model-road.ts");
  const chainAt = road.indexOf("if (await seoChainOn(site, appSecret))");
  assert.ok(chainAt > 0 && chainAt < road.indexOf("const claude = softToolChoice(metered(shared.modelFetch))"));
  assert.match(read("app/api/health/route.ts"), /body\.seo = currentSeoChain\(\)/);
});

/* ── Firecrawl — третий источник запросов ── */

test("Firecrawl: заголовки выдачи — фразами без имени сайта", () => {
  assert.deepEqual(
    serpPhrases("создание сайтов", [
      "Создание сайтов под ключ в Москве | Студия X",
      "Создание сайтов — vc.ru",
      "создание сайтов",
      "Сайт",
      "«Сколько стоит сайт в 2026 году» - Habr",
      "Как продвинуть стоматологию в интернете…",
    ]),
    ["Создание сайтов под ключ в Москве", "Сколько стоит сайт в 2026 году", "Как продвинуть стоматологию в интернете"],
  );
});

test("Firecrawl: страна — по языку статьи, расход пишется, без ключа и лимита — пропуск", async () => {
  let sent: Record<string, unknown> = {};
  const recorded: number[] = [];
  const result = await firecrawlSerp("web design agency", REGION_BY_LOCALE.en, {
    key: async () => "fc",
    budget: async () => 10,
    record: async (credits) => void recorded.push(credits),
    fetchImpl: async (_url, init) => {
      sent = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ success: true, creditsUsed: 2, data: { web: [{ title: "Best Web Design Agency in New York | Acme" }] } }), { status: 200 });
    },
  });
  assert.equal(sent.country, "US");
  assert.equal(sent.location, "United States");
  assert.deepEqual(result, { ok: true, phrases: [{ phrase: "Best Web Design Agency in New York", value: 0 }] });
  assert.deepEqual(recorded, [2]);

  assert.equal((await firecrawlSerp("q w", REGION_BY_LOCALE.ru, { key: async () => null })).ok, false);
  const spent = await firecrawlSerp("q w", REGION_BY_LOCALE.ru, { key: async () => "fc", budget: async () => 1 });
  assert.deepEqual(spent, { ok: false, reason: "Firecrawl: дневной лимит кредитов выбран" });
});

test("сбор запросов: Firecrawl — третьим и только когда первых мало", async () => {
  const asked: string[] = [];
  const serp = async (query: string): Promise<SourceResult> => {
    asked.push(query);
    return { ok: true, phrases: [{ phrase: "Website design company near me", value: 0 }] };
  };
  // Вордстата в en нет, Trends и планировщик здесь не настроены — первых мало.
  const rare = async (): Promise<SourceResult> => ({ ok: false, reason: "запрос редкий — Trends данных не даёт" });
  const research = await keywordResearch("web design agency", { wordstat: null, trends: "US" }, { serp, trends: rare });
  assert.deepEqual(asked, ["web design agency"]);
  assert.equal(research.firecrawl?.ok, true);
  assert.ok(research.related.includes("Website design company near me"));
  assert.ok(ENOUGH_RELATED >= 3);

  // Trends дал достаточно — Firecrawl не зовём, кредиты целы.
  asked.length = 0;
  const many = async (): Promise<SourceResult> => ({ ok: true, phrases: ["a b", "c d", "e f", "g h", "i j", "k l"].map((phrase) => ({ phrase, value: 10 })) });
  const full = await keywordResearch("web design agency", { wordstat: null, trends: "US" }, { serp, trends: many });
  assert.deepEqual(asked, []);
  assert.equal(full.firecrawl?.ok, false);
  const kw = read("lib/seo/keywords.ts");
  assert.ok(kw.indexOf("related.length >= ENOUGH_RELATED") < kw.indexOf("firecrawlSerp)(query, region)"));
});

test("планировщик Google — лесенкой: длинная фраза молчит, короче — числа", async () => {
  // 28.11–14.12.2026 на фразы статей («продвижение кофейни в Яндексе»)
  // планировщик отвечал «поисков нет», хотя кабинет работал.
  const asked: string[] = [];
  const planner = async (q: string): Promise<SourceResult> => {
    asked.push(q);
    return q.split(" ").length > 2
      ? { ok: false, reason: "в планировщике по этой стране поисков нет" }
      : { ok: true, phrases: [{ phrase: "продвижение кофейни", value: 40 }] };
  };
  const rare = async (): Promise<SourceResult> => ({ ok: false, reason: "запрос редкий — Trends данных не даёт" });
  const serp = async (): Promise<SourceResult> => ({ ok: false, reason: "нет" });
  const r = await keywordResearch("продвижение кофейни в Яндексе", { wordstat: null, trends: "RU", geo: 2860 }, { planner, trends: rare, serp });
  assert.deepEqual(asked, ["продвижение кофейни в Яндексе", "продвижение кофейни Яндексе", "продвижение кофейни"]);
  assert.equal(r.planner?.ok, true);
  assert.equal((r.planner as { asked?: string }).asked, "продвижение кофейни");

  // Сбой (не «поисков нет») — шире не спрашиваем.
  asked.length = 0;
  const down = async (q: string): Promise<SourceResult> => (asked.push(q), { ok: false, reason: "Google не принял вход" });
  await keywordResearch("продвижение кофейни в Яндексе", { wordstat: null, trends: "RU", geo: 2860 }, { planner: down, trends: rare, serp });
  assert.deepEqual(asked, ["продвижение кофейни в Яндексе"]);
});
