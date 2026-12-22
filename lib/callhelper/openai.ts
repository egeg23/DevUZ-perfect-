import { createHash } from "node:crypto";

import { anthropic } from "@/lib/model-road";
import { openAiHint, OpenAiUnavailable, OPENAI_CALLHELPER_MODEL } from "@/lib/callhelper/openai-hint";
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
export async function* askOpenAi(system: string, prompt: string, maxTokens: number, timeoutMs: number, task: Task, reserve = false, how: { fast?: boolean; mini?: boolean } = {}) {
  if (process.env.CALLHELPER_PROVIDER !== "openai") return;
  const config = openAiJsonConfig("CALLHELPER", {
    ...process.env,
    CALLHELPER_OPENAI_MODEL: task === "phrase" && !how.mini
      ? process.env.CALLHELPER_OPENAI_MODEL || OPENAI_CALLHELPER_MODEL
      : process.env.CALLHELPER_OPENAI_FAST_MODEL || "gpt-5.4-mini",
    OPENAI_API_KEY: (await appSecret("OPENAI_API_KEY")) ?? undefined,
  });
  if (!config) return;
  const primary = openAiHint({
    key: config.apiKey, model: config.model,
    system: maskPersonal(system), prompt: maskPersonal(prompt), maxTokens, timeoutMs, fast: how.fast,
    // Отпечаток сценария и правил, без разговора: личного в нём нет.
    cacheKey: task === "phrase" ? `ch-${createHash("sha256").update(system + prompt.split("<call>")[0]).digest("hex").slice(0, 20)}` : undefined,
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
  let started = false;
  const deadline = Date.now() + timeoutMs;
  try {
    for await (const part of primary) {
      if (part) started = true;
      yield part;
    }
  } catch (error) {
    // Только технические сбои до первого фрагмента. Не обходим отказы и не склеиваем ответы.
    const unavailable = error instanceof OpenAiUnavailable || error instanceof TypeError ||
      (error instanceof Error && error.name === "AbortError");
    if (!reserve || started || !unavailable || !process.env.ANTHROPIC_API_KEY) throw error;
    const remaining = Math.max(task === "label" ? 0 : 1800, deadline - Date.now());
    if (remaining < 200) throw error;
    const client = anthropic("callhelper", { maxRetries: 0 });
    const stream = client.messages.stream({
      model: process.env.CALLHELPER_MODEL || "claude-haiku-5-5", max_tokens: maxTokens,
      system: maskPersonal(system), messages: [{ role: "user", content: maskPersonal(prompt) }],
      thinking: { type: "disabled" },
    }, { signal: AbortSignal.timeout(remaining) });
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield event.delta.text;
      if (event.type === "message_delta" && event.delta.stop_reason === "refusal") throw new Error("Reserve refused");
    }
  }
}
export async function collectOpenAi(system: string, prompt: string, maxTokens: number, timeoutMs: number, task: Task, reserve = false) {
  try {
    let text = "";
    for await (const delta of askOpenAi(system, prompt, maxTokens, timeoutMs, task, reserve)) text += delta;
    return text.trim() || null;
  } catch { return null; }
}
