import { parseBuy } from "@/lib/callhelper/account";
import { CALLHELPER_PAY_ON, invoiceRub } from "@/lib/callhelper/billing";
import { createSignupInvoice } from "@/lib/callhelper/billing-store";
import { regionOpen } from "@/lib/callhelper/regions-store";
import { clientIp, rateLimit } from "@/lib/qualify/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Покупка тарифа без кабинета (account.ts, billing-store.ts): тариф, имя,
 * почта и пароль будущего кабинета → счёт Platega (СБП или крипта). Только
 * физлицо: компании — `company_support`. Кабинет
 * заводится, когда Platega подтвердила оплату. Пока оплата выключена
 * (CALLHELPER_PAY_ON) — `pay_off`.
 */
const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!CALLHELPER_PAY_ON) return Response.json({ error: "pay_off" }, { status: 503, headers: NO_STORE });
  if (!rateLimit(`ch-buy:${clientIp(request)}`, { limit: 5, windowMs: 10 * 60_000 }).ok) {
    return Response.json({ error: "rate" }, { status: 429, headers: NO_STORE });
  }
  if (!(await regionOpen(request.headers))) return Response.json({ error: "region_closed" }, { status: 403, headers: NO_STORE });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400, headers: NO_STORE });
  }
  const parsed = parseBuy(body);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400, headers: NO_STORE });
  const made = await createSignupInvoice(parsed.form);
  if ("error" in made) {
    const status = made.error === "login_taken" ? 409 : made.error === "pay_off" ? 503 : 502;
    return Response.json({ error: made.error }, { status, headers: NO_STORE });
  }
  return Response.json({ payment: { id: made.id, url: made.url, amount_rub: invoiceRub(parsed.form) } }, { status: 201, headers: NO_STORE });
}
