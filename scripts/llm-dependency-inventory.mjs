// Read-only inventory: tracked studio source, filenames only (never source lines).
// Run from a checkout: node scripts/llm-dependency-inventory.mjs
// This is a candidate list, not proof of runtime calls or production readiness.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const ROOTS = [
  "app", "lib", "bot", "scout", "scripts", "deploy", ".github/workflows",
  "package.json", "docker-compose.yml",
  ":(exclude)scripts/protos/**", ":(exclude)lib/clients/**",
  ":(exclude)lib/czechfarm/**", ":(exclude)app/api/czechfarm/**",
  ":(exclude)scripts/llm-dependency-inventory.mjs",
  ":(exclude)**/.env*", ":(exclude)**/package-lock.json",
];

const RULES = {
  anthropic_sdk: "@anthropic-ai/sdk",
  anthropic_key_reference: "ANTHROPIC_API_KEY",
  shared_model_road: "lib/model-road|model-road\\.ts",
  claude_model_reference: "claude-(opus|sonnet|haiku)",
  direct_anthropic_endpoint: "api\\.anthropic\\.com|api\\.proxyapi\\.ru/anthropic",
  openai_reference: "OPENAI_API_KEY|api\\.openai\\.com",
  qwen_route_reference: "QWEN_(SITES|LIVE|MODEL|BASE_URL)",
};

export function inventory(cwd = process.cwd()) {
  const result = {};
  for (const [name, pattern] of Object.entries(RULES)) {
    const proc = spawnSync("git", ["grep", "--no-color", "-z", "-l", "-I", "-E", "-e", pattern, "--", ...ROOTS], {
      cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
    });
    // git grep returns 1 for no matches. Never include stderr or source in errors.
    if (proc.error || ![0, 1].includes(proc.status)) {
      throw new Error("git grep failed for " + name);
    }
    result[name] = [...new Set(proc.stdout.split("\0").filter(Boolean))].sort();
  }
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(JSON.stringify(inventory(), null, 2));
  } catch {
    console.error("LLM inventory failed; run from a Git checkout with git installed.");
    process.exitCode = 1;
  }
}
