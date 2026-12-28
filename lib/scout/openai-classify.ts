import type { ScoutCandidate, ScoutVerdict } from "./classify";

export const SCOUT_OPENAI_MODEL = "gpt-5.4-mini";

/** Empty/unset preserves the existing Anthropic default. An explicit but
 * unknown provider must never silently route data to a different vendor. */
export function scoutProvider(env: Record<string, string | undefined>): "anthropic" | "openai" {
  const provider = env.SCOUT_PROVIDER;
  if (provider === undefined || provider === "" || provider === "anthropic") return "anthropic";
  if (provider === "openai") return "openai";
  throw new Error("scout: invalid provider configuration");
}
const CATEGORIES = ["сайт", "магазин", "приложение", "автоматизация", "субподряд", "другое"];
const schema = {
  type: "object", additionalProperties: false,
  properties: { verdicts: { type: "array", items: {
    type: "object", additionalProperties: false,
    properties: {
      key: { type: "string" }, score: { type: "integer" },
      category: { type: "string", enum: CATEGORIES }, rationale: { type: "string" },
    },
    required: ["key", "score", "category", "rationale"],
  } } }, required: ["verdicts"],
};

type Options = {
  key: string;
  system: string;
  batch: ScoutCandidate[];
  model?: string;
  fetcher?: typeof fetch;
  onUsage?: (usage: Record<string, unknown>, model: string) => void;
};

function validVerdicts(raw: unknown, batch: ScoutCandidate[]): ScoutVerdict[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(batch.map(x => x.key));
  const counts = new Map<string, number>();
  for (const row of raw) {
    if (row && typeof row.key === "string") counts.set(row.key, (counts.get(row.key) ?? 0) + 1);
  }
  return raw.filter((v): v is ScoutVerdict =>
    v && typeof v.key === "string" && known.has(v.key) && counts.get(v.key) === 1 &&
    Number.isInteger(v.score) && v.score >= 0 && v.score <= 100 &&
    CATEGORIES.includes(v.category) && typeof v.rationale === "string" && v.rationale.length <= 200
  ).map(v => ({ key: v.key, score: v.score, category: v.category, rationale: v.rationale }));
}

export function scoutPayload(batch: ScoutCandidate[]): string {
  return batch.map(item => [
    `[${item.key}]`, item.chatTitle ? `чат: ${item.chatTitle}` : "",
    item.text.replace(/\s+/g, " ").slice(0, 1200),
  ].filter(Boolean).join("\n")).join("\n\n---\n\n");
}

export class ScoutIncompleteError extends Error {
  readonly missing: number;
  constructor(missing: number) {
    super(`scout: OpenAI verdicts incomplete (${missing} missing)`);
    this.missing = missing;
    this.name = "ScoutIncompleteError";
  }
}

/** Retry only absent/invalid verdicts, never manufacture negative results.
 * A persistent failure is explicit; the caller must arrange durable replay.
 */
export async function classifyOpenAi(options: Options): Promise<ScoutVerdict[]> {
  const { key, system, batch, model = SCOUT_OPENAI_MODEL, fetcher = fetch } = options;
  if (!batch.length) return [];
  if (batch.length > 20 || new Set(batch.map(x => x.key)).size !== batch.length) {
    throw new Error("scout: invalid OpenAI batch");
  }
  if (!key.trim()) throw new Error("scout: missing OpenAI key");
  const accepted = new Map<string, ScoutVerdict>();
  for (let attempt = 0; attempt < 2; attempt++) {
    const pending = batch.filter(x => !accepted.has(x.key));
    if (!pending.length) break;
    const response = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(90000),
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ model, instructions: system, input: scoutPayload(pending),
        max_output_tokens: 8192, store: false,
        text: { format: { type: "json_schema", name: "scout_verdicts", strict: true, schema } },
      }),
    });
    if (!response.ok) throw new Error("scout: OpenAI HTTP " + response.status);
    // A malformed successful HTTP response is not a verdict. Use the same
    // bounded retry budget as an incomplete response; retain accepted keys.
    let data;
    try { data = await response.json(); } catch { continue; }
    if (!data || typeof data !== "object" || Array.isArray(data)) continue;
    if (data.usage && typeof data.usage === "object") {
      try { options.onUsage?.(data.usage, typeof data.model === "string" ? data.model : model); }
      catch { /* metering must not discard verdicts */ }
    }
    if (!Array.isArray(data.output)) continue;
    const parts = data.output.flatMap((o: { type?: string; content?: unknown }) =>
      o?.type === "message" && Array.isArray(o.content) ? o.content : []);
    if (parts.some((p: { type?: string }) => p?.type === "refusal")) {
      throw new Error("scout: OpenAI refused");
    }
    // An explicit refusal is terminal even if the surrounding response is incomplete.
    if (data.status !== "completed") continue;
    const raw = parts.filter((p: { type?: string; text?: unknown }) =>
      p?.type === "output_text" && typeof p.text === "string").map((p: { text: string }) => p.text).join("");
    let decoded: unknown;
    try { decoded = JSON.parse(raw)?.verdicts; } catch { continue; }
    for (const verdict of validVerdicts(decoded, pending)) accepted.set(verdict.key, verdict);
  }
  if (accepted.size !== batch.length) throw new ScoutIncompleteError(batch.length - accepted.size);
  return batch.map(x => accepted.get(x.key)!);
}

/** These attestations are set only after independent region/data review.
 * Reject configured proxies instead of using them to route OpenAI calls.
 */
export function scoutOpenAiGateFailure(env: Record<string, string | undefined>): "activation_gate" | "model_mismatch" | "threshold_mismatch" | null {
  if (env.SCOUT_PROVIDER !== "openai" ||
    env.SCOUT_OPENAI_REGION_VERIFIED !== "1" || env.SCOUT_OPENAI_DATA_VERIFIED !== "1" ||
    ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"].some(k => Boolean(env[k]?.trim()))) {
    return "activation_gate";
  }
  // The accepted migration uses this model and threshold. A smoke of one
  // configuration must not authorize a different live configuration.
  if ((env.SCOUT_OPENAI_MODEL || SCOUT_OPENAI_MODEL) !== SCOUT_OPENAI_MODEL) return "model_mismatch";
  if (env.SCOUT_MIN_SCORE?.trim() && Number(env.SCOUT_MIN_SCORE) !== 60) return "threshold_mismatch";
  return null;
}

export function scoutOpenAiApproved(env: Record<string, string | undefined>): boolean {
  return scoutOpenAiGateFailure(env) === null;
}

/** Remove stable chat/message IDs and common contact identifiers before transport.
 * This is minimization, not a guarantee that free text is anonymous.
 */
export function prepareScoutBatch(original: ScoutCandidate[]) {
  const keys = new Map<string, string>();
  const mask = (text: string) => text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[почта]")
    .replace(/(?:https?:\/\/|t\.me\/|www\.)[^\s]+/gi, "[ссылка]")
    .replace(/@[\w]{2,}/g, "[контакт]")
    .replace(/(?:\+?\d[\s()-]*){10,}/g, "[номер]")
    .replace(/\d(?:[\s-]?\d){5,}/g, "[номер]");
  const batch = original.map((item, index) => {
    const key = "s" + index;
    keys.set(key, item.key);
    return { key, text: mask(item.text) };
  });
  return {
    batch,
    restore: (verdicts: ScoutVerdict[]): ScoutVerdict[] =>
      verdicts.map(v => {
        const key = keys.get(v.key);
        if (key === undefined) throw new Error("scout: unknown opaque verdict key");
        return { ...v, key, rationale: mask(v.rationale) };
      }),
  };
}
