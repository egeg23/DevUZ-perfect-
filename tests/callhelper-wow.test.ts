import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { repliesOf } from "@/lib/callhelper/learn";
import { NICHE_EXPERIENCE, experienceForPrompt, experienceOf, type ExperienceRow } from "@/lib/callhelper/niche-experience";
import { experienceFor } from "@/lib/callhelper/niche-experience-store";
import { planAllowed } from "@/lib/callhelper/orgs-admin";
import { ORG_PLANS, monthMinutes, orgGate, planRub, type Org } from "@/lib/callhelper/orgs";
import { EXAMPLE_SCRIPT } from "@/lib/callhelper/script";
import { suggest, suggestStream } from "@/lib/callhelper/suggest";
import { CALLHELPER_WOW } from "@/lib/callhelper/tariffs";

const org = (plan: Org["plan"], extra: Partial<Org> = {}): Org => ({
  id: "self",
  name: "Клиника Улыбка",
  plan,
  operators: 2,
  trialStartedAt: null,
  paidUntil: null,
  active: true,
  ...extra,
});

const row = (text: string, extra: Partial<ExperienceRow> = {}): ExperienceRow => ({ text, orgId: "other", orgName: "Дента Плюс", operator: "Марина", learnOff: false, ...extra });

test("WOW: тариф в списке, минуты 3 000 на место плюс пакеты, цена", () => {
  assert.ok((ORG_PLANS as readonly string[]).includes("wow"));
  const o = org("wow");
  assert.equal(monthMinutes(o), CALLHELPER_WOW.minutes * 2);
  assert.equal(planRub("wow"), CALLHELPER_WOW.rub);
  assert.equal(planRub("trial"), null);
  const gate = orgGate(o, (CALLHELPER_WOW.minutes * 2 - 10) * 60, Date.now(), 500);
  assert.ok(gate.ok && gate.minutesIncluded === CALLHELPER_WOW.minutes * 2 + 500 && gate.minutesLeft === 510);
  const over = orgGate(o, CALLHELPER_WOW.minutes * 2 * 60, Date.now());
  assert.deepEqual(over, { ok: false, reason: "minutes_over" }, "сверх пакета подсказки встают, как у всех");
});

test("WOW ставится только после 5 000 минут компании или тому, кто уже на нём", () => {
  const enough = CALLHELPER_WOW.afterMinutes * 60;
  assert.equal(planAllowed("wow", "work", enough - 60), false);
  assert.equal(planAllowed("wow", "work", enough), true);
  assert.equal(planAllowed("wow", "wow", 0), true);
  assert.equal(planAllowed("wow", null, 0), false);
  assert.equal(planAllowed("start", "trial", 0), true);
  const actions = readFileSync("app/admin/callhelper/actions.ts", "utf8");
  assert.match(actions, /patch\.plan === "wow"\) return \{ ok: false, error: "plan" \}/, "новому колл-центру WOW не выдаётся");
  const sql = readFileSync("supabase/migrations/0207_callhelper_wow.sql", "utf8");
  assert.match(sql, /'trial', 'start', 'work', 'wow'/);
  // WOW не покупается: счёт на тариф его бы снял.
  assert.match(readFileSync("lib/callhelper/api.ts", "utf8"), /org\.plan === "wow"\) return fail\(409, "wow_support"\)/);
});

test("опыт ниши: только чужие компании, без названий и имён, без отказавшихся, без повторов", () => {
  const got = experienceOf(
    [
      row("Понимаю, сумма серьёзная. Давайте врач посчитает точно, и решите спокойно, суббота или воскресенье?"),
      row("Понимаю, сумма серьёзная. Давайте врач посчитает точно, и решите спокойно, суббота или воскресенье?"),
      row("Своя компания не источник для самой себя, это её же ответ оператора.", { orgId: "self" }),
      row("Компания отказалась от сбора реплик, её ответ брать нельзя никогда.", { learnOff: true }),
      row("У нас в Дента Плюс врачи считают план бесплатно, приходите в субботу?"),
      row("Марина на связи, давайте я сама вас запишу на удобный день?"),
      row("Меня зовут Олег, давайте запишу вас на бесплатную консультацию?"),
      row("В клинике «Жемчуг» это делают за один визит, удобно завтра?"),
      row("коротко"),
    ],
    "self",
  );
  assert.deepEqual(got, ["Понимаю, сумма серьёзная. Давайте врач посчитает точно, и решите спокойно, суббота или воскресенье?"]);
  assert.deepEqual(
    experienceForPrompt(["Есть рассрочка на 12 месяцев, посчитаем?", "Давайте посчитаем точно, удобно в субботу?", "a1", "b", "c", "d"].filter((t) => t.length > 2), ["Рассрочка до 6 месяцев"]),
    ["Давайте посчитаем точно, удобно в субботу?"],
    "чужое число не идёт",
  );
  assert.equal(experienceForPrompt(["Рассрочка до 6 месяцев, посчитаем?"], ["рассрочка 6 месяцев"]).length, 1, "своё число можно");
  assert.equal(experienceForPrompt(["а", "б", "в", "г"], []).length, NICHE_EXPERIENCE.shown);
});

