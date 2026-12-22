import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

import { parseInvoiceAsk, type InvoiceAsk } from "@/lib/callhelper/billing";
import { countryOf, taxIdOf } from "@/lib/callhelper/countries";
import { normPhone } from "@/lib/callhelper/trial";

/**
 * DevUz CallHelper — личный кабинет руководителя по почте и паролю (владелец,
 * 29.11.2026: «Давай сделаем личные кабинеты для пользователей, чтобы оплата
 * автоматически создавала им кабинет если до сих пор нет, там логин пароль»).
 *
 * Правила без базы: вид почты, сила пароля, отпечаток пароля (scrypt), токен
 * сессии и форма покупки без кабинета. База — account-store.ts.
 *
 * Ключ chk_ остаётся для операторов (расширение) и программ (API). Кабинет с
 * деньгами, статистикой и ключом — по паролю: ключ знает каждый оператор, а
 * статистика по сотрудникам — для руководителя.
 */

export const SESSION_COOKIE = "ch_s";
export const SESSION_DAYS = 30;
export const SESSION_MAX_AGE = SESSION_DAYS * 24 * 3600;
export const PASSWORD_MIN = 8;
/** Входов с одного адреса и на одну почту за 10 минут. */
export const LOGIN_TRIES = 8;

export function normLogin(raw: unknown): string {
  const v = String(raw ?? "").trim().toLowerCase();
  return v.length <= 120 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v : "";
}

/**
 * Логин при входе и сбросе пароля: почта или номер телефона (владелец,
 * 22.12.2026: «Логин будет номер телефона которым поделился»). Номер — только
 * подтверждённый ботом: сменить логин в кабинете можно лишь на почту (normLogin),
 * чужой номер себе не вписать.
 */
export function loginOf(raw: unknown): string {
  const v = String(raw ?? "").trim();
  return v.includes("@") ? normLogin(v) : /^[+\d\s()-]+$/.test(v) ? normPhone(v) : "";
}

const WEAK = ["12345678", "123456789", "1234567890", "qwertyui", "qwerty123", "password", "11111111", "00000000", "йцукенгш"];

export type PasswordProblem = "short" | "weak" | "long";
export function passwordProblem(raw: unknown, login = ""): PasswordProblem | null {
  const p = String(raw ?? "");
  if (p.length < PASSWORD_MIN) return "short";
  if (p.length > 200) return "long";
  const low = p.toLowerCase();
  if (WEAK.some((w) => low.includes(w)) || /^(.)\1+$/.test(p) || (login && low === login.split("@")[0])) return "weak";
  return null;
}

/** Отпечаток пароля: `s1$соль$scrypt`, N=16384. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `s1$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  const m = /^s1\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(String(stored ?? ""));
  if (!m) return false;
  const want = Buffer.from(m[2], "base64url");
  const got = scryptSync(String(password ?? ""), Buffer.from(m[1], "base64url"), want.length, { N: 16384, r: 8, p: 1 });
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Токен сессии: в куке — он, в базе — его отпечаток. */
export const newSessionToken = () => randomBytes(32).toString("base64url");
export const sessionHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const sessionTokenOk = (token: unknown): token is string => typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);

/** Токен из заголовка Cookie. */
export function sessionFromCookie(header: string | null): string | null {
  for (const part of String(header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) {
      const token = v.join("=");
      return sessionTokenOk(token) ? token : null;
    }
  }
  return null;
}

export function sessionCookie(token: string, secure = true): string {
  return `${SESSION_COOKIE}=${token}; Path=/api/callhelper; Max-Age=${SESSION_MAX_AGE}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
export const sessionCookieGone = (secure = true) => `${SESSION_COOKIE}=; Path=/api/callhelper; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;

/**
 * Покупка без кабинета: тариф и данные будущего кабинета. Пароль сразу
 * уходит в отпечаток, открытым видом не хранится нигде.
 */
export type BuyForm = InvoiceAsk & { company: string; country: string; inn: string; name: string; phone: string; login: string; password: string };
export type BuyError = "bad_request" | "company" | "inn" | "phone" | "bad_login" | "short" | "weak" | "long" | "consent";

export function parseBuy(raw: unknown): { ok: true; form: BuyForm } | { ok: false; error: BuyError } {
  const body = (raw ?? {}) as Record<string, unknown>;
  const ask = parseInvoiceAsk(body);
  if (!ask) return { ok: false, error: "bad_request" };
  const line = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  const company = line(body.company, 160);
  if (company.length < 2) return { ok: false, error: "company" };
  const country = countryOf(body.country ?? "RU")?.code ?? "RU";
  const inn = taxIdOf(country, body.inn);
  if (!inn) return { ok: false, error: "inn" };
  const phone = normPhone(String(body.phone ?? ""));
  if (!phone) return { ok: false, error: "phone" };
  const login = normLogin(body.login);
  if (!login) return { ok: false, error: "bad_login" };
  const password = String(body.password ?? "");
  const weak = passwordProblem(password, login);
  if (weak) return { ok: false, error: weak };
  if (body.consent !== true) return { ok: false, error: "consent" };
  return { ok: true, form: { ...ask, company, country, inn, name: line(body.name, 120), phone, login, password } };
}

/** Что лежит в счёте до оплаты: без открытого пароля. */
export type BuySignup = { company: string; country: string; inn: string; name: string; phone: string; login: string; pass_hash: string };
export function readSignup(raw: unknown): BuySignup | null {
  const s = (raw ?? {}) as Record<string, unknown>;
  const login = normLogin(s.login);
  if (!login || typeof s.pass_hash !== "string" || !s.pass_hash.startsWith("s1$")) return null;
  return {
    company: String(s.company ?? "").slice(0, 160) || login,
    country: countryOf(s.country)?.code ?? "RU",
    inn: String(s.inn ?? "").replace(/[^0-9A-Z]/g, "").slice(0, 20),
    name: String(s.name ?? "").slice(0, 120),
    phone: normPhone(String(s.phone ?? "")),
    login,
    pass_hash: s.pass_hash,
  };
}
