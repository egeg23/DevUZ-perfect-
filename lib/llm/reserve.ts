import { websiteOpenAiMessage, websiteOpenAiRequest } from "@/lib/qualify/openai-website-contract";
import { appSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";

import { anthropicError, fromOpenAiResponse, sseFromMessage, toOpenAiRequest } from "@/lib/llm/openai-compat";

/**
 * Две модели про запас: Claude и OpenAI.
 *
 * Задание владельца 11.12.2026: «сделать чтобы 2 нейросети могли
 * сосуществовать вместе, так сказать про запаса». Повод — Anthropic может
 * отключить организацию (`organization_on_hold`): тогда молчит всё, что
 * зовёт модель, — чат на сайте, бот, касания, разборы, скаут. Один
 * поставщик — одна точка отказа, как прокси в сентябре (lib/model-road.ts).
 *
 * Как устроено. Весь код зовёт модель через `anthropic(site)` — SDK
 * Anthropic. Запрос уходит основной модели; она не может ответить —
 * тот же запрос переводится в /chat/completions OpenAI (тот же перевод,
 * что у Qwen, lib/llm/openai-compat.ts), ответ — снова в виде ответа
 * Claude. Вызывающему коду менять нечего.
 *
 * Когда идём к запасной:
 * - основная «закрыта» — ключ не принят, кончились деньги, организация
 *   отключена (401, 402, 403, 400 с текстом о балансе или организации):
 *   повтор не поможет, и следующие `CLOSED_MS` ходим сразу к запасной;
 * - основная «занята» — 429, 5xx, 529, обрыв сети: этот запрос — к
 *   запасной, и следующие `BUSY_MS` тоже, чтобы не ждать каждый раз;
 * - потом следующий запрос снова пробует основную: ответила — вернулись.
 * Обычная ошибка запроса (400 о параметрах) — дефект, а не отказ
 * поставщика: запасная его не исправит, а деньги спишет.
 *
 * Запасная тоже не ответила — отдаём ответ основной как есть: узлы и так
 * умеют говорить «модель недоступна» (lib/model-trouble.ts).
 *
 * О каждом переходе на запасную и возврате владелец узнаёт одним
 * сообщением: сайт, бот и скаут — разные процессы, что объявлено, помнит
 * база (`stats_snapshots` «model_provider»).
 *
 * Настройка — хранилище секретов или .env (`appSecret`), без выкатки:
 * - Локальные LLM_RESERVE=on, LLM_RESERVE_RUNTIME_APPROVED=1,
 *   LLM_RESERVE_DATA_APPROVED=1 и точный список LLM_RESERVE_SITES обязательны.
 *   Не задавать до проверки поддерживаемого runtime, прямого egress и данных.
 * - `OPENAI_API_KEY` — ключ OpenAI; одного ключа недостаточно;
 * - `LLM_RESERVE=off` — выключить запасную;
 * - `LLM_MAIN=openai` — поменять местами: основная OpenAI, запасная Claude
 *   (если Anthropic отключил организацию надолго — не тратить время на
 *   заведомый отказ);
 * - `LLM_RESERVE_MODEL` — вместо Opus и Sonnet, по умолчанию gpt-5.4;
 * - `LLM_RESERVE_MODEL_FAST` — вместо Haiku, по умолчанию gpt-5.4-mini.
 *
 * Чего у запасной нет: кэша промпта Claude, ответа по словам в чате (текст
 * приходит сразу весь), серверных инструментов (веб-поиск). Данные те же,
 * что уходили Claude: поставщик ИИ в США, как и сказано в политике.
 */

export type Provider = "claude" | "openai";

export const RESERVE_MODEL = "gpt-5.4";
export const RESERVE_MODEL_FAST = "gpt-5.4-mini";

/** Сколько ходим сразу к запасной, если основная закрыта (ключ, деньги, организация). */
export const CLOSED_MS = 15 * 60_000;
/** …и если основная занята или не отвечает. */
export const BUSY_MS = 2 * 60_000;

export type ReserveConfig = {
  apiKey: string;
  main: Provider;
  strong: string;
  fast: string;
};

type Secret = (name: string) => Promise<string | null>;

/** Local process approval is never inherited from the shared database/Vault.
 * Approval is not region detection; deployment must independently verify the runtime.
 * A configured proxy blocks this route until direct egress is established.
 */
export function reserveRuntimeApproved(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return env.LLM_RESERVE === "on" && env.LLM_RESERVE_RUNTIME_APPROVED === "1" &&
    env.LLM_RESERVE_DATA_APPROVED === "1" &&
    !["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"].some(k => Boolean(env[k]?.trim()));
}

export function reserveSiteApproved(site: string, env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  // CallHelper checks each connection separately in apiStoreFor.
  return site !== "callhelper" && reserveRuntimeApproved(env) && Boolean(site) &&
    (env.LLM_RESERVE_SITES ?? "").split(",").map(s => s.trim()).includes(site);
}

/** Missing approvals or key: keep the existing Claude path. */
export async function reserveConfig(secret: Secret = appSecret, env: Readonly<Record<string, string | undefined>> = process.env): Promise<ReserveConfig | null> {
  if (!reserveRuntimeApproved(env)) return null;
  const [apiKey, off, main, strong, fast] = await Promise.all(
    ["OPENAI_API_KEY", "LLM_RESERVE", "LLM_MAIN", "LLM_RESERVE_MODEL", "LLM_RESERVE_MODEL_FAST"].map((name) =>
      secret(name).catch(() => null),
    ),
  );
  if (!apiKey || off?.trim().toLowerCase() === "off") return null;
  return {
    apiKey,
    main: main?.trim().toLowerCase() === "openai" ? "openai" : "claude",
    strong: strong?.trim() || RESERVE_MODEL,
    fast: fast?.trim() || RESERVE_MODEL_FAST,
  };
}

/** Какая модель OpenAI отвечает вместо этой модели Claude. */
export function reserveModelFor(claudeModel: unknown, config: Pick<ReserveConfig, "strong" | "fast">): string {
  return typeof claudeModel === "string" && /haiku/i.test(claudeModel) ? config.fast : config.strong;
}

type Json = Record<string, unknown>;

/**
 * Тело Anthropic → тело /chat/completions для моделей GPT-5.
 *
 * GPT-5 не принимает `max_tokens` (только `max_completion_tokens`), а
 * `temperature` и `stop` — только по умолчанию. Рассуждение выключено:
 * наши лимиты токенов рассчитаны на ответ без него, иначе рассуждение
 * съедало бы бюджет и ответ приходил бы пустым.
 */
export function toReserveRequest(body: Json, model: string): Json {
  const request = toOpenAiRequest(body, model);
  const { max_tokens: maxTokens, temperature: _t, stop: _s, ...rest } = request;
  void _t;
  void _s;
  return { ...rest, max_completion_tokens: maxTokens, reasoning_effort: "none", store: false };
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/**
 * fetch для SDK Anthropic, который ходит в OpenAI. Переводится только
 * `POST /v1/messages`; подсчёт токенов и пакеты у запасной не бывают.
 */
export function openAiFetch(config: ReserveConfig, fetchImpl: FetchLike = (url, init) => fetch(url, init)) {
  return async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!/\/v1\/messages$/.test(new URL(url).pathname) || (init.method ?? "GET").toUpperCase() !== "POST") {
      return json(anthropicError(404, "у запасной модели есть только /v1/messages"), 404);
    }
    const body = JSON.parse(typeof init.body === "string" ? init.body : "{}") as Json;
    const model = reserveModelFor(body.model, config);
    const send = (request: Json) =>
      fetchImpl("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        redirect: "error",
        headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify(request),
        signal: init.signal,
      });
    // Квалификация на сайте, в боте и касаниях сохраняет строгую схему
    // первой линии. Любые неполные аргументы отбрасываем до записи в CRM.
    const tool = Array.isArray(body.tools) && body.tools.length === 1 ? body.tools[0] : null;
    const qualification = tool?.name === "qualify_lead" && tool.strict === true;
    let request: Json = qualification
      ? { ...websiteOpenAiRequest(body, model), reasoning_effort: "none", store: false }
      : toReserveRequest(body, model);
    let response = await send(request);
    // Модель, которая не знает «рассуждение выключено», — без него, один раз.
    if (response.status === 400) {
      const detail = await response.clone().text().catch(() => "");
      if (/reasoning/i.test(detail)) {
        const { reasoning_effort: _r, ...plain } = request;
        void _r;
        request = plain;
        response = await send(request);
      }
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return json(anthropicError(response.status, detail), response.status);
    }
    const result = (await response.json()) as Json;
    const message = qualification ? websiteOpenAiMessage(result, model) : fromOpenAiResponse(result, model);
    if (body.stream) {
      return new Response(sseFromMessage(message), { status: 200, headers: { "content-type": "text/event-stream" } });
    }
    return json(message, 200);
  };
}

