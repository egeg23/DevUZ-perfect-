import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";

import { marketingCandidates, type MarketingTopic } from "@/content/marketing-topics";
import { TASHKENT_OFFSET_MS, todayInTashkent } from "@/lib/admin/pulse";
import { buildPayload, sendPing } from "@/lib/indexnow";
import { checkArticle, latinizeUz, missingStems, type CheckProblem } from "@/lib/marketing/article-check";
import {
  ARTICLE_LOCALES,
  articleHref,
  parseText,
  saveArticle,
  writtenTopics,
  type ArticleLocale,
  type ArticleText,
} from "@/lib/marketing/articles-store";
import { anthropic } from "@/lib/model-road";
import { keywordResearch, regionFor, whereFor, type KeywordResearch } from "@/lib/seo/keywords";
import { checkSitemap, sitemapLine } from "@/lib/seo/sitemap-check";
import { demandScore, pickByDemand } from "@/lib/marketing/topic-demand";
import { siteUrl } from "@/lib/seo";
import { serviceClient } from "@/lib/supabase";

/**
 * Две статьи о маркетинге в день — сами, из свипа.
 *
 * Модель — недорогая: статья короткая, по готовой теме и готовым фактам, и
 * сильная модель тут переплачивала бы за то, чего от неё не требуется.
 * Haiku пишет русскую версию, потом узбекскую по ней — по вызову на язык,
 * около полутора центов за статью; с повторными попытками — до трёх. Модель
 * можно сменить переменной ARTICLE_MODEL, не трогая код.
 *
 * Время — 10:00 и 16:00 по Ташкенту. Слот забирается отметкой в
 * daily_claims до вызова модели: второй проход свипа через пять минут ту же
 * статью не начнёт, а неудачный слот не повторяется — больше четырёх вызовов
 * модели на слот (по две попытки на язык) не бывает. Пропущенный слот (сервер лежал в 10:00)
 * догоняется в тот же день следующим проходом.
 *
 * Статья публикуется сразу: проверка кодом (article-check.ts) стоит на месте
 * человека. Владельцу пишется только о том, что не вышло.
 */

const MODEL = process.env.ARTICLE_MODEL || "claude-haiku-5-5";

/** Часы выхода статей по Ташкенту. */
export const ARTICLE_HOURS = [10, 16] as const;
export const ARTICLE_SHIFT = "marketing-articles";

export type ArticleRun = { ran: boolean; topic: string | null; published: string | null; errors: string[] };

const EMPTY: ArticleRun = { ran: false, topic: null, published: null, errors: [] };

/** Слоты, время которых сегодня уже наступило: 10:00 → [1], 16:00 → [1, 2]. */
export function dueSlots(now: Date): number[] {
  const hour = new Date(now.getTime() + TASHKENT_OFFSET_MS).getUTCHours();
  return ARTICLE_HOURS.flatMap((h, i) => (hour >= h ? [i + 1] : []));
}

async function claimSlot(now: Date, slot: number): Promise<"ok" | "taken" | string> {
  const db = serviceClient();
  if (!db) return "база недоступна";
  const { data, error } = await db
    .from("daily_claims")
    .upsert(
      { job: `${ARTICLE_SHIFT}-${slot}`, day: todayInTashkent(now) },
      { onConflict: "job,day", ignoreDuplicates: true },
    )
    .select("job");
  if (error) return `слот не взят: ${error.message}`;
  return data?.length ? "ok" : "taken";
}

