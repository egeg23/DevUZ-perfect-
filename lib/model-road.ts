import Anthropic from "@anthropic-ai/sdk";

import { directDispatcher } from "@/lib/egress.mjs";
import { createReserve, currentReserveConfig, openAiFetch, reserveSiteApproved } from "@/lib/llm/reserve";
import { createSeoChain, seoChainOn, seoOpenAiConfig, type ChainStep } from "@/lib/llm/seo-chain";
import { qwenFetch, qwenFor } from "@/lib/llm/route";
import { calledTool, nudgedBody, quietHaiku, softenToolChoice } from "@/lib/model-limits";
import { appSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";

/**
 * Для студии на NL основной путь — OpenAI напрямую, резерв — ProxyAPI.
 * Ниже описан старый маршрут для контуров вне локального допуска.
 *
 * Раньше сервер стоял в России, Anthropic отвечал ему 403, поэтому к модели
 * ходим через прокси (HTTPS_PROXY, proxy6). 25–26 сентября у proxy6 лёг
 * зарубежный дата-центр: прокси был оплачен ещё на 24 дня, но не отвечал
 * ни из России, ни из США. Сутки молчали ассистент на сайте, разбор чатов
 * скаутом, ответы на касания и разборы переписок.
 *
 * Запасная дорога — ProxyAPI (api.proxyapi.ru/anthropic): российский шлюз к
 * тому же Claude, доступный с сервера напрямую. В seller-ai он давно
 * работает основным, ключ берётся оттуда же (PROXYAPI_KEY в хранилище).
 *
 * Правило владельца: «как только прокси вернётся — возвращаем его без моей
 * команды; случится снова — снова на ProxyAPI». Поэтому:
 *
 * - основная дорога — прокси, как было;
 * - прокси оборвался на сетевом уровне — этот же запрос тут же уходит через
 *   ProxyAPI, и дальше ходим через него;
 * - раз в три часа следующий запрос снова пробует прокси; ответил — мы на
 *   прокси, нет — ещё три часа на ProxyAPI;
 * - о каждой смене дороги владелец узнаёт одним сообщением в Telegram.
 *
 * Ответ с ошибкой (400, 429, 529) — это рабочая дорога: повтор через шлюз
 * его не исправит, а деньги спишет дважды. Переключает только обрыв сети.
 *
 * Кроме одного случая: ProxyAPI отказал сам — закончился баланс (402) или
 * не принят ключ (401, 403). 28 сентября баланс кончился, пока прокси ещё
 * лежал, и модель замолчала совсем; владелец узнал об этом из отчёта смены
 * разборов, а прокси до конца трёх часов даже не пробовали. Теперь отказ
 * шлюза — повод тут же попробовать прокси, пробовать его первым в каждом
 * следующем запросе, пока шлюз не заработает, и сразу написать владельцу.
 *
 * И ещё одного: закрыт сам Anthropic — ключ не принят, кончились деньги,
 * организация отключена (401, 402, 403 или 400 с текстом об организации,
 * балансе, оплате). 10.12.2026 Anthropic отключил организацию студии, и
 * двое суток молчало всё, что зовёт модель, хотя ProxyAPI с теми же
 * моделями работал. Повтор по прямой дороге не поможет — этот же запрос
 * тут же уходит через ProxyAPI, дальше три часа через него, потом снова
 * пробуем Anthropic (новый ключ в .env подхватится и после перезапуска).
 *
 * Модели, которая не принимает принудительный инструмент (Sonnet 5.5),
 * запрос переписывается здесь же — `softToolChoice`.
 *
 * Всё это — в fetch, который получает SDK: вызывающему коду менять нечего,
 * ни в стриминге чата, ни в беттах, ни в повторах самого SDK.
 */

export const PROXYAPI_BASE = "https://api.proxyapi.ru/anthropic";

/** Сколько ходим через ProxyAPI, прежде чем снова попробовать прокси. */
export const RETRY_PROXY_MS = 3 * 60 * 60_000;

export type ModelRoad = "proxy" | "proxyapi";

export type RoadState = {
  road: ModelRoad;
  /** Когда снова пробовать прокси, если сейчас мы на ProxyAPI. */
  retryAt: number;
};

/**
 * По каким дорогам и в каком порядке идёт следующий запрос. `first` —
 * «ProxyAPI первым»: секрет `MODEL_ROAD` = proxyapi (владелец, 13.12.2026:
 * «Замени ключи везде на proxyapi… Ничего не должно останавливаться»).
 * Тогда прямая дорога — только запасная, если шлюз не ответил или отказал.
 */
export function planRoads(state: RoadState, now: number, hasKey: boolean, first = false): ModelRoad[] {
  if (!hasKey) return ["proxy"];
  if (first) return ["proxyapi", "proxy"];
  if (state.road === "proxyapi" && now < state.retryAt) return ["proxyapi"];
  return ["proxy", "proxyapi"];
}

/**
 * ProxyAPI отказал сам: 402 — кончился баланс, 401 и 403 — ключ не принят.
 * Это не ответ модели, а закрытая дверь шлюза: по нему не идут дальше.
 */
export function gatewayRefused(status: number): boolean {
  return status === 401 || status === 402 || status === 403;
}

/**
 * Anthropic закрыт для нас, а не занят и не ошибка запроса: ключ не принят,
 * нет денег, организация отключена. 400 считается закрытием только с текстом
 * об организации или балансе — иначе это дефект запроса, и шлюз его не исправит.
 * С 10.12.2026 организация отключена: до нового ключа всё идёт через ProxyAPI.
 */
export function anthropicClosed(status: number, body: string): boolean {
  if (status === 401 || status === 402 || status === 403) return true;
  return status === 400 && /organization (has been )?(disabled|on hold)|organization_on_hold|credit balance|billing/i.test(body);
}

/** Тот же запрос — к ProxyAPI: другой адрес, ключ шлюза вместо ключа Anthropic, мимо прокси. */
export function toProxyApi(
  url: string,
  init: RequestInit,
  key: string,
  dispatcher: unknown,
): { url: string; init: RequestInit & { dispatcher?: unknown } } {
  const target = new URL(url);
  const headers = new Headers(init.headers);
  // ProxyAPI принимает ключ как Bearer, а не x-api-key; ключ Anthropic ему
  // ни к чему — и уходить на чужой сервер ему незачем.
  headers.delete("x-api-key");
  headers.set("authorization", `Bearer ${key}`);
  return {
    url: `${PROXYAPI_BASE}${target.pathname}${target.search}`,
    init: { ...init, headers, ...(dispatcher ? { dispatcher } : {}) },
  };
}

type Deps = {
  fetchImpl?: (url: string, init?: RequestInit & { dispatcher?: unknown }) => Promise<Response>;
  key?: () => Promise<string | null>;
  direct?: () => unknown;
  now?: () => number;
  onSwitch?: (to: ModelRoad) => void | Promise<void>;
  /** Первая дорога процесса — сверить с той, что объявлена владельцу. */
  onSettle?: (road: ModelRoad) => void | Promise<void>;
  onGateway?: (event: GatewayEvent) => void | Promise<void>;
  /** Секрет `MODEL_ROAD`: «proxyapi» — шлюз первым. */
  roadFirst?: () => Promise<string | null>;
};

/** Что случилось со шлюзом: отказал (и с каким ответом) или снова отвечает. */
export type GatewayEvent =
  | { state: "refused"; status: number; detail: string; proxyAlive: boolean }
  | { state: "ok" };

export function createModelFetch(deps: Deps = {}) {
  const fetchImpl = deps.fetchImpl ?? ((url, init) => fetch(url, init));
  const key = deps.key ?? (() => appSecret("PROXYAPI_KEY"));
  const direct = deps.direct ?? directDispatcher;
  const now = deps.now ?? Date.now;
  const onSwitch = deps.onSwitch ?? announceSwitch;
  const onGateway = deps.onGateway ?? announceGateway;
  const onSettle = deps.onSettle ?? settleAnnounced;
  const roadFirst = deps.roadFirst ?? (() => appSecret("MODEL_ROAD"));
  const state: RoadState = { road: "proxy", retryAt: 0 };
  /** Шлюз отказал и с тех пор ни разу не ответил по-настоящему. */
  let refused = false;
  /** Процесс уже доехал до модели хоть раз. */
  let settled = false;

  function arrive(road: ModelRoad) {
    const changed = state.road !== road;
    state.road = road;
    if (road === "proxyapi") state.retryAt = now() + RETRY_PROXY_MS;
    if (changed) {
      // Смена дороги не должна задерживать ответ клиенту.
      Promise.resolve(onSwitch(road)).catch((error) => console.error("model-road:", error));
    } else if (!settled) {
      // Процесс начинает с прокси и «смены» на него не видит. Перезапуск на
      // ProxyAPI с живым прокси оставлял в базе «объявлен ProxyAPI», и
      // следующий уход на шлюз молчал: 26.10.2026 владелец не узнал, что
      // прокси умер, — в базе это стояло с 26.09.
      Promise.resolve(onSettle(road)).catch((error) => console.error("model-road:", error));
    }
    settled = true;
  }

  function tell(event: GatewayEvent) {
    Promise.resolve(onGateway(event)).catch((error) => console.error("model-road:", error));
  }

  async function modelFetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const gatewayKey = await key().catch(() => null);
    const first = ((await roadFirst().catch(() => null)) ?? "").trim().toLowerCase() === "proxyapi";
    const order = planRoads(state, now(), Boolean(gatewayKey), first);

    let lastError: unknown;
    for (let i = 0; i < order.length; i++) {
      const road = order[i];
      try {
        if (road === "proxy") {
          const response = await fetchImpl(url, init);
          const next = order[i + 1];
          if (next === "proxyapi" && response.status >= 400 && response.status <= 403) {
            const body = await response.clone().text().catch(() => "");
            if (anthropicClosed(response.status, body)) {
              console.error(`model-road: Anthropic закрыт (${response.status}) — иду через ProxyAPI`);
              continue;
            }
          }
          arrive("proxy");
          return response;
        }
        const request = toProxyApi(url, init, gatewayKey!, direct());
        const response = await fetchImpl(request.url, request.init);
        if (!gatewayRefused(response.status)) {
          if (refused) {
            refused = false;
            tell({ state: "ok" });
          }
          arrive("proxyapi");
          return response;
        }

        // Шлюз закрыт. Следующие запросы сначала идут в прокси — вдруг
        // ожил, — а если в этом прокси ещё не пробовали, пробуем сейчас.
        state.retryAt = 0;
        let viaProxy: Response | null = null;
        let proxyError: unknown = null;
        if (!order.slice(0, i).includes("proxy")) {
          try {
            viaProxy = await fetchImpl(url, init);
          } catch (error) {
            if (init.signal?.aborted || !(error instanceof TypeError)) proxyError = error;
          }
        }
        if (!refused) {
          refused = true;
          const detail = (await response.clone().text().catch(() => "")).slice(0, 200);
          console.error(`model-road: ProxyAPI отказал — ${response.status} ${detail}`);
          tell({ state: "refused", status: response.status, detail, proxyAlive: viaProxy !== null });
        }
        if (proxyError) throw proxyError;
        if (viaProxy) {
          arrive("proxy");
          return viaProxy;
        }
        // Прокси тоже лежит — вызывающему честный ответ шлюза.
        return response;
      } catch (error) {
        lastError = error;
        // Вызывающий сам оборвал запрос: посетитель закрыл чат, вышло время
        // SDK. Дорога тут ни при чём — ни повтора, ни смены дороги: иначе
        // закрытое окно чата уводило бы модель на ProxyAPI на три часа.
        if (init.signal?.aborted) throw error;
        // Не сеть — не дорога виновата.
        if (!(error instanceof TypeError)) throw error;
        if (road === "proxy") console.error("model-road: прокси не ответил —", (error as Error).message);
      }
    }
    throw lastError;
  }

  return { modelFetch, state: () => ({ ...state }) };
}

