import { appSecret } from "@/lib/secrets";

/**
 * Ключ запасной модели (OpenAI) — из панели, без доступа к серверу.
 *
 * 11.12.2026 осмотр сервера показал: Anthropic отключил организацию («This
 * organization has been disabled»), а запасная из lib/llm/reserve.ts не
 * включилась — `OPENAI_API_KEY` не было ни в .env, ни в хранилище. За сутки
 * ни одного вызова модели. Ключ в чат не присылают, а .env выкатка не пишет,
 * поэтому владелец вставляет его в «Настройках»: сервер спрашивает OpenAI
 * список моделей (денег не тратит) и только после ответа 200 пишет ключ в
 * хранилище. Обратно — только «задано / пусто». В журнал, лог и страницу —
 * никогда значение.
 */

export const OPENAI_KEY = "OPENAI_API_KEY";
export const MAIN_KEY = "LLM_MAIN";

/** Ключ OpenAI — одна строка: sk-… (в том числе sk-proj-…, sk-svcacct-…). */
export function parseOpenAiKey(raw: string): string | null {
  const key = raw.trim();
  return /^sk-[A-Za-z0-9_\-]{20,300}$/.test(key) ? key : null;
}

/** Какую модель звать первой: только два слова, остальное — Claude. */
export function parseMain(raw: unknown): "claude" | "openai" {
  return String(raw ?? "").trim().toLowerCase() === "openai" ? "openai" : "claude";
}

export type KeyCheck = "ok" | "key" | "money" | "down";

/** Что ответил OpenAI — словом, без текста ошибки. */
export function openAiVerdict(status: number, body = ""): KeyCheck {
  if (status === 200) return "ok";
  if (status === 401 || status === 403) return "key";
  if (status === 429 && /quota|billing/i.test(body)) return "money";
  return "down";
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Спросить OpenAI, принимает ли он ключ. Список моделей не стоит денег.
 * Сервер в России ходит наружу через прокси из .env (--use-env-proxy),
 * как и сама запасная модель, — поэтому глобальный fetch.
 */
export async function checkOpenAiKey(key: string, fetchImpl: FetchLike = (url, init) => fetch(url, init)): Promise<KeyCheck> {
  try {
    const res = await fetchImpl("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${key}` },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.text().catch(() => "")).slice(0, 500);
    return openAiVerdict(res.status, body);
  } catch {
    return "down";
  }
}

/** Задано ли и что выбрано — без значений ключа. */
export async function reserveKeyState(): Promise<{ key: boolean; main: "claude" | "openai"; envKey: boolean }> {
  const [key, main] = await Promise.all([appSecret(OPENAI_KEY), appSecret(MAIN_KEY)]);
  return { key: !!key, main: parseMain(main), envKey: !!process.env[OPENAI_KEY]?.trim() };
}
