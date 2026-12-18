/** Потоковый Responses API. Повтор запроса после сбоя управляется вызывающим кодом. */
export const OPENAI_CALLHELPER_MODEL = "gpt-5.4-mini";

type Options = {
  key: string;
  model?: string;
  system: string;
  prompt: string;
  maxTokens: number;
  timeoutMs?: number;
  json?: boolean;
  allowTokenLimit?: boolean;
  fetcher?: typeof fetch;
  onUsage?: (usage: Record<string, unknown>, model: string) => void;
};

export async function* openAiHint(options: Options): AsyncGenerator<string> {
  const { key, system, prompt, maxTokens, model = OPENAI_CALLHELPER_MODEL, fetcher = fetch } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 3500);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST", redirect: "error", signal: controller.signal,
      headers: {Authorization: "Bearer " + key, "Content-Type": "application/json"},
      body: JSON.stringify({
        model, instructions: system, max_output_tokens: maxTokens, stream: true, store: false,
        // JSON mode also validates the input message for an explicit JSON instruction.
        input: options.json ? prompt + "\n\nОтветь одним JSON-объектом." : prompt,
        ...(options.json ? { text: { format: { type: "json_object" } } } : {}),
        ...(/^gpt-5\.4-(?:mini|nano)(?:-|$)/.test(model) ? { reasoning: { effort: "none" } } : {}),
      }),
    });
    if (!response.ok || !response.body) throw new Error("OpenAI HTTP " + response.status);
    reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      if (done && buffer) buffer += "\n";
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === "[DONE]") continue;
        let e;
        try {
          e = JSON.parse(raw);
        } catch {
          throw new Error("OpenAI invalid stream event");
        }
        if (e.type === "response.output_text.delta" && typeof e.delta === "string") yield e.delta;
        if (e.type === "response.completed" || e.type === "response.incomplete") {
          if (e.type === "response.incomplete" &&
            !(options.allowTokenLimit && e.response?.incomplete_details?.reason === "max_output_tokens")) {
            throw new Error("OpenAI incomplete or refused");
          }
          if (e.response?.usage) options.onUsage?.(e.response.usage, e.response.model ?? model);
          return;
        }
        if (e.type === "error" || e.type === "response.failed") {
          const code = e.code ?? e.response?.error?.code;
          if (code === "invalid_request_error" || code === "invalid_prompt" || code === "invalid_value") {
            throw new Error("OpenAI invalid request");
          }
          throw new Error("OpenAI stream failed");
        }
        if (e.type === "response.refusal.delta" || e.type === "response.refusal.done") {
          throw new Error("OpenAI incomplete or refused");
        }
      }
      if (done) break;
    }
    throw new Error("OpenAI stream interrupted");
  } finally {
    clearTimeout(timer);
    controller.abort();
    if (reader) {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
}
