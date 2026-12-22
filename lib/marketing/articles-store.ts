import type { Locale } from "@/lib/i18n";
import { serviceClient } from "@/lib/supabase";
import type { MarketingTopicKind } from "@/content/marketing-topics";

/**
 * Статьи о маркетинге из базы (`marketing_articles`, миграция 0081).
 *
 * Пишутся на русском и узбекском, а с 15.12.2026 — ещё на английском и
 * польском (владелец: «Добавь»): у каждой версии свой запрос и свой регион
 * поиска — английская для США, Великобритании и Канады, польская для
 * Польши. Английская и польская есть не у каждой статьи: тема про Яндекс
 * или узбекский язык там не нужна никому (`foreignFits` в articles-run).
 * Какие версии у статьи есть — `locales`. На украинском и китайском блока
 * статей нет.
 *
 * База недоступна — пустой список, а не ошибка: страница «Маркетинг»
 * должна открываться и без статей.
 */

export const ARTICLE_LOCALES = ["ru", "uz", "en", "pl"] as const;
export type ArticleLocale = (typeof ARTICLE_LOCALES)[number];

/** Версии, которые пишутся не у каждой статьи, — по готовой русской. */
export const FOREIGN_ARTICLE_LOCALES = ["en", "pl"] as const;
export type ForeignArticleLocale = (typeof FOREIGN_ARTICLE_LOCALES)[number];

export function isArticleLocale(locale: Locale | string): locale is ArticleLocale {
  return (ARTICLE_LOCALES as readonly string[]).includes(locale);
}

export type ArticleText = {
  title: string;
  description: string;
  paragraphs: string[];
  tips: string[];
};

export type MarketingArticle = {
  slug: string;
  kind: MarketingTopicKind;
  topicKey: string;
  sourceUrl: string | null;
  publishedAt: string;
  text: ArticleText;
  /** На каких языках у статьи есть текст. */
  locales: ArticleLocale[];
};

/** Путь статьи без домена. */
export function articleHref(locale: ArticleLocale, slug?: string): string {
  return slug ? `/${locale}/marketing/articles/${slug}` : `/${locale}/marketing#articles`;
}

/**
 * Строка JSON — в значение. Дешёвая модель иногда кладёт вложенное поле
 * инструмента строкой: `"paragraphs": "[\"…\"]"` вместо массива.
 */
function unwrap(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (!/^[[{]/.test(text)) return value;
  try {
    return JSON.parse(text);
  } catch {
    return value;
  }
}

/** Массив строк; строка вместо массива — абзацы через пустую строку. */
const strings = (value: unknown): string[] => {
  const v = unwrap(value);
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string") return v.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  return [];
};

export function parseText(value: unknown): ArticleText | null {
  const raw = (unwrap(value) ?? {}) as Record<string, unknown>;
  if (typeof raw !== "object") return null;
  const text: ArticleText = {
    title: String(raw.title ?? "").trim(),
    description: String(raw.description ?? "").trim(),
    paragraphs: strings(raw.paragraphs),
    tips: strings(raw.tips),
  };
  return text.title && text.paragraphs.length ? text : null;
}

type Row = {
  slug: string;
  kind: MarketingTopicKind;
  topic_key: string;
  source_url: string | null;
  published_at: string;
  ru: unknown;
  uz: unknown;
  en?: unknown;
  pl?: unknown;
};

const COLUMNS = "slug, kind, topic_key, source_url, published_at, ru, uz, en, pl";

function toArticle(row: Row, locale: ArticleLocale): MarketingArticle | null {
  const text = parseText(row[locale]);
  if (!text) return null;
  return {
    slug: row.slug,
    kind: row.kind,
    topicKey: row.topic_key,
    sourceUrl: row.source_url,
    publishedAt: row.published_at,
    text,
    locales: ARTICLE_LOCALES.filter((l) => parseText(row[l]) !== null),
  };
}

/** Опубликованные статьи, свежие первыми. */
export async function listArticles(locale: ArticleLocale, limit = 500): Promise<MarketingArticle[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data, error } = await db
    .from("marketing_articles")
    .select(COLUMNS)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return (data as Row[]).map((row) => toArticle(row, locale)).filter((a): a is MarketingArticle => a !== null);
}

export async function articleBySlug(locale: ArticleLocale, slug: string): Promise<MarketingArticle | null> {
  if (!/^[a-z0-9-]{3,120}$/.test(slug)) return null;
  const db = serviceClient();
  if (!db) return null;
  const { data, error } = await db
    .from("marketing_articles")
    .select(COLUMNS)
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error || !data) return null;
  return toArticle(data as Row, locale);
}

/** Темы, по которым статья уже есть — и опубликованная, и снятая. */
export async function writtenTopics(): Promise<Set<string> | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data, error } = await db.from("marketing_articles").select("topic_key");
  if (error) return null;
  return new Set((data ?? []).map((row) => String(row.topic_key)));
}

