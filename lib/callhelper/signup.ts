import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

import { partyOf, taxIdOf, type Party } from "@/lib/callhelper/party";
import type { TrialVerdict } from "@/lib/callhelper/trial";

/**
 * DevUz CallHelper — регистрация колл-центра без владельца (владелец,
 * 26.11.2026: «Делай пока все остальное»). Здесь только разбор и тексты,
 * без базы и сети; база и бот — signup-store.ts.
 *
 * Путь (владелец, 22.12.2026: «девуз бот > поделиться номером телефона >
 * выслать код. Логин будет номер телефона которым поделился»): форма на
 * странице продукта (физлицо: имя; компания: название, налоговый номер, имя) → ссылка в бота
 * студии → человек делится своим номером кнопкой Telegram → правила пробного
 * (trial.ts) → бот присылает код из шести цифр → человек вводит его на сайте и
 * придумывает пароль → кабинет открыт, логин — этот номер. Ключ для
 * расширения показывается на сайте и приходит в тот же чат, один раз.
 */

/** `t.me/<бот>?start=ch<токен>`: токен из 24 знаков. */
export const SIGNUP_START = "ch";
const TOKEN = /^[a-z0-9]{24}$/;

export function newSignupToken(): string {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  for (const b of randomBytes(24)) out += abc[b % abc.length];
  return out;
}

/** Токен из payload `/start`, если это регистрация CallHelper. */
export function signupTokenOf(payload: string | null | undefined): string | null {
  const p = String(payload ?? "").trim();
  if (!p.startsWith(SIGNUP_START)) return null;
  const token = p.slice(SIGNUP_START.length);
  return TOKEN.test(token) ? token : null;
}

/** Сколько живёт незаконченная регистрация. */
export const SIGNUP_TTL_MS = 30 * 60 * 1000;
/** С одного адреса и на всех за сутки: форма открыта всем. */
export const SIGNUP_IP_LIMIT = 5;
export const SIGNUP_DAY_CAP = 60;

/** Код из бота: сколько живёт, сколько раз можно ошибиться и сколько раз прислать новый. */
export const CODE_TTL_MS = 10 * 60 * 1000;
export const CODE_TRIES = 5;
export const CODE_SENDS = 5;

/** `company` у физлица — его имя: так кабинет подписан и у него, и в панели. */
export type SignupForm = { party: Party; company: string; inn: string; name: string };
export type SignupError = "company" | "inn" | "name" | "consent";

const clean = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Поля формы. Согласие с офертой и обработкой данных обязательно и заранее не отмечено. */
export function parseSignup(raw: unknown): { ok: true; form: SignupForm } | { ok: false; error: SignupError } {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const party = partyOf(b.party);
  const name = clean(b.name, 80);
  const company = party === "person" ? name : clean(b.company, 160);
  if (company.length < 2) return { ok: false, error: party === "person" ? "name" : "company" };
  const inn = party === "person" ? "" : taxIdOf(b.inn);
  if (!inn && party === "company") return { ok: false, error: "inn" };
  if (b.consent !== true) return { ok: false, error: "consent" };
  return { ok: true, form: { party, company, inn, name } };
}

/** Незаконченная регистрация, как она лежит в базе. */
export type Pending = SignupForm & { token: string; ipHash: string; device: string; at: number; code?: PendingCode };

/** Номер подтверждён, код отправлен. Сам код не хранится, только отпечаток. */
export type PendingCode = { hash: string; at: number; tries: number; sends: number; phone: string; tg: number; chat: number };

export const newCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const codeHash = (token: string, code: string): string => createHash("sha256").update(`${token}:${code}`).digest("hex");
export const cleanCode = (raw: unknown): string => {
  const d = String(raw ?? "").replace(/\D/g, "");
  return d.length === 6 ? d : "";
};
export const codeAlive = (c: PendingCode, now: number): boolean => now - c.at < CODE_TTL_MS && c.tries < CODE_TRIES;
export function codeFits(token: string, c: PendingCode, code: string): boolean {
  const want = Buffer.from(c.hash, "hex");
  const got = Buffer.from(codeHash(token, code), "hex");
  return want.length === got.length && timingSafeEqual(want, got);
}

