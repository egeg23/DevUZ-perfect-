#!/usr/bin/env node
//
// Запросы страниц devuz.work (игры для онлайн-казино) — руками, на сервере
// (кнопка «Вордстат — проверить ключ» → igaming).
//
// Владелец, 24.12.2026: «Статьи и тд + работу по СЕО тоже закройте в паре».
// Клиенты — студии, агрегаторы и операторы, пишут по-английски; регионы — где
// они сидят: Мальта, Кипр, Великобритания, США, Канада, Индия и страны Европы.
// Ключи и вход в журнал не печатаются: журнал задачи публичный.
import { refusedGeos } from "@/lib/seo/keyword-planner";
import { plannerIdeas } from "@/lib/seo/keyword-planner-store";
import { wordstatTop } from "@/lib/seo/keywords";

const REGIONS = {
  en: [
    { name: "США, Великобритания, Канада, Индия", geo: [2840, 2826, 2124, 2356], wordstat: null },
    { name: "Мальта, Кипр, Болгария, Румыния, Польша, Германия, Нидерланды, Швеция", geo: [2470, 2196, 2100, 2642, 2616, 2276, 2528, 2752], wordstat: null },
  ],
};

const PAGES = {
  development: { en: ["slot game development", "slot game development company", "custom slot game development", "casino game development", "casino game development company", "igaming game studio"] },
  cost: { en: ["casino game development cost", "how much does it cost to make a slot game", "slot machine game development cost"] },
  math: { en: ["slot game math", "slot math rtp", "slot volatility", "par sheet slot", "slot game mathematics"] },
  certification: { en: ["casino game certification", "slot game testing", "rng certification", "gli certification"] },
  reskin: { en: ["slot game reskin", "slot game reskinning", "white label casino games", "buy slot game source code"] },
  games: { en: ["crash game development", "plinko game development", "cluster pays slots", "hold and win slots", "instant win games development"] },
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
