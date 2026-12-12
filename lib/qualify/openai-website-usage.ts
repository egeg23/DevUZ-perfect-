/** Site-only metering. No prompt, customer identifiers, key, or reply is stored. */
import { serviceClient } from "@/lib/supabase";
type Json = Record<string, unknown>;
const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2147483647;

export function websiteUsageRow(model: string, usage: Json) {
  const input = usage.prompt_tokens, output = usage.completion_tokens;
  if (!model.trim() || !count(input) || !count(output)) return null;
  const details = usage.prompt_tokens_details;
  const cached = details && typeof details === "object"
    ? (details as Json).cached_tokens ?? 0 : 0;
  if (!count(cached) || cached > input) return null;
  // Anthropic's model_usage convention separates uncached input from cache reads.
  // OpenAI's prompt_tokens includes cache hits: subtract to avoid double charging.
  return {
    site: "qualify-chat", model, road: "openai",
    input_tokens: input - cached, output_tokens: output,
    cache_write_tokens: 0, cache_read_tokens: cached,
  };
}

/** Non-blocking, like legacy model-road metering. A failed write must never lose a lead. */
export function recordWebsiteOpenAiUsage(model: string, usage: Json): void {
  const row = websiteUsageRow(model, usage);
  if (!row) return;
  void (async () => {
    const db = serviceClient();
    if (!db) return;
    const { error } = await db.from("model_usage").insert(row);
    if (error) console.error("site OpenAI: usage write failed");
  })().catch(() => console.error("site OpenAI: usage write failed"));
}
