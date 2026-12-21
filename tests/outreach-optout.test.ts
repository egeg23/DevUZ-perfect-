import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { HANDOVER_TEXT, readInbound, replyAllowed } from "@/lib/admin/outreach-talk";

const store = readFileSync(new URL("../lib/admin/outreach-talk-store.ts", import.meta.url), "utf8");
const runner = readFileSync(new URL("../scout/runner.mjs", import.meta.url), "utf8");

test("отказ важнее слова «макет», просьбы о звонке и любой стадии разговора", () => {
  for (const body of [
    "Пожалуйста, больше не пишите", "Не звоните, удалите мой номер", "Стоп!", "Неинтересно.",
    "Не хочу макет", "Не хочу никакого макета", "Не делайте макет", "Не согласен на прототип",
    "Макет не хочу", "Нет, спасибо!", "Я отказываюсь от макета", "Не присылайте прототип",
    "Yo‘q, rahmat!", "Menga yozmang", "Qo’ng’iroq qilmang", "Макет керак эмас", "Бошқа ёзманг",
    "Nie chcę makiety", "Proszę nie dzwonić", "Nie piszcie do mnie", "Nie, dziękuję",
    "Usuń mnie z listy", "Nie jestem zainteresowany", "Do not contact me",
  ]) {
    for (const stage of [null, "circle", "letter"] as const) {
      assert.equal(readInbound(body, { stage }), "stop", body);
    }
  }
  assert.equal(readInbound("Хочу макет"), "proto");
  assert.equal(readInbound("Да", { stage: "letter" }), "proto");
  assert.equal(readInbound("Не хочу терять клиентов. Что вы посоветуете?"), "talk");
});

test("клиент просит человека, в том числе когда в очереди уже стоит письмо", () => {
  for (const body of [
    "Позовите менеджера", "Позвоните мне", "Соедините с оператором", "Menejerga ulang",
    "Operator bilan gaplashmoqchiman", "Proszę o telefon", "Chcę porozmawiać z konsultantem",
  ]) {
    for (const stage of [null, "circle", "letter"] as const) {
      assert.equal(readInbound(body, { stage }), "human", body);
    }
  }
  const save = store.slice(store.indexOf("async function saveInbound("), store.indexOf("async function pauseTalk("));
  const stop = save.indexOf("await pauseTalk(");
  for (const branch of ["isAutoReply(body)", "answerHello(prospect", "pitchQueued(", "announcePrototype("]) {
    assert.ok(stop > 0 && stop < save.indexOf(branch), branch);
  }
  assert.match(save, /const pitching = !pause &&/);
  const pause = store.slice(store.indexOf("async function pauseTalk("), store.indexOf("async function answerHello("));
  assert.match(pause, /ai_handling: false/);
  assert.match(pause, /letter_wanted: null, letter_wanted_at: null, boss_promised_at: null/);
  assert.match(pause, /status: "failed"[\s\S]*\.eq\("direction", "out"\)\.eq\("status", "queued"\)/);
  assert.doesNotMatch(pause, /\.eq\("author"/);
});

test("просроченная проверка, отказ или ручной перехват блокируют автоматику", () => {
  const active = { status: "sent", closed_reason: null, ai_handling: true };
  const stopped = { ...active, ai_handling: false };
  const staff = { ...stopped, handover_reason: "менеджер отвечает сам", handled_by: "test" };
  for (const author of ["ai", "staff"]) {
    assert.equal(replyAllowed({}, author), false);
    assert.equal(replyAllowed(active, author), true);
    assert.equal(replyAllowed(active, author, "Не хочу макет"), false);
    assert.equal(replyAllowed(active, author, "Proszę o telefon"), false);
    assert.equal(replyAllowed(stopped, author), false);
    assert.equal(replyAllowed({ ...active, closed_reason: "refused" }, author), false);
    assert.equal(replyAllowed({ ...staff, closed_reason: "refused" }, author), false);
    assert.equal(replyAllowed(staff, author, "Yozmang"), false);
  }
  assert.equal(replyAllowed(staff, "staff", "Позовите менеджера"), true);
  assert.equal(replyAllowed(staff, "ai"), false);
  assert.equal(replyAllowed({ ...stopped, handover_reason: HANDOVER_TEXT.proto }, "ai"), true);
  assert.equal(replyAllowed({ ...stopped, handover_reason: HANDOVER_TEXT.qualified }, "ai", "Стоп!"), false);
});

test("каждая попытка Telegram повторно сверяет очередь, получателя и последнее входящее", () => {
  const send = runner.slice(runner.indexOf("const replyOnce ="), runner.indexOf("}, REPLY_MS));"));
  assert.match(runner, /const send = async \(to\) => \{[\s\S]*canDeliverReply\(message, key, to\)\.catch\(\(\) => false\)[\s\S]*return deliver\(to\)/);
  assert.doesNotMatch(send, /blogger: true/);
  assert.match(send, /\{ message: reply\.intro \}/);
  assert.equal((send.match(/await toPeer\(/g) ?? []).length, 3);
  assert.equal((send.match(/client\.send(?:Message|File)\(/g) ?? []).length, 3);
  assert.match(send, /if \(error === held\) return/);
  const check = store.slice(store.indexOf("export async function canDeliverReply("), store.indexOf("export async function nextReply("));
  assert.match(check, /\.eq\("status", "queued"\)/);
  assert.match(check, /current.error \|\| inbound.error/);
  assert.match(check, /replyAllowed\(p, row.author, inbound.data\?\.body\)/);
});
