import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ProductInquiry } from "@/components/products/product-inquiry";
import { ContactSection } from "@/components/sections/contact";
import { OrderForm } from "@/components/products/order-form";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { getDictionary } from "@/content/dictionaries";
import { fromPrice } from "@/lib/calculator";
import { OFFER_RETURNS_ANCHOR, productTerms } from "@/content/product-terms";
import { productBySlug, products } from "@/content/products";
import { isLocale, locales, localeHref, t, tList, type Locale } from "@/lib/i18n";
import { breadcrumbSchema, jsonLdGraph, productCovers, productSchema } from "@/lib/schema";
import { absoluteUrl, buildMetadata } from "@/lib/seo";

export function generateStaticParams() {
  return locales.flatMap((locale) =>
    products.map((product) => ({ locale, slug: product.slug })),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = productBySlug(slug);
  if (!isLocale(locale) || !product) return {};

  return buildMetadata({
    locale,
    path: `products/${slug}`,
    title: t(product.seoTitle, locale),
    description: t(product.seoDescription, locale),
    // Превью ссылки — снимок продукта или его обложка, а не общая картинка студии.
    ogImage: absoluteUrl((product.shots?.[0]?.src ?? productCovers(product.slug)[0].src).replace(/^\//, "")),
  });
}

function money(n: number): string {
  return `$${n.toLocaleString("en-US")}`;
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale: raw, slug } = await params;
  const product = productBySlug(slug);
  if (!isLocale(raw)) notFound();
  // Несуществующий slug при живой локали — почти всегда устаревшая ссылка.
  // Ведём в раздел на языке посетителя, как это сделано у услуг и кейсов.
  if (!product) redirect(localeHref(raw as Locale, "products"));

  const locale = raw as Locale;
  const dict = getDictionary(locale);
  const p = dict.products;
  const terms = productTerms[locale];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdGraph(
            productSchema(product, locale),
            breadcrumbSchema([
              { name: p.title, path: `${locale}/products` },
              { name: t(product.title, locale), path: `${locale}/products/${slug}` },
            ]),
          ),
        }}
      />

      <Container className="pb-24 pt-36">
        <Link
          href={localeHref(locale, "products")}
          className="font-mono text-sm text-muted transition-colors hover:text-white"
        >
          ← {p.back}
        </Link>

        <h1 className="mt-8 max-w-3xl text-[clamp(2rem,6vw,3.25rem)] font-bold leading-[1.1]">
          {t(product.title, locale)}
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-muted">{t(product.tagline, locale)}</p>

        <div className="mt-10 flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <span className="font-mono text-4xl font-bold text-green">
            {product.priceToUsd
              ? `${money(product.priceUsd)} – ${money(product.priceToUsd)}`
              : fromPrice(money(product.priceUsd), locale)}
          </span>
          <span className="text-muted">{p.price}</span>
        </div>

        <p className="mt-10 max-w-3xl text-lg">{t(product.description, locale)}</p>

        {/* Сравнение с разработкой с нуля — главный довод покупки, поэтому
            стоит выше подробностей, а не в подвале страницы. */}
        <Reveal>
          <p className="mt-10 max-w-3xl rounded-2xl border border-green/25 bg-green/5 px-6 py-5">
            {t(product.savings, locale)}
          </p>
        </Reveal>

        {/* Снимки идут сразу после довода о цене и выше подробностей:
            «как это выглядит» — первый вопрос к исходному коду за
            пятнадцать тысяч, и ответ на него не должен лежать под тремя
            экранами списков.

            Они же стоят в разметке товара. Картинка, объявленная
            поисковику, но не показанная человеку, — это разметка,
            разошедшаяся со страницей. */}
        {product.shots?.length ? (
          <Section title={p.looks}>
            <div className="flex flex-col gap-8">
              {product.shots.map((shot) => (
                <Reveal key={shot.src}>
                  <figure>
                    <Image
                      src={shot.src}
                      alt={t(shot.caption, locale)}
                      width={shot.width}
                      height={shot.height}
                      className="w-full rounded-2xl border border-white/10"
                      sizes="(min-width: 1024px) 60rem, 100vw"
                    />
                    <figcaption className="mt-3 text-sm text-muted">
                      {t(shot.caption, locale)}
                    </figcaption>
                  </figure>
                </Reveal>
              ))}
            </div>
          </Section>
        ) : (
          // Живого экземпляра нет — обложка состава, та же, что в разметке
          // товара (`productCovers`): картинка, объявленная поисковику, стоит
          // и перед человеком.
          <Reveal>
            <Image
              src={productCovers(product.slug)[0].src}
              alt={t(product.title, locale)}
              width={1200}
              height={675}
              className="mt-12 w-full max-w-4xl rounded-2xl border border-white/10"
              sizes="(min-width: 1024px) 56rem, 100vw"
            />
          </Reveal>
        )}

        <Section title={p.included}>
          <div className="grid gap-6 md:grid-cols-2">
            {product.blocks.map((block, i) => (
              <Reveal key={i} delay={i * 60}>
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                  <h3 className="font-bold">{t(block.title, locale)}</h3>
                  <ul className="mt-4 flex flex-col gap-2 text-sm text-muted">
                    {tList(block.items, locale).map((item, j) => (
                      <li key={j} className="flex gap-2.5">
                        <span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-green" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>
        </Section>

        <Section title={p.tech}>
          <ul className="flex flex-wrap gap-2">
            {product.tech.map((tech) => (
              <li
                key={tech}
                className="rounded-lg border border-white/12 px-3 py-1.5 font-mono text-sm text-muted"
              >
                {tech}
              </li>
            ))}
          </ul>
        </Section>

        {product.monetization && (
          <Section title={p.monetization}>
            <Bullets items={tList(product.monetization, locale)} />
          </Section>
        )}

        {product.rebuild && (
          <Section title={p.rebuild}>
            <Bullets items={tList(product.rebuild, locale)} />
          </Section>
        )}

        <Section title={p.readiness}>
          <p className="max-w-3xl text-muted">{t(product.readiness, locale)}</p>
        </Section>

        <Section title={p.buyerProvides}>
          <Bullets items={tList(product.buyerProvides, locale)} />
        </Section>

        {/* Доставка и возврат: то же, что в оферте и в разметке товара
            (content/product-terms.ts, lib/schema.ts). */}
        <section id="terms" className="mt-16 scroll-mt-28">
          <h2 className="text-2xl font-bold">{terms.title}</h2>
          <div className="mt-6 grid max-w-4xl gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface px-5 py-5">
              <h3 className="font-semibold">{terms.deliveryTitle}</h3>
              <p className="mt-3 leading-relaxed text-muted">{terms.delivery}</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface px-5 py-5">
              <h3 className="font-semibold">{terms.returnsTitle}</h3>
              <ul className="mt-3 flex flex-col gap-3">
                {terms.returns.map((item) => (
                  <li key={item} className="flex gap-3 leading-relaxed text-muted">
                    <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-green" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="mt-4 text-sm">
            <Link
              href={`${localeHref(locale, "offer")}#${OFFER_RETURNS_ANCHOR}`}
              className="text-muted underline underline-offset-2 hover:text-text"
            >
              {terms.link}
            </Link>
          </p>
        </section>

        <div className="mt-14">
          <ProductInquiry
            label={p.buy}
            product={t(product.title, locale)}
            price={
              product.priceToUsd
                ? `${money(product.priceUsd)} – ${money(product.priceToUsd)}`
                : fromPrice(money(product.priceUsd), locale)
            }
          />
        </div>

        <p className="mt-8 max-w-2xl text-sm text-muted">{p.note}</p>

        <OrderForm productSlug={product.slug} locale={locale} />
      </Container>

      <ContactSection dict={dict} locale={locale} />
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-16">
      <h2 className="text-2xl font-bold">{title}</h2>
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="flex max-w-3xl flex-col gap-3">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3 text-muted">
          <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-green" />
          {item}
        </li>
      ))}
    </ul>
  );
}
