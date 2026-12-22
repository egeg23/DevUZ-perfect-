import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_DPA } from "@/content/callhelper-dpa";
import { CALLHELPER_OFFER } from "@/content/callhelper-offer";
import { CALLHELPER_PRIVACY } from "@/content/callhelper-privacy";
import { TRAIN_DAYS, trainDeleteAfter, trainFileName, trainFolderName, trainSizeOf, trainTranscript, trainUploadOpen } from "@/lib/callhelper/train";

/**
 * Звонки из расширения — целиком в архив обучения DevUz на Google Диске
 * (владелец, 21.12.2026: «Мы должны полностью записывать разговоры чтобы по
 * ним дообучать наш сервис», «будем хранить на гугл диске просто», «Всем по
 * умолчанию»).
 */

test("текст для архива: обе стороны, контакты вырезаны, без компании и оператора", () => {
  const text = trainTranscript({
    callId: "c1",
    niche: "Имплантация",
    startedAt: "2026-12-21T10:00:00Z",
    summary: { seconds: 61.4, stagesDone: 2, stages: [{ name: "а", done: true }, { name: "б", done: true }, { name: "в", done: false }], objections: ["Дорого"], outcome: "booked" },
    lines: [
      { who: "operator", text: "Здравствуйте, клиника, меня зовут Анна" },
      { who: "client", text: "Мой номер +7 999 123-45-67, почта olga@mail.ru", tag: "Дорого" },
      { who: "client", text: "   " },
    ],
  });
  assert.match(text, /^Звонок c1\nНиша: Имплантация/);
  assert.match(text, /Этапы: 2 из 3/);
  assert.match(text, /Оператор: Здравствуйте/);
  assert.match(text, /Клиент \[Дорого\]: Мой номер \[номер\], почта \[почта\]/);
  assert.doesNotMatch(text, /999|olga@/);
  assert.equal(text.split("\n").filter((l) => l.startsWith("Клиент")).length, 1, "пустая реплика не пишется");
  assert.equal(trainFileName("abc", "audio"), "abc.webm");
  assert.equal(trainFileName("abc", "text"), "abc.txt");
  assert.equal(trainFolderName(null), "Звонки из расширения · Без ниши");
});

test("сроки и размеры архива", () => {
  const at = new Date("2026-12-21T00:00:00Z");
  assert.equal(trainDeleteAfter(at).getTime() - at.getTime(), TRAIN_DAYS * 86_400_000);
  assert.equal(TRAIN_DAYS, 180);
  assert.equal(trainSizeOf(10), 10);
  assert.equal(trainSizeOf(0), null);
  assert.equal(trainSizeOf(1.5), null);
  assert.equal(trainSizeOf("10"), null);
  assert.equal(trainUploadOpen({ startedAt: "2026-12-21T00:00:00Z", endedAt: "2026-12-21T01:00:00Z" }, new Date("2026-12-22T00:30:00Z")), true);
  assert.equal(trainUploadOpen({ startedAt: "2026-12-21T00:00:00Z", endedAt: "2026-12-21T01:00:00Z" }, new Date("2026-12-22T01:30:00Z")), false);
});

test("оферта, политика и договор поручения честно говорят про архив обучения", () => {
  const offer = JSON.stringify(CALLHELPER_OFFER);
  for (const must of ["архиве обучения DevUz", "Google Диске", "США", "180 дней", "получает его согласие", "сам является оператором"]) assert.ok(offer.includes(must), `оферта: ${must}`);
  assert.doesNotMatch(offer, /Файлы расширения Chrome и прошлые разговоры не принимаются/);
  const privacy = JSON.stringify(CALLHELPER_PRIVACY);
  for (const must of ["Архив обучения DevUz", "Google Диске", "США", "180 дней"]) assert.ok(privacy.includes(must), `политика: ${must}`);
  assert.doesNotMatch(privacy, /Не используем данные расширения Chrome/);
  const dpa = JSON.stringify(CALLHELPER_DPA);
  assert.ok(dpa.includes("архив обучения DevUz") || dpa.includes("архиве обучения DevUz"));
  assert.doesNotMatch(dpa, /после звонка целиком не сохраняется|за пределы России звук не передаётся/);
});

test("расширение пишет звонок для архива и шлёт звук само, без локального файла", () => {
  const panel = readFileSync("extension/callhelper/panel.mjs", "utf8");
  assert.match(panel, /trainOn = Boolean\(me\.train\)/);
  assert.match(panel, /if \(recordOn \|\| trainOn\) rig\.takes = openTakes\(rig\)/);
  assert.match(panel, /\/calls\/\$\{mine\.id\}\/train`/);
  assert.match(panel, /takeDone && recordOn \? await saveRecording/, "без записи руководителя файл на компьютере не остаётся");
  const manifest = JSON.parse(readFileSync("extension/callhelper/manifest.json", "utf8"));
  assert.deepEqual(manifest.permissions, ["sidePanel", "tabCapture", "activeTab", "storage"], "новых разрешений нет");
});

test("архив обучения: контакты вырезаны и из меток реплик, и из названий возражений", () => {
  const text = trainTranscript({
    callId: "c1",
    niche: null,
    startedAt: "2026-12-21T10:00:00Z",
    summary: { objections: ["пишите на test@example.invalid"] },
    lines: [{ who: "client", text: "дорого", tag: "звоните +7 999 123-45-67" }],
  });
  assert.doesNotMatch(text, /test@example\.invalid|999 123/);
});