export async function saveArticle(input: {
  topicKey: string;
  kind: MarketingTopicKind;
  slug: string;
  ru: ArticleText;
  uz: ArticleText;
  /** Английская и польская — если написались; нет — допишет досылка. */
  en?: ArticleText | null;
  pl?: ArticleText | null;
  sourceUrl: string | null;
  model: string;
  /** Что ответили Google Trends и Вордстат перед статьёй (миграция 0083). */
  research?: unknown;
}): Promise<string | null> {
  const db = serviceClient();
  if (!db) return "база недоступна";
  const { error } = await db.from("marketing_articles").insert({
    topic_key: input.topicKey,
    kind: input.kind,
    slug: input.slug,
    ru: input.ru,
    uz: input.uz,
    source_url: input.sourceUrl,
    model: input.model,
    research: input.research ?? null,
    ...(input.en ? { en: input.en } : {}),
    ...(input.pl ? { pl: input.pl } : {}),
  });
  return error ? error.message : null;
}

/**
 * Попытка английской или польской версии статьи: текст (или null — не
 * вышла), запрос, почему не вышла, и что ответили источники запросов.
 * Отметка времени — всегда: по ней досылка не берёт статью чаще раза в неделю.
 */
export async function saveForeignVersion(input: {
  slug: string;
  locale: ForeignArticleLocale;
  text: ArticleText | null;
  query: string | null;
  note: string | null;
  research?: unknown;
}): Promise<string | null> {
  const db = serviceClient();
  if (!db) return "база недоступна";
  const patch: Record<string, unknown> = {
    [`${input.locale}_tried_at`]: new Date().toISOString(),
    [`${input.locale}_query`]: input.query,
    [`${input.locale}_note`]: input.note ? input.note.slice(0, 1000) : null,
  };
  if (input.text) patch[input.locale] = input.text;
  if (input.research !== undefined) {
    const { data } = await db.from("marketing_articles").select("research").eq("slug", input.slug).maybeSingle();
    const old = data?.research && typeof data.research === "object" ? (data.research as Record<string, unknown>) : {};
    patch.research = { ...old, [input.locale]: input.research };
  }
  const { error } = await db.from("marketing_articles").update(patch).eq("slug", input.slug);
  return error ? error.message : null;
}

export type ForeignGap = {
  slug: string;
  topicKey: string;
  ru: ArticleText;
  missing: ForeignArticleLocale[];
};

/**
 * Опубликованные статьи без английской или польской версии, которую не
 * пробовали неделю: досылка берёт их понемногу, старые — после новых.
 */
export async function foreignGaps(now: Date, limit = 20): Promise<ForeignGap[]> {
  const db = serviceClient();
  if (!db) return [];
  const weekAgo = new Date(now.getTime() - 7 * 24 * 3600_000).toISOString();
  const { data, error } = await db
    .from("marketing_articles")
    .select("slug, topic_key, ru, en, pl, en_tried_at, pl_tried_at")
    .eq("status", "published")
    .or(`and(en.is.null,or(en_tried_at.is.null,en_tried_at.lt.${weekAgo})),and(pl.is.null,or(pl_tried_at.is.null,pl_tried_at.lt.${weekAgo}))`)
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  const gaps: ForeignGap[] = [];
  for (const row of data as Array<Record<string, unknown>>) {
    const ru = parseText(row.ru);
    if (!ru) continue;
    const missing = FOREIGN_ARTICLE_LOCALES.filter((l) => {
      if (parseText(row[l])) return false;
      const tried = row[`${l}_tried_at`];
      return !tried || String(tried) < weekAgo;
    });
    if (missing.length) gaps.push({ slug: String(row.slug), topicKey: String(row.topic_key), ru, missing });
  }
  return gaps;
}

/** Сколько попыток английской и польской версий было с этого момента. */
/** Отметки досылки, за которыми модели не было: в дневной лимит не идут. */
export const FOREIGN_SKIP_NOTES = ["тема только для СНГ", "темы нет в списке"] as const;

/**
 * Сколько старых статей досылка взяла в работу с `since`: только вышедшие до
 * `since` (новая статья пишет версии сама) и без отметок-пропусков.
 */
export async function foreignTriesSince(since: Date): Promise<number | null> {
  const db = serviceClient();
  if (!db) return null;
  const iso = since.toISOString();
  const { data, error } = await db
    .from("marketing_articles")
    .select("en_tried_at, pl_tried_at, en_note, pl_note")
    .lt("published_at", iso)
    .or(`en_tried_at.gte.${iso},pl_tried_at.gte.${iso}`)
    .limit(200);
  if (error) return null;
  return countForeignTries((data ?? []) as TriedRow[], since);
}

type TriedRow = { en_tried_at: string | null; pl_tried_at: string | null; en_note: string | null; pl_note: string | null };

export function countForeignTries(rows: TriedRow[], since: Date): number {
  const skip = new Set<string>(FOREIGN_SKIP_NOTES);
  const tried = (at: string | null, note: string | null) =>
    at !== null && new Date(at).getTime() >= since.getTime() && !(note && skip.has(note));
  return rows.filter((r) => tried(r.en_tried_at, r.en_note) || tried(r.pl_tried_at, r.pl_note)).length;
}
