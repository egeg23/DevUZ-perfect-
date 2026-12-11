import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBuffer } from "@/lib/scout/buffer";
import { createScoutJournal } from "@/lib/scout/journal";
import { classifyOpenAi, prepareScoutBatch, SCOUT_OPENAI_MODEL } from "@/lib/scout/openai-classify";
import { SCOUT_OPENAI_SYSTEM } from "@/lib/scout/prompt";
import { processBatch, shouldNotify, type ScoutIo, type ScoutMessage } from "@/lib/scout/store";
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
