import { constants, createPrivateKey, sign } from "node:crypto";

import { STT_RUB_PER_UNIT } from "@/lib/callhelper/owner-stats";
import { esc } from "@/lib/qualify/telegram";

/**
 * Баланс Яндекс Облака заранее, а не после отказа.
 *
 * Владелец, 03.12.2026: «Делай все пункты», пункт «Баланс Яндекса
 * проверяется только после отказа: спрашивать остаток раз в день и писать
 * заранее „осталось на 3 дня“». До этого о пустом счёте он узнавал только
 * строкой `stt-alert.ts`, когда подсказки уже встали у всех клиентов.
 *
 * Остаток отдаёт Billing API Яндекс Облака по IAM-токену сервисного
 * аккаунта с ролью billing.accounts.viewer. Токен — обмен JWT (PS256,
 * подписан закрытым ключом авторизованного ключа) на IAM. Всё — node:crypto,
 * без пакетов. Здесь только расчёт без сети и базы; сеть, хранилище и
 * свип — `yandex-balance-store.ts`.
 */

export const BILLING_ACCOUNT = "YANDEX_BILLING_ACCOUNT_ID";
export const BILLING_SA_KEY = "YANDEX_BILLING_SA_KEY";
export const BALANCE_SNAPSHOT = "callhelper-yandex-balance";
export const IAM_URL = "https://iam.api.cloud.yandex.net/iam/v1/tokens";
export const billingUrl = (account: string) => `https://billing.api.cloud.yandex.net/billing/v1/billingAccounts/${encodeURIComponent(account)}`;

/** Пишем владельцу, когда денег на столько дней или меньше… */
export const ALERT_DAYS = 3;
/** …или когда на счёте столько рублей или меньше. */
export const ALERT_RUB = 300;
/** Средний расход — за столько полных дней до сегодняшнего. */
export const AVG_DAYS = 7;

export type SaKey = { id: string; serviceAccountId: string; privateKey: string };

export type BillingForm = { account: string; key: string };
export type BillingParsed = { ok: true; account: string; key: SaKey; json: string } | { ok: false; field: "account" | "key" };

/** Закрытый ключ из поля private_key: у новых ключей Яндекс ставит сверху строку «PLEASE DO NOT REMOVE THIS LINE!…». */
export function pemOf(privateKey: string): string | null {
  const m = /-----BEGIN (RSA )?PRIVATE KEY-----[\s\S]+?-----END (RSA )?PRIVATE KEY-----/.exec(privateKey);
  return m ? m[0] : null;
}

/** JSON авторизованного ключа (id, service_account_id, private_key). Другое — null. */
export function parseSaKey(text: string): SaKey | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  const sa = typeof o.service_account_id === "string" ? o.service_account_id.trim() : "";
  const pk = typeof o.private_key === "string" ? o.private_key : "";
  if (!/^[a-z0-9]{10,50}$/i.test(id) || !/^[a-z0-9]{10,50}$/i.test(sa)) return null;
  const pem = pemOf(pk);
  if (!pem) return null;
  try {
    createPrivateKey(pem);
  } catch {
    return null;
  }
  return { id, serviceAccountId: sa, privateKey: pem };
}

/** Номер платёжного аккаунта — 20 латинских букв и цифр (обычно начинается с dn2). */
export function parseBillingForm(form: BillingForm): BillingParsed {
  const account = form.account.trim().toLowerCase();
  if (!/^[a-z0-9]{20}$/.test(account)) return { ok: false, field: "account" };
  const key = parseSaKey(form.key.trim());
  if (!key) return { ok: false, field: "key" };
  return { ok: true, account, key, json: JSON.stringify({ id: key.id, service_account_id: key.serviceAccountId, private_key: key.privateKey }) };
}

const b64url = (data: string | Buffer) => Buffer.from(data).toString("base64url");

/**
 * JWT для обмена на IAM-токен: PS256, kid — номер ключа, iss — сервисный
 * аккаунт, aud — адрес IAM, живёт час (Яндекс больше не принимает).
 */
export function buildJwt(key: SaKey, nowSec: number = Math.floor(Date.now() / 1000)): string {
  const head = b64url(JSON.stringify({ typ: "JWT", alg: "PS256", kid: key.id }));
  const body = b64url(JSON.stringify({ aud: IAM_URL, iss: key.serviceAccountId, iat: nowSec, exp: nowSec + 3600 }));
  const input = `${head}.${body}`;
  const signature = sign("sha256", Buffer.from(input), {
    key: createPrivateKey(key.privateKey),
    padding: constants.RSA_PKCS1_PSS_PADDING,
    saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
  });
  return `${input}.${b64url(signature)}`;
}

