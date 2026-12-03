import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { siteUrl } from "@/lib/seo";

/**
 * Страницы Claudery: свои html и body, без шапки и чата студии.
 *
 * Витрина, оферта и документы открыты поисковикам (владелец, 03.12.2026:
 * «клиентскую часть - всю, целиком»). Страница заказа по личной ссылке
 * (`z/<токен>`) закрыта у себя: это заказ одного человека.
 */
export const metadata: Metadata = { title: "Claudery", metadataBase: new URL(siteUrl) };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function ClauderyLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body style={{ margin: 0, background: "#fff", color: "#111", font: "16px/1.6 system-ui, sans-serif" }}>{children}</body>
    </html>
  );
}
