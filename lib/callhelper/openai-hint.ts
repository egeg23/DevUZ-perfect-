/** OpenAI Responses API for short CallHelper hints. No retries on live calls. */
export const OPENAI_CALLHELPER_MODEL = "gpt-5.4";

export class OpenAiUnavailable extends Error {}

type Options = { key: string; model?: string; system: string; prompt: string; maxTokens: number; timeoutMs?: number; /** Быстрая очередь OpenAI, вдвое дороже. */ fast?: boolean; /** Одинаковое начало запросов одного сценария: по нему OpenAI находит кэш. */ cacheKey?: string; fetcher?: typeof fetch; onUsage?: (usage: Record<string, unknown>, model: string) => void };

export async function* openAiHint(options: Options): AsyncGenerator<string> {
  const {key, system, prompt, maxTokens, model = OPENAI_CALLHELPER_MODEL, fetcher = fetch} = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 3500);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST", redirect: "error", signal: controller.signal,
      headers: {Authorization: "Bearer " + key, "Content-Type": "application/json"},
      body: JSON.stringify({model, instructions: system, input: prompt, max_output_tokens: maxTokens, stream: true, store: false, ...(options.fast ? {service_tier: "fast"} : {}), ...(options.cacheKey ? {prompt_cache_key: options.cacheKey} : {})}),
    });
    if (!response.ok || !response.body) {
      void response.body?.cancel().catch(() => undefined);
      const message = "OpenAI HTTP " + response.status;
      if ([401, 408, 429].includes(response.status) || response.status >= 500) throw new OpenAiUnavailable(message);
      throw new Error(message);
    }
    reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "", completed = false;
    while (true) {
      const {done,value} = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value,{stream:true});
      if (done && buffer) buffer += "\n";
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === "[DONE]") continue;
        const e = JSON.parse(raw);
        if (e.type === "response.output_text.delta" && typeof e.delta === "string") yield e.delta;
        if (e.type === "response.completed") {
          completed = true;
          if (e.response?.usage) options.onUsage?.(e.response.usage, e.response.model ?? model);
        }
        if (["error","response.failed","response.incomplete","response.refusal.delta","response.refusal.done"].includes(e.type)) throw new Error("OpenAI incomplete or refused");
      }
      if (done) break;
    }
    if (!completed) throw new Error("OpenAI stream interrupted");
  } finally {
    clearTimeout(timer);
    controller.abort();
    if (reader) { void reader.cancel().catch(() => {}); reader.releaseLock(); }
  }
}
