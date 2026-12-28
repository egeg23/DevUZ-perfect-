import assert from "node:assert/strict";
import { test } from "node:test";

import { createBuffer, safeRetryReason, type BufferedMessage } from "@/lib/scout/buffer";

type Msg = BufferedMessage & { text: string };

/** Управляемое время: тест не должен ждать настоящее окно. */
function fakeTimer() {
  const jobs = new Map<number, () => void>();
  let next = 1;
  return {
    api: {
      set: (fn: () => void) => {
        const id = next++;
        jobs.set(id, fn);
        return id;
      },
      clear: (handle: unknown) => {
        jobs.delete(handle as number);
      },
    },
    /** Наступило окно. */
    fire() {
      const all = [...jobs.values()];
      jobs.clear();
      for (const job of all) job();
    },
    pending: () => jobs.size,
  };
}

const msg = (chatId: number, messageId: number, text = "текст"): Msg => ({
  chatId,
  messageId,
  text,
});

test("пачка уходит по истечении окна", async () => {
  const sent: Msg[][] = [];
  const clock = fakeTimer();
  const buffer = createBuffer<Msg>({
    flushMs: 1000,
    maxBatch: 10,
    timer: clock.api,
    onFlush: async (batch) => {
      sent.push(batch);
    },
  });

  buffer.push(msg(-100, 1));
  buffer.push(msg(-100, 2));
  assert.equal(sent.length, 0, "до окна ничего не уходит");

  clock.fire();
  await buffer.flush();

  assert.equal(sent.length, 1);
  assert.deepEqual(
    sent[0].map((m) => m.messageId),
    [1, 2],
  );
});

test("полная пачка уходит не дожидаясь окна", async () => {
  const sent: Msg[][] = [];
  const clock = fakeTimer();
  const buffer = createBuffer<Msg>({
    flushMs: 100000,
    maxBatch: 3,
    timer: clock.api,
    onFlush: async (batch) => {
      sent.push(batch);
    },
  });

  buffer.push(msg(-100, 1));
  buffer.push(msg(-100, 2));
  buffer.push(msg(-100, 3));
  await buffer.flush();

  assert.equal(sent.length, 1, "окно не понадобилось");
  assert.equal(sent[0].length, 3);
  assert.equal(clock.pending(), 0, "таймер снят, иначе выстрелит впустую");
});

/**
 * Клиент присылает одно и то же сообщение чаще, чем кажется: при
 * переподключении, при правке, при повторной доставке апдейта. Дубль в
 * пачке — это дубль в ленте оператора и лишний вызов модели.
 */
test("повтор одного сообщения не задваивает пачку", async () => {
  const sent: Msg[][] = [];
  const clock = fakeTimer();
  const buffer = createBuffer<Msg>({
    flushMs: 1000,
    maxBatch: 10,
    timer: clock.api,
    onFlush: async (batch) => {
      sent.push(batch);
    },
  });

  buffer.push(msg(-100, 7, "первая версия"));
  buffer.push(msg(-100, 7, "правленая версия"));
  buffer.push(msg(-200, 7, "другой чат, тот же номер"));

  assert.equal(buffer.size(), 2, "разные чаты не схлопываются");

  clock.fire();
  await buffer.flush();

  assert.equal(sent[0].length, 2);
  assert.equal(
    sent[0].find((m) => m.chatId === -100)?.text,
    "правленая версия",
    "остаётся последняя редакция",
  );
});

/**
 * Главная проверка файла.
 *
 * Разбор пачки занимает секунды, и за это время окно успевает истечь
 * снова. Две одновременные отправки читают и очищают один накопитель:
 * часть сообщений уходит дважды, часть теряется. Проверяем, что вторая
 * отправка ждёт первую.
 */
