import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_OFFER } from "@/content/callhelper-offer";
import { CALLHELPER_CABINET, CALLHELPER_PAGE } from "@/content/callhelper-page";
import { hashPassword, loginOf, normLogin, verifyPassword } from "@/lib/callhelper/account";
import { CALL_COUNTRIES, binValid, taxIdOf } from "@/lib/callhelper/countries";
import { openAiCountry } from "@/lib/callhelper/openai-region";
import { CODE_TRIES, CODE_TTL_MS, cleanCode, codeAlive, codeFits, codeHash, newCode, SIGNUP_BOT, SIGNUP_START, SIGNUP_TTL_MS, newSignupToken, parseSignup, pendingAlive, readPending, signupTokenOf } from "@/lib/callhelper/signup";
import { CALLHELPER_PACKS, CALLHELPER_TARIFFS, CALLHELPER_TRIAL } from "@/lib/callhelper/tariffs";
import { trialVerdict } from "@/lib/callhelper/trial";

/**
 * Регистрация колл-центра в CallHelper без владельца, страница продукта,
 * кабинет и оферта (владелец, 26.11.2026: «Делай пока все остальное»).
 */

const INN = "7707083893"; // ИНН с верной контрольной суммой (Сбербанк, открытые данные).

test("форма регистрации: страна, компания, налоговый номер и согласие, которое не подставить", () => {
  const ru = { country: "RU", company: "ООО Ромашка", inn: INN };
  assert.deepEqual(parseSignup({ country: "RU", company: " ООО  Ромашка ", inn: "77 07 083893", name: "Анна", consent: true }), {
    ok: true,
    form: { company: "ООО Ромашка", country: "RU", inn: INN, name: "Анна" },
  });
  assert.deepEqual(parseSignup({ ...ru, company: "О", consent: true }), { ok: false, error: "company" });
  assert.deepEqual(parseSignup({ ...ru, country: "XX", consent: true }), { ok: false, error: "country" });
  assert.deepEqual(parseSignup({ ...ru, inn: "7707083894", consent: true }), { ok: false, error: "inn" });
  assert.deepEqual(parseSignup(ru), { ok: false, error: "consent" });
  assert.deepEqual(parseSignup({ ...ru, consent: "true" }), { ok: false, error: "consent" });
});

// Владелец, 22.12.2026: «вывели распознавание на русском языке но не для
// пользователей из России… русскоговорящих по миру 450 млн».
test("компания любой страны: номер проверяется по её правилам, ИИ обещан только там, где он разрешён", () => {
  assert.equal(taxIdOf("KZ", "971240001315"), "971240001315", "БИН с верной контрольной цифрой");
  assert.equal(taxIdOf("KZ", "971240001316"), "");
  assert.equal(binValid("000000000000"), false);
  assert.equal(taxIdOf("UZ", "301 234 567"), "301234567");
  assert.equal(taxIdOf("UZ", "30123456"), "");
  assert.equal(taxIdOf("BY", "ma1234567"), "MA1234567");
  assert.equal(taxIdOf("ZZ", "de 811-193-231"), "DE811193231");
  assert.equal(taxIdOf("ZZ", "0000000"), "");
  assert.equal(taxIdOf("??", INN), "");
  for (const c of CALL_COUNTRIES) if (c.code !== "ZZ") assert.equal(c.ai, openAiCountry(c.code), `${c.name}: обещание расходится с проверкой сервера`);
  // Тот же номер в другой стране — другая компания.
  const now = Date.parse("2026-12-22T10:00:00Z");
  const ask = { inn: "301234567", country: "UZ", phone: "+998 90 111 22 33", tg: "1", ipHash: "a", device: "b" };
  const other = { inn: "301234567", country: "BY", phone: "375291112233", tg: "2", ipHash: "c", device: "d", at: now - 40 * 86_400_000 };
  assert.deepEqual(trialVerdict(ask, [other], now), { ok: true });
  assert.deepEqual(trialVerdict(ask, [{ ...other, country: "UZ" }], now), { ok: false, reason: "used" });
});