function readCode(raw: unknown): PendingCode | undefined {
  const c = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!c || typeof c.hash !== "string" || !/^[0-9a-f]{64}$/.test(c.hash)) return undefined;
  const [at, tries, sends, tg, chat] = [c.at, c.tries, c.sends, c.tg, c.chat].map(Number);
  const phone = String(c.phone ?? "").replace(/\D/g, "");
  return [at, tries, sends, tg, chat].every(Number.isFinite) && phone ? { hash: c.hash, at, tries, sends, phone, tg, chat } : undefined;
}

export function readPending(payload: unknown): Pending | null {
  const p = (payload && typeof payload === "object" ? payload : null) as Record<string, unknown> | null;
  if (!p || typeof p.token !== "string" || !TOKEN.test(p.token)) return null;
  const at = Number(p.at);
  if (!Number.isFinite(at)) return null;
  return {
    token: p.token,
    party: partyOf(p.party),
    company: clean(p.company, 160),
    inn: clean(p.inn, 20),
    name: clean(p.name, 80),
    ipHash: clean(p.ipHash, 64),
    device: clean(p.device, 64),
    at,
    code: readCode(p.code),
  };
}

export const pendingAlive = (p: Pending, now: number) => now - p.at < SIGNUP_TTL_MS;

/** Токен из адреса страницы и тела запроса. */
export const signupToken = (raw: unknown): string | null => (typeof raw === "string" && TOKEN.test(raw) ? raw : null);

/** Тексты бота. По-русски: продукт только русский. HTML Telegram. */
export const SIGNUP_BOT = {
  ask: (company: string) =>
    `Регистрация в DevUz CallHelper: <b>${company}</b>.\n\nПодтвердите номер телефона: нажмите кнопку внизу, Telegram передаст его нам. Номер станет логином в кабинет, а сюда придёт код для сайта.`,
  button: "📱 Подтвердить мой номер",
  code: (code: string, phone: string, url: string) =>
    [
      `Ваш код: <code>${code}</code>`,
      "",
      `Введите его на странице, где заполняли форму, и придумайте пароль. Вкладка закрылась? Откройте: ${url}`,
      "",
      `Логин в кабинет: ваш номер +${phone}. Код действует 10 минут, никому его не сообщайте.`,
    ].join("\n"),
  stale: "Ссылка регистрации устарела. Заполните форму на странице CallHelper ещё раз, это минута.",
  closed: "Регистрация в CallHelper сейчас закрыта. Напишите сюда, что вы колл-центр и сколько у вас операторов: ответим.",
  many: "Кодов отправлено слишком много. Заполните форму на странице CallHelper ещё раз.",
  foreign: "Нужен ваш собственный номер. Нажмите кнопку «📱 Подтвердить мой номер» внизу, а не отправляйте контакт из списка.",
  failed: "Не получилось завести доступ. Попробуйте ещё раз через минуту или напишите нам сюда.",
  done: (key: string, phone: string, days: number, minutes: number, extUrl: string, cabinetUrl: string) =>
    [
      "Готово, кабинет открыт.",
      "",
      `Логин: <code>+${phone}</code>, пароль тот, что вы придумали на сайте.`,
      `Ключ для расширения (показываем один раз, сохраните):\n<code>${key}</code>`,
      "",
      `Пробный период: ${days} дня и ${minutes} минут разговора. Отсчёт начнётся с первого звонка.`,
      "",
      `1. Поставьте расширение для Chrome: ${extUrl}`,
      `2. Сценарии и итоги звонков: ${cabinetUrl}`,
      "",
      "Ключ никому не пересылайте: по нему идут ваши минуты.",
    ].join("\n"),
  refused: (reason: Exclude<TrialVerdict, { ok: true }>["reason"]) =>
    ({
      inn: "Налоговый номер компании не прошёл проверку. Заполните форму на сайте ещё раз.",
      phone: "Telegram не передал номер. Нажмите кнопку «📱 Подтвердить мой номер» ещё раз.",
      used: "Эта компания, номер или Telegram уже пользовались пробным периодом. Напишите сюда, подключим тариф.",
      device: "С этого устройства недавно уже брали пробный период. Напишите сюда, подключим тариф.",
      ip: "Из вашей сети недавно уже брали пробный период. Напишите сюда, подключим тариф.",
    })[reason],
} as const;
