import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ArticleBlocks, inline, plain } from "@/components/callhelper/article";
import { Container } from "@/components/ui/container";
import {
  CALLHELPER_ARTICLES,
  CALLHELPER_ARTICLES_COPY as T,
  CALLHELPER_ARTICLES_PATH,
  articleBySlug,
  articleImages,
  articlePath,
  fillArticle,
} from "@/content/callhelper-articles";
import { CALLHELPER_PAGE_PATH } from "@/content/callhelper-page";
import { company } from "@/content/company";
import { isLocale } from "@/lib/i18n";
import { breadcrumbSchema, faqSchema, jsonLdGraph } from "@/lib/schema";
import { absoluteUrl, buildMetadata } from "@/lib/seo";

/**
 * Статья DevUz CallHelper: /ru/callhelper/articles/<адрес>. Только по-русски,
 * как сам продукт. Тексты и запросы — content/callhelper-articles.ts.
 */
// Строка призыва до запуска и после разная (fillArticle): страница обновляется сама.
export const revalidate = 3600;

export function generateStaticParams() {
  return CALLHELPER_ARTICLES.map((a) => ({ locale: "ru", slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const article = articleBySlug(slug);
  if (locale !== "ru" || !article) return {};
  const path = articlePath(article.slug);
  const base = buildMetadata({ locale, path, title: article.title, description: article.description, alternates: { ru: path } });
  const image = { url: absoluteUrl(article.cover.src.slice(1)), width: article.cover.width, height: article.cover.height, alt: article.cover.alt };
  return {
    ...base,
    openGraph: { ...base.openGraph, type: "article", publishedTime: article.date, modifiedTime: article.updated, images: [image] },
    twitter: { ...base.twitter, card: "summary_large_image", images: [image.url] },
  };
}

function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

export default async function CallHelperArticlePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const found = articleBySlug(slug);
  if (!found) notFound();
  if (locale !== "ru") redirect(`/ru/${articlePath(found.slug)}`);
  const article = fillArticle(found);
  const url = absoluteUrl(`ru/${articlePath(article.slug)}`);
  const others = CALLHELPER_ARTICLES.filter((a) => a.slug !== article.slug);
  // Картинки для поиска по картинкам: у каждой прямой адрес файла, подпись и
  // размер. Иллюстрации — наши, снимки экрана — демо-данные (так и подписаны).
  const owner = { "@type": "Organization", name: company.name, url: absoluteUrl("ru") };
  const images = articleImages(article).map((img) => ({
    "@type": "ImageObject",
    "@id": `${absoluteUrl(img.src.slice(1))}#image`,
    url: absoluteUrl(img.src.slice(1)),
    contentUrl: absoluteUrl(img.src.slice(1)),
    name: img.alt,
    caption: img.caption,
    description: img.alt,
    width: img.width,
    height: img.height,
    inLanguage: "ru",
    representativeOfPage: img.src === article.cover.src,
    creator: owner,
    creditText: company.name,
    copyrightNotice: company.name,
  }));

  const schema = jsonLdGraph(
    {
      "@type": "Article",
      "@id": `${url}#article`,
      headline: article.h1,
      description: article.description,
      image: images,
      thumbnailUrl: absoluteUrl(article.cover.src.slice(1)),
      datePublished: article.date,
      dateModified: article.updated,
      inLanguage: "ru",
      mainEntityOfPage: url,
      author: { "@type": "Organization", name: company.name, url: absoluteUrl("ru") },
      publisher: { "@type": "Organization", name: company.name, url: absoluteUrl("ru") },
      about: article.queries.map((q) => q.phrase),
    },
    faqSchema(article.faq.map((f) => ({ q: f.q, a: plain(f.a) }))),
    breadcrumbSchema([
      { name: "DevUz CallHelper", path: `ru/${CALLHELPER_PAGE_PATH}` },
      { name: T.title, path: `ru/${CALLHELPER_ARTICLES_PATH}` },
      { name: article.h1, path: `ru/${articlePath(article.slug)}` },
    ]),
  );

  return (
    <div className="box-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: schema }} />
      <Container className="pb-24 pt-32 md:pt-40">
        <nav aria-label="breadcrumb" className="font-mono text-[0.68rem] uppercase tracking-[0.2em] text-white/50">
          <Link href={`/ru/${CALLHELPER_PAGE_PATH}`} className="transition-colors hover:text-green">DevUz CallHelper</Link>
          {" / "}
          <Link href={`/ru/${CALLHELPER_ARTICLES_PATH}`} className="transition-colors hover:text-green">{T.title}</Link>
        </nav>

        <article className="mt-7 max-w-3xl">
          <h1 className="font-display text-[clamp(1.9rem,4.4vw,3rem)] font-extrabold leading-[1.08] tracking-tight text-white">{article.h1}</h1>
          <p className="mt-4 font-mono text-[0.72rem] text-white/50">
            <time dateTime={article.date}>{day(article.date)}</time>
            {" · "}
            {article.minutes} {T.minutes}
          </p>
          <p className="mt-6 text-[1.12rem] leading-relaxed text-white/85">{inline(article.lead)}</p>

          <figure className="mt-8 overflow-hidden rounded-2xl border border-line">
            <Image src={article.cover.src} alt={article.cover.alt} width={article.cover.width} height={article.cover.height} priority unoptimized className="block h-auto w-full" />
            <figcaption className="border-t border-line px-4 py-2.5 text-[0.82rem] leading-relaxed text-white/55">{article.cover.alt}</figcaption>
          </figure>

          <nav aria-label={T.toc} className="mt-8 rounded-2xl border border-line bg-surface/60 p-5">
            <b className="font-mono text-[0.68rem] uppercase tracking-[0.25em] text-green">{T.toc}</b>
            <ol className="mt-3 grid gap-1.5">
              {article.blocks.map((b) =>
                b.kind === "h2" && b.id ? (
                  <li key={b.id}>
                    <a href={`#${b.id}`} className="text-[0.96rem] text-white/75 underline decoration-white/20 underline-offset-4 transition-colors hover:text-green">{b.text}</a>
                  </li>
                ) : null,
              )}
              <li>
                <a href="#faq" className="text-[0.96rem] text-white/75 underline decoration-white/20 underline-offset-4 transition-colors hover:text-green">{T.faq}</a>
              </li>
            </ol>
          </nav>

          <ArticleBlocks blocks={article.blocks} labels={{ before: T.before, after: T.after }} />

          <h2 id="faq" className="mt-12 scroll-mt-28 font-display text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold leading-tight text-white">{T.faq}</h2>
          <div className="mt-5 grid gap-3">
            {article.faq.map((f) => (
              <details key={f.q} className="group rounded-2xl border border-line bg-surface/60 px-5 py-4">
                <summary className="cursor-pointer list-none text-[1.02rem] font-semibold text-white marker:hidden">{f.q}</summary>
                <p className="mt-3 text-[0.98rem] leading-relaxed text-white/75">{inline(f.a)}</p>
              </details>
            ))}
          </div>

          <section className="mt-12 rounded-2xl border border-green/40 bg-green/[0.06] p-6">
            <h2 className="font-display text-[1.35rem] font-bold leading-snug text-white">{T.cta.title}</h2>
            <p className="mt-3 text-[0.98rem] leading-relaxed text-white/80">{article.ctaLead}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href={`/ru/${CALLHELPER_PAGE_PATH}#start`} className="box-cta inline-flex items-center rounded-full px-6 py-3 text-[0.95rem] font-semibold text-ink">{T.cta.primary}</Link>
              <Link href={`/ru/${CALLHELPER_PAGE_PATH}`} className="inline-flex items-center rounded-full border border-line px-6 py-3 text-[0.95rem] font-semibold text-white transition-colors hover:border-green">{T.cta.secondary}</Link>
            </div>
          </section>

          <details className="mt-8 rounded-2xl border border-line px-5 py-4">
            <summary className="cursor-pointer list-none text-[0.9rem] text-white/60">{T.queries.title}</summary>
            <p className="mt-3 text-[0.86rem] leading-relaxed text-white/55">{T.queries.note}</p>
            <ul className="mt-3 grid gap-1 text-[0.86rem] text-white/60">
              {article.queries.map((q) => (
                <li key={q.phrase}>
                  «{q.phrase}»: {q.yandex !== null ? `${T.queries.yandex} ${q.yandex.toLocaleString("ru-RU")}` : ""}
                  {q.yandex !== null && q.google !== null ? ", " : ""}
                  {q.google !== null ? `${T.queries.google} ${q.google.toLocaleString("ru-RU")}` : ""}
                </li>
              ))}
            </ul>
          </details>
        </article>

        {others.length ? (
          <section className="mt-14 max-w-3xl">
            <h2 className="font-mono text-[0.68rem] uppercase tracking-[0.25em] text-green">{T.more}</h2>
            <ul className="mt-4 grid gap-3">
              {others.map((a) => (
                <li key={a.slug}>
                  <Link href={`/ru/${articlePath(a.slug)}`} className="block rounded-2xl border border-line bg-surface/60 p-5 transition-colors hover:border-green/60">
                    <b className="text-[1.05rem] text-white">{a.h1}</b>
                    <span className="mt-1.5 block text-[0.92rem] leading-relaxed text-white/65">{a.description}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </Container>
    </div>
  );
}