export async function runMarketingArticles(now = new Date()): Promise<ArticleRun> {
  if (!serviceClient()) return EMPTY;

  let slot: number | null = null;
  for (const candidate of dueSlots(now)) {
    const claim = await claimSlot(now, candidate);
    if (claim === "taken") continue;
    if (claim !== "ok") return { ...EMPTY, errors: [claim] };
    slot = candidate;
    break;
  }
  if (slot === null) return EMPTY;

  const run: ArticleRun = { ran: true, topic: null, published: null, errors: [] };
  const written = await writtenTopics();
  if (!written) {
    run.errors.push("не прочитать, какие темы уже написаны");
    await report(run, "Статья не вышла: база не ответила.");
    return run;
  }
  // Тема — по спросу (пятничный замер 27.11.2026, владелец: «Да»): до трёх
  // ненаписанных тем по порядку, первая, где Вордстат, Trends или
  // планировщик ответили. Не ответил никто — первая, как раньше.
  const candidates = marketingCandidates(written);
  const asked: Array<KeywordResearch | null> = [];
  for (const candidate of candidates) {
    const query = candidate.query?.ru;
    const found = query ? await keywordResearch(query, regionFor("ru")) : null;
    asked.push(found);
    if (demandScore(found) === 2) break;
  }
  const at = pickByDemand(asked.map(demandScore));
  const topic = candidates[at] ?? null;
  if (!topic) {
    // Раз в день, а не на каждый слот: напоминание дважды в день — уже шум.
    if (slot === 1) {
      await report(run, "Темы кончились: все темы из content/marketing-topics.ts написаны. Добавьте новые — статьи пойдут со следующего слота.");
    }
    return run;
  }
  run.topic = topic.key;

  try {
    // Сначала русская, потом узбекская — по готовой русской: тот же смысл и
    // те же факты, но своим языком. Две версии одним вызовом дешёвая модель
    // собирала через раз: 4 октября обе попытки первой статьи пришли без
    // одной из версий.
    // Перед каждой версией — что ищут: Google Trends, Вордстат и
    // планировщик (правило владельца, 04.10.2026), в регионе языка версии:
    // русская — Россия, Узбекистан и СНГ, узбекская — Узбекистан
    // (18.11.2026). Сопутствующие запросы идут модели, ответ источников —
    // в строку статьи.
    const research: Partial<Record<ArticleLocale, KeywordResearch>> = {};
    const ruQuery = topic.query?.ru;
    if (ruQuery) research.ru = asked[at] ?? (await keywordResearch(ruQuery, regionFor("ru")));
    const ru = await writeChecked(topic, "ru", null, research.ru?.related ?? []);
    const uzQuery = topic.query?.uz;
    if (typeof ru !== "string" && uzQuery) research.uz = await keywordResearch(uzQuery, regionFor("uz"));
    const uz = typeof ru === "string" ? null : await writeChecked(topic, "uz", ru, research.uz?.related ?? []);
    if (typeof ru === "string") run.errors.push(`ru: ${ru}`);
    else if (typeof uz === "string" || !uz) run.errors.push(`uz: ${uz ?? "не написана"}`);
    else {
      const failed = await saveArticle({
        topicKey: topic.key,
        kind: topic.kind,
        slug: topic.slug,
        ru,
        uz,
        sourceUrl: topic.source ?? null,
        model: MODEL,
        research,
      });
      if (failed) run.errors.push(`не сохранилась: ${failed}`);
      else {
        run.published = topic.slug;
        await announce(topic.slug);
        // Обе версии — в живой карте сайта (правило владельца, 19.10.2026).
        // Вышла без сбоев — отчёта нет, как и раньше; карта подвела — строка.
        const map = await checkSitemap(ARTICLE_LOCALES.map((locale) => articleHref(locale, topic.slug)));
        if (map.ok !== true) await report(run, `Статья по теме «${topic.brief}» вышла. ${sitemapLine(map)}`);
      }
    }
  } catch (error) {
    run.errors.push(error instanceof Error ? error.message : String(error));
  }

  if (run.errors.length) await report(run, `Статья по теме «${topic.brief}» не вышла.`);
  return run;
}

/** Сбросить кэш страниц и сказать Bing и Яндексу о новой статье. */
async function announce(slug: string): Promise<void> {
  for (const locale of ARTICLE_LOCALES) {
    try {
      revalidatePath(`/${locale}/marketing`);
      revalidatePath(articleHref(locale, slug));
    } catch {
      // Вне запроса сброс недоступен — страницы обновятся сами по revalidate.
    }
  }
  try {
    revalidatePath("/sitemap.xml");
  } catch {
    // То же.
  }

  const key = (process.env.INDEXNOW_KEY || "").trim();
  if (!key) return;
  try {
    const urls = ARTICLE_LOCALES.map((locale) => `${siteUrl}${articleHref(locale, slug)}`);
    await sendPing(buildPayload({ key, siteUrl, urls }));
  } catch {
    // Пинг — ускоритель, не условие: статья уже в карте сайта.
  }
}

const TOOL = {
  name: "article",
  description: "Одна языковая версия статьи о маркетинге.",
  input_schema: {
    type: "object",
    properties: {
      title: { type: "string", description: "Заголовок до 90 знаков." },
      description: { type: "string", description: "Описание для выдачи, 100–180 знаков." },
      paragraphs: { type: "array", items: { type: "string" }, description: "4–6 абзацев." },
      tips: { type: "array", items: { type: "string" }, description: "3–5 советов по одному предложению." },
    },
    required: ["title", "description", "paragraphs", "tips"],
  },
} as const;

/**
 * Одна версия: до трёх попыток, провал проверки возвращается модели её же
 * словами. Если после них не хватает только запроса в заголовке или
 * описании — ставим его сами (placeQuery): 5 октября статья в 16:00 не
 * вышла, потому что дешёвая модель дважды писала описание без «таргет в
 * Instagram», а всё остальное было в порядке.
 */
