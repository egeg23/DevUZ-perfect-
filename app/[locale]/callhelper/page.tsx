import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CallHelperSignup } from "@/components/callhelper/signup";
import { Container } from "@/components/ui/container";
import { company } from "@/content/company";
import { CALLHELPER_ANCHOR, CALLHELPER_COPY as C } from "@/content/callhelper";
import { CALLHELPER_API_PATH } from "@/content/callhelper-api";
import { CALLHELPER_EXT_PATH, CALLHELPER_EXT_STORE } from "@/content/callhelper-extension";
import { CALLHELPER_CABINET_PATH, CALLHELPER_OFFER_PATH, CALLHELPER_PAGE as P, CALLHELPER_PAGE_PATH } from "@/content/callhelper-page";
import { CALLHELPER_DPA_LINK, dpaHref } from "@/content/callhelper-dpa";
import { CALLHELPER_PRIVACY_PATH } from "@/content/callhelper-privacy";
import { CALLHELPER_PAY_ON, CALLHELPER_SHOP_PATH } from "@/lib/callhelper/billing";
import { NICHE_GROUPS, NICHES } from "@/lib/callhelper/niches";
import { signupOpen } from "@/lib/callhelper/signup-store";
import { CALLHELPER_TARIFFS, packsText, CALLHELPER_TRIAL, CALLHELPER_LAUNCH_AT, CALLHELPER_LAUNCH_HOUR, CALLHELPER_WOW, launchText } from "@/lib/callhelper/tariffs";
import { LaunchCountdown } from "@/components/callhelper/launch-countdown";
import { isLocale } from "@/lib/i18n";
import { faqSchema, jsonLdGraph } from "@/lib/schema";
import { buildMetadata } from "@/lib/seo";
import { CALLHELPER_ARTICLES, CALLHELPER_ARTICLES_COPY as A, CALLHELPER_ARTICLES_PATH, articlePath } from "@/content/callhelper-articles";

export const dynamic = "force-dynamic";

