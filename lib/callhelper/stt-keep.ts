import { FINISH_MS, Heard, audioMessages, eouMessage, openStream, silenceMessage, type LiveStt, type SttEvent, type SttResult, type SttWire } from "@/lib/callhelper/stt-stream";

/**
 * Одно подключение распознавания на несколько реплик звонка.
 *
 * Владелец, 22.12.2026, на «распознавать несколько реплик за одно подключение»:
 * «да, давай попробуем. Мне важна скорость, но оптимальное решение цена /
 * скорость». Яндекс округляет каждое подключение вверх до 15 секунд, а реплика
 * в среднем длится меньше пяти: две трети денег уходили за тишину, которой не
 * было. Правила (docs.yandex.cloud, SpeechKit, 22.12.2026): поток живёт до пяти
 * минут и рвётся через пять секунд без сообщений.
 *
 * Конец каждой реплики сообщаем сами (`eou`), поэтому слова соседних реплик не
 * смешиваются: подключение отдаётся следующей, только когда по прошлой всё
 * дописано. Говорят разом — у звонка второе подключение. Подключение
 * оборвалось посреди реплики — звук этой реплики уходит заново в новое.
 */
const PING_MS = 3_000;
const PING_SILENCE_MS = 100;
/** Предел Яндекса — 5 минут, реплика — до 20 секунд. */
const LINE_MAX_MS = 270_000;
/** Звонок молчит столько: подключение закрываем (звонок могли бросить без `end`). */
const LINE_IDLE_MS = 60_000;
/** Сколько ждём, пока по брошенной или спорной реплике всё допишут, прежде чем закрыть подключение. */
const CLEAN_MS = 1_500;
/** После последней просьбы новых слов может не быть, и Яндекс промолчит: столько ждём ответа на неё. */
const GRACE_MS = 700;
const GRACE_EMPTY_MS = 2_000;
const LINES_PER_CALL = 3;
/** Потоков в одном соединении HTTP/2 у Яндекса ограниченное число: дальше — по подключению на реплику. */
const LINES_TOTAL = 80;
const BYTES_PER_MS = 32;

type Turn = { event(event: SttEvent): void; down(why: string): void };
type Line = { call: string; wire: SttWire; turn: Turn | null; born: number; used: number; wrote: number; bytes: number; finals: number; closed: boolean; beat: ReturnType<typeof setInterval>; meter?: (seconds: number) => void };
type Opts = { host?: string; onPartial?: (text: string, fixed: boolean) => void; finishMs?: number; meter?: (seconds: number) => void };

const calls = new Map<string, Set<Line>>();
const ended = new Set<string>();
let total = 0;

function send(line: Line, message: Uint8Array, bytes = 0): void {
  line.wrote = Date.now();
  line.bytes += bytes;
  line.wire.write(message);
}

/** Забыть подключение и посчитать его звук: оплата — за всё подключение разом. */
function forget(line: Line): void {
  if (line.closed) return;
  line.closed = true;
  clearInterval(line.beat);
  total--;
  const lines = calls.get(line.call);
  lines?.delete(line);
  if (!lines?.size) {
    calls.delete(line.call);
    ended.delete(line.call);
  }
  if (line.bytes) line.meter?.(line.bytes / (BYTES_PER_MS * 1000));
}

function hangUp(line: Line): void {
  if (line.closed) return;
  forget(line);
  line.wire.end();
  setTimeout(() => line.wire.cancel(), 5_000).unref?.();
}

const tired = (line: Line, now: number) => now - line.born > LINE_MAX_MS || line.bytes > LINE_MAX_MS * BYTES_PER_MS;

function openLine(call: string, key: string, folder: string, opts: Opts): Line | null {
  const lines = calls.get(call) ?? new Set<Line>();
  if (lines.size >= LINES_PER_CALL || total >= LINES_TOTAL) return null;
  const now = Date.now();
  const line: Line = { call, turn: null, born: now, used: now, wrote: now, bytes: 0, finals: 0, closed: false, meter: opts.meter } as unknown as Line;
  line.wire = openStream(key, folder, {
    host: opts.host,
    eou: true,
    onEvent(event) {
      line.turn?.event(event);
      if (event.kind === "final") line.finals++;
    },
    onDone(why) {
      forget(line);
      const turn = line.turn;
      line.turn = null;
      turn?.down(why ?? "closed");
    },
  });
  line.beat = setInterval(() => {
    const at = Date.now();
    if (!line.turn && (at - line.used > LINE_IDLE_MS || tired(line, at))) hangUp(line);
    else if (at - line.wrote >= PING_MS) send(line, silenceMessage(PING_SILENCE_MS), PING_SILENCE_MS * BYTES_PER_MS);
  }, 1_000);
  line.beat.unref?.();
  lines.add(line);
  calls.set(call, lines);
  total++;
  return line;
}

