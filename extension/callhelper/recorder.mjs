// 0.10.0 (владелец, 04.12.2026: «Запись разговора бы сделать чтобы
// сохранялся на компьютер локально у пользователя. Мы не храним данные, а для
// их колл центра это будет разбор разговоров», на план — «Погнали»).
// Запись звонка файлом на компьютер оператора: стерео (оператор слева, клиент
// справа) и текст разговора рядом. На наш сервер ни звук, ни файл не уходят.
// Включает руководитель в кабинете (`record_local` в GET /me).
// Имена файлов и текст — чистые функции, их проверяет тест
// (tests/callhelper-record.test.ts); MediaRecorder и папка — в браузере.

/** Около 14 МБ на час разговора: для разбора голоса хватает. */
export const REC_BITRATE = 32000;
/** Смена: звонок начинается, когда клиент уже заговорил, поэтому между звонками держим запись с запасом 15-30 с. */
export const ROTATE_MS = 15000;
export const REC_MIME = "audio/webm;codecs=opus";

const two = (n) => String(n).padStart(2, "0");
const clean = (value, max) =>
  String(value ?? "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}._-]+/gu, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, max);

/**
 * Имя файла без расширения: 2026-12-04_14-32-05_Анна_deal-45. Время — часы компьютера оператора.
 * @param {{ at: Date | number | string, operator?: string, externalId?: string }} meta
 */
export function recName({ at, operator, externalId }) {
  const d = at instanceof Date ? at : new Date(at);
  const parts = [`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`];
  const who = clean(operator, 40);
  if (who) parts.push(who);
  const ext = clean(externalId, 60);
  if (ext) parts.push(ext);
  return parts.join("_");
}

const OUTCOME_WORDS = { booked: "записался", callback: "перезвонить", refused: "отказ", voicemail: "автоответчик" };

/** Текст разговора рядом с записью: шапка, итог по этапам, отметка оператора и реплики. */
export function transcriptText({ at, operator, externalId, seconds, lines, summary, outcome }) {
  const d = at instanceof Date ? at : new Date(at);
  const out = [];
  out.push(`Звонок ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`);
  if (operator) out.push(`Оператор: ${operator}`);
  if (externalId) out.push(`Номер в АТС: ${externalId}`);
  if (Number.isFinite(seconds)) out.push(`Длительность: ${Math.floor(seconds / 60)} мин ${Math.round(seconds % 60)} с`);
  if (summary) {
    const stages = summary.stages || [];
    out.push(`Этапы: ${summary.stagesDone ?? stages.filter((s) => s.done).length} из ${stages.length}`);
    const open = stages.filter((s) => !s.done).map((s) => s.name);
    if (open.length) out.push(`Не пройдены: ${open.join(", ")}`);
    if (summary.objections?.length) out.push(`Возражения: ${summary.objections.join(", ")}`);
    if (summary.banned?.length) out.push(`Запрещённые слова: ${summary.banned.join(", ")}`);
    if (summary.recordNotice === false) out.push("Клиента не предупредили о записи.");
  }
  if (outcome && OUTCOME_WORDS[outcome]) out.push(`Итог оператора: ${OUTCOME_WORDS[outcome]}`);
  out.push("", "Разговор:");
  for (const l of lines || []) out.push(`${l.who === "operator" ? "Оператор" : "Клиент"}: ${l.text}`);
  out.push("");
  return out.join("\r\n");
}

/**
 * Записи одного открытого звука (rig). Звонок — один MediaRecorder от begin()
 * до finish(). В смене между звонками идут две записи со сдвигом ROTATE_MS:
 * когда звонок начался, остаётся старшая, в ней последние 15-30 с до начала
 * (клиент уже сказал первое слово, оператор поздоровался).
 */
export class Takes {
  /**
   * @param {any} stream
   * @param {{ Recorder?: any, now?: () => number, setTimer?: (fn: () => void, ms: number) => any, clearTimer?: (t: any) => void }} [opts]
   */
  constructor(stream, { Recorder = globalThis.MediaRecorder, now = () => Date.now(), setTimer = (fn, ms) => setInterval(fn, ms), clearTimer = (t) => clearInterval(t) } = {}) {
    this.stream = stream;
    this.Recorder = Recorder;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.idle = [];
    this.current = null;
    this.timer = null;
  }

  /** @param {any} [Recorder] */
  static supported(Recorder = globalThis.MediaRecorder) {
    return Boolean(Recorder) && (typeof Recorder.isTypeSupported !== "function" || Recorder.isTypeSupported(REC_MIME));
  }

  make() {
    const rec = new this.Recorder(this.stream, { mimeType: REC_MIME, audioBitsPerSecond: REC_BITRATE });
    const take = { rec, chunks: [], at: this.now(), done: null };
    take.done = new Promise((resolve) => {
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size) take.chunks.push(e.data);
      };
      rec.onstop = () => resolve();
      rec.onerror = () => resolve();
    });
    rec.start(1000);
    return take;
  }

  drop(take) {
    take.chunks = [];
    try {
      if (take.rec.state !== "inactive") take.rec.stop();
    } catch {
      // уже остановлена
    }
  }

  /** Смена, звонка нет: держим запас записи. */
  startIdle() {
    this.stopIdle();
    this.idle = [this.make()];
    this.timer = this.setTimer(() => {
      this.idle.push(this.make());
      while (this.idle.length > 2) this.drop(this.idle.shift());
    }, ROTATE_MS);
  }

  stopIdle() {
    if (this.timer) this.clearTimer(this.timer);
    this.timer = null;
    for (const t of this.idle) this.drop(t);
    this.idle = [];
  }

  /** Звонок начался: в смене — старшая запись запаса, иначе новая. */
  begin() {
    if (this.current) return;
    if (this.timer) this.clearTimer(this.timer);
    this.timer = null;
    const [keep, ...rest] = this.idle;
    for (const t of rest) this.drop(t);
    this.idle = [];
    this.current = keep || this.make();
  }

  /** Звонок кончился: файл записи или null, если записать не вышло. */
  async finish() {
    const take = this.current;
    this.current = null;
    if (!take) return null;
    try {
      if (take.rec.state !== "inactive") take.rec.stop();
    } catch {
      return null;
    }
    await take.done;
    if (!take.chunks.length) return null;
    return { blob: new Blob(take.chunks, { type: "audio/webm" }), at: take.at };
  }

  close() {
    this.stopIdle();
    if (this.current) this.drop(this.current);
    this.current = null;
  }
}

