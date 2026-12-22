import type { MarketingTopic } from "@/content/marketing-topics";
import type { ForeignArticleLocale } from "@/lib/marketing/articles-store";

/**
 * Английская и польская версии статей о маркетинге — то, что считается без
 * базы и без модели.
 *
 * Владелец, 15.12.2026, на «добавить статьям английскую и польскую версии, у
 * каждой свой запрос по региону»: «Добавь». Читатель английской — малый
 * бизнес в США, Великобритании и Канаде, польской — в Польше. Запрос у них
 * свой, не переведённый русский: «what is smm», «co to jest SEO», и
 * сверяется он планировщиком Google и Trends в регионе языка (Вордстата там
 * нет — Яндексом в этих странах не ищут).
 */

/**
 * Тема, которая за пределами СНГ не нужна никому: реклама в Яндексе, сайт на
 * узбекском, Ташкент. Такой статье английская и польская версии не пишутся.
 */
const LOCAL_ONLY = /яндекс|yandex|узбек|o[‘'’ʻ]?zbek|uzbek|ташкент|tashkent|toshkent/i;

export function foreignFits(topic: Pick<MarketingTopic, "key" | "query">): boolean {
  return !LOCAL_ONLY.test([topic.key, topic.query?.ru ?? "", topic.query?.uz ?? ""].join(" "));
}

const LETTERS: Record<ForeignArticleLocale, RegExp> = {
  en: /^[a-z0-9][a-z0-9 '&/+.-]*$/,
  pl: /^[a-ząćęłńóśźż0-9][a-ząćęłńóśźż0-9 '&/+.-]*$/,
};

/**
 * Запрос версии, который назвала модель, — или null: 1–6 слов, только буквы
 * своего языка, без кавычек и пояснений. Бренды (SEO, Instagram) модель
 * пишет строчными — так и ищут.
 */
export function validForeignQuery(locale: ForeignArticleLocale, raw: string): string | null {
  const query = raw
    .trim()
    .toLowerCase()
    .replace(/^[«"'“„]+|[»"'”]+$/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.?!]+$/, "");
  if (!query || query.length > 60) return null;
  const words = query.split(" ");
  if (words.length > 6) return null;
  if (!LETTERS[locale].test(query)) return null;
  return query;
}

/** Тема с запросом версии: дальше проверка, промпт и placeQuery берут его как ru/uz. */
export function withForeignQuery(topic: MarketingTopic, locale: ForeignArticleLocale, query: string): MarketingTopic {
  return { ...topic, query: { ...topic.query, [locale]: query } };
}

/** Как просить у модели запрос версии. */
export const FOREIGN_ASK: Record<ForeignArticleLocale, string> = {
  en:
    "Дай английский поисковый запрос, который владелец малого бизнеса в США, Великобритании или Канаде набрал бы в Google, " +
    "когда ищет то, о чём эта статья. 1–5 слов, строчными, как ищут люди, обычным порядком слов английского, не дословным переводом русского заголовка (например «what is smm», «instagram ads for restaurants», «how to market a travel agency»). " +
    "Без городов и стран.",
  pl:
    "Дай польский поисковый запрос, который владелец малого бизнеса в Польше набрал бы в Google, когда ищет то, о чём эта статья. " +
    "1–5 слов, строчными, с польскими буквами, как ищут люди, обычным порядком слов польского, не дословным переводом русского заголовка (например «co to jest smm», «reklama na instagramie dla restauracji»). " +
    "Без городов и стран.",
};

/** Досылка старых статей: сколько попыток версий в день и с какого часа по Ташкенту. */
export const FOREIGN_BACKFILL_PER_DAY = 6;
export const FOREIGN_BACKFILL_HOURS = [11, 21] as const;
