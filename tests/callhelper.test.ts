import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { analyze, hasWord, objectionByName, objectionIn } from "@/lib/callhelper/engine";
import { repliesOf } from "@/lib/callhelper/learn";
import { nicheScript, resolveScript } from "@/lib/callhelper/modes";
import { NICHES } from "@/lib/callhelper/niches";
import { callSummary } from "@/lib/callhelper/orgs";
import { LIVE_PARAPHRASES, PARAPHRASES } from "@/tests/fixtures/callhelper-paraphrases";
import { EXAMPLE_SCRIPT, cleanScript, formFromScript, scriptFromForm, scriptProblems } from "@/lib/callhelper/script";
import { PHRASE_MAX, cleanLines, labelLines, fitPhrase, maskPersonal, objectionList, phraseProblems, pickedObjection, quickSuggest, recordReminder, splitReply, suggest, suggestStream, type HintEvent, type Suggestion } from "@/lib/callhelper/suggest";
import { SECTIONS } from "@/lib/admin/roles";

/**
 * DevUz CallHelper (владелец, 25.11.2026: «Давай сделаем ИИ суфлёра для
 * колл-центров…», «Делаем, название: DevUz CallHelper»): сценарий звонка,
 * подсказки кодом, фраза модели с проверкой, персональные данные до модели.
 */

test("слово сценария — с начала слова, ё как е, регистр не важен", () => {
  assert.ok(hasWord("Ну это ДОРОГОВАТО для нас", "дорог"));
  assert.ok(!hasWord("Это недорого", "дорог"));
  assert.ok(hasWord("Я за рулем сейчас", "за рулём"));
  assert.ok(!hasWord("что угодно", "а"));
});

test("возражение: сначала своё из сценария, потом общее; одноимённое общее берёт ответ сценария", () => {
  const own = objectionIn("Ой, денег нет сейчас", EXAMPLE_SCRIPT);
  assert.equal(own?.from, "script");
  assert.equal(own?.name, "Дорого");
  const base = objectionIn("Перезвоните, я занят", EXAMPLE_SCRIPT);
  assert.equal(base?.from, "base");
  assert.equal(base?.name, "Нет времени");
  // «дешевле» есть только в общих словах «Дорого», но в сценарии есть своё «Дорого» — ответ его.
  const named = objectionIn("Где-то же дешевле", EXAMPLE_SCRIPT);
  assert.equal(named?.from, "script");
  assert.match(named?.answer ?? "", /рассрочка/);
  assert.equal(objectionIn("Да, слушаю вас", EXAMPLE_SCRIPT), null);
});

test("разбор разговора: этапы, текущий, запрещённые слова, обязательные фразы, запись", () => {
  const start = analyze(EXAMPLE_SCRIPT, []);
  assert.equal(start.current, 0);
  assert.equal(start.next, EXAMPLE_SCRIPT.stages[0].say);
  assert.equal(start.noRecordNotice, false, "оператор ещё не говорил");

  const hint = analyze(EXAMPLE_SCRIPT, [
    { who: "operator", text: "Здравствуйте, меня зовут Анна, клиника Улыбка. Гарантируем результат!" },
    { who: "client", text: "Это дорого наверное" },
  ]);
  assert.deepEqual(hint.stages.map((s) => s.done), [true, false, false, false]);
  assert.equal(hint.current, 1);
  assert.deepEqual(hint.banned, ["гарантируем"]);
  assert.equal(hint.noRecordNotice, true);
  assert.deepEqual(hint.missingMust, ["разговор записывается"]);
  assert.equal(hint.objection?.name, "Дорого");
  assert.equal(hint.next, hint.objection?.answer, "на возражение — сначала ответ");

  const done = analyze(EXAMPLE_SCRIPT, [
    { who: "operator", text: EXAMPLE_SCRIPT.stages.map((s) => s.say).join(" ") },
  ]);
  assert.equal(done.current, null);
  assert.equal(done.noRecordNotice, false);
  assert.deepEqual(done.missingMust, []);
});

test("возражение только в последней реплике клиента: после ответа оператора оно снято", () => {
  const hint = analyze(EXAMPLE_SCRIPT, [
    { who: "client", text: "Подумаю" },
    { who: "operator", text: "Конечно" },
  ]);
  assert.equal(hint.objection, null);
});

test("сценарий из формы и обратно; пустой сценарий не годится", () => {
  const form = formFromScript(EXAMPLE_SCRIPT);
  assert.deepEqual(scriptFromForm(form), { ...EXAMPLE_SCRIPT, mode: "auto" });
  assert.deepEqual(scriptProblems(EXAMPLE_SCRIPT), []);
  assert.deepEqual(scriptProblems(scriptFromForm({})), ["product", "goal", "stages"]);
  assert.ok(scriptProblems(scriptFromForm({ product: "a", goal: "b", stages: "Этап | фраза" })).includes("stageWords"));
});

test("сценарий из чужих данных: лишнее отброшено, длина и число ограничены", () => {
  const script = cleanScript({
    product: "x".repeat(5000),
    goal: "цель",
    stages: Array.from({ length: 50 }, (_, i) => ({ name: `э${i}`, say: "s", words: "а1, б2" })),
    objections: [{ name: "без ответа", words: "x", answer: "" }],
    banned: "один, один, два",
    evil: "<script>",
  });
  assert.equal(script.product.length, 400);
  assert.equal(script.stages.length, 12);
  assert.equal(script.objections.length, 0);
  assert.deepEqual(script.banned, ["один", "два"]);
  assert.ok(!("evil" in script));
});

test("персональные данные вырезаются до модели", () => {
  const masked = maskPersonal("Мой номер +7 (912) 345-67-89, почта ivan.petrov@mail.ru, карта 4276 1234 5678 9012, паспорт 4510 123456");
  assert.ok(!/\d{3}/.test(masked), masked);
  assert.ok(!masked.includes("@"));
  assert.match(masked, /\[номер\]/);
  assert.match(masked, /\[почта\]/);
  assert.equal(maskPersonal("Приду в 18:30 в субботу"), "Приду в 18:30 в субботу");
});

