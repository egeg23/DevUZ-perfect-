import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { MARKETING_TOPICS, type MarketingTopic } from "@/content/marketing-topics";
import { checkArticle } from "@/lib/marketing/article-check";
import { articlePrompt, placeQuery } from "@/lib/marketing/articles-run";
import { ARTICLE_LOCALES, FOREIGN_ARTICLE_LOCALES, countForeignTries } from "@/lib/marketing/articles-store";
import { FOREIGN_ASK, foreignFits, validForeignQuery, withForeignQuery } from "@/lib/marketing/foreign";
import { regionFor } from "@/lib/seo/keywords";

const read = (path: string) => readFileSync(path, "utf8");

const topic: MarketingTopic = {
  key: "explainer:smm",
  kind: "explainer",
  slug: "chto-takoe-smm",
  brief: "Что такое SMM",
  query: { ru: "что такое SMM", uz: "SMM nima" },
};

const text = (title: string, description: string, first: string) => ({
  title,
  description,
  paragraphs: [first, "Second paragraph about posts, stories and replies to customers. ".repeat(6), "Third paragraph with practical steps for a small business owner. ".repeat(6)],
  tips: ["Post three times a week.", "Answer messages within an hour.", "Check which posts bring messages."],
});

test("статьи: четыре языка, английская и польская — по готовой русской", () => {
  assert.deepEqual([...ARTICLE_LOCALES], ["ru", "uz", "en", "pl"]);
  assert.deepEqual([...FOREIGN_ARTICLE_LOCALES], ["en", "pl"]);
  // Регион поиска своего языка: Google и Trends, без Вордстата.
  assert.equal(regionFor("en").wordstat, null);
  assert.deepEqual(regionFor("en").geo, [2840, 2826, 2124]);
  assert.equal(regionFor("pl").wordstat, null);
  assert.deepEqual(regionFor("pl").geo, [2616]);
});

test("темы только для СНГ — без английской и польской версий", () => {
  assert.equal(foreignFits(topic), true);
  const yandex = MARKETING_TOPICS.find((t) => t.key.endsWith(":yandex"));
  assert.ok(yandex);
  assert.equal(foreignFits(yandex), false);
  const uzbek = MARKETING_TOPICS.find((t) => t.key === "mistake:uzbekskiy-yazyk");
  assert.ok(uzbek);
  assert.equal(foreignFits(uzbek), false);
  const tashkent = MARKETING_TOPICS.find((t) => t.key.includes("tashkent"));
  if (tashkent) assert.equal(foreignFits(tashkent), false);
  // Большинство тем — для всех.
  assert.ok(MARKETING_TOPICS.filter(foreignFits).length > MARKETING_TOPICS.length / 2);
});

test("запрос версии: буквы своего языка, коротко, без кавычек", () => {
  assert.equal(validForeignQuery("en", "  «What is SMM?» "), "what is smm");
  assert.equal(validForeignQuery("pl", "Co to jest SMM"), "co to jest smm");
  assert.equal(validForeignQuery("pl", "reklama na instagramie dla restauracji"), "reklama na instagramie dla restauracji");
  assert.equal(validForeignQuery("en", "что такое smm"), null);
  assert.equal(validForeignQuery("en", "zażółć"), null);
  assert.equal(validForeignQuery("en", "one two three four five six seven"), null);
  assert.equal(validForeignQuery("en", ""), null);
});

test("проверка английской версии: запрос, кириллица, деньги", () => {
  const en = withForeignQuery(topic, "en", "what is smm");
  const good = text(
    "What is SMM and what it gives a small business",
    "What is SMM: what the work includes, when to expect results and how to see that it brings customers.",
    "What is SMM? It is regular work with social media so that people who need your product find you, trust you and write to you. ".repeat(2),
  );
  assert.deepEqual(checkArticle(en, "en", good), []);
  const cyr = { ...good, tips: [...good.tips.slice(0, 2), "Запускайте рекламу."] };
  assert.ok(checkArticle(en, "en", cyr).some((p) => /кириллица/.test(p.text)));
  const money = { ...good, tips: [...good.tips.slice(0, 2), "Spend 50 $ a week."] };
  assert.ok(checkArticle(en, "en", money).some((p) => /Суммы/.test(p.text)));
  const noQuery = { ...good, description: "A short note about social media for a small business owner who wants more customers." };
  assert.ok(checkArticle(en, "en", noQuery).some((p) => /нет в описании/.test(p.text)));
  // Запрос ставит код, как у русской и узбекской.
  const placed = placeQuery(en, "en", noQuery);
  assert.ok(placed);
  assert.match(placed.description, /^What is smm: /);
});

