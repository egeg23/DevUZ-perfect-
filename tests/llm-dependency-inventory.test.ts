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