/**
 * Сообщить владельцу о смене дороги — один раз на смену, хотя дорогу
 * меняют и сайт, и скаут, каждый в своём процессе: какая дорога последней
 * объявлена, помнит база.
 */
async function announceSwitch(to: ModelRoad): Promise<void> {
  console.error(to === "proxyapi" ? "model-road: прокси не отвечает — иду через ProxyAPI" : "model-road: прокси вернулся");

  const db = serviceClient();
  if (!db) return;
  const { data } = await db.from("stats_snapshots").select("payload").eq("key", ANNOUNCED).maybeSingle();
  const before = (data?.payload as { road?: ModelRoad } | null)?.road ?? "proxy";
  if (before === to) return;
  await db
    .from("stats_snapshots")
    .upsert({ key: ANNOUNCED, payload: { road: to }, computed_at: new Date().toISOString() }, { onConflict: "key" });

  // Лениво: telegram и список владельцев сами тянут модули, которые
  // создают клиента модели, — прямой импорт замкнул бы круг.
  const [{ sendMessage }, { ownerChatIds }] = await Promise.all([
    import("@/lib/qualify/telegram"),
    import("@/lib/qualify/brief"),
  ]);
  const text =
    to === "proxyapi"
      ? "<b>Прокси не отвечает — модель переключена на ProxyAPI.</b>\n" +
        "Ассистент на сайте, скаут и касания работают дальше. Раз в три часа сервер " +
        "пробует прокси и сам вернётся на него, когда тот оживёт. Запросы через ProxyAPI " +
        "списываются с его баланса в рублях."
      : "<b>Прокси снова отвечает — модель вернулась на него.</b>\nProxyAPI больше не расходуется.";
  for (const chat of await ownerChatIds()) await sendMessage(chat, text);
}

