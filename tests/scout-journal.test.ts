import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createScoutJournal, recoverBeforeIntake } from "@/lib/scout/journal";
import { createBuffer } from "@/lib/scout/buffer";

const key = "ab".repeat(32);
const sample = { chatId: -100123, messageId: 1, text: "synthetic message only" };
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "scout-queue-test-"));
  return { dir, close: () => rmSync(dir, { recursive: true, force: true }) };
}
function timer() {
  return { set: () => 1, clear: () => {} };
}

test("scout journal: encrypted records survive recreation and are acknowledged", async () => {
  const f = fixture();
  try {
    const first = createScoutJournal<typeof sample>(f.dir, key);
    const b = createBuffer({ flushMs: 1000, maxBatch: 20, retryMs: 1000, journal: first, timer: timer(),
      onFlush: async () => { throw new Error("synthetic outage"); } });
    b.push(sample);
    await b.flush();
    assert.equal(b.size(), 1);
    await b.stop();
    const file = readdirSync(f.dir)[0];
    assert.ok(file.endsWith(".queue"));
    assert.equal(readFileSync(join(f.dir, file)).includes(Buffer.from(sample.text)), false);
    const received: (typeof sample)[] = [];
    const restarted = createBuffer({ flushMs: 1000, maxBatch: 20, retryMs: 1000,
      journal: createScoutJournal<typeof sample>(f.dir, key), timer: timer(),
      onFlush: async items => { received.push(...items); } });
    await restarted.flush();
    assert.deepEqual(received, [sample]);
    assert.deepEqual(readdirSync(f.dir), []);
    await restarted.stop();
  } finally { f.close(); }
});

test("scout journal: acknowledgement of old edit preserves newer message", () => {
  const f = fixture();
  try {
    const j = createScoutJournal<typeof sample>(f.dir, key);
    const updated = { ...sample, text: "new synthetic edit" };
    j.put(sample);
    j.put(updated);
    j.ack(sample);
    assert.deepEqual(j.load(), [updated]);
    j.ack(updated);
    assert.deepEqual(j.load(), []);
  } finally { f.close(); }
});

test("scout journal: tampered record fails closed without deleting file", () => {
  const f = fixture();
  try {
    const j = createScoutJournal<typeof sample>(f.dir, key);
    j.put(sample);
    const file = join(f.dir, readdirSync(f.dir)[0]);
    const data = readFileSync(file);
    data[data.length - 1] ^= 1;
    writeFileSync(file, data);
    assert.throws(() => j.load());
    assert.equal(readdirSync(f.dir).length, 1);
  } finally { f.close(); }
});

test("scout journal: capacity error does not overwrite existing messages", () => {
  const f = fixture();
  try {
    const j = createScoutJournal<typeof sample>(f.dir, key, 1);
    j.put(sample);
    assert.throws(() => j.put({ ...sample, messageId: 2 }), /capacity exceeded/);
    assert.deepEqual(j.load(), [sample]);
  } finally { f.close(); }
});

test("startup replay frees a full restored journal before new intake", async () => {
  const f = fixture();
  try {
    const j = createScoutJournal<typeof sample>(f.dir, key, 1);
    j.put(sample);
    assert.equal(j.hasCapacity(), false);
    const b = createBuffer({ flushMs: 1000, maxBatch: 20, retryMs: 1000, journal: j,
      timer: timer(), onFlush: async () => {} });
    await recoverBeforeIntake(b, j);
    assert.equal(j.hasCapacity(), true);
    b.push({ ...sample, messageId: 2 });
    assert.equal(j.hasCapacity(), false);
    await b.stop();
  } finally { f.close(); }
});

test("startup replay fails closed when the restored journal is still full", async () => {
  const f = fixture();
  try {
    const j = createScoutJournal<typeof sample>(f.dir, key, 1);
    j.put(sample);
    const b = createBuffer({ flushMs: 1000, maxBatch: 20, retryMs: 1000, journal: j,
      timer: timer(), onFlush: async () => { throw new Error("synthetic outage"); } });
    await assert.rejects(recoverBeforeIntake(b, j), /no capacity after startup replay/);
    assert.deepEqual(j.load(), [sample]);
    await b.stop();
  } finally { f.close(); }
});
