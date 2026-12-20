/**
 * Статьи на площадках — с иронией и про наши продукты (владелец, 03.12.2026:
 * «Пиши на разные темы, с иронией, юмором, с упором на наши продукты»).
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { OUTSIDE_TOPICS } from "@/content/outside-topics";
import { LEADGEN_PROOF } from "@/content/leadgen";
import { callhelperTopics } from "@/lib/outside/callhelper-topics";
import { allTopics, allowedLinks, linkProblems, outsideProblems, pickTopics, siteTopics } from "@/lib/outside/posts";
import {
  PRODUCT_FACTS,
  PRODUCT_LINES,
  PRODUCT_LINK,
  PRODUCT_TOPICS,
  isProductTopic,
  productOf,
  productProblems,
} from "@/lib/outside/product-topics";
import { draftPrompt, systemFor } from "@/lib/outside/write";
import { siteUrl } from "@/lib/seo";

/** Запросы из сделанных сверок Вордстата (CLAUDE.md: страницы услуг 18.11, заголовки 26.11). */
const VERIFIED = new Set([
  "заказать сайт",
  "создание сайтов",
  "сколько стоит сайт",
  "сайт для стоматологии",
  "сайт для ресторана",
  "сайт для турагентства",
  "лидогенерация для бизнеса",
  "услуги лидогенерации",
  "ИИ-агенты для бизнеса",
]);

test("темы про продукты: макет, лидогенерация и DevUz Box, запросы из сверки, ссылка на продукт", () => {
  assert.ok(PRODUCT_TOPICS.length >= 9);
  assert.equal(new Set(PRODUCT_TOPICS.map((t) => t.key)).size, PRODUCT_TOPICS.length);
  for (const product of ["maket", "lead", "box"] as const) {
    assert.ok(PRODUCT_TOPICS.filter((t) => productOf(t.key) === product).length >= 2, product);
  }
  for (const t of PRODUCT_TOPICS) {
    assert.ok(isProductTopic(t.key), t.key);
    assert.ok(VERIFIED.has(t.query), `${t.key}: запрос «${t.query}» не из сверки`);
    const p = productOf(t.key)!;
    assert.equal(t.link?.url, PRODUCT_LINK[p].url);
    assert.deepEqual(t.facts, PRODUCT_FACTS[p]);
    assert.doesNotMatch(t.brief, /—|–|\d{3,}|%|₽|\$/, `${t.key}: тире, число или деньги в теме`);
    assert.match(t.brief, /ирони|юмор/i, `${t.key}: тема без иронии`);
  }
  // Соседние темы про продукты — про разные продукты.
  const first = PRODUCT_TOPICS.slice(0, 3).map((t) => productOf(t.key));
  assert.equal(new Set(first).size, 3);
  // Страницы продуктов на сайте есть.
  for (const page of ["app/[locale]/leadgen", "app/[locale]/box", "app/[locale]/audit", "app/[locale]/callhelper"]) assert.ok(existsSync(page), page);
});

test("факты продуктов — те же, что на сайте; числа только из LEADGEN_PROOF и год запуска коробки", () => {
  const lead = PRODUCT_FACTS.lead.join("\n");
  for (const n of Object.values(LEADGEN_PROOF)) assert.ok(lead.includes(String(n)), `нет ${n}`);
  assert.match(PRODUCT_FACTS.box.join("\n"), /планиру/);
  assert.match(PRODUCT_FACTS.box.join("\n"), /октябрь 2027/);
  assert.doesNotMatch(PRODUCT_FACTS.maket.join("\n"), /шаблон/i, "клиенту макет шаблоном не называем");
  for (const facts of Object.values(PRODUCT_FACTS)) {
    assert.doesNotMatch(facts.join("\n"), /—|–|₽|\$|%/);
  }
  for (const line of PRODUCT_LINES) assert.doesNotMatch(line.line, /\d|—|–/, "строка продукта без чисел и тире");
});

test("поток студии: темы про продукты через одну, следующей после написанных идёт продукт", () => {
  const all = allTopics([], OUTSIDE_TOPICS);
  assert.ok(isProductTopic(all[0].key), "первой — тема про продукт");
  assert.ok(!isProductTopic(all[1].key));
  assert.ok(isProductTopic(all[2].key));
  assert.equal(all.length, OUTSIDE_TOPICS.length + PRODUCT_TOPICS.length);
  // Все прежние статичные уже написаны на Telegraph — дальше продукты и статьи сайта, не пусто.
  const written = OUTSIDE_TOPICS.map((t) => ({ platform: "telegraph" as const, topic_key: t.key }));
  const site = siteTopics([], [{ slug: "sayt-dlya-vuza", title: "Сайт для вуза", description: "Разбор.", query: "сайт для вуза", at: "2026-11-20T03:00:00Z" }]);
  const next = pickTopics(written, [], allTopics(site), ["telegraph"]).telegraph!;
  assert.ok(isProductTopic(next.key), next.key);
});

