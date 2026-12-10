import { openAiHint, OPENAI_CALLHELPER_MODEL } from "@/lib/callhelper/openai-hint";
import { appSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";

const MODELS = {
  hint: ["CALLHELPER_OPENAI_MODEL", OPENAI_CALLHELPER_MODEL],
  label: ["CALLHELPER_OPENAI_LABEL_MODEL", "gpt-5.4-nano"],
  import: ["CALLHELPER_OPENAI_IMPORT_MODEL", OPENAI_CALLHELPER_MODEL],
  site: ["CALLHELPER_OPENAI_SITE_MODEL", OPENAI_CALLHELPER_MODEL],
} as const;
type Task = keyof typeof MODELS;

// Один переключатель для всех запросов CallHelper и для отката через конфигурацию.
export const useOpenAi = () => process.env.CALLHELPER_PROVIDER === "openai";

function recordUsage(usage: Record<string, unknown>, model: string) {
  const db = serviceClient();
  if (!db) return;
  const tokens = (value: unknown) =>
    typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
  const total = tokens(usage.input_tokens);
  const details = usage.input_tokens_details as { cached_tokens?: unknown } | undefined;
  const cached = Math.min(total, tokens(details?.cached_tokens));
  void Promise.resolve(db.from("model_usage").insert({
    site: "callhelper",
    model,
    road: "openai",
    // В model_usage обычный вход и чтение кэша хранятся отдельно.
    input_tokens: total - cached,
    output_tokens: tokens(usage.output_tokens),
    cache_read_tokens: cached,
    cache_write_tokens: 0,
  })).then(({ error }) => {
    if (error) console.error("CallHelper: расход OpenAI не записан");
  }, () => console.error("CallHelper: расход OpenAI не записан"));
}

export async function* streamOpenAi(task: Task, system: string, prompt: string, maxTokens: number, timeoutMs: number) {
  const key = await appSecret("OPENAI_API_KEY");
  if (!key) throw new Error("OpenAI key unavailable");
  const [env, defaultModel] = MODELS[task];
  yield* openAiHint({
    key,
    model: process.env[env]?.trim() || defaultModel,
    system,
    prompt,
    maxTokens,
    timeoutMs,
    json: task === "import" || task === "site",
    // Анализ сайта умеет восстанавливать целые факты из обрезанного JSON.
    allowTokenLimit: task === "site",
    onUsage: recordUsage,
  });
}

export async function collectOpenAi(task: Task, system: string, prompt: string, maxTokens: number, timeoutMs: number) {
  try {
    let text = "";
    for await (const delta of streamOpenAi(task, system, prompt, maxTokens, timeoutMs)) text += delta;
    return text.trim() || null;
  } catch (error) {
    // Клиент Responses API создаёт ошибки без тела ответа и заголовков.
    const message = error instanceof Error && /^OpenAI (HTTP \d{3}|key unavailable|incomplete or refused|invalid request|invalid stream event|stream failed|stream interrupted)$/.test(error.message)
      ? error.message
      : "ошибка сети или формата ответа";
    console.error("CallHelper: OpenAI", task, message);
    return null;
  }
}
