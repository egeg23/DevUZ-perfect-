import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CareersForm } from "@/components/careers/form";
import { Container } from "@/components/ui/container";
import { CAREERS_PATH, careers } from "@/content/careers";
import { company } from "@/content/company";
import { JOB_ABOUT_MAX } from "@/lib/careers/apply";
import { isLocale, localeHref } from "@/lib/i18n";
import { buildMetadata } from "@/lib/seo";

/**
 * «Работа у нас» (владелец, 02.12.2026): кто нам интересен, что будет после
 * анкеты и сама анкета. Она уходит владельцу и руководителю в бот
 * (lib/careers), в лиды не попадает. Вакансий, зарплат и условий на странице
 * нет: их владелец не называл.
 */

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = careers[locale];
  return buildMetadata({ locale, path: CAREERS_PATH, title: t.seoTitle, description: t.description });
}

export default async function CareersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = careers[locale];
  const roles = [...t.areas.map((a) => ({ key: a.key as string, title: a.title })), { key: "other", title: t.other }];

  return (
    <Container className="max-w-3xl pb-28 pt-36">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-green">{t.eyebrow}</p>
      <h1 className="mt-4 text-[clamp(2rem,4.4vw,3rem)] font-extrabold leading-[1.08]">{t.title}</h1>
      <p className="mt-6 text-[1.05rem] leading-relaxed text-muted">{t.lead}</p>

      <h2 className="mt-12 text-xl font-semibold">{t.areasTitle}</h2>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {t.areas.map((area) => (
          <li key={area.key} className="rounded-2xl border border-line bg-surface px-5 py-4">
            <h3 className="font-semibold">{area.title}</h3>
            <p className="mt-1.5 text-[0.95rem] leading-relaxed text-muted">{area.text}</p>
          </li>
        ))}
      </ul>
      <p className="mt-5 leading-relaxed text-muted">{t.note}</p>

      <h2 className="mt-12 text-xl font-semibold">{t.stepsTitle}</h2>
      <ol className="mt-5 grid gap-3">
        {t.steps.map((step, i) => (
          <li key={step} className="flex gap-4 rounded-2xl border border-line bg-surface px-5 py-4">
            <span className="font-mono text-lg font-semibold text-green">{i + 1}</span>
            <span className="leading-relaxed text-muted">{step}</span>
          </li>
        ))}
      </ol>

      <h2 id="careers-form-title" className="mt-12 scroll-mt-28 text-xl font-semibold">
        {t.form.title}
      </h2>
      <div className="mt-5">
        <CareersForm locale={locale} form={t.form} roles={roles} privacyHref={localeHref(locale, "privacy")} aboutMax={JOB_ABOUT_MAX} />
      </div>

      <p className="mt-8 text-sm leading-relaxed text-faint">
        {t.alt}{" "}
        <a href={company.telegramUrl} target="_blank" rel="noreferrer" className="text-muted underline underline-offset-2 hover:text-text">
          {t.altLink}
        </a>
      </p>
    </Container>
  );
}
