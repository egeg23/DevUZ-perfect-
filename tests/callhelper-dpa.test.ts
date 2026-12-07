import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_DPA, CALLHELPER_DPA_DATE, CALLHELPER_DPA_LINK, CALLHELPER_DPA_PATH, dpaField, dpaHref } from "@/content/callhelper-dpa";
import { CALLHELPER_PAGE } from "@/content/callhelper-page";
import { CALLHELPER_PRIVACY } from "@/content/callhelper-privacy";

/**
 * Договор поручения на обработку персональных данных CallHelper (владелец,
 * 03.12.2026: «Делай все пункты», «Договор поручения… отдельным документом
 * на подпись»): дата редакции, без длинных тире и имён поставщиков,
 * Исполнитель из хранилища, ссылки с оферты, политики, продукта и кабинета.
 */

const read = (p: string) => readFileSync(p, "utf8");
const PAGE = `app/[locale]/${CALLHELPER_DPA_PATH}/page.tsx`;
const allText = [CALLHELPER_DPA.title, CALLHELPER_DPA.subtitle, CALLHELPER_DPA.lead, ...CALLHELPER_DPA.sections.flatMap((s) => [s.title, ...s.items])].join("\n");

test("договор поручения: дата редакции ДД.ММ.ГГГГ в шапке", () => {
  assert.match(CALLHELPER_DPA_DATE, /^\d{2}\.\d{2}\.\d{4}$/);
  assert.match(read(PAGE), /Редакция от \{CALLHELPER_DPA_DATE\}/);
});

test("договор поручения: без длинных тире и тире дефисом", () => {
  for (const file of [PAGE, "content/callhelper-dpa.ts"]) {
    const body = read(file).replace(/\/\*\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(body, /[—–]|&mdash;|&ndash;/, file);
  }
  assert.doesNotMatch(allText, / - /);
});

test("договор поручения: поставщики не названы, своей модели нет", () => {
  for (const text of [allText, read(PAGE)]) {
    assert.doesNotMatch(text, /yandex(?! disk)|яндекс(?! диск)|speechkit|anthropic|claude|openai|supabase|haiku|sonnet/i);
    assert.doesNotMatch(text, /собственн\S* модел|сво\S* модел/i);
  }
  assert.match(allText, /сервис\S* распознавания речи, расположенн\S* в России/i);
  assert.match(allText, /поставщик\S* технологии ИИ \(США\)/i);
});

test("договор поручения: статьи 152-ФЗ, инциденты, локализация, трансграничная передача", () => {
  for (const s of ["части 3 статьи 6", "статье 19", "статьи 18.1", "части 3.1 статьи 21", "части 5 статьи 18", "статья 12"]) {
    assert.ok(allText.includes(s), s);
  }
  assert.match(allText, /24 часов и 72 часов/);
  assert.match(allText, /не хранится/);
  assert.match(allText, /без номеров телефонов, адресов электронной почты и номеров документов/);
});

test("договор поручения: сроки хранения как в политике", () => {
  const privacy = CALLHELPER_PRIVACY.sections.flatMap((s) => s.items).join("\n");
  assert.match(privacy, /в течение 30 дней/);
  assert.match(allText, /после прекращения доступа к Сервису: в течение 30 дней/);
  assert.match(allText, /Ответы операторов на возражения: пока действует доступ к Сервису, после его прекращения удаляются вместе с итогами звонков/);
});

test("договор поручения: Исполнитель из хранилища, не в коде", () => {
  const page = read(PAGE);
  for (const k of ["INVOICE_RU_PAYEE", "INVOICE_RU_TAX_ID", "INVOICE_RU_SIGNER", "INVOICE_RU_BANK_ACCOUNT"]) assert.ok(page.includes(k), k);
  for (const file of [PAGE, "content/callhelper-dpa.ts"]) {
    const body = read(file);
    assert.doesNotMatch(body, /ИНН \d{10,12}/, file);
    assert.doesNotMatch(body, /\b\d{20}\b/, file);
    assert.doesNotMatch(body, /\b04\d{7}\b/, file);
  }
});

test("договор поручения: поля из кабинета чистятся и кодируются", () => {
  assert.equal(dpaHref(), `/ru/${CALLHELPER_DPA_PATH}`);
  const href = dpaHref("ООО «Ромашка» & Co", "77-01 234 567");
  assert.ok(href.startsWith(`/ru/${CALLHELPER_DPA_PATH}?`));
  const q = new URLSearchParams(href.split("?")[1]);
  assert.equal(q.get("company"), "ООО «Ромашка» & Co");
  assert.equal(q.get("inn"), "7701234567");
  assert.equal(dpaField("<script>alert(1)</script>"), "script alert(1) /script");
  assert.equal(dpaField(["a", "b"]), "a");
  assert.equal(dpaField(undefined), "");
  assert.equal(dpaField("x".repeat(500)).length, 160);
  assert.equal(dpaField("12a34", true), "1234");
});

test("договор поручения: ссылки с оферты, политики, продукта, кабинета, карты сайта и версии для агентов", () => {
  for (const file of [
    "app/[locale]/callhelper/offer/page.tsx",
    "app/[locale]/callhelper/privacy/page.tsx",
    "app/[locale]/callhelper/page.tsx",
    "components/callhelper/cabinet.tsx",
  ]) {
    const body = read(file);
    assert.ok(body.includes("dpaHref(") && body.includes("CALLHELPER_DPA_LINK"), file);
  }
  assert.match(read("components/callhelper/cabinet.tsx"), /dpaHref\(account\.company, account\.inn\)/);
  assert.ok(read("app/sitemap.ts").includes("CALLHELPER_DPA_PATH"));
  assert.ok(read("lib/agent/markdown.ts").includes("CALLHELPER_DPA_PATH"));
  assert.equal(CALLHELPER_DPA_LINK, "Скачать договор поручения (для подписи)");
  assert.ok(CALLHELPER_PAGE.faq.items.some((f) => /договор поручения/i.test(f.q)));
  assert.match(read("app/globals.css"), /#dpa,\s*#dpa \*/);
});
