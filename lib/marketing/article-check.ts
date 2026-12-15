import type { MarketingTopic } from "@/content/marketing-topics";
import type { ArticleLocale, ArticleText } from "@/lib/marketing/articles-store";

/**
 * Проверка статьи кодом — до публикации, без человека.
 *
 * Статья выходит сама, поэтому всё, за что студии было бы стыдно, ловится
 * здесь: придуманная цифра, чужое имя, русский текст на узбекской странице,
 * огрызок вместо статьи. Провал возвращается модели её же словами — одна
 * повторная попытка, и если опять не вышло, статьи в этот раз не будет.
 *
 * Числа. В кейсе каждое число должно стоять в фактах темы (или в её
 * заголовке): «около 12 000 заказов» — можно, «продажи выросли в 3 раза» —
 * нет, такого факта у нас нет. В ошибках и нишах фактов нет вовсе, и
 * пропускаются только мелкие числа из советов («3–5 креативов», «за
 * 15 минут»): ни процентов, ни сумм, ни годов.
 */

export type CheckProblem = { locale: ArticleLocale | "both"; text: string };

const CYRILLIC = /[Ѐ-ӿ]/;
const MONEY = /(\$\s*\d|[£€]\s*\d|\d\s*(\$|€|£|₽|zł|сум|so[‘'’`ʻ]?m|руб|доллар|dollar|euro|pound|złot|млн\s*(сум|so)|mln\s*so))/i;
const FORBIDDEN = [/the\s+agency/i, /https?:\/\//i, /www\./i];

/** Числа текста как строки цифр: «12 000» → «12000», «1,5» → «15». */
export function numbersIn(text: string): string[] {
  return (text.match(/\d(?:[\d   ,.]*\d)?/g) ?? []).map((n) => n.replace(/\D/g, ""));
}

function allText(article: ArticleText): string {
  return [article.title, article.description, ...article.paragraphs, ...article.tips].join("\n");
}

function length(what: string, value: string, min: number, max: number): string | null {
  const n = value.length;
  if (n < min) return `${what} слишком короткий (${n} знаков, нужно от ${min})`;
  if (n > max) return `${what} слишком длинный (${n} знаков, нужно до ${max})`;
  return null;
}

/** Служебные слова запроса: их в заголовке может и не быть. */
const STOP = new Set([
  "что", "такое", "как", "это", "для", "nima", "qanday", "uchun", "va",
  "what", "is", "how", "to", "for", "the", "of", "in", "and", "with", "your",
  "co", "jak", "jest", "dla", "na", "się", "czym",
]);

/**
 * Слова запроса, которые должны быть в тексте, — по началу слова: «реклама
 * в Ташкенте» находится и в «рекламы в Ташкенте», «продвижение стоматологии»
 * — и в «продвигать стоматологию». Четыре буквы хватает, чтобы не путать.
 */
export function queryStems(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 2 && !STOP.has(w))
    .map((w) => w.slice(0, 4));
}

/** Каких слов запроса нет в тексте. */
export function missingStems(query: string, text: string): string[] {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return queryStems(query).filter((stem) => !words.some((w) => w.startsWith(stem)));
}

/** Слова с кириллицей, без повторов. */
export function cyrillicWords(text: string): string[] {
  const found = text.match(/[\p{L}\p{M}ʻʼ‘’'-]*[Ѐ-ӿ][\p{L}\p{M}ʻʼ‘’'-]*/gu) ?? [];
  return [...new Set(found)];
}

const BRANDS: Record<string, string> = {
  яндекс: "Yandex",
  гугл: "Google",
  инстаграм: "Instagram",
  телеграм: "Telegram",
  ютуб: "YouTube",
};

const UZ_LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "'", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
  ў: "o'", қ: "q", ғ: "g'", ҳ: "h",
};

/** Слово кириллицей — латиницей по узбекскому алфавиту; бренды — их написанием. */
export function uzLatinWord(word: string): string {
  const brand = Object.entries(BRANDS).find(([cyr]) => word.toLowerCase().startsWith(cyr));
  if (brand) {
    const [cyr, latin] = brand;
    return latin + uzLatinWord(word.slice(cyr.length));
  }
  let out = "";
  for (const ch of word) {
    const low = ch.toLowerCase();
    const mapped = UZ_LATIN[low];
    if (mapped === undefined) out += ch;
    else out += ch !== low && mapped ? mapped.charAt(0).toUpperCase() + mapped.slice(1) : mapped;
  }
  return out;
}

/**
 * Узбекская версия, где модель оставила несколько слов кириллицей, —
 * латиницей кодом. Больше `max` слов — не чиним: это уже не латиница с
 * вкраплением, а текст не на том алфавите.
 */
export function latinizeUz(article: ArticleText, max = 8): ArticleText | null {
  const all = [article.title, article.description, ...article.paragraphs, ...article.tips].join("\n");
  const words = cyrillicWords(all);
  if (!words.length || words.length > max) return null;
  const fix = (value: string) =>
    value.replace(/[\p{L}\p{M}ʻʼ‘’'-]*[Ѐ-ӿ][\p{L}\p{M}ʻʼ‘’'-]*/gu, (w) => uzLatinWord(w));
  return {
    ...article,
    title: fix(article.title),
    description: fix(article.description),
    paragraphs: article.paragraphs.map(fix),
    tips: article.tips.map(fix),
  };
}

export function checkArticle(topic: MarketingTopic, locale: ArticleLocale, article: ArticleText): CheckProblem[] {
  const problems: string[] = [];
  const text = allText(article);
  const body = article.paragraphs.join("\n");

  for (const p of [
    length("Заголовок", article.title, 25, 110),
    length("Описание", article.description, 70, 200),
    length("Текст статьи", body, 900, 4200),
  ]) {
    if (p) problems.push(p);
  }
  if (article.paragraphs.length < 3 || article.paragraphs.length > 8) {
    problems.push(`Абзацев ${article.paragraphs.length}, нужно от 3 до 8.`);
  }
  if (article.tips.length < 3 || article.tips.length > 5) {
    problems.push(`Советов ${article.tips.length}, нужно от 3 до 5.`);
  }
  if (article.tips.some((tip) => tip.length > 260)) problems.push("Совет длиннее 260 знаков.");

  if (locale === "uz" && CYRILLIC.test(text)) {
    // Слова — модели при повторе: без них она трижды не находила, где
    // кириллица (15.12.2026, статья о Яндексе ушла с «Яндекс» в узбекском).
    const words = cyrillicWords(text).slice(0, 6).join(", ");
    problems.push(`В узбекском тексте есть кириллица — только латиница. Кириллицей: ${words}.`);
  }
  if ((locale === "en" || locale === "pl") && CYRILLIC.test(text)) {
    const words = cyrillicWords(text).slice(0, 6).join(", ");
    problems.push(`В ${locale === "en" ? "английском" : "польском"} тексте есть кириллица. Кириллицей: ${words}.`);
  }
  if (locale === "ru" && !CYRILLIC.test(article.title)) {
    problems.push("Русский заголовок без русских слов.");
  }
  for (const pattern of FORBIDDEN) {
    if (pattern.test(text)) problems.push(`Недопустимое в тексте: ${pattern.source}.`);
  }

  // Запрос — там, где его видят поисковик и человек в выдаче: заголовок,
  // описание и первый абзац. Без этого статья пишется «в никуда».
  const query = topic.query?.[locale];
  if (query) {
    for (const [where, text] of [
      ["заголовке", article.title],
      ["описании", article.description],
      ["первом абзаце", article.paragraphs[0] ?? ""],
    ] as const) {
      const missing = missingStems(query, text);
      if (missing.length) problems.push(`Запроса «${query}» нет в ${where} — поставь его естественно.`);
    }
  }

  if (topic.kind === "case") {
    const allowed = new Set(numbersIn([topic.brief, ...(topic.facts ?? [])].join("\n")));
    const extra = [...new Set(numbersIn(text))].filter((n) => !allowed.has(n));
    if (extra.length) {
      problems.push(`Числа, которых нет в фактах темы: ${extra.join(", ")}. Пиши только числа из фактов.`);
    }
  } else {
    if (text.includes("%")) problems.push("Проценты запрещены: фактов и исследований у темы нет.");
    if (MONEY.test(text)) problems.push("Суммы денег запрещены.");
    const big = numbersIn(text).filter((n) => n.length >= 3);
    if (big.length) problems.push(`Большие числа и годы запрещены: ${[...new Set(big)].join(", ")}.`);
  }

  return problems.map((t) => ({ locale, text: t }));
}
