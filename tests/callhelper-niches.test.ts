import assert from "node:assert/strict";
import { test } from "node:test";

import { analyze } from "@/lib/callhelper/engine";
import { fillSlots, resolveScript } from "@/lib/callhelper/modes";
import { NICHES, nicheByKey, nicheKnown } from "@/lib/callhelper/niches";
import { nicheProblems } from "@/lib/callhelper/niches/check";
import { callSummary } from "@/lib/callhelper/orgs";
import { cleanScript, formFromScript, scriptFromForm, scriptProblems } from "@/lib/callhelper/script";
import { suggest } from "@/lib/callhelper/suggest";

/**
 * Готовые сценарии ниш и три режима (владелец, 29.11.2026: «Проработай
 * сценарии разговора для 30 самых прибыльных ниш… И должно быть 3 режима:
 * Наш скрипт, автоматический… и ручной», «скрипт разговора и отработка
 * возражений на уровне профессионального сотрудника колл-центра по нише»).
 */

test("тридцать ниш, ключи разные, каждая проходит проверку текста", () => {
  assert.equal(NICHES.length, 30);
  assert.equal(new Set(NICHES.map((n) => n.key)).size, 30);
  for (const n of NICHES) assert.deepEqual(nicheProblems(n), [], n.key);
  // Ниши правда разные: у каждой свои возражения, а не одни и те же ответы.
  const answers = NICHES.flatMap((n) => n.objections.map((o) => o.answer));
  assert.equal(new Set(answers).size, answers.length, "ответы на возражения не повторяются между нишами");
});

test("подстановки: компания в ёлочках, без неё — место под название", () => {
  assert.equal(fillSlots("клиника {company}, меня зовут {name}", "Улыбка"), "клиника «Улыбка», меня зовут (ваше имя)");
  assert.equal(fillSlots("клиника {company}"), "клиника (название компании)");
});

const own = cleanScript({
  product: "Имплантация в клинике «Тест»",
  goal: "Записать на приём",
  stages: [{ name: "Приветствие", say: "Здравствуйте, клиника «Тест»", words: "клиника" }],
  objections: [{ name: "Дорого", words: "дорого", answer: "У нас есть рассрочка, давайте запишу?" }],
  must: ["разговор записывается"],
  banned: "дёшево",
});

test("«Ручной»: только сценарий колл-центра, ни ниши, ни общих возражений", () => {
  const manual = { ...own, mode: "manual" as const, niche: "implants" };
  const r = resolveScript(manual);
  assert.equal(r.base, false);
  assert.deepEqual(r.facts, []);
  assert.equal(r.script.objections.length, 1);
  // «Больно» есть только у ниши, «нет времени» — только в общих: в «Ручном» ни того, ни другого.
  assert.equal(analyze(manual, [{ who: "client", text: "а это больно?" }]).objection, null);
  assert.equal(analyze(manual, [{ who: "client", text: "мне некогда" }]).objection, null);
  assert.equal(analyze(manual, [{ who: "client", text: "дорого" }]).objection?.answer, own.objections[0].answer);
});

test("«Автоматический»: своё главнее, чего нет — из ниши, потом общие", () => {
  const auto = { ...own, mode: "auto" as const, niche: "implants" };
  const r = resolveScript(auto);
  assert.equal(r.base, true);
  assert.ok(r.facts.length >= 6);
  assert.equal(r.script.stages.length, 1, "этапы свои");
  assert.equal(analyze(auto, [{ who: "client", text: "дорого" }]).objection?.answer, own.objections[0].answer, "свой ответ на «дорого»");
  const pain = analyze(auto, [{ who: "client", text: "а это больно?" }]).objection;
  assert.equal(pain?.name, "Больно, боюсь", "ответ ниши на страх боли");
  assert.ok(analyze(auto, [{ who: "client", text: "мне некогда" }]).objection, "общие возражения остаются");
  assert.ok(r.script.banned.includes("дёшево") && r.script.banned.includes("гарантируем"), "запрещённое своё и ниши");
  // Пустой сценарий с нишей — этапы, продукт и цель из ниши.
  const empty = resolveScript(cleanScript({ mode: "auto", niche: "implants" }));
  assert.equal(empty.script.stages.length, nicheByKey("implants")!.stages.length);
  assert.ok(empty.script.goal);
  // Старые сценарии без режима работают как раньше.
  assert.equal(resolveScript(own).base, true);
  assert.deepEqual(resolveScript(own).script.objections, own.objections);
});