/** Почему ушли от основной: закрыта надолго или занята ненадолго. */
export type Refusal = "closed" | "busy";

const CLOSED_TEXT = /credit balance|billing|insufficient (funds|credit|_quota)|out of credit|organization_on_hold|organization has been disabled|quota/i;

/**
 * Ответ основной — отказ поставщика, а не ответ модели? Текст ошибки
 * нужен только для 400 (наш промах с параметрами приходит тем же кодом).
 */
export function refusalOf(status: number, text = ""): Refusal | null {
  if (status === 401 || status === 402 || status === 403) return "closed";
  if (status === 400 && CLOSED_TEXT.test(text)) return "closed";
  // У OpenAI «кончились деньги» — 429 insufficient_quota.
  if (status === 429) return CLOSED_TEXT.test(text) ? "closed" : "busy";
  if (status === 408 || status >= 500) return "busy";
  return null;
}

async function refusalOfResponse(response: Response): Promise<Refusal | null> {
  if (response.ok) return null;
  const needsText = response.status === 400 || response.status === 429;
  const text = needsText ? await response.clone().text().catch(() => "") : "";
  return refusalOf(response.status, text);
}

export type ReserveState = {
  /** Кто сейчас отвечает первым. */
  first: Provider;
  /** До какого времени первой идёт запасная (0 — основная). */
  until: number;
  /** Почему ушли на запасную. */
  why: Refusal | "network" | null;
};

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

