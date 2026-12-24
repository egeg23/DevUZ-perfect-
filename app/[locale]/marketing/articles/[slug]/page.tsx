import { articleDiagram } from "@/content/article-diagrams";
import Image from "next/image";
import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ArticleBar, ArticleLead } from "@/components/article/lead";
import { Container } from "@/components/ui/container";
import { Fragment } from "react";
import { MARKETING_PATH, marketingCopy } from "@/content/marketing";
import { isLocale } from "@/lib/i18n";
import {
  articleBySlug,
  articleHref,
  isArticleLocale,
  listArticles,
} from "@/lib/marketing/articles-store";
import { breadcrumbSchema, jsonLdGraph } from "@/lib/schema";
import { absoluteUrl, buildMetadata } from "@/lib/seo";

/**
 * Статья о маркетинге: /{ru|uz|en|pl}/marketing/articles/{адрес}.
 *
 * На украинском и китайском статей нет, а английская и польская версии есть
 * не у каждой статьи — переключатель языка ведёт оттуда на страницу
 * «Маркетинг» этого языка, а не на 404.
 */
// officeFetch читает с no-store. При статической сборке без базы первая
// загрузка статьи падала с ошибкой Static to Dynamic. Кэш общий только в рамках запроса.
export const dynamic = "force-dynamic";
const readArticle = cache(articleBySlug);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale) || !isArticleLocale(locale)) return {};
  const article = await readArticle(locale, slug);
  if (!article) return {};

  const path = `${MARKETING_PATH}/articles/${slug}`;
  const diagram = articleDiagram(locale, slug);
  return buildMetadata({
    ogImage: diagram && absoluteUrl(diagram.src),
    ogImageAlt: diagram?.alt,
    locale,
    path,
    title: `${article.text.title} — DevUz Studio`,
    description: article.text.description,
    // Связка — только языки, на которых эта статья правда есть.
    alternates: Object.fromEntries(article.locales.map((l) => [l, path])),
  });
}

function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

export default async function MarketingArticlePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale: raw, slug } = await params;
  if (isLocale(raw) && !isArticleLocale(raw)) redirect(`/${raw}/${MARKETING_PATH}`);
  if (!isLocale(raw) || !isArticleLocale(raw)) notFound();
  const locale = raw;
  const article = await readArticle(locale, slug);
  if (!article) {
    // Статья есть, но не на этом языке (английской и польской нет у тем
    // только для СНГ) — на «Маркетинг» этого языка.
    if (locale !== "ru" && (await readArticle("ru", slug))) redirect(`/${locale}/${MARKETING_PATH}`);
    notFound();
  }

  const diagram = articleDiagram(locale, slug);
  const copy = marketingCopy[locale];
  const others = (await listArticles(locale, 7)).filter((a) => a.slug !== article.slug).slice(0, 6);
  const url = absoluteUrl(articleHref(locale, article.slug));

  return (
    <Container className="pb-24 pt-36">
      <nav aria-label="breadcrumb" className="font-mono text-[0.7rem] uppercase tracking-[0.2em] text-faint">
        <Link href={`/${locale}`} className="transition-colors hover:text-green">
          {copy.home}
        </Link>
        {" / "}
        <Link href={`/${locale}/${MARKETING_PATH}`} className="transition-colors hover:text-green">
          {copy.kicker}
        </Link>
      </nav>

      <article className="mt-8 max-w-3xl">
        <h1 className="text-[clamp(2rem,4.4vw,3rem)] font-bold leading-[1.1]">{article.text.title}</h1>
        <p className="mt-4 font-mono text-[0.72rem] text-faint">
          <time dateTime={article.publishedAt}>{day(article.publishedAt)}</time>
        </p>

        {diagram && (
          <Image unoptimized loading="eager" src={diagram.src} alt={diagram.alt} width={1200} height={630}
            className="mt-7 h-auto w-full rounded-2xl" />
        )}

        <div className="mt-8 space-y-5 text-[1.05rem] leading-relaxed text-muted">
          {article.text.paragraphs.map((paragraph, index) => (
            <Fragment key={paragraph}>
              <p>{paragraph}</p>
              {index === 1 ? <ArticleLead locale={locale} article={article.text.title} kind="site" /> : null}
            </Fragment>
          ))}
        </div>

        {article.text.tips.length ? (
          <section className="mt-10 rounded-2xl border border-line bg-surface px-6 py-5">
            <h2 className="font-mono text-[0.7rem] uppercase tracking-[0.25em] text-green">{copy.tipsTitle}</h2>
            <ul className="mt-4 space-y-2.5">
              {article.text.tips.map((tip) => (
                <li key={tip} className="flex gap-2.5 text-[0.95rem] leading-snug text-muted">
                  <span aria-hidden="true" className="mt-0.5 shrink-0 text-green">
                    ✓
                  </span>
                  {tip}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {article.sourceUrl ? (
          <p className="mt-6 text-[0.8rem] text-faint">
            {copy.sourceLabel}:{" "}
            <a
              href={article.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="underline underline-offset-4 transition-colors hover:text-green"
            >
              Wikipedia
            </a>
          </p>
        ) : null}
      </article>

      <section className="mt-12 max-w-3xl rounded-2xl border border-green/30 bg-green/5 px-6 py-6">
        <p className="inline-block rounded-full border border-green/40 px-3 py-1 font-mono text-[0.62rem] uppercase tracking-[0.2em] text-green">
          {copy.utp.badge}
        </p>
        <h2 className="mt-4 text-[1.3rem] font-semibold leading-snug">{copy.articleCtaTitle}</h2>
        <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">{copy.utp.title}. {copy.articleCtaText}</p>
        <Link
          href={`/${locale}/${MARKETING_PATH}#calculator`}
          className="mt-5 inline-block rounded-xl bg-green px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-white"
        >
          {copy.articleCtaButton}
        </Link>
      </section>

      <div className="mt-8 max-w-3xl">
        <ArticleLead id="zayavka" locale={locale} article={article.text.title} kind="site" />
      </div>
      <ArticleBar locale={locale} kind="site" />

      {others.length ? (
        <section className="mt-14 max-w-3xl">
          <h2 className="font-mono text-[0.7rem] uppercase tracking-[0.25em] text-faint">{copy.articlesTitle}</h2>
          <ul className="mt-4 flex flex-col gap-2">
            {others.map((other) => (
              <li key={other.slug}>
                <Link href={articleHref(locale, other.slug)} className="text-sm text-muted transition-colors hover:text-green">
                  {other.text.title}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href={articleHref(locale)}
            className="mt-5 inline-block text-sm text-green underline underline-offset-4 transition-colors hover:text-white"
          >
            {copy.allArticles}
          </Link>
        </section>
      ) : null}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdGraph(
            {
              "@type": "Article",
              headline: article.text.title,
              description: article.text.description,
              ...(diagram && { image: absoluteUrl(diagram.src) }),
              datePublished: article.publishedAt,
              inLanguage: locale,
              author: { "@id": absoluteUrl("#organization") },
              publisher: { "@id": absoluteUrl("#organization") },
              mainEntityOfPage: url,
              ...(article.sourceUrl ? { citation: article.sourceUrl } : {}),
            },
            breadcrumbSchema([
              { name: copy.home, path: locale },
              { name: copy.kicker, path: `${locale}/${MARKETING_PATH}` },
              { name: article.text.title, path: articleHref(locale, article.slug) },
            ]),
          ),
        }}
      />
    </Container>
  );
}
