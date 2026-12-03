#!/usr/bin/env node
//
// Запросы для статей DevUz CallHelper — руками, на сервере (кнопка «Вордстат —
// проверить ключ» → callhelper).
//
// Владелец, 03.12.2026: «написание 1-2 статей только на русском языке для
// callhelper, используем только запросы Яндекс / Гугл». Темы статей берутся
// из этого вывода, а не из головы: Вордстат — показы за 30 дней по России и
// СНГ, Google — поиски в месяц по СНГ (Россию планировщик не принимает).
// Ключи в журнал не печатаются.
import { refusedGeos } from "@/lib/seo/keyword-planner";
import { plannerIdeas } from "@/lib/seo/keyword-planner-store";
import { REGION_BY_LOCALE, wordstatTop } from "@/lib/seo/keywords";

const GROUPS = {
  "суфлёр и подсказки": [
    "суфлер для колл центра",
    "суфлер для менеджеров по продажам",
    "ии суфлер",
    "суфлер для операторов",
    "подсказки оператору",
    "подсказки менеджеру во время звонка",
    "ии помощник менеджера по продажам",
  ],
  "ИИ в колл-центре": [
    "ии для колл центра",
    "искусственный интеллект в колл центре",
    "нейросеть для колл центра",
    "нейросеть для отдела продаж",
    "речевая аналитика",
    "речевая аналитика для колл центра",
    "автоматизация колл центра",
  ],
  "скрипты": [
    "скрипт продаж",
    "скрипт звонка",
    "скрипт холодного звонка",
    "скрипты для колл центра",
    "скрипт разговора с клиентом",
    "скрипт для оператора",
  ],
  "возражения": [
    "отработка возражений",
    "отработка возражений в продажах",
    "возражение дорого",
    "возражение я подумаю",
    "как отработать возражение дорого",
    "работа с возражениями по телефону",
  ],
  "качество и обучение": [
    "контроль качества колл центра",
    "контроль звонков менеджеров",
    "обучение операторов колл центра",
    "конверсия колл центра",
    "как увеличить продажи по телефону",
    "оценка звонков менеджеров",
  ],
};

const region = REGION_BY_LOCALE.ru;
const TOP = 10;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let asked = 0;
let silent = 0;
console.log(`CallHelper, русский — ${region.where}. «Яндекс» — показы Вордстата за 30 дней, Google — поиски в месяц.`);
for (const [group, seeds] of Object.entries(GROUPS)) {
  console.log(`\n=== ${group}`);
  for (const seed of seeds) {
    asked++;
    const w = await wordstatTop(seed, region.wordstat);
    const g = await plannerIdeas(seed, region.geo);
    const own = g.ok ? g.phrases.find((p) => p.phrase.toLowerCase() === seed.toLowerCase()) : null;
    const yandex = w.ok ? String(w.phrases[0]?.value ?? "—") : w.reason;
    const google = g.ok ? String(own ? own.value : "—") : g.reason;
    if (!w.ok && !g.ok) silent++;
    console.log(`«${seed}»: Яндекс ${yandex}, Google ${google}`);
    if (w.ok) for (const p of w.phrases.slice(0, TOP)) console.log(`     Я  ${p.phrase} — ${p.value}`);
    if (g.ok) for (const p of g.phrases.filter((p) => p !== own).slice(0, 6)) console.log(`     G  ${p.phrase} — ${p.value}`);
    await pause(1500);
  }
}
const refused = refusedGeos();
if (refused.length) console.log(`\nПланировщик не принял страны: ${refused.join(", ")} — их убрали из запроса.`);
console.log(`\nСпросили ${asked}, никто не ответил на ${silent}.`);
process.exit(silent === asked ? 1 : 0);
