import assert from "node:assert/strict";
import { test } from "node:test";
import { articleDiagram, diagrams } from "@/content/article-diagrams";
import { MARKETING_TOPICS } from "@/content/marketing-topics";
import { TENDER_TOPICS } from "@/content/razbor/tenders";
import { articleItem, dzenRss } from "@/lib/outside/dzen-feed";
import { toTelegraphNodes, weekCardText } from "@/lib/outside/posts";

test("каждая плановая статья и тендерный разбор имеют локальную схему", () => {
  for (const lang of ["ru", "uz"] as const) {
    for (const slug of [...MARKETING_TOPICS.map(t => t.slug), ...TENDER_TOPICS.map(t => t[lang].slug)]) {
      const d = articleDiagram(lang, slug);
      assert.ok(d, slug);
      assert.equal(d.src, `/article-images/${lang}/${slug}.png`);
      assert.ok(d.steps.every(s => s && d.alt.includes(s)));
      if (lang === "uz") assert.doesNotMatch(d.alt, /[а-яё]/i);
    }
  }
  assert.equal(articleDiagram("ru", "../unknown"), undefined);
  for (const [url, d] of diagrams) assert.equal(d.src, url);
});

test("картинка Дзена ведёт на тот же PNG, что схема на сайте", () => {
  const slug = "prodvizhenie-avtoservisa-yandex";
  const item = articleItem({
    slug, kind: "niche", topicKey: "niche:avtoservisa:yandex", publishedAt: "2026-12-20", sourceUrl: null,
    text: {title: "Автосервис", description: "Яндекс", paragraphs: ["Начало", "Конец"], tips: []}, locales: ["ru", "uz"],
  });
  assert.equal(item.cover, "https://devuz.studio" + articleDiagram("ru", slug)?.src);
  assert.match(item.html, /Начало<\/p><figure><img .*alt="Автосервис.*Яндексе.*ремонт"/);
  assert.ok(dzenRss([item]).includes(`<enclosure url="${item.cover}" type="image/png"`));
  assert.equal(toTelegraphNodes("Текст", "telegraph", "ai-chat-site").length, 2);
});

test("отчёт даёт ссылку только на площадку статьи", () => {
  const card = (url: string) => weekCardText([], [], String, [{ platform: "vcru", title: "Тема", url }]);
  assert.match(card("https://vc.ru/id123/456"), /href="https:\/\/vc.ru\/id123\/456"/);
  assert.doesNotMatch(card("https://example.com/"), /href/);
});