type Deps = {
  initialMain?: Provider;
  now?: () => number;
  onSwitch?: (to: Provider, why: ReserveState["why"], main: Provider) => void | Promise<void>;
};

/**
 * Две модели одним fetch. `claude` и `openai` — дороги к каждой; какая
 * основная, решает настройка при каждом вызове (без выкатки).
 */
export function createReserve(deps: Deps = {}) {
  const now = deps.now ?? Date.now;
  const onSwitch = deps.onSwitch ?? announceProvider;
  let until = 0;
  let why: ReserveState["why"] = null;
  let answered: Provider | null = null;
  let lastMain: Provider = deps.initialMain ?? "claude";

  function arrive(provider: Provider, main: Provider) {
    const changed = answered !== null && answered !== provider;
    // Первый ответ процесса — тоже повод сверить с объявленным: перезапуск
    // на запасной иначе прошёл бы молча.
    if (changed || answered === null) {
      Promise.resolve(onSwitch(provider, provider === main ? null : why, main)).catch((error) =>
        console.error("llm-reserve:", error),
      );
    }
    answered = provider;
  }

  function order(main: Provider): Provider[] {
    const other: Provider = main === "claude" ? "openai" : "claude";
    return now() < until ? [other, main] : [main, other];
  }

  function fetcher(main: Provider, roads: Record<Provider, Fetch>): Fetch {
    if (lastMain !== main) {
      until = 0;
      why = null;
    }
    lastMain = main;
    return async (input, init = {}) => {
      const plan = order(main);
      let first: Response | null = null;
      let firstError: unknown = null;
      for (const provider of plan) {
        try {
          const response = await roads[provider](input, init);
          const refusal = await refusalOfResponse(response);
          if (!refusal) {
            if (first) void first.body?.cancel().catch(() => undefined);
            if (provider === main) {
              until = 0;
              why = null;
            }
            arrive(provider, main);
            return response;
          }
          if (provider === main) {
            until = now() + (refusal === "closed" ? CLOSED_MS : BUSY_MS);
            why = refusal;
            console.error(`llm-reserve: ${main} отказал (${response.status}) — пробую запасную`);
          }
          if (!first) first = response;
          else void response.body?.cancel().catch(() => undefined);
        } catch (error) {
          // Вызывающий сам оборвал запрос — не повод звать вторую модель.
          if (init.signal?.aborted) throw error;
          if (!(error instanceof TypeError)) throw error;
          if (provider === main) {
            until = now() + BUSY_MS;
            why = "network";
            console.error(`llm-reserve: ${main} не ответил —`, error.message);
          }
          if (!first && firstError === null) firstError = error;
        }
      }
      // Обе отказали — честный ответ той, что спросили первой.
      if (first) return first;
      throw firstError;
    };
  }

  return {
    fetcher,
    state: (): ReserveState => {
      const main = lastMain;
      const other: Provider = main === "claude" ? "openai" : "claude";
      return { first: now() < until ? other : main, until: now() < until ? until : 0, why: now() < until ? why : null };
    },
  };
}

