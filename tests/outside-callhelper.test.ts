import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { NICHES } from "@/lib/callhelper/niches";
import { CALLHELPER_FACTS, callhelperProblems, callhelperTopics, isCallhelperTopic, objectionQuery } from "@/lib/outside/callhelper-topics";
import { CALLHELPER_FROM_HOUR, PLATFORMS, allowedLinks, autoSlotOf, callhelperSlotOf, outsideProblems, pickTopics, type Platform } from "@/lib/outside/posts";
import { draftPrompt, systemFor } from "@/lib/outside/write";
import { OUTSIDE_TOPICS } from "@/content/outside-topics";

const read = (path: string) => readFileSync(path, "utf8");

// Владелец, 03.12.2026: «Статьи про callhelper должны быть на всех площадках
// где есть авто постинг, каждый день, про сам девуз - и направления - тут
// как раньше».

/** Запросы из сверки 03.12.2026 (docs/research/callhelper-queries.md). */
const VERIFIED = new Set([
  "отработка возражений",
  "как отработать возражение дорого",
  "речевая аналитика звонков",
  "подсказки для операторов",
  "возражение дорого",
  "возражение я подумаю",
  "речевая аналитика",
  "скрипт звонка",
  "скрипт продаж",
  "скрипт холодного звонка",
  "обучение операторов колл центра",
  "автоматизация колл центра",
  "скрипт разговора с клиентом",
  "скрипт для оператора",
  "ИИ для колл центра",
  "контроль качества колл центра",
]);

test("тем про CallHelper хватает больше чем на год, ключи свои и не повторяются", () => {
  const topics = callhelperTopics();
  assert.ok(topics.length > 365, `тем ${topics.length}`);
  assert.equal(new Set(topics.map((t) => t.key)).size, topics.length);
  for (const t of topics) {
    assert.ok(isCallhelperTopic(t.key), t.key);
    assert.ok(VERIFIED.has(t.query), `${t.key}: запрос «${t.query}» не из сверки`);
    assert.deepEqual(t.facts, CALLHELPER_FACTS);
    assert.match(t.link?.url ?? "", /\/ru\/callhelper(\/articles\/[a-z0-9-]+)?$/, t.key);
    assert.doesNotMatch(t.brief, /\{\w+\}/, `${t.key}: подстановка в теме`);
    assert.doesNotMatch(t.brief, /\d{3,}|%|₽|\$/, `${t.key}: число или деньги в теме`);
  }
  // Темы студии с темами CallHelper не пересекаются.
  assert.ok(OUTSIDE_TOPICS.every((t) => !isCallhelperTopic(t.key)));
  // Каждая ниша и каждое её возражение — своя тема, плюс сценарий звонка.
  const objections = NICHES.reduce((n, niche) => n + niche.objections.length, 0);
  assert.ok(topics.length >= objections + NICHES.length);
  for (const niche of NICHES) assert.ok(topics.some((t) => t.key === `ch:${niche.key}:script`), niche.key);
  // Соседние темы после общих — про разные ниши.
  const round = topics.filter((t) => !t.key.startsWith("ch:g:")).slice(0, NICHES.length).map((t) => t.key.split(":")[1]);
  assert.equal(new Set(round).size, NICHES.length);
});

test("факты о продукте: без цен, дат, имён сервисов и «своей модели»", () => {
  const facts = CALLHELPER_FACTS.join("\n");
  assert.doesNotMatch(facts, /\d/);
  assert.deepEqual(callhelperProblems(facts), []);
  assert.equal(objectionQuery("Дорого"), "возражение дорого");
  assert.equal(objectionQuery("У конкурентов дешевле"), "возражение дорого");
  assert.equal(objectionQuery("Я подумаю"), "возражение я подумаю");
  assert.equal(objectionQuery("Посоветуюсь с мужем"), "возражение я подумаю");
  assert.equal(objectionQuery("Боюсь боли"), "отработка возражений");
  assert.ok(callhelperProblems("Речь распознаёт Яндекс SpeechKit.").length > 0);
  assert.ok(callhelperProblems("У нас своя модель распознавания.").length > 0);
  assert.ok(callhelperProblems("Звоните в {company}.").length > 0);
});

