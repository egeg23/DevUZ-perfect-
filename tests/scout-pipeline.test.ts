import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBuffer } from "@/lib/scout/buffer";
import { createScoutJournal } from "@/lib/scout/journal";
import { classifyOpenAi, prepareScoutBatch, SCOUT_OPENAI_MODEL } from "@/lib/scout/openai-classify";
import { SCOUT_OPENAI_SYSTEM } from "@/lib/scout/prompt";
import { processBatch, shouldNotify, resendUnnotifiedSignals, noticeFrom, type SignalInput, type ScoutIo, type ScoutMessage } from "@/lib/scout/store";
import type { ScoutCandidate } from "@/lib/scout/classify";
import { scoutUsage } from "@/lib/scout/usage";

// No real provider, database, Telegram session or client messaging.
// Compose the actual queue, privacy transform, API parser, and signal pipeline.
test("Scout isolated pipeline: outage, durable replay, complete verdicts, threshold and no duplicate notices", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scout-pipeline-"));
  const key = "ab".repeat(32);
  const priorScore = process.env.SCOUT_MIN_SCORE;
  process.env.SCOUT_MIN_SCORE = "60";
  const messages: ScoutMessage[] = ["Альфа", "Бета", "Гамма"].map((marker, index) => ({
    chatId: -1001234567890, messageId: index + 1,
    chatTitle: "Synthetic private title", chatUsername: null,
    authorTelegramId: null, authorUsername: null,
    text: "Нужен интернет-магазин для сети аптек, кто может взяться? " + marker + " @fixture_contact",
  }));
  const persisted = new Map<number, number>();
  const notices: number[] = [];
  const marked: string[] = [];
  const io: ScoutIo = {
    save: async signal => {
      if (persisted.has(signal.messageId)) return { outcome: "duplicate" };
      persisted.set(signal.messageId, signal.score);
      return { outcome: "inserted", id: String(signal.messageId) };
    },
    notify: async notice => {
      if (!shouldNotify(notice.score, notice.category)) return "skipped";
      notices.push(notice.score);
      return "sent";
    },
    markSent: async id => { marked.push(id); },
    markFailed: async () => { throw new Error("unexpected notification failure"); },
  };
  let outage = true;
  let successfulResponses = 0;
  const requestInputs: string[] = [];
  const usage: ReturnType<typeof scoutUsage>[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.instructions, SCOUT_OPENAI_SYSTEM);
    assert.equal(body.model, SCOUT_OPENAI_MODEL);
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.doesNotMatch(body.input, /Synthetic private title|1001234567890|fixture_contact/);
    if (outage) return new Response("", { status: 503 });
    requestInputs.push(body.input);
    const verdicts = String(body.input).split("\n\n---\n\n").map(item => {
      const opaque = /^\[(s\d+)\]/.exec(item);
      assert.ok(opaque);
      return {
        key: opaque[1],
        score: item.includes("Альфа") ? 60 : item.includes("Бета") ? 59 : 25,
        category: item.includes("Гамма") ? "субподряд" : "магазин",
        rationale: "synthetic",
      };
    });
    // The first healthy response intentionally omits one verdict.
    successfulResponses++;
    const returned = successfulResponses === 1 ? verdicts.slice(0, -1) : verdicts;
    return new Response(JSON.stringify({
      status: "completed", model: SCOUT_OPENAI_MODEL,
      usage: { input_tokens: 12, output_tokens: 8, input_tokens_details: { cached_tokens: 4 } },
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ verdicts: returned }) }] }],
    }));
  };
  const classify = async (batch: ScoutCandidate[]) => {
    const prepared = prepareScoutBatch(batch);
    return prepared.restore(await classifyOpenAi({
      key: "synthetic-not-a-secret", system: SCOUT_OPENAI_SYSTEM, batch: prepared.batch, fetcher,
      onUsage: u => { usage.push(scoutUsage(u)); },
    }));
  };
  const open = () => {
    const journal = createScoutJournal<ScoutMessage>(dir, key);
    // Manual timer: no real waiting or background retries in this test.
    const buffer = createBuffer({
      maxBatch: 20, flushMs: 1000, retryMs: 60000, journal,
      timer: { set: () => 1, clear: () => {} },
      onFlush: async batch => {
        const run = await processBatch(batch, classify, { io, requireComplete: true });
        assert.equal(run.classified, run.passedPrefilter);
      },
    });
    return { journal, buffer };
  };
  try {
    const first = open();
    for (const message of messages) first.buffer.push(message);
    await first.buffer.flush();
    assert.equal(first.buffer.failedCount(), 3);
    assert.equal(first.journal.load().length, 3);
    assert.equal(persisted.size, 0);
    assert.deepEqual(notices, []);
    await first.buffer.stop(); // still failing: records must survive

    outage = false;
    const restarted = open();
    await restarted.buffer.flush();
    assert.equal(restarted.buffer.size(), 0);
    assert.equal(restarted.buffer.failedCount(), 0);
    assert.deepEqual(restarted.journal.load(), []);
    assert.equal(requestInputs.length, 2);
    assert.equal((requestInputs[0].match(/^\[s\d+\]/gm) ?? []).length, 3);
    assert.equal((requestInputs[1].match(/^\[s\d+\]/gm) ?? []).length, 1);
    assert.deepEqual([...persisted.entries()].sort((a, b) => a[0] - b[0]), [[1, 60], [2, 59], [3, 25]]);
    assert.deepEqual([...notices].sort((a, b) => a - b), [25, 60]);
    assert.deepEqual([...marked].sort(), ["1", "3"]);
    assert.deepEqual(usage, Array.from({ length: 2 }, () => ({
      input_tokens: 8, output_tokens: 8, cache_read_tokens: 4, cache_write_tokens: 0,
    })));

    // Re-delivery of already persisted messages is not another internal notice.
    for (const message of messages) restarted.buffer.push(message);
    await restarted.buffer.flush();
    assert.deepEqual(restarted.journal.load(), []);
    assert.equal(persisted.size, 3);
    assert.equal(notices.length, 2);
    assert.equal(marked.length, 2);
    assert.equal(successfulResponses, 3);
    await restarted.buffer.stop();
  } finally {
    if (priorScore === undefined) delete process.env.SCOUT_MIN_SCORE;
    else process.env.SCOUT_MIN_SCORE = priorScore;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Scout isolated pipeline: failed internal delivery is retried from saved signal, not duplicate intake", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scout-delivery-"));
  const key = "cd".repeat(32);
  const oldChannel = process.env.TELEGRAM_SCOUT_CHANNEL_ID;
  const oldScore = process.env.SCOUT_MIN_SCORE;
  process.env.TELEGRAM_SCOUT_CHANNEL_ID = "synthetic-only";
  process.env.SCOUT_MIN_SCORE = "60";
  const message: ScoutMessage = {
    chatId: -1001234567890, messageId: 42, chatTitle: "Synthetic",
    chatUsername: null, authorTelegramId: null, authorUsername: null,
    text: "Нужен интернет-магазин для сети аптек, кто может взяться?",
  };
  let saved: SignalInput | undefined;
  let saveCalls = 0;
  let notifyCalls = 0;
  let attempts = 0;
  let delivered = false;
  const io: ScoutIo = {
    save: async input => {
      saveCalls++;
      if (saved) return { outcome: "duplicate" };
      saved = input;
      return { outcome: "inserted", id: "fixture-42" };
    },
    notify: async notice => {
      assert.equal(shouldNotify(notice.score, notice.category), true);
      notifyCalls++;
      return notifyCalls === 1 ? "failed" : "sent";
    },
    markSent: async id => { assert.equal(id, "fixture-42"); delivered = true; },
    markFailed: async (id, count) => { assert.equal(id, "fixture-42"); attempts = count; },
  };
  const open = () => {
    const journal = createScoutJournal<ScoutMessage>(dir, key);
    const buffer = createBuffer({
      maxBatch: 20, flushMs: 1000, retryMs: 60000, journal,
      timer: { set: () => 1, clear: () => {} },
      onFlush: async batch => {
        const run = await processBatch(batch, async candidates => candidates.map(c => ({
          key: c.key, score: 60, category: "магазин", rationale: "synthetic",
        })), { io, requireComplete: true });
        assert.equal(run.classified, 1);
      },
    });
    return { journal, buffer };
  };
  try {
    const first = open();
    first.buffer.push(message);
    await first.buffer.flush();
    assert.ok(saved);
    assert.equal(saveCalls, 1);
    assert.equal(notifyCalls, 1);
    assert.equal(attempts, 1);
    assert.equal(delivered, false);
    assert.deepEqual(first.journal.load(), []); // durable DB row owns delivery retry
    await first.buffer.stop();

    const restarted = open();
    restarted.buffer.push(message);
    await restarted.buffer.flush();
    assert.equal(saveCalls, 2);
    assert.equal(notifyCalls, 1); // duplicate input must not send directly
    assert.deepEqual(restarted.journal.load(), []);
    await restarted.buffer.stop();

    const resendIo = {
      load: async () => {
        if (!saved || delivered) return [];
        const n = noticeFrom(saved);
        return [{
          id: "fixture-42", chat_title: n.chatTitle, message_link: n.link,
          author_username: n.authorUsername, excerpt: n.excerpt,
          score: n.score, category: n.category, rationale: n.rationale,
          notify_attempts: attempts,
        }];
      },
      notify: io.notify, markSent: io.markSent, markFailed: io.markFailed,
    };
    assert.deepEqual(await resendUnnotifiedSignals(resendIo), { sent: 1, failed: 0 });
    assert.equal(delivered, true);
    assert.equal(notifyCalls, 2);
    assert.deepEqual(await resendUnnotifiedSignals(resendIo), { sent: 0, failed: 0 });
    assert.equal(notifyCalls, 2);
  } finally {
    if (oldChannel === undefined) delete process.env.TELEGRAM_SCOUT_CHANNEL_ID;
    else process.env.TELEGRAM_SCOUT_CHANNEL_ID = oldChannel;
    if (oldScore === undefined) delete process.env.SCOUT_MIN_SCORE;
    else process.env.SCOUT_MIN_SCORE = oldScore;
    rmSync(dir, { recursive: true, force: true });
  }
});


