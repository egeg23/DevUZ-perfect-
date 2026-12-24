import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ArticleBar, ArticleLead } from "@/components/article/lead";
import { BeforeAfter } from "@/components/cases/before-after";
import { PlayablePhone } from "@/components/cases/playable-phone";
import { CaseShots } from "@/components/cases/shots";
import { PrefillButton } from "@/components/chat/prefill-button";
import { CaseTeaser } from "@/components/sections/case-teaser";
import { ContactSection } from "@/components/sections/contact";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { caseBySlug, caseDate, cases, casesOnSite, type Case } from "@/content/cases";
import { getDictionary } from "@/content/dictionaries";
import { company } from "@/content/company";
import { MOCKUP_TERMS_PATH } from "@/content/mockup-terms";
import { caseTitle } from "@/lib/seo/case-title";
import { isLocale, locales, localeHref, t, type Locale } from "@/lib/i18n";
import { caseProtoHref } from "@/lib/proto/case-link";
import { breadcrumbSchema, caseSchema, jsonLdGraph } from "@/lib/schema";
import { buildMetadata } from "@/lib/seo";

export function generateStaticParams() {
  return locales.flatMap((locale) => cases.map((item) => ({ locale, slug: item.slug })));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const item = caseBySlug(slug);
  if (!isLocale(locale) || !item) return {};

  return buildMetadata({
    locale,
    path: `cases/${slug}`,
    title: caseTitle(item, locale),
    description: t(item.summary, locale),
  });
}