// --- папка для записей: File System Access, без нового разрешения расширения ---

const DB = "callhelper-rec";
const KEY = "dir";

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function kv(mode, fn) {
  const db = await idb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("kv", mode);
      const req = fn(tx.objectStore("kv"));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const folderSupported = () => typeof globalThis.showDirectoryPicker === "function";

export async function savedFolder() {
  try {
    return (await kv("readonly", (s) => s.get(KEY))) || null;
  } catch {
    return null;
  }
}

/** Выбор папки — только по нажатию. Выбранная запоминается. */
export async function pickFolder() {
  const dir = await globalThis.showDirectoryPicker({ id: "callhelper-rec", mode: "readwrite" });
  await kv("readwrite", (s) => s.put(dir, KEY));
  return dir;
}

/** Есть ли право писать в папку. `ask` — можно спросить (идёт нажатие). */
export async function folderReady(dir, ask = false) {
  if (!dir) return false;
  try {
    const opts = { mode: "readwrite" };
    if ((await dir.queryPermission(opts)) === "granted") return true;
    return ask ? (await dir.requestPermission(opts)) === "granted" : false;
  } catch {
    return false;
  }
}

async function writeIn(dir, name, data) {
  const file = await dir.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  await w.write(data);
  await w.close();
}

function download(name, data) {
  const href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}

/** Сохранить файл: в выбранную папку, а без права на неё — в «Загрузки». Где сохранили: "folder" | "downloads". */
export async function saveFile(dir, name, data) {
  if (dir && (await folderReady(dir))) {
    try {
      await writeIn(dir, name, data);
      return "folder";
    } catch {
      // папку убрали или нет места: сохраняем в «Загрузки»
    }
  }
  download(name, data);
  return "downloads";
}

// --- облако (0.11.0): диск компании или хранилище DevUz ---

/** Где лежит запись в облаке — для строки оператору. */
export const CLOUD_WHERE = { gdrive: "на Google Диск компании", ydisk: "на Яндекс Диск компании", devuz: "в хранилище DevUz" };

/** Ссылкам Яндекс Диска (компании и хранилища DevUz) нужен доступ расширения к их адресу: спрашиваем по нажатию «Начать звонок». */
export const DISK_UPLOAD_HOST = "https://*.disk.yandex.net/*";
export const needsDiskHost = (target) => target === "ydisk" || target === "devuz";

/** Положить файл по одноразовой ссылке Google или Яндекса. Бросает ошибку, если облако не приняло. */
export async function putFile(url, data, type) {
  const body = data instanceof Blob ? data : new Blob([data], { type });
  const res = await fetch(url, { method: "PUT", headers: { "Content-Type": type }, body });
  if (!res.ok) throw new Error(`cloud_${res.status}`);
}
