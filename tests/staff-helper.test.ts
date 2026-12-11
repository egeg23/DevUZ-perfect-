/**
 * Помощник сотруднику в боте студии (lib/admin/staff-helper.ts).
 *
 * Владелец, 22.10.2026: «Проверяй, если человек утверждает что он наш
 * сотрудник, то он может получать больше информации, которая касается
 * работы, услуг, как подойти к клиенту… не больше 500 символов в одном
 * ответе». Сеть не трогается: модель подменяется функцией.
 *
 * Запуск: npm test
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { LADDER, PROMO } from "@/lib/admin/mockup-offer";
import {
  HELPER_CHUNKS,
  HELPER_DAILY,
  HELPER_MAX_CHARS,
  HELPER_MODEL,
  HELPER_TURNS,
  answerStaff,
  claimsStaff,
  cleanReply,
  clipReply,
  forbiddenAsk,
  helperLang,
  knowledgeFor,
  notStaffText,
  pickChunks,
  resetHelper,
  type AskModel,
} from "@/lib/admin/staff-helper";
import { LONG_DASH } from "@/lib/proto/plain-text";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const manager = { id: "m-1", role: "manager" as const };
const owner = { id: "a-1", role: "admin" as const };

function fakeModel(reply: string) {
  const calls: Parameters<AskModel>[0][] = [];
  const ask: AskModel = async (input) => {
    calls.push(input);
    return reply;
  };
  return { ask, calls };
}

test("«я ваш сотрудник» узнаётся, клиент-менеджер чужой компании — нет", () => {
  for (const text of [
    "Я ваш новый менеджер по продажам",
    "Меня уже взяли к вам, какие у меня обязанности?",
    "я работаю у вас",
    "Sizda menejer bo‘lib ishlayman",
    "men xodimingizman",
  ]) {
    assert.equal(claimsStaff(text), true, text);
  }
  for (const text of [
    "Я менеджер компании Ромашка, нам нужен сайт",
    "Я ваш клиент, где мой макет?",
    "Сколько стоит лендинг?",
    "",
  ]) {
    assert.equal(claimsStaff(text), false, text);
  }
});

test("не-сотруднику — просьба добавить в «Команду», без цен и внутреннего", () => {
  for (const lang of ["ru", "uz", "pl", "en"] as const) {
    const text = notStaffText(lang);
    assert.match(text, /Команд|Jamoa|Zespół|Team/);
    assert.ok(!text.includes(String(PROMO.landing.price)) && !text.includes(String(LADDER.fixes.price)), lang);
    assert.ok(!LONG_DASH.test(text), lang);
  }
  assert.equal(helperLang("Assalomu alaykum, men sizda ishlayman"), "uz");
  assert.equal(helperLang("Здравствуйте"), "ru");
});

test("вебхук: не-сотрудник с «я ваш сотрудник» не доходит до первички и лида", () => {
  const route = read("app/api/telegram/webhook/route.ts");
  const client = route.slice(route.indexOf("async function handleClient("), route.indexOf("async function handleStaffText("));
  // Помощник — после команд и пустого текста, но раньше первички.
  const staffAt = client.indexOf("await handleStaffText(message, text)");
  assert.ok(staffAt > client.indexOf('text.startsWith("/")'), "команды разбираются раньше помощника");
  assert.ok(staffAt > client.indexOf("if (!text) return;"));
  assert.ok(staffAt < client.indexOf("await respond("), "помощник раньше первички");

  const helper = route.slice(route.indexOf("async function handleStaffText("), route.indexOf("Что мы знаем о человеке из публичных чатов"));
  // Сотрудник — только по базе.
  assert.match(helper, /findStaffByTelegram\(from\.id\)/);
  assert.match(helper, /notStaffText/);
  assert.match(helper, /alertStaffClaim/);
  assert.doesNotMatch(helper, /runQualifyTurn|respond\(|sendLead|queueWarm|offerLead/);
  // Модель помощника — только здесь, не на кнопках, кружках и голосовых.
  assert.equal(route.split("answerStaff(").length - 1, 1);
});

test("вебхук: команды, кружки и голосовые разобраны раньше помощника", () => {
  const route = read("app/api/telegram/webhook/route.ts");
  const body = route.slice(route.indexOf("async function route("));
  const client = body.indexOf("await handleClient(update.message)");
  for (const before of [
    "loginCommand(update.message.text)",
    "circleFromMessage(update.message)",
    "voiceFromMessage(update.message)",
    "streamCommand(update.message.text)",
    "learnCommand(update.message.text)",
    "partnerCommand(update.message.text)",
  ]) {
    const at = body.indexOf(before);
    assert.ok(at > 0 && at < client, before);
  }
});

test("сотрудник: недорогая модель, ответ не длиннее 500 знаков, без тире", async () => {
  resetHelper();
  assert.match(HELPER_MODEL, /haiku/);
  const long = `Начните с «Здравствуйте» — и ждите ответа. ${"Потом кружок, потом разбор сайта клиента. ".repeat(40)}`;
  const model = fakeModel(long);
  const answer = await answerStaff({ staff: manager, text: "Как подойти к клиенту, что писать первым?", ask: model.ask });
  assert.equal(answer.by, "model");
  assert.ok(answer.text.length <= HELPER_MAX_CHARS, String(answer.text.length));
  assert.match(answer.text, /[.!?]$/, "обрезано по границе предложения");
  assert.ok(!LONG_DASH.test(answer.text));
  assert.equal(model.calls.length, 1);
  const call = model.calls[0];
  assert.equal(call.model, HELPER_MODEL);
  assert.doesNotMatch(call.model, /opus/);
  assert.ok(call.max_tokens <= 300);
  // В модель — только несколько кусков знаний, а не вся инструкция.
  assert.ok((call.system.match(/^\[/gm) ?? []).length <= HELPER_CHUNKS);
  assert.ok(call.system.length < 6000, String(call.system.length));
});

test("разговор: в модель не больше 6 последних реплик", async () => {
  resetHelper();
  const model = fakeModel("Ответ коротко.");
  for (let i = 0; i < 6; i += 1) {
    await answerStaff({ staff: { id: "m-2", role: "manager" }, text: `Вопрос про касания ${i}`, ask: model.ask });
  }
  for (const call of model.calls) assert.ok(call.messages.length <= HELPER_TURNS);
  assert.equal(model.calls.at(-1)?.messages[0].role, "user");
});

test("дневной предел: после него модель не зовётся", async () => {
  resetHelper();
  const model = fakeModel("Да.");
  const now = Date.parse("2026-10-22T08:00:00Z");
  for (let i = 0; i < HELPER_DAILY; i += 1) await answerStaff({ staff: { id: "m-3", role: "manager" }, text: "Цены?", ask: model.ask, now });
  const over = await answerStaff({ staff: { id: "m-3", role: "manager" }, text: "Цены?", ask: model.ask, now });
  assert.equal(over.by, "limit");
  assert.equal(model.calls.length, HELPER_DAILY);
});

test("деньги студии менеджеру не уходят", async () => {
  resetHelper();
  const model = fakeModel("Доля студии 40 %.");
  const asked = await answerStaff({ staff: manager, text: "Какая доля студии и прибыль за месяц?", ask: model.ask });
  assert.equal(asked.by, "money");
  assert.equal(model.calls.length, 0, "модель не зовётся");
  assert.equal(forbiddenAsk("Какая прибыль студии?", "admin"), null);
  assert.equal(forbiddenAsk("Дай api key", "admin"), "secret");

  // В знаниях менеджера нет ни слова о доле и прибыли студии; у владельца есть.
  const studio = /дол[яеию]\s+студи|прибыл|кот[её]л|котл[аеу]\b|себестоим/iu;
  for (const lang of ["ru", "uz", "pl"] as const) {
    assert.ok(!knowledgeFor(manager, lang).some((c) => studio.test(c.text)), lang);
  }
  assert.ok(knowledgeFor(owner, "ru").some((c) => studio.test(c.text)));

  // Модель всё же сказала о деньгах — предложение у менеджера выпадает.
  const reply = "Лендинг стоит 500 $. Прибыль студии с него 300 $.";
  assert.equal(cleanReply(reply, "manager"), "Лендинг стоит 500 $.");
  assert.equal(cleanReply(reply, "admin"), reply);
});

test("цены в знаниях — из PROMO и LADDER, возражения — готовые ответы", () => {
  const picked = pickChunks("сколько стоит лендинг, клиент говорит дорого", knowledgeFor(manager, "ru"));
  assert.ok(picked.length > 0 && picked.length <= HELPER_CHUNKS);
  const prices = knowledgeFor(manager, "ru").find((c) => c.id === "prices");
  assert.ok(prices?.text.includes(`${PROMO.landing.price} $`) && prices.text.includes(`${LADDER.fixes.price} $`));
  assert.ok(knowledgeFor(manager, "uz").some((c) => c.id === "objection-expensive"));
});

test("обрезка по границе предложения", () => {
  const text = `${"Первое предложение тут. ".repeat(30)}`;
  const out = clipReply(text);
  assert.ok(out.length <= HELPER_MAX_CHARS);
  assert.match(out, /тут\.$/);
  const word = clipReply("слово ".repeat(200));
  assert.ok(word.length <= HELPER_MAX_CHARS && word.endsWith("…"));
});

test("макет в боте: помощник называет все сферы с шаблоном, список из кода и влезает в кусок целиком", async () => {
  // Владелец, 12.11.2026, на ответ «бот может собрать макет для трёх ниш»:
  // «Но ниш у нас больше же которые предлагаем. Поправь».
  const { INSTANT_NICHES, INSTANT_NICHE_LABEL } = await import("@/lib/proto/instant/types");
  const { nicheRows } = await import("@/lib/proto/instant/bot");
  const asks = {
    ru: ["Для каких ниш бот собирает макет?", "бот сам может собрать макет клиенту?", "какие сферы есть в /maket"],
    uz: ["Bot qaysi sohalar uchun maket yig‘adi?"],
    pl: ["Dla jakich branż bot składa makietę?"],
  } as const;
  for (const lang of ["ru", "uz", "pl"] as const) {
    const all = knowledgeFor(manager, lang);
    const chunk = all.find((c) => c.id === "instant-mockup");
    assert.ok(chunk, lang);
    for (const n of INSTANT_NICHES) assert.ok(chunk.text.includes(INSTANT_NICHE_LABEL[n][lang]), `${lang}: ${n}`);
    assert.ok(chunk.text.includes(String(INSTANT_NICHES.length)), `${lang}: число сфер`);
    assert.ok(chunk.text.length <= 900, `${lang}: модель видит кусок целиком (${chunk.text.length})`);
    assert.doesNotMatch(chunk.text, LONG_DASH, lang);
    for (const q of asks[lang]) assert.equal(pickChunks(q, all)[0]?.id, "instant-mockup", `${lang}: «${q}»`);
  }
  // Названия сфер — те же слова, что на кнопках бота.
  for (const lang of ["ru", "uz"] as const) {
    const buttons = nicheRows(lang).flat().map((b) => b.text.toLowerCase());
    for (const n of INSTANT_NICHES) assert.ok(buttons.includes(INSTANT_NICHE_LABEL[n][lang].toLowerCase()), `${lang}: кнопка ${n}`);
  }
  // Урок «Обучения» больше не говорит, что бот макетов не делает вовсе.
  const lesson = knowledgeFor(manager, "ru").find((c) => c.text.includes("собирает человек") && c.id.startsWith("learn-"));
  assert.ok(lesson && /\/maket/.test(lesson.text), "урок отличает макет по касанию от макета в боте");
  // И в инструкции список сфер стоит в начале пункта, до обрезки.
  const help = knowledgeFor(manager, "ru").find((c) => c.text.includes("Готовые шаблоны есть у четырнадцати сфер"));
  assert.ok(help && help.text.indexOf("услуги для бизнеса") < 900);
});


test("staff helper discards privileged conversation after a role change", async () => {
  resetHelper();
  const model = fakeModel("Синтетический ответ для проверки.");
  const now = Date.parse("2026-12-11T06:00:00Z");
  const id = "role-change";
  await answerStaff({ staff: { id, role: "admin" }, text: "Синтетический прежний вопрос", ask: model.ask, now });
  await answerStaff({ staff: { id, role: "admin" }, text: "Следующий вопрос", ask: model.ask, now });
  assert.equal(model.calls[1].messages.length, 3);
  await answerStaff({ staff: { id, role: "manager" }, text: "Как найти инструкцию?", ask: model.ask, now });
  assert.deepEqual(model.calls[2].messages, [{ role: "user", content: "Как найти инструкцию?" }]);
});

test("staff helper discards prior context after section access is revoked", async () => {
  resetHelper();
  const model = fakeModel("Синтетическая справка.");
  const now = Date.parse("2026-12-11T06:00:00Z");
  const id = "section-change";
  const granted = { id, role: "manager" as const, section_access: { "/admin/accounts": true } };
  const revoked = { id, role: "manager" as const, section_access: { "/admin/accounts": false } };
  const { opens } = await import("@/lib/admin/roles");
  assert.equal(opens(granted, "/admin/accounts"), true);
  assert.equal(opens(revoked, "/admin/accounts"), false);
  await answerStaff({ staff: granted, text: "Прежний синтетический вопрос", ask: model.ask, now });
  await answerStaff({ staff: revoked, text: "Как найти инструкцию?", ask: model.ask, now });
  assert.deepEqual(model.calls[1].messages, [{ role: "user", content: "Как найти инструкцию?" }]);
});