test("статья про продукт: ссылка на продукт с «DevUz», числа из фактов проходят, запрещённое ловится", () => {
  const lead = PRODUCT_TOPICS.find((t) => productOf(t.key) === "lead")!;
  assert.ok(allowedLinks(lead).some((l) => l.url === `${siteUrl}/ru/leadgen`));
  assert.deepEqual(linkProblems(lead, "telegram", `Подробнее: [лидогенерация DevUz](${siteUrl}/ru/leadgen).`), []);
  assert.ok(linkProblems(lead, "telegram", `Подробнее: [лидогенерация для бизнеса](${siteUrl}/ru/leadgen).`).length, "текст ссылки без DevUz");
  const title = "Лидогенерация для бизнеса: почему лиды «ничего не оставляли»";
  const body = [
    `Лидогенерация для бизнеса часто продаёт таблицу телефонов. Мы приводим больше ${LEADGEN_PROOF.monthlyLeads} лидов в месяц, и каждый уже прозвонен.`,
    "## Откуда берутся мёртвые лиды",
    "Человек оставил телефон ради скидки и забыл. Через неделю ему звонят, а он искренне удивлён. ".repeat(14),
    "## Что проверить у подрядчика",
    "Спросите, откуда контакты и есть ли запись разговора. ".repeat(14),
    `Как это устроено у нас: [лидогенерация DevUz](${siteUrl}/ru/leadgen).`,
  ].join("\n\n");
  const problems = outsideProblems(lead, "telegraph", { title, body });
  assert.ok(!problems.some((p) => /Числа, которых нет/.test(p)), problems.join(" "));

  const box = PRODUCT_TOPICS.find((t) => productOf(t.key) === "box")!;
  assert.ok(productProblems(box.key, "Внутри Ryzen и Linux.").length);
  assert.ok(productProblems(box.key, "DevUz Box уже в продаже.").length);
  assert.deepEqual(productProblems(box.key, "Мы планируем выпустить DevUz Box в октябре 2027 года."), []);
  const maket = PRODUCT_TOPICS.find((t) => productOf(t.key) === "maket")!;
  assert.ok(productProblems(maket.key, "Берём шаблон и меняем логотип.").length);
});

test("задание модели: ирония и юмор, продукт как ответ на боль; у статей студии — список продуктов", () => {
  const study = systemFor(OUTSIDE_TOPICS[0]);
  assert.match(study, /иронией и юмором/);
  assert.match(study, /Шутим не над клиентом/);
  assert.match(study, /Собрать макет/);
  assert.doesNotMatch(study, /без восклицательных знаков и канцелярита/);
  const ch = systemFor(callhelperTopics()[0]);
  assert.match(ch, /иронией и юмором/);
  for (const prompt of [ch, study]) {
    assert.match(prompt, /От первого лица владельца/);
    assert.match(prompt, /детской иронии/);
  }
  assert.match(ch, /оператора и руководителя колл-центра/);
  assert.match(ch, /команды DevUz CallHelper/);

  const plain = draftPrompt(OUTSIDE_TOPICS[0], "vcru");
  assert.match(plain, /Наши продукты\. Если один из них к месту/);
  for (const line of PRODUCT_LINES) assert.ok(plain.includes(line.url), line.url);

  const maket = PRODUCT_TOPICS[0];
  const prompt = draftPrompt(maket, "vcru");
  assert.match(prompt, /Главная ссылка здесь — на продукт/);
  assert.match(prompt, /Факты о продукте/);
  assert.doesNotMatch(prompt, /Наши продукты\. Если один из них к месту/, "у темы продукта списка других продуктов нет");
  // CallHelper — своим потоком, без списка продуктов студии.
  assert.doesNotMatch(draftPrompt(callhelperTopics()[0], "vcru"), /Наши продукты\. Если один из них к месту/);
});

test("CallHelper: темы с юмором вперемешку с нишами, первыми идут разные", () => {
  const topics = callhelperTopics();
  assert.ok(topics[0].key.startsWith("ch:g:fun-"), topics[0].key);
  assert.ok(!topics[1].key.startsWith("ch:g:"), "второй — тема ниши");
  assert.ok(topics.filter((t) => t.key.startsWith("ch:g:fun-")).length >= 8);
  for (const t of topics.filter((x) => x.key.startsWith("ch:g:fun-"))) assert.match(t.brief, /ирони|юмор/i, t.key);
});