test("опыт ниши — только тарифу WOW и включённому колл-центру", () => {
  assert.equal(experienceFor(org("work")), null);
  assert.equal(experienceFor(org("trial")), null);
  assert.equal(experienceFor(org("wow", { active: false })), null);
  assert.equal(experienceFor(null), null);
  assert.equal(typeof experienceFor(org("wow")), "function");
});

const NICHE = { ...EXAMPLE_SCRIPT, mode: "ours" as const, niche: "implants", company: "Улыбка" };
const LINES = [
  { who: "operator" as const, text: "Здравствуйте, разговор записывается." },
  { who: "client" as const, text: "Дорого" },
];
const PHRASE = "Понимаю вас. Давайте врач посчитает точно, удобно в субботу?";

test("подсказка WOW: опыт ниши идёт модели данными в теге, по нише и возражению", async () => {
  const prompts: string[] = [];
  const asked: string[] = [];
  const exp = async (niche: string, objection: string) => {
    asked.push(`${niche}/${objection}`);
    return ["Понимаю, сумма серьёзная. Давайте посчитаем точно, суббота или воскресенье?", "Есть рассрочка на 24 месяца, удобно?"];
  };
  const got = await suggest(NICHE, LINES, async (s, p) => (prompts.push(s + "\n" + p), PHRASE), async () => null, exp);
  assert.equal(got.source, "model");
  assert.deepEqual(asked, ["implants/Дорого"]);
  assert.match(prompts[0], /<niche_experience>\n- Понимаю, сумма серьёзная/);
  assert.doesNotMatch(prompts[0], /24 месяца/, "чужое число не уходит модели");
  assert.match(prompts[0], /примеры того, как сказать, а не факты об этой компании/);

  // Без возражения, без ниши и без тарифа — тега нет.
  prompts.length = 0;
  await suggest(NICHE, [LINES[0], { who: "client", text: "Здравствуйте" }], async (s, p) => (prompts.push(p), PHRASE), async () => null, exp);
  await suggest({ ...NICHE, mode: "manual" }, LINES, async (s, p) => (prompts.push(p), PHRASE), async () => null, exp);
  await suggest(NICHE, LINES, async (s, p) => (prompts.push(p), PHRASE), async () => null);
  for (const p of prompts) assert.doesNotMatch(p, /<niche_experience>/);
});

test("подсказка WOW: база молчит или падает — подсказка без опыта, не ждёт", async () => {
  const prompts: string[] = [];
  const slow = () => new Promise<string[]>((resolve) => setTimeout(() => resolve(["Понимаю вас, давайте посчитаем точно?"]), 5_000).unref());
  const started = Date.now();
  await suggest(NICHE, LINES, async (s, p) => (prompts.push(p), PHRASE), async () => null, slow);
  assert.ok(Date.now() - started < NICHE_EXPERIENCE.waitMs + 600);
  await suggest(NICHE, LINES, async (s, p) => (prompts.push(p), PHRASE), async () => null, async () => {
    throw new Error("db");
  });
  for (const p of prompts) assert.doesNotMatch(p, /<niche_experience>/);
});

test("подсказка потоком тоже берёт опыт ниши", async () => {
  const prompts: string[] = [];
  const ask = async function* (s: string, p: string) {
    prompts.push(p);
    yield PHRASE;
  };
  const events = [];
  for await (const e of suggestStream(NICHE, LINES, ask, async () => null, async () => ["Понимаю, сумма серьёзная. Давайте посчитаем точно, суббота или воскресенье?"])) events.push(e);
  assert.match(prompts[0], /<niche_experience>/);
  assert.ok(events.some((e) => "phrase" in e && e.source === "model"));
  // Подсказки api.ts передают колл-центр, хранилище решает по тарифу.
  const api = readFileSync("lib/callhelper/api.ts", "utf8");
  assert.match(api, /store\.suggest\(script, cleanLines\(body\?\.lines\), org\)/);
  assert.match(api, /store\.suggestStream!\(s, l, org, tune\)/);
  const store = readFileSync("lib/callhelper/api-store.ts", "utf8");
  assert.match(store, /experienceFor\(org\)/);
  const sql = readFileSync("lib/callhelper/niche-experience-store.ts", "utf8");
  assert.match(sql, /callhelper_orgs\.learn_off", false/, "отказавшиеся от сбора не источник");
});

test("WOW автосалона: нехватка бюджета и сравнение салонов не смешивают находки", async () => {
  const script = { ...NICHE, niche: "auto_new" };
  for (const [text, expected] of [
    ["Мне кажется, что это слишком дорого.", "Дорого"],
    ["Такую сумму не потяну.", "Дорого"],
    ["У вас дорого, в другом салоне дешевле", "В другом салоне дешевле"],
    ["Сколько стоит машина?", "Я просто узнать цену"],
  ]) {
    const lines = [{ who: "client" as const, text }];
    const found = repliesOf(script, [...lines, { who: "operator", text: "Какие функции для вашей семьи особенно важны?" }]);
    assert.equal(found[0]?.objection, expected);
    const asked: string[] = [];
    const hint = await suggest(script, lines, async () => null, async () => null, async (n, o) => {
      asked.push(n + "/" + o);
      return [];
    });
    assert.equal(hint.hint.objection?.name, expected);
    assert.deepEqual(asked, ["auto_new/" + expected]);
  }
});
