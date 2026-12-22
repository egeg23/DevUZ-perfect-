import { boxSeatRub } from "@/lib/callhelper/box";
import { CALLHELPER_TARIFFS, packOf, type CallPack, type CallTariff } from "@/lib/callhelper/tariffs";
import { countryOf, taxIdOf } from "@/lib/callhelper/countries";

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
export type InvoiceAsk = { plan: PayPlan; operators: number; months: number; /** Только от сервера, после проверки участия. */ box?: true };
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
  return boxSeatRub(tariffOf(ask.plan).rub, ask.box ? "eligible" : "none") * ask.operators * ask.months;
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

/**
 * Оплата по счёту для юрлиц и ИП (владелец, 03.12.2026, «Делай все пункты»:
 * колл-центру-юрлицу нужен счёт и акт, а не только СБП). Руководитель
 * вписывает реквизиты компании в кабинете, мы выставляем счёт, деньги
 * приходят переводом на расчётный счёт, оплату отмечает владелец в панели
 * («Оплата пришла»): дальше тот же `settle`, что после подтверждения Platega.
 * Реквизиты Исполнителя — из хранилища при показе документа (`app.INVOICE_RU_*`).
 */
export type Buyer = { company: string; country: string; inn: string; kpp: string; address: string; account: string; bank: string; bik: string; email: string };
export type BuyerError = "bad_company" | "bad_inn" | "bad_kpp" | "bad_address" | "bad_account" | "bad_bik" | "bad_email";

/** Поле реквизитов: только текст, без управляющих знаков и угловых скобок, коротко. */
export function buyerText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
const onlyDigits = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\D/g, "").slice(0, 30) : "");

/** Счёт и код банка: у России цифры, в других странах IBAN, SWIFT и латиница. */
const bankId = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 40) : "");

/** Реквизиты покупателя из кабинета: обязательны название, страна с налоговым номером и адрес. */
export function parseBuyer(raw: unknown): { ok: true; buyer: Buyer } | { ok: false; error: BuyerError } {
  const b = (raw ?? {}) as Record<string, unknown>;
  const company = buyerText(b.company, 200);
  // Счета до 22.12.2026 страны не помнят: тогда принимали только российский ИНН.
  const country = countryOf(b.country)?.code ?? "RU";
  const inn = taxIdOf(country, b.inn);
  const kpp = onlyDigits(b.kpp);
  const address = buyerText(b.address, 300);
  const account = bankId(b.account);
  const bank = buyerText(b.bank, 200);
  const bik = bankId(b.bik);
  const email = buyerText(b.email, 120).toLowerCase();
  if (company.length < 2) return { ok: false, error: "bad_company" };
  if (!inn) return { ok: false, error: "bad_inn" };
  // КПП есть только у российской организации (ИНН из 10 цифр).
  if (kpp && (country !== "RU" || kpp.length !== 9 || inn.length !== 10)) return { ok: false, error: "bad_kpp" };
  if (address.length < 5) return { ok: false, error: "bad_address" };
  if (account && (country === "RU" ? !/^\d{20}$/.test(account) : !/^[0-9A-Z]{5,34}$/.test(account))) return { ok: false, error: "bad_account" };
  if (bik && (country === "RU" ? !/^\d{9}$/.test(bik) : !/^[0-9A-Z]{5,11}$/.test(bik))) return { ok: false, error: "bad_bik" };
  if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) return { ok: false, error: "bad_email" };
  return { ok: true, buyer: { company, country, inn, kpp, address, account, bank, bik, email } };
}

/** Реквизиты из базы (jsonb) обратно: мусор не проходит. */
export function readBuyer(raw: unknown): Buyer | null {
  const parsed = parseBuyer(raw);
  return parsed.ok ? parsed.buyer : null;
}