async function writeChecked(
  topic: MarketingTopic,
  locale: ArticleLocale,
  base: ArticleText | null,
  related: readonly string[],
): Promise<ArticleText | string> {
  let notes: CheckProblem[] = [];
  let lastText: ArticleText | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await writeVersion(topic, locale, base, notes, related);
    if (!("problems" in result)) return result;
    notes = result.problems;
    if (result.text) lastText = result.text;
  }
  if (lastText) {
    // Несколько слов кириллицей в узбекской версии — латиницей кодом
    // (15.12.2026: статья не вышла из-за «Яндекс» в узбекском тексте).
    const latin = locale === "uz" ? latinizeUz(lastText) : null;
    if (latin && !checkArticle(topic, locale, latin).length) return latin;
    const placed = placeQuery(topic, locale, latin ?? lastText);
    if (placed && !checkArticle(topic, locale, placed).length) return placed;
  }
  return notes.map((p) => p.text).join(" ");
}

/**
 * Запрос в заголовок и описание — без модели, когда не хватает только его.
 *
 * Ставим в начало: «Таргет в Instagram: …». Первый абзац так не чиним —
 * приклеенная к нему фраза читалась бы швом; если запроса нет там, статья
 * не выходит, и об этом пишется владельцу, как раньше. null — чинить нечем
 * или длина не позволяет.
 */
export function placeQuery(topic: MarketingTopic, locale: ArticleLocale, text: ArticleText): ArticleText | null {
  const query = topic.query?.[locale];
  if (!query) return null;
  const lead = query.charAt(0).toUpperCase() + query.slice(1);
  const fix = (value: string, max: number): string | null => {
    if (!missingStems(query, value).length) return value;
    const joined = `${lead}: ${value.charAt(0).toLowerCase()}${value.slice(1)}`;
    return joined.length <= max ? joined : null;
  };
  const title = fix(text.title, 110);
  const description = fix(text.description, 200);
  if (!title || !description) return null;
  return { ...text, title, description };
}

export async function writeVersion(
  topic: MarketingTopic,
  locale: ArticleLocale,
  base: ArticleText | null = null,
  notes: CheckProblem[] = [],
  related: readonly string[] = [],
): Promise<ArticleText | { problems: CheckProblem[]; text?: ArticleText }> {
  const message = await anthropic("marketing-article").messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    tools: [TOOL as unknown as Anthropic.Tool],
    tool_choice: { type: "tool", name: TOOL.name },
    messages: [{ role: "user", content: articlePrompt(topic, { locale, base, notes, related }) }],
  });

  // Причина провала — словами, которые объяснят и модели при повторе, и
  // владельцу в отчёте: «нет одной из версий» 4 октября не говорило ничего.
  if (message.stop_reason === "max_tokens") {
    return { problems: [{ locale, text: "Текст обрезан по лимиту длины — пиши короче, 4–6 абзацев." }] };
  }
  const use = message.content.find((block) => block.type === "tool_use");
  if (!use || use.type !== "tool_use") {
    return { problems: [{ locale, text: `Модель не заполнила статью (stop_reason: ${message.stop_reason}).` }] };
  }
  const text = parseText(use.input);
  if (!text) {
    const keys = Object.keys((use.input ?? {}) as object).join(", ") || "пусто";
    return { problems: [{ locale, text: `Нет заголовка или абзацев (пришли поля: ${keys}).` }] };
  }

  const problems = checkArticle(topic, locale, text);
  return problems.length ? { problems, text } : text;
}