const ANNOUNCED = "model_road";

/** Объявлена не та дорога, по которой процесс доехал, — объявить эту. */
async function settleAnnounced(road: ModelRoad): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const { data } = await db.from("stats_snapshots").select("payload").eq("key", ANNOUNCED).maybeSingle();
  const before = (data?.payload as { road?: ModelRoad } | null)?.road ?? "proxy";
  if (before !== road) await announceSwitch(road);
}

/** Об отказе шлюза напоминаем не чаще раза в сутки: сайт и скаут узнают о нём каждый сам. */
const GATEWAY_ANNOUNCED = "model_gateway";
const GATEWAY_REMIND_MS = 24 * 60 * 60_000;

/**
 * Сказать владельцу, что ProxyAPI отказал или снова отвечает. Сайт и скаут
 * видят отказ каждый сам, а сообщение нужно одно: что уже сказано, помнит база.
 */
async function announceGateway(event: GatewayEvent): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const { data } = await db.from("stats_snapshots").select("payload, computed_at").eq("key", GATEWAY_ANNOUNCED).maybeSingle();
  const before = (data?.payload as { state?: GatewayEvent["state"] } | null)?.state ?? "ok";
  const saidAt = data?.computed_at ? Date.parse(data.computed_at as string) : 0;
  if (event.state === "ok" && before === "ok") return;
  if (event.state === "refused" && before === "refused" && Date.now() - saidAt < GATEWAY_REMIND_MS) return;
  await db
    .from("stats_snapshots")
    .upsert(
      { key: GATEWAY_ANNOUNCED, payload: { state: event.state }, computed_at: new Date().toISOString() },
      { onConflict: "key" },
    );

  const [{ sendMessage }, { ownerChatIds }] = await Promise.all([
    import("@/lib/qualify/telegram"),
    import("@/lib/qualify/brief"),
  ]);
  const why =
    event.state === "refused"
      ? event.status === 402
        ? "закончился баланс"
        : "не принят ключ"
      : "";
  const text =
    event.state === "refused"
      ? `<b>ProxyAPI отказал: ${why} (${event.status}).</b>\n` +
        (event.proxyAlive
          ? "Сейчас модель работает через прокси, но запаса нет: ляжет прокси — модель замолчит.\n"
          : "Прокси тоже не отвечает, поэтому модель сейчас не работает: ассистент на сайте, " +
            "скаут, касания и разборы стоят.\n") +
        (event.status === 402
          ? "Пополните баланс в кабинете ProxyAPI → «Биллинг». "
          : "Проверьте ключ в кабинете ProxyAPI → «Ключи API». ") +
        "Дальше сервер сам: с каждым запросом он пробует и прокси, и ProxyAPI."
      : "<b>ProxyAPI снова отвечает — модель работает.</b>";
  for (const chat of await ownerChatIds()) await sendMessage(chat, text);
}

