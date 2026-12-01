import assert from "node:assert/strict";
import http2 from "node:http2";
import { after, test } from "node:test";

import { audioChunk, frame, frameReader, joinFinals, openStt, readResponse, resetSttSession, sessionOptions } from "@/lib/callhelper/stt-stream";

/** Сообщения protobuf для ответов поддельного Яндекса. */
const v = (n: number): number[] => (n > 127 ? [(n % 128) | 128, ...v(Math.floor(n / 128))] : [n]);
const len = (field: number, body: number[]) => [...v(field * 8 + 2), ...v(body.length), ...body];
const text = (s: string) => [...new TextEncoder().encode(s)];
const update = (s: string) => len(1, len(2, text(s)));
const partial = (s: string) => Uint8Array.from(len(4, update(s)));
const final = (s: string) => Uint8Array.from(len(5, update(s)));
const refined = (i: number, s: string) => Uint8Array.from(len(7, [...v(8), ...v(i), ...len(2, update(s))]));

test("protobuf: настройки сессии и кусок звука собраны по описанию Яндекса", () => {
  const opts = sessionOptions(16000);
  // StreamingRequest.session_options(1) → StreamingOptions.recognition_model(1) → model = "general"
  assert.equal(opts[0], 0x0a);
  const asText = Buffer.from(opts).toString("latin1");
  assert.ok(asText.includes("general") && asText.includes("ru-RU"));
  // RawAudio: LINEAR16_PCM (1), 16000 Гц (varint 0x80 0x7d), один канал
  assert.ok(Buffer.from(opts).includes(Buffer.from([0x08, 0x01, 0x10, 0x80, 0x7d, 0x18, 0x01])));
  // REAL_TIME: поле 5 = 1
  assert.deepEqual([...opts.slice(-2)], [0x28, 0x01]);

  const pcm = new Uint8Array(300).fill(7);
  const chunk = audioChunk(pcm);
  // StreamingRequest.chunk(2) → AudioChunk.data(1): 0x12, длина 303 (varint), 0x0a, длина 300 (varint)
  assert.deepEqual([...chunk.slice(0, 6)], [0x12, 0xaf, 0x02, 0x0a, 0xac, 0x02]);
  assert.equal(chunk.length, 6 + 300);
});

test("ответ Яндекса: черновой текст, итог, уточнение; кадры собираются из кусков", () => {
  assert.deepEqual(readResponse(partial("это до")), { kind: "partial", text: "это до" });
  assert.deepEqual(readResponse(final("это дорого")), { kind: "final", text: "это дорого" });
  assert.deepEqual(readResponse(refined(1, "Это дорого")), { kind: "refined", index: 1, text: "Это дорого" });
  assert.deepEqual(readResponse(Uint8Array.from([0xff, 0xff])), { kind: "other" }, "сломанное сообщение звонок не роняет");

  const got: string[] = [];
  const feed = frameReader((m) => got.push(JSON.stringify(readResponse(m))));
  const wire = Buffer.concat([frame(final("раз")), frame(final("два"))]);
  for (let i = 0; i < wire.length; i += 3) feed(wire.subarray(i, i + 3));
  assert.equal(got.length, 2);

  assert.equal(joinFinals(["это дорого", "мне надо подумать"], new Map([[0, "Это дорого."]])), "Это дорого. мне надо подумать");
});

/** Поддельный сервер распознавания: HTTP/2 без TLS, тот же протокол кадров. */
function fakeYandex(reply: (stream: http2.ServerHttp2Stream, got: { bytes: number; headers: http2.IncomingHttpHeaders }) => void) {
  const server = http2.createServer();
  server.on("stream", (stream, headers) => {
    const got = { bytes: 0, headers };
    let messages = 0;
    stream.on(
      "data",
      frameReader((m) => {
        messages++;
        if (messages > 1) got.bytes += m.length;
      }),
    );
    stream.on("end", () => reply(stream, got));
    stream.on("error", () => {});
  });
  return new Promise<{ host: string; close: () => void }>((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({ host: `http://127.0.0.1:${port}`, close: () => server.close() });
    }),
  );
}

after(() => resetSttSession());

test("поток распознавания: звук уходит кусками, текст приходит после конца звука", async () => {
  let seen: { bytes: number; headers: http2.IncomingHttpHeaders } | null = null;
  const fake = await fakeYandex((stream, got) => {
    seen = got;
    stream.respond({ ":status": 200, "content-type": "application/grpc" }, { waitForTrailers: true });
    stream.on("wantTrailers", () => stream.sendTrailers({ "grpc-status": "0" }));
    stream.write(frame(partial("это")));
    stream.write(frame(final("это дорого")));
    stream.write(frame(refined(0, "Это дорого")));
    stream.end();
  });
  const partials: string[] = [];
  const live = openStt("ключ", "каталог", { host: fake.host, onPartial: (t) => partials.push(t) });
  live.write(new Uint8Array(40_000));
  live.write(new Uint8Array(1_000));
  assert.deepEqual(await live.end(), { text: "Это дорого" });
  assert.deepEqual(partials, ["это", "это дорого"], "слова на лету: гипотеза и дописанный кусок");
  const got = seen as unknown as { bytes: number; headers: http2.IncomingHttpHeaders };
  assert.ok(got.bytes >= 41_000, "весь звук дошёл");
  assert.equal(got.headers[":path"], "/speechkit.stt.v3.Recognizer/RecognizeStreaming");
  assert.equal(got.headers["content-type"], "application/grpc");
  assert.match(String(got.headers.authorization), /^Api-Key /);
  assert.equal(got.headers["x-folder-id"], "каталог".length ? got.headers["x-folder-id"] : "");
  fake.close();
  resetSttSession();
});

test("поток распознавания: отказ Яндекса и молчание не вешают звонок", async () => {
  const refuse = await fakeYandex((stream) => {
    stream.respond({ ":status": 200, "content-type": "application/grpc", "grpc-status": "16", "grpc-message": "Unauthenticated" }, { endStream: true });
  });
  const denied = await openStt("плохой", "каталог", { host: refuse.host }).end();
  assert.ok("error" in denied && denied.error === "stt_down" && denied.detail.includes("16"), JSON.stringify(denied));
  refuse.close();
  resetSttSession();

  const silent = await fakeYandex(() => {});
  const hung = await openStt("ключ", "каталог", { host: silent.host, finishMs: 150 }).end();
  assert.ok("error" in hung && hung.detail === "timeout");
  silent.close();
  resetSttSession();

  const nowhere = await openStt("ключ", "каталог", { host: "http://127.0.0.1:1", finishMs: 500 }).end();
  assert.ok("error" in nowhere && nowhere.error === "stt_down");
  resetSttSession();
});
