import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import sitemap from "@/app/sitemap";
import { products } from "@/content/products";
import { SELLER_AI_PLANS } from "@/content/seller-ai-shop";
import { agentPage, llmsFull, llmsIndex } from "@/lib/agent/markdown";
import { locales } from "@/lib/i18n";
import { siteUrls } from "@/lib/seo/site-urls";

/**
 * Владелец, 24.12.2026: «У нас обновлен sitemap и llms txt под все наши
 * продукты?» Тогда в карте не было подписки Seller AI, а в /llms.txt — пяти
 * готовых продуктов, Seller AI, Claudery, проверки сайта и маркетинга. Новая
 * страница или продукт без карты сайта и версии для агентов — красный тест.
 */

/** Страницы без карты сайта: кабинеты и выключенный сервис. Личные ссылки `[token]`, `[ref]` отсекаются сами. */
const NOT_IN_MAP = new Set([
  "[locale]/ai-sotrudnik", // в карте, только когда сервис включён
  "[locale]/callhelper/cabinet", // noindex
  "[locale]/partners/cabinet", // noindex
]);

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return pages(join(dir, e.name));
    return e.name === "page.tsx" ? [dir.replace(/^app\//, "")] : [];
  });
}

test("карта сайта: каждая открытая страница сайта и витрины в ней есть", async () => {
  const urls = new Set((await sitemap()).map((e) => new URL(e.url).pathname));
  const open = [...pages("app/[locale]"), ...pages("app/claudery")].filter((p) => !/\[(?!locale\])/.test(p) && !NOT_IN_MAP.has(p));
  assert.ok(open.length > 25, "страницы нашлись");
  for (const page of open) assert.ok(urls.has(`/${page.replace("[locale]", "ru")}`), `${page}: добавьте в app/sitemap.ts`);
  for (const l of locales) for (const p of products) assert.ok(urls.has(`/${l}/products/${p.slug}`), `${l}: ${p.slug}`);
});

test("исключения из карты закрыты от поиска", () => {
  for (const page of ["callhelper/cabinet", "partners/cabinet"]) {
    assert.match(readFileSync(`app/[locale]/${page}/page.tsx`, "utf8"), /index: false|noindex/i, page);
  }
});

test("/llms.txt и главная для агентов: названы все продукты студии", () => {
  const index = llmsIndex();
  const ru = agentPage("ru", [])!.body;
  for (const [name, text] of [["llms.txt", index], ["ru.md", ru]] as const) {
    for (const path of ["/box", "/ru/leadgen", "/ru/callhelper", "/claudery/seller-ai", "/claudery", "/audit", "/marketing", "#maket"]) {
      assert.ok(text.includes(path), `${name}: нет ${path}`);
    }
    for (const plan of SELLER_AI_PLANS) assert.ok(text.includes(plan.name), `${name}: Seller AI ${plan.name}`);
    assert.doesNotMatch(text, /NaN|undefined/, name);
  }
  for (const l of locales) {
    const home = agentPage(l, [])!.body;
    for (const p of products) {
      const price = `$${p.priceUsd.toLocaleString("en-US")}`;
      assert.ok(home.includes(`/${l}/products/${p.slug}.md`) && home.includes(price), `${l}: ${p.slug}`);
      const doc = agentPage(l, ["products", p.slug])!.body;
      assert.ok(doc.includes(price) && doc.includes(p.savings[l]!) && doc.includes(p.readiness[l]!), `${l}/${p.slug}: цена и готовность — как на странице`);
    }
  }
  for (const p of products) assert.ok(index.includes(`/en/products/${p.slug}.md`) && llmsFull().includes(p.readiness.en!), p.slug);
});

test("после выкатки поисковикам уходят и продукты", () => {
  const urls = siteUrls("https://devuz.studio");
  for (const l of locales) for (const p of products) assert.ok(urls.includes(`https://devuz.studio/${l}/products/${p.slug}`), `${l}: ${p.slug}`);
  assert.ok(urls.includes("https://devuz.studio/claudery/seller-ai") && urls.includes("https://devuz.studio/ru/audit"));
});