/** Реплика звонка `call` в общем подключении. `null` — подключений слишком много, реплике нужно своё (`openStt`). */
export function openKept(call: string, key: string, folder: string, opts: Opts = {}): LiveStt | null {
  const free = [...(calls.get(call) ?? [])].find((l) => !l.turn && !tired(l, Date.now()));
  let line = free ?? openLine(call, key, folder, opts);
  if (!line) return null;
  // Свежему подключению вторая попытка не нужна: не поднялось — причина не в нём.
  let retry = !!free;
  let heard = new Heard(opts.onPartial, line.finals);
  const sent: [Uint8Array, number][] = [];
  let asks = 0;
  let settled: SttResult | null = null;
  let waiting: ((result: SttResult) => void) | null = null;
  let ending = false;
  let quietEnd = false;
  let grace = 0;
  let drain: ReturnType<typeof setTimeout> | null = null;

  const push = (message: Uint8Array, bytes = 0) => {
    sent.push([message, bytes]);
    if (line) send(line, message, bytes);
  };
  const ask = () => {
    asks++;
    heard.ask();
    push(eouMessage());
  };
  /** Отдать подключение следующей реплике, если по этой всё дописано; спорное — закрыть. */
  const release = (force = false) => {
    if (!line?.turn || line.turn !== turn) return;
    if (!heard.fixed() && !force) return;
    if (drain) clearTimeout(drain);
    line.turn = null;
    line.used = Date.now();
    if (force || ended.has(call) || tired(line, line.used)) hangUp(line);
  };
  const letGo = () => {
    release();
    if (line?.turn === turn) drain = setTimeout(() => release(true), CLEAN_MS);
  };
  const settle = (result: SttResult) => {
    if (settled) return;
    settled = result;
    waiting?.(result);
    letGo();
  };
  const check = () => {
    if (settled) return release();
    if (!ending) return;
    if (heard.fixed()) return settle({ text: heard.text() });
    if (!grace) return;
    const since = Date.now() - grace;
    if (heard.whole() && since >= (heard.count ? GRACE_MS : GRACE_EMPTY_MS)) settle({ text: heard.text() });
  };
  const turn: Turn = {
    event(event) {
      heard.event(event);
      check();
    },
    down(why) {
      line = null;
      if (drain) clearTimeout(drain);
      if (settled) return;
      const fresh = retry ? openLine(call, key, folder, opts) : null;
      retry = false;
      if (!fresh) return settle(heard.count ? { text: heard.text() } : { error: "stt_down", detail: why });
      line = fresh;
      fresh.turn = turn;
      heard = new Heard(opts.onPartial);
      for (let i = 0; i < asks; i++) heard.ask();
      for (const [message, bytes] of sent) send(fresh, message, bytes);
    },
  };
  line.turn = turn;

  return {
    write(pcm) {
      if (settled || ending) return;
      for (const message of audioMessages(pcm)) push(message, message.length);
    },
    eou() {
      if (!settled && !ending) ask();
    },
    end(quiet = false) {
      if (settled) return Promise.resolve(settled);
      ending = true;
      quietEnd = quiet && asks > 0;
      // После паузы говорили ещё (или паузы не было вовсе): просим дописать и это.
      if (!quietEnd) ask();
      return new Promise<SttResult>((resolve) => {
        const timers = [
          setTimeout(check, GRACE_MS + 10),
          setTimeout(check, GRACE_EMPTY_MS + 10),
          setTimeout(() => settle(heard.count ? { text: heard.text() } : { error: "stt_down", detail: "timeout" }), opts.finishMs ?? FINISH_MS),
        ];
        grace = Date.now();
        waiting = (result) => {
          timers.forEach(clearTimeout);
          resolve(result);
        };
        check();
        if (settled) waiting(settled);
      });
    },
    abort() {
      if (settled) return;
      ending = true;
      if (sent.length) ask();
      settled = { error: "stt_down", detail: "aborted" };
      if (sent.length) letGo();
      else if (line?.turn === turn) {
        line.turn = null;
        line.used = Date.now();
      }
    },
  };
}

/** Звонок кончился: свободные подключения закрываются сразу, занятое — когда допишет реплику. */
export function endKept(call: string): void {
  const lines = calls.get(call);
  if (!lines) return;
  ended.add(call);
  for (const line of [...lines]) if (!line.turn) hangUp(line);
}

/** Только для тестов. */
export const keptLines = (call: string): number => calls.get(call)?.size ?? 0;
