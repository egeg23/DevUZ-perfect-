#!/usr/bin/env node
//
// Запросы страниц czechfarm.org по языкам — руками, на сервере (кнопка
// «Вордстат — проверить ключ» → czechfarm).
//
// Владелец, 30.11.2026, на «У нас все тексты адаптированы под выдачу гугла и
// Яндекса исходя из частотности запросов? На всех языках?» и ответ «у
// CZECHFARM основные страницы под запросы не подбирались» — «Делай».
//
// Регион — где на этом языке ищут их клиенты: русский и узбекский —
// Узбекистан (русскому рядом — Казахстан, Киргизия, Таджикистан: соседние
// рынки и их партнёры), английский — страны производителей, которых они
// выводят на рынок (США, Великобритания, Индия, Турция, Южная Корея), и сам
// Узбекистан, арабский — ОАЭ, Саудовская Аравия, Египет.
// Ключи и вход в журнал не печатаются: журнал задачи публичный.
import { refusedGeos } from "@/lib/seo/keyword-planner";
import { plannerIdeas } from "@/lib/seo/keyword-planner-store";
import { wordstatTop } from "@/lib/seo/keywords";

const REGIONS = {
  ru: [
    { name: "Узбекистан", geo: [2860], wordstat: [171] },
    { name: "Казахстан, Киргизия, Таджикистан", geo: [2398, 2417, 2762], wordstat: [159, 207, 209] },
  ],
  uz: [{ name: "Узбекистан", geo: [2860], wordstat: [171] }],
  en: [
    { name: "Узбекистан", geo: [2860], wordstat: null },
    { name: "США, Великобритания, Индия, Турция, Южная Корея", geo: [2840, 2826, 2356, 2792, 2410], wordstat: null },
  ],
  ar: [{ name: "ОАЭ, Саудовская Аравия, Египет", geo: [2784, 2682, 2818], wordstat: null }],
};

const PAGES = {
  home: {
    ru: ["фармацевтическая компания", "фармацевтические компании узбекистана", "фармкомпания ташкент", "производитель лекарств"],
    uz: ["farmatsevtika kompaniyasi", "farm kompaniya", "dori vositalari", "фармацевтика компанияси"],
    en: ["pharmaceutical company uzbekistan", "pharmaceutical companies in uzbekistan", "pharma company tashkent"],
    ar: ["شركة أدوية", "شركات الأدوية في أوزبكستان"],
  },
  products: {
    ru: ["лекарственные препараты", "каталог лекарств", "бады", "витамины", "лекарства в узбекистане"],
    uz: ["dorilar", "dori darmon", "vitaminlar", "dori nomlari", "bad"],
    en: ["pharmaceutical products", "generic medicines", "dietary supplements"],
    ar: ["منتجات دوائية", "مكملات غذائية", "أدوية"],
  },
  partners: {
    ru: ["дистрибьютор лекарств", "фармацевтический дистрибьютор", "регистрация лекарственных средств", "вывод препарата на рынок", "контрактное производство лекарств", "регистрация бад"],
    uz: ["dori vositalarini ro'yxatdan o'tkazish", "distribyutor", "dori ishlab chiqarish", "dorixona ochish"],
    en: ["pharmaceutical distributor uzbekistan", "pharmaceutical distributor central asia", "drug registration uzbekistan", "pharma market entry", "pharmaceutical distributor"],
    ar: ["موزع أدوية", "تسجيل الأدوية", "توزيع الأدوية", "تصدير الأدوية"],
  },
  investors: {
    ru: ["фармацевтический рынок узбекистана", "инвестиции в фармацевтику", "инвестиции в узбекистан", "фармацевтический рынок"],
    uz: ["farmatsevtika bozori", "investitsiya", "farmatsevtika sohasi"],
    en: ["uzbekistan pharmaceutical market", "invest in uzbekistan", "pharma investment", "central asia pharmaceutical market"],
    ar: ["الاستثمار في أوزبكستان", "سوق الأدوية", "الاستثمار في الأدوية"],
  },
  news: {
    ru: ["новости фармацевтики", "фармацевтика узбекистан", "gmp сертификат"],
    uz: ["farmatsevtika yangiliklari", "farmatsevtika", "gmp sertifikat"],
    en: ["pharma news uzbekistan", "gmp certification"],
    ar: ["أخبار الأدوية", "شهادة gmp"],
  },
};

const only = process.argv[2];
const langs = Object.keys(REGIONS).filter((l) => !only || l === only);
const TOP = 8;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let asked = 0;
let failed = 0;
for (const lang of langs) {
  for (const region of REGIONS[lang]) {
    console.log(`\n\n######## ${lang} — ${region.name} (поиски Google в месяц${region.wordstat ? "; «Яндекс» — показы Вордстата за 30 дней" : ""})`);
    for (const [page, seeds] of Object.entries(PAGES)) {
      console.log(`\n=== ${page}`);
      for (const seed of seeds[lang] ?? []) {
        asked++;
        const res = await plannerIdeas(seed, region.geo);
        let yandex = "";
        if (region.wordstat) {
          const w = await wordstatTop(seed, region.wordstat);
          yandex = w.ok ? `, Яндекс ${w.phrases[0]?.value ?? "—"} (${w.phrases.slice(1, 5).map((p) => `${p.phrase} ${p.value}`).join("; ")})` : `, Яндекс: ${w.reason}`;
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
}
const refused = refusedGeos();
if (refused.length) console.log(`\nПланировщик не принял страны: ${refused.join(", ")} — их убрали из запроса.`);
console.log(`\nСпросили ${asked}, планировщик не ответил на ${failed}.`);
process.exit(failed === asked ? 1 : 0);
