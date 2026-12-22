import assert from "node:assert/strict";
import http2 from "node:http2";
import net from "node:net";
import { after, test } from "node:test";

import { listenCall, tellCall } from "@/lib/callhelper/live-bus";
import { endKept, keptLines, openKept } from "@/lib/callhelper/stt-keep";
import { frame, frameReader, resetSttSession, silenceMessage } from "@/lib/callhelper/stt-stream";

/**
 * Одно подключение распознавания на звонок (владелец, 22.12.2026: «да, давай
 * попробуем. Мне важна скорость, но оптимальное решение цена / скорость»):
 * Яндекс округляет каждое подключение до 15 секунд, а реплика короче пяти.
 */
const v = (n: number): number[] => (n > 127 ? [(n % 128) | 128, ...v(Math.floor(n / 128))] : [n]);
const len = (field: number, body: number[]) => [...v(field * 8 + 2), ...v(body.length), ...body];
const update = (s: string) => len(1, len(2, [...new TextEncoder().encode(s)]));
const final = (s: string) => Uint8Array.from(len(5, update(s)));
const refined = (i: number, s: string) => Uint8Array.from(len(7, [...v(8), ...v(i), ...len(2, update(s))]));
const eouGiven = Uint8Array.from(len(6, [0x10, 0x05]));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Поддельный Яндекс: на каждую просьбу дописывает фразу с номером, общим для потока. `drop` рвёт поток на первом звуке. */
async function yandex(opts: { drop?: (stream: number, chunk: number) => boolean; silent?: boolean } = {}) {
  const seen = { streams: 0, silence: 0, ended: 0 };
  const server = http2.createServer();
  server.on("stream", (stream) => {
    const mine = ++seen.streams;
    let chunks = 0;
    let finals = 0;
    let fresh = 0;
    stream.respond({ ":status": 200, "content-type": "application/grpc" });
    stream.on("error", () => {});
    stream.on("end", () => void seen.ended++);
    stream.on("data", frameReader((m) => {
      if (m[0] === 0x1a) seen.silence++;
      if (m[0] === 0x12) {
        chunks++;
        fresh++;
        if (opts.drop?.(mine, chunks)) stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR);
      }
      if (m[0] !== 0x22 || opts.silent) return;
      const parts = fresh ? [final(`п${mine} ${finals + 1}`), eouGiven, refined(finals, `П${mine} ${finals + 1}`)] : [eouGiven];
      if (fresh) finals++;
      fresh = 0;
      for (const part of parts) stream.write(frame(part));
    }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { host: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`, seen, close: () => (server.close(), resetSttSession()) };
}
const sound = new Uint8Array(32_000);

after(() => resetSttSession());

test("реплики звонка идут одним подключением, слова соседних не смешиваются, звук считается один раз", async () => {
  const fake = await yandex();
  const paid: number[] = [];
  const opts = { host: fake.host, meter: (s: number) => paid.push(s) };
  const texts: string[] = [];
  for (let i = 0; i < 3; i++) {
    const seen: string[] = [];
    const live = openKept("звонок", "ключ", "каталог", { ...opts, onPartial: (t, fixed) => fixed && seen.push(t) })!;
    live.write(sound);
    live.eou!();
    await wait(40);
    const got = await live.end(true);
    assert.ok("text" in got);
    texts.push(got.text);
    assert.deepEqual(seen, [got.text], "заготовка подсказки видит слова только своей реплики");
  }
  assert.deepEqual(texts, ["П1 1", "П1 2", "П1 3"]);
  assert.deepEqual([fake.seen.streams, keptLines("звонок"), paid.length], [1, 1, 0], "подключение одно и живёт между репликами");
  endKept("звонок");
  assert.equal(keptLines("звонок"), 0);
  assert.equal(paid.length, 1);
  assert.ok(Math.abs(paid[0] - 3) < 0.05, `три секунды звука одним счётом, а не тремя по 15: ${paid[0]}`);
  fake.close();
});

test("говорят разом — второе подключение; без паузы перед концом итог просим сами; щелчок не портит следующую реплику", async () => {
  const fake = await yandex();
  const open = () => openKept("разом", "ключ", "каталог", { host: fake.host })!;
  const client = open();
  const operator = open();
  client.write(sound);
  operator.write(sound);
  assert.deepEqual(await Promise.all([client.end(), operator.end()]), [{ text: "П1 1" }, { text: "П2 1" }]);
  assert.equal(fake.seen.streams, 2);
  const click = open();
  click.write(sound);
  click.abort();
  await wait(60);
  const next = open();
  next.write(sound);
  assert.deepEqual(await next.end(), { text: "П1 3" }, "звук щелчка дописан и выброшен, подключение то же");
  assert.equal(fake.seen.streams, 2);
  endKept("разом");
  fake.close();
});

test("подключение оборвалось между репликами — реплика уходит заново в новое; оборвалось и оно — отказ словом", async () => {
  const fake = await yandex({ drop: (stream, chunk) => (stream === 1 && chunk === 2) || stream === 3 });
  const open = () => openKept("обрыв", "ключ", "каталог", { host: fake.host })!;
  const one = open();
  one.write(sound.subarray(0, 8_000));
  assert.deepEqual(await one.end(), { text: "П1 1" });
  const two = open();
  two.write(sound.subarray(0, 8_000));
  two.eou!();
  await wait(80);
  assert.deepEqual(await two.end(true), { text: "П2 1" }, "звук второй реплики не пропал");
  endKept("обрыв");
  const three = open();
  three.write(sound.subarray(0, 8_000));
  const got = await three.end();
  assert.ok("error" in got && got.detail, "свежее подключение второй раз не открываем: расширение идёт кусками");
  assert.equal(fake.seen.streams, 3);
  fake.close();
});

test("молчание распознавания реплику не вешает, такое подключение дальше не отдаётся", async () => {
  const fake = await yandex({ silent: true });
  const live = openKept("тишина", "ключ", "каталог", { host: fake.host, finishMs: 300 })!;
  live.write(sound);
  assert.deepEqual(await live.end(), { error: "stt_down", detail: "timeout" });
  const other = openKept("тишина", "ключ", "каталог", { host: fake.host, finishMs: 300 })!;
  other.write(sound);
  await other.end();
  assert.equal(fake.seen.streams, 2);
  endKept("тишина");
  fake.close();
});

test("между репликами подключение держит тишина: Яндекс рвёт поток через 5 секунд молчания", async () => {
  assert.deepEqual([...silenceMessage(100)], [0x1a, 0x02, 0x08, 0x64]);
  const fake = await yandex();
  const live = openKept("пауза", "ключ", "каталог", { host: fake.host })!;
  live.write(sound);
  await live.end();
  await wait(4_200);
  assert.ok(fake.seen.silence >= 1);
  assert.equal(keptLines("пауза"), 1);
  endKept("пауза");
  fake.close();
});

test("события звонка: слушатель получает их сразу, конец звонка закрывает поток", async () => {
  const stream = listenCall("a", Date.now() + 5_000, 20)!;
  const got: unknown[] = [];
  const reading = (async () => {
    for await (const event of stream) if (!(event as { beat?: true }).beat) got.push(event);
  })();
  tellCall("a", { words: "это до" });
  tellCall("b", { words: "чужой звонок" });
  await wait(50);
  tellCall("a", { end: true });
  await reading;
  assert.deepEqual(got, [{ words: "это до" }, { end: true }]);
  const many = Array.from({ length: 4 }, () => listenCall("c", Date.now() + 1_000));
  assert.equal(listenCall("c", Date.now() + 1_000), null);
  for (const m of many) await m![Symbol.asyncIterator]().return!();
  assert.ok(listenCall("c", Date.now()));
});