/** Что не так — словом, без текста ошибки Яндекса. */
export type BalanceError = "key" | "access" | "account" | "down";

/** Ответ IAM на обмен JWT. */
export function iamVerdict(status: number): BalanceError | null {
  if (status === 200) return null;
  if (status === 400 || status === 401 || status === 403) return "key";
  return "down";
}

/** Ответ Billing API. */
export function billingVerdict(status: number): BalanceError | null {
  if (status === 200) return null;
  if (status === 401 || status === 403) return "access";
  if (status === 400 || status === 404) return "account";
  return "down";
}

export type Balance = { balance: number; currency: string };

/** Тело BillingAccount: balance — строка с десятичным числом, currency — RUB, USD, KZT. */
export function balanceOf(body: unknown): Balance | null {
  if (!body || typeof body !== "object") return null;
  const o = body as Record<string, unknown>;
  const balance = Number(String(o.balance ?? "").trim());
  if (o.balance === undefined || o.balance === null || String(o.balance).trim() === "" || !Number.isFinite(balance)) return null;
  const currency = typeof o.currency === "string" && /^[A-Z]{3}$/.test(o.currency) ? o.currency : "RUB";
  return { balance: Math.round(balance * 100) / 100, currency };
}

/** День по Москве, как ключи счётчика распознавания (`stt-meter.ts`). */
export function moscowDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Полные дни по Москве до сегодняшнего: вчера, позавчера… */
export function pastDays(now: Date, n: number = AVG_DAYS): string[] {
  const today = moscowDay(now);
  const base = Date.parse(`${today}T12:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(base - (i + 1) * 86_400_000).toISOString().slice(0, 10));
}

/**
 * Средний расход на распознавание в рублях за день: единицы счётчика за
 * AVG_DAYS полных дней до сегодняшнего × 0,16 ₽, делённые на AVG_DAYS.
 * Сегодняшний неполный день не берём — он занизил бы расход утром.
 */
export function avgDailyRub(units: Record<string, number>, now: Date): number {
  const days = pastDays(now);
  const sum = days.reduce((s, d) => s + (Number(units[d]) || 0), 0);
  return Math.round(((sum * STT_RUB_PER_UNIT) / days.length) * 100) / 100;
}

/** На сколько дней хватит: null — расхода не было, считать не из чего. */
export function daysLeft(balance: number, avgPerDay: number): number | null {
  if (!(avgPerDay > 0)) return null;
  if (balance <= 0) return 0;
  return Math.floor(balance / avgPerDay);
}

/** Писать ли владельцу: денег на ALERT_DAYS дней или меньше, или (в рублях) ALERT_RUB ₽ и меньше. */
export function shouldAlert(b: Balance, days: number | null): boolean {
  if (days !== null && days <= ALERT_DAYS) return true;
  return b.currency === "RUB" && b.balance <= ALERT_RUB;
}

const SIGN: Record<string, string> = { RUB: "₽", USD: "$", KZT: "₸" };
export const money = (b: Balance) => `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(b.balance)} ${SIGN[b.currency] ?? b.currency}`;

export function balanceAlertText(b: Balance, days: number | null): string {
  const tail =
    days === null
      ? "расхода на распознавание за неделю не было, считать дни не из чего"
      : `при нынешнем расходе хватит примерно на ${days} ${dayWord(days)}`;
  return `💳 Яндекс Облако: на счёте ${esc(money(b))}, ${tail}. Пополните: console.yandex.cloud → Биллинг`;
}

export function dayWord(n: number): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return "дней";
  if (b === 1) return "день";
  if (b >= 2 && b <= 4) return "дня";
  return "дней";
}

/** Что лежит в stats_snapshots «callhelper-yandex-balance». */
export type BalanceSnapshot = {
  at: string;
  /** День по Ташкенту последней ежедневной проверки (свип). */
  day?: string;
  balance?: number;
  currency?: string;
  avg?: number;
  days?: number | null;
  error?: BalanceError;
  alerted?: string;
};

export function readSnapshot(payload: unknown): BalanceSnapshot | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.at !== "string") return null;
  const err = typeof p.error === "string" && ["key", "access", "account", "down"].includes(p.error) ? (p.error as BalanceError) : undefined;
  return {
    at: p.at,
    day: typeof p.day === "string" ? p.day : undefined,
    balance: typeof p.balance === "number" ? p.balance : undefined,
    currency: typeof p.currency === "string" ? p.currency : undefined,
    avg: typeof p.avg === "number" ? p.avg : undefined,
    days: typeof p.days === "number" ? p.days : null,
    error: err,
    alerted: typeof p.alerted === "string" ? p.alerted : undefined,
  };
}
