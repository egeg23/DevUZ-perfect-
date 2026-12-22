import http2 from "node:http2";
import net from "node:net";
import tls from "node:tls";

import { AUDIO_RATE } from "@/lib/callhelper/orgs";

/**
 * Потоковое распознавание Яндекс SpeechKit (API v3, gRPC).
 *
 * Владелец, 30.11.2026: «как нам ускорить суфлера чтобы отклик был 1-1,5
 * секунды?». Обычный запрос распознавания ждёт всю реплику, потом грузит её
 * и только тогда распознаёт: на боевом сервере это 1,0–1,3 с после слов
 * клиента. В потоке звук уходит Яндексу, пока клиент говорит, и к концу
 * фразы текст почти готов. Цена та же (0,16 ₽ за 15 с, округление на
 * сессию), поэтому сессия открывается на реплику, а не на весь звонок.
 *
 * Пакетов нет: gRPC — это HTTP/2 и кадры «флаг, длина, сообщение», а нужные
 * сообщения protobuf собираются руками (описание — yandex-cloud/cloudapi,
 * yandex/cloud/ai/stt/v3/stt.proto). Соединение — напрямую, а не соединилось —
 * тоннелем через прокси из окружения (`connect` ниже): `http2` сам прокси не берёт.
 */

export const STT_STREAM_HOST = "https://stt.api.cloud.yandex.net:443";
const PATH = "/speechkit.stt.v3.Recognizer/RecognizeStreaming";
/** Сколько ждём итог после конца звука. */
export const FINISH_MS = 4_000;
/** Звук режется на сообщения не крупнее этого. */
const CHUNK_BYTES = 16_000;

// ── protobuf: только то, что нужно ──────────────────────────────────────────

