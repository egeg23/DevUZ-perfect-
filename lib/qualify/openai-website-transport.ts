import { websiteOpenAiRequest } from "@/lib/qualify/openai-website-contract";
import { readWebsiteOpenAiStream, type WebsiteUsageSink } from "@/lib/qualify/openai-website-stream";

type Json = Record<string, unknown>;
type Env = Record<string, string | undefined>;
type FetchLike = (url: string, init: RequestInit & { dispatcher?: unknown }) => Promise<Response>;
export type WebsiteOpenAiConfig = { model: string; apiKey: string };
export class WebsiteOpenAiUnavailable extends Error {
  readonly status: number | null;

  constructor(status: number | null = null) {
    super("website OpenAI unavailable");
    this.name = "WebsiteOpenAiUnavailable";
    this.status = status;
  }
}

/** Opt-in only after independent verification of the runtime region and data processing.
 * These flags record an approval; they do NOT prove the actual region.
 * Never silently fall back to a different provider for an enabled OpenAI site.
 */
export function websiteOpenAiEnabled(env: Env = process.env): boolean {
  return env.SITE_CHAT_OPENAI_ENABLED === "1";
}

/** Deliberately stricter than legacy shared egress: no configured proxy. */
function websiteProxyConfigured(env: Env = process.env): boolean {
  return Boolean(env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy || env.ALL_PROXY || env.all_proxy);
}

export function websiteOpenAiConfig(env: Env = process.env): WebsiteOpenAiConfig | null {
  if (!websiteOpenAiEnabled(env) ||
      env.SITE_CHAT_OPENAI_RUNTIME_APPROVED !== "1" ||
      env.SITE_CHAT_OPENAI_DATA_APPROVED !== "1" || websiteProxyConfigured(env)) return null;
  const model = env.SITE_CHAT_OPENAI_MODEL?.trim();
  const apiKey = env.OPENAI_API_KEY?.trim();
  return model && apiKey ? { model, apiKey } : null;
}

/** Website transport: fixed official endpoint, no redirects, no provider fallback,
 * no retries after partial output, no raw provider error body in logs.
 * The caller still applies ReplyGuard and validates the final qualification.
 */
export async function websiteOpenAiTurn(
  config: WebsiteOpenAiConfig,
  body: Json,
  onText: (text: string) => void,
  fetchImpl: FetchLike = (url, init) => fetch(url, init),
  egress: { proxied: () => boolean; direct: () => unknown } = {
    proxied: websiteProxyConfigured, direct: () => null,
  },
  onUsage?: WebsiteUsageSink,
): Promise<Json> {
  // Recheck at send time. A direct dispatcher is not evidence of approved egress.
  if (egress.proxied()) throw new WebsiteOpenAiUnavailable();
  const request = {
    ...websiteOpenAiRequest(body, config.model),
    stream: true,
    stream_options: { include_usage: true },
    store: false,
  };
  let response: Response;
  try {
    response = await fetchImpl("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new WebsiteOpenAiUnavailable();
  }
  if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("text/event-stream")) {
    void response.body?.cancel().catch(() => undefined);
    throw new WebsiteOpenAiUnavailable(response.status);
  }
  try {
    return await readWebsiteOpenAiStream(response.body, config.model, onText, onUsage);
  } catch {
    throw new WebsiteOpenAiUnavailable();
  }
}