/** Что прислал кабинет для счёта: реквизиты и что оплатить (тариф или пакет минут). */
export type BankOrder = { kind: "tariff"; ask: InvoiceAsk } | { kind: "pack"; pack: CallPack };
export type BankAsk = { buyer: Buyer; order: BankOrder };
export function parseBankAsk(raw: unknown): { ok: true; ask: BankAsk } | { ok: false; error: BuyerError | "bad_request" } {
  const body = (raw ?? {}) as Record<string, unknown>;
  if (body.method !== "invoice") return { ok: false, error: "bad_request" };
  const buyer = parseBuyer(body.buyer);
  if (!buyer.ok) return buyer;
  const pack = parsePackAsk(body);
  if (pack) return { ok: true, ask: { buyer: buyer.buyer, order: { kind: "pack", pack } } };
  const ask = parseInvoiceAsk(body);
  return ask ? { ok: true, ask: { buyer: buyer.buyer, order: { kind: "tariff", ask } } } : { ok: false, error: "bad_request" };
}

/** Ссылки на документы счёта: ключ в адресе (24 случайных байта), угадать его нельзя. */
export const invoiceDocPath = (token: string) => `/ru/callhelper/invoice/${token}`;
export const actDocPath = (token: string) => `/ru/callhelper/act/${token}`;

/** Номер счёта и акта: CH-0001 (номер даёт база, последовательность 0206). */
export const invoiceNumber = (n: number | null | undefined): string => `CH-${String(Math.max(0, Math.floor(Number(n) || 0))).padStart(4, "0")}`;

/** Строка счёта и акта: что, сколько, цена. Единица тарифа — место на месяц. */
export type BillLine = { name: string; qty: number; unit: string; price: number; sum: number };
export function billLine(row: { plan: string; operators: number; months: number; amount_rub: number; kind?: string | null; pack_minutes?: number | null }): BillLine {
  if (row.kind === "pack" && row.pack_minutes) {
    return { name: `Услуги сервиса DevUz CallHelper: пакет ${row.pack_minutes.toLocaleString("ru-RU")} минут до конца календарного месяца`, qty: 1, unit: "шт.", price: row.amount_rub, sum: row.amount_rub };
  }
  const t = CALLHELPER_TARIFFS.find((x) => x.key === row.plan);
  const qty = row.operators * row.months;
  const price = t && t.rub * qty === row.amount_rub ? t.rub : Math.round(row.amount_rub / Math.max(1, qty));
  return {
    name: `Услуги сервиса DevUz CallHelper: тариф «${t?.name ?? row.plan}», ${row.operators} ${plural(row.operators, "место", "места", "мест")} оператора на ${row.months} мес.`,
    qty,
    unit: "место·мес.",
    price,
    sum: row.amount_rub,
  };
}

const ONES = [
  ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"],
  ["", "одна", "две", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"],
];
const TEENS = ["десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать", "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать"];
const TENS = ["", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"];
const HUNDREDS = ["", "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот", "девятьсот"];

function triad(n: number, female: boolean): string[] {
  const out = [HUNDREDS[Math.floor(n / 100)]];
  const rest = n % 100;
  if (rest >= 10 && rest < 20) out.push(TEENS[rest - 10]);
  else out.push(TENS[Math.floor(rest / 10)], ONES[female ? 1 : 0][rest % 10]);
  return out.filter(Boolean);
}

/** Сумма прописью для счёта и акта: «Сорок девять тысяч рублей 00 копеек». Целые рубли. */
export function rubWords(amount: number): string {
  const n = Math.max(0, Math.floor(amount));
  const millions = Math.floor(n / 1_000_000) % 1000;
  const thousands = Math.floor(n / 1000) % 1000;
  const units = n % 1000;
  const words: string[] = [];
  if (millions) words.push(...triad(millions, false), plural(millions, "миллион", "миллиона", "миллионов"));
  if (thousands) words.push(...triad(thousands, true), plural(thousands, "тысяча", "тысячи", "тысяч"));
  if (units) words.push(...triad(units, false));
  if (!words.length) words.push("ноль");
  const text = `${words.join(" ")} ${plural(n, "рубль", "рубля", "рублей")} 00 копеек`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
