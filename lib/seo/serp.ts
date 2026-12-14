import { dailyAllowance, firecrawlBalance, firecrawlKey, spentCredits } from "@/lib/firecrawl";
import type { KeywordRegion, SourceResult } from "@/lib/seo/keywords";
import { serviceClient } from "@/lib/supabase";

/**
 * Третий источник запросов статьи — выдача Google через Firecrawl.
 *
 * Владелец, 14.12.2026: «Восстановление СЕО статей под запросы Гугл и Яндекс
 * по разным странам… разбить на последовательные запросы… к вордстат / гугл
 * трендс / firecrawl». Порядок источников: Вордстат и планировщик (показы),
 * потом Trends, и только если они вместе дали меньше `ENOUGH_RELATED` фраз —
 * Firecrawl: топ выдачи Google по фразе в стране языка статьи. С 04.12 по
 * 14.12.2026 планировщик отвечал «поисков нет» у каждой статьи, Trends — 429
 * или «запрос редкий» у половины; английские, польские и украинские версии
 * без Вордстата оставались совсем без запросов.
 *
 * Что берём: заголовки страниц топа без имени сайта — так тему называют те,
 * кто уже стоит в выдаче этой страны. Показов у них нет (`value` 0), поэтому
 * спросом темы (lib/marketing/topic-demand.ts) они не считаются.
 *
 * Деньги: поиск — 2 кредита. Тот же дневной лимит, что у автопрогона
 * (`dailyAllowance`), расход — `firecrawl_usage` с видом «seo». Нет ключа,
 * остатка или лимит дня выбран — источник пропускается с причиной.
 */

/** Сколько сопутствующих фраз хватает, чтобы Firecrawl не звать. */
export const ENOUGH_RELATED = 5;
const LIMIT = 10;
const SEARCH_COST = 2;
const TIMEOUT_MS = 30_000;

/** Страна Firecrawl — по стране Trends региона; имя — для `location`. */
const LOCATION: Record<string, string> = {
  RU: "Russia",
  UZ: "Uzbekistan",
  US: "United States",
  PL: "Poland",
  UA: "Ukraine",
  TW: "Taiwan",
  KZ: "Kazakhstan",
};

/** Хвост заголовка с именем сайта: «Как … | Tilda», «… — vc.ru». */
const TAIL = /\s+[|—–·•]\s+.*$|\s+-\s+[^-]*$/u;

/**
 * Заголовки выдачи → фразы: без имени сайта, 2–10 слов, без повторов и без
 * самого запроса; кавычки и многоточия срезаны.
 */
export function serpPhrases(query: string, titles: readonly string[]): string[] {
  const seen = new Set([query.toLowerCase().trim()]);
  const out: string[] = [];
  for (const raw of titles) {
    const phrase = raw
      .replace(TAIL, "")
      .replace(/[«»"“”]/g, "")
      .replace(/\s*(\.\.\.|…)\s*$/u, "")
      .replace(/\s+/g, " ")
      .trim();
    const words = phrase.split(" ").filter(Boolean).length;
    const key = phrase.toLowerCase();
    if (words < 2 || words > 10 || seen.has(key)) continue;
    seen.add(key);
    out.push(phrase);
  }
  return out;
}

type Deps = {
  key?: () => Promise<string | null>;
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
  budget?: () => Promise<number>;
  record?: (credits: number, target: string, found: number) => Promise<void>;
};

const DAY_MS = 24 * 3600_000;
const TASHKENT_MS = 5 * 3600_000;

/** Сколько кредитов ещё можно потратить сегодня по дневному лимиту. */
async function budgetLeft(now = Date.now()): Promise<number> {
  const db = serviceClient();
  const balance = await firecrawlBalance(now);
  if (!db || !balance) return 0;
  const dayStart = Math.floor((now + TASHKENT_MS) / DAY_MS) * DAY_MS - TASHKENT_MS;
  const { data } = await db.from("firecrawl_usage").select("credits").gte("at", new Date(dayStart).toISOString());
  const usedToday = (data ?? []).reduce((sum, r) => sum + Number(r.credits ?? 0), 0);
  return dailyAllowance({ ...balance, usedToday, dayStart }) - usedToday;
}

async function recordUsage(credits: number, target: string, found: number): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const { error } = await db
    .from("firecrawl_usage")
    .insert({ kind: "seo", credits, target: target.slice(0, 200), found, note: null });
  if (error) console.error("firecrawl: расход статей не записался —", error.message);
  spentCredits(credits);
}

/** Топ выдачи Google по фразе в стране региона — фразами из заголовков. */
export async function firecrawlSerp(query: string, region: KeywordRegion, deps: Deps = {}): Promise<SourceResult> {
  const key = await (deps.key ?? firecrawlKey)().catch(() => null);
  if (!key) return { ok: false, reason: "нет ключа Firecrawl (FIRECRAWL_API_KEY)" };
  const left = await (deps.budget ?? budgetLeft)().catch(() => 0);
  if (left < SEARCH_COST) return { ok: false, reason: "Firecrawl: дневной лимит кредитов выбран" };

  const country = region.trends.toUpperCase();
  const fetchImpl = deps.fetchImpl ?? ((url, init) => fetch(url, init));
  try {
    const response = await fetchImpl("https://api.firecrawl.dev/v2/search", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        query,
        limit: LIMIT,
        country,
        ...(LOCATION[country] ? { location: LOCATION[country] } : {}),
        sources: ["web"],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    const body = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      creditsUsed?: unknown;
      data?: { web?: Array<{ title?: unknown }> };
    };
    if (!response.ok || !body.success) return { ok: false, reason: `Firecrawl ответил ${response.status}` };
    const titles = (body.data?.web ?? []).map((r) => String(r.title ?? ""));
    const phrases = serpPhrases(query, titles);
    const credits = Number(body.creditsUsed);
    await (deps.record ?? recordUsage)(Number.isFinite(credits) ? credits : SEARCH_COST, query, phrases.length).catch(() => undefined);
    return phrases.length
      ? { ok: true, phrases: phrases.map((phrase) => ({ phrase, value: 0 })) }
      : { ok: false, reason: "в выдаче Google по запросу нет заголовков" };
  } catch (error) {
    return { ok: false, reason: `Firecrawl недоступен: ${error instanceof Error ? error.message : String(error)}` };
  }
}