export default async function CasePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale: raw, slug } = await params;
  const item = caseBySlug(slug);
  // Локаль неизвестна — это действительно «страницы нет».
  if (!isLocale(raw)) notFound();
  if (!item) {
    // А вот несуществующий slug при живой локали — почти всегда
    // устаревшая ссылка на переименованный или снятый материал.
    // Ведём человека в раздел на его языке: notFound() здесь
    // отрисоваться не может — html и body рисует layout внутри
    // [locale], и Next подставляет вместо страницы собственную
    // английскую заглушку без языка и без шапки.
    redirect(localeHref(raw as Locale, "cases"));
  }
  const locale = raw as Locale;
  const dict = getDictionary(locale);

  const crumbs = (
    <nav aria-label="breadcrumb" className="font-mono text-[0.72rem] text-faint">
      <Link href={localeHref(locale, "cases")} className="hover:text-green">
        {dict.nav.cases}
      </Link>
      <span className="mx-2">/</span>
      <span className="text-muted">{item.name}</span>
    </nav>
  );

  // «Следующий» — в том же порядке, что и список (casesOnSite).
  const next = casesOnSite[(casesOnSite.findIndex((c) => c.slug === slug) + 1) % casesOnSite.length];

  // Ролик сцены — тот же, что играет на карточке: сначала человек видит
  // проект, а выбор «посмотреть вживую или хочу так же» — ниже.
  const teaser = item.prototype?.teaser ?? item.teaser;
  // Живой макет: прототип или витрина под паролем. Открытый (SamAuto) —
  // одной кнопкой, остальные — «Запросить прототип» у менеджера и «У меня
  // есть пароль» (владелец, 24.10.2026: «открывалась карточка проекта, а
  // потом уже выбор»).
  const live = item.prototype
    ? { open: Boolean(item.prototype.open), href: caseProtoHref(item.prototype) }
    : item.locked && item.url
      ? { open: false, href: item.url }
      : null;
  const askUrl = `${company.salesTelegramUrl}?text=${encodeURIComponent(dict.cases.protoRequestText.replace("{name}", item.name))}`;
  const button = "inline-flex items-center gap-2 rounded-xl bg-green px-5 py-3 font-semibold text-ink transition-colors hover:bg-white";

  return (
    <>
      <Container className={item.playable ? "pt-24" : "pt-36"}>
        {/* Кейс с игрой: телефон во весь рост окна сразу под шапкой, рядом с
            заголовком — играть можно без прокрутки (владелец, 09.10.2026:
            «размер айфона на экране страницы большой, не мельчи»). Поэтому и
            «хлебные крошки» здесь в колонке текста, а не над телефоном. */}
        {item.playable ? (
          <div className="grid items-center gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div>
              {crumbs}
              <span className="mt-8 inline-block rounded-md border border-line px-2.5 py-1 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-green">
                {t(item.category, locale)}
              </span>
              <h1 className="mt-5 text-[clamp(2.2rem,5.4vw,3.8rem)] font-extrabold leading-[1.04]">
                {item.name}
              </h1>
              <p className="mt-5 max-w-xl text-[1.12rem] leading-relaxed text-muted">
                {t(item.summary, locale)}
              </p>
              <p className="mt-5 max-w-xl text-[0.95rem] leading-relaxed text-muted">{dict.cases.playHint}</p>
              {/* Игра — тоже макет, который видят до договора: ссылка на условия
                  остаётся (владелец, 09.10.2026: «условия использования макетов
                  оставь»), а строку «Демо-проект студии…» перед ней убрали. */}
              <Link
                href={localeHref(locale, MOCKUP_TERMS_PATH)}
                className="mt-7 inline-block text-[0.85rem] text-faint underline decoration-line underline-offset-4 transition-colors hover:text-text"
              >
                {dict.footer.mockups}
              </Link>
            </div>
            <PlayablePhone
              src={`${item.playable.src}?lang=${locale}`}
              glow={GLOW[item.accent]}
              labels={{
                screen: `${item.name}: ${dict.cases.playScreen}`,
                restart: dict.cases.playRestart,
                open: dict.cases.playOpen,
                ctaTitle: dict.cases.playCtaTitle,
                ctaText: dict.cases.playCtaText,
                ctaButton: dict.cases.playCtaButton,
                close: dict.cases.playClose,
              }}
            />
          </div>
        ) : (
          <>
            {crumbs}
            <div className="mt-8 flex flex-wrap items-start gap-2">
              <span className="inline-block rounded-md border border-line px-2.5 py-1 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-green">
                {t(item.category, locale)}
              </span>
              {item.premium ? (
                <span className="inline-block rounded-md border border-[#e9c77f]/60 px-2.5 py-1 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-[#e9c77f]">
                  ★ {dict.cases.premiumBadge}
                </span>
              ) : null}
            </div>

            <h1 className="mt-5 text-[clamp(2.2rem,5.4vw,3.8rem)] font-extrabold leading-[1.04]">
              {item.name}
            </h1>
            <p className="mt-5 max-w-2xl text-[1.12rem] leading-relaxed text-muted">
              {t(item.summary, locale)}
            </p>
          </>
        )}

        {/* Витрина под паролем — не здесь: её ссылка ведёт на поле пароля,
            она в «Что дальше» как «У меня есть пароль». */}
        {item.url && !item.locked ? (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-7 inline-flex items-center gap-2 rounded-xl bg-green px-5 py-3 font-semibold text-ink transition-colors hover:bg-white"
          >
            {dict.cases.liveSite}
            {/* Адрес сайта на кнопке: куда она ведёт, видно до нажатия. */}
            <span className="font-mono text-[0.85em] opacity-70">{new URL(item.url).host.replace(/^www\./, "")}</span>
            <span aria-hidden="true">↗</span>
          </a>
        ) : null}

        {teaser ? (
          <div className="mt-10 overflow-hidden rounded-2xl border border-line bg-ink">
            <CaseTeaser
              src={`${teaser}-16.mp4`}
              poster={`${teaser.replace(/teaser$/, "poster")}-16.webp`}
              className="hidden aspect-video w-full object-cover sm:block"
            />
            <CaseTeaser
              src={`${teaser}-9.mp4`}
              poster={`${teaser.replace(/teaser$/, "poster")}-9.webp`}
              className="block aspect-[9/16] max-h-[78svh] w-full object-cover sm:hidden"
            />
          </div>
        ) : null}

        <div className="mt-12 grid gap-4 sm:grid-cols-3">
          {item.metrics.map((metric, i) => (
            <Reveal key={metric.value} delay={i * 70}>
              <div className="rounded-2xl border border-line bg-surface px-6 py-6">
                <p className="font-display text-3xl font-extrabold leading-none text-green">
                  {metric.value}
                </p>
                <p className="mt-3 text-[0.83rem] leading-snug text-muted">
                  {t(metric.label, locale)}
                </p>
              </div>
            </Reveal>
          ))}
        </div>

        {/* Было и стало — сразу под цифрами: это самый короткий ответ на
            вопрос «что вы сделали», и читать описание ради него не нужно. */}
        {item.compare ? (
          <section className="mt-14">
            <h2 className="text-2xl font-bold">{dict.cases.compareTitle}</h2>
            <p className="mt-3 max-w-2xl text-[0.95rem] leading-relaxed text-muted">{dict.cases.compareHint}</p>
            <div className="mt-6">
              <BeforeAfter
                slug={item.slug}
                parts={item.compare.parts.map((key) => ({ key, label: dict.cases.compareParts[key] }))}
                labels={{
                  before: dict.cases.compareBefore,
                  after: dict.cases.compareAfter,
                  desktop: dict.cases.compareDesktop,
                  mobile: dict.cases.compareMobile,
                  slider: dict.cases.compareSlider,
                  altBefore: dict.cases.compareAltBefore.replace("{name}", item.name),
                  altAfter: dict.cases.compareAltAfter.replace("{name}", item.name),
                }}
              />
            </div>
            <p className="mt-4 text-[0.8rem] leading-relaxed text-faint">
              {dict.cases.compareNote
                .replace("{date}", monthOf(item.compare.taken, locale))
                .replace("{site}", item.compare.site)}
            </p>
          </section>
        ) : null}

        {/* Снимки экранов макета: посмотреть, что сделано, не открывая его. */}
        {item.shots ? (
          <section className="mt-14">
            <h2 className="text-2xl font-bold">{dict.cases.shotsTitle}</h2>
            <p className="mt-3 max-w-2xl text-[0.95rem] leading-relaxed text-muted">{dict.cases.shotsHint}</p>
            <div className="mt-6">
              <CaseShots
                slug={item.slug}
                count={item.shots}
                alt={dict.cases.shotsAlt.replace("{name}", item.name)}
                labels={{ desktop: dict.cases.compareDesktop, mobile: dict.cases.compareMobile }}
              />
            </div>
          </section>
        ) : null}

        <section className="mt-14" aria-labelledby="case-next">
          <h2 id="case-next" className="text-2xl font-bold">{dict.cases.nextTitle}</h2>
          <div className={live ? "mt-6 grid gap-4 md:grid-cols-2" : "mt-6 grid gap-4"}>
            {live ? (
              <div className="flex flex-col rounded-2xl border border-line bg-surface p-6">
                <h3 className="text-[1.15rem] font-semibold">{dict.cases.protoCardTitle}</h3>
                <p className="mt-3 flex-1 text-[0.95rem] leading-relaxed text-muted">
                  {live.open ? dict.cases.protoCardOpen : dict.cases.protoCardText}
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
                  {live.open ? (
                    <a href={live.href} target="_blank" rel="noopener" className={button}>
                      {dict.cases.protoBadge}
                      <span aria-hidden="true">↗</span>
                    </a>
                  ) : (
                    <>
                      <a href={askUrl} target="_blank" rel="noopener noreferrer" className={button}>
                        {dict.cases.protoRequest}
                        <span aria-hidden="true">↗</span>
                      </a>
                      <a
                        href={live.href}
                        target="_blank"
                        rel="noopener"
                        className="text-[0.92rem] text-muted underline decoration-line underline-offset-4 transition-colors hover:text-green"
                      >
                        {dict.cases.protoHave}
                      </a>
                    </>
                  )}
                </div>
              </div>
            ) : null}
            <div className="flex flex-col rounded-2xl border border-green/30 bg-surface p-6">
              <h3 className="text-[1.15rem] font-semibold">{dict.cases.sameTitle}</h3>
              <p className="mt-3 flex-1 text-[0.95rem] leading-relaxed text-muted">{dict.cases.sameText}</p>
              <div className="mt-6">
                <PrefillButton
                  label={dict.cases.sameButton}
                  message={dict.cases.sameMessage.replace("{name}", item.name)}
                  className={button}
                />
              </div>
            </div>
          </div>
        </section>

        <div className="mt-6">
          <ArticleLead id="zayavka" locale={locale} article={item.name} kind="site" page="case" />
        </div>

        <div className="mt-14 grid gap-10 lg:grid-cols-[1.7fr_1fr]">
          <div>
            <h2 className="text-2xl font-bold">{dict.cases.challenge}</h2>
            <p className="mt-5 whitespace-pre-line text-[1rem] leading-[1.75] text-muted">
              {t(item.description, locale)}
            </p>
          </div>

          <aside className="h-fit rounded-2xl border border-line bg-surface p-6">
            <h2 className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-faint">
              {dict.cases.tech}
            </h2>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {item.tech.map((tech) => (
                <span
                  key={tech}
                  className="rounded-md border border-line px-2.5 py-1.5 font-mono text-[0.7rem] text-muted"
                >
                  {tech}
                </span>
              ))}
            </div>
            <p className="mt-6 border-t border-line pt-5 font-mono text-[0.72rem] text-faint">
              {dict.cases.date}: {caseDate(item, locale)}
            </p>
          </aside>
        </div>

        <div className="mt-16 border-t border-line pt-8">
          <Link
            href={localeHref(locale, `cases/${next.slug}`)}
            className="group inline-flex items-center gap-3 text-[1.05rem]"
          >
            <span className="text-faint">{dict.cta.readMore}:</span>
            <span className="font-semibold text-green">{next.name}</span>
            <span
              aria-hidden="true"
              className="transition-transform duration-300 group-hover:translate-x-1"
            >
              →
            </span>
          </Link>
        </div>
      </Container>

      <ContactSection locale={locale} dict={dict} />
      {/* У кейса с игрой полоса закрыла бы низ телефона, в котором играют. */}
      {item.playable ? null : <ArticleBar locale={locale} kind="site" />}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdGraph(
            caseSchema(item, locale),
            breadcrumbSchema([
              { name: dict.nav.cases, path: `${locale}/cases` },
              { name: item.name, path: `${locale}/cases/${slug}` },
            ]),
          ),
        }}
      />
    </>
  );
}

/** Подсветка за айфоном — оттенок карточки кейса, те же цвета, что в теме. */
const GLOW: Record<Case["accent"], string> = { green: "#22f0a0", blue: "#3b82f6", gold: "#e8b14c", violet: "#a78bfa" };

const MONTH_LOCALE: Record<Locale, string> = { ru: "ru-RU", en: "en-GB", uz: "uz-Latn-UZ", zh: "zh-CN", uk: "uk-UA", pl: "pl-PL" };

/**
 * «2026-09» → «сентябрь 2026» на языке страницы. Русское «г.» срезается:
 * за датой в подписи идёт точка, и вышло бы «2026 г..».
 */
function monthOf(taken: string, locale: Locale): string {
  const [year, month] = taken.split("-").map(Number);
  const date = new Date(Date.UTC(year, (month || 1) - 1, 15));
  return new Intl.DateTimeFormat(MONTH_LOCALE[locale], { month: "long", year: "numeric", timeZone: "UTC" })
    .format(date)
    .replace(/\s*г\.$/, "");
}
