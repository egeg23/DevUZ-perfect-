import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const script = resolve("scripts/vps-deploy.sh");

test("deployment rejects mismatched image target before touching server configuration", () => {
  const dir = mkdtempSync(join(tmpdir(), "devuz-deploy-sha-"));
  try {
    execFileSync("git", ["init", "-q", dir]);
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "synthetic"], { cwd: dir });
    const sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
    const run = (image: string) => spawnSync("bash", [script], {
      env: { ...process.env, APP_DIR: dir, DEVUZ_DEPLOY_REEXEC: "1", DEPLOY_IMAGE: image },
      encoding: "utf8",
    });
    const stale = run("ghcr.io/test/devuz:" + "0".repeat(40));
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /refusing stale deployment/);
    assert.doesNotMatch(stale.stderr, /\.env/);
    for (const image of ["", "ghcr.io/test/devuz:" + sha]) {
      const valid = run(image);
      assert.equal(valid.status, 1);
      // Deliberately no .env: proves the guard passed without reaching systemd/docker.
      assert.match(valid.stderr, /\.env/);
      assert.doesNotMatch(valid.stderr, /refusing stale deployment/);
    }
    execFileSync("bash", ["-n", script]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("deployment health checks JSON ok and actual baked short SHA, not just HTTP 2xx", () => {
  const source = readFileSync(script, "utf8");
  const line = source.split("\n").find(l => l.includes('node -e "fetch(') && l.includes('"$GIT_COMMIT"'));
  assert.ok(line);
  const probe = line.split('node -e "')[1].split('" "$GIT_COMMIT"')[0];
  for (const [httpOk, body, expected] of [
    [true, { ok: true, commit: "1234567" }, 0],
    [true, { ok: true, commit: "7654321" }, 1],
    [true, { ok: false, commit: "1234567" }, 1],
    [false, { ok: true, commit: "1234567" }, 1],
    [true, {}, 1],
  ] as const) {
    const mock = "globalThis.fetch=async()=>({ok:" + httpOk + ",json:async()=>(" + JSON.stringify(body) + ")});";
    const result = spawnSync(process.execPath, ["-e", mock + probe, "1234567"], { encoding: "utf8" });
    assert.equal(result.status, expected, JSON.stringify(body));
  }
});
