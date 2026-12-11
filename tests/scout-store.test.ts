import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_PULSE, accumulate, accumulatePersistenceFailure } from "@/lib/scout/health";

import {
  excerpt,
  messageLink,
  minScore,
  processBatch,
  ScoutPersistenceError,
  SCORE_THRESHOLD,
  shouldNotify,
  type ScoutMessage,
} from "@/lib/scout/store";

/**
 * Ссылка на сообщение — то, ради чего оператор вообще открывает
 * уведомление. Ошибка здесь не видна в тестах логики и обнаруживается
 * только тем, что ссылка ведёт в никуда.
 */
test("ссылка собирается для публичного и для закрытого чата", () => {
  assert.equal(
    messageLink(-1001234567890, 42, "uzdev"),
    "https://t.me/uzdev/42",
    "у чата с адресом ссылка обычная",
  );

  // У закрытого чата адреса нет, и Telegram собирает ссылку из
  // внутреннего номера: -1001234567890 превращается в 1234567890.
  assert.equal(
    messageLink(-1001234567890, 42, null),
    "https://t.me/c/1234567890/42",
    "у закрытого чата — через /c/ и номер без префикса",
  );

  // Личка и обычная группа ссылок такого вида не имеют. Выдумать её
  // хуже, чем сказать «ссылки нет»: оператор пойдёт по ней и не найдёт.
  assert.equal(messageLink(123456, 42, null), null);
  assert.equal(messageLink(-987654, 42, null), null);
});

test("выдержка обрезается по границе и помечается многоточием", () => {
  assert.equal(excerpt("  нужен   сайт\n\nдля аптеки  "), "нужен сайт для аптеки");

  const long = "а".repeat(700);
  const short = excerpt(long, 600);
  assert.equal(short.length, 600);
  assert.ok(short.endsWith("…"));

  assert.equal(excerpt("коротко", 600), "коротко");
});

function message(patch: Partial<ScoutMessage> = {}): ScoutMessage {
  return {
    chatId: -1001234567890,
    chatTitle: "IT Ташкент",
    chatUsername: "ittashkent",
    messageId: 1,
    authorTelegramId: 555,
    authorUsername: "someone",
    text: "Нужен интернет-магазин для сети аптек, кто может взяться?",
    ...patch,
  };
}

/**
 * Главное, что должен показывать проход: сколько отсеялось до модели.
 *
 * Эти числа и есть ответ на вопрос «работает ли скаут». Если отсев
 * пропускает половину чата — правила слабые, если ноль — они не
 * срабатывают вовсе, и второе выглядит точно так же, как «в чате тихо».
 */
test("проход считает, сколько дошло до каждой ступени", async () => {
  const sent: unknown[] = [];

  const run = await processBatch(
    [
      message({ messageId: 1 }),
      message({ messageId: 2, text: "ок" }),
      message({ messageId: 3, text: "Делаем сайты под ключ, портфолио в личке, пишите" }),
      message({ messageId: 4, text: "Всем доброе утро, как настроение у коллег сегодня?" }),
    ],
    async (batch) => {
      sent.push(...batch);
      return batch.map((item) => ({
        key: item.key,
        score: 80,
        category: "магазин",
        rationale: "нужен магазин для аптек",
      }));
    },
  );

  assert.equal(run.seen, 4);
  assert.equal(run.passedPrefilter, 1, "до модели должно дойти одно сообщение из четырёх");
  assert.equal(sent.length, 1, "в модель ушло ровно то, что прошло отсев");
  assert.equal(run.classified, 1);
});

test("пустая пачка не ходит в модель вовсе", async () => {
  let called = false;
  const run = await processBatch([message({ text: "ок" })], async () => {
    called = true;
    return [];
  });

  assert.equal(called, false, "модель вызвана впустую");
  assert.equal(run.passedPrefilter, 0);
  assert.equal(run.classified, 0);
});

