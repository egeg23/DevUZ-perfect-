import { CALLHELPER_ARTICLES, articlePath } from "@/content/callhelper-articles";
import { CALLHELPER_PAGE_PATH } from "@/content/callhelper-page";
import type { OutsideTopic } from "@/content/outside-topics";
import { NICHES } from "@/lib/callhelper/niches";
import type { NicheTemplate } from "@/lib/callhelper/niches/types";
import { siteUrl } from "@/lib/seo";

/**
 * Темы статей про DevUz CallHelper для площадок, которые публикуются сами.
 *
 * Владелец, 03.12.2026: «Статьи про callhelper должны быть на всех площадках
 * где есть авто постинг, каждый день, про сам девуз - и направления - тут
 * как раньше». Поток свой (job «outside-callhelper», lib/outside/run.ts) и
 * темы свои: ключ начинается с `ch:`, в общий список студии они не идут.
 *
 * Тем хватает больше чем на год, и ни одна не выдумана:
 * - общие темы — под запросы из сверки 03.12.2026
 *   (docs/research/callhelper-queries.md, Вордстат по России и СНГ);
 * - ниша × возражение — из готовых сценариев продукта
 *   (lib/callhelper/niches): название возражения, как его говорит клиент и
 *   ответ, который стоит в CallHelper. Запрос — тот же проверенный
 *   («отработка возражений», «возражение дорого», «возражение я подумаю»),
 *   ниша даёт статье свой предмет;
 * - сценарий звонка ниши — этапы из того же сценария, запрос «скрипт звонка».
 *
 * Факты о продукте — `CALLHELPER_FACTS`: без цен, дат и чисел (проверка
 * статей площадок не пропустит ни сумму, ни процент), без имени сервиса
 * распознавания и «своей модели».
 */
export const CALLHELPER_TOPIC_PREFIX = "ch:";

export function isCallhelperTopic(key: string): boolean {
  return key.startsWith(CALLHELPER_TOPIC_PREFIX);
}

/** Что модель знает о продукте. Те же утверждения, что на /ru/callhelper. */
export const CALLHELPER_FACTS: readonly string[] = [
  "DevUz CallHelper это ИИ-суфлёр для операторов колл-центра и менеджеров по продажам. Его делает студия DevUz.",
  "Он слушает звонок и во время разговора показывает оператору на экране, что ответить клиенту: ответ на возражение из сценария компании, следующий этап звонка, предупреждение о запрещённом слове.",
  "Возражение программа узнаёт по смыслу, а не по словам из списка: клиенты редко говорят так, как написано в скрипте.",
  "С клиентом говорит человек. Программа не звонит и не говорит вместо оператора, клиент подсказок не слышит.",
  "Работает как расширение для браузера Chrome: с телефонией, которая открывается во вкладке браузера, и с программами для звонков на компьютере. Подключать телефонию или менять АТС не нужно.",
  "После звонка остаётся итог: какие этапы пройдены, какие возражения прозвучали, предупредил ли оператор о записи разговора, не было ли запрещённых слов. Руководитель видит это в кабинете по всем операторам.",
  "Сценарий задаёт компания: этапы, ответы на возражения, обязательные фразы, запрещённые слова. Есть готовые сценарии для разных ниш.",
  "Программа не придумывает цены, сроки и обещания: в подсказке только то, что есть в сценарии компании.",
  "Есть бесплатный пробный период.",
];

const PRODUCT_URL = `${siteUrl}/ru/${CALLHELPER_PAGE_PATH}`;
const articleUrl = (slug: string) => `${siteUrl}/ru/${articlePath(slug)}`;
const [OBJECTIONS_ARTICLE, ANALYTICS_ARTICLE] = ["otrabotka-vozrazheniy-po-telefonu", "rechevaya-analitika-i-ii-sufler"];

const productLink = { url: PRODUCT_URL, about: "страница ИИ-суфлёра DevUz CallHelper" };
const linkTo = (slug: string) => {
  const article = CALLHELPER_ARTICLES.find((a) => a.slug === slug);
  return article ? { url: articleUrl(slug), about: `наша статья «${article.h1}» на сайте` } : productLink;
};

