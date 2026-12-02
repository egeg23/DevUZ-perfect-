import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { Container } from "@/components/ui/container";
import { PhoneLinesCompact } from "@/components/ui/phone-links";
import { CAREERS_PATH, careers } from "@/content/careers";
import { company, proof } from "@/content/company";
import type { Dictionary } from "@/content/dictionaries";
import { MOCKUP_TERMS_PATH } from "@/content/mockup-terms";
import { services } from "@/content/services";
import { localeHref, t, type Locale } from "@/lib/i18n";

const GOOGLE_APP_LABEL: Record<Locale, string> = {
  ru: "Приложение и Google",
  en: "App and Google data",
  uz: "Ilova va Google",
  zh: "应用与 Google 数据",
  uk: "Застосунок і Google",
  pl: "Aplikacja i Google",
};

export function Footer({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const year = new Date().getFullYear();

  return (
    <footer className="sk border-t border-line bg-surface/40">
      <Container className="py-16">
        <div className="grid gap-12 md:grid-cols-[1.6fr_1fr_1fr_1.2fr]">
          <div>
            <Logo size={34} />
            <p className="mt-5 max-w-xs text-[0.92rem] leading-relaxed text-muted">
              {dict.footer.tagline}
            </p>
          </div>

          <div>
            <h3 className="font-mono text-[0.68rem] uppercase tracking-[0.2em] text-faint">
              {dict.footer.services}
            </h3>
            <ul className="mt-4 space-y-2.5">
              {services.map((service) => (
                <li key={service.slug}>
                  <Link
                    href={localeHref(locale, `services/${service.slug}`)}
                    className="text-[0.9rem] text-muted transition-colors hover:text-text"
                  >
                    {t(service.title, locale)}
                  </Link>
                </li>
              ))}
              <li>
                <Link href={localeHref(locale, "marketing")} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {dict.nav.marketing}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-[0.68rem] uppercase tracking-[0.2em] text-faint">
              {dict.footer.company}
            </h3>
            <ul className="mt-4 space-y-2.5">
              <li>
                <Link href={localeHref(locale, "cases")} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {dict.nav.cases}
                </Link>
              </li>
              <li>
                <Link href={localeHref(locale, "about")} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {dict.nav.about}
                </Link>
              </li>
              <li>
                <Link href={localeHref(locale, "contact")} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {dict.nav.contacts}
                </Link>
              </li>
              <li>
                <Link href={localeHref(locale, "partners")} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {dict.nav.partners}
                </Link>
              </li>
              {/* «Работа у нас»: анкета уходит владельцу и руководителю (lib/careers). */}
              <li>
                <Link href={localeHref(locale, CAREERS_PATH)} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {careers[locale].footer}
                </Link>
              </li>
              <li>
                <Link href={localeHref(locale, "privacy")} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {dict.footer.privacy}
                </Link>
              </li>
              {/* Оферта и лицензия стоят в подвале, а не только у формы
                  заказа: договор должен читаться до того, как человек решил
                  покупать, — иначе «ознакомлен» означает «увидел ссылку в
                  момент, когда уже нажимал кнопку». */}
              <li>
                <Link href={localeHref(locale, "offer")} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {dict.footer.offer}
                </Link>
              </li>
              <li>
                <Link href={localeHref(locale, "licence")} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {dict.footer.licence}
                </Link>
              </li>
              {/* Условия на макеты — рядом с офертой: клиент принимает их
                  перепиской, и найти их должно быть так же просто. */}
              <li>
                <Link href={localeHref(locale, MOCKUP_TERMS_PATH)} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {dict.footer.mockups}
                </Link>
              </li>
              {/* Страница о приложении DevUz Studio для Google: её адрес стоит
                  в Google Cloud как Home page экрана согласия, и Google
                  ищет её с главной (владелец, 15.11.2026). */}
              <li>
                <Link href={localeHref(locale, "google-app")} className="text-[0.9rem] text-muted transition-colors hover:text-text">
                  {GOOGLE_APP_LABEL[locale]}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-[0.68rem] uppercase tracking-[0.2em] text-faint">
              {dict.footer.contacts}
            </h3>
            <ul className="mt-4 space-y-2.5 text-[0.9rem]">
              <li>
                <a
                  href={company.telegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-green transition-colors hover:text-white"
                >
                  Telegram @{company.telegram}
                </a>
              </li>
              <PhoneLinesCompact locale={locale} dict={dict} />
              <li>
                <Link href={localeHref(locale, "contact")} className="text-muted transition-colors hover:text-text">
                  {dict.cta.writeUs}
                </Link>
              </li>
              <li className="text-faint">{t(company.address.city, locale)}, {t(company.address.countryName, locale)}</li>
            </ul>
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-3 border-t border-line pt-7 text-[0.8rem] text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {company.name}. {dict.footer.rights}.
          </p>
          <p className="font-mono">
            {dict.footer.madeIn} 🇺🇿 · {dict.footer.countries.replace("{n}", String(proof.countries))}
            {/* Неприметная ссылка на указатель для ИИ-агентов (llmstxt.org):
                по ней агент и поисковик находят /llms.txt, на который иначе
                ни одна страница не ссылается (владелец, 30.11.2026). */}
            {" · "}
            <a href="/llms.txt" className="transition-colors hover:text-text">
              {dict.footer.agents}
            </a>
          </p>
        </div>
      </Container>
    </footer>
  );
}