/**
 * Ключ из ответа модели сопоставляется с исходным сообщением. Ключ,
 * которого в пачке не было, означал бы сигнал, привязанный к чужому
 * сообщению, — и оператор пошёл бы отвечать не тому человеку.
 */
test("выдуманный моделью ключ ничего не создаёт", async () => {
  const run = await processBatch([message({ messageId: 7 })], async () => [
    { key: "-100999:999", score: 90, category: "сайт", rationale: "выдумка" },
  ]);

  assert.equal(run.passedPrefilter, 1);
  assert.equal(run.classified, 1);
  assert.equal(run.saved, 0, "по чужому ключу ничего сохраняться не должно");
  assert.equal(run.notified, 0);
});

/**
 * Разбивка отсева.
 *
 * «Увидел 340, до модели дошло 4» одинаково похоже на здоровую доску
 * объявлений и на правило, которое режет живое. Различает их только
 * причина: триста «не по теме» — это нормальная доска, триста
 * «предложение» — чат исполнителей, где нам делать нечего, а триста
 * «без спроса» — повод смотреть на список оборотов спроса.
 */
test("отсев отчитывается, по какой причине что отброшено", async () => {
  const run = await processBatch(
    [
      message({ messageId: 1 }),
      message({ messageId: 2, text: "ок" }),
      message({ messageId: 3, text: "Делаем сайты под ключ, портфолио в личке, пишите" }),
      message({ messageId: 4, text: "Всем доброе утро, как настроение у коллег сегодня?" }),
    ],
    async (batch) =>
      batch.map((item) => ({ key: item.key, score: 80, category: "сайт", rationale: "н" })),
  );

  assert.deepEqual(run.dropped, { too_short: 1, supply: 1, no_topic: 1 });

  // Сходимость важнее самих чисел: пока сумма отброшенного и прошедшего
  // равна увиденному, разбивке можно верить. Разойдись она — и по журналу
  // это выглядело бы как «сообщения куда-то делись».
  const dropped = Object.values(run.dropped).reduce((sum, count) => sum + count, 0);
  assert.equal(dropped + run.passedPrefilter, run.seen, "часть сообщений потерялась по дороге");
});

/**
 * Порог задаётся из .env, но опечатка не должна его ронять.
 *
 * Ноль здесь — худший исход: он означает «слать в ленту всё, что разобрала
 * модель», то есть ровно ту засорённую ленту, от которой порог и защищает.
 * А Number("") и Number("  ") дают именно ноль.
 */
test("порог поднимается из .env, но не опускается опечаткой", () => {
  const before = process.env.SCOUT_MIN_SCORE;
  try {
    delete process.env.SCOUT_MIN_SCORE;
    assert.equal(minScore(), SCORE_THRESHOLD, "без переменной — значение по умолчанию");

    process.env.SCOUT_MIN_SCORE = "75";
    assert.equal(minScore(), 75, "заданный порог должен применяться");

    for (const bad of ["", "   ", "высокий", "0", "-10", "101"]) {
      process.env.SCOUT_MIN_SCORE = bad;
      assert.equal(minScore(), SCORE_THRESHOLD, `«${bad}» не должно менять порог`);
    }
  } finally {
    if (before === undefined) delete process.env.SCOUT_MIN_SCORE;
    else process.env.SCOUT_MIN_SCORE = before;
  }
});

/**
 * Порог уведомления. Единственное место цепочки, которое проверяемо: дальше
 * начинаются сеть и переменные окружения.
 */
test("субподряд доходит до оператора мимо порога", () => {
  // Балл отражает уверенность в том, что задача описана, а у субподряда её
  // в сообщении нет — есть готовность платить. Первый такой сигнал получил
  // 25 из 100, не прошёл порог и был потерян вместе с удалённым постом.
  assert.equal(shouldNotify(25, "субподряд"), true, "субподряд отсечён порогом");
  assert.equal(shouldNotify(5, "субподряд"), true);

  // Остальным категориям порог по-прежнему нужен: лента, в которой шум,
  // перестаёт открываться через неделю.
  assert.equal(shouldNotify(25, "сайт"), false);
  assert.equal(shouldNotify(59, "другое"), false);
  assert.equal(shouldNotify(SCORE_THRESHOLD, "сайт"), true);
});

