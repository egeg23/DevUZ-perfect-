import { ORDER_ID, statusOut } from "@/lib/seller-ai/shop";
import { settle } from "@/lib/seller-ai/shop-store";

export const dynamic = "force-dynamic";

/**
 * Статус заказа Seller AI для самого Seller AI (его шлюз, api/integrations/
 * claudery.py): в форме ответа Platega. CONFIRMED — только если Platega
 * магазина Claudery подтвердила счёт (`settle`). Номер — случайный UUID
 * заказа; кроме статуса и суммы здесь ничего нет.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  if (!ORDER_ID.test(ref)) return Response.json({ error: "bad_ref" }, { status: 404 });
  const state = await settle(ref).catch(() => null);
  return Response.json(statusOut(state), { headers: { "cache-control": "no-store" } });
}
