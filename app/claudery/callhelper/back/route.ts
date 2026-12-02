import { CALLHELPER_CABINET_PATH } from "@/content/callhelper-page";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Возврат с оплаты Platega: через магазин Claudery (его одобрила Platega),
 * дальше — в кабинет CallHelper с номером счёта. Кабинет сам спрашивает
 * Platega, оплачено ли (`?pay=` — счёт из кабинета, `?buy=` — покупка без
 * кабинета). Сюда приходит только номер: оплатой он не считается.
 */
export function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const pay = q.get("pay") ?? "";
  const buy = q.get("buy") ?? "";
  const tail = ID.test(pay) ? `?pay=${pay}` : ID.test(buy) ? `?buy=${buy}` : "";
  return Response.redirect(`${siteUrl}/ru/${CALLHELPER_CABINET_PATH}${tail}`, 302);
}
