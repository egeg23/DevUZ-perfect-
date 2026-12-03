/**
 * Seller AI в магазине Claudery — правила без сети и базы.
 *
 * Владелец, 03.12.2026: «тарифы селлер аи выведи также через форму оплаты
 * через клодыри, также как мы сделали с callhelper». Platega одобрила магазин
 * devuz.studio/claudery, поэтому деньги за подписку Seller AI берёт он.
 *
 * Как устроено: цену, промокод и реферальную скидку считает Seller AI
 * (seller.maximov-tech.ru) — у него заказ уже лежит как платёж «в ожидании»,
 * и клиент приходит сюда по ссылке `/claudery/seller-ai/pay/<номер>`. Что и
 * за сколько продаём, Claudery берёт у Seller AI по номеру
 * (`GET /billing/claudery/order/<номер>`): в ссылке цены нет, подделать её
 * нельзя. Оплата — Platega магазина Claudery; «оплачено» — только CONFIRMED
 * на её GET `/transaction/{id}`. Seller AI узнаёт итог у нас
 * (`/api/claudery/seller-ai/status/<номер>`) и сам включает тариф.
 */

export const SELLER_AI_URL = "https://seller.maximov-tech.ru";
export const SELLER_AI_SHOP_PATH = "/claudery/seller-ai";

export const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Счёт Platega живёт 30 минут — потом новый. */
export const PAY_FRESH_MS = 30 * 60_000;
/** Неоплаченные заказы свип проверяет двое суток. */
export const CHECK_HOURS = 48;

export type SellerOrder = {
  ref: string;
  status: "PENDING" | "CONFIRMED" | "CANCELED" | "CHARGEBACKED" | "REFUNDED";
  amountRub: number;
  purpose: string;
  plan: string | null;
  label: string;
  periodDays: number | null;
  tokens: number | null;
  searches: number | null;
  email: string | null;
};

const STATUSES = new Set(["PENDING", "CONFIRMED", "CANCELED", "CHARGEBACKED", "REFUNDED"]);

/** Ответ Seller AI о заказе → заказ, или null, если он странный. Цена — только отсюда. */
export function orderFrom(raw: unknown, ref: string): SellerOrder | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.ref !== ref) return null;
  const status = String(r.status ?? "").toUpperCase();
  const amount = Number(r.amount_rub);
  if (!STATUSES.has(status) || !Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return null;
  const num = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const email = typeof r.email === "string" && /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[a-z]{2,}$/i.test(r.email) ? r.email : null;
  return {
    ref,
    status: status as SellerOrder["status"],
    amountRub: Math.round(amount * 100) / 100,
    purpose: String(r.purpose ?? "").slice(0, 40),
    plan: typeof r.plan === "string" ? r.plan.slice(0, 32) : null,
    label: String(r.label ?? "Seller AI").replace(/[<>]/g, "").slice(0, 80) || "Seller AI",
    periodDays: num(r.period_days),
    tokens: num(r.tokens),
    searches: num(r.searches),
    email,
  };
}

/** Что купили — словами, для страницы и назначения платежа. */
export function orderTitle(o: SellerOrder): string {
  if (o.tokens) return `Seller AI: ${o.tokens} токенов генерации`;
  if (o.searches) return `Seller AI: ${o.searches} поисков поставщика`;
  if (o.purpose === "subscription") return `Seller AI: подписка ${o.label}${o.periodDays ? `, ${o.periodDays} дней` : ""}`;
  if (o.purpose === "addon") return `Seller AI: ${o.label}${o.periodDays ? `, ${o.periodDays} дней` : ""}`;
  return `Seller AI: ${o.label}`;
}

/** Куда вернуть покупателя: собираем сами, не из ответа — без чужих адресов. */
export function returnUrl(ref: string, failed = false): string {
  return `${SELLER_AI_URL}/payment/return?pid=${ref}${failed ? "&failed=1" : ""}`;
}

export type PayState = {
  /** Номер счёта Platega (наш UUID, новый на каждый счёт). */
  txn: string | null;
  /** Прошлые счета этого заказа: оплату по старому тоже засчитываем. */
  older?: string[];
  url: string | null;
  at: string | null;
  amountRub: number;
  status: "pending" | "paid" | "failed";
  paidAt: string | null;
  notifiedAt: string | null;
};

export function payStatusOf(raw: unknown): PayState["status"] | null {
  const s = String(raw ?? "").toUpperCase();
  if (!s) return null;
  if (s === "CONFIRMED") return "paid";
  if (s === "CANCELED" || s === "CHARGEBACKED" || s === "EXPIRED") return "failed";
  return "pending";
}

/** Счёт ещё годен: не старше PAY_FRESH_MS, та же сумма, ждёт оплаты. */
export function reusable(state: PayState | null, amountRub: number, now: number): boolean {
  if (!state?.txn || !state.url || state.status !== "pending" || !state.at) return false;
  return state.amountRub === amountRub && now - Date.parse(state.at) < PAY_FRESH_MS;
}

/** Ответ Seller AI о статусе — в форме Platega, как ждёт его шлюз. */
export function statusOut(state: PayState | null): { status: string; paymentDetails?: { amount: number; currency: string } } {
  if (!state) return { status: "PENDING" };
  if (state.status === "paid") return { status: "CONFIRMED", paymentDetails: { amount: state.amountRub, currency: "RUB" } };
  return { status: "PENDING" };
}

/** Почта для Platega: покупателя, иначе служебная по номеру заказа (как у CallHelper). */
export function buyerEmail(o: SellerOrder): string {
  return o.email ?? `seller-ai-${o.ref.slice(0, 8)}@mail.ru`;
}