/**
 * Страница продукта DevUz CallHelper (владелец, 26.11.2026: «Делай пока все
 * остальное»): что это, как работает, тарифы, данные, вопросы и
 * регистрация с пробным периодом. Регистрацию открывает владелец в разделе
 * CallHelper; пока закрыта, страница ведёт в лист ожидания на главной.
 * Только по-русски, как сам продукт.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "ru") return {};
  return buildMetadata({ locale, path: CALLHELPER_PAGE_PATH, title: P.metaTitle, description: P.metaDescription, alternates: { ru: CALLHELPER_PAGE_PATH } });
}

const rub = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;
const h2 = "font-display text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold text-white";
const card = "rounded-2xl border border-line bg-surface/60 p-5";

export default async function CallHelperProductPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if (locale !== "ru") redirect(`/ru/${CALLHELPER_PAGE_PATH}`);
  const open = await signupOpen();
  const offerHref = `/ru/${CALLHELPER_OFFER_PATH}`;

  return (
    <div className="box-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdGraph(faqSchema(P.faq.items.map((f) => ({ q: f.q, a: f.a })))) }} />
      <section className="border-b border-line">
        <Container className="pb-14 pt-32 md:pt-40">
          <p className="font-mono text-[0.68rem] uppercase tracking-[0.3em] text-green">{"// "}DevUz CallHelper</p>
          <h1 className="mt-4 font-display text-[clamp(2rem,5vw,3.6rem)] font-extrabold leading-[1.03] tracking-tight text-white">{P.h1}</h1>
          <p className="mt-3 text-[clamp(1.05rem,2vw,1.35rem)] text-white/85">{P.sub}</p>
          <p className="mt-5 max-w-3xl text-[1.02rem] leading-relaxed text-white/75">{C.lead}</p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a href="#start" className="box-cta inline-flex items-center rounded-full px-6 py-3 text-[0.95rem] font-semibold text-ink">
              {open ? P.signup.title : "Лист ожидания"}
            </a>
            <Link href={`/ru/${CALLHELPER_EXT_PATH}`} className="inline-flex items-center rounded-full border border-white/20 px-6 py-3 text-[0.95rem] font-semibold text-white hover:border-white/50">
              Как поставить расширение
            </Link>
            {CALLHELPER_EXT_STORE ? (
              <a href={CALLHELPER_EXT_STORE} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full border border-white/20 px-6 py-3 text-[0.95rem] font-semibold text-white hover:border-white/50">
                Установить из Chrome Web Store
              </a>
            ) : null}
          </div>
          <p className="mt-4 text-[0.85rem] text-white/55">
            Пробный период: {CALLHELPER_TRIAL.days} дня и {CALLHELPER_TRIAL.minutes} минут разговора. {C.privacy}
          </p>
        </Container>
      </section>

      <Container className="grid gap-16 py-14">
        <section>
          <h2 className={h2}>{P.how.title}</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-2">
            {P.how.items.map((s, i) => (
              <li key={s.t} className={`${card} flex gap-4`}>
                <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full border border-green/50 font-mono text-[0.85rem] text-green">{i + 1}</span>
                <span>
                  <b className="text-white">{s.t}</b>
                  <span className="mt-1 block text-[0.92rem] leading-relaxed text-white/75">{s.d}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section id="steps" className="scroll-mt-28">
          <h2 className={h2}>{P.shots.opTitle}</h2>
          <p className="mt-3 text-[0.86rem] text-white/50">{P.shots.note}</p>
          <ol className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {P.shots.op.map((s, i) => (
              <li key={s.img} className="grid content-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/callhelper/how/${s.img}.webp`}
                  alt={s.t}
                  width={840}
                  height={1440}
                  loading="lazy"
                  decoding="async"
                  className="w-full rounded-2xl border border-line"
                />
                <p className="text-white">
                  <span className="mr-2 font-mono text-green">{i + 1}.</span>
                  <b>{s.t}</b>
                </p>
                <p className="text-[0.9rem] leading-relaxed text-white/70">{s.d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="leader" className="scroll-mt-28">
          <h2 className={h2}>{P.shots.leadTitle}</h2>
          <p className="mt-4 max-w-3xl text-[1rem] leading-relaxed text-white/80">{P.shots.leadLead}</p>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            {P.shots.lead.map((s) => (
              <figure key={s.img} className="grid content-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/callhelper/how/${s.img}.webp`}
                  alt={s.t}
                  width={1600}
                  height={1075}
                  loading="lazy"
                  decoding="async"
                  className="w-full rounded-2xl border border-line"
                />
                <figcaption>
                  <b className="text-white">{s.t}</b>
                  <span className="mt-1 block text-[0.9rem] leading-relaxed text-white/70">{s.d}</span>
                </figcaption>
              </figure>
            ))}
          </div>
          <p className="mt-4 text-[0.86rem] text-white/50">{P.shots.note}</p>
        </section>

        <section className="grid gap-8 lg:grid-cols-2">
          <div>
            <h2 className={h2}>{P.rules.title}</h2>
            <ul className="mt-5 grid gap-2.5">
              {P.rules.items.map((x) => (
                <li key={x} className="flex gap-3 text-[0.98rem] leading-relaxed text-white/80">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-green" />
                  {x}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[0.9rem] leading-relaxed text-white/60">{P.rules.note}</p>
          </div>
          <div>
            <h2 className={h2}>{P.fits.title}</h2>
            <p className="mt-5 text-[0.98rem] leading-relaxed text-white/80">{P.fits.lead}</p>
            <p className="mt-3 text-[0.98rem] leading-relaxed text-white/80">{P.fits.shift}</p>
            <p className="mt-5 text-[0.82rem] uppercase tracking-[0.18em] text-white/45">Кому подходит</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {C.who.map((w) => (
                <li key={w} className="rounded-full border border-line px-3 py-1.5 text-[0.85rem] text-white/75">
                  {w}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section>
          <h2 className={h2}>{P.niches.title}</h2>
          <p className="mt-4 max-w-3xl text-[1rem] leading-relaxed text-white/80">{P.niches.lead}</p>
          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Object.entries(NICHE_GROUPS).map(([group, label]) => (
              <div key={group} className="rounded-2xl border border-line bg-surface/60 p-5">
                <p className="text-[0.82rem] uppercase tracking-[0.18em] text-green">{label}</p>
                <ul className="mt-3 grid gap-1.5 text-[0.92rem] text-white/80">
                  {NICHES.filter((n) => n.group === group).map((n) => (
                    <li key={n.key}>{n.name}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <h3 className="mt-8 font-display text-[1.25rem] font-bold text-white">{P.niches.modesTitle}</h3>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {P.niches.modes.map((m) => (
              <div key={m.t} className="rounded-2xl border border-line bg-surface/60 p-5">
                <p className="font-semibold text-white">{m.t}</p>
                <p className="mt-2 text-[0.92rem] leading-relaxed text-white/70">{m.d}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className={h2}>{P.tariffs.title}</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className={card}>
              <p className="text-[0.82rem] uppercase tracking-[0.18em] text-green">{P.tariffs.trial}</p>
              <p className="mt-3 font-display text-[1.9rem] font-extrabold text-white">0&nbsp;₽</p>
              <p className="mt-1 text-[0.92rem] text-white/75">
                {CALLHELPER_TRIAL.days} дня и {CALLHELPER_TRIAL.minutes} {C.minutes}
              </p>
              <p className="mt-3 text-[0.86rem] leading-relaxed text-white/55">{P.tariffs.trialNote}</p>
            </div>
            {CALLHELPER_TARIFFS.map((t) => (
              <div key={t.key} className={card}>
                <p className="text-[0.82rem] uppercase tracking-[0.18em] text-white/55">{t.name}</p>
                <p className="mt-3 font-display text-[1.9rem] font-extrabold text-white">{rub(t.rub)}</p>
                <p className="mt-1 text-[0.92rem] text-white/75">{C.per}</p>
                <p className="mt-3 text-[0.92rem] text-white/75">
                  {t.minutes.toLocaleString("ru-RU")} {C.minutes}
                </p>
              </div>
            ))}
            <div className="rounded-2xl border border-gold/40 bg-surface/60 p-5">
              <p className="flex items-center gap-2 text-[0.82rem] uppercase tracking-[0.18em] text-gold">
                {CALLHELPER_WOW.name}
                <span className="rounded-full border border-gold/50 px-2 py-0.5 text-[0.68rem] tracking-[0.1em]">{P.tariffs.wowBadge}</span>
              </p>
              <p className="mt-3 font-display text-[1.9rem] font-extrabold text-white">{rub(CALLHELPER_WOW.rub)}</p>
              <p className="mt-1 text-[0.92rem] text-white/75">{C.per}</p>
              <p className="mt-3 text-[0.92rem] text-white/75">
                {CALLHELPER_WOW.minutes.toLocaleString("ru-RU")} {C.minutes}
              </p>
              <p className="mt-3 text-[0.86rem] leading-relaxed text-white/55">{P.tariffs.wowNote(CALLHELPER_WOW.afterMinutes.toLocaleString("ru-RU"))}</p>
            </div>
          </div>
          <p className="mt-4 text-[0.9rem] text-white/60">
            Оплатили, получили: сверх пакета ничего не начисляется. Минуты кончились, подсказки встают, пока не докупите пакет до конца месяца: {packsText()}. Подключение тарифов с {launchText()}.
          </p>
        </section>

        <section id="buy" className="scroll-mt-28">
          <h2 className={h2}>{P.buy.title}</h2>
          {CALLHELPER_PAY_ON ? <p className="mb-6 mt-4 max-w-2xl text-[1rem] leading-relaxed text-white/80">{P.buy.lead}</p> : <div className="mt-4" />}
          {CALLHELPER_PAY_ON ? (
            <a href={CALLHELPER_SHOP_PATH} className="box-cta inline-flex rounded-full px-6 py-3 text-[0.95rem] font-semibold text-ink">
              {P.buy.toShop} →
            </a>
          ) : (
            <p className="max-w-2xl text-[1rem] leading-relaxed text-white/75">
              {P.buy.off}{" "}
              <a href={company.telegramUrl} className="text-green underline-offset-4 hover:underline">
                {P.buy.write}
              </a>
            </p>
          )}
        </section>

        <section>
          <h2 className={h2}>{P.data.title}</h2>
          <ul className="mt-5 grid gap-3 md:grid-cols-2">
            {P.data.items.map((x) => (
              <li key={x} className="box-glass rounded-2xl p-4 text-[0.92rem] leading-relaxed text-white/80">
                {x}
              </li>
            ))}
          </ul>
          <Link href={dpaHref()} className="mt-4 inline-block text-[0.92rem] text-green underline-offset-4 hover:underline">
            {CALLHELPER_DPA_LINK}
          </Link>
        </section>

        <section id="start" className="scroll-mt-28 rounded-3xl border border-green/30 bg-surface/70 p-6 md:p-9">
          {open ? (
            <div className="grid gap-8 lg:grid-cols-2">
              <div>
                <h2 className={h2}>{P.signup.title}</h2>
                <p className="mt-4 text-[1rem] leading-relaxed text-white/80">{P.signup.lead}</p>
                <p className="mt-4 text-[0.9rem] text-white/60">{P.tariffs.trialNote}</p>
              </div>
              <CallHelperSignup offerHref={offerHref} privacyHref={`/ru/${CALLHELPER_PRIVACY_PATH}`} />
            </div>
          ) : (
            <div>
              <h2 className={h2}>
                {P.signup.closedTitle} {launchText()}
              </h2>
              <p className="mt-3 text-[0.95rem] text-white/70">В {CALLHELPER_LAUNCH_HOUR}. Регистрация и пробный период откроются на этой странице сами.</p>
              <div className="mt-5">
                <LaunchCountdown at={CALLHELPER_LAUNCH_AT} refresh />
              </div>
              <p className="mt-6 max-w-2xl text-[1rem] leading-relaxed text-white/80">Оставьте контакт в листе ожидания: напишем первыми и дадим попробовать до запуска.</p>
              <a href={`/ru#${CALLHELPER_ANCHOR}`} className="box-cta mt-6 inline-flex items-center rounded-full px-6 py-3 text-[0.95rem] font-semibold text-ink">
                В лист ожидания
              </a>
            </div>
          )}
        </section>

        <section>
          <h2 className={h2}>{P.faq.title}</h2>
          <dl className="mt-5 grid gap-3">
            {P.faq.items.map((f) => (
              <div key={f.q} className={card}>
                <dt className="font-semibold text-white">{f.q}</dt>
                <dd className="mt-1.5 text-[0.94rem] leading-relaxed text-white/75">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="articles" className="scroll-mt-28">
          <h2 className={h2}>{A.h1}</h2>
          <ul className="mt-5 grid gap-4 md:grid-cols-2">
            {CALLHELPER_ARTICLES.map((a) => (
              <li key={a.slug}>
                <Link href={`/ru/${articlePath(a.slug)}`} className={`${card} block h-full transition-colors hover:border-green/60`}>
                  <b className="text-[1.05rem] text-white">{a.h1}</b>
                  <span className="mt-1.5 block text-[0.92rem] leading-relaxed text-white/70">{a.description}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link href={`/ru/${CALLHELPER_ARTICLES_PATH}`} className="mt-4 inline-block text-[0.92rem] text-green underline-offset-4 hover:underline">
            Все статьи
          </Link>
        </section>

        <nav aria-label="Документы CallHelper" className="flex flex-wrap gap-x-6 gap-y-2 text-[0.92rem]">
          {[
            [`/ru/${CALLHELPER_EXT_PATH}`, "Установка расширения"],
            [`/ru/${CALLHELPER_CABINET_PATH}`, "Кабинет колл-центра"],
            [`/ru/${CALLHELPER_API_PATH}`, "Описание API"],
            [offerHref, "Оферта и обработка данных"],
            [`/ru/${CALLHELPER_PRIVACY_PATH}`, "Политика конфиденциальности"],
            [dpaHref(), "Договор поручения на обработку данных"],
          ].map(([href, text]) => (
            <Link key={href} href={href} className="text-green underline-offset-4 hover:underline">
              {text}
            </Link>
          ))}
        </nav>
      </Container>
    </div>
  );
}
