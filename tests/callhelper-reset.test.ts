import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";
import { RESET_BOT, RESET_START, RESET_TTL_MS, phoneMatches, readReset, resetAlive, resetTokenOf } from "@/lib/callhelper/reset";
import { newSignupToken, signupTokenOf } from "@/lib/callhelper/signup";

const read = (p: string) => readFileSync(p, "utf8");

test("восстановление пароля: ссылка в бота не путается с регистрацией", () => {
  const token = newSignupToken();
  assert.equal(resetTokenOf(`${RESET_START}${token}`), token);
  assert.equal(signupTokenOf(`${RESET_START}${token}`), null, "регистрация такую ссылку не берёт");
  assert.equal(resetTokenOf(`ch${token}`), null);
  assert.equal(resetTokenOf("chp<script>"), null);
  const webhook = read("app/api/telegram/webhook/route.ts");
  assert.ok(webhook.indexOf("resetTokenOf(start)") < webhook.indexOf("signupTokenOf(start)"), "сброс разбирается раньше регистрации");
});

test("восстановление пароля: номер только свой и только совпавший", () => {
  assert.equal(phoneMatches("+7 (999) 123-45-67", ["79991234567"]), true);
  assert.equal(phoneMatches("89991234567", [null, "+7 999 123 45 67"]), true);
  assert.equal(phoneMatches("79991234568", ["79991234567"]), false);
  assert.equal(phoneMatches("79991234567", [null, "", undefined]), false, "кабинет без номера не открыть никаким номером");
  assert.equal(phoneMatches("", [""]), false);
  const webhook = read("app/api/telegram/webhook/route.ts");
  assert.match(webhook, /resetWaits\(chatId\)[\s\S]{0,200}contact\.user_id !== fromId/, "чужой контакт не подходит");
  assert.match(webhook, /finishReset[\s\S]{0,200}mirror: false/, "пароль без пуша и колокольчика");
});

test("восстановление пароля: заявка живёт 30 минут, одноразовая, ответ сайта не выдаёт кабинет", () => {
  const p = readReset({ token: newSignupToken(), login: "a@b.ru", at: 1000 });
  assert.ok(p);
  assert.equal(resetAlive(p, 1000 + RESET_TTL_MS - 1), true);
  assert.equal(resetAlive(p, 1000 + RESET_TTL_MS), false);
  assert.equal(readReset({ token: "x", login: "a@b.ru", at: 1 }), null);
  const store = read("lib/callhelper/reset-store.ts");
  assert.ok(store.indexOf('delete().eq("key", `${PENDING}${token}`)') < store.indexOf("phoneMatches(phoneRaw"), "заявка удаляется до проверки номера");
  assert.match(store, /active === false\) return \{ ok: false, reason: "nomatch" \}/);
  const route = read("app/api/callhelper/reset/route.ts");
  assert.doesNotMatch(route, /callhelper_orgs/, "сайт не смотрит, есть ли такая почта");
  assert.match(route, /rateLimit\(`ch-reset-ip:/);
  assert.match(route, /rateLimit\(`ch-reset:\$\{login\}`/);
  assert.equal(RESET_BOT.nomatch.includes("не совпал"), true);
  for (const text of [RESET_BOT.ask, RESET_BOT.stale, RESET_BOT.nomatch, T.login.forgotText, T.login.forgotNext]) assert.doesNotMatch(text, /—|–/);
  assert.match(read("components/callhelper/cabinet.tsx"), /\/api\/callhelper\/reset/);
});
