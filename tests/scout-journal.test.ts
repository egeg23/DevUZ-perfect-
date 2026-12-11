import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createScoutJournal, recoverBeforeIntake, STARTUP_RETRY_LIMIT } from "@/lib/scout/journal";
import { createBuffer } from "@/lib/scout/buffer";

const key = "ab".repeat(32);
const sample = { chatId: -100123, messageId: 1, text: "synthetic message only" };
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "scout-queue-test-"));
  return { dir, close: () => rmSync(dir, { recursive: true, force: true }) };
}
function timer() {
  let next = 1;
  const jobs = new Map<number, { fn: () => void; ms: number }>();
  return {
    set: (fn: () => void, ms: number) => { const id = next++; jobs.set(id, { fn, ms }); return id; },
    clear: (id: unknown) => { jobs.delete(id as number); },
    fireRetry(ms: number) {
      const pending = [...jobs].filter(([, job]) => job.ms === ms);
      assert.equal(pending.length, 1, "one scheduled backoff");
      const [id, job] = pending[0];
      jobs.delete(id);
      job.fn();
    },
  };
}
const tick = () => new Promise<void>(resolve => setImmediate(resolve));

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
    const clock = timer();
    let attempts = 0;
    const b = createBuffer({ flushMs: 1000, maxBatch: 20, retryMs: 60000, journal: j,
      timer: clock, onFlush: async () => { attempts++; throw new Error("synthetic outage"); } });
    const rejected = assert.rejects(recoverBeforeIntake(b, j), /no capacity after startup replay/);
    await tick();
    assert.equal(attempts, 1);
    for (let retry = 0; retry < STARTUP_RETRY_LIMIT; retry++) {
      assert.equal(j.hasCapacity(), false);
      assert.equal(attempts, retry + 1);
      clock.fireRetry(60000);
      await tick();
    }
    await rejected;
    assert.equal(attempts, STARTUP_RETRY_LIMIT + 1);
    assert.deepEqual(j.load(), [sample]);
    await b.stop();
  } finally { f.close(); }
});

test("full journal startup retains a poison record but isolates and saves its independent neighbour", async () => {
  const f = fixture();
  try {
    const j = createScoutJournal<typeof sample>(f.dir, key, 2);
    const other = { ...sample, messageId: 2 };
    j.put(sample);
    j.put(other);
    const clock = timer();
    const attempts: number[][] = [];
    const saved: number[] = [];
    const b = createBuffer({ flushMs: 1000, maxBatch: 20, retryMs: 60000, journal: j,
      timer: clock, onFlush: async batch => {
        attempts.push(batch.map(item => item.messageId));
        if (batch.some(item => item.messageId === 1)) throw new Error("scout: OpenAI refused");
        saved.push(...batch.map(item => item.messageId));
      } });
    let intakeReady = false;
    const recovered = recoverBeforeIntake(b, j).then(() => { intakeReady = true; });
    await tick();
    assert.equal(attempts.length, 1);
    assert.equal(intakeReady, false);
    assert.equal(j.hasCapacity(), false);
    // At most two isolated passes to reach the independent record, regardless
    // of filesystem ordering. Every failed pass observes the actual backoff.
    for (let retry = 0; retry < 2 && !intakeReady; retry++) {
      clock.fireRetry(60000);
      await tick();
    }
    await recovered;
    assert.equal(j.hasCapacity(), true);
    assert.deepEqual(saved, [2]);
    assert.deepEqual(j.load(), [sample]);
    assert.equal(b.failedCount(), 1);
    await b.stop();
  } finally { f.close(); }
});
