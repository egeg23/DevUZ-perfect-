import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { REC_BITRATE, ROTATE_MS, Takes, recName, transcriptText } from "../extension/callhelper/recorder.mjs";
import { CALLHELPER_DPA } from "@/content/callhelper-dpa";
import { CALLHELPER_OFFER } from "@/content/callhelper-offer";
import { CALLHELPER_PRIVACY } from "@/content/callhelper-privacy";

/**
 * Расширение 0.10.0 (владелец, 04.12.2026: «Запись разговора бы сделать чтобы
 * сохранялся на компьютер локально у пользователя. Мы не храним данные»):
 * запись звонка и текст разговора — файлами у оператора, к нам не уходят.
 */

test("имя файла: дата, время, оператор, номер сделки, без знаков, которые не любит Windows", () => {
  const at = new Date(2026, 11, 4, 14, 32, 5);
  assert.equal(recName({ at, operator: "Анна С.", externalId: "deal:45" }), "2026-12-04_14-32-05_Анна-С_deal-45");
  assert.equal(recName({ at, operator: "", externalId: "" }), "2026-12-04_14-32-05");
  const odd = recName({ at, operator: 'a/b\\c:*?"<>|', externalId: "../../x" });
  assert.doesNotMatch(odd, /[\\/:*?"<>|]|\.\./);
  assert.ok(recName({ at, operator: "я".repeat(200) }).length < 70);
});

test("текст разговора: шапка, итог, отметка оператора, реплики по ролям", () => {
  const text = transcriptText({
    at: new Date(2026, 11, 4, 14, 32),
    operator: "Анна",
    externalId: "deal:45",
    seconds: 125,
    lines: [
      { who: "operator", text: "Здравствуйте, разговор записывается." },
      { who: "client", text: "Это дорого." },
    ],
    summary: { stagesDone: 1, stages: [{ name: "Знакомство", done: true }, { name: "Запись", done: false }], objections: ["Дорого"], banned: [], recordNotice: true },
    outcome: "callback",
  });
  for (const part of ["Оператор: Анна", "Номер в АТС: deal:45", "2 мин 5 с", "Этапы: 1 из 2", "Не пройдены: Запись", "Возражения: Дорого", "Итог оператора: перезвонить", "Оператор: Здравствуйте", "Клиент: Это дорого."]) {
    assert.ok(text.includes(part), part);
  }
  assert.ok(text.includes("\r\n"), "переводы строк для Блокнота");
});

class FakeRec {
  static made: FakeRec[] = [];
  state = "recording";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  stream: unknown;
  opts: { mimeType: string; audioBitsPerSecond: number };
  constructor(stream: unknown, opts: { mimeType: string; audioBitsPerSecond: number }) {
    this.stream = stream;
    this.opts = opts;
    FakeRec.made.push(this);
  }
  start() {}
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob([new Uint8Array(10)]) });
    this.onstop?.();
  }
  static isTypeSupported = () => true;
}

test("смена: между звонками две записи со сдвигом, звонок берёт старшую, остальные выброшены", async () => {
  FakeRec.made = [];
  let t = 0;
  let tick: (() => void) | null = null;
  const takes = new Takes({}, { Recorder: FakeRec, now: () => t, setTimer: (fn: () => void) => ((tick = fn), 1), clearTimer: () => (tick = null) });
  takes.startIdle();
  t = ROTATE_MS;
  tick!();
  t = ROTATE_MS * 2;
  tick!();
  assert.equal(FakeRec.made.length, 3);
  assert.equal(FakeRec.made[0].state, "inactive", "самая старая выброшена");
  takes.begin();
  assert.equal(tick, null, "смена записей встала на время звонка");
  assert.equal(FakeRec.made[2].state, "inactive", "младшая выброшена");
  const got = await takes.finish();
  assert.ok(got);
  assert.equal(got!.at, ROTATE_MS, "запись с запасом до начала звонка");
  assert.equal(FakeRec.made[1].opts.audioBitsPerSecond, REC_BITRATE);
  assert.equal(await takes.finish(), null);
});

test("смена с таймером браузера: setInterval не зовётся от имени записи (Illegal invocation)", () => {
  // Chrome бросает «Illegal invocation», если setInterval вызван как метод чужого объекта.
  const real = { set: globalThis.setInterval, clear: globalThis.clearInterval };
  const ticks: unknown[] = [];
  function strictSet(this: unknown, fn: () => void, ms: number) {
    if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
    ticks.push(ms);
    return 7 as unknown as ReturnType<typeof setInterval>;
  }
  function strictClear(this: unknown) {
    if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
  }
  (globalThis as { setInterval: unknown }).setInterval = strictSet;
  (globalThis as { clearInterval: unknown }).clearInterval = strictClear;
  try {
    FakeRec.made = [];
    const takes = new Takes({}, { Recorder: FakeRec, now: () => 1 });
    takes.startIdle();
    takes.begin();
    assert.deepEqual(ticks, [ROTATE_MS]);
  } finally {
    globalThis.setInterval = real.set;
    globalThis.clearInterval = real.clear;
  }
});

test("звонок без смены: запись от начала до конца", async () => {
  FakeRec.made = [];
  const takes = new Takes({}, { Recorder: FakeRec, now: () => 5 });
  takes.begin();
  const got = await takes.finish();
  assert.equal(FakeRec.made.length, 1);
  assert.ok(got && got.blob.size > 0);
});

test("включает руководитель, файлы не уходят к нам, разрешений не добавилось, документы с новой редакцией", () => {
  const manifest = JSON.parse(readFileSync("extension/callhelper/manifest.json", "utf8"));
  assert.deepEqual(manifest.permissions, ["sidePanel", "tabCapture", "activeTab", "storage"], "без «downloads»: иначе Chrome отключит расширение у всех до подтверждения");
  const panel = readFileSync("extension/callhelper/panel.mjs", "utf8");
  assert.match(panel, /recordOn = Boolean\(me\.record_local\)/);
  assert.match(panel, /ear\.who === "operator" \? 0 : 1/, "оператор слева, клиент справа");
  const rec = readFileSync("extension/callhelper/recorder.mjs", "utf8");
  // Запись уходит только по одноразовой ссылке, которую выдал наш сервер (облако, 0.11.0): fetch — только в putFile.
  assert.doesNotMatch(rec.replace(/export async function putFile[\s\S]*?\n}\n/, ""), /fetch\(|XMLHttpRequest|sendBeacon/, "запись никуда больше не отправляется");
  const flat = (doc: { sections: readonly { items: readonly string[] }[] }) => doc.sections.flatMap((s) => s.items).join(" ");
  assert.match(flat(CALLHELPER_PRIVACY), /в папку на компьютере оператора или в «Загрузки»/);
  assert.doesNotMatch(flat(CALLHELPER_PRIVACY), /ни в расширении/);
  assert.match(flat(CALLHELPER_OFFER), /Запись звонков включает Заказчик в личном кабинете и выбирает/);
  assert.match(flat(CALLHELPER_DPA), /не по поручению/);
  const all = [flat(CALLHELPER_PRIVACY), flat(CALLHELPER_OFFER), flat(CALLHELPER_DPA), readFileSync("content/callhelper-export.ts", "utf8")].join(" ");
  assert.doesNotMatch(all, /[—–]/, "без длинных тире");
});