export function articlePrompt(
  topic: MarketingTopic,
  {
    locale = "ru",
    base = null,
    notes = [],
    related = [],
  }: { locale?: ArticleLocale; base?: ArticleText | null; notes?: CheckProblem[]; related?: readonly string[] } = {},
): string {
  const lines = [
    `Язык версии: ${locale === "ru" ? "русский" : "узбекский, латиницей"}.`,
    `Тема: ${topic.brief}`,
  ];
  const query = topic.query?.[locale];
  if (query) {
    lines.push(
      "",
      `Поисковый запрос, под который пишется версия: «${query}». Он должен естественно стоять в заголовке (лучше в начале), в описании и в первом абзаце; дальше — 1–2 раза, без повторов ради повторов. Статья отвечает именно на этот запрос.`,
    );
  }
  if (related.length) {
    lines.push(
      "",
      `С этим запросом ${whereFor(locale)} ищут ещё (Google Trends и Вордстат): ${related.map((r) => `«${r}»`).join(", ")}. Возьми 2–4 подходящих по смыслу и вставь естественно — в абзацы или советы. Чужие по теме (имена людей, другие страны, не то значение слова) пропусти.`,
    );
  }
  if (topic.kind === "explainer") {
    lines.push(
      "",
      "Вид: объяснение для того, кто ищет это впервые. Простыми словами: что это, как работает, сколько ждать результата, частые ошибки и с чего начать малому и среднему бизнесу. Без статистики, процентов, сумм и годов.",
    );
  } else if (topic.kind === "case") {
    lines.push(
      "",
      "Вид: разбор известной кампании. Факты — единственное, что ты знаешь о кейсе. Пересказывай их своими словами, ничего не добавляй: ни чисел, ни дат, ни имён, ни результатов, которых здесь нет.",
      ...(topic.facts ?? []).map((fact) => `- ${fact}`),
      "",
      `Главный вывод: ${topic.lesson}`,
      "Дальше — как применить этот приём малому и среднему бизнесу там, где читают эту версию (см. «Читатель»), без чисел.",
    );
  } else if (topic.kind === "mistake") {
    lines.push(
      "",
      "Вид: частая ошибка в маркетинге. Как она выглядит у бизнеса, чем вредит, как исправить по шагам. Без статистики, процентов, сумм и годов — только практика.",
    );
  } else {
    lines.push(
      "",
      "Вид: практическое руководство по нише и каналу. Что в этой нише решает клиент, какой контент и какие предложения работают, какие ошибки частые, с чего начать на первой неделе. Без статистики, процентов, сумм и годов.",
    );
  }
  if (base) {
    lines.push(
      "",
      "Русская версия уже написана. Напиши узбекскую по ней: тот же смысл, те же факты и числа, столько же абзацев и советов, но живым узбекским языком, а не дословным переводом. Без кириллицы.",
      `Заголовок: ${base.title}`,
      `Описание: ${base.description}`,
      ...base.paragraphs.map((p, i) => `Абзац ${i + 1}: ${p}`),
      ...base.tips.map((t) => `Совет: ${t}`),
    );
  }
  if (notes.length) {
    lines.push(
      "",
      "Предыдущая попытка не прошла проверку:",
      ...notes.map((n) => `- ${n.text}`),
      "Напиши заново, исправив это.",
    );
  }
  return lines.join("\n");
}

const SYSTEM = `Ты пишешь короткие статьи о маркетинге для блога на devuz.studio — сайте веб-студии DevUz Studio из Ташкента, которая делает сайты и ведёт маркетинг: SMM, таргет, контекстная реклама Google и Яндекс, Telegram Ads, SEO.

Читатель — владелец или маркетолог малого и среднего бизнеса. Он пришёл из Google или Яндекса и хочет за три минуты понять одну вещь и что с ней делать. Где он живёт, зависит от языка версии:

- Русскую версию читают в России, Узбекистане, Казахстане и других странах СНГ. Пиши так, чтобы статья была верна в любой из них: не привязывай её к одной стране, городу, валюте или местному сервису, если запрос сам не называет место.
- Узбекскую версию читают в Узбекистане: там, где русская говорит общо, можно назвать привычное в Узбекистане.

Статья выходит на двух языках, и пишешь ты одну версию за раз — язык указан в задании. Русская пишется первой. Узбекская — по готовой русской: латиницей, литературным деловым языком, без кальки с русского и без кириллицы; пиши так, как ищут и говорят по-узбекски.

Что нельзя ни при каких условиях:

- Придумывать факты, числа, даты, проценты, суммы, исследования, цитаты, имена и компании. В разборе кейса — только факты из темы. В остальных статьях — без статистики вовсе.
- Обещать результат: «гарантированно», «в 10 раз больше заявок».
- Упоминать другие агентства и студии, ставить ссылки и адреса сайтов.
- Рекламировать студию в тексте: предложение студии страница покажет сама после статьи.

Статью сдаёшь инструментом article. Как устроена версия:

- title — заголовок до 90 знаков с ключевой фразой темы, по-человечески, без кликбейта.
- description — одно-два предложения для выдачи поисковика, 100–180 знаков.
- paragraphs — 4–6 абзацев по 2–4 предложения, всего 1200–2800 знаков. Без подзаголовков и списков внутри абзацев.
- tips — 3–5 коротких практических советов «что сделать у себя», по одному предложению.

Тон: от первого лица владельца студии («я»), конкретно, с лёгкой детской иронией и самоиронией. Начни с узнаваемого вопроса, покажи на примере, как исправить проблему. Не придумывай личный опыт и диалоги. Никогда не шути над клиентом. Без канцелярита и восклицательных знаков.`;

async function report(run: ArticleRun, body: string): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const text = run.errors.length ? `${body} Причина: ${run.errors.slice(0, 2).join("; ")}` : body;
  await db.from("shift_reports").insert({ shift: ARTICLE_SHIFT, body: text.slice(0, 2000) });
}
