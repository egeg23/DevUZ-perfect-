import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_PRIVACY, CALLHELPER_PRIVACY_DATE } from "@/content/callhelper-privacy";
import { CALLHELPER_CABINET, CALLHELPER_PAGE } from "@/content/callhelper-page";
import { LEARN, alike, applyFinding, findingsOf, repliesOf } from "@/lib/callhelper/learn";
import { resolveScript } from "@/lib/callhelper/modes";
import { NICHES } from "@/lib/callhelper/niches";
import { EXAMPLE_SCRIPT, cleanScript, scriptProblems } from "@/lib/callhelper/script";

const L = (who: "client" | "operator", text: string) => ({ who, text });

test("реплика оператора: первый ответ на возражение, читал с экрана или сказал сам", () => {
  const answer = EXAMPLE_SCRIPT.objections[0].answer;
  const lines = [
    L("operator", "Здравствуйте, разговор записывается."),
    L("client", "Дорого"),
    L("operator", answer),
    L("client", "Мне надо подумать"),
    L("operator", "Конечно, это серьёзная покупка."),
    L("operator", "Давайте я пришлю расчёт, а в четверг наберу и отвечу на вопросы."),
    L("client", "Дорого всё равно"),
    L("operator", "Второй ответ на то же возражение в счёт не идёт, он длинный и другой."),
    L("client", "да"),
    L("operator", "Ок"),
  ];
  const got = repliesOf(EXAMPLE_SCRIPT, lines);
  assert.equal(got.length, 2, "по одному ответу на возражение");
  assert.equal(got[0].own, false, "ответ сценария слово в слово: читал с экрана");
  assert.equal(got[1].own, true);
  assert.match(got[1].text, /^Конечно.*вопросы\.$/, "реплики оператора подряд склеены");
  assert.ok(got.every((r) => r.text.length <= LEARN.max));
  assert.equal(repliesOf(EXAMPLE_SCRIPT, [L("client", "Дорого"), L("operator", "Угу")]).length, 0, "короткое «угу» не находка");
  assert.equal(repliesOf(EXAMPLE_SCRIPT, [L("client", "Дорого")]).length, 0, "оператор не ответил");
  assert.ok(alike("давайте посчитаем точную сумму", "Давайте посчитаем точную сумму вместе") > 0.9);
  assert.equal(alike("привет", ""), 0);
});

test("находка в сценарий: слова возражения прежние, «Наш скрипт» становится «Автоматическим»", () => {
  const niche = NICHES[0];
  const ours = cleanScript({ mode: "ours", niche: niche.key, company: "Улыбка" });
  const name = niche.objections[0].name;
  const next = applyFinding(ours, name, "  Понимаю вас.   Давайте посчитаю точно.  ");
  assert.ok(next);
  assert.equal(next.mode, "auto");
  assert.deepEqual(scriptProblems(next, () => true), []);
  const resolved = resolveScript(next);
  const mine = resolved.script.objections.filter((o) => o.name === name);
  assert.equal(mine.length, 1, "ответ ниши на это возражение заменён, а не продублирован");
  assert.equal(mine[0].answer, "Понимаю вас. Давайте посчитаю точно.");
  assert.deepEqual(mine[0].words, niche.objections[0].words.slice(0, 15));
  assert.equal(resolved.script.objections.length, niche.objections.length, "остальные возражения ниши на месте");
  assert.equal(resolved.script.stages.length, niche.stages.length);

  // Общее возражение, которого в сценарии нет: слова берутся из общих.
  const base = applyFinding(cleanScript({ product: "x", goal: "y" }), "Подумаю", "Давайте я наберу в четверг.");
  assert.ok(base?.objections[0].words.includes("подумаю"));
  assert.equal(applyFinding(EXAMPLE_SCRIPT, "Такого нет", "ответ"), null);
  assert.equal(applyFinding(cleanScript({ product: "x", goal: "y", mode: "manual" }), "Подумаю", "ответ"), null, "в «Ручном» общих возражений нет");
});

test("находки без сценария и с пустым списком не падают", () => {
  assert.deepEqual(findingsOf([], null), []);
  const one = findingsOf([{ id: "1", objection: "Дорого", stage: null, text: "Свой ответ оператора на цену.", own: true, booked: false, operator: null, at: "2026-12-01T10:00:00Z" }], null);
  assert.equal(one[0].operators[0].name, "Без имени");
  assert.ok(one[0].scriptAnswer, "ответ общих возражений, если сценария нет");
});

test("обучение: таблица закрыта, тексты честные, WOW только в оферте", () => {
  const sql = readFileSync("supabase/migrations/0200_callhelper_replies.sql", "utf8");
  assert.match(sql, /alter table public\.callhelper_replies enable row level security/);
  assert.match(sql, /unique \(call_id, objection\)/);
  assert.match(sql, /learn_off boolean not null default false/);
  assert.doesNotMatch(sql, /client|клиента текст/i);

  assert.equal(CALLHELPER_PRIVACY_DATE, "22.12.2026");
  const privacy = JSON.stringify(CALLHELPER_PRIVACY);
  assert.match(privacy, /что оператор ответил на возражение/);
  assert.match(privacy, /без слов клиента/);
  assert.match(privacy, /согласий обоих собеседников/);
  assert.match(privacy, /В программе не используются данные расширения Chrome/);
  assert.match(privacy, /через 90 дней/);
  // Кабинет называет WOW только компании, которая уже на нём (имя тарифа и
  // «продлевается через поддержку»), а не предлагает его.
  const cabinet = { ...CALLHELPER_CABINET, access: { ...CALLHELPER_CABINET.access, plan: {} }, pay: { ...CALLHELPER_CABINET.pay, wow: "" } };
  assert.match(CALLHELPER_CABINET.pay.wow, /через поддержку/);
  const page = JSON.stringify(CALLHELPER_PAGE) + JSON.stringify(cabinet);
  // С 21.12.2026 звонок целиком идёт в архив обучения (оферта, раздел 6): страница говорит об этом прямо.
  assert.match(page, /Звонок целиком, звук и текст, по умолчанию сохраняется/);
  assert.doesNotMatch(page, /[Зз]апись звонка мы не храним|[Сс]лова клиента не сохраняются|за границу голос не уходит/);
  for (const text of [privacy, page]) {
    assert.doesNotMatch(text, /WOW|24 990|24990/, "тариф WOW только в оферте");
    assert.doesNotMatch(text, /[—–]/);
  }
  // Сохранение стоит после итога звонка и не роняет его.
  const api = readFileSync("lib/callhelper/api.ts", "utf8");
  assert.match(api, /store\.learn && !org\.learnOff/);
  assert.match(api, /learn\.save\(.*\)\.catch/);
});