/** Общие темы: запрос — из сверки, цифра в комментарии — показы Вордстата за 30 дней. */
const GENERAL: readonly { key: string; query: string; brief: string; article?: string }[] = [
  // 4 686
  { key: "objections", query: "отработка возражений", article: OBJECTIONS_ARTICLE, brief: "Отработка возражений по телефону: почему оператор теряется не на словах, а на паузе, и схема ответа из трёх шагов: согласиться с чувством без «но», один довод, один вопрос с выбором из двух." },
  // 2 109
  { key: "dorogo", query: "возражение дорого", article: OBJECTIONS_ARTICLE, brief: "Возражение «дорого» по телефону: что клиент имеет в виду на самом деле, почему нельзя защищать цену и что спросить вместо этого." },
  // 577
  { key: "podumayu", query: "возражение я подумаю", article: OBJECTIONS_ARTICLE, brief: "Возражение «я подумаю» и «сам перезвоню»: почему это самое дорогое возражение и как не отпустить разговор без имени, номера и следующего шага." },
  // 2 232
  { key: "analytics", query: "речевая аналитика", article: ANALYTICS_ARTICLE, brief: "Речевая аналитика звонков: что она показывает руководителю, почему отчёт после звонка не возвращает ушедшего клиента и чем от неё отличается подсказка оператору во время разговора." },
  // 2 688
  { key: "script-call", query: "скрипт звонка", brief: "Скрипт звонка, который оператор правда использует: этапы вместо сплошного текста, короткие фразы и отдельный список ответов на возражения. Почему длинный скрипт не читают во время разговора." },
  // 5 408
  { key: "script-sales", query: "скрипт продаж", brief: "Скрипт продаж по телефону: из чего он состоит, почему клиент никогда не идёт по нему и как сделать так, чтобы нужный кусок скрипта оказывался перед глазами оператора в нужную секунду." },
  // 995
  { key: "cold", query: "скрипт холодного звонка", brief: "Скрипт холодного звонка: первые десять секунд, вопрос «кто вы и откуда мой номер», и почему раздражённого собеседника нельзя дожимать." },
  // 218
  { key: "training", query: "обучение операторов колл центра", brief: "Обучение операторов колл-центра: почему тренинг забывается к двадцатому звонку за смену и как учить новичка на живых звонках, когда ответ у него перед глазами." },
  // 277
  { key: "automation", query: "автоматизация колл центра", brief: "Автоматизация колл-центра без замены людей: что можно отдать программе (напоминание об этапах, поиск ответа на возражение, итог звонка), а что остаётся оператору." },
  // 247
  { key: "talk-script", query: "скрипт разговора с клиентом", brief: "Скрипт разговора с клиентом по телефону: как писать фразы, которые звучат по-человечески, и почему ответ длиннее двух предложений клиент не дослушает." },
  // 230
  { key: "operator-script", query: "скрипт для оператора", brief: "Скрипт для оператора: обязательные фразы, запрещённые слова и предупреждение о записи разговора. Что оператор забывает чаще всего и как ему об этом напоминать." },
  // 106
  { key: "ai", query: "ИИ для колл центра", article: ANALYTICS_ARTICLE, brief: "ИИ для колл-центра: робот, который звонит сам, разбор звонков после разговора и суфлёр, который подсказывает живому оператору. Чем они отличаются и кому что нужно." },
  // 76
  { key: "quality", query: "контроль качества колл центра", article: ANALYTICS_ARTICLE, brief: "Контроль качества колл-центра: почему выборочная прослушка находит ошибку через несколько дней и что меняется, когда итог есть у каждого звонка." },
];

/** Запрос статьи про возражение: свой у «дорого» и «подумаю», общий у остальных. */
export function objectionQuery(name: string): string {
  const n = name.toLowerCase().replace(/ё/g, "е");
  if (/дорог|дешевле/.test(n)) return "возражение дорого";
  if (/подума|перезвон|посовету|обсуд/.test(n)) return "возражение я подумаю";
  return "отработка возражений";
}

