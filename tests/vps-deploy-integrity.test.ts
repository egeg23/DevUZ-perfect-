import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

test("one ignored AGENTS.md commit cannot strand a matching runtime image; runtime changes still reject", () => {
  const root = mkdtempSync(join(tmpdir(), "devuz-deploy-doc-race-"));
  const upstream = join(root, "upstream");
  const work = join(root, "work");
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const commit = (message: string) => {
    git(upstream, "add", ".");
    git(upstream, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", message);
    return git(upstream, "rev-parse", "HEAD");
  };
  try {
    mkdirSync(upstream);
    git(upstream, "init", "-q", "-b", "main");
    mkdirSync(join(upstream, "scripts"));
    // Isolate even the deployment lock; no .env means the script cannot reach Docker/systemd.
    writeFileSync(join(upstream, "scripts/vps-deploy.sh"),
      readFileSync(script, "utf8").replace("/tmp/devuz-deploy.lock", join(root, "lock")));
    writeFileSync(join(upstream, "AGENTS.md"), "first\n");
    writeFileSync(join(upstream, "runtime.txt"), "first\n");
    const runtime = commit("runtime");
    git(root, "clone", "-q", "--depth", "1", "file://" + upstream, work);
    writeFileSync(join(upstream, "AGENTS.md"), "second\n");
    const docs = commit("ignored instructions only");
    const run = (sha: string) => spawnSync("bash", [join(work, "scripts/vps-deploy.sh")], {
      env: { ...process.env, APP_DIR: work, BRANCH: "main", DEVUZ_DEPLOY_REEXEC: "", DEPLOY_IMAGE: "ghcr.io/test/devuz:" + sha },
      encoding: "utf8",
    });
    const valid = run(runtime);
    assert.equal(valid.status, 1);
    assert.match(valid.stderr, /Newer main changes only AGENTS.md/);
    assert.match(valid.stderr, /\.env/);
    assert.equal(git(work, "rev-parse", "HEAD"), runtime);
    assert.equal(git(work, "rev-parse", "origin/main"), docs);
    writeFileSync(join(upstream, "runtime.txt"), "second\n");
    const current = commit("runtime change");
    const stale = run(docs);
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /refusing stale deployment/);
    assert.doesNotMatch(stale.stderr, /\.env/);
    assert.equal(git(work, "rev-parse", "HEAD"), runtime);
    const exact = run(current);
    assert.equal(exact.status, 1);
    assert.match(exact.stderr, /\.env/);
    assert.equal(git(work, "rev-parse", "HEAD"), current);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
