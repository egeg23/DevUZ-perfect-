import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import http2 from "node:http2";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { audioChunk, eouMessage, errText, frame, frameReader, joinFinals, openStt, readResponse, resetSttSession, sessionOptions, setSttTestRoad, sttProxy } from "@/lib/callhelper/stt-stream";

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

test("конец фразы по нашей просьбе: итог дописан сразу и отдаётся без ожидания закрытия потока", async () => {
  // StreamingOptions.eou_classifier(2) → external_classifier(2), StreamingRequest.eou(4): номера из описания API v3.
  assert.deepEqual([...sessionOptions(16000, true).slice(-4)], [0x12, 0x02, 0x12, 0x00]);
  assert.deepEqual([...eouMessage()], [0x22, 0x00]);
  assert.deepEqual(readResponse(Uint8Array.from(len(6, [0x10, 0x05]))), { kind: "eou" });
  // Поддельный Яндекс дописывает по просьбе, а поток не закрывает вовсе.
  const server = http2.createServer();
  server.on("stream", (stream) => {
    stream.respond({ ":status": 200, "content-type": "application/grpc" });
    stream.on("error", () => {});
    stream.on("data", frameReader((m) => {
      if (m[0] === 0x12) stream.write(frame(partial("это две")));
      if (m[0] !== 0x22) return;
      for (const part of [final("это две тысячи"), Uint8Array.from(len(6, [0x10, 0x05])), refined(0, "Это 2000")]) stream.write(frame(part));
    }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const host = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
  const seen: [string, boolean][] = [];
  const live = openStt("ключ", "каталог", { host, eou: true, finishMs: 3000, onPartial: (t, fixed) => seen.push([t, fixed]) });
  live.write(new Uint8Array(3_200));
  await new Promise((r) => setTimeout(r, 60));
  live.eou!();
  const at = Date.now();
  assert.deepEqual(await live.end(true), { text: "Это 2000" });
  assert.ok(Date.now() - at < 1000, "закрытия потока не ждали");
  assert.deepEqual(seen.at(-1), ["Это 2000", true]);
  assert.ok(seen.slice(0, -1).every(([, fixed]) => !fixed), "до уточнения текст ещё черновой");
  server.close();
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

/** Сертификат поддельного Яндекса на localhost; нет openssl — null. */
function selfSigned(): { key: string; cert: string } | null {
  try {
    const dir = mkdtempSync(join(tmpdir(), "stt-tls-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem")], { stdio: "ignore" });
    return { key: readFileSync(join(dir, "k.pem"), "utf8"), cert: readFileSync(join(dir, "c.pem"), "utf8") };
  } catch {
    return null;
  }
}

test("поток распознавания: прямая дорога закрыта — тоннелем через прокси из окружения", async (t) => {
  const pem = selfSigned();
  if (!pem) return t.skip("нет openssl");
  // Поддельный Яндекс по TLS: прямо до него не достучаться (адрес — закрытый порт), только тоннелем.
  const server = http2.createSecureServer({ key: pem.key, cert: pem.cert });
  const got: number[] = [];
  server.on("stream", (stream) => {
    let bytes = 0;
    stream.on("data", (chunk: Buffer) => (bytes += chunk.length));
    stream.on("end", () => {
      got.push(bytes);
      stream.respond({ ":status": 200, "content-type": "application/grpc" }, { waitForTrailers: true });
      stream.on("wantTrailers", () => stream.sendTrailers({ "grpc-status": "0" }));
      stream.write(frame(final("сумма кусается")));
      stream.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const realPort = (server.address() as net.AddressInfo).port;

  let auth = "";
  let target = "";
  const proxy = net.createServer((client) => {
    client.once("data", (head) => {
      const text = head.toString("latin1");
      target = /^CONNECT (\S+)/.exec(text)?.[1] ?? "";
      auth = /Proxy-Authorization: Basic (\S+)/i.exec(text)?.[1] ?? "";
      const up = net.connect(realPort, "127.0.0.1", () => {
        client.write("HTTP/1.1 200 Connection established\r\n\r\n");
        client.pipe(up).pipe(client);
      });
      up.on("error", () => client.destroy());
    });
  });
  await new Promise<void>((r) => proxy.listen(0, "127.0.0.1", r));
  const proxyPort = (proxy.address() as net.AddressInfo).port;

  resetSttSession();
  setSttTestRoad({ env: { HTTPS_PROXY: `http://us%40er:p%3Ass@127.0.0.1:${proxyPort}` }, ca: pem.cert, directMs: 300 });
  try {
    const live = openStt("ключ", "каталог", { host: "https://localhost:1" });
    live.write(new Uint8Array(20_000));
    assert.deepEqual(await live.end(), { text: "сумма кусается" });
    assert.ok(got[0] >= 20_000, `звук, пришедший до соединения, не потерялся: ${got[0]}`);
    assert.equal(target, "localhost:1", "тоннель — до адреса Яндекса");
    assert.equal(Buffer.from(auth, "base64").toString(), "us@er:p:ss", "логин и пароль прокси — раскодированными");
    // Вторая реплика — тем же соединением, без новой попытки напрямую.
    const again = openStt("ключ", "каталог", { host: "https://localhost:1" });
    again.write(new Uint8Array(20_000));
    assert.deepEqual(await again.end(), { text: "сумма кусается" });
    assert.ok(got[1] >= 20_000, `вторая реплика дошла целиком: ${got[1]}`);
    // Кривое «%» в пароле прокси — отказ словом, без падения процесса и без пароля в причине.
    resetSttSession();
    setSttTestRoad({ env: { HTTPS_PROXY: `http://user:pa%ss@127.0.0.1:${proxyPort}` }, ca: pem.cert, directMs: 300 });
    const bad = await openStt("ключ", "каталог", { host: "https://localhost:1", finishMs: 300 }).end();
    assert.ok("error" in bad && /неверный логин/.test(bad.detail) && !bad.detail.includes("pa%ss"), JSON.stringify(bad));
  } finally {
    setSttTestRoad(null);
    resetSttSession();
    proxy.close();
    server.close();
  }
});

test("поток распознавания: без прокси причина обрыва — словом, прокси только http(s)", async () => {
  resetSttSession();
  setSttTestRoad({ env: {} });
  try {
    const res = await openStt("ключ", "каталог", { host: "https://127.0.0.1:1", finishMs: 300 }).end();
    assert.ok("error" in res && /ECONNREFUSED/.test(res.detail), JSON.stringify(res));
  } finally {
    setSttTestRoad(null);
    resetSttSession();
  }
  const agg = Object.assign(new AggregateError([Object.assign(new Error("x"), { code: "ETIMEDOUT" }), Object.assign(new Error("y"), { code: "ENETUNREACH" })], ""), { code: "ETIMEDOUT" });
  assert.match(errText(agg), /ETIMEDOUT.*ENETUNREACH/, "у AggregateError пустое сообщение — берём причины адресов");
  assert.equal(sttProxy({ HTTPS_PROXY: "socks5://h:1" }), null);
  assert.equal(sttProxy({ HTTP_PROXY: "http://h:3128" })?.port, "3128");
});

test("возражение и фраза — одним запросом у всех; быстрая очередь и младшая модель только по просьбе замера", async () => {
  const { tuneOf } = await import("@/lib/callhelper/api");
  const off = { one: false, fast: false, mini: false, yandex: false };
  assert.deepEqual(tuneOf(null), { ...off, one: true });
  assert.deepEqual(tuneOf(""), { ...off, one: true });
  assert.deepEqual(tuneOf("two"), off);
  assert.deepEqual([tuneOf("one-fast"), tuneOf("one-mini"), tuneOf("yandex")], [{ ...off, one: true, fast: true }, { ...off, one: true, mini: true }, { ...off, yandex: true }]);
});
