import { ORDER_ID, SELLER_AI_SHOP_PATH, returnUrl } from "@/lib/seller-ai/shop";
import { settle } from "@/lib/seller-ai/shop-store";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

/**
 * Возврат с оплаты Platega: через магазин Claudery (его одобрила Platega).
 * Спрашиваем Platega сами; оплачено — Seller AI узнаёт сразу, покупатель
 * уходит на его страницу оплаты. Сюда приходит только номер заказа.
 */
export async function GET(request: Request) {
  const ref = new URL(request.url).searchParams.get("ref") ?? "";
  if (!ORDER_ID.test(ref)) return Response.redirect(`${siteUrl}${SELLER_AI_SHOP_PATH}`, 302);
  const state = await settle(ref).catch(() => null);
  return Response.redirect(returnUrl(ref, state?.status === "failed"), 302);
}
