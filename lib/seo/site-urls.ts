import { CALLHELPER_ARTICLES, CALLHELPER_ARTICLES_PATH, articlePath } from "@/content/callhelper-articles";
import { casesByDate } from "@/content/cases";
import { LEADGEN_LOCALES } from "@/content/leadgen";
import { LANDING_SLUGS } from "@/content/service-landings";
import { products } from "@/content/products";
import { locales } from "@/lib/i18n";

/**
 * Главные страницы сайта и свежие проекты — для IndexNow после выкатки.
 *
 * Владелец, 26.11.2026: «предлагаю индексировать наши проекты, чтобы
 * выдавались при поиске, почему бы и нет? Делаем». Кейсы и так в карте сайта
 * (все 71 на шести языках), но Яндекс узнавал после выкатки только о свежих
 * разборах. Теперь раз в сутки — и о главных, услугах, страницах под
 * запросы, разделах кейсов, готовых продуктах, маркетинге, проверке сайта,
 * витринах Claudery и последних кейсах.
 *
 * Без базы и сети: список проверяет тест.
 */

/** Сколько последних кейсов на каждом языке уходит в пинг. */
export const FRESH_CASES = 8;

export function siteUrls(base: string): string[] {
  const root = base.replace(/\/+$/, "");
  const fresh = casesByDate.slice(0, FRESH_CASES).map((c) => c.slug);
  const urls: string[] = [];
  for (const l of locales) {
    urls.push(`${root}/${l}`, `${root}/${l}/services`, `${root}/${l}/cases`, `${root}/${l}/box`, `${root}/${l}/calculator`);
    urls.push(`${root}/${l}/products`, `${root}/${l}/marketing`, `${root}/${l}/audit`);
    for (const p of products) urls.push(`${root}/${l}/products/${p.slug}`);
    for (const slug of LANDING_SLUGS) urls.push(`${root}/${l}/services/${slug}`);
    for (const slug of fresh) urls.push(`${root}/${l}/cases/${slug}`);
  }
  for (const l of LEADGEN_LOCALES) urls.push(`${root}/${l}/leadgen`);
  urls.push(`${root}/ru/callhelper`, `${root}/ru/${CALLHELPER_ARTICLES_PATH}`);
  for (const a of CALLHELPER_ARTICLES) urls.push(`${root}/ru/${articlePath(a.slug)}`);
  urls.push(`${root}/claudery`, `${root}/claudery/callhelper`, `${root}/claudery/seller-ai`);
  return [...new Set(urls)];
}