const ANNOUNCED = "model_provider";

/** Сказать владельцу о переходе на запасную модель или возврате — один раз на переход. */
async function announceProvider(to: Provider, why: ReserveState["why"], main: Provider): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const { data } = await db.from("stats_snapshots").select("payload").eq("key", ANNOUNCED).maybeSingle();
  const before = (data?.payload as { provider?: Provider } | null)?.provider ?? main;
  if (before === to) return;
  await db
    .from("stats_snapshots")
    .upsert({ key: ANNOUNCED, payload: { provider: to, main }, computed_at: new Date().toISOString() }, { onConflict: "key" });

  const [{ sendMessage }, { ownerChatIds }] = await Promise.all([
    import("@/lib/qualify/telegram"),
    import("@/lib/qualify/brief"),
  ]);
  const name = (p: Provider) => p === "openai" ? "OpenAI" : main === "openai" && process.env.LLM_MAIN === "openai" ? "Claude через ProxyAPI" : "Claude";
  const reason =
    why === "closed"
      ? "ключ не принят, кончились деньги или организация отключена"
      : why === "network"
        ? "не отвечает"
        : "перегружен или сбоит";
  const text =
    to === main
      ? `<b>${name(main)} снова отвечает — модель вернулась на него.</b>\n${name(to === "claude" ? "openai" : "claude")} больше не расходуется.`
      : `<b>${name(main)} отказал (${reason}) — отвечает запасная модель ${name(to)}.</b>\n` +
        "Ассистент на сайте, бот, касания, разборы и скаут работают дальше. Сервер сам " +
        `пробует ${name(main)} снова и вернётся на него, когда он оживёт.`;
  for (const chat of await ownerChatIds()) await sendMessage(chat, text);
}

/** Настройка помнится минуту: вопрос стоит перед каждым вызовом модели. */
const CONFIG_TTL_MS = 60_000;
let configMemo: { at: number; value: ReserveConfig | null } | null = null;

export async function currentReserveConfig(now = Date.now()): Promise<ReserveConfig | null> {
  if (configMemo && now - configMemo.at < CONFIG_TTL_MS) return configMemo.value;
  const value = await reserveConfig().catch(() => null);
  configMemo = { at: now, value };
  return value;
}
