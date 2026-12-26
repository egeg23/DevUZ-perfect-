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
import { REGION_BY_LOCALE, wordstatTop } from "@/lib/seo/keywords";

const REGIONS = {
  en: [
    { name: "США, Великобритания, Канада, Индия", geo: [2840, 2826, 2124, 2356], wordstat: null },
    { name: "Мальта, Кипр, Болгария, Румыния, Польша, Германия, Нидерланды, Швеция", geo: [2470, 2196, 2100, 2642, 2616, 2276, 2528, 2752], wordstat: null },
  ],
  ru: [{ name: "Россия и СНГ", geo: [2398, 2112, 2268, 2051, 2860], wordstat: REGION_BY_LOCALE.ru.wordstat }],
  es: [{ name: "Испания, Мексика, Аргентина, Колумбия, Перу, Чили", geo: [2724, 2484, 2032, 2170, 2604, 2152], wordstat: null }],
  pt: [{ name: "Бразилия, Португалия", geo: [2076, 2620], wordstat: null }],
  de: [{ name: "Германия, Австрия, Швейцария", geo: [2276, 2040, 2756], wordstat: null }],
  it: [{ name: "Италия", geo: 2380, wordstat: null }],
  fr: [{ name: "Франция, Бельгия, Швейцария, Канада", geo: [2250, 2056, 2756, 2124], wordstat: null }],
  tr: [{ name: "Турция", geo: 2792, wordstat: null }],
  uk: [{ name: "Украина", geo: 2804, wordstat: null }],
  pl: [{ name: "Польша", geo: 2616, wordstat: null }],
  ro: [{ name: "Румыния", geo: 2642, wordstat: null }],
  bg: [{ name: "Болгария", geo: 2100, wordstat: null }],
  zh: [{ name: "Тайвань, Гонконг, Сингапур, Малайзия", geo: [2158, 2344, 2702, 2458], wordstat: null }],
  ja: [{ name: "Япония", geo: 2392, wordstat: null }],
  ko: [{ name: "Корея", geo: 2410, wordstat: null }],
  vi: [{ name: "Вьетнам", geo: 2704, wordstat: null }],
  id: [{ name: "Индонезия", geo: 2360, wordstat: null }],
  ka: [{ name: "Грузия", geo: 2268, wordstat: null }],
};

const PAGES = {
  development: {
    en: ["slot game development", "slot game development company", "custom slot game development", "casino game development", "casino game development company", "igaming game studio"],
    ru: ["разработка слотов", "разработка игр для казино", "разработка казино", "создание слотов", "игры для онлайн казино разработка", "разработка игровых автоматов", "igaming разработка", "заказать слот для казино", "провайдер игр для казино"],
    es: ["desarrollo de juegos de casino", "desarrollo de slots", "desarrollo de tragamonedas", "desarrollo de software de casino", "proveedores de juegos de casino", "crear un casino online"],
    pt: ["desenvolvimento de jogos de cassino", "desenvolvimento de slots", "criar jogo de slot", "desenvolvimento igaming", "provedores de jogos de cassino", "criar cassino online"],
    de: ["casino spiele entwicklung", "slot entwicklung", "spielautomaten entwickeln", "casino software entwicklung", "casino spiele entwickler", "online casino software"],
    it: ["sviluppo giochi casino", "sviluppo slot machine", "sviluppo software casino", "creare una slot machine", "software casino online", "provider slot"],
    fr: ["développement de jeux de casino", "création machine à sous", "développement logiciel casino", "développeur de jeux de casino", "logiciel casino en ligne", "fournisseur jeux casino"],
    tr: ["casino oyun geliştirme", "slot oyunu yapma", "slot oyun yazılımı", "casino yazılımı", "casino altyapı", "igaming yazılım"],
    uk: ["розробка слотів", "розробка ігор для казино", "розробка казино", "розробка ігрових автоматів", "провайдер ігор для казино"],
    pl: ["tworzenie gier kasynowych", "producent gier kasynowych", "tworzenie slotów", "oprogramowanie kasyno online", "producenci slotów"],
    ro: ["dezvoltare jocuri casino", "software casino online", "furnizori jocuri casino", "dezvoltare sloturi"],
    bg: ["разработка на казино игри", "казино софтуер", "разработка на слот игри", "доставчици на казино игри"],
    zh: ["老虎機遊戲開發", "博弈遊戲開發", "博弈系統", "老虎机开发", "棋牌游戏开发", "slot game 開發"],
    ja: ["スロットゲーム 開発", "カジノゲーム 開発", "オンラインカジノ ソフトウェア", "カジノ ゲーム 開発会社"],
    ko: ["슬롯 게임 개발", "카지노 게임 개발", "슬롯 제작", "카지노 솔루션"],
    vi: ["phát triển game casino", "thiết kế game slot", "lập trình game slot", "phần mềm casino"],
    id: ["pengembangan game slot", "jasa pembuatan game slot", "pembuatan game casino", "software casino online"],
    ka: ["სლოტების შექმნა", "კაზინოს თამაშების შექმნა", "სლოტ თამაშები"],
  },
  cost: {
    en: ["casino game development cost", "how much does it cost to make a slot game", "slot machine game development cost"],
    ru: ["сколько стоит разработать слот", "стоимость разработки казино", "сколько стоит создать онлайн казино"],
    es: ["cuánto cuesta crear un casino online"], pt: ["quanto custa criar um cassino online"], de: ["online casino eröffnen kosten"], it: ["quanto costa aprire un casino online"], fr: ["combien coûte un casino en ligne"], tr: ["casino sitesi kurma maliyeti"],
  },
  math: {
    en: ["slot game math", "slot math model", "slot math rtp", "slot volatility", "par sheet slot", "slot game mathematics"],
    ru: ["математика слотов", "rtp слота", "волатильность слотов", "что такое rtp"], es: ["rtp slots", "volatilidad slots", "matemáticas tragamonedas"], pt: ["rtp slots", "volatilidade slots", "matemática dos slots"], de: ["rtp slots", "volatilität slots"], it: ["rtp slot", "volatilità slot"], fr: ["rtp machine à sous", "volatilité machine à sous"], tr: ["rtp nedir", "slot rtp"], uk: ["rtp слотів", "математика слотів"], pl: ["rtp slotów", "co to jest rtp"],
  },
  certification: {
    en: ["casino game certification", "slot game testing", "rng certification", "gli certification"],
    ru: ["сертификация казино", "сертификация слотов", "сертификация rng"], es: ["certificación rng", "certificación juegos de azar"], pt: ["certificação de jogos", "certificação rng", "certificadora jogos online"], de: ["rng zertifizierung"], it: ["certificazione rng", "certificazione slot"],
  },
  reskin: {
    en: ["slot game reskin", "slot game reskinning", "white label casino games", "buy slot game source code"],
    ru: ["рескин слота", "исходный код слота", "исходники казино", "скрипт казино", "white label казино"], es: ["casino marca blanca"], pt: ["cassino white label"], de: ["white label casino"], it: ["white label casino"], tr: ["white label casino"],
  },
  games: {
    en: ["crash game development", "plinko game development", "cluster pays slots", "hold and win slots", "instant win games development"],
    ru: ["краш игра разработка", "разработка crash игры", "создать краш игру"], pt: ["criar crash game", "crash game desenvolvimento"], es: ["crear juego crash"],
  },
};