test("отправки не идут внахлёст", async () => {
  const order: string[] = [];
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });

  const clock = fakeTimer();
  const buffer = createBuffer<Msg>({
    flushMs: 1000,
    maxBatch: 2,
    timer: clock.api,
    onFlush: async (batch) => {
      order.push(`начало ${batch.map((m) => m.messageId).join(",")}`);
      if (batch.length === 2) await blocked;
      order.push(`конец ${batch.map((m) => m.messageId).join(",")}`);
    },
  });

  buffer.push(msg(-100, 1));
  buffer.push(msg(-100, 2)); // пачка полна — отправка началась и висит

  buffer.push(msg(-100, 3));
  buffer.push(msg(-100, 4)); // вторая пачка полна, но первая ещё в полёте

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(order, ["начало 1,2"], "вторая пачка не начиналась");

  release();
  await buffer.flush();

  assert.deepEqual(order, ["начало 1,2", "конец 1,2", "начало 3,4", "конец 3,4"]);
});

test("падение разбора не роняет накопитель и не зацикливает сообщение", async () => {
  const attempts: number[][] = [];
  const clock = fakeTimer();
  const buffer = createBuffer<Msg>({
    flushMs: 1000,
    maxBatch: 10,
    timer: clock.api,
    onFlush: async (batch) => {
      attempts.push(batch.map((m) => m.messageId));
      throw new Error("модель недоступна");
    },
  });

  buffer.push(msg(-100, 1));
  clock.fire();
  await buffer.flush();

  buffer.push(msg(-100, 2));
  clock.fire();
  await buffer.flush();

  // Сломавшее разбор сообщение не возвращается в накопитель: возврат
  // выглядел бы заботливее, но означал бы вечный цикл на нём.
  assert.deepEqual(attempts, [[1], [2]]);
  assert.equal(buffer.size(), 0);
});

test("остановка сливает остаток и больше ничего не принимает", async () => {
  const sent: number[][] = [];
  const clock = fakeTimer();
  const buffer = createBuffer<Msg>({
    flushMs: 100000,
    maxBatch: 10,
    timer: clock.api,
    onFlush: async (batch) => {
      sent.push(batch.map((m) => m.messageId));
    },
  });

  buffer.push(msg(-100, 1));
  await buffer.stop();

  assert.deepEqual(sent, [[1]], "остаток не потерян");

  buffer.push(msg(-100, 2));
  assert.equal(buffer.size(), 0, "после остановки не принимает");
});

test("retry mode retains failed batches and waits before retrying", async () => {
  const clock = fakeTimer();
  const attempts: string[][] = [];
  const buffer = createBuffer<Msg>({
    flushMs: 1000, maxBatch: 2, retryMs: 60000, timer: clock.api,
    onFlush: async batch => {
      attempts.push(batch.map(m => m.text));
      if (attempts.length === 1) throw new Error("temporary failure");
    },
  });
  buffer.push(msg(-100, 1, "original"));
  clock.fire();
  await buffer.flush();
  assert.equal(buffer.size(), 1);
  buffer.push(msg(-100, 1, "new revision"));
  buffer.push(msg(-100, 2, "second"));
  await buffer.flush();
  assert.equal(attempts.length, 1, "no retry storm while backoff is active");
  clock.fire();
  await buffer.flush();
  assert.deepEqual(attempts, [["original"], ["new revision"], ["second"]]);
  assert.equal(buffer.failedCount(), 0);
  assert.equal(buffer.size(), 0);
});

test("retry mode reports unresolved in-memory messages at shutdown", async () => {
  const clock = fakeTimer();
  const buffer = createBuffer<Msg>({
    flushMs: 1000, maxBatch: 10, retryMs: 60000, timer: clock.api,
    onFlush: async () => { throw new Error("persistent failure"); },
  });
  buffer.push(msg(-100, 1));
  await assert.rejects(buffer.stop(), /pending batch remains/);
  assert.equal(buffer.size(), 1);
});