test("«Наш скрипт»: сценарий ниши целиком с названием компании", () => {
  const ours = cleanScript({ mode: "ours", niche: "implants", company: "Улыбка" });
  const r = resolveScript(ours);
  assert.equal(r.script.stages.length, nicheByKey("implants")!.stages.length);
  assert.match(r.script.stages[0].say, /клиника «Улыбка»/);
  assert.doesNotMatch(JSON.stringify(r.script), /\{company\}|\{name\}/);
  assert.equal(resolveScript(r.script).script.stages.length, r.script.stages.length, "повторный разбор ничего не меняет");
  const hint = analyze(ours, [{ who: "operator", text: r.script.stages[0].say }]);
  assert.equal(hint.stages[0].done, true, "прочитал фразу этапа — этап пройден");
  assert.equal(hint.noRecordNotice, false);
  // Итог звонка — по тому же разобранному сценарию.
  const summary = callSummary(ours, [{ who: "client", text: "боюсь, что больно" }], 30);
  assert.deepEqual(summary.objections, ["Больно, боюсь"]);
});

test("проверка сценария знает режимы и ниши", () => {
  assert.deepEqual(scriptProblems(cleanScript({ mode: "ours", niche: "implants" }), nicheKnown), []);
  assert.deepEqual(scriptProblems(cleanScript({ mode: "ours" }), nicheKnown), ["niche"]);
  assert.deepEqual(scriptProblems(cleanScript({ mode: "ours", niche: "nope" }), nicheKnown), ["niche"]);
  assert.deepEqual(scriptProblems(cleanScript({ mode: "auto", niche: "implants" }), nicheKnown), []);
  assert.deepEqual(scriptProblems(cleanScript({ mode: "manual", niche: "implants" }), nicheKnown), ["product", "goal", "stages"]);
  // Форма туда и обратно не теряет режим, нишу и компанию.
  const back = scriptFromForm(formFromScript(cleanScript({ ...own, mode: "ours", niche: "implants", company: "Улыбка" })));
  assert.equal(back.mode, "ours");
  assert.equal(back.niche, "implants");
  assert.equal(back.company, "Улыбка");
  assert.equal(cleanScript({ mode: "hack", niche: "../x" }).mode, undefined);
  assert.equal(cleanScript({ niche: "../x" }).niche, undefined);
});

test("модель: в «Автоматическом» знает нишу, в «Ручном» — нет и держится сценария", async () => {
  const prompts: string[] = [];
  const ask = async (system: string, prompt: string) => {
    prompts.push(system + "\n" + prompt);
    return "Понимаю вас. Давайте запишу на консультацию, когда удобно?";
  };
  await suggest({ ...own, mode: "auto", niche: "implants" }, [{ who: "client", text: "а больно?" }], ask);
  await suggest({ ...own, mode: "manual", niche: "implants" }, [{ who: "client", text: "а больно?" }], ask);
  assert.match(prompts[0], /\n<niche>\n/);
  assert.match(prompts[0], /Режим сценария: Автоматический/);
  assert.doesNotMatch(prompts[1], /\n<niche>\n/);
  assert.match(prompts[1], /Режим сценария: Ручной/);
});

test("возражение разворачивается доводом, а не «понимаю» (владелец, 22.12.2026)", () => {
  // Панель крупно показывает первое предложение: там должен стоять довод.
  const soothe = /^(Понимаю|Конечно|Понятн|Опасение понятн|Правильно[,.])/;
  const care = new Set(["ivf", "rehab", "bankruptcy"]);
  for (const n of NICHES) {
    if (care.has(n.key)) continue;
    for (const o of n.objections) if (/^(Дорого|Подумаю)/.test(o.name)) assert.doesNotMatch(o.answer, soothe, `${n.key}: ${o.name}`);
  }
  const winter = NICHES.find((n) => n.key === "windows")?.objections.find((o) => o.name === "Зима, сейчас не время");
  assert.match(winter?.answer ?? "", /^А летом сезон/);
  // Рост цен обещать нельзя: только «обычно».
  for (const n of NICHES) for (const o of n.objections) assert.doesNotMatch(o.answer, /цен[аы] (точно )?вырастет/i, `${n.key}: ${o.name}`);
});
