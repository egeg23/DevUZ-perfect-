import { refusalOf, RESERVE_MODEL, RESERVE_MODEL_FAST, type Refusal } from "@/lib/llm/reserve";

/**
 * Статьи под запросы — три модели по очереди: Anthropic → OpenAI → ProxyAPI.
 *
 * Владелец, 14.12.2026: «Восстановление СЕО статей под запросы Гугл и Яндекс
 * по разным странам. У нас это работало на старом сервере, после переноса
 * уперлись в то что в случае недоступности ключа антропик все падало.
 * Задача: разбить на последовательные запросы к разным моделям… в таком
 * порядке приоритета: Antropic api > OpenAi API > proxy api».
 *
 * Было: дорога статьи (lib/model-road.ts) — Anthropic, при закрытии —
 * ProxyAPI; запасная OpenAI стояла за пятью разрешениями сервера, которых
 * в контейнере нет, и для статей не включалась никогда. 10.12.2026 Anthropic
 * отключил организацию, и 11–12.12 не вышло ни одной статьи.
 *
 * Стало — только для узлов статей (`SEO_SITES`): запрос идёт Anthropic
 * напрямую; отказ поставщика (ключ, деньги, организация, 429, 5xx, обрыв
 * сети) — тот же запрос OpenAI; и он отказал — ProxyAPI. Отказавший
 * пропускается следующие 15 минут (закрыт) или 2 минуты (занят), потом
 * пробуется снова: новый ключ Anthropic в .env подхватится сам.
 * Ошибка самого запроса (400 о параметрах) дальше не идёт: другая модель её
 * не исправит, а деньги спишет. Все трое отказали — ответ последнего как
 * есть: статья не выйдет, смена напишет об этом в отчёте.
 *
 * Почему OpenAI здесь без общих разрешений запасной (lib/llm/reserve.ts):
 * они про данные клиентов — переписку, контакты. В статью уходят тема,
 * открытые факты сайта и фразы Вордстата, ничего личного. Ключ —
 * `OPENAI_API_KEY` (хранилище или .env); `SEO_OPENAI=off` — выключить только
 * OpenAI, `SEO_CHAIN=off` — вернуть узлы статей на общую дорогу.
 */

/** Узлы, которые пишут статьи и разборы под запросы. */
export const SEO_SITES: ReadonlySet<string> = new Set([
  "marketing-article",
  "razbor-article",
  "razbor-foreign",
  "razbor-foreign-name",
  "razbor-niche",
  "razbor-tender",
  "outside-post",
]);

export type ChainStep = "anthropic" | "openai" | "proxyapi";
export const CHAIN_ORDER: readonly ChainStep[] = ["anthropic", "openai", "proxyapi"];

export const CHAIN_CLOSED_MS = 15 * 60_000;
export const CHAIN_BUSY_MS = 2 * 60_000;

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type ChainState = {
  /** До какого времени шаг пропускается. */
  skip: Partial<Record<ChainStep, number>>;
  /** Кто ответил последним. */
  last: ChainStep | null;
};

async function refusalOfResponse(response: Response): Promise<Refusal | null> {
  if (response.ok) return null;
  const needsText = response.status === 400 || response.status === 429;
  const text = needsText ? await response.clone().text().catch(() => "") : "";
  return refusalOf(response.status, text);
}

/**
 * Цепочка одним fetch для SDK. `steps` — дороги к каждой модели; шага нет
 * (нет ключа OpenAI или ProxyAPI) — он пропускается.
 */
export function createSeoChain(deps: { now?: () => number; log?: (line: string) => void } = {}) {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((line: string) => console.error(line));
  const state: ChainState = { skip: {}, last: null };

  function plan(steps: Partial<Record<ChainStep, Fetch>>): ChainStep[] {
    const present = CHAIN_ORDER.filter((s) => steps[s]);
    const open = present.filter((s) => (state.skip[s] ?? 0) <= now());
    // Все отдыхают — всё равно пробуем по порядку: лучше спросить, чем молчать.
    return open.length ? open : present;
  }

  function fetcher(steps: Partial<Record<ChainStep, Fetch>>): Fetch {
    return async (input, init = {}) => {
      const order = plan(steps);
      let last: Response | null = null;
      let lastError: unknown = null;
      for (const step of order) {
        try {
          const response = await steps[step]!(input, init);
          const refusal = await refusalOfResponse(response);
          if (!refusal) {
            if (last) void last.body?.cancel().catch(() => undefined);
            delete state.skip[step];
            if (state.last !== step) log(`seo-chain: отвечает ${step}`);
            state.last = step;
            return response;
          }
          state.skip[step] = now() + (refusal === "closed" ? CHAIN_CLOSED_MS : CHAIN_BUSY_MS);
          log(`seo-chain: ${step} отказал (${response.status}) — дальше по очереди`);
          if (last) void last.body?.cancel().catch(() => undefined);
          last = response;
        } catch (error) {
          // Вызывающий сам оборвал — не повод звать следующую модель.
          if (init.signal?.aborted) throw error;
          if (!(error instanceof TypeError)) throw error;
          state.skip[step] = now() + CHAIN_BUSY_MS;
          log(`seo-chain: ${step} не ответил — ${error.message}`);
          lastError = error;
        }
      }
      if (last) return last;
      throw lastError ?? new TypeError("seo-chain: ни одной модели не настроено");
    };
  }

  return { fetcher, state: (): ChainState => ({ skip: { ...state.skip }, last: state.last }) };
}

export type SeoOpenAi = { apiKey: string; main: "claude"; strong: string; fast: string };

type Secret = (name: string) => Promise<string | null>;

/** Ключ и модели OpenAI для статей; выключено или нет ключа — `null`. */
export async function seoOpenAiConfig(secret: Secret): Promise<SeoOpenAi | null> {
  const [apiKey, off, strong, fast] = await Promise.all(
    ["OPENAI_API_KEY", "SEO_OPENAI", "LLM_RESERVE_MODEL", "LLM_RESERVE_MODEL_FAST"].map((n) => secret(n).catch(() => null)),
  );
  if (!apiKey || off?.trim().toLowerCase() === "off") return null;
  return { apiKey, main: "claude", strong: strong?.trim() || RESERVE_MODEL, fast: fast?.trim() || RESERVE_MODEL_FAST };
}

/** Узел статьи и цепочка не выключена. */
export async function seoChainOn(site: string, secret: Secret): Promise<boolean> {
  if (!SEO_SITES.has(site)) return false;
  const off = await secret("SEO_CHAIN").catch(() => null);
  return off?.trim().toLowerCase() !== "off";
}