test("порог читается из окружения, но исключение сильнее", () => {
  const было = process.env.SCOUT_MIN_SCORE;
  process.env.SCOUT_MIN_SCORE = "90";
  try {
    assert.equal(shouldNotify(85, "сайт"), false, "поднятый порог не сработал");
    assert.equal(shouldNotify(85, "субподряд"), true, "исключение должно быть сильнее порога");
  } finally {
    if (было === undefined) delete process.env.SCOUT_MIN_SCORE;
    else process.env.SCOUT_MIN_SCORE = было;
  }
});

test("strict scout pass does not persist partial or duplicate verdicts", async () => {
  let saved = 0;
  const io = {
    save: async () => { saved++; return { outcome: "duplicate" as const }; },
    notify: async () => "skipped" as const,
    markSent: async () => {}, markFailed: async () => {},
  };
  for (const duplicate of [false, true]) {
    await assert.rejects(processBatch([message({ messageId: 1 }), message({ messageId: 2 })],
      async batch => {
        const verdict = { key: batch[0].key, score: 80, category: "магазин", rationale: "test" };
        return duplicate ? [verdict, verdict] : [verdict];
      }, { io, requireComplete: true }), /incomplete or duplicate/);
  }
  assert.equal(saved, 0);
});

test("strict scout pass exposes database write failure for retry", async () => {
  const io = {
    save: async () => ({ outcome: "failed" as const }),
    notify: async () => "skipped" as const,
    markSent: async () => {}, markFailed: async () => {},
  };
  await assert.rejects(processBatch([message()], async batch =>
    batch.map(item => ({ key: item.key, score: 80, category: "магазин", rationale: "test" })),
    { io, requireComplete: true }), /persistence failed/);
});

test("strict scout credits partial persistence once, then retries without duplicate notices or input counts", async () => {
  const persisted = new Set<number>();
  let outage = true;
  let notifications = 0;
  const io = {
    save: async (input: { messageId: number }) => {
      if (input.messageId === 2 && outage) return { outcome: "failed" as const };
      if (persisted.has(input.messageId)) return { outcome: "duplicate" as const };
      persisted.add(input.messageId);
      return { outcome: "inserted" as const, id: String(input.messageId) };
    },
    notify: async () => { notifications++; return "sent" as const; },
    markSent: async () => {},
    markFailed: async () => {},
  };
  const messages = [message({ messageId: 1 }), message({ messageId: 2 })];
  const classify = async (batch: { key: string }[]) =>
    batch.map(item => ({ key: item.key, score: 80, category: "магазин", rationale: "test" }));
  let pulse = { ...EMPTY_PULSE, at: "2026-12-11T00:00:00Z", startedAt: "2026-12-11T00:00:00Z" };
  await assert.rejects(processBatch(messages, classify, { io, requireComplete: true }), error => {
    assert.ok(error instanceof ScoutPersistenceError);
    assert.deepEqual(error.progress, { saved: 1, notified: 1 });
    pulse = accumulatePersistenceFailure(pulse, error.progress);
    return true;
  });
  assert.equal(pulse.batchFailed, true);
  assert.equal(pulse.seen, 0);
  assert.equal(pulse.saved, 1);
  outage = false;
  for (const item of messages) {
    pulse = accumulate(pulse, await processBatch([item], classify, { io, requireComplete: true }));
  }
  assert.equal(pulse.seen, 2);
  assert.equal(pulse.passedPrefilter, 2);
  assert.equal(pulse.classified, 2);
  assert.equal(pulse.saved, 2);
  assert.equal(pulse.notified, 2);
  assert.equal(notifications, 2);
  assert.equal(pulse.batchFailed, false);
});
