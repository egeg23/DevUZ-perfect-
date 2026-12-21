import assert from "node:assert/strict";
import { test } from "node:test";

test("NL: OpenAI напрямую, при 503 только ProxyAPI и никогда старый маршрут", async () => {
  const prior = { ...process.env };
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  try {
    for (const name of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy",
      "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_URL"]) delete process.env[name];
    Object.assign(process.env, {
      LLM_RESERVE: "on", LLM_RESERVE_RUNTIME_APPROVED: "1", LLM_RESERVE_DATA_APPROVED: "1",
      LLM_RESERVE_SITES: "health,qualify-chat,scout-classify,qualify-outreach",
      LLM_MAIN: "openai", OPENAI_API_KEY: "synthetic-direct", PROXYAPI_KEY: "synthetic-gateway",
      ANTHROPIC_API_KEY: "synthetic-sdk", MODEL_ROAD: "proxyapi",
    });
    const hosts: string[] = [];
    let outage = false;
    globalThis.fetch = async (target, init) => {
      const url = new URL(target instanceof Request ? target.url : String(target));
      const headers = new Headers(init?.headers);
      hosts.push(url.hostname);
      assert.equal(headers.has("x-api-key"), false);
      if (url.hostname === "api.openai.com") {
        assert.equal(headers.get("authorization"), "Bearer synthetic-direct");
        assert.equal(JSON.parse(String(init?.body)).store, false);
        if (outage) return new Response("busy", { status: 503 });
        return Response.json({ id: "result", choices: [{ message: { content: "ok" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 4, completion_tokens: 1 } });
      }
      assert.equal(url.hostname, "api.proxyapi.ru");
      assert.equal(headers.get("authorization"), "Bearer synthetic-gateway");
      return Response.json({ id: "msg_ok", type: "message", role: "assistant", content: [{ type: "text", text: "ok" }],
        stop_reason: "end_turn", usage: { input_tokens: 4, output_tokens: 1 } });
    };
    const { anthropic, currentModelRoad, modelFetch } = await import("@/lib/model-road");
    const ask = (site: string) => anthropic(site, { maxRetries: 0 }).messages.create({
      model: "claude-haiku-5-5", max_tokens: 20, messages: [{ role: "user", content: "ok" }],
    });
    for (const site of ["qualify-chat", "qualify-outreach", "scout-classify"]) await ask(site);
    assert.deepEqual(hosts, Array(3).fill("api.openai.com"));
    assert.equal(currentModelRoad().road, "openai");
    outage = true;
    await ask("qualify-chat");
    assert.deepEqual(hosts.slice(3), ["api.openai.com", "api.proxyapi.ru"]);
    assert.equal(currentModelRoad().road, "proxyapi");
    await modelFetch("https://api.anthropic.com/v1/messages", { method: "POST", body: "{}" });
    assert.deepEqual(hosts.slice(5), ["api.proxyapi.ru"]);
    // Возврат после паузы и недоступный ключ не должны остаться незаметными.
    outage = false;
    clock += 180_000;
    await ask("qualify-chat");
    assert.equal(currentModelRoad().road, "openai");
    delete process.env.OPENAI_API_KEY;
    clock += 90_000;
    await ask("qualify-chat");
    assert.deepEqual(hosts.slice(6), ["api.openai.com", "api.proxyapi.ru"]);
    assert.equal(currentModelRoad().road, "proxyapi");
  } finally {
    Date.now = realNow;
    globalThis.fetch = realFetch;
    for (const key of Object.keys(process.env)) if (!(key in prior)) delete process.env[key];
    Object.assign(process.env, prior);
  }
});