// «own» — владелец, 25.12.2026: «А если запросы типа: сделать свою игру для казино /
// Сделать свое казино… Для гугл тоже проверяй». Своя игра, своё казино, игры для казино.
const OWN = {
  "своя игра": {
    en: ["create your own casino game", "make your own slot machine", "create your own slot game", "casino game maker", "custom casino games"],
    ru: ["сделать игру для казино", "создать свою игру казино", "создать слот", "сделать свой слот", "создать игровой автомат", "создать игру казино"],
    es: ["crear juego de casino", "crear tragamonedas"],
    pt: ["criar jogo de casino"],
    de: ["eigenen spielautomaten erstellen", "casino spiel entwickeln"],
  },
  "своё казино": {
    en: ["how to start an online casino", "create online casino", "how much does it cost to start an online casino", "white label casino", "turnkey casino", "online casino license", "how to start a crypto casino"],
    ru: ["создать казино", "создать свое казино", "сделать свое казино", "как создать онлайн казино", "как открыть онлайн казино", "открыть казино", "онлайн казино под ключ", "купить онлайн казино", "софт для казино", "лицензия казино"],
    es: ["como crear un casino online", "crear casino online", "abrir un casino online", "licencia casino online"],
    pt: ["como criar um casino online", "abrir casino online"],
    de: ["online casino eröffnen", "online casino gründen", "online casino lizenz"],
    it: ["aprire un casino online"],
    fr: ["créer un casino en ligne"],
    uk: ["як відкрити онлайн казино", "відкрити казино"],
    pl: ["jak założyć kasyno internetowe"],
    ro: ["cum deschizi un cazino online"],
    bg: ["как да отворя онлайн казино"],
  },
  "игры для казино": {
    en: ["exclusive casino games", "casino game api", "buy casino games", "casino game providers", "casino games for website"],
    ru: ["игры для казино купить", "api слотов", "провайдеры слотов", "эксклюзивные игры казино"],
    es: ["comprar juegos de casino", "api casino"],
    de: ["casino spiele kaufen"],
  },
};

const only = process.argv[2] === "own" ? undefined : process.argv[2];
const pages = process.argv[2] === "own" ? OWN : PAGES;
const langs = Object.keys(REGIONS).filter((l) => (!only || l === only) && Object.values(pages).some((p) => p[l]));
const TOP = 5;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let asked = 0;
let failed = 0;
for (const lang of langs) {
  for (const region of REGIONS[lang]) {
    console.log(`\n\n######## ${lang} — ${region.name} (поиски Google в месяц${region.wordstat ? "; «Яндекс» — показы Вордстата за 30 дней" : ""})`);
    for (const [page, seeds] of Object.entries(pages)) {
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
        await pause(900);
      }
    }
  }
}
const refused = refusedGeos();
if (refused.length) console.log(`\nПланировщик не принял страны: ${refused.join(", ")} — их убрали из запроса.`);
console.log(`\nСпросили ${asked}, планировщик не ответил на ${failed}.`);
process.exit(failed === asked ? 1 : 0);
