/**
 * Incremental website-only Chat Completions SSE reader.
 * No network, keys, database or delivery side effects. The caller must pass
 * text through the existing ReplyGuard and use only the validated final message.
 */
import { websiteOpenAiMessage } from "@/lib/qualify/openai-website-contract";

type Json = Record<string, unknown>;
export type WebsiteUsageSink = (model: string, usage: Json) => void;
const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
const LIMIT = 512 * 1024;

function invalid(): never {
  throw new Error("website OpenAI: invalid or incomplete stream");
}

/** Consume real incremental text, but never expose partial qualification JSON. */
export async function readWebsiteOpenAiStream(
  stream: ReadableStream<Uint8Array>,
  model: string,
  onText: (text: string) => void,
  onUsage?: WebsiteUsageSink,
): Promise<Json> {
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let pending = "", data: string[] = [], content = "", refusal = "";
  let id = "", name = "", args = "", callSeen = false;
  let finish: string | null = null, usage: Json | undefined, done = false;
  let bytes = 0, actualModel: string | undefined;

  const dispatch = () => {
    if (!data.length) return;
    const raw = data.join("\n");
    data = [];
    if (done) invalid();
    if (raw === "[DONE]") {
      if (!finish) invalid();
      done = true;
      return;
    }
    let frame: unknown;
    try { frame = JSON.parse(raw); } catch { invalid(); }
    if (!isObject(frame) || !Array.isArray(frame.choices) || frame.error) invalid();
    if (typeof frame.model === "string" && frame.model.trim()) {
      if (actualModel && actualModel !== frame.model) invalid();
      actualModel = frame.model;
    }
    if (isObject(frame.usage)) usage = frame.usage;
    if (!frame.choices.length) {
      if (!finish || !isObject(frame.usage)) invalid();
      return;
    }
    if (finish || frame.choices.length !== 1) invalid();
    const choice = frame.choices[0];
    if (!isObject(choice) || choice.index !== 0 || !isObject(choice.delta)) invalid();
    const delta = choice.delta;
    if (delta.content != null) {
      if (typeof delta.content !== "string") invalid();
      content += delta.content;
      if (!refusal && delta.content) onText(delta.content);
    }
    if (delta.refusal != null) {
      if (typeof delta.refusal !== "string") invalid();
      refusal += delta.refusal;
    }
    if (delta.tool_calls != null) {
      if (!Array.isArray(delta.tool_calls) || delta.tool_calls.length > 1) invalid();
      for (const tool of delta.tool_calls) {
        if (!isObject(tool) || tool.index !== 0) invalid();
        callSeen = true;
        if (tool.type != null && tool.type !== "function") invalid();
        if (tool.id != null) {
          if (typeof tool.id !== "string" || id) invalid();
          id = tool.id;
        }
        if (tool.function != null) {
          if (!isObject(tool.function)) invalid();
          if (tool.function.name != null) {
            if (typeof tool.function.name !== "string" || name) invalid();
            name = tool.function.name;
          }
          if (tool.function.arguments != null) {
            if (typeof tool.function.arguments !== "string") invalid();
            args += tool.function.arguments;
          }
        }
      }
    }
    if (choice.finish_reason != null) {
      if (typeof choice.finish_reason !== "string") invalid();
      finish = choice.finish_reason;
    }
  };

  const lines = (chunk: string) => {
    pending += chunk;
    let end: number;
    while ((end = pending.indexOf("\n")) !== -1) {
      const line = pending.slice(0, end).replace(/\r$/, "");
      pending = pending.slice(end + 1);
      if (!line) dispatch();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
  };

  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      bytes += item.value.byteLength;
      if (bytes > LIMIT) invalid();
      lines(decoder.decode(item.value, { stream: true }));
      if (done) break;
    }
    lines(decoder.decode());
    if (!done || !finish) invalid();
    // A completed provider call can be billed even when qualification is rejected.
    // Meter once, using only numeric usage and the actual model (no conversation data).
    if (usage && onUsage) {
      try { onUsage(actualModel ?? model, usage); }
      catch { console.error("site OpenAI: usage sink failed"); }
    }
    return websiteOpenAiMessage({
      model: actualModel ?? model,
      ...(usage ? { usage } : {}),
      choices: [{ finish_reason: finish, message: {
        content,
        ...(refusal ? { refusal } : {}),
        ...(callSeen ? { tool_calls: [{ id, type: "function", function: { name, arguments: args } }] } : {}),
      } }],
    }, model);
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