const shared = createModelFetch();

/** По какой дороге сейчас ходит модель — для /api/health. */
export function currentModelRoad() {
  if (!directMain("health")) return shared.state();
  const { first, until } = currentProvider();
  return { road: first === "openai" ? "openai" : "proxyapi", retryAt: until };
}

/** fetch с дорогами — для пробы модели в /api/health, которая ходит без SDK. */
export const modelFetch: Fetch = (input, init) =>
  directMain("health") ? meteredFetch("health")(input, init) : shared.modelFetch(input, init);

/* ── Учёт расхода ──────────────────────────────────────────────────────── */

/**
 * Сколько ушло на один вызов: токены по видам и модель, которая ответила
 * (с `fallbacks` это может быть не та, что просили).
 */
export type ModelUsage = {
  model: string;
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
};

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

function usageOf(model: unknown, usage: unknown): ModelUsage | null {
  if (!usage || typeof usage !== "object") return null;
  const u = usage as Record<string, unknown>;
  return {
    model: typeof model === "string" ? model : "",
    input: num(u.input_tokens),
    output: num(u.output_tokens),
    cacheWrite: num(u.cache_creation_input_tokens),
    cacheRead: num(u.cache_read_input_tokens),
  };
}

/** Ответ без потока: `usage` лежит в теле. */
export function usageFromJson(body: unknown): ModelUsage | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  return usageOf(b.model, b.usage);
}