test("ссылки статьи про CallHelper — только продукт и его статья, проверка ловит имя сервиса", () => {
  const topic = callhelperTopics().find((t) => t.key === "ch:g:objections")!;
  const links = allowedLinks(topic).map((l) => l.url);
  assert.equal(links.length, 2);
  for (const url of links) assert.match(url, /\/ru\/callhelper/);
  const body = [
    "Отработка возражений по телефону начинается не со слов, а с паузы: клиент сказал, что дорого, оператор замолчал, и разговор закончился.",
    "Мы видим это в звонках каждый день. Поэтому сначала согласитесь с чувством клиента, потом дайте один довод и задайте один вопрос с выбором из двух.",
    "Чтобы ответ был под рукой, мы сделали [ИИ-суфлёр DevUz CallHelper](https://devuz.studio/ru/callhelper): он показывает оператору фразу из сценария, пока клиент ещё на линии.",
  ].join("\n\n");
  const ok = outsideProblems(topic, "telegram", { title: "Отработка возражений по телефону: три шага", body });
  assert.deepEqual(ok.filter((p) => !/знаков/.test(p)), []);
  const bad = outsideProblems(topic, "telegram", { title: "Отработка возражений по телефону: три шага", body: `${body}\n\nРечь распознаёт Яндекс.` });
  assert.ok(bad.some((p) => /по именам/.test(p)));
});

test("свой час и свой день: каждый день с 15:00 по Ташкенту, и в выходные", () => {
  assert.equal(CALLHELPER_FROM_HOUR, 15);
  // 2026-12-06 — воскресенье. Ташкент = UTC+5.
  assert.equal(callhelperSlotOf(new Date("2026-12-06T09:59:00Z")), null, "14:59");
  assert.equal(callhelperSlotOf(new Date("2026-12-06T10:00:00Z")), "2026-12-06", "15:00, воскресенье");
  assert.equal(callhelperSlotOf(new Date("2026-12-06T14:59:00Z")), "2026-12-06", "19:59");
  assert.equal(callhelperSlotOf(new Date("2026-12-06T15:00:00Z")), null, "20:00");
  // Статьи студии — как раньше: в воскресенье их слота нет.
  assert.equal(autoSlotOf(new Date("2026-12-06T10:00:00Z")), null);
  for (let d = 1; d <= 7; d += 1) assert.ok(callhelperSlotOf(new Date(`2026-12-0${d}T11:00:00Z`)), `день ${d}`);
});

test("в один день у площадок разные темы, назавтра — следующие", () => {
  const topics = callhelperTopics();
  const active: Platform[] = ["vcru", "tenchat", "telegraph", "vk", "telegram"];
  const day1 = pickTopics([], [], topics, active);
  const keys1 = active.map((p) => day1[p]!.key);
  assert.equal(new Set(keys1).size, active.length);
  const written = active.map((p) => ({ platform: p, topic_key: day1[p]!.key }));
  const day2 = pickTopics(written, [], topics, active);
  for (const p of active) assert.notEqual(day2[p]!.key, day1[p]!.key, p);
  // Площадка с неопубликованным черновиком новую не получает.
  assert.equal(pickTopics([], ["vk"], topics, active).vk, undefined);
  assert.ok(PLATFORMS.includes("dzen"));
});

test("задание модели: голос команды продукта, факты продукта, без работ студии", () => {
  const topic = callhelperTopics().find((t) => t.key.endsWith(":script"))!;
  const system = systemFor(topic);
  assert.match(system, /команды DevUz CallHelper/);
  assert.doesNotMatch(system, /веб-студии: сайты/);
  assert.match(system, /Длинное тире/);
  assert.match(systemFor(OUTSIDE_TOPICS[0]), /веб-студии/);
  const prompt = draftPrompt(topic, "vcru");
  assert.match(prompt, /Факты о продукте/);
  assert.match(prompt, /ИИ-суфлёр DevUz CallHelper/);
  assert.doesNotMatch(prompt, /Своих работ в этой статье не называй/);
  assert.doesNotMatch(prompt, /\/ru\/cases/);
});

test("поток в свипе свой: отдельный claim, темы студии и CallHelper считаются раздельно", () => {
  const run = read("lib/outside/run.ts");
  assert.match(run, /OUTSIDE_CALLHELPER_SHIFT = "outside-callhelper"/);
  assert.match(run, /claim\(OUTSIDE_CALLHELPER_SHIFT, chSlot\)/);
  assert.match(run, /written\.filter\(\(w\) => !isCallhelperTopic\(w\.topic_key\)\)/);
  assert.match(run, /written\.filter\(\(w\) => isCallhelperTopic\(w\.topic_key\)\)/);
  // vc.ru и Tenchat — только когда вход заведён и статья выйдет сама.
  assert.match(run, /\(p === "vcru" && vcruOn\) \|\| \(p === "tenchat" && tenchatOn\)/);
  for (const file of ["content/admin-help-ru.ts", "content/admin-help-uz.ts", "content/admin-help-pl/work.ts"]) {
    assert.match(read(file), /id: "callhelper"/, file);
  }
});