test("код из бота: шесть цифр, отпечаток вместо кода, десять минут и пять попыток", () => {
  const token = newSignupToken();
  for (let i = 0; i < 50; i++) assert.match(newCode(), /^\d{6}$/);
  assert.equal(cleanCode(" 012 345 "), "012345");
  assert.equal(cleanCode("12345"), "");
  const c = { hash: codeHash(token, "012345"), at: 1_000, tries: 0, sends: 1, phone: "998901112233", tg: 1, chat: 1 };
  assert.equal(codeFits(token, c, "012345"), true);
  assert.equal(codeFits(token, c, "012346"), false);
  assert.equal(codeFits(newSignupToken(), c, "012345"), false, "код чужой заявки не подходит");
  assert.equal(codeAlive(c, 1_000 + CODE_TTL_MS - 1), true);
  assert.equal(codeAlive(c, 1_000 + CODE_TTL_MS), false);
  assert.equal(codeAlive({ ...c, tries: CODE_TRIES }, 1_001), false);
  const p = readPending({ token, company: "ТОО", country: "KZ", inn: "971240001315", at: 1, code: c });
  assert.deepEqual(p?.code, c);
  assert.equal(p?.country, "KZ");
  assert.equal(readPending({ token, company: "ТОО", inn: INN, at: 1, code: { hash: "x" } })?.code, undefined);
  const store = readFileSync("lib/callhelper/signup-store.ts", "utf8");
  const confirm = store.slice(store.indexOf("export async function confirmSignup"));
  // Попытка считается условным обновлением до сверки кода: перебор в несколько потоков лимит не обходит.
  assert.ok(confirm.indexOf('.eq("payload->code->>tries"') < confirm.indexOf("codeFits("));
  assert.ok(confirm.indexOf("codeFits(") < confirm.indexOf("createOrg("));
  assert.match(store, /code: \{ hash: codeHash\(token, code\), at: /, "в базу пишется отпечаток, не код");
});

test("вход и сброс пароля: почта или номер; сменить логин в кабинете можно только на почту", () => {
  assert.equal(loginOf("+998 (90) 111-22-33"), "998901112233");
  assert.equal(loginOf("8 900 111 22 33"), "79001112233");
  assert.equal(loginOf(" Boss@Mail.RU "), "boss@mail.ru");
  assert.equal(loginOf("boss"), "");
  assert.equal(normLogin("+998901112233"), "", "чужой номер себе логином не вписать");
  assert.ok(verifyPassword("длинный пароль", hashPassword("длинный пароль")));
  for (const f of ["login", "reset"]) assert.match(readFileSync(`app/api/callhelper/${f}/route.ts`, "utf8"), /loginOf\(body\?\.login\)/);
  assert.match(readFileSync("lib/callhelper/api.ts", "utf8"), /normLogin\(body\.login\)/);
});

test("токен регистрации: только свой вид, чужой /start не перехватывается", () => {
  const token = newSignupToken();
  assert.match(token, /^[a-z0-9]{24}$/);
  assert.equal(signupTokenOf(`${SIGNUP_START}${token}`), token);
  for (const other of ["", "maket", "partner", "cabinet", "login", "app-abc", "ch", "chat", `ch${token}x`, `ch${token.toUpperCase()}`, null]) {
    assert.equal(signupTokenOf(other), null, String(other));
  }
});

test("незаконченная регистрация живёт полчаса и читается только целой", () => {
  const token = newSignupToken();
  const p = readPending({ token, company: "ООО Ромашка", inn: INN, name: "", ipHash: "a", device: "b", at: 1_000 });
  assert.ok(p);
  assert.equal(pendingAlive(p, 1_000 + SIGNUP_TTL_MS - 1), true);
  assert.equal(pendingAlive(p, 1_000 + SIGNUP_TTL_MS), false);
  assert.equal(readPending({ token: "x", at: 1 }), null);
  assert.equal(readPending(null), null);
});

test("пробный компании один: тот же ИНН, номер или Telegram второй раз не проходят", () => {
  const now = Date.parse("2026-12-01T10:00:00Z");
  const ask = { inn: INN, phone: "+7 900 111-22-33", tg: "42", ipHash: "ip1", device: "d1" };
  assert.deepEqual(trialVerdict(ask, [], now), { ok: true });
  const old = { inn: "500100732259", phone: "79005556677", tg: "7", ipHash: "ip9", device: "d9", at: now - 400 * 86_400_000 };
  assert.deepEqual(trialVerdict(ask, [old], now), { ok: true });
  assert.deepEqual(trialVerdict(ask, [{ ...old, inn: INN }], now), { ok: false, reason: "used" });
  assert.deepEqual(trialVerdict(ask, [{ ...old, phone: "89001112233" }], now), { ok: false, reason: "used" });
  assert.deepEqual(trialVerdict(ask, [{ ...old, tg: "42" }], now), { ok: false, reason: "used" });
  assert.deepEqual(trialVerdict(ask, [{ ...old, device: "d1", at: now - 86_400_000 }], now), { ok: false, reason: "device" });
  assert.deepEqual(trialVerdict(ask, [{ ...old, ipHash: "ip1", at: now - 86_400_000 }], now), { ok: false, reason: "ip" });
});

test("бот: ключ в сообщении один раз, на каждый отказ есть слова, тире нет", () => {
  const done = SIGNUP_BOT.done("chk_test", "998901112233", CALLHELPER_TRIAL.days, CALLHELPER_TRIAL.minutes, "https://e/x", "https://e/c");
  assert.equal(done.split("chk_test").length, 2);
  assert.ok(done.includes(`${CALLHELPER_TRIAL.days} дня`) && done.includes(`${CALLHELPER_TRIAL.minutes} минут`));
  const texts = [done, SIGNUP_BOT.code("123456", "998901112233", "https://e/c"), SIGNUP_BOT.many, SIGNUP_BOT.ask("ООО"), SIGNUP_BOT.stale, SIGNUP_BOT.closed, SIGNUP_BOT.foreign, SIGNUP_BOT.failed, ...(["inn", "phone", "used", "device", "ip"] as const).map((r) => SIGNUP_BOT.refused(r))];
  for (const t of texts) {
    assert.ok(t && t.length > 20, t);
    assert.doesNotMatch(t, /[—–]/, t);
  }
});

test("код и ключ в чат уходят без пуша и колокольчика, чужой контакт номер не подтверждает", () => {
  const hook = readFileSync("app/api/telegram/webhook/route.ts", "utf8");
  const part = hook.slice(hook.indexOf("async function handleCallhelperContact"), hook.indexOf("async function handleClientMedia"));
  assert.match(part, /contact\.user_id !== fromId/);
  assert.match(part, /sendSignupCode\(chatId, fromId, contact\.phone_number\)/);
  assert.match(part, /await sendMessage\(chatId, text, \{ mirror: false \}\);/);
  // Регистрация разбирается раньше чата продаж: владелец проверяет её из своей лички.
  assert.ok(hook.indexOf("handleCallhelperStart(chat.id, signup)") < hook.indexOf("if (isSalesChat(chat.id))"));
  const store = readFileSync("lib/callhelper/signup-store.ts", "utf8");
  // Строка пробного пишется раньше ключа, регистрация забирается удалением строки чата.
  assert.ok(store.indexOf('.from("callhelper_trials")\n    .insert') < store.indexOf("await createOrg("));
  assert.match(store, /delete\(\)\.eq\("key", key\)\.select/);
  assert.match(store, /sendMessage\(chat, doneText\(made\.key, phone\), \{ mirror: false \}\)/);
  assert.doesNotMatch(store.slice(store.indexOf("tellOwnerSignup")), /\bkey\b.*sendMessage/);
});

test("страница, кабинет и оферта: числа только из тарифов, длинных тире нет", () => {
  const offer = JSON.stringify(CALLHELPER_OFFER);
  for (const t of CALLHELPER_TARIFFS) assert.ok(offer.includes(t.name), t.name);
  assert.ok(offer.includes("ничего не начисляется"));
  for (const p of CALLHELPER_PACKS) assert.ok(offer.replace(/\u00a0/g, " ").includes(`${p.rub.toLocaleString("ru-RU").replace(/\s/g, " ")} ₽`), `пакет ${p.minutes}`);
  assert.ok(offer.includes("152-ФЗ") && offer.includes("по поручению"));
  for (const text of [offer, JSON.stringify(CALLHELPER_PAGE), JSON.stringify(CALLHELPER_CABINET)]) assert.doesNotMatch(text, /[—–]| - /);
  // Своих цен на странице нет: рубли берутся из lib/callhelper/tariffs.ts.
  assert.doesNotMatch(JSON.stringify(CALLHELPER_PAGE), /\d[\d\s]*₽/);
  const page = readFileSync("app/[locale]/callhelper/page.tsx", "utf8");
  assert.match(page, /signupOpen\(\)/);
  assert.match(page, /CALLHELPER_TARIFFS\.map/);
  // Кабинет ходит в тот же API с кукой сессии, ключа в памяти браузера нет, в поиск не идёт.
  const kit = readFileSync("components/callhelper/cabinet-kit.ts", "utf8");
  assert.match(kit, /credentials: "same-origin"/);
  for (const f of ["cabinet.tsx", "cabinet-kit.ts", "cabinet-parts.tsx", "cabinet-overview.tsx", "cabinet-team.tsx"]) {
    assert.doesNotMatch(readFileSync(`components/callhelper/${f}`, "utf8"), /localStorage|sessionStorage/, f);
  }
  assert.match(readFileSync("app/[locale]/callhelper/cabinet/page.tsx", "utf8"), /index: false/);
});

test("регистрация до запуска закрыта: открывает владелец или минута запуска", () => {
  // С 02.12.2026 её открывает и дата запуска (tests/callhelper-launch.test.ts).
  const store = readFileSync("lib/callhelper/signup-store.ts", "utf8");
  assert.match(store, /signupOpenAt\(now\.getTime\(\)/);
  assert.match(readFileSync("lib/callhelper/tariffs.ts", "utf8"), /owner\?\.open === true/);
  const actions = readFileSync("app/admin/callhelper/actions.ts", "utf8");
  const part = actions.slice(actions.indexOf("export async function switchSignup"));
  assert.match(part.slice(0, 200), /requireRole\("admin"\)/);
  const route = readFileSync("app/api/callhelper/signup/route.ts", "utf8");
  assert.ok(route.indexOf("signupOpen()))") < route.indexOf("parseSignup(body)"));
});
