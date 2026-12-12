/**
 * Website qualification boundary for the official OpenAI Chat Completions API.
 * Pure transformations: no network, configuration, database or Telegram access.
 * Keep the shared Claude/Qwen converter unchanged while other migrations run.
 */
import { fromOpenAiResponse, toOpenAiRequest } from "@/lib/llm/openai-compat";
import { qualifyLeadTool } from "@/lib/qualify/tool";

type Json = Record<string, unknown>;
const record = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

/** Validate the existing strict schema locally before any qualification side effect. */
function matches(value: unknown, schema: Json): boolean {
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return false;
  switch (schema.type) {
    case "string": return typeof value === "string";
    case "integer": return typeof value === "number" && Number.isInteger(value);
    case "array": return Array.isArray(value) && record(schema.items) && value.every(item => matches(item, schema.items as Json));
    case "object": {
      if (!record(value) || !record(schema.properties)) return false;
      const properties = schema.properties;
      if (Array.isArray(schema.required) && !schema.required.every(k => typeof k === "string" && Object.hasOwn(value, k))) return false;
      return Object.entries(value).every(([k, v]) => Object.hasOwn(properties, k)
        ? record(properties[k]) && matches(v, properties[k] as Json)
        : schema.additionalProperties !== false);
    }
    default: return false;
  }
}

/** OpenAI's strict flag lives inside function; GPT reasoning models use max_completion_tokens. */
export function websiteOpenAiRequest(body: Json, model: string): Json {
  const { max_tokens, ...request } = toOpenAiRequest(body, model);
  const tools = Array.isArray(request.tools) ? request.tools.map((tool: Json) => {
    if (!record(tool.function) || tool.function.name !== qualifyLeadTool.name) {
      throw new Error("website OpenAI: unexpected function");
    }
    return { ...tool, function: { ...tool.function, strict: true } };
  }) : undefined;
  return {
    ...request,
    max_completion_tokens: max_tokens,
    ...(tools?.length ? { tools, parallel_tool_calls: false } : {}),
  };
}

/**
 * Translate only complete, validated results. No incomplete tool call may be
 * interpreted as a real lead. Refusals must not become successful tool calls.
 * Also used at the end of a future streaming accumulator.
 */
export function websiteOpenAiMessage(body: Json, model: string): Json {
  const choices = body.choices;
  if (!Array.isArray(choices) || choices.length !== 1 || !record(choices[0])) {
    throw new Error("website OpenAI: missing or ambiguous choice");
  }
  const choice = choices[0];
  const message = choice.message;
  if (!record(message)) throw new Error("website OpenAI: missing message");
  if (choice.finish_reason === "content_filter" || (typeof message.refusal === "string" && message.refusal.trim())) {
    return fromOpenAiResponse({ ...body, choices: [{ finish_reason: "content_filter", message: {} }] }, model);
  }
  if (choice.finish_reason !== "stop" && choice.finish_reason !== "tool_calls") {
    throw new Error("website OpenAI: incomplete turn");
  }
  const calls = message.tool_calls ?? [];
  if (!Array.isArray(calls) || calls.length > 1 || (choice.finish_reason === "tool_calls") !== (calls.length === 1)) {
    throw new Error("website OpenAI: inconsistent tool calls");
  }
  if (calls.length) {
    const call = calls[0];
    if (!record(call) || typeof call.id !== "string" || !call.id.trim() ||
        call.type !== "function" || !record(call.function) ||
        call.function.name !== qualifyLeadTool.name || typeof call.function.arguments !== "string") {
      throw new Error("website OpenAI: invalid tool call");
    }
    let parsed: unknown;
    try { parsed = JSON.parse(call.function.arguments); } catch {
      throw new Error("website OpenAI: malformed qualification JSON");
    }
    if (!matches(parsed, qualifyLeadTool.input_schema)) {
      throw new Error("website OpenAI: invalid qualification schema");
    }
  } else if (typeof message.content !== "string" || !message.content.trim()) {
    throw new Error("website OpenAI: empty reply");
  }
  return fromOpenAiResponse(body, model);
}