test("Scout isolated pipeline: partial database outage across restart preserves unsaved candidates", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scout-db-replay-"));
  const key = "ef".repeat(32);
  const priorScore = process.env.SCOUT_MIN_SCORE;
  process.env.SCOUT_MIN_SCORE = "60";
  const messages: ScoutMessage[] = [1, 2, 3].map(messageId => ({
    chatId: -1001234567890, messageId, chatTitle: "Synthetic",
    chatUsername: null, authorTelegramId: null, authorUsername: null,
    text: "Нужен интернет-магазин для сети аптек, кто может взяться?",
  }));
  const persisted = new Map<number, SignalInput>();
  const notified: number[] = [];
  const marked: string[] = [];
  let failSecond = true;
  const io: ScoutIo = {
    save: async signal => {
      if (persisted.has(signal.messageId)) return { outcome: "duplicate" };
      if (signal.messageId === 2 && failSecond) return { outcome: "failed" };
      persisted.set(signal.messageId, signal);
      return { outcome: "inserted", id: String(signal.messageId) };
    },
    notify: async notice => {
      assert.equal(shouldNotify(notice.score, notice.category), true);
      notified.push(notice.score);
      return "sent";
    },
    markSent: async id => { marked.push(id); },
    markFailed: async () => { throw new Error("unexpected notification failure"); },
  };
  const open = () => {
    const journal = createScoutJournal<ScoutMessage>(dir, key);
    const buffer = createBuffer({
      maxBatch: 20, flushMs: 1000, retryMs: 60000, journal,
      timer: { set: () => 1, clear: () => {} },
      onFlush: async batch => {
        await processBatch(batch, async candidates => candidates.map(c => ({
          key: c.key, score: 60 + Number(c.key.split(":")[1]),
          category: "магазин", rationale: "synthetic",
        })), { io, requireComplete: true });
      },
    });
    return { journal, buffer };
  };
  try {
    const first = open();
    for (const message of messages) first.buffer.push(message);
    await first.buffer.flush();
    assert.deepEqual([...persisted.keys()].sort(), [1, 3]);
    assert.deepEqual([...marked].sort(), ["1", "3"]);
    assert.deepEqual([...notified].sort(), [61, 63]);
    // A partial save must not acknowledge the batch as a completed pass.
    assert.deepEqual(first.journal.load().map(m => m.messageId).sort(), [1, 2, 3]);
    assert.equal(first.buffer.failedCount(), 3);
    await first.buffer.stop();
    assert.ok(first.journal.load().some(m => m.messageId === 2));
    assert.equal(notified.length, 2);

    failSecond = false;
    const restarted = open();
    await restarted.buffer.flush();
    assert.deepEqual([...persisted.keys()].sort(), [1, 2, 3]);
    assert.deepEqual([...marked].sort(), ["1", "2", "3"]);
    assert.deepEqual([...notified].sort(), [61, 62, 63]);
    assert.deepEqual(restarted.journal.load(), []);
    assert.equal(restarted.buffer.failedCount(), 0);

    for (const message of messages) restarted.buffer.push(message);
    await restarted.buffer.flush();
    assert.equal(persisted.size, 3);
    assert.equal(notified.length, 3);
    assert.equal(marked.length, 3);
    assert.deepEqual(restarted.journal.load(), []);
    await restarted.buffer.stop();
  } finally {
    if (priorScore === undefined) delete process.env.SCOUT_MIN_SCORE;
    else process.env.SCOUT_MIN_SCORE = priorScore;
    rmSync(dir, { recursive: true, force: true });
  }
});