/**
 * Ответ потоком (чат на сайте): вход и кэш приходят в `message_start`, выход
 * копится в `message_delta` — последнее значение и есть итог.
 */
export function usageFromSse(text: string): ModelUsage | null {
  let found: ModelUsage | null = null;
  for (const line of text.split("\n")) {
    if (!line.startsWith("data:")) continue;
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line.slice(5));
    } catch {
      continue;
    }
    if (event.type === "message_start") {
      const message = (event.message ?? {}) as Record<string, unknown>;
      found = usageOf(message.model, message.usage) ?? found;
    } else if (event.type === "message_delta" && found) {
      const usage = (event.usage ?? {}) as Record<string, unknown>;
      if (typeof usage.output_tokens === "number") found.output = usage.output_tokens;
      if (typeof usage.input_tokens === "number" && usage.input_tokens > found.input) found.input = usage.input_tokens;
    }
  }
  return found;
}

/**
 * Записать расход вызова в `model_usage` — с меткой места, откуда звали.
 *
 * До 10.10.2026 расход модели нигде не записывался, и любая экономия была
 * оценкой по коду. Пишется в фоне, по копии ответа: ни чат на сайте, ни
 * смена не ждут записи, и сбой записи их не роняет.
 */
async function meter(site: string, url: string, response: Response, road: string = shared.state().road): Promise<void> {
  // Только сами сообщения: подсчёт токенов и пакеты — не расход ответа.
  if (!/\/v1\/messages$/.test(new URL(url).pathname)) return;
  const type = response.headers.get("content-type") ?? "";
  const usage = type.includes("text/event-stream")
    ? usageFromSse(await response.text())
    : usageFromJson(await response.json());
  const db = serviceClient();
  if (!usage || !db) return;
  await db.from("model_usage").insert({
    site,
    model: usage.model,
    road,
    input_tokens: usage.input,
    output_tokens: usage.output,
    cache_write_tokens: usage.cacheWrite,
    cache_read_tokens: usage.cacheRead,
  });
}

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/** Тот же ответ из уже прочитанного текста: длина и сжатие — от прочитанного, их не переносим. */
function rebuilt(response: Response, text: string): Response {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(text, { status: response.status, statusText: response.statusText, headers });
}

/**
 * Принудительный инструмент для модели, которая его не принимает
 * (`rejectsForcedTool`, lib/model-limits.ts): запрос уходит с «auto» и
 * строкой, какой инструмент нужен. «auto» вызова не обещает — ответила
 * текстом, один повтор с замечанием. Не вышло и со второго раза — ответ
 * отдаётся как есть: узлы и так это ловят («модель не вернула …»).
 *
 * Поток и подсчёт токенов переписываются без повтора: там ответ не
 * посмотреть заранее. Каждый заход проходит учёт расхода сам.
 */
export function softToolChoice(fetcher: Fetch): Fetch {
  return async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = new URL(url).pathname;
    if (!/\/v1\/messages(?:\/count_tokens)?$/.test(path) || typeof init.body !== "string") return fetcher(input, init);
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(init.body);
    } catch {
      return fetcher(input, init);
    }
    const quiet = quietHaiku(body);
    if (quiet) body = quiet;
    const soft = softenToolChoice(body);
    if (!soft) return quiet ? fetcher(input, { ...init, body: JSON.stringify(body) }) : fetcher(input, init);

    const first = await fetcher(input, { ...init, body: JSON.stringify(soft.body) });
    if (!first.ok || soft.body.stream === true || path.endsWith("/count_tokens")) return first;
    const text = await first.text();
    let message: { content?: unknown; stop_reason?: unknown };
    try {
      message = JSON.parse(text);
    } catch {
      return rebuilt(first, text);
    }
    if (calledTool(message, soft.want) || message.stop_reason === "refusal") return rebuilt(first, text);
    return fetcher(input, { ...init, body: JSON.stringify(nudgedBody(soft.body, message, soft.want)) });
  };
}

/** Две модели про запас (lib/llm/reserve.ts): один на процесс, как дорога. */
function directMain(site: string): boolean {
  return process.env.LLM_MAIN === "openai" && reserveSiteApproved(site);
}

const reserve = createReserve({ initialMain: directMain("health") ? "openai" : "claude" });

