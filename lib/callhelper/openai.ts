import { openAiHint, OPENAI_CALLHELPER_MODEL } from "@/lib/callhelper/openai-hint";
import { appSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";
import { openAiJsonConfig } from "@/lib/llm/openai-json";

/** Телефоны, почта, карты и номера документов — заглушками, до модели. */
export function maskPersonal(text: string): string {
  return String(text ?? "")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[почта]")
    .replace(/(?:\+?\d[\s()-]*){10,}/g, "[номер]")
    .replace(/\d(?:[\s-]?\d){5,}/g, "[номер]");
}

type Task = "phrase" | "label" | "file" | "site";
export async function* askOpenAi(system: string, prompt: string, maxTokens: number, timeoutMs: number, task: Task) {
  if (process.env.CALLHELPER_PROVIDER !== "openai") return;
  const config = openAiJsonConfig("CALLHELPER", {
    ...process.env,
    CALLHELPER_OPENAI_MODEL: task === "phrase"
      ? process.env.CALLHELPER_OPENAI_MODEL || OPENAI_CALLHELPER_MODEL
      : process.env.CALLHELPER_OPENAI_FAST_MODEL || "gpt-5.4-mini",
    OPENAI_API_KEY: (await appSecret("OPENAI_API_KEY")) ?? undefined,
  });
  if (!config) return;
  yield* openAiHint({
    key: config.apiKey, model: config.model,
    system: maskPersonal(system), prompt: maskPersonal(prompt), maxTokens, timeoutMs,
    onUsage(usage, model) {
      const n = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : 0;
      const details = usage.input_tokens_details as Record<string, unknown> | undefined;
      const cached = n(details?.cached_tokens);
      const db = serviceClient();
      if (db) void Promise.resolve(db.from("model_usage").insert({
        site: "callhelper", model, road: "openai", input_tokens: Math.max(0, n(usage.input_tokens) - cached),
        output_tokens: n(usage.output_tokens), cache_read_tokens: cached,
        cache_write_tokens: 0,
      })).then(() => {}, () => {});
    },
  });
}
export async function collectOpenAi(system: string, prompt: string, maxTokens: number, timeoutMs: number, task: Task) {
  try {
    let text = "";
    for await (const delta of askOpenAi(system, prompt, maxTokens, timeoutMs, task)) text += delta;
    return text.trim() || null;
  } catch { return null; }
}
