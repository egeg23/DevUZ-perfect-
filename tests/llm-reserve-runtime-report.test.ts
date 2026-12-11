import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { reserveRuntimeApproved } from "@/lib/llm/reserve";

test("runtime evidence matches the shared reserve gate without disclosing values", () => {
  const source = readFileSync("scripts/llm-reserve-runtime-report.mjs", "utf8");
  const approved = { LLM_RESERVE: "on", LLM_RESERVE_RUNTIME_APPROVED: "1", LLM_RESERVE_DATA_APPROVED: "1", LLM_RESERVE_SITES: "synthetic-private-site" };
  const cases: Record<string, string>[] = [{}, approved, {...approved, LLM_RESERVE: "off"}, {...approved, LLM_RESERVE_RUNTIME_APPROVED: ""}, {...approved, LLM_RESERVE_DATA_APPROVED: "0"}, {...approved, LLM_RESERVE_SITES: " , "}, ...["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"].map(k => ({...approved, [k]: "http://synthetic-private-proxy.invalid"}))];
  for (const item of cases) {
    const env: NodeJS.ProcessEnv = {...item, NODE_ENV: "test", OPENAI_API_KEY: "synthetic-private-key"};
    const line = execFileSync(process.execPath, ["--input-type=module"], {input: source, env, encoding: "utf8"}).trim();
    assert.ok(line.startsWith("LLM_RESERVE_RUNTIME_EVIDENCE "));
    const report = JSON.parse(line.slice("LLM_RESERVE_RUNTIME_EVIDENCE ".length));
    assert.deepEqual(Object.keys(report).sort(), ["data", "enabled", "localGateOpen", "proxy", "runtime", "sites"]);
    assert.ok(Object.values(report).every(v => typeof v === "boolean"));
    assert.equal(report.localGateOpen, reserveRuntimeApproved(env));
    assert.equal(report.sites, Boolean(env.LLM_RESERVE_SITES?.split(",").some(s => s.trim())));
    assert.ok(!line.includes("synthetic-private"));
  }
});

test("deployment collects evidence only after verified health, without blocking availability", () => {
  const script = readFileSync("scripts/vps-deploy.sh", "utf8");
  const health = script.indexOf("health commit verified");
  const probe = script.indexOf('timeout 10 docker compose exec -T web node --input-type=module');
  assert.ok(health >= 0 && probe > health);
  assert.ok(script.includes("LLM_RESERVE_RUNTIME_EVIDENCE unavailable"));
});