/** Кто сейчас отвечает первым — Claude или запасная OpenAI, для /api/health. */
export const currentProvider = reserve.state;

function meteredFetch(site: string) {
  return async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const metered = (go: Fetch, road?: string): Fetch => async (target, options = {}) => {
      const response = await go(target, options);
      if (response.ok) {
        const url = typeof target === "string" ? target : target instanceof URL ? target.href : target.url;
        meter(site, url, response.clone(), road).catch((error) => console.error("model-road: учёт расхода", error));
      }
      return response;
    };
    // Для одобренных узлов NL приоритет выше прежних настроек Qwen/SEO.
    // Резерв обращается только к шлюзу, без старого прокси и его оповещений.
    if (directMain(site)) {
      const config = await currentReserveConfig();
      const gateway = softToolChoice(metered(proxyApiFetch(() => appSecret("PROXYAPI_KEY")), "proxyapi"));
      // Недоступное хранилище тоже должно отражаться в health и оповещениях.
      const openai: Fetch = config ? metered(openAiFetch(config), "openai") : async () => new Response(null, { status: 503 });
      return reserve.fetcher("openai", { openai, claude: gateway })(input, init);
    }
    const qwen = await qwenFor(site).catch(() => null);
    // Qwen принуждение понимает сам (lib/llm/openai-compat.ts).
    if (qwen) return metered(qwenFetch(qwen), "qwen")(input, init);
    // Статьи под запросы — Anthropic → OpenAI → ProxyAPI (lib/llm/seo-chain.ts).
    if (await seoChainOn(site, appSecret)) return (await seoSteps(metered))(input, init);
    const claude = softToolChoice(metered(shared.modelFetch));
    // Never turn a shared Vault key into consent for this runtime or site.
    // Check local approvals before loading even a cached reserve configuration.
    if (!reserveSiteApproved(site)) return claude(input, init);
    const config = await currentReserveConfig().catch(() => null);
    if (!config) return claude(input, init);
    const openai = metered(openAiFetch(config), "openai");
    return reserve.fetcher(config.main, { claude, openai })(input, init);
  };
}

/** Цепочка статей: один на процесс, как дорога. */
const seoChain = createSeoChain();

/** Кто последним ответил статье и кто отдыхает — для /api/health. */
export const currentSeoChain = seoChain.state;

/**
 * Дороги цепочки статей. Anthropic — как всегда ходили к нему (прокси из
 * окружения, если задан), OpenAI и ProxyAPI — напрямую: обоим прокси не нужен.
 * Нет ключа OpenAI или ProxyAPI — шага нет.
 */
async function seoSteps(metered: (go: Fetch, road?: string) => Fetch): Promise<Fetch> {
  const [openai, gatewayKey] = await Promise.all([
    seoOpenAiConfig(appSecret).catch(() => null),
    appSecret("PROXYAPI_KEY").catch(() => null),
  ]);
  const direct: Fetch = (input, init = {}) => {
    const dispatcher = directDispatcher();
    return fetch(input, dispatcher ? ({ ...init, dispatcher } as RequestInit) : init);
  };
  const steps: Partial<Record<ChainStep, Fetch>> = {
    anthropic: softToolChoice(metered((input, init) => fetch(input, init), "anthropic")),
  };
  if (openai) {
    steps.openai = metered(openAiFetch(openai, (url, init) => direct(url, init)), "openai");
  }
  if (gatewayKey) {
    steps.proxyapi = softToolChoice(metered(proxyApiFetch(async () => gatewayKey), "proxyapi"));
  }
  return seoChain.fetcher(steps);
}

function proxyApiFetch(key: () => Promise<string | null>): Fetch {
  return async (input, init = {}) => {
    const gatewayKey = await key();
    if (!gatewayKey) return new Response(null, { status: 503 });
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const request = toProxyApi(url, init, gatewayKey, directDispatcher());
    return fetch(request.url, { ...request.init, redirect: "error" });
  };
}

/**
 * Клиент модели. Вместо `new Anthropic()` везде: тот же клиент, но с
 * запасной дорогой через ProxyAPI и с учётом расхода.
 *
 * `site` — откуда зовут: «outreach-letter», «site-chat», «razbor-article».
 * По этой метке в `model_usage` видно, какой узел сколько стоит.
 */
export function anthropic(site: string, options: ConstructorParameters<typeof Anthropic>[0] = {}): Anthropic {
  return new Anthropic({ ...options, fetch: meteredFetch(site) });
}
