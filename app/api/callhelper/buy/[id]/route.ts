import { sessionCookie } from "@/lib/callhelper/account";
import { buyStatus } from "@/lib/callhelper/billing-store";
import { clientIp, rateLimit } from "@/lib/qualify/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Возврат с оплаты без кабинета: статус счёта и, один раз, вход в новый кабинет. */
const NO_STORE = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!rateLimit(`ch-buy-check:${clientIp(request)}`, { limit: 60, windowMs: 10 * 60_000 }).ok) {
    return Response.json({ error: "rate" }, { status: 429, headers: NO_STORE });
  }
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  const view = await buyStatus(id);
  if (!view) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  const body = { payment: { id, status: view.status, amount_rub: view.amountRub, paid_until: view.paidUntil, login: view.login, signed_in: !!view.session } };
  const secure = !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.get("host") ?? "");
  return Response.json(body, { headers: view.session ? { ...NO_STORE, "Set-Cookie": sessionCookie(view.session, secure) } : NO_STORE });
}
