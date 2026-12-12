import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { botCopy } from "@/content/bot";
import { locales } from "@/lib/i18n";
import { BOT_BURST, botFlood, clipClientText, lastTurns } from "@/lib/qualify/bot-flood";
import { MAX_MESSAGE_CHARS, MAX_TURNS } from "@/lib/qualify/engine";
import { issuePromise, issueWindow, validClaim, validPromise } from "@/lib/qualify/minute";

/**
 * Проверка безопасности 30.11.2026: поток сообщений в бота жёг Opus и
 * заваливал владельца «📩 Обращениями», чат сайта не знал предела на всех,
 * а скидку по гарантии двадцати секунд давал флаг из браузера.
 */

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const KEY = "k".repeat(64);
const T0 = Date.parse("2026-11-30T10:00:00Z");

test("бот: всплеск сверх предела — одна просьба подождать, дальше тишина", () => {
  const chat = 900_000_001;
  for (let i = 0; i < BOT_BURST.limit; i++) assert.equal(botFlood(chat), "ok", `сообщение ${i + 1}`);
  assert.equal(botFlood(chat), "tell");
  assert.equal(botFlood(chat), "quiet");
  assert.equal(botFlood(chat), "quiet");
  // Другой чат свой счёт не делит.
  assert.equal(botFlood(900_000_002), "ok");
});

test("бот: текст клиента — длиной как в чате сайта, модели — последние реплики", () => {
  assert.equal(clipClientText("а".repeat(MAX_MESSAGE_CHARS + 500)).length, MAX_MESSAGE_CHARS);
  const long = Array.from({ length: 60 }, (_, i) => ({
    role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
    content: String(i),
  }));
  const tail = lastTurns(long);
  assert.ok(tail.length <= MAX_TURNS);
  assert.equal(tail[0].role, "user", "разговор для модели начинается со слов клиента");
  assert.equal(tail[tail.length - 1].content, "59");
  const short = long.slice(0, 5);
  assert.equal(lastTurns(short), short);
});

test("бот: просьба подождать есть на всех языках", () => {
  for (const locale of locales) assert.ok(botCopy(locale).slowDown.trim(), `${locale}: нет slowDown`);
});

test("бот: предел стоит после сотрудников и до первички, модели — обрезанная история", () => {
  const bot = read("app/api/telegram/webhook/route.ts");
  const staffAt = bot.indexOf("if (await handleStaffText(message, text)) return;");
  const floodAt = bot.indexOf("if (!(await floodPassed(chat.id, locale))) return;", staffAt);
  // Вход по ссылке с сайта (`/start <токен>`) тоже зовёт модель — свой предел до resumeFromSite.
  const resumeAt = bot.indexOf("await resumeFromSite(chat.id, payload");
  assert.ok(bot.lastIndexOf("floodPassed(chat.id, locale)", resumeAt) > resumeAt - 200);
  const respondAt = bot.indexOf("await respond(chat.id, session, message.from, clipClientText(text)");
  assert.ok(staffAt > 0 && floodAt > staffAt && respondAt > floodAt);
  assert.match(bot, /history: lastTurns\(history\)/);
  // Вещи от клиента (фото, голосовые) — тот же предел перед пересылкой владельцу.
  const media = bot.slice(bot.indexOf("async function handleClientMedia"), bot.indexOf("await relayClientMedia({"));
  assert.match(media, /floodPassed\(/);
});

test("чат сайта: предел на всех за сутки — та же форма, что без ключа", () => {
  const chat = read("lib/qualify/website-chat-handler.ts");
  assert.match(chat, /rateLimit\("chat:all", \{ limit: CHAT_DAY_CAP, windowMs: 24 \* 3600_000 \}\)/);
  const capAt = chat.indexOf('rateLimit("chat:all"');
  assert.match(chat.slice(capAt, capAt + 200), /chat_disabled/);
});

test("скидка по гарантии — только подпись сервера, не флаг из браузера", () => {
  const promise = issuePromise(KEY, T0);
  assert.ok(validPromise(KEY, promise, T0 + 7 * 24 * 3600_000));
  assert.equal(validPromise(KEY, promise, T0 + 31 * 24 * 3600_000), false, "подпись живёт месяц");
  assert.equal(validPromise("x".repeat(64), promise, T0 + 1000), false, "чужой ключ");
  // Подпись гарантии — не закрепление минуты, и наоборот; окно — ни то ни другое.
  assert.equal(validClaim(KEY, promise, T0 + 1000), false);
  assert.equal(validPromise(KEY, issueWindow(KEY, T0), T0 + 1000), false);
  assert.equal(validPromise(KEY, "mp_zzz_0000", T0), false);

  for (const file of ["lib/qualify/website-chat-handler.ts", "app/api/handoff/route.ts"]) {
    const source = read(file);
    assert.doesNotMatch(source, /body\.discount/, `${file}: флаг скидки из браузера`);
    assert.match(source, /checkPromise\(body\.promise\)/, `${file}: подпись гарантии не проверяется`);
  }
  const chat = read("lib/qualify/website-chat-handler.ts");
  assert.match(chat, /promiseClaim\(\)/);
  assert.match(chat, /reason: "promise", claim: token/);
  const panel = read("components/chat/chat-panel.tsx");
  assert.match(panel, /event\.reason === "promise"/);
  assert.doesNotMatch(panel, /^\s*discount,\s*$/m, "браузер больше не шлёт флаг скидки");
});