test("retry isolates a persistent poison message and lets independent messages finish", async () => {
  const clock = fakeTimer();
  const attempts: number[][] = [];
  const stored = new Map<number, Msg>();
  const buffer = createBuffer<Msg>({
    flushMs: 1000, maxBatch: 2, retryMs: 60000, timer: clock.api,
    journal: {
      load: () => [],
      put: item => { stored.set(item.messageId, item); },
      ack: item => { stored.delete(item.messageId); },
    },
    onFlush: async batch => {
      attempts.push(batch.map(m => m.messageId));
      if (batch.some(m => m.messageId === 1)) throw new Error("persistent failure");
    },
  });
  buffer.push(msg(-100, 1));
  buffer.push(msg(-100, 2));
  await buffer.flush();
  buffer.push(msg(-100, 3));
  await buffer.flush();
  assert.deepEqual(attempts, [[1, 2]]);
  clock.fire();
  await buffer.flush();
  assert.deepEqual(attempts, [[1, 2], [1]]);
  assert.equal(buffer.failedCount(), 2);
  clock.fire();
  await buffer.flush();
  assert.deepEqual(attempts, [[1, 2], [1], [2], [3], [1]]);
  assert.equal(buffer.failedCount(), 1);
  assert.deepEqual([...stored.keys()], [1]);
  assert.equal(buffer.size(), 1);
  await buffer.stop();
});

test("retry diagnostics allowlist only safe reason codes", () => {
  assert.equal(safeRetryReason(new Error("scout: OpenAI HTTP 401")), "openai_http_401");
  assert.equal(safeRetryReason(new Error("scout: OpenAI verdicts incomplete (20 missing)")), "openai_missing_20");
  assert.equal(safeRetryReason(new Error("scout: signal persistence failed")), "persistence");
  assert.equal(safeRetryReason(new Error("secret payload: synthetic")), "unknown");
  assert.equal(safeRetryReason(new Error("scout: OpenAI HTTP 401 secret")), "unknown");
});

test("journal ack retry does not repeat model work or already confirmed acknowledgements", async () => {
  const clock = fakeTimer();
  const batches: number[][] = [];
  const acks: number[] = [];
  const stored = new Map<number, Msg>();
  let ackFails = true;
  const buffer = createBuffer<Msg>({
    flushMs: 1000, maxBatch: 2, retryMs: 60000, timer: clock.api,
    journal: {
      load: () => [],
      put: item => { stored.set(item.messageId, item); },
      ack: item => {
        acks.push(item.messageId);
        if (item.messageId === 2 && ackFails) throw new Error("synthetic disk error");
        stored.delete(item.messageId);
      },
    },
    onFlush: async batch => { batches.push(batch.map(m => m.messageId)); },
  });
  buffer.push(msg(-100, 1));
  buffer.push(msg(-100, 2));
  await buffer.flush();
  assert.deepEqual(batches, [[1, 2]]);
  assert.deepEqual(acks, [1, 2]);
  assert.deepEqual([...stored.keys()], [2]);
  assert.equal(buffer.size(), 1);
  assert.equal(buffer.failedCount(), 1);
  buffer.push(msg(-100, 3));
  await buffer.flush();
  assert.deepEqual(batches, [[1, 2]], "backoff remains active");
  clock.fire();
  await buffer.flush();
  assert.deepEqual(batches, [[1, 2]], "persistent ack failure never calls model again");
  ackFails = false;
  clock.fire();
  await buffer.flush();
  assert.deepEqual(batches, [[1, 2], [3]]);
  assert.deepEqual(acks, [1, 2, 2, 3, 2]);
  assert.equal(stored.size, 0);
  assert.equal(buffer.failedCount(), 0);
  await buffer.stop();
});

test("an edit arriving during ack backoff is processed as a new revision", async () => {
  const clock = fakeTimer();
  const processed: string[] = [];
  const stored = new Map<number, Msg>();
  let fail = true;
  const buffer = createBuffer<Msg>({
    flushMs: 1000, maxBatch: 10, retryMs: 60000, timer: clock.api,
    journal: {
      load: () => [],
      put: item => { stored.set(item.messageId, item); },
      ack: item => {
        if (fail) throw new Error("synthetic disk error");
        if (stored.get(item.messageId) === item) stored.delete(item.messageId);
      },
    },
    onFlush: async batch => { processed.push(...batch.map(m => m.text)); },
  });
  buffer.push(msg(-100, 1, "original"));
  await buffer.flush();
  assert.deepEqual(processed, ["original"]);
  buffer.push(msg(-100, 1, "edit"));
  fail = false;
  clock.fire();
  await buffer.flush();
  assert.deepEqual(processed, ["original", "edit"]);
  assert.equal(stored.size, 0);
  assert.equal(buffer.failedCount(), 0);
  await buffer.stop();
});
