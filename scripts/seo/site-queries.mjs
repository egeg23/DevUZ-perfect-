#!/usr/bin/env node
//
// Запросы главной, кейсов, калькулятора, проверки сайта, контактов и коробки
// на узбекском, английском, польском и украинском — руками, на сервере
// (кнопка «Вордстат — проверить ключ» → site-langs).
//
// Владелец, 30.11.2026, на «У нас все тексты адаптированы под выдачу гугла и
// Яндекса исходя из частотности запросов? На всех языках?» — «Делай».
// Русские заголовки этих страниц сверены 26.11.2026 (набор «site»), шесть
// страниц услуг на всех языках — 18.11.2026 («planner»); эти — нет.
// Регион — по языку (REGION_BY_LOCALE). Ключи в журнал не печатаются.
import { refusedGeos } from "@/lib/seo/keyword-planner";
import { plannerIdeas } from "@/lib/seo/keyword-planner-store";
import { REGION_BY_LOCALE, wordstatTop } from "@/lib/seo/keywords";

const PAGES = {
  home: {
    uz: ["sayt yaratish", "sayt yasash", "veb studiya", "sayt buyurtma berish", "it kompaniya"],
    en: ["web development company", "website development company", "web design agency", "software development company", "web development agency"],
    pl: ["tworzenie stron internetowych", "software house", "agencja interaktywna", "projektowanie stron internetowych", "strony internetowe"],
    uk: ["розробка сайтів", "створення сайтів", "веб студія", "замовити сайт", "розробка сайтів під ключ"],
  },
  cases: {
    uz: ["sayt namunalari", "portfolio", "saytlar"],
    en: ["web design portfolio", "website examples", "website design examples", "web development portfolio"],
    pl: ["portfolio stron internetowych", "przykłady stron internetowych", "realizacje stron internetowych"],
    uk: ["приклади сайтів", "портфоліо веб студії", "портфоліо сайтів"],
  },
  calculator: {
    uz: ["sayt narxi", "sayt yaratish narxi", "sayt qancha turadi"],
    en: ["website cost", "how much does a website cost", "website cost calculator", "app development cost"],
    pl: ["ile kosztuje strona internetowa", "koszt strony internetowej", "cennik stron internetowych", "kalkulator strony internetowej"],
    uk: ["скільки коштує сайт", "вартість розробки сайту", "ціна сайту", "калькулятор вартості сайту"],
  },
  audit: {
    uz: ["saytni tekshirish", "sayt audit", "seo audit"],
    en: ["website audit", "free website audit", "website checker", "seo checker"],
    pl: ["audyt strony", "darmowy audyt strony", "audyt seo", "sprawdź stronę"],
    uk: ["аудит сайту", "перевірка сайту", "безкоштовний аудит сайту", "seo аудит"],
  },
  contact: {
    uz: ["saytga buyurtma berish", "sayt zakaz"],
    en: ["hire web developer", "hire web development company"],
    pl: ["zamów stronę internetową", "strona internetowa na zamówienie"],
    uk: ["замовити розробку сайту", "замовити сайт під ключ"],
  },
  box: {
    uz: ["sun'iy intellekt", "ai agent"],
    en: ["ai agents for business", "ai for business", "private ai", "local ai server"],
    pl: ["ai dla firm", "agenci ai", "sztuczna inteligencja dla firm"],
    uk: ["ші для бізнесу", "ai агенти", "штучний інтелект для бізнесу"],
  },
};

const only = process.argv[2];
const langs = ["uz", "en", "pl", "uk"].filter((l) => !only || l === only);
const TOP = 8;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let asked = 0;
let failed = 0;
for (const lang of langs) {
  const region = REGION_BY_LOCALE[lang];
  console.log(`\n\n######## ${lang} — ${region.where} (поиски Google в месяц${region.wordstat ? "; «Яндекс» — показы Вордстата за 30 дней" : ""})`);
  for (const [page, seeds] of Object.entries(PAGES)) {
    console.log(`\n=== ${page}`);
    for (const seed of seeds[lang] ?? []) {
      asked++;
      const res = await plannerIdeas(seed, region.geo);
      let yandex = "";
      if (region.wordstat) {
        const w = await wordstatTop(seed, region.wordstat);
        yandex = w.ok ? `, Яндекс ${w.phrases[0]?.value ?? "—"}` : `, Яндекс: ${w.reason}`;
      }
      if (!res.ok) {
        failed++;
        console.log(`«${seed}»: ${res.reason}${yandex}`);
      } else {
        const own = res.phrases.find((p) => p.phrase.toLowerCase() === seed.toLowerCase());
        console.log(`«${seed}»: Google ${own ? own.value : "—"}${yandex}`);
        for (const p of res.phrases.filter((p) => p !== own).slice(0, TOP)) console.log(`     ${p.phrase} — ${p.value}`);
      }
      await pause(1500);
    }
  }
}
const refused = refusedGeos();
if (refused.length) console.log(`\nПланировщик не принял страны: ${refused.join(", ")} — их убрали из запроса.`);
console.log(`\nСпросили ${asked}, планировщик не ответил на ${failed}.`);
process.exit(failed === asked ? 1 : 0);