test("польская: запрос с польскими буквами и служебными словами", () => {
  const pl = withForeignQuery(topic, "pl", "co to jest smm");
  const good = text(
    "Co to jest SMM i co daje małej firmie",
    "Co to jest SMM: z czego składa się praca, kiedy czekać na efekt i jak sprawdzić, że przynosi klientów.",
    "Co to jest SMM? To regularna praca z mediami społecznościowymi, dzięki której klienci znajdują firmę i do niej piszą. ".repeat(2),
  );
  assert.deepEqual(checkArticle(pl, "pl", good), []);
});

test("промпт версии: язык, читатель своего региона, запрос версии", () => {
  const base = text("Что такое SMM", "Описание", "Первый абзац");
  const en = articlePrompt(withForeignQuery(topic, "en", "what is smm"), { locale: "en", base });
  assert.match(en, /Язык версии: английский/);
  assert.match(en, /США, Великобритании и Канаде/);
  assert.match(en, /«what is smm»/);
  assert.match(en, /Без кириллицы/);
  const pl = articlePrompt(withForeignQuery(topic, "pl", "co to jest smm"), { locale: "pl", base });
  assert.match(pl, /Язык версии: польский/);
  assert.match(pl, /в Польше/);
  const uz = articlePrompt(topic, { locale: "uz", base });
  assert.match(uz, /Напиши узбекскую по ней/);
});

test("новая статья: en и pl после сохранения ru и uz, досылка старых — свипом", () => {
  const run = read("lib/marketing/articles-run.ts");
  assert.match(run, /const locales: ArticleLocale\[\] = \["ru", "uz", \.\.\.\(await writeForeignAll\(topic, ru\)\)\]/);
  assert.match(run, /keywordResearch\(named\.query, regionFor\(locale\)\)/);
  assert.match(run, /tries >= FOREIGN_BACKFILL_PER_DAY/);
  assert.match(read("app/api/reminders/sweep/route.ts"), /runForeignBackfill\(new Date\(\)\)/);
  // Страница и карта сайта — только языки, на которых статья есть.
  assert.match(read("app/sitemap.ts"), /article\.locales\.map/);
  assert.match(read("app/[locale]/marketing/articles/[slug]/page.tsx"), /redirect\(`\/\$\{locale\}\/\$\{MARKETING_PATH\}`\)/);
  // Миграция колонок.
  assert.match(read("supabase/migrations/0218_marketing_articles_en_pl.sql"), /add column if not exists en jsonb/);
});

test("досылка: пропуски и новая статья в дневной лимит не идут", () => {
  const since = new Date("2026-12-21T19:00:00Z");
  const at = "2026-12-22T06:10:00Z";
  const old = "2026-12-21T10:00:00Z";
  const rows = [
    { en_tried_at: at, pl_tried_at: at, en_note: null, pl_note: null },
    { en_tried_at: at, pl_tried_at: at, en_note: "тема только для СНГ", pl_note: "тема только для СНГ" },
    { en_tried_at: at, pl_tried_at: at, en_note: "темы нет в списке", pl_note: "темы нет в списке" },
    { en_tried_at: at, pl_tried_at: null, en_note: "пишется", pl_note: null },
    { en_tried_at: old, pl_tried_at: old, en_note: null, pl_note: null },
  ];
  assert.equal(countForeignTries(rows, since), 2);
  const store = readFileSync("lib/marketing/articles-store.ts", "utf8");
  assert.match(store, /\.lt\("published_at", iso\)/);
});

test("версии en/pl: бренды с заглавной, запрос не дословным переводом", () => {
  const run = readFileSync("lib/marketing/articles-run.ts", "utf8");
  assert.match(run, /брендов пиши с заглавной \(Google/);
  assert.match(FOREIGN_ASK.en, /не дословным переводом/);
  assert.match(FOREIGN_ASK.pl, /не дословным переводом/);
});
