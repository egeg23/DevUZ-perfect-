/**
 * Разбор статей 24.12.2026: цена — из нынешнего прайса, снимок чужого сайта —
 * только просмотренный человеком, заявка — прямо в статье.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { homeCopy } from "@/content/home-copy";
import { fromPrice, usdLine } from "@/lib/calculator";
import { locales } from "@/lib/i18n";
import { articleLeadCopy, leadMessage, serviceLeadKind } from "@/content/article-lead";
import { SITE_PRICES } from "@/content/prices";
import { services } from "@/content/services";
import { PROMO } from "@/lib/admin/mockup-offer";
import { basePriceUzs, defaultSelection, estimate, usdOf } from "@/lib/calculator";
import { razborOffer, razborPrice, withCurrentPrice } from "@/lib/razbor/price";
import { REVIEWED_SHOTS, reviewedShot } from "@/lib/razbor/shot-review";
import { toItem } from "@/lib/razbor/store";

const LOCALES = ["ru", "uz", "en", "pl"] as const;
const read = (p: string) => readFileSync(p, "utf8");

test("корпоративный сайт стоит одинаково: услуги, калькулятор, акция", () => {
  assert.equal(usdOf(basePriceUzs("corporate")), SITE_PRICES.corporate);
  assert.equal(services.find((s) => s.slug === "web-development")!.priceFromUsd, SITE_PRICES.corporate);
  // Услуга, калькулятор и страница под запрос называют одно «от».
  for (const [slug, calc] of [
    ["mobile-apps", "mobile"],
    ["ai-llm-rag", "ai"],
    ["marketplace-delivery", "platform"],
    ["integrations-automation", "integration"],
  ]) {
    const s = services.find((x) => x.slug === slug)!;
    const e = estimate(calc, defaultSelection(calc), "ru")!;
    assert.deepEqual([s.priceFromUsd, s.weeksFrom, s.weeksTo], [usdOf(e.priceUzs), e.weeksLow, e.weeksHigh], slug);
  }
  assert.equal(PROMO.corporate.price, SITE_PRICES.corporate);
});

test("цена разбора — та же, что на странице услуги, куда он ведёт", () => {
  assert.equal(razborOffer("restoran").usd, SITE_PRICES.corporate);
  assert.equal(razborOffer("internet-magazin").usd, usdOf(basePriceUzs("ecommerce")));
  for (const niche of ["restoran", "dostavka-edy", "salon-krasoty", "logistika"]) {
    for (const l of LOCALES) assert.doesNotMatch(razborPrice(niche, l), /15000|2500/);
  }
});

test("прежняя цена внутри абзаца меняется вместе со сроком, остальное — нет", () => {
  const o = razborOffer("dostavka-edy");
  assert.equal(
    withCurrentPrice("Такая работа у нас стоит от $15000, 12–32 недели, в зависимости от объёма.", "dostavka-edy"),
    `Такая работа у нас стоит от $${o.usd}, ${o.from}–${o.to} недель, в зависимости от объёма.`,
  );
  assert.equal(withCurrentPrice("Site from $2,500, 3-8 weeks.", "fitnes"), "Site from $1000, 3-8 weeks.");
  assert.equal(withCurrentPrice("kosztuje od $15000, 12-32 tygodnie.", "restoran"), "kosztuje od $1000, 3-8 tygodni.");
  assert.equal(withCurrentPrice("$15000 dan boshlanadi, muddat 12–32 hafta.", "restoran"), "$1000 dan boshlanadi, muddat 3–8 hafta.");
  const plain = "Страница грузится за 3–8 секунд, на сайте 15 000 товаров.";
  assert.equal(withCurrentPrice(plain, "restoran"), plain);
});

test("снимок, который никто не смотрел, на сайт не выходит", () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  const [ok] = REVIEWED_SHOTS;
  assert.equal(reviewedShot("new-id/before-desktop.png"), "");
  assert.equal(reviewedShot(`${ok}/f-img_no_alt.png`), "", "вырезы находок не просматривались");
  assert.equal(reviewedShot(`${ok}/before-desktop.png`), `${ok}/before-desktop.png`);
  const row = {
    slug_ru: "a",
    category: "restoran",
    article_ru: { title: "t", price: "от $15000, 12–32 недель" },
    shot_before: "new-id/before-desktop.png",
  };
  const item = toItem(row, "ru")!;
  assert.equal(item.shots.beforeDesktop, "");
  assert.equal(item.price, razborPrice("restoran", "ru"));
});

test("заявка есть в разборе и в статье о маркетинге: в середине, в конце и кнопкой внизу телефона", () => {
  for (const page of ["app/[locale]/razbor/[slug]/page.tsx", "app/[locale]/marketing/articles/[slug]/page.tsx"]) {
    const src = read(page);
    assert.equal(src.match(/<ArticleLead /g)?.length, 2, page);
    assert.match(src, /id="zayavka"/);
    assert.match(src, /<ArticleBar /);
  }
  assert.match(read("components/article/lead.tsx"), /mockup-terms/, "условия макета рядом с заявкой");
  for (const l of LOCALES) {
    for (const kind of ["site", "tender"] as const) {
      for (const text of Object.values(articleLeadCopy(l, kind))) {
        assert.ok(text);
        assert.doesNotMatch(text, /[—–]/);
      }
    }
    assert.match(articleLeadCopy(l, "site").text, /\{hours\}/);
  }
});

test("заявка стоит на услугах и в кейсах, на шести языках", () => {
  for (const page of ["components/services/landing.tsx", "app/[locale]/services/[slug]/page.tsx", "app/[locale]/cases/[slug]/page.tsx"]) {
    const src = read(page);
    assert.match(src, /<ArticleLead id="zayavka"/, page);
    assert.match(src, /<ArticleBar /, page);
  }
  assert.equal(serviceLeadKind("landing-page"), "site");
  assert.equal(serviceLeadKind("mobile-apps"), "task", "приложению макет сайта не обещаем");
  assert.equal(serviceLeadKind("it-tenders"), "tender");
  assert.equal(leadMessage("site", "case", "SamAuto"), "Бесплатный макет: хочет сайт как в кейсе «SamAuto».");
  for (const l of locales) {
    const task = articleLeadCopy(l, "task");
    assert.notEqual(task.title, articleLeadCopy(l, "site").title);
    assert.doesNotMatch(Object.values(task).join(" "), /[—–]/);
  }
});

test("цена работ на сайте всегда «от» (владелец, 24.12.2026)", () => {
  assert.equal(fromPrice("$500", "ru"), "от $500");
  assert.equal(fromPrice("$500", "uz"), "$500 dan");
  assert.equal(fromPrice("$500", "zh"), "$500 起");
  assert.match(usdLine(500, "ru"), /^от \$500 \(≈ /);
  assert.match(usdLine(500, "uz"), / dan \(≈ \$500\)$/);
  // Цена мимо fromPrice на странице — это снова цена без «от».
  assert.doesNotMatch(read("components/services/landing.tsx"), /\{(?:head|m)\.main\}/);
  assert.doesNotMatch(read("components/calculator/price-calculator.tsx"), /\{money\(/);
  for (const l of locales) {
    const steps = JSON.stringify(homeCopy[l]);
    assert.match(steps, l === "uz" ? /\{landing\} dan/ : l === "zh" ? /\{landing\} 起/ : /(от|from|від|od) \{landing\}/, l);
  }
});
