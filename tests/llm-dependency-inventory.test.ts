import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

test("LLM inventory finds tracked studio paths without exposing source or secret values", () => {
  const dir = mkdtempSync(join(tmpdir(), "devuz-llm-inventory-"));
  const script = resolve("scripts/llm-dependency-inventory.mjs");
  try {
    execFileSync("git", ["init", "-q", dir]);
    const file = (path: string, content: string) => {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), content);
    };
    file("lib/worker.ts", 'import { anthropic } from "@/lib/model-road"; const name = "claude-haiku-test";');
    file("lib/direct.ts", 'const key = process.env.ANTHROPIC_API_KEY; // SYNTHETIC_PRIVATE_VALUE');
    file("lib/clients/ignored.ts", "ANTHROPIC_API_KEY");
    file("scripts/protos/ignored.mjs", "ANTHROPIC_API_KEY");
    file("scripts/llm-dependency-inventory.mjs", "ANTHROPIC_API_KEY");
    file("lib/.env", "OPENAI_API_KEY=SYNTHETIC_PRIVATE_VALUE");
    execFileSync("git", ["add", "."], { cwd: dir });
    file("lib/untracked.ts", "ANTHROPIC_API_KEY");
    const output = execFileSync(process.execPath, [script], { cwd: dir, encoding: "utf8" });
    const report = JSON.parse(output);
    assert.deepEqual(report.shared_model_road, ["lib/worker.ts"]);
    assert.deepEqual(report.claude_model_reference, ["lib/worker.ts"]);
    assert.deepEqual(report.anthropic_key_reference, ["lib/direct.ts"]);
    assert.deepEqual(report.openai_reference, []);
    assert.ok(!output.includes("SYNTHETIC_PRIVATE_VALUE"));
    assert.ok(!output.includes("untracked.ts"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("LLM inventory runs on the full studio checkout and reports candidate paths", (t) => {
  const script = resolve("scripts/llm-dependency-inventory.mjs");
  const output = execFileSync(process.execPath, [script], {
    cwd: resolve("."),
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  const report: Record<string, string[]> = JSON.parse(output);
  assert.ok(report.anthropic_sdk.includes("package.json"), "SDK dependency must be visible");
  assert.ok(report.anthropic_key_reference.includes("app/api/chat/route.ts"), "known chat dependency must be visible");
  assert.ok(report.shared_model_road.includes("lib/model-road.ts") || report.shared_model_road.includes("lib/llm/route.ts") || report.shared_model_road.length > 0);
  for (const [category, paths] of Object.entries(report)) {
    assert.ok(Array.isArray(paths));
    assert.ok(paths.every((path) => typeof path === "string" && !path.split("/").some((part) => part.startsWith(".env"))));
    // Only filenames produced by git grep -l, never matching lines or values.
    t.diagnostic("LLM_INVENTORY " + category + " " + JSON.stringify(paths));
  }
});
