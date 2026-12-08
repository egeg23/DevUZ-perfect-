"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Container } from "@/components/ui/container";
import { company } from "@/content/company";
import { BOX_PATH } from "@/content/box";
import { LEADGEN_LOCALES, LEADGEN_PATH } from "@/content/leadgen";
import type { Dictionary } from "@/content/dictionaries";
import { cn } from "@/lib/cn";
import { telUrl } from "@/lib/phone-links";
import { localeHref, type Locale } from "@/lib/i18n";
import { isRazborLocale } from "@/lib/razbor/routing";

export function Header({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Шапка получает фон только после того, как герой уехал вверх — над
    // дождём кода сплошная плашка выглядела бы заплаткой.
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Меню на телефоне открыто — кнопка «Написать менеджеру» прячется: она
  // закрывала выбор языка внизу меню (владелец, 13.11.2026). Знак — на <html>,
  // кнопку чата прячет CSS (`.chat-launch` в globals.css).
  useEffect(() => {
    const root = document.documentElement;
    if (open) root.dataset.menu = "open";
    else delete root.dataset.menu;
    return () => {
      delete root.dataset.menu;
    };
  }, [open]);

  const tight = (LEADGEN_LOCALES as readonly string[]).includes(locale);
  const links = [
    // DevUz Box: промо /box первым пунктом и своим видом (владелец, 02.11.2026:
    // «Вынеси в новую кнопку сверху в меню: Ai офис»).
    { href: localeHref(locale, BOX_PATH), label: dict.nav.box, box: true },
    // Лидогенерация — кнопкой в шапке (владелец, 08.12.2026: «выведи кнопкой
    // в верхнее меню»). Страница только по-русски (LEADGEN_LOCALES), поэтому
    // и пункт только в русской шапке: на других языках он вёл бы на русскую.
    ...((LEADGEN_LOCALES as readonly string[]).includes(locale)
      ? [{ href: localeHref(locale, LEADGEN_PATH), label: "Лидогенерация", lead: true }]
      : []),
    { href: localeHref(locale, "services"), label: dict.nav.services },
    { href: localeHref(locale, "marketing"), label: dict.nav.marketing },
    { href: localeHref(locale, "calculator"), label: dict.nav.calculator },
    { href: localeHref(locale, "audit"), label: dict.nav.audit },
    { href: localeHref(locale, "products"), label: dict.nav.products },
    // Разборы — по-русски, по-узбекски и (с 10.10.2026) по-английски и
    // по-польски. На остальных языках своих статей нет, и пункт, за которым
    // пусто или чужой язык, в шапке не нужен.
    ...(isRazborLocale(locale)
      ? [{ href: localeHref(locale, "razbor"), label: dict.nav.razbor }]
      : []),
    // «Кейсы» — с волной подсветки, «Разборы» — обычным текстом (владелец,
    // 13.11.2026: «Кнопка "разборы" теряется из-за того что ее цвет
    // выделяется. Сделай обычный текст как у всех, а вот раздел "кейсы"
    // пусти анимированную амбиент подсветку волной вокруг кейсов»).
    { href: localeHref(locale, "cases"), label: dict.nav.cases, live: true },
    // «Процесс» (якорь на главной) и «О студии» — только в мобильном меню и
    // в подвале: их место в строке шапки занял «Зарабатывай с нами»
    // (владелец, 28.09). Замерено на сборке при 1280 px — самой узкой
    // ширине, где меню разворачивается: с ними «Обсудить проект» ломался в
    // две-три строки. Без них и с зазором 16 px вместо 20 остаётся 12 px
    // по-русски; по-узбекски пункт называется «Hamkorlik» — длинное «Biz
    // bilan daromad» не помещалось и так.
    { href: `${localeHref(locale)}#process`, label: dict.nav.process, mobileOnly: true },
    { href: localeHref(locale, "about"), label: dict.nav.about, mobileOnly: true },
    // «Контакты» уступили строку «Маркетингу» (владелец, 04.10): по ширине
    // они меняются один к одному, а до контактов в шапке и так ведёт кнопка
    // «Обсудить проект» — и они остаются в мобильном меню и в подвале.
    { href: localeHref(locale, "contact"), label: dict.nav.contacts, mobileOnly: true },
    { href: localeHref(locale, "partners"), label: dict.nav.partners },
  ];

  return (
    <header
      className={cn(
        // translate-y — под полосу минуты на скидку (components/chat/minute-offer.tsx):
        // сдвиг transform, страница под шапкой не прыгает.
        "sk fixed inset-x-0 top-0 z-50 translate-y-[var(--minute-bar,0px)] transition-all duration-500",
        scrolled
          ? "border-b border-line bg-ink/85 backdrop-blur-xl"
          : "border-b border-transparent",
      )}
    >
      <Container className={cn("flex h-[4.5rem] items-center", tight ? "gap-3" : "gap-6")}>
        <Link href={localeHref(locale)} className="shrink-0" aria-label="DevUz Studio">
          <Logo size={34} animated />
        </Link>

        {/* whitespace-nowrap — то, ради чего всё это: без него «Проверить
            сайт» и «О студии» ломались пополам. Сжатые зазоры и поздний
            брейкпоинт нужны, чтобы запрет переносов не превратился в
            выезд меню за край экрана. */}
        {/* С пунктом «AI офис» по-русски не хватало ~60 px: пункты на 0.86rem
            с зазором 12 px, а «Обсудить проект» не переносится (по-узбекски
            он и раньше ломался в две строки). Контейнер шапки шире 1280 px
            не растёт, поэтому размер один на всех ширинах. */}
        {/* По-русски с «Лидогенерацией» строке не хватало ~140 px на 1280:
            там пункты на 0.8rem с зазором 6 px и шапка с зазором 12 px (класс
            nav-tight): контейнер шире 1280 px не растёт, размер один. */}
        <nav
          className={cn("hidden items-center xl:flex", tight ? "nav-tight gap-1.5" : "gap-3")}
          aria-label={dict.nav.services}
        >
          {links.filter((link) => !("mobileOnly" in link && link.mobileOnly)).map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={
                "box" in link && link.box
                  ? "nav-box inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[0.86rem] font-medium text-text"
                  : "lead" in link && link.lead
                  ? "nav-lead whitespace-nowrap rounded-full border border-gold/40 px-2.5 py-1 text-[0.86rem] font-medium text-gold transition-colors hover:bg-gold/10"
                  : "live" in link && link.live
                  ? // «Кейсы» — единственный пункт с подсветкой: свет волной ходит
                    // вокруг слова. Только transform и opacity, при
                    // prefers-reduced-motion стоит, см. globals.css.
                    "nav-live whitespace-nowrap rounded-full px-2.5 py-1 text-[0.86rem] text-text"
                  : "link-underline whitespace-nowrap text-[0.86rem] text-muted transition-colors hover:text-text"
              }
            >
              {"box" in link && link.box ? <span aria-hidden="true" className="nav-box-dot h-1.5 w-1.5 rounded-full bg-green" /> : null}
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <div className="hidden sm:block">
            <LanguageSwitcher current={locale} compact />
          </div>
          <Link
            href={localeHref(locale, "contact")}
            className="hidden whitespace-nowrap rounded-xl bg-gold px-4 py-2.5 text-[0.88rem] font-semibold text-ink transition-colors hover:bg-white md:inline-flex"
          >
            {dict.cta.discuss}
          </Link>
          {/* На телефоне «Обсудить проект» не помещается, а позвонить с
              телефона — самое естественное действие. Первый номер — основной. */}
          <a
            href={telUrl(company.phones[0])}
            aria-label={`${dict.contact.call}: ${company.phones[0].display}`}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-line text-green transition-colors hover:border-green/50 md:hidden"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 5.5A2.5 2.5 0 0 1 5.5 3h1.2c.5 0 .9.3 1 .8l1 3.8a1 1 0 0 1-.3 1l-1.6 1.4a14 14 0 0 0 6.2 6.2l1.4-1.6a1 1 0 0 1 1-.3l3.8 1c.5.1.8.5.8 1v1.2a2.5 2.5 0 0 1-2.5 2.5h-1C9.6 21 3 14.4 3 6.5v-1Z"
              />
            </svg>
          </a>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={dict.nav.services}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-line xl:hidden"
          >
            <span className="relative block h-3 w-4">
              <span
                className={cn(
                  "absolute left-0 h-[1.5px] w-4 bg-text transition-all duration-300",
                  open ? "top-1.5 rotate-45" : "top-0",
                )}
              />
              <span
                className={cn(
                  "absolute left-0 top-1.5 h-[1.5px] w-4 bg-text transition-all duration-300",
                  open && "opacity-0",
                )}
              />
              <span
                className={cn(
                  "absolute left-0 h-[1.5px] w-4 bg-text transition-all duration-300",
                  open ? "top-1.5 -rotate-45" : "top-3",
                )}
              />
            </span>
          </button>
        </div>
      </Container>

      {open ? (
        <div className="border-t border-line bg-ink/95 backdrop-blur-xl xl:hidden">
          <Container className="flex flex-col gap-1 py-5">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-2 py-3 text-[1.05rem] text-muted transition-colors hover:bg-surface hover:text-text"
              >
                {link.label}
              </Link>
            ))}
            <div className="mt-3 sm:hidden">
              <LanguageSwitcher current={locale} />
            </div>
          </Container>
        </div>
      ) : null}
    </header>
  );
}
