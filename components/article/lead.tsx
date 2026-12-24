import Link from "next/link";

import { ArticleLeadForm, ChatButton } from "@/components/article/lead-form";
import { articleLeadCopy, leadMessage, type ArticleLeadKind, type ArticleLeadPage } from "@/content/article-lead";
import { company } from "@/content/company";
import { PROTOTYPE_HOURS } from "@/lib/admin/outreach";
import type { Locale } from "@/lib/i18n";

/**
 * Заявка прямо в статье. До 24.12.2026 ни в разборах, ни в статьях о
 * маркетинге формы не было: кнопка заказа стояла на девятом экране телефона
 * и вела на страницу услуги, где форма на двадцать втором.
 */
export function ArticleLead({ locale, article, kind, page = "article", id }: { locale: Locale; article: string; kind: ArticleLeadKind; page?: ArticleLeadPage; id?: string }) {
  const copy = articleLeadCopy(locale, kind);
  return (
    <aside id={id} className="scroll-mt-28 rounded-2xl border border-green/40 bg-green/[0.07] p-5 sm:p-7">
      <p className="text-xl font-semibold leading-snug text-text sm:text-2xl">{copy.title}</p>
      <p className="mt-2 text-base leading-relaxed text-muted">{copy.text.replace("{hours}", String(PROTOTYPE_HOURS))}</p>
      <ArticleLeadForm locale={locale} copy={copy} message={leadMessage(kind, page, article)} telegramUrl={company.telegramUrl} />
      <p className="mt-4 text-sm leading-relaxed text-muted">
        {kind === "site" ? (
          <>
            {copy.terms}{" "}
            <Link href={`/${locale}/mockup-terms`} className="underline underline-offset-4 transition-colors hover:text-green">
              {copy.termsLink}
            </Link>
            .{" "}
            <Link href={`/${locale}#maket`} className="text-green underline underline-offset-4 transition-colors hover:text-white">
              {copy.self}
            </Link>
          </>
        ) : (
          <a href={company.telegramUrl} target="_blank" rel="noopener noreferrer" className="text-green underline underline-offset-4 transition-colors hover:text-white">
            Telegram @{company.telegram}
          </a>
        )}
      </p>
    </aside>
  );
}

/** Полоса внизу экрана на телефоне: чат, Telegram и заявка. Стили — `.article-bar` в app/globals.css. */
export function ArticleBar({ locale, kind }: { locale: Locale; kind: ArticleLeadKind }) {
  const copy = articleLeadCopy(locale, kind);
  const side = "flex min-h-11 items-center justify-center rounded-xl border border-line px-3 text-sm font-semibold text-text";
  return (
    <div className="article-bar fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t border-line bg-ink px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] sm:hidden">
      <ChatButton label={copy.barChat} className={side} />
      <a href={company.telegramUrl} target="_blank" rel="noopener noreferrer" className={side}>
        Telegram
      </a>
      <a href="#zayavka" data-goal="cta_contact" className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-green px-2 text-center text-sm font-semibold leading-tight text-ink">
        {copy.barMain}
      </a>
    </div>
  );
}
