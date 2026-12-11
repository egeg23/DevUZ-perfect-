import { createRemoteJWKSet, jwtVerify } from "npm:jose@6.1.3";

const issuer = "https://token.actions.githubusercontent.com";
const audience = "devuz-callhelper-frankfurt-smoke";
const ref = "refs/heads/codex/callhelper-runtime-inspection";
const workflow = "egeg23/DevUZ-perfect-/.github/workflows/callhelper-frankfurt-smoke.yml@" + ref;
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"));

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  if (Deno.env.get("SB_REGION") !== "eu-central-1") return new Response(null, { status: 503 });
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return new Response(null, { status: 401 });
  try {
    const { payload } = await jwtVerify(token, keys, { issuer, audience, algorithms: ["RS256"] });
    if (payload.repository_id !== "1341825659" || payload.ref !== ref || payload.workflow_ref !== workflow) {
      return new Response(null, { status: 403 });
    }
  } catch {
    return new Response(null, { status: 401 });
  }

  try {
    const { key } = await request.json();
    if (typeof key !== "string" || !key.startsWith("sk-") || key.length > 500) {
      return new Response(null, { status: 400 });
    }
    const started = performance.now();
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      redirect: "error",
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        model: "gpt-5.4-mini", input: "Reply with exactly: DEVUZ_OK", store: false,
        max_output_tokens: 32, reasoning: { effort: "none" }, stream: true
      }),
    });
    if (!response.ok || !response.body) return Response.json({ providerStatus: response.status }, { status: 502 });
    let firstDeltaMs: number | null = null;
    let complete = false;
    let output = "";
    let tail = "";
    const decoder = new TextDecoder();
    for await (const bytes of response.body) {
      tail += decoder.decode(bytes, { stream: true });
      const lines = tail.split("\n");
      tail = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data: {")) continue;
        const event = JSON.parse(line.slice(6));
        if (event.type === "response.output_text.delta") {
          firstDeltaMs ??= Math.round(performance.now() - started);
          output += event.delta;
        }
        if (event.type === "response.completed") complete = true;
      }
    }
    const ok = complete && output.trim() === "DEVUZ_OK" && firstDeltaMs !== null;
    return Response.json({ ok, region: "eu-central-1", firstDeltaMs, completedMs: Math.round(performance.now() - started) },
      { status: ok ? 200 : 502, headers: { "cache-control": "no-store" } });
  } catch {
    return new Response(null, { status: 502 });
  }
});
