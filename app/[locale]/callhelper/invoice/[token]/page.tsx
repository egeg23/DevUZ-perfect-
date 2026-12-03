import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { BillDocument } from "@/components/callhelper/bill-doc";
import { billDoc } from "@/lib/callhelper/billing-store";
import { isLocale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

/**
 * Счёт на оплату CallHelper для юрлиц и ИП (lib/callhelper/billing.ts,
 * «Оплата по счёту»): по ключу в адресе, угадать его нельзя. Поисковикам
 * закрыт: в нём реквизиты компании.
 */
export const metadata: Metadata = { title: "Счёт на оплату | DevUz CallHelper", robots: { index: false, follow: false } };

export default async function CallHelperInvoicePage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  if (!isLocale(locale)) notFound();
  if (locale !== "ru") redirect(`/ru/callhelper/invoice/${encodeURIComponent(token)}`);
  const doc = await billDoc(token);
  if (!doc) notFound();
  return <BillDocument doc={doc} kind="invoice" />;
}
