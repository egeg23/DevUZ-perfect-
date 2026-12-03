import { ORDER_ID, SELLER_AI_SHOP_PATH, returnUrl } from "@/lib/seller-ai/shop";
import { startPayment } from "@/lib/seller-ai/shop-store";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

/**
 * «Оплатить» на странице заказа: счёт Platega магазина Claudery на сумму,
 * которую назвал Seller AI, и сразу туда. Уже оплачен — обратно в Seller AI;
 * счёт не выставился — на страницу заказа с пометкой.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  if (!ORDER_ID.test(ref)) return Response.redirect(`${siteUrl}${SELLER_AI_SHOP_PATH}`, 303);
  const res = await startPayment(ref);
  if ("url" in res) return Response.redirect(res.url, 303);
  if (res.error === "paid") return Response.redirect(returnUrl(ref), 303);
  return Response.redirect(`${siteUrl}${SELLER_AI_SHOP_PATH}/pay/${ref}?pay=${res.error}`, 303);
}