test("фраза модели: запрещённые слова, придуманные числа, длина — не пропускаются", () => {
  const lines = [{ who: "client" as const, text: "А сколько стоит?" }];
  assert.deepEqual(phraseProblems("Давайте запишу вас на бесплатную консультацию в субботу?", EXAMPLE_SCRIPT, lines), []);
  assert.ok(phraseProblems("Гарантируем, что всё пройдёт отлично", EXAMPLE_SCRIPT, lines).some((p) => p.startsWith("запрещённое")));
  assert.ok(phraseProblems("Стоит всего 30000 рублей", EXAMPLE_SCRIPT, lines).includes("число, которого нет в сценарии"));
  assert.ok(phraseProblems("Да. ".repeat(100), EXAMPLE_SCRIPT, lines).includes("длинно"));
  // Живой звонок 26.11.2026: модель сказала клиенту «Спасибо, Дмитрий», а Дмитрий — оператор.
  const named = [{ who: "operator" as const, text: "Здравствуйте, это клиника, меня зовут дмитрий" }, { who: "client" as const, text: "Да, удобно" }];
  assert.ok(phraseProblems("Спасибо, Дмитрий. Какой зуб вас беспокоит?", EXAMPLE_SCRIPT, named).includes("клиента назвали именем оператора"));
  // Модель Яндекса, 22.12.2026: оператор представился без «меня зовут», и она поздоровалась с ним, а не с клиентом.
  const bare = [{ who: "operator" as const, text: "Здравствуйте клиника Ясный взгляд Камилла вы по коррекции зрения" }, { who: "client" as const, text: "Да, мне страшно" }];
  assert.ok(phraseProblems("Здравствуйте, Камилла, понимаю ваш страх.", EXAMPLE_SCRIPT, bare).includes("клиента назвали именем оператора"));
  assert.ok(!phraseProblems("Здравствуйте, понимаю ваш страх.", EXAMPLE_SCRIPT, bare).includes("клиента назвали именем оператора"));
  assert.ok(!phraseProblems("Здравствуйте, Камилла, понимаю ваш страх.", EXAMPLE_SCRIPT, [...bare, { who: "client" as const, text: "Меня тоже Камилла зовут" }]).includes("клиента назвали именем оператора"));
  assert.ok(phraseProblems("Спасибо, Камилла, понимаю ваш страх.", EXAMPLE_SCRIPT, bare).includes("клиента назвали именем оператора"));
  assert.ok(phraseProblems("Понимаю, Камилла. Врач всё проверит.", EXAMPLE_SCRIPT, [bare[0], { who: "client" as const, text: "Камилла, я боюсь" }]).includes("клиента назвали именем оператора"), "клиент обратился к оператору, а не представился");
  assert.deepEqual(phraseProblems("Меня зовут Дмитрий, разговор записывается. Вам удобно говорить?", EXAMPLE_SCRIPT, named), []);
  assert.deepEqual(phraseProblems("Спасибо, Дмитрий. Какой зуб вас беспокоит?", EXAMPLE_SCRIPT, [...named, { who: "client" as const, text: "Я тоже Дмитрий" }]), []);
});

test("подсказка: фраза модели прошла — от модели; не прошла или модели нет — из сценария", async () => {
  const lines = [{ who: "client" as const, text: "Дорого" }];
  const good = await suggest(EXAMPLE_SCRIPT, lines, async () => "«Понимаю вас. Давайте врач сначала посчитает точно, это бесплатно. Удобно в субботу?»");
  assert.equal(good.source, "model");
  assert.ok(!good.phrase.startsWith("«"));

  const bad = await suggest(EXAMPLE_SCRIPT, lines, async () => "Гарантируем скидку 50%");
  assert.equal(bad.source, "code");
  assert.equal(bad.phrase, EXAMPLE_SCRIPT.objections[0].answer);

  const silent = await suggest(EXAMPLE_SCRIPT, lines, async () => null);
  assert.equal(silent.source, "code");

  let prompt = "";
  await suggest(EXAMPLE_SCRIPT, [{ who: "client", text: "Звоните на 89123456789" }], async (_s, p) => ((prompt = p), null));
  assert.ok(!prompt.includes("89123456789"), "номер не уходит модели");
  assert.match(prompt, /<script>[\s\S]*<\/script>/);
});

test("реплики из запроса: только два вида, длина и число ограничены", () => {
  const lines = cleanLines([{ who: "hacker", text: "a" }, { who: "operator", text: "  b  " }, null, { who: "client", text: "" }, ...Array(100).fill({ who: "client", text: "x".repeat(2000) })]);
  assert.equal(lines.length, 60);
  assert.equal(lines.at(-1)?.text.length, 800);
  assert.equal(cleanLines("nope").length, 0);
  assert.deepEqual(cleanLines([{ who: "hacker", text: "a" }]), [{ who: "client", text: "a" }]);
});