function varint(n: number): number[] {
  const out: number[] = [];
  let v = n;
  while (v > 127) {
    out.push((v % 128) | 128);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return out;
}
const num = (field: number, value: number) => [...varint(field * 8), ...varint(value)];
const bytes = (field: number, body: Uint8Array | number[]) => [...varint(field * 8 + 2), ...varint(body.length), ...body];
const str = (field: number, text: string) => bytes(field, new TextEncoder().encode(text));

/**
 * Первое сообщение сессии: модель, формат звука, язык. `eou` — конец фразы
 * сообщаем мы сами (external_classifier), своего определителя у Яндекса нет.
 */
export function sessionOptions(rate = AUDIO_RATE, eou = false): Uint8Array {
  const raw = [...num(1, 1), ...num(2, rate), ...num(3, 1)]; // LINEAR16_PCM, частота, один канал
  const model = [
    ...str(1, "general"),
    ...bytes(2, bytes(1, raw)),
    // Нормализация включена: числа цифрами, иначе телефон словами прошёл бы мимо вырезания контактов.
    ...bytes(3, num(1, 1)),
    ...bytes(4, [...num(1, 1), ...str(2, "ru-RU")]),
    ...num(5, 1), // REAL_TIME
  ];
  // StreamingOptions: recognition_model(1), eou_classifier(2) → external_classifier(2), пустой.
  return Uint8Array.from(bytes(1, [...bytes(1, model), ...(eou ? bytes(2, bytes(2, [])) : [])]));
}

/** «Фраза кончилась»: StreamingRequest.eou(4), пустой. Яндекс сразу дописывает всё, что услышал. */
export const eouMessage = (): Uint8Array => Uint8Array.from(bytes(4, []));

/** Тишина без звука: StreamingRequest.silence_chunk(3) → duration_ms(1). Держит поток, который Яндекс рвёт через 5 секунд молчания. */
export const silenceMessage = (ms: number): Uint8Array => Uint8Array.from(bytes(3, num(1, ms)));

/** Кусок звука. */
export function audioChunk(pcm: Uint8Array): Uint8Array {
  const head = [...varint(2 * 8 + 2), ...varint(pcm.length + 1 + varint(pcm.length).length), ...varint(1 * 8 + 2), ...varint(pcm.length)];
  const out = new Uint8Array(head.length + pcm.length);
  out.set(head);
  out.set(pcm, head.length);
  return out;
}

type Field = { field: number; wire: number; value: number; body: Uint8Array };

function* fields(buf: Uint8Array): Generator<Field> {
  let at = 0;
  const readVarint = () => {
    let value = 0;
    let mul = 1;
    for (;;) {
      if (at >= buf.length) throw new Error("обрыв");
      const b = buf[at++];
      value += (b & 127) * mul;
      if (b < 128) return value;
      mul *= 128;
    }
  };
  while (at < buf.length) {
    const tag = readVarint();
    const field = Math.floor(tag / 8);
    const wire = tag % 8;
    if (wire === 0) yield { field, wire, value: readVarint(), body: new Uint8Array(0) };
    else if (wire === 2) {
      const len = readVarint();
      if (at + len > buf.length) throw new Error("обрыв");
      yield { field, wire, value: len, body: buf.subarray(at, at + len) };
      at += len;
    } else if (wire === 1) at += 8;
    else if (wire === 5) at += 4;
    else throw new Error("неизвестный тип поля");
  }
}

const first = (buf: Uint8Array, field: number): Field | undefined => {
  for (const f of fields(buf)) if (f.field === field) return f;
  return undefined;
};

/** Текст первой гипотезы из AlternativeUpdate. */
function updateText(update: Uint8Array): string {
  const alt = first(update, 1);
  const text = alt ? first(alt.body, 2) : undefined;
  return text ? new TextDecoder().decode(text.body) : "";
}

export type SttEvent = { kind: "partial"; text: string } | { kind: "final"; text: string } | { kind: "refined"; index: number; text: string } | { kind: "eou" } | { kind: "other" };

/** Разобрать одно сообщение ответа. Сломанное сообщение — «other», не ошибка звонка. */
export function readResponse(message: Uint8Array): SttEvent {
  try {
    for (const f of fields(message)) {
      if (f.wire !== 2) continue;
      if (f.field === 4) return { kind: "partial", text: updateText(f.body) };
      if (f.field === 5) return { kind: "final", text: updateText(f.body) };
      if (f.field === 6) return { kind: "eou" };
      if (f.field === 7) {
        const index = first(f.body, 1)?.value ?? 0;
        const update = first(f.body, 2);
        return { kind: "refined", index, text: update ? updateText(update.body) : "" };
      }
    }
  } catch {
    // ниже
  }
  return { kind: "other" };
}

/** Кадр gRPC: без сжатия, длина, сообщение. */
export function frame(message: Uint8Array): Uint8Array {
  const out = new Uint8Array(5 + message.length);
  new DataView(out.buffer).setUint32(1, message.length);
  out.set(message, 5);
  return out;
}

/** Собирает сообщения из потока байтов: кадр может прийти кусками. */
export function frameReader(onMessage: (message: Uint8Array) => void) {
  let rest: Uint8Array = new Uint8Array(0);
  return (chunk: Uint8Array) => {
    const all = new Uint8Array(rest.length + chunk.length);
    all.set(rest);
    all.set(chunk, rest.length);
    let at = 0;
    while (all.length - at >= 5) {
      const len = new DataView(all.buffer, all.byteOffset + at + 1, 4).getUint32(0);
      if (all.length - at - 5 < len) break;
      onMessage(all.subarray(at + 5, at + 5 + len));
      at += 5 + len;
    }
    rest = all.slice(at);
  };
}

// ── соединение ──────────────────────────────────────────────────────────────

export type SttResult = { text: string } | { error: "stt_down"; detail: string };

export type LiveStt = {
  /** Ещё кусок звука (16 кГц, 16 бит). */
  write(pcm: Uint8Array): void;
  /** Человек замолчал: попросить у распознавания итог уже сказанного (только сессия с `eou`). */
  eou?(): void;
  /**
   * Звук кончился: дождаться текста. `quiet` — после `eou()` была только тишина:
   * итог тот, что уже дописан, закрытия потока не ждём.
   */
  end(quiet?: boolean): Promise<SttResult>;
  /** Бросить: реплика оказалась щелчком или запрос оборван. */
  abort(): void;
};

type Session = http2.ClientHttp2Session;
let shared: Session | null = null;
let sharedHost = "";
let connecting: { host: string; session: Promise<Session> } | null = null;

/**
 * Дорога потока — как у обычного распознавания (`stt-road.ts`): напрямую, а не
 * соединилось — через прокси из окружения. 15.12.2026, после переезда на
 * сервер в Нидерландах: обычное распознавание работало (его fetch уходил
 * запасной дорогой), а поток умел только напрямую и рвался на каждой реплике
 * («The pending stream has been canceled»), расширение каждый раз ждало отказа
 * и шло кусками. Прокси — тоннель CONNECT, внутри TLS до самого Яндекса.
 */
const DIRECT_MS = 2_500;
const CONNECT_MS = 10_000;
const PROXY_MS = 6_000;
/** Прямая дорога не соединилась: столько идём через прокси, потом пробуем снова. */
const PROXY_HOLD_MS = 30 * 60_000;
type Env = Record<string, string | undefined>;
let proxyUntil = 0;
/** Причина обрыва — у своего соединения: поздняя ошибка старого не попадёт в чужую реплику. */
const sessionErrors = new WeakMap<Session, string>();
/** Только для тестов: своё окружение (прокси), сертификат поддельного Яндекса, короткое ожидание. */
let testRoad: { env?: Env; ca?: string; directMs?: number } | null = null;
export function setSttTestRoad(road: typeof testRoad): void {
  testRoad = road;
}

/** Текст из заголовка, где «%» может оказаться не кодом: не бросаем. */
function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Причина словом: у AggregateError (не прошёл ни один адрес) сообщение пустое. */
export function errText(error: unknown): string {
  if (!error || typeof error !== "object") return String(error ?? "error");
  const e = error as { code?: string; message?: string; errors?: unknown[] };
  if (Array.isArray(e.errors) && e.errors.length) return [...new Set(e.errors.map(errText))].join(", ").slice(0, 200);
  return [e.code, e.message].filter(Boolean).join(" ").slice(0, 200) || "error";
}

/** Прокси из окружения: только http(s)://. Логин и пароль в текст ошибок не идут. */
export function sttProxy(env: Env = process.env): URL | null {
  const raw = env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function waitConnect(session: Session, ms: number): Promise<string | null> {
  return new Promise((resolve) => {
    const done = (why: string | null) => {
      clearTimeout(timer);
      session.off("connect", ok);
      session.off("error", bad);
      resolve(why);
    };
    const ok = () => done(null);
    const bad = (error: unknown) => done(errText(error));
    const timer = setTimeout(() => done("timeout"), ms);
    session.once("connect", ok);
    session.once("error", bad);
  });
}

/** Тоннель через HTTP-прокси: CONNECT host:port, дальше голый сокет до Яндекса. */
function tunnel(proxy: URL, host: string, port: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    // Логин и пароль — до сокета: кривое «%» в адресе прокси не должно уронить процесс в обработчике.
    let auth = "";
    try {
      if (proxy.username) auth = `Proxy-Authorization: Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString("base64")}\r\n`;
    } catch {
      return reject(new Error("прокси: неверный логин или пароль в адресе"));
    }
    const proxyPort = Number(proxy.port) || (proxy.protocol === "https:" ? 443 : 80);
    const socket: net.Socket =
      proxy.protocol === "https:" ? tls.connect({ host: proxy.hostname, port: proxyPort, servername: proxy.hostname }) : net.connect({ host: proxy.hostname, port: proxyPort });
    const fail = (why: string) => {
      clearTimeout(timer);
      socket.destroy();
      reject(new Error(`прокси: ${why}`));
    };
    const timer = setTimeout(() => fail("timeout"), PROXY_MS);
    socket.once("error", (error) => fail(errText(error)));
    socket.once(proxy.protocol === "https:" ? "secureConnect" : "connect", () => {
      socket.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n${auth}\r\n`);
    });
    let head = "";
    const onData = (chunk: Buffer) => {
      head += chunk.toString("latin1");
      const endAt = head.indexOf("\r\n\r\n");
      if (endAt < 0) {
        if (head.length > 8192) fail("bad answer");
        return;
      }
      socket.off("data", onData);
      const status = /^HTTP\/1\.[01] (\d{3})/.exec(head)?.[1];
      if (status !== "200") return fail(`http ${status ?? "?"}`);
      clearTimeout(timer);
      socket.removeAllListeners("error");
      const extra = Buffer.from(head.slice(endAt + 4), "latin1");
      if (extra.length) socket.unshift(extra);
      resolve(socket);
    };
    socket.on("data", onData);
  });
}

function adopt(session: Session, host: string): Session {
  session.on("error", (error) => {
    sessionErrors.set(session, errText(error));
    if (shared === session) shared = null;
  });
  session.on("goaway", () => {
    if (shared === session) shared = null;
  });
  session.on("close", () => {
    if (shared === session) shared = null;
  });
  session.setTimeout(120_000, () => session.close());
  // Процесс не должен ждать это соединение, чтобы завершиться.
  session.unref?.();
  shared = session;
  sharedHost = host;
  return session;
}

async function connect(host: string): Promise<Session> {
  const url = new URL(host);
  const proxy = url.protocol === "https:" ? sttProxy(testRoad?.env) : null;
  let direct = "";
  if (!proxy || Date.now() >= proxyUntil) {
    const session = http2.connect(host, testRoad?.ca ? { ca: testRoad.ca } : {});
    const why = await waitConnect(session, proxy ? (testRoad?.directMs ?? DIRECT_MS) : CONNECT_MS);
    if (!why) return adopt(session, host);
    session.destroy();
    direct = `напрямую: ${why}`;
    if (!proxy) throw new Error(direct);
    proxyUntil = Date.now() + PROXY_HOLD_MS;
    console.error(`callhelper: поток распознавания напрямую не соединился (${why}), идёт через прокси`);
  }
  const raw = await tunnel(proxy, url.hostname, Number(url.port) || 443).catch((error: unknown) => {
    throw new Error([direct, errText(error)].filter(Boolean).join(" · "));
  });
  const secure = tls.connect({ socket: raw, servername: url.hostname, ALPNProtocols: ["h2"], ...(testRoad?.ca ? { ca: testRoad.ca } : {}) });
  const session = http2.connect(host, { createConnection: () => secure });
  const why = await waitConnect(session, PROXY_MS);
  if (why) {
    session.destroy();
    throw new Error([direct, `через прокси: ${why}`].filter(Boolean).join(" · "));
  }
  return adopt(session, host);
}

/** Одно соединение на процесс: новая реплика — новый поток в нём, без рукопожатия. */
function sessionTo(host: string): Promise<Session> {
  if (shared && sharedHost === host && !shared.closed && !shared.destroyed) return Promise.resolve(shared);
  if (connecting?.host === host) return connecting.session;
  const session = connect(host).finally(() => {
    if (connecting?.session === session) connecting = null;
  });
  connecting = { host, session };
  return session;
}

/** Собрать итоговый текст: уточнённый вариант фразы главнее чернового. */
export function joinFinals(finals: readonly string[], refined: ReadonlyMap<number, string>): string {
  return finals
    .map((text, i) => refined.get(i) || text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2000);
}

/** Поток к Яндексу: сообщения туда, события оттуда. */
export type SttWire = {
  write(message: Uint8Array): void;
  /** Звука больше не будет. */
  end(): void;
  cancel(): void;
  opened(): boolean;
};

/**
 * Открыть поток распознавания. Пока соединение поднимается (через прокси — до
 * нескольких секунд), сообщения копятся. `onDone` — один раз: `null` — поток
 * закрыт как положено, иначе причина словом.
 */
export function openStream(
  key: string,
  folder: string,
  opts: { host?: string; eou?: boolean; onEvent: (event: SttEvent) => void; onDone: (why: string | null) => void; onOpen?: () => void },
): SttWire {
  let stream: http2.ClientHttp2Stream | null = null;
  const queue: Uint8Array[] = [frame(sessionOptions(AUDIO_RATE, opts.eou))];
  let ending = false;
  let done = false;
  const finish = (why: string | null) => {
    if (done) return;
    done = true;
    opts.onDone(why);
  };
  const grpcFail = (headers: http2.IncomingHttpHeaders) => {
    const status = headers["grpc-status"];
    if (status === undefined || status === "0") return false;
    // Сообщение Яндекса — не секрет: «UNAUTHENTICATED», «folder not found».
    finish(`grpc ${String(status)}: ${safeDecode(String(headers["grpc-message"] ?? "")).slice(0, 200)}`);
    return true;
  };
  const attach = (session: Session) => {
    if (done) return;
    let s: http2.ClientHttp2Stream;
    try {
      s = session.request({
        ":method": "POST",
        ":path": PATH,
        "content-type": "application/grpc",
        te: "trailers",
        authorization: `Api-Key ${key}`,
        "x-folder-id": folder,
      });
    } catch (error) {
      finish(errText(error));
      return;
    }
    stream = s;
    s.on("response", (headers) => {
      if (headers[":status"] !== 200) finish(`http ${String(headers[":status"])}`);
      else grpcFail(headers);
    });
    s.on("trailers", (headers) => {
      if (!grpcFail(headers)) finish(null);
    });
    s.on("data", frameReader((message) => opts.onEvent(readResponse(message))));
    s.on("error", (error) => finish([error.message, sessionErrors.get(session)].filter(Boolean).join(" · ").slice(0, 200)));
    s.on("close", () => finish("closed"));
    for (const part of queue.splice(0)) s.write(part);
    if (ending) s.end();
    opts.onOpen?.();
  };
  sessionTo(opts.host ?? STT_STREAM_HOST).then(attach, (error: unknown) => finish(errText(error)));
  const alive = () => !!stream && !stream.closed && !stream.destroyed;
  return {
    write(message) {
      if (done || ending) return;
      const part = frame(message);
      if (!stream) queue.push(part);
      else if (alive()) stream.write(part);
    },
    end() {
      ending = true;
      if (alive()) stream!.end();
    },
    cancel() {
      finish("aborted");
      if (alive()) stream!.close(http2.constants.NGHTTP2_CANCEL);
    },
    opened: () => !!stream,
  };
}

/** Кусок звука сообщениями не крупнее `CHUNK_BYTES`. */
export function audioMessages(pcm: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let at = 0; at < pcm.length; at += CHUNK_BYTES) out.push(audioChunk(pcm.subarray(at, at + CHUNK_BYTES)));
  return out;
}

/**
 * Слова одной реплики: что уже дописано, что ещё черновик и всё ли, о чём
 * просили (`eou`), Яндекс отдал. `base` — номер первой дописанной фразы этой
 * реплики в потоке: в общем подключении перед ней были чужие.
 */
export class Heard {
  private finals: string[] = [];
  private refined = new Map<number, string>();
  private asked = 0;
  private given = 0;
  private loose = false;
  private base: number;
  private onPartial?: (text: string, fixed: boolean) => void;
  constructor(onPartial?: (text: string, fixed: boolean) => void, base = 0) {
    this.onPartial = onPartial;
    this.base = base;
  }
  ask(): void {
    this.asked++;
  }
  /** Всё услышанное до последней просьбы дописано начисто и больше не поменяется. */
  fixed(): boolean {
    return this.asked > 0 && this.given >= this.asked && !this.loose && this.finals.every((_, i) => this.refined.has(i));
  }
  get count(): number {
    return this.finals.length;
  }
  /** Черновых слов нет, всё услышанное уточнено, хотя на последнюю просьбу ответа не было. */
  whole(): boolean {
    return !this.loose && this.finals.every((_, i) => this.refined.has(i));
  }
  text(): string {
    return joinFinals(this.finals, this.refined);
  }
  event(event: SttEvent): void {
    if (event.kind === "final") {
      this.finals.push(event.text);
      this.loose = false;
      this.onPartial?.(this.text(), false);
    } else if (event.kind === "refined" || event.kind === "eou") {
      if (event.kind === "eou") this.given++;
      // Уточнение прошлой реплики в общем подключении — не наше.
      else if (event.index >= this.base) this.refined.set(event.index - this.base, event.text);
      if (this.fixed()) this.onPartial?.(this.text(), true);
    }
    // Слова на лету: всё, что уже дописано в этой реплике, и текущая гипотеза.
    else if (event.kind === "partial" && event.text) {
      this.loose = true;
      this.onPartial?.([...this.finals, event.text].join(" "), false);
    }
  }
}

/**
 * Открыть распознавание одной реплики. `onPartial` — слова на лету: по ним подсказка
 * начинает готовиться до конца реплики; `fixed` — всё услышанное до `eou()`
 * дописано начисто (числа цифрами) и больше не поменяется. `host` — для тестов.
 */
export function openStt(key: string, folder: string, opts: { host?: string; onPartial?: (text: string, fixed: boolean) => void; finishMs?: number; eou?: boolean } = {}): LiveStt {
  const heard = new Heard(opts.onPartial);
  let settled: SttResult | null = null;
  let waiting: ((result: SttResult) => void) | null = null;
  let quietEnd = false;
  let ending = false;
  let finish: (() => void) | null = null;
  const settle = (result: SttResult) => {
    if (settled) return;
    settled = result;
    waiting?.(result);
  };
  const early = () => {
    if (quietEnd && heard.fixed()) settle({ text: heard.text() });
  };
  const down = (detail: string): SttResult => ({ error: "stt_down", detail });
  const wire = openStream(key, folder, {
    host: opts.host,
    eou: opts.eou,
    onEvent(event) {
      heard.event(event);
      early();
    },
    onDone: (why) => settle(why === null || (why === "closed" && heard.count) ? { text: heard.text() } : down(why)),
    onOpen: () => finish?.(),
  });

  return {
    write(pcm) {
      if (settled || ending) return;
      for (const message of audioMessages(pcm)) wire.write(message);
    },
    eou() {
      if (!opts.eou || settled || ending) return;
      heard.ask();
      wire.write(eouMessage());
    },
    end(quiet = false) {
      if (settled) return Promise.resolve(settled);
      ending = true;
      quietEnd = quiet;
      wire.end();
      return new Promise<SttResult>((resolve) => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        // Итог ждём от конца звука в потоке: пока соединения нет, его границы держит само соединение.
        const arm = () => {
          if (timer || settled) return;
          timer = setTimeout(() => {
            // Яндекс молчит: отдаём, что успел, и закрываем поток.
            settle(heard.count ? { text: heard.text() } : down("timeout"));
            wire.cancel();
          }, opts.finishMs ?? FINISH_MS);
        };
        waiting = (result) => {
          if (timer) clearTimeout(timer);
          resolve(result);
        };
        if (settled) waiting(settled);
        else if (quietEnd && heard.fixed()) early();
        else if (wire.opened()) arm();
        else finish = arm;
      });
    },
    abort() {
      settle(down("aborted"));
      wire.cancel();
    },
  };
}

/** Только для тестов: забыть общее соединение. */
export function resetSttSession(): void {
  shared?.destroy();
  shared = null;
  connecting = null;
  proxyUntil = 0;
}
