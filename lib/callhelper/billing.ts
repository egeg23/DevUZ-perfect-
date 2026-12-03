import { CALLHELPER_TARIFFS, packOf, type CallPack, type CallTariff } from "@/lib/callhelper/tariffs";

/**
 * DevUz CallHelper — оплата тарифа из кабинета колл-центра через Platega
 * (владелец, 26.11.2026: «Платежку подключим, сейчас уже делается от
 * platega. Как будет одобрено - начнем»; 28.11.2026 на план «оплата, но
 * выключенной до одобрения» — «Давай»).
 *
 * Путь тот же, что у Claudery: счёт СБП (`/transaction/process`), «оплачено»
 * решает только ответ Platega на GET `/transaction/{id}` — при возврате в
 * кабинет и свипом. Слова клиента и адрес возврата оплатой не считаются.
 *
 * Включена 02.12.2026 (владелец: «Подключаем оплату тарифов. Нам платежа
 * одобрила, но оплата должна идти через Claude станицу нашу»): Platega
 * одобрила магазин devuz.studio/claudery, поэтому тариф покупают на его
 * странице `CALLHELPER_SHOP_PATH`, а возврат с оплаты идёт через неё же
 * (`CALLHELPER_BACK_PATH`). `false` — кабинет снова пишет «оплата скоро»,
 * API отвечает `pay_off`, счёт не выставляется.
 */
export const CALLHELPER_PAY_ON = true;

/** Страница тарифов CallHelper в магазине Claudery: её одобрила Platega. */
export const CALLHELPER_SHOP_PATH = "/claudery/callhelper";
/** Возврат с оплаты: через магазин, дальше — в кабинет. */
export const CALLHELPER_BACK_PATH = "/claudery/callhelper/back";

/**
 * Номер покупателя для Platega (`metadata.user_email`, обязателен по их
 * памятке): постоянный для одного покупателя. Почта кабинета, если это
 * почта; иначе номер кабинета в формате, который Platega просит для
 * покупателя без почты.
 */
export function buyerEmail(login: string | null | undefined, orgId: string): string {
  const l = String(login ?? "").trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(l) && l.length <= 120) return l;
  return `callhelper-${orgId}@mail.ru`;
}

/** На сколько месяцев можно оплатить вперёд. Скидок за срок нет. */
export const PAY_MONTHS = [1, 3, 6, 12] as const;
export const PAY_MAX_OPERATORS = 500;

/** Неоплаченный счёт на тот же тариф живёт столько: повторное «Оплатить» ведёт на него. */
export const PAY_FRESH_MS = 30 * 60_000;
/** Сколько свип спрашивает Platega о неоплаченном счёте. */
export const PAY_CHECK_MS = 48 * 3600_000;

export type PayPlan = CallTariff["key"];
export type InvoiceAsk = { plan: PayPlan; operators: number; months: number };
export type PayStatus = "pending" | "paid" | "failed";

const tariffOf = (plan: PayPlan) => CALLHELPER_TARIFFS.find((t) => t.key === plan)!;

/** Что прислал кабинет → заказ; мусор не проходит. */
export function parseInvoiceAsk(raw: unknown): InvoiceAsk | null {
  const body = (raw ?? {}) as Record<string, unknown>;
  const plan = CALLHELPER_TARIFFS.find((t) => t.key === body.plan)?.key;
  const operators = Number(body.operators);
  const months = Number(body.months);
  if (!plan) return null;
  if (!Number.isInteger(operators) || operators < 1 || operators > PAY_MAX_OPERATORS) return null;
  if (!(PAY_MONTHS as readonly number[]).includes(months)) return null;
  return { plan, operators, months };
}

/** Сумма счёта в рублях: цена места × места × месяцы. */
export function invoiceRub(ask: InvoiceAsk): number {
  return tariffOf(ask.plan).rub * ask.operators * ask.months;
}

/**
 * Счёт на пакет минут: `{ kind: "pack", pack: "p500" }`. Пакет — только к
 * действующему платному тарифу (на пробном и с кончившимся сроком минуты
 * всё равно не работают: сначала тариф).
 */
export function parsePackAsk(raw: unknown): CallPack | null {
  const body = (raw ?? {}) as Record<string, unknown>;
  return body.kind === "pack" ? packOf(body.pack) : null;
}

/** Можно ли сейчас докупить пакет: тариф оплачен и срок не кончился. */
export function packAllowed(org: { plan: string; paidUntil: string | null }, now: number): boolean {
  if (org.plan === "trial") return false;
  return !org.paidUntil || Date.parse(org.paidUntil) >= now;
}

/** Назначение платежа за пакет. */
export function packPurpose(pack: { minutes: number }): string {
  return `DevUz CallHelper, пакет ${pack.minutes.toLocaleString("ru-RU")} минут до конца месяца`;
}

/** Назначение платежа: что куплено, без данных клиента. */
export function payPurpose(ask: InvoiceAsk): string {
  const seats = `${ask.operators} ${plural(ask.operators, "место", "места", "мест")}`;
  const months = `${ask.months} мес.`;
  return `DevUz CallHelper, тариф «${tariffOf(ask.plan).name}», ${seats}, ${months}`;
}

function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few;
  return many;
}

/** День по Москве: клиенты в России, «оплачено до» — конец названного дня. */
function moscowDay(ms: number): { y: number; m: number; d: number } {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(ms))
    .split("-")
    .map(Number);
  return { y, m, d };
}

/**
 * Новое «оплачено до»: от прежнего срока, если он ещё не кончился, иначе от
 * сегодня; плюс месяцы, конец того дня по Москве. 31 января + 1 месяц —
 * последний день февраля.
 */
export function extendPaidUntil(current: string | null, now: Date, months: number): string {
  const prev = current ? Date.parse(current) : Number.NaN;
  const from = Number.isFinite(prev) && prev > now.getTime() ? prev : now.getTime();
  const { y, m, d } = moscowDay(from);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const day = Math.min(d, last);
  const iso = `${ny}-${String(nm).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return new Date(`${iso}T23:59:59+03:00`).toISOString();
}

/** Статус Platega → наш. CONFIRMED — единственное «оплачено». */
export function payStatusOf(raw: unknown): PayStatus | null {
  const s = String(raw ?? "").toUpperCase();
  if (!s) return null;
  if (s === "CONFIRMED") return "paid";
  if (s === "CANCELED" || s === "CHARGEBACKED") return "failed";
  return "pending";
}
