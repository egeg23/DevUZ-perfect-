import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Container } from "@/components/ui/container";
import { PrintButton } from "@/components/store/print-button";
import { CALLHELPER_DPA as D, CALLHELPER_DPA_DATE, CALLHELPER_DPA_PATH, dpaField } from "@/content/callhelper-dpa";
import { CALLHELPER_OFFER_PATH, CALLHELPER_PAGE_PATH } from "@/content/callhelper-page";
import { CALLHELPER_PRIVACY_PATH } from "@/content/callhelper-privacy";
import { isLocale } from "@/lib/i18n";
import { appSecret } from "@/lib/secrets";
import { buildMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

/**
 * Договор поручения на обработку персональных данных DevUz CallHelper
 * (content/callhelper-dpa.ts): лист А4 для печати и подписи. Исполнитель и
 * его банк — из хранилища при показе (`app.INVOICE_RU_*`), Заказчик —
 * пустые поля или ?company=&inn= из кабинета (React экранирует, длина
 * ограничена `dpaField`). Печать — правила #dpa в app/globals.css.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "ru") return {};
  return buildMetadata({
    locale,
    path: CALLHELPER_DPA_PATH,
    title: `${D.title} | DevUz CallHelper`,
    description: "Договор поручения на обработку персональных данных по части 3 статьи 6 152-ФЗ для колл-центров, которые пользуются DevUz CallHelper: распечатать, подписать, обменяться экземплярами.",
    alternates: { ru: CALLHELPER_DPA_PATH },
  });
}

const BLANK = "________________________";

export default async function CallHelperDpaPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if (locale !== "ru") redirect(`/ru/${CALLHELPER_DPA_PATH}`);
  const sp = await searchParams;
  const company = dpaField(sp.company);
  const inn = dpaField(sp.inn, true);
  const [payee, taxId, signer, bankName, bankAccount, bik, corr] = await Promise.all(
    ["INVOICE_RU_PAYEE", "INVOICE_RU_TAX_ID", "INVOICE_RU_SIGNER", "INVOICE_RU_BANK_NAME", "INVOICE_RU_BANK_ACCOUNT", "INVOICE_RU_BANK_BIK", "INVOICE_RU_BANK_CORR"].map((k) => appSecret(k)),
  );

  const row = (k: string, v: string | null | undefined) => (
    <p key={k} className="dpa-row">
      {k}: <span className={v ? "dpa-val" : "dpa-blank"}>{v || BLANK}</span>
    </p>
  );

  return (
    <div className="box-page">
      <style>{"@media print { @page { size: A4; margin: 18mm 16mm 18mm 20mm; } }"}</style>
      <Container className="max-w-4xl pb-16 pt-32 md:pt-40">
        <div className="no-print mb-6 flex flex-wrap items-center gap-4">
          <PrintButton label="Распечатать или сохранить в PDF" />
          <p className="text-[0.88rem] text-white/60">
            Распечатайте, впишите данные компании, подпишите и пришлите скан в Telegram студии. Мы вернём экземпляр с подписью Исполнителя.
          </p>
        </div>

        <article id="dpa" className="rounded-2xl bg-white px-6 py-8 text-[0.95rem] leading-relaxed text-neutral-900 shadow-xl md:px-12 md:py-12">
          <header className="text-center">
            <h1 className="text-[1.25rem] font-bold uppercase leading-snug tracking-wide">{D.title}</h1>
            <p className="mt-1 text-[1rem]">{D.subtitle}</p>
            <p className="mt-2 text-[0.85rem] text-neutral-600">Редакция от {CALLHELPER_DPA_DATE}</p>
          </header>

          <div className="mt-6 flex flex-wrap justify-between gap-2">
            <span>г. ____________________</span>
            <span>«____» ________________ 20____ г.</span>
          </div>

          <p className="mt-5">
            <b>Заказчик (Оператор):</b> <span className={company ? "dpa-val" : "dpa-blank"}>{company || "________________________________________"}</span>, ИНН{" "}
            <span className={inn ? "dpa-val" : "dpa-blank"}>{inn || "______________"}</span>, в лице ______________________________, действующего на основании ______________________.
          </p>
          <p className="mt-2">
            <b>Исполнитель (Обработчик):</b> {payee || BLANK}
            {taxId ? `, ИНН ${taxId}` : ", ИНН ______________"}.
          </p>
          <p className="mt-3">{D.lead}</p>

          {D.sections.map((s, i) => (
            <section key={s.title} className="dpa-section mt-6">
              <h2 className="text-[1rem] font-bold">
                {i + 1}. {s.title}
              </h2>
              <ol className="mt-2 grid gap-1.5">
                {s.items.map((item, j) => (
                  <li key={item} className="text-justify">
                    {i + 1}.{j + 1}. {item}
                  </li>
                ))}
              </ol>
            </section>
          ))}

          <section className="dpa-sign mt-10">
            <h2 className="text-[1rem] font-bold">{D.sections.length + 1}. Реквизиты и подписи Сторон</h2>
            <div className="mt-4 grid gap-8 md:grid-cols-2">
              <div className="grid content-start gap-1.5">
                <p className="font-bold">Заказчик (Оператор)</p>
                {row("Наименование", company)}
                {row("ИНН", inn)}
                {row("КПП", null)}
                {row("ОГРН / ОГРНИП", null)}
                {row("Адрес", null)}
                {row("Расчётный счёт", null)}
                {row("Банк", null)}
                {row("БИК", null)}
                {row("Электронная почта", null)}
                <p className="mt-8">____________________ / ____________________</p>
                <p className="text-[0.8rem] text-neutral-600">подпись / расшифровка</p>
                <p className="mt-2 text-[0.8rem] text-neutral-600">М. П. (при наличии)</p>
              </div>
              <div className="grid content-start gap-1.5">
                <p className="font-bold">Исполнитель (Обработчик)</p>
                {row("Наименование", payee)}
                {row("ИНН", taxId)}
                {row("Расчётный счёт", bankAccount)}
                {row("Банк", bankName)}
                {row("БИК", bik)}
                {row("Корр. счёт", corr)}
                <p className="mt-8">
                  ____________________ / {signer || "____________________"}
                </p>
                <p className="text-[0.8rem] text-neutral-600">подпись / расшифровка</p>
                <p className="mt-2 text-[0.8rem] text-neutral-600">М. П. (при наличии)</p>
              </div>
            </div>
          </section>
        </article>

        <p className="no-print mt-6 text-[0.92rem] text-white/70">
          <Link href={`/ru/${CALLHELPER_OFFER_PATH}`} className="text-green underline-offset-4 hover:underline">
            Оферта
          </Link>
          {" · "}
          <Link href={`/ru/${CALLHELPER_PRIVACY_PATH}`} className="text-green underline-offset-4 hover:underline">
            Политика конфиденциальности CallHelper
          </Link>
          {" · "}
          <Link href={`/ru/${CALLHELPER_PAGE_PATH}`} className="text-green underline-offset-4 hover:underline">
            О сервисе
          </Link>
        </p>
      </Container>
    </div>
  );
}
