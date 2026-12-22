import { maskPersonal } from "@/lib/callhelper/openai";
import { sttFetch } from "@/lib/callhelper/stt-road";
import { STT_FOLDER, STT_KEY } from "@/lib/callhelper/stt-keys";
import { appSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";

/**
 * Фразы ИИ для стран, которые OpenAI не обслуживает (Россия, Беларусь):
 * модель Яндекса в Yandex AI Studio. Владелец, 22.12.2026: «Сделай так, чтобы я
 * мог выбрать регионы с доступом. Надо обкатать сначала все». Запросы из этих
 * стран в OpenAI не идут: за это он отключает аккаунт, на котором живут
 * остальные. Ключ и каталог — те же, что у распознавания (stt-keys.ts):
 * сервисному аккаунту нужна роль ai.languageModels.user. Текст — без телефонов,
 * почты и документов, хранение запросов у Яндекса выключено заголовком.
 */
const ENDPOINT = "https://ai.api.cloud.yandex.net/v1/chat/completions";
/** Недорогая и самая лёгкая из моделей Яндекса: 0,1 ₽ за тысячу токенов на входе, 0,2 ₽ на выходе (прайс 22.12.2026). */
export const YANDEX_AI_MODEL = "aliceai-llm-flash";

export type YandexAiCheck = "ok" | "empty" | "key" | "access" | "model" | "money" | "down";
export type YandexAiState = { code: YandexAiCheck; ms: number; at: string };
const STATE = "callhelper-yandex-ai";
const OFF_MS = 10 * 60_000;
let offUntil = 0;

/** Что ответил Яндекс — словом, без текста ошибки. */
export function yandexAiVerdict(status: number): YandexAiCheck {
  if (status === 200) return "ok";
  if (status === 401) return "key";
  if (status === 403) return "access";
  if (status === 402) return "money";
  if (status === 400 || status === 404) return "model";
  return "down";
}

type Ask = { key: string; folder: string; system: string; prompt: string; maxTokens: number; timeoutMs: number; fetcher?: typeof fetch; onUsage?: (input: number, output: number, cached: number) => void };

export class YandexAiError extends Error {
  readonly code: YandexAiCheck;
  constructor(code: YandexAiCheck) {
    super(`Yandex AI: ${code}`);
    this.code = code;
  }
}

/** Ответ модели по словам: OpenAI-совместимый адрес Yandex AI Studio. */
export async function* yandexHint(ask: Ask): AsyncGenerator<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ask.timeoutMs);
  try {
    const res = await (ask.fetcher ?? (sttFetch as typeof fetch))(ENDPOINT, {
      method: "POST",
      signal: controller.signal,
      headers: { Authorization: `Api-Key ${ask.key}`, "x-folder-id": ask.folder, "x-data-logging-enabled": "false", "Content-Type": "application/json" },
      body: JSON.stringify({
        model: `gpt://${ask.folder}/${YANDEX_AI_MODEL}`,
        messages: [{ role: "system", content: ask.system }, { role: "user", content: ask.prompt }],
        max_tokens: ask.maxTokens,
        temperature: 0.3,
        stream: true,
        stream_options: { include_usage: true },
      }),
    });
    if (!res.ok || !res.body) {
      void res.body?.cancel().catch(() => undefined);
      throw new YandexAiError(yandexAiVerdict(res.status));
    }
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const raw = line.startsWith("data:") ? line.slice(5).trim() : "";
        if (!raw || raw === "[DONE]") continue;
        const event = JSON.parse(raw) as { choices?: { delta?: { content?: string | null } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } | null };
        const text = event.choices?.[0]?.delta?.content;
        if (text) yield text;
        if (event.usage) ask.onUsage?.(event.usage.prompt_tokens ?? 0, event.usage.completion_tokens ?? 0, event.usage.prompt_tokens_details?.cached_tokens ?? 0);
      }
    }
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

const access = async () => {
  const [key, folder] = await Promise.all([appSecret(STT_KEY), appSecret(STT_FOLDER)]);
  return key && folder ? { key, folder } : null;
};

/** Есть ли чем писать фразы: ключ задан и Яндекс не отказывал последние десять минут. */
export const yandexAiReady = async (now = Date.now()): Promise<boolean> => now >= offUntil && Boolean(await access());

async function keepState(code: YandexAiCheck, ms: number): Promise<void> {
  const at = new Date().toISOString();
  await serviceClient()?.from("stats_snapshots").upsert({ key: STATE, payload: { code, ms, at } satisfies YandexAiState, computed_at: at }, { onConflict: "key" });
}

export async function yandexAiState(): Promise<YandexAiState | null> {
  const { data } = (await serviceClient()?.from("stats_snapshots").select("payload").eq("key", STATE).maybeSingle()) ?? { data: null };
  return (data?.payload as YandexAiState | undefined) ?? null;
}

export async function* askYandexAi(system: string, prompt: string, maxTokens: number, timeoutMs: number): AsyncGenerator<string> {
  const keys = await access();
  if (!keys || Date.now() < offUntil) return;
  const at = Date.now();
  try {
    yield* yandexHint({
      ...keys,
      system: maskPersonal(system),
      prompt: maskPersonal(prompt),
      maxTokens,
      timeoutMs,
      onUsage(input, output, cached) {
        void Promise.resolve(
          serviceClient()?.from("model_usage").insert({ site: "callhelper", model: YANDEX_AI_MODEL, road: "yandex", input_tokens: Math.max(0, input - cached), output_tokens: output, cache_read_tokens: cached, cache_write_tokens: 0 }),
        ).then(() => {}, () => {});
      },
    });
  } catch (error) {
    // Нет роли, денег или модели: каждую реплику спрашивать незачем, оператор видит ответы сценария.
    if (error instanceof YandexAiError && error.code !== "down") {
      offUntil = Date.now() + OFF_MS;
      void keepState(error.code, Date.now() - at).catch(() => undefined);
    }
    throw error;
  }
}

export async function collectYandexAi(system: string, prompt: string, maxTokens: number, timeoutMs: number): Promise<string | null> {
  try {
    let text = "";
    for await (const delta of askYandexAi(system, prompt, maxTokens, timeoutMs)) text += delta;
    return text.trim() || null;
  } catch {
    return null;
  }
}

/** «Проверить» в разделе владельца: короткий вопрос модели тем же ключом. Значений ключа в ответе нет. */
export async function checkYandexAi(): Promise<YandexAiState> {
  const keys = await access();
  const at = Date.now();
  let code: YandexAiCheck = "empty";
  if (keys) {
    try {
      let text = "";
      for await (const d of yandexHint({ ...keys, system: "Отвечай одним словом.", prompt: "Скажи: готово", maxTokens: 20, timeoutMs: 8000 })) text += d;
      code = text.trim() ? "ok" : "down";
    } catch (error) {
      code = error instanceof YandexAiError ? error.code : "down";
    }
  }
  if (code === "ok") offUntil = 0;
  const state = { code, ms: Date.now() - at, at: new Date().toISOString() };
  await keepState(state.code, state.ms);
  return state;
}