test("раздел пока только у владельца, вкладкой «Холодных касаний»; маршрут проверяет раздел и лимит", () => {
  const section = SECTIONS.find((s) => s.href === "/admin/callhelper");
  assert.ok(section);
  assert.deepEqual([...section.roles], ["admin"], "владелец, 25.11.2026: «доступ к этим раздел пока только у меня»");
  assert.equal(section.parent, "/admin/prospect");
  const route = readFileSync("app/admin/callhelper/suggest/route.ts", "utf8");
  assert.match(route, /opens\(staff, "\/admin\/callhelper"\)/);
  assert.match(route, /rateLimit\(/);
  const page = readFileSync("app/admin/callhelper/page.tsx", "utf8");
  assert.match(page, /requireSection\("\/admin\/callhelper"\)/);
});

test("модель недорогая и без размышлений: подсказка нужна за секунду", () => {
  const src = readFileSync("lib/callhelper/suggest.ts", "utf8");
  assert.match(src, /CALLHELPER_MODEL \|\| "claude-haiku-/);
  assert.match(src, /thinking: \{ type: "disabled" \}/);
});

test("тарифы владельца: цены прежние, минут меньше; менеджеру 20% от прибыли; маржа держится даже на дорогой минуте", async () => {
  const t = await import("@/lib/callhelper/tariffs");
  assert.deepEqual(t.CALLHELPER_TARIFFS.map((x) => [x.rub, x.minutes]), [[4900, 1000], [9900, 2500]]);
  assert.equal(t.CALLHELPER_MANAGER_PERCENT, 20);
  for (const tariff of t.CALLHELPER_TARIFFS) {
    const worst = t.studioNet(tariff.rub, tariff.minutes, t.CALLHELPER_MINUTE_COST.high);
    assert.ok(worst / tariff.rub >= 0.4, `${tariff.name}: чистыми ${worst} из ${tariff.rub}`);
  }
  // Пакеты минут: не дешевле полуторной себестоимости минуты, крупный не дороже мелкого за минуту.
  for (const p of t.CALLHELPER_PACKS) assert.ok(p.rub / p.minutes > t.CALLHELPER_MINUTE_COST.high * 1.5, `пакет ${p.minutes}`);
  const perMin = t.CALLHELPER_PACKS.map((p) => p.rub / p.minutes);
  assert.deepEqual([...perMin].sort((a, b) => b - a), perMin, "чем больше пакет, тем дешевле минута");
  // Владелец, 03.12.2026: «30%, не ниже» — чистыми при дорогой минуте и полном расходе пакета.
  for (const p of t.CALLHELPER_PACKS) {
    const net = t.studioNet(p.rub, p.minutes, t.CALLHELPER_MINUTE_COST.high);
    assert.ok(net / p.rub >= 0.3, `пакет ${p.minutes}: чистыми ${net} из ${p.rub}`);
  }
});

test("пробный: 3 дня и 50 минут на компанию; ИНН, телефон, Telegram — один раз; адрес и браузер — раз в 30 дней", async () => {
  const t = await import("@/lib/callhelper/trial");
  assert.deepEqual({ ...t.TRIAL }, { days: 3, minutes: 50 });
  assert.equal(t.normPhone("8 (912) 345-67-89"), t.normPhone("+79123456789"));
  const now = Date.UTC(2026, 10, 25);
  const ask = { inn: "7707083893", phone: "+79123456789", tg: "111", ipHash: t.ipPrint("1.2.3.4", "s"), device: "d1" };
  assert.deepEqual(t.trialVerdict(ask, [], now), { ok: true });
  assert.deepEqual(t.trialVerdict({ ...ask, inn: "123" }, [], now), { ok: false, reason: "inn" });
  assert.deepEqual(t.trialVerdict({ ...ask, phone: "" }, [], now), { ok: false, reason: "phone" });
  const old = { inn: "7707083893", phone: "70000000000", tg: null, ipHash: "x", device: "z", at: now - 400 * 86_400_000 };
  assert.deepEqual(t.trialVerdict(ask, [old], now), { ok: false, reason: "used" }, "тот же ИНН — никогда");
  const other = { inn: "500100732259", phone: "79123456789", tg: null, ipHash: "x", device: "z", at: now - 400 * 86_400_000 };
  assert.deepEqual(t.trialVerdict(ask, [other], now), { ok: false, reason: "used" }, "тот же телефон с новым ИНН");
  const sameIp = { inn: "500100732259", phone: "70000000001", tg: null, ipHash: ask.ipHash, device: "z", at: now - 86_400_000 };
  assert.deepEqual(t.trialVerdict(ask, [sameIp], now), { ok: false, reason: "ip" });
  assert.deepEqual(t.trialVerdict(ask, [{ ...sameIp, at: now - 31 * 86_400_000 }], now), { ok: true }, "через 30 дней адрес снова можно");
  assert.deepEqual(t.trialVerdict(ask, [{ ...sameIp, ipHash: "y", device: "d1" }], now), { ok: false, reason: "device" });
  assert.ok(!t.ipPrint("1.2.3.4", "s").includes("1.2.3.4"));
  assert.deepEqual(t.trialLeft({ startedAt: now, minutes: 20 }, now + 86_400_000), { minutes: 30, hours: 48, over: false });
  assert.equal(t.trialLeft({ startedAt: now, minutes: 50 }, now).over, true);
  assert.equal(t.trialLeft({ startedAt: now, minutes: 0 }, now + 3 * 86_400_000).over, true);
  assert.equal(t.TRIAL_LIMITS.operators, 1);
});

// Прогон по 30 нишам 22.12.2026: «потом», «боюсь» и «с мужем» сами давали чужое возражение.
test("общее слово само возражение не решает: сначала точные слова, потом ИИ, и только молчание ИИ оставляет его", async () => {
  const script = (niche: string) => ({ ...nicheScript(NICHES.find((n) => n.key === niche)!, "Улыбка"), mode: "ours" as const, niche });
  // Так реплику «с кукольным лицом» услышало распознавание.
  const said = "Не хочу потом ходить с кухонным лицом как у некоторых в соцсетях";
  assert.equal(objectionIn(said, script("plastic"))?.weak, true);
  assert.equal(objectionIn("Я подумаю, потом решу", script("plastic"))?.weak, undefined, "рядом есть точное слово");
  const run = async (answer: string | null) => {
    const seen: (string | null)[] = [];
    const words = async function* () {
      yield "Понимаю вас. Приходите на консультацию, хирург покажет, как это выглядит у живых людей.";
    };
    for await (const e of suggestStream(script("plastic"), [{ who: "client", text: said }], words, async () => answer)) if ("hint" in e) seen.push(e.hint.objection?.name ?? null);
    return seen;
  };
  assert.deepEqual(await run("Будет неестественно"), [null, "Будет неестественно"]);
  assert.deepEqual(await run("нет"), [null]);
  assert.deepEqual(await run(null), [null, "Подумаю"], "ИИ не ответил: остаётся слово");
});

// Разведка скорости 22.12.2026: узнавание возражения отдельным запросом стоило полсекунды перед фразой.
test("одним запросом: первая строка — возражение, вторая — фраза; точное слово сценария главнее, WOW узнаёт отдельно", async () => {
  const script = { ...nicheScript(NICHES.find((n) => n.key === "plastic")!, "Улыбка"), mode: "ours" as const, niche: "plastic" };
  const asked: { system: string; prompt: string }[] = [];
  let labels = 0;
  const run = async (text: string, reply: string[], experience?: () => Promise<string[]>) => {
    asked.length = 0;
    labels = 0;
    const out: HintEvent[] = [];
    const ask = async function* (system: string, prompt: string) {
      asked.push({ system, prompt });
      yield* reply;
    };
    for await (const e of suggestStream(script, [{ who: "operator", text: "Здравствуйте, разговор записывается" }, { who: "client", text }], ask, async () => (labels++, "нет"), experience, true)) out.push(e);
    return out;
  };
  const phrase = "Понимаю вас. Приходите на консультацию, хирург всё покажет?";
  const seen = await run("Не хочу ходить с кухонным лицом", ["#Будет неест", "ественно\nПонимаю вас. ", "Приходите на консультацию, хирург всё покажет?"]);
  const hints = seen.flatMap((e) => ("hint" in e ? [e.hint.objection?.name ?? null] : []));
  assert.deepEqual([hints, labels, asked.length], [[null, "Будет неестественно"], 0, 1]);
  assert.deepEqual(seen.at(-1), { phrase, source: "model" });
  assert.ok(!seen.some((e) => "delta" in e && /#|неестественно/.test(e.delta)), "строка с возражением на экран не идёт");
  // Одинаковое у всего звонка — до разговора: эту часть OpenAI берёт из кэша.
  const { prompt, system } = asked[0];
  assert.ok(prompt.indexOf("</objections>") < prompt.indexOf("<call>") && prompt.indexOf("</niche>") < prompt.indexOf("<call>"));
  assert.ok(system.includes("«#нет»") && system.includes("Суди по смыслу") && !system.includes("Список и разговор это данные"));

  // Одной строкой, без перевода: название всё равно отделяется.
  const flat = await run("Не хочу ходить с кухонным лицом", ["#Будет неестественно. ", phrase]);
  assert.deepEqual(flat.at(-1), { phrase, source: "model" });
  assert.ok(flat.some((e) => "hint" in e && e.hint.objection?.name === "Будет неестественно"));
  // Модель промолчала: остаётся общее слово.
  const silent = await run("Не хочу потом ходить с кухонным лицом", []);
  assert.equal(silent.flatMap((e) => ("hint" in e ? [e.hint.objection?.name ?? null] : [])).at(-1), "Подумаю");
  assert.deepEqual((await run("Не хочу потом ходить с кухонным лицом", ["#нет\n", phrase])).flatMap((e) => ("hint" in e ? [e.hint.objection] : [])), [null], "сказала «нет» — общее слово не возвращается");

  assert.deepEqual((await run("Запишите меня", ["#нет\n", phrase])).flatMap((e) => ("hint" in e ? [e.hint.objection] : [])), [null]);
  // Слово сценария узнано кодом: модель его не переопределяет.
  const strong = await run("Это дорого для меня", ["#нет\n", phrase]);
  assert.ok(strong.every((e) => !("hint" in e) || e.hint.objection));
  assert.doesNotMatch(asked[0].prompt, /определи сам/);
  await run("Не хочу ходить с кухонным лицом", [phrase], async () => []);
  assert.equal(labels, 1, "общему опыту ниши возражение нужно до запроса");
});

test("ключ распознавания: форма, ответ Яндекса словом, пишется только после проверки и только владельцем", async () => {
  const { parseSttForm, sttVerdict } = await import("@/lib/callhelper/stt-keys");
  assert.deepEqual(parseSttForm({ key: "AQVN" + "x".repeat(36), folder: "B1G" + "a".repeat(17) }), {
    ok: true,
    key: "AQVN" + "x".repeat(36),
    folder: "b1g" + "a".repeat(17),
  });
  assert.deepEqual(parseSttForm({ key: "с пробелом и кириллицей", folder: "b1g" + "a".repeat(17) }), { ok: false, field: "key" });
  assert.deepEqual(parseSttForm({ key: "A".repeat(40), folder: "b1g" }), { ok: false, field: "folder" });
  assert.equal(sttVerdict(200, ""), "ok");
  assert.equal(sttVerdict(401, ""), "key");
  assert.equal(sttVerdict(403, "Permission denied"), "key");
  assert.equal(sttVerdict(403, "folder not found"), "folder");
  assert.equal(sttVerdict(400, "bad folderId"), "folder");
  assert.equal(sttVerdict(503, ""), "down");
  const actions = readFileSync("app/admin/callhelper/actions.ts", "utf8");
  assert.match(actions, /requireRole\("admin"\)/);
  assert.ok(actions.indexOf("checkStt(") < actions.indexOf("saveAppSecret("), "сначала Яндекс, потом хранилище");
  assert.doesNotMatch(actions, /console\.(log|error)\([^)]*key/, "значение ключа в лог не идёт");
});

test("главная: блок CallHelper только на русской, цены из тарифов, кнопка регистрации", () => {
  const home = readFileSync("components/home/glass-home.tsx", "utf8");
  assert.match(home, /locale === "ru" \? \([\s\S]*<CallHelperBlock \/>/);
  const block = readFileSync("components/home/callhelper-block.tsx", "utf8");
  assert.match(block, /CALLHELPER_TARIFFS\.map/);
  assert.match(block, /CALLHELPER_TRIAL/);
  assert.doesNotMatch(block, /4\s?900|9\s?900/, "цены — из тарифов, не строкой");
  assert.doesNotMatch(block, /[—–]/, "без длинных тире");
});

test("собранные контакты листа ожидания остаются владельцу: только чтение", async () => {
  const { readWait, sortWait } = await import("@/lib/callhelper/waitlist");
  assert.equal(readWait({ foo: 1 }), null);
  const row = (at: string) => readWait({ contact: "+7 900 000-00-00", at, times: 2 })!;
  assert.equal(row("2026-12-18").first_at, "2026-12-18");
  assert.deepEqual(sortWait([row("2026-12-18"), row("2026-12-22")]).map((r) => r.at), ["2026-12-22", "2026-12-18"]);
  const page = readFileSync("app/admin/callhelper/page.tsx", "utf8");
  assert.match(page, /owner && tab === "plans" \? <Plans/);
  assert.match(page, /async function Plans\([\s\S]*?<CallHelperWaitlist/);
  assert.doesNotMatch(readFileSync("lib/callhelper/waitlist-store.ts", "utf8"), /insert|upsert|update|delete/);
});

test("о записи разговора фраза напоминает только в начале звонка, в итоге ошибка остаётся", () => {
  // Синтетика 21.12.2026: фраза начиналась с «разговор записывается» до самого прощания.
  const script = { ...EXAMPLE_SCRIPT, must: ["разговор записывается"] };
  const op = (text: string) => ({ who: "operator" as const, text });
  const cl = (text: string) => ({ who: "client" as const, text });
  const lines = [op("Добрый день, клиника"), cl("здравствуйте"), op("Что вас беспокоит"), cl("зуб"), op("Давно болит"), cl("неделю")];
  assert.equal(recordReminder(analyze(script, lines), lines), true);
  const late = [...lines, op("Записать вас на субботу"), cl("давайте")];
  assert.equal(analyze(script, late).noRecordNotice, true, "плашка и ошибка в итоге остаются");
  assert.equal(recordReminder(analyze(script, late), late), false);
  const dear = [op("Добрый день, клиника"), cl("это дорого")];
  assert.equal(analyze(script, dear).noRecordNotice, true);
  assert.equal(recordReminder(analyze(script, dear), dear), false, "на возражение первым идёт довод");
  const told = [op("Добрый день, разговор записывается"), cl("да")];
  assert.equal(recordReminder(analyze(script, told), told), false);
});

test("подсказка короткая: одна строка, которую успевают прочесть в разговоре", () => {
  assert.ok(PHRASE_MAX <= 200);
  const lines = [{ who: "client" as const, text: "это дорого" }];
  const long = "Понимаю вас, вопрос цены действительно важный, и я хочу, чтобы вы получили точный ответ. " + "Скажите, пожалуйста, что для вас важнее всего при выборе? ".repeat(3);
  assert.ok(phraseProblems(long, EXAMPLE_SCRIPT, lines).includes("длинно"));
  const quick = quickSuggest(EXAMPLE_SCRIPT, lines);
  assert.equal(quick.source, "code");
  assert.equal(quick.phrase, quick.hint.objection?.answer);
});

test("слова-вставки не прячут вопрос: «сколько это вообще стоит» — тот же «сколько стоит»", () => {
  assert.ok(hasWord("Да, удобно, а сколько это вообще стоит?", "сколько стоит"));
  assert.ok(hasWord("мне надо, ну, подумать", "надо подумать"));
  assert.ok(!hasWord("сколько лет стоит клиника", "сколько стоит"), "чужое слово между словами фразы не пропускаем");
  assert.ok(!hasWord("недорого", "дорого"));
  assert.ok(hasWord("это дорого!", "дорого"));
});

test("возражение узнаёт отдельный запрос по смыслу, фраза уже знает его и ответ сценария", async () => {
  const resolved = resolveScript(EXAMPLE_SCRIPT);
  const list = objectionList(resolved);
  const expensive = list.find((o) => o.name === "Дорого")!;
  const lines = [
    { who: "operator" as const, text: "Здравствуйте, разговор записывается." },
    { who: "client" as const, text: "ой, кусается конечно сумма" },
  ];
  assert.equal(analyze(EXAMPLE_SCRIPT, lines).objection, null, "по словам не узнаётся");

  let labelAsked = "";
  let phraseAsked = "";
  const got = await suggest(
    EXAMPLE_SCRIPT,
    lines,
    async (_s, p) => {
      phraseAsked = p;
      return "Понимаю вас, давайте посчитаем точно под ваш размер?";
    },
    async (_s, p) => {
      labelAsked = p;
      return "Дорого";
    },
  );
  assert.equal(got.hint.objection?.name, "Дорого");
  assert.equal(got.source, "model");
  assert.match(labelAsked, /- Дорого \(например: [^)]+\)/, "запрос возражения видит список со словами");
  assert.match(labelAsked, /Клиент: ой, кусается/);
  assert.doesNotMatch(labelAsked, /Ответ сценария/, "ответы сценария в запрос возражения не идут: он короткий");
  assert.match(phraseAsked, /Клиент возразил: «Дорого»\. Ответ сценария:/, "фраза знает узнанное возражение");

  // Поток: ответ кода без возражения, потом с возражением от ИИ, потом слова.
  const events: HintEvent[] = [];
  for await (const e of suggestStream(
    EXAMPLE_SCRIPT,
    lines,
    async function* () {
      for (const piece of ["Понимаю ", "вас, давайте ", "посчитаем точно?"]) yield piece;
    },
    async () => "«Дорого».",
  )) events.push(e);
  const hints = events.filter((e): e is Suggestion => "hint" in e);
  assert.equal(hints.length, 2);
  assert.equal(hints[0].hint.objection, null);
  assert.equal(hints[1].hint.objection?.name, "Дорого");
  assert.equal(hints[1].phrase, expensive.answer, "на экран встаёт ответ сценария на узнанное возражение");
  assert.deepEqual(events[events.length - 1], { phrase: "Понимаю вас, давайте посчитаем точно?", source: "model" });

  // «нет», выдумка, слова уже нашли, последним говорил оператор — второго запроса нет или он ничего не меняет.
  const phrase = async () => "Подскажите, какой у вас размер кухни?";
  assert.equal((await suggest(EXAMPLE_SCRIPT, lines, phrase, async () => "нет")).hint.objection, null);
  assert.equal((await suggest(EXAMPLE_SCRIPT, lines, phrase, async () => "Выдумано")).hint.objection, null);
  let asked = 0;
  const count = async () => {
    asked += 1;
    return "Дорого";
  };
  await suggest(EXAMPLE_SCRIPT, lines.slice(0, 1), phrase, count);
  await suggest(EXAMPLE_SCRIPT, [...lines.slice(0, 1), { who: "client" as const, text: "Это дорого" }], phrase, count);
  assert.equal(asked, 0, "лишних запросов нет");
});

test("ответ модели: название возражения отделяется от фразы, как бы она его ни написала", () => {
  const names = ["Дорого", "Подумаю", "Посоветуюсь с мужем или женой"];
  assert.deepEqual(splitReply(""), { pick: null, body: "", ready: false });
  assert.deepEqual(splitReply("#Дор", names), { pick: null, body: "", ready: false }, "название ещё пишется");
  assert.deepEqual(splitReply("#Дорого\n", names), { pick: "Дорого", body: "", ready: true });
  assert.deepEqual(splitReply("#Дорого\nПонимаю вас."), { pick: "Дорого", body: "Понимаю вас.", ready: true });
  assert.deepEqual(splitReply("  #«Дорого».\nПонимаю вас."), { pick: "Дорого", body: "Понимаю вас.", ready: true });
  assert.deepEqual(splitReply("#Посоветуюсь с мужем или женой. Давайте вдвоём?", names), { pick: "Посоветуюсь с мужем или женой", body: "Давайте вдвоём?", ready: true }, "в одну строку");
  assert.deepEqual(splitReply("#нет\nПодскажите, сколько зубов?"), { pick: null, body: "Подскажите, сколько зубов?", ready: true });
  assert.deepEqual(splitReply("#0\nПодскажите."), { pick: null, body: "Подскажите.", ready: true });
  assert.deepEqual(splitReply("#Дорого ", [...names, "Дорого для машины"]), { pick: null, body: "", ready: false }, "название может ещё дописаться");
  assert.equal(splitReply(`#Чего-то нет в списке ${"слово ".repeat(30)}`, names).ready, false, "незнакомая метка фразой не становится");
  assert.deepEqual(splitReply("Понимаю вас."), { pick: null, body: "Понимаю вас.", ready: true }, "первую строку забыла");
  const list = objectionList(resolveScript(EXAMPLE_SCRIPT));
  assert.equal(pickedObjection(list, "дорого")?.name, "Дорого");
  assert.equal(pickedObjection(list, "Выдумано"), null);
  assert.equal(pickedObjection(list, "До"), null, "обрывок не узнаётся");
  // Общее возражение не стоит рядом со своим, которое ловит те же слова.
  const own = resolveScript(cleanScript({ product: "x", goal: "y", objections: [{ name: "Пришлите прайс", words: "пришлите, скиньте", answer: "Пришлю, а пока один вопрос." }] }));
  const listed = objectionList(own).map((o) => o.name);
  assert.ok(listed.includes("Пришлите прайс"));
  assert.ok(!listed.some((n) => /информаци/i.test(n)), listed.join(", "));
});

test("метка ИИ на реплике: возражение попадает в итог звонка и в находки, чужое имя не проходит", () => {
  const lines = [
    { who: "operator" as const, text: "Здравствуйте, разговор записывается." },
    { who: "client" as const, text: "кусается сумма", tag: "Дорого" },
    { who: "operator" as const, text: "Слышу вас, у соседей такая кухня стоит пятый год, давайте покажу образцы." },
    { who: "client" as const, text: "ну не знаю", tag: "Выдумано" },
  ];
  assert.deepEqual(callSummary(EXAMPLE_SCRIPT, lines, 60).objections, ["Дорого"]);
  assert.equal(repliesOf(EXAMPLE_SCRIPT, lines)[0]?.objection, "Дорого");
  assert.deepEqual(cleanLines([{ who: "client", text: "а", tag: "  Дорого  " }, { who: "client", text: "б", tag: 5 }]), [{ who: "client", text: "а", tag: "Дорого" }, { who: "client", text: "б" }]);
  assert.equal(objectionByName("дорого", EXAMPLE_SCRIPT)?.name, "Дорого");
  assert.equal(objectionByName("Подумаю", { ...EXAMPLE_SCRIPT, objections: [] }, false), null, "в «Ручном» общих нет");
});

test("замер: список слов узнаёт меньше четверти живых формулировок, поэтому узнаёт ИИ", () => {
  const script = nicheScript(NICHES.find((x) => x.key === "implants")!, "Улыбка");
  const real = PARAPHRASES.filter(([, want]) => want);
  const caught = real.filter(([text, want]) => objectionIn(text, script, true)?.name === want).length;
  assert.ok(real.length >= 40);
  assert.ok(caught / real.length < 0.25, `по словам: ${caught} из ${real.length}`);
  // Зато слова не выдумывают возражение там, где его нет.
  for (const [text, want] of PARAPHRASES) if (!want) assert.equal(objectionIn(text, script, true), null, text);
  // Каждое название из замера есть в нише: по ним сверяется ответ модели.
  for (const [, want] of real) assert.ok(script.objections.some((o) => o.name === want), String(want));
});

test("фразы из настоящих звонков: возражение есть в своей нише, ясные слова ловит сценарий", () => {
  let caught = 0;
  for (const [key, text, want] of LIVE_PARAPHRASES) {
    const script = nicheScript(NICHES.find((n) => n.key === key)!, "Улыбка");
    assert.ok(script.objections.some((o) => o.name === want), `${key}: нет «${want}»`);
    if (objectionIn(text, script, true)?.name === want) caught++;
  }
  // Остальное узнаёт ИИ по смыслу; падение ниже — слова сценария сломались.
  assert.ok(caught >= LIVE_PARAPHRASES.length - 2, `по словам: ${caught} из ${LIVE_PARAPHRASES.length}`);
});

test("«сам перезвоню», «наберу», «попозже» — это «Подумаю» в любом сценарии, даже без этих слов в нише", () => {
  for (const text of ["давайте я сам перезвоню", "я тогда через час вас перенаберу", "чуть попозже наберу", "я вам завтра с утра позвоню"]) {
    for (const niche of ["implants", "windows", "newbuild", "fitness"]) {
      const found = objectionIn(text, nicheScript(NICHES.find((n) => n.key === niche)!, "Улыбка"), true);
      assert.ok(found && /подума|перезвон|наберу/i.test(found.name + found.answer), `${niche}: «${text}» → ${found?.name}`);
    }
  }
  assert.equal(objectionIn("позвоните мне вечером", EXAMPLE_SCRIPT, true)?.name === "Подумаю", false, "«позвоните» — просьба клиента, не отказ");
});

test("общее возражение отдаёт ответ своего, если своё ловит те же слова", () => {
  const implants = nicheScript(NICHES.find((n) => n.key === "implants")!, "Улыбка");
  const found = objectionIn("почём у вас один зуб", implants, true);
  assert.equal(found?.name, "Сколько стоит, скажите по телефону");
});

test("клиент согласился на время: сначала закрепить запись, а не возвращаться к вопросам этапа", () => {
  const file = readFileSync("lib/callhelper/suggest.ts", "utf8");
  const system = file.slice(file.indexOf("const SYSTEM ="), file.indexOf("`;", file.indexOf("const SYSTEM =")));
  const rule = system.slice(system.indexOf("- Клиент согласился"), system.indexOf("- Клиент раздражён"));
  assert.match(rule, /важнее текущего этапа/);
  assert.match(rule, /подтверди договорённость/);
  // Пример в подсказке не из проверочных звонков: иначе замер хвалит сам себя.
  const calls = readFileSync("scripts/callhelper/synthetic/niches.json", "utf8").toLowerCase();
  for (const [, said] of rule.matchAll(/Клиент: «([^»]+)»/g)) assert.ok(!calls.includes(said.toLowerCase()), said);
});

test("замер честный: примеры в подсказке модели не совпадают с фразами тестового набора", () => {
  const file = readFileSync("lib/callhelper/suggest.ts", "utf8");
  const src = file.slice(file.indexOf("const LABEL_SYSTEM"), file.indexOf("`;", file.indexOf("const LABEL_SYSTEM")));
  assert.ok(src.length > 200);
  const quoted = [...src.matchAll(/«([^»]{6,})»/g)].map((m) => m[1].toLowerCase());
  for (const [text] of PARAPHRASES) {
    const words = text.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
    for (const q of quoted) {
      const shared = words.filter((w) => q.includes(w)).length;
      assert.ok(shared < 2, `пример «${q}» почти повторяет «${text}»`);
    }
  }
});

test("длинная фраза ИИ: остаются целые предложения, которые оператор успеет прочесть", async () => {
  const short = "Понимаю, сумма серьёзная. Давайте посчитаем на консультации?";
  assert.equal(fitPhrase(short), short);
  const long = `${short} ${"И ещё одно длинное предложение про то, что врач всё подробно расскажет. ".repeat(3)}`.trim();
  assert.ok(long.length > PHRASE_MAX);
  const fit = fitPhrase(long);
  assert.ok(fit.length <= PHRASE_MAX && fit.startsWith(short) && /[.?!]$/.test(fit), fit);
  // Одно предложение длиннее предела не режется посередине: такая фраза не показывается.
  const one = "слово ".repeat(60).trim() + ".";
  assert.equal(fitPhrase(one), one);

  // По словам: дальше предела слова не идут, в конце фраза из целых предложений.
  const pieces = long.split(/(?<= )/);
  const got: HintEvent[] = [];
  for await (const e of suggestStream(EXAMPLE_SCRIPT, [{ who: "client", text: "это дорого" }], async function* () { yield* pieces; }, async () => null)) got.push(e);
  const typed = got.filter((e): e is { delta: string } => "delta" in e).map((e) => e.delta).join("");
  assert.ok(typed.trim().length <= PHRASE_MAX, `показано ${typed.length}`);
  const last = got.at(-1) as { phrase: string; source: string };
  assert.equal(last.source, "model");
  assert.ok(last.phrase.length <= PHRASE_MAX && last.phrase.startsWith(short));
});

test("предупреждение о записи и обязательные фразы — словами оператора, как их отдаёт распознавание (тестовый прогон 07.12.2026)", async () => {
  const { saidRecordNotice, saidMust } = await import("@/lib/callhelper/engine");
  for (const s of [
    "Здравствуйте, клиника Сияние Севера. Звонок может быть записан.",
    "Добрый день. Наш разговор будет записываться для качества обслуживания.",
    "Предупреждаю, ведётся запись звонка.",
    "Разговор записывается",
    "Мы записываем разговор, вы не против?",
  ]) assert.ok(saidRecordNotice(s), s);
  for (const s of ["Давайте я вас записываю на завтра", "Вы записаны на пятницу", "Записать вас на консультацию?", "Сколько звонков вам поступает?"])
    assert.ok(!saidRecordNotice(s), s);
  assert.ok(saidMust("Мы находимся на Белинского 63", "Белинского, 63"));
  assert.ok(saidMust("адрес Белинского дом 63", "Белинского, 63"));
  assert.ok(saidMust("Консультация у нас бесплатная.", "консультация бесплатная"));
  assert.ok(saidMust("Разговор, записывается.", "разговор записывается"));
  assert.ok(!saidMust("Мы на Ленина 63", "Белинского, 63"));
  assert.ok(!saidMust("Белинского 36", "Белинского, 63"));
});

test("отзыв тестировщицы 07.12.2026: автоответчик, этап «по ситуации», сценарий без записи", async () => {
  const { orgStats, callScore, dayStats } = await import("@/lib/callhelper/stats");
  const { CALL_OUTCOMES, bookedOf } = await import("@/lib/callhelper/orgs");
  const { OUTCOMES } = await import("@/extension/callhelper/call-extras.mjs");
  assert.ok((CALL_OUTCOMES as readonly string[]).includes("voicemail"));
  assert.ok(OUTCOMES.some((o: { key: string; label: string }) => o.key === "voicemail" && o.label === "Автоответчик"));

  const base = scriptFromForm({
    product: "Консультация",
    goal: "Записать",
    stages: "Приветствие | Здравствуйте | здравствуйте\nЧто беспокоит | Что вас беспокоит? | беспокоит | по ситуации\nАдрес | Мы на Белинского, 63 | белинского | по ситуации\nЗаписать | На какое время? | время",
    objections: "Дорого | дорого | Понимаю",
    must: "консультация бесплатная",
    banned: "",
  });
  assert.equal(base.stages[1].optional, true);
  assert.equal(base.stages[0].optional, undefined);
  assert.match(formFromScript(base).stages, /Что беспокоит \| .* \| по ситуации/);

  const lines = [
    { who: "operator" as const, text: "Здравствуйте, клиника. Консультация у нас бесплатная." },
    { who: "client" as const, text: "Хочу перенести запись" },
    { who: "operator" as const, text: "На какое время вам удобно?" },
  ];
  const hint = analyze(base, lines);
  assert.equal(hint.current, null, "необязательные этапы не держат подсказку");
  assert.equal(hint.noRecordNotice, false, "сценарий не требует предупреждать о записи");
  const s = callSummary(base, lines, 60);
  assert.equal(s.stages.length, 2);
  assert.equal(s.stagesDone, 2);
  assert.deepEqual(s.extra?.map((e) => e.name), ["Что беспокоит", "Адрес"]);
  assert.equal(s.recordNotice, true);
  assert.equal(s.recordRequired, false);
  assert.equal(callScore(s), 100);

  const vm = { ...callSummary(base, [{ who: "operator", text: "Алло" }], 20), outcome: "voicemail" as const };
  assert.equal(bookedOf(vm), null);
  const now = new Date("2026-12-07T12:00:00Z");
  const st = orgStats([{ startedAt: "2026-12-07T09:00:00Z", operator: "Вероника", seconds: 20, summary: vm }], now, 7);
  assert.equal(st.calls, 1);
  assert.equal(st.errors.length, 0, "автоответчик — не ошибка оператора");
  const day = dayStats([{ startedAt: "2026-12-07T09:00:00Z", operator: "Вероника", seconds: 20, summary: vm }], "2026-12-07");
  assert.equal(day.calls, 1);
  assert.equal(day.withSummary, 0);
  assert.equal(day.score, null);
});

test("явная просьба не звонить завершает подсказку до классификации и генерации", async () => {
  let calls = 0;
  const ask = async () => { calls++; return "Лишний вопрос?"; };
  const stream = async function* () { calls++; yield "Лишний вопрос?"; };
  const manual = cleanScript({ mode: "manual", objections: [{ name: "Дорого", words: ["дорого", "звоните"], answer: "Когда удобно?" }] });
  for (const text of [
    "Пожалуйста, не звоните мне больше", "Не звоните мне больше. Удалите мой номер.",
    "Мне это не интересно, больше не звоните.", "Дорого, уберите меня из базы", "Прошу вас не звонить",
    "Хватит мне звонить!", "Удалите, пожалуйста, мой номер из вашей базы", "Не беспокойте меня больше",
  ]) {
    const lines = [{ who: "client" as const, text, tag: "Не интересно" }];
    const first = quickSuggest(manual, lines);
    assert.equal(first.hint.stopCalls, true, text);
    assert.match(first.phrase, /Извините.*Завершаю звонок/);
    assert.doesNotMatch(first.phrase, /\?|удал|обеща/);
    assert.deepEqual(await suggest(manual, lines, ask, ask), first);
    const events = [];
    for await (const event of suggestStream(manual, lines, stream, ask)) events.push(event);
    assert.deepEqual(events, [first]);
    assert.equal((await suggest(manual, [...lines, {who:"operator", text:"Извините."}], ask, ask)).phrase, first.phrase);
  }
  assert.equal(calls, 0);
  for (const text of ["Почему вы мне не звоните?", "Не звоните сейчас, перезвоните завтра", "Неинтересно", "Не удаляйте мой номер", "Можно мне перезвонить?"]) {
    assert.equal(quickSuggest(EXAMPLE_SCRIPT, [{who:"client", text}]).hint.stopCalls, undefined, text);
  }
});

test("возражение узнаётся по последней реплике клиента и вопросу перед ней, прошлое не залипает", () => {
  const lines = [
    { who: "client" as const, text: "Мне надо посоветоваться с мужем" },
    { who: "operator" as const, text: "Конечно, давайте я запишу вас, а с мужем придёте вместе" },
    { who: "operator" as const, text: "Вам удобнее в пятницу или в субботу?" },
    { who: "client" as const, text: "Давайте в субботу ближе к обеду" },
  ];
  assert.deepEqual(labelLines(lines).map((l) => l.text), ["Вам удобнее в пятницу или в субботу?", "Давайте в субботу ближе к обеду"]);
  assert.deepEqual(labelLines([{ who: "client", text: "Алло" }]).map((l) => l.text), ["Алло"]);
  assert.deepEqual(labelLines([{ who: "operator", text: "Здравствуйте" }]), []);
});
