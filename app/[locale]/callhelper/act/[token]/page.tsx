import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { BillDocument } from "@/components/callhelper/bill-doc";
import { billDoc } from "@/lib/callhelper/billing-store";
import { isLocale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

/**
 * Акт оказанных услуг CallHelper по оплаченному счёту юрлица: тот же ключ,
 * что у счёта, и только после «Оплата пришла». Поисковикам закрыт.
 */
export const metadata: Metadata = { title: "Акт | DevUz CallHelper", robots: { index: false, follow: false } };

export default async function CallHelperActPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  if (!isLocale(locale)) notFound();
  if (locale !== "ru") redirect(`/ru/callhelper/act/${encodeURIComponent(token)}`);
  const doc = await billDoc(token);
  if (!doc || doc.status !== "paid") notFound();
  return <BillDocument doc={doc} kind="act" />;
}
