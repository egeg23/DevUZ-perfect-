import http2 from "node:http2";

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
 * yandex/cloud/ai/stt/v3/stt.proto). Соединение идёт напрямую: `http2`
 * прокси из окружения не берёт, и голос не делает крюк через зарубежный узел.
 */

export const STT_STREAM_HOST = "https://stt.api.cloud.yandex.net:443";
const PATH = "/speechkit.stt.v3.Recognizer/RecognizeStreaming";
/** Сколько ждём итог после конца звука. */
const FINISH_MS = 4_000;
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

/** Первое сообщение сессии: модель, формат звука, язык. */
export function sessionOptions(rate = AUDIO_RATE): Uint8Array {
  const raw = [...num(1, 1), ...num(2, rate), ...num(3, 1)]; // LINEAR16_PCM, частота, один канал
  const model = [
    ...str(1, "general"),
    ...bytes(2, bytes(1, raw)),
    // Нормализация включена: числа цифрами, иначе телефон словами прошёл бы мимо вырезания контактов.
    ...bytes(3, num(1, 1)),
    ...bytes(4, [...num(1, 1), ...str(2, "ru-RU")]),
    ...num(5, 1), // REAL_TIME
  ];
  return Uint8Array.from(bytes(1, bytes(1, model)));
}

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

export type SttEvent = { kind: "partial"; text: string } | { kind: "final"; text: string } | { kind: "refined"; index: number; text: string } | { kind: "other" };

/** Разобрать одно сообщение ответа. Сломанное сообщение — «other», не ошибка звонка. */
export function readResponse(message: Uint8Array): SttEvent {
  try {
    for (const f of fields(message)) {
      if (f.wire !== 2) continue;
      if (f.field === 4) return { kind: "partial", text: updateText(f.body) };
      if (f.field === 5) return { kind: "final", text: updateText(f.body) };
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
  /** Звук кончился: дождаться текста. */
  end(): Promise<SttResult>;
  /** Бросить: реплика оказалась щелчком или запрос оборван. */
  abort(): void;
};

type Session = http2.ClientHttp2Session;
let shared: Session | null = null;
let sharedHost = "";

/** Одно соединение на процесс: новая реплика — новый поток в нём, без рукопожатия. */
function sessionTo(host: string): Session {
  if (shared && sharedHost === host && !shared.closed && !shared.destroyed) return shared;
  const session = http2.connect(host);
  session.on("error", () => {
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

/** Собрать итоговый текст: уточнённый вариант фразы главнее чернового. */
export function joinFinals(finals: readonly string[], refined: ReadonlyMap<number, string>): string {
  return finals
    .map((text, i) => refined.get(i) || text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2000);
}

/**
 * Открыть распознавание одной реплики. `onPartial` — слова на лету: по ним подсказка
 * начинает готовиться до конца реплики. `host` — для тестов.
 */
export function openStt(key: string, folder: string, opts: { host?: string; onPartial?: (text: string) => void; finishMs?: number } = {}): LiveStt {
  const finals: string[] = [];
  const refined = new Map<number, string>();
  let settled: SttResult | null = null;
  let waiting: ((result: SttResult) => void) | null = null;
  const settle = (result: SttResult) => {
    if (settled) return;
    settled = result;
    waiting?.(result);
  };

  let stream: http2.ClientHttp2Stream;
  try {
    stream = sessionTo(opts.host ?? STT_STREAM_HOST).request({
      ":method": "POST",
      ":path": PATH,
      "content-type": "application/grpc",
      te: "trailers",
      authorization: `Api-Key ${key}`,
      "x-folder-id": folder,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "connect";
    return { write() {}, abort() {}, end: async () => ({ error: "stt_down", detail }) };
  }

  const grpcFail = (headers: http2.IncomingHttpHeaders) => {
    const status = headers["grpc-status"];
    if (status === undefined || status === "0") return false;
    // Сообщение Яндекса — не секрет: «UNAUTHENTICATED», «folder not found».
    settle({ error: "stt_down", detail: `grpc ${String(status)}: ${decodeURIComponent(String(headers["grpc-message"] ?? "")).slice(0, 200)}` });
    return true;
  };
  stream.on("response", (headers) => {
    if (headers[":status"] !== 200) settle({ error: "stt_down", detail: `http ${String(headers[":status"])}` });
    else grpcFail(headers);
  });
  stream.on("trailers", (headers) => {
    if (!grpcFail(headers)) settle({ text: joinFinals(finals, refined) });
  });
  stream.on(
    "data",
    frameReader((message) => {
      const event = readResponse(message);
      if (event.kind === "final") {
        finals.push(event.text);
        opts.onPartial?.(finals.join(" "));
      } else if (event.kind === "refined") refined.set(event.index, event.text);
      // Слова на лету: всё, что уже дописано в этой реплике, и текущая гипотеза.
      else if (event.kind === "partial" && event.text) opts.onPartial?.([...finals, event.text].join(" "));
    }),
  );
  stream.on("error", (error) => settle({ error: "stt_down", detail: error.message.slice(0, 200) }));
  stream.on("close", () => settle(finals.length ? { text: joinFinals(finals, refined) } : { error: "stt_down", detail: "closed" }));

  stream.write(frame(sessionOptions()));

  return {
    write(pcm) {
      if (settled || stream.closed || stream.destroyed) return;
      for (let at = 0; at < pcm.length; at += CHUNK_BYTES) stream.write(frame(audioChunk(pcm.subarray(at, at + CHUNK_BYTES))));
    },
    end() {
      if (settled) return Promise.resolve(settled);
      if (!stream.closed && !stream.destroyed) stream.end();
      return new Promise<SttResult>((resolve) => {
        const timer = setTimeout(() => {
          // Яндекс молчит: отдаём, что успел, и закрываем поток.
          settle(finals.length ? { text: joinFinals(finals, refined) } : { error: "stt_down", detail: "timeout" });
          stream.close(http2.constants.NGHTTP2_CANCEL);
        }, opts.finishMs ?? FINISH_MS);
        waiting = (result) => {
          clearTimeout(timer);
          resolve(result);
        };
        if (settled) waiting(settled);
      });
    },
    abort() {
      settle({ error: "stt_down", detail: "aborted" });
      if (!stream.closed && !stream.destroyed) stream.close(http2.constants.NGHTTP2_CANCEL);
    },
  };
}

/** Только для тестов: забыть общее соединение. */
export function resetSttSession(): void {
  shared?.destroy();
  shared = null;
}