/** Короткий отпечаток названия: ключ темы не зависит от порядка возражений в сценарии. */
function stamp(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** «{company}» в ответе сценария: в статье названия компании нет. */
const noSlots = (text: string) => text.replace(/\s*\{company\}/g, "").replace(/\s+/g, " ").trim();

function objectionTopic(niche: NicheTemplate, index: number): OutsideTopic | null {
  const o = niche.objections[index];
  if (!o) return null;
  const said = o.words.slice(0, 4).map((w) => `«${w}»`).join(", ");
  return {
    key: `${CALLHELPER_TOPIC_PREFIX}${niche.key}:${stamp(o.name)}`,
    kind: "guide",
    query: objectionQuery(o.name),
    cases: [],
    link: linkTo(OBJECTIONS_ARTICLE),
    facts: CALLHELPER_FACTS,
    brief: [
      `Звонки в нише «${niche.name}». Возражение клиента: «${o.name}». По каким словам его слышно: ${said}.`,
      `Ответ, который стоит в готовом сценарии CallHelper для этой ниши (перескажи своими словами и объясни, почему он устроен так): «${noSlots(o.answer)}»`,
      "Покажи, что стоит за этим возражением у клиента именно в этой нише, чего оператору говорить нельзя и какой вопрос ведёт к следующему шагу. Чисел, цен и сроков не называй.",
    ].join(" "),
  };
}

function scriptTopic(niche: NicheTemplate): OutsideTopic {
  return {
    key: `${CALLHELPER_TOPIC_PREFIX}${niche.key}:script`,
    kind: "guide",
    query: "скрипт звонка",
    cases: [],
    link: productLink,
    facts: CALLHELPER_FACTS,
    brief: [
      `Скрипт звонка для ниши «${niche.name}». Цель звонка: ${noSlots(niche.goal)}.`,
      `Этапы из готового сценария CallHelper для этой ниши: ${niche.stages.map((s) => s.name).join(", ")}.`,
      `Что знает опытный оператор этой ниши: ${niche.facts.slice(0, 4).map(noSlots).join(" ")}`,
      "Пройди по этапам: что оператор делает на каждом и где звонок чаще всего обрывается. Чисел, цен и сроков не называй.",
    ].join(" "),
  };
}

/**
 * Все темы по порядку: общие, потом по кругу ниш — первое возражение каждой,
 * сценарий каждой, второе возражение каждой и так далее. Соседние дни у
 * площадки получаются про разные ниши.
 */
export function callhelperTopics(niches: readonly NicheTemplate[] = NICHES): OutsideTopic[] {
  const out: OutsideTopic[] = GENERAL.map((g) => ({
    key: `${CALLHELPER_TOPIC_PREFIX}g:${g.key}`,
    kind: "guide" as const,
    query: g.query,
    cases: [],
    link: g.article ? linkTo(g.article) : productLink,
    facts: CALLHELPER_FACTS,
    brief: g.brief,
  }));
  const rounds = Math.max(0, ...niches.map((n) => n.objections.length));
  for (let round = 0; round < rounds; round += 1) {
    for (const niche of niches) {
      const topic = objectionTopic(niche, round);
      if (topic) out.push(topic);
    }
    if (round === 0) out.push(...niches.map(scriptTopic));
  }
  const seen = new Set<string>();
  return out.filter((t) => !seen.has(t.key) && (seen.add(t.key), true));
}

/** Чего в статье про CallHelper быть не должно сверх общих проверок площадок. */
export function callhelperProblems(text: string): string[] {
  const problems: string[] = [];
  if (/speechkit|яндекс|yandex|whisper|anthropic|claude|chatgpt|gpt/i.test(text)) problems.push("Не называй сервисы распознавания речи и модели ИИ по именам: только «ИИ» и «сервис распознавания речи».");
  if (/(?:сво[яюей]{1,2}|собственн\S+)\s+(?:модел|нейросет|распознаван)/i.test(text)) problems.push("Не пиши «своя модель» или «собственная нейросеть»: этого факта нет.");
  if (/\{\w+\}/.test(text)) problems.push("В тексте осталась подстановка в фигурных скобках: убери её.");
  if (/\bWOW\b/.test(text)) problems.push("Тариф WOW в статьях не упоминается.");
  return problems;
}
