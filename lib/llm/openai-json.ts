/** Non-streaming structured output for internal services. No network until
 * service-specific runtime/data approval and an explicit model/key are present.
 * Approval flags are attestations, not detection of the actual server region.
 * Never route through a proxy or silently fall back to another provider.
 */
type Env = Record<string, string | undefined>;
type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
type Json = Record<string, unknown>;
export type OpenAiJsonConfig = { model: string; apiKey: string };

export type OpenAiJsonUsage = {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: 0;
};

// OpenAI prompt_tokens includes cached tokens; model_usage stores uncached
// input and cache reads separately. Never invent usage from missing fields.
export function openAiJsonUsage(payload: unknown): OpenAiJsonUsage | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as { model?: unknown; usage?: {
    prompt_tokens?: unknown; completion_tokens?: unknown;
    prompt_tokens_details?: { cached_tokens?: unknown };
  } };
  const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
  const total = p.usage?.prompt_tokens;
  const output = p.usage?.completion_tokens;
  const cached = p.usage?.prompt_tokens_details?.cached_tokens ?? 0;
  if (typeof p.model !== "string" || !p.model.trim() || p.model.length > 200 ||
      !count(total) || !count(output) || !count(cached) || cached > total) return null;
  return { model: p.model, input_tokens: total - cached, output_tokens: output,
    cache_read_tokens: cached, cache_write_tokens: 0 };
}

export function openAiJsonConfig(prefix: string, env: Env = process.env): OpenAiJsonConfig | null {
  if (env[prefix + "_PROVIDER"] !== "openai" ||
      env[prefix + "_OPENAI_RUNTIME_APPROVED"] !== "1" ||
      env[prefix + "_OPENAI_DATA_APPROVED"] !== "1") return null;
  // Deliberately refuse proxy-configured runtimes in this first migration.
  if (["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]
      .some((name) => Boolean(env[name]))) return null;
  const model = env[prefix + "_OPENAI_MODEL"]?.trim();
  const apiKey = env.OPENAI_API_KEY?.trim();
  return model && apiKey ? { model, apiKey } : null;
}

export async function openAiJson(
  config: OpenAiJsonConfig,
  input: { system: string; question: string; name: string; schema: Json },
  fetchImpl: FetchLike = (url, init) => fetch(url, init),
  onUsage?: (usage: OpenAiJsonUsage) => void | Promise<void>,
): Promise<unknown> {
  const response = await fetchImpl("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/json", authorization: "Bearer " + config.apiKey },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.question },
      ],
      response_format: { type: "json_schema", json_schema: { name: input.name, strict: true, schema: input.schema } },
      max_completion_tokens: 512,
      store: false,
      stream: false,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error("OpenAI HTTP " + response.status);
  }
  const payload = await response.json() as {
    choices?: { finish_reason?: string; message?: { content?: unknown; refusal?: unknown } }[];
  };
  // Meter billed responses even when the model refused or exhausted its budget.
  const usage = openAiJsonUsage(payload);
  if (usage && onUsage) {
    // Accounting failure must not turn a valid result into a model error.
    void Promise.resolve().then(() => onUsage(usage))
      .catch(() => console.error("openai-json: usage accounting failed"));
  }
  const choice = payload.choices?.[0];
  if (choice?.finish_reason !== "stop" || choice.message?.refusal ||
      typeof choice.message?.content !== "string") throw new Error("OpenAI incomplete or refused output");
  return JSON.parse(choice.message.content);
}
