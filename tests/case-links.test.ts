import assert from "node:assert/strict";
import { test } from "node:test";

import { cases } from "@/content/cases";

/**
 * Каждый проект с витрины globalex — ссылкой из кейса.
 *
 * Владелец, 23.09: «добавь ссылки к каждому проекту на globalex, чтобы люди
 * могли посмотреть, что было сделано. Но убери везде цены».
 */

const SHOWCASE = "https://cases.devuz.studio";

test("у каждого проекта витрины есть ссылка «Посмотреть проект»", () => {
  const expected: Record<string, string> = {
    mavera: `${SHOWCASE}/mavera`,
    "global-export": `${SHOWCASE}/ru`,
    adar: `${SHOWCASE}/adar`,
    "harvest-motion": `${SHOWCASE}/motion.html`,
    "golden-house": `${SHOWCASE}/gh`,
    namuna: `${SHOWCASE}/namuna`,
    foodmaxx: `${SHOWCASE}/foodmaxx`,
    "akbar-rich": `${SHOWCASE}/akbar`,
    transtelecom: `${SHOWCASE}/ttc`,
    tranio: `${SHOWCASE}/tranio`,
    medacademy: `${SHOWCASE}/medacademy`,
    "arsenal-d": `${SHOWCASE}/webname`,
    "comfort-mebel": `${SHOWCASE}/comfort`,
    delta: `${SHOWCASE}/delta`,
  };
  for (const [slug, url] of Object.entries(expected)) {
    const item = cases.find((c) => c.slug === slug);
    assert.ok(item, `кейса ${slug} нет`);
    assert.equal(item.url, url, `${slug}: ссылка не на витрину`);
  }
});

test("в кейсах витрины нет наших цен", () => {
  const showcase = cases.filter((c) => c.url?.startsWith(SHOWCASE));
  for (const item of showcase) {
    const text = [item.category, item.summary, item.description, ...item.metrics.map((m) => m.label)]
      .flatMap((l) => [l.ru, l.en, l.uz, l.zh])
      .join(" ");
    for (const word of [/смет[аыу] по/i, /с ценой/i, /priced/i, /narxli/i, /带价/, /долларах, сумах/i, /estimate:/i, /итог пересчитывается/i]) {
      assert.doesNotMatch(text, word, `${item.slug}: ${word}`);
    }
  }
});

test("в письма идёт проект из ниши адресата, даже если это макет", () => {
  // Владелец, 28.09: «скаут в мебельной нише почему-то ссылается на usta —
  // это ж не то. Добавь новые кейсы и ссылайся на них… пусть ссылается на
  // релевантные проекты». Раньше макеты под конкретную компанию в письма не
  // ставились вовсе — и мебельщикам уезжал маркетплейс мастеров.
  const forNiche = (niche: string) => cases.filter((c) => c.forNiches.includes(niche)).map((c) => c.slug);
  // Первый в списке и уходит в письмо: Comfort Mebel — второй пример мебели,
  // Delta — второй пример учебного центра. Макеты из «Макетов» (20.10.2026)
  // встали в конец: пример в письме для этих ниш прежний.
  assert.deepEqual(forNiche("mebel"), ["namuna", "comfort-mebel", "enotmebel", "vtashkente"]);
  assert.deepEqual(forNiche("uchebnyy-centr"), ["medacademy", "delta", "it-academy", "aipply", "intalim"]);
  assert.deepEqual(forNiche("svyaz"), ["transtelecom"]);
  assert.deepEqual(forNiche("agentstvo-nedvizhimosti"), ["tranio", "shahar", "domtut", "soffice"]);
  // Владелец, 07.10.2026: на Apollo Travel можно ссылаться, если ниша —
  // туризм. Он первый и уходит в письмо; LBM Rentals — второй пример.
  assert.deepEqual(forNiche("turagentstvo"), ["apollo-travel", "lbm-rentals", "inapp", "dilrabo-travel", "semtravel"]);
  assert.ok(!cases.find((c) => c.slug === "usta")?.forNiches.includes("mebel"), "USTA снова пример для мебели");
});

test("в кейсах нет упоминаний, что это макеты", () => {
  // Владелец, 30.12.2026: «Убери везде в текстах упоминания, что это макеты».
  // «Бесплатный макет» для нового клиента — услуга, она остаётся.
  const word = /макет|прототип|mock-?ups?|prototype|\bmaket|prototip|makiet|prototyp|样稿|原型/i;
  for (const item of cases) {
    for (const [l, text] of [...Object.entries(item.category), ...Object.entries(item.summary), ...Object.entries(item.description), ...item.metrics.flatMap((m) => Object.entries(m.label))]) {
      assert.doesNotMatch(text, word, `${item.slug}.${l}`);
    }
  }
});
