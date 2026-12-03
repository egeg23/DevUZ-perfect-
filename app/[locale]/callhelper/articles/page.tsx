import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Container } from "@/components/ui/container";
import { CALLHELPER_ARTICLES, CALLHELPER_ARTICLES_COPY as T, CALLHELPER_ARTICLES_PATH, articlePath } from "@/content/callhelper-articles";
import { CALLHELPER_PAGE_PATH } from "@/content/callhelper-page";
import { isLocale } from "@/lib/i18n";
import { breadcrumbSchema, jsonLdGraph } from "@/lib/schema";
import { absoluteUrl, buildMetadata } from "@/lib/seo";

/** Статьи DevUz CallHelper списком: /ru/callhelper/articles. Только по-русски. */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "ru") return {};
  return buildMetadata({ locale, path: CALLHELPER_ARTICLES_PATH, title: T.metaTitle, description: T.metaDescription, alternates: { ru: CALLHELPER_ARTICLES_PATH } });
}

export default async function CallHelperArticlesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if (locale !== "ru") redirect(`/ru/${CALLHELPER_ARTICLES_PATH}`);

  const schema = jsonLdGraph(
    {
      "@type": "CollectionPage",
      name: T.h1,
      url: absoluteUrl(`ru/${CALLHELPER_ARTICLES_PATH}`),
      inLanguage: "ru",
      hasPart: CALLHELPER_ARTICLES.map((a) => ({ "@type": "Article", headline: a.h1, url: absoluteUrl(`ru/${articlePath(a.slug)}`), datePublished: a.date })),
    },
    breadcrumbSchema([
      { name: "DevUz CallHelper", path: `ru/${CALLHELPER_PAGE_PATH}` },
      { name: T.title, path: `ru/${CALLHELPER_ARTICLES_PATH}` },
    ]),
  );

  return (
    <div className="box-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: schema }} />
      <Container className="pb-24 pt-32 md:pt-40">
        <p className="font-mono text-[0.68rem] uppercase tracking-[0.3em] text-green">
          <Link href={`/ru/${CALLHELPER_PAGE_PATH}`} className="transition-colors hover:text-white">{"// "}DevUz CallHelper</Link>
        </p>
        <h1 className="mt-4 font-display text-[clamp(1.9rem,4.4vw,3.1rem)] font-extrabold leading-[1.05] tracking-tight text-white">{T.h1}</h1>
        <p className="mt-5 max-w-3xl text-[1.04rem] leading-relaxed text-white/80">{T.lead}</p>
        <ul className="mt-10 grid gap-5 md:grid-cols-2">
          {CALLHELPER_ARTICLES.map((a) => (
            <li key={a.slug}>
              <Link href={`/ru/${articlePath(a.slug)}`} className="group block h-full overflow-hidden rounded-2xl border border-line bg-surface/60 transition-colors hover:border-green/60">
                <Image src={a.cover.src} alt={a.cover.alt} width={a.cover.width} height={a.cover.height} sizes="(min-width: 768px) 560px, 100vw" className="block h-auto w-full" />
                <span className="block p-5">
                  <b className="block font-display text-[1.25rem] leading-snug text-white">{a.h1}</b>
                  <span className="mt-2 block text-[0.94rem] leading-relaxed text-white/70">{a.description}</span>
                  <span className="mt-4 inline-block font-mono text-[0.7rem] uppercase tracking-[0.2em] text-green">{T.read} →</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </div>
  );
}
