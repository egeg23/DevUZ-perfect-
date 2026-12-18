import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { GOAL_MS, openArchive, type Clearance } from "@/scripts/callhelper/box-archive";

function fixture() {
  const now = Date.now();
  const id = randomUUID();
  const grant: Clearance = {
    purpose: "devuz-box-training", organization: randomUUID(), operatorBasis: randomUUID(),
    callerBasis: randomUUID(), niche: "auto_new", professional: true, validFrom: now - 60_000,
    capturedAt: now - 5_000, endedAt: now, deleteAt: now + 60_000, approvedMs: 0,
  };
  const registry = new Map<string, Clearance>([[id, grant]]);
  const archive = openArchive(":memory:", randomBytes(32), (ref) => registry.get(ref) ?? null);
  return { id, grant, registry, archive };
}

test("Box rejects missing, stale or mismatched scope before reading bytes", async (t) => {
  const { id, grant, registry, archive } = fixture();
  t.after(archive.close);
  const empty = Buffer.alloc(0);
  await assert.rejects(archive.save(randomUUID(), empty), /outside scope/);
  for (const change of [
    { purpose: "hints" }, { professional: false }, { operatorBasis: "" }, { callerBasis: "" },
    { callerBasis: grant.operatorBasis }, { organization: "" }, { niche: "unknown" },
    { deleteAt: Date.now() }, { validFrom: grant.capturedAt + 1 },
  ]) {
    registry.set(id, { ...grant, ...change } as Clearance);
    await assert.rejects(archive.save(id, empty), /outside scope/);
  }
  registry.set(id, grant);
  await assert.rejects(archive.save(id, empty), /invalid size/);
  archive.withdraw(id);
  await assert.rejects(archive.save(id, empty), /outside scope/);
  assert.equal(archive.progress().remainingMs, 36_000_000_000);
});

const media = ["ffmpeg", "ffprobe"].every((cmd) => spawnSync(cmd, ["-version"]).status === 0);
function webm(channels = 2) {
  return execFileSync("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "sine=frequency=600:duration=1", "-ac", String(channels),
    "-c:a", "libopus", "-b:a", "32k", "-f", "webm", "pipe:1",
  ]);
}

test("Box round trip, exact deduplication, review, integrity and withdrawal", { skip: !media }, async (t) => {
  const { id, grant, registry, archive } = fixture();
  t.after(archive.close);
  await assert.rejects(archive.save(id, webm(1)), /stereo/);
  const original = webm();
  const { ms } = await archive.save(id, original);
  assert.ok(Math.abs(ms - 1000) < 30);
  const other = randomUUID();
  registry.set(other, { ...grant, niche: "websites" });
  await assert.rejects(archive.save(other, original), /UNIQUE/);
  const object = archive.objectFor(id);
  assert.equal(object.niche, "auto_new");
  assert.match(object.name, /^[a-f0-9]{64}\.box$/);
  assert.equal(archive.progress().storedMs, ms);
  assert.equal(archive.progress().approvedMs, 0);
  assert.throws(() => archive.restore(id), /reviewed/);
  grant.approvedMs = ms;
  assert.deepEqual(archive.progress().byNicheMs, { auto_new: ms });
  assert.equal(archive.progress().remainingMs, GOAL_MS - ms);
  assert.deepEqual(archive.restore(id, object.data), archive.restore(id));
  assert.equal(archive.restore(id).subarray(0, 4).toString(), "OggS");
  object.data[20] ^= 1;
  assert.throws(() => archive.restore(id, object.data));
  registry.set(id, { ...grant, organization: randomUUID() });
  assert.throws(() => archive.restore(id));
  assert.equal(archive.progress().approvedMs, 0);
  archive.withdraw(id);
  registry.set(id, grant);
  assert.throws(() => archive.objectFor(id));
  await assert.rejects(archive.save(id, original), /outside scope/);
  assert.equal(archive.progress().storedMs, 0);
});

test("Box expires the local copy and blocks an old external copy", { skip: !media }, async (t) => {
  const { id, grant, archive } = fixture();
  t.after(archive.close);
  grant.approvedMs = (await archive.save(id, webm())).ms;
  const remote = archive.objectFor(id).data;
  t.mock.method(Date, "now", () => grant.deleteAt);
  assert.equal(Number(archive.purge()), 1);
  assert.throws(() => archive.restore(id, remote));
  assert.equal(archive.progress().storedMs, 0);
});
