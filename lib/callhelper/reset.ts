import { normPhone } from "@/lib/callhelper/trial";

/**
 * DevUz CallHelper — руководитель сам восстанавливает пароль кабинета
 * (аудит перед запуском, 02.12.2026: до этого пароль сбрасывал только
 * владелец). Почты у сервиса нет, поэтому подтверждение — номер телефона
 * через бота студии, как при регистрации: Telegram передаёт только свой
 * номер, и он должен совпасть с номером кабинета. Здесь разбор и тексты,
 * база и бот — reset-store.ts.
 */

/** `t.me/<бот>?start=chp<токен>`. Длина с приставкой не совпадает с регистрацией (`ch` + 24). */
export const RESET_START = "chp";
const TOKEN = /^[a-z0-9]{24}$/;

export function resetTokenOf(payload: string | null | undefined): string | null {
  const p = String(payload ?? "").trim();
  if (!p.startsWith(RESET_START)) return null;
  const token = p.slice(RESET_START.length);
  return TOKEN.test(token) ? token : null;
}

export const RESET_TTL_MS = 30 * 60 * 1000;
/** С адреса за 10 минут и на одну почту за час. */
export const RESET_IP_LIMIT = 4;
export const RESET_LOGIN_LIMIT = 3;

export type ResetPending = { token: string; login: string; at: number };

export function readReset(payload: unknown): ResetPending | null {
  const p = (payload && typeof payload === "object" ? payload : null) as Record<string, unknown> | null;
  if (!p || typeof p.token !== "string" || !TOKEN.test(p.token) || typeof p.login !== "string") return null;
  const at = Number(p.at);
  return Number.isFinite(at) ? { token: p.token, login: p.login.slice(0, 120), at } : null;
}

export const resetAlive = (p: ResetPending, now: number) => now - p.at < RESET_TTL_MS;

/** Номер из Telegram совпал с одним из номеров кабинета. Пустые номера не совпадают никогда. */
export function phoneMatches(shared: string, known: Array<string | null | undefined>): boolean {
  const mine = normPhone(shared);
  return !!mine && known.some((k) => normPhone(String(k ?? "")) === mine);
}

/** Тексты бота, HTML Telegram. Про «нет такой почты» бот не говорит: чужую почту так не проверить. */
export const RESET_BOT = {
  ask: "Восстановление пароля кабинета DevUz CallHelper.\n\nНажмите кнопку внизу: Telegram передаст нам ваш номер. Он должен совпасть с номером, на который заведён кабинет.",
  button: "📱 Подтвердить мой номер",
  stale: "Ссылка устарела. Нажмите «Забыли пароль?» на странице входа в кабинет ещё раз.",
  foreign: "Нужен ваш собственный номер. Нажмите кнопку «📱 Подтвердить мой номер» внизу, а не отправляйте контакт из списка.",
  nomatch: "Этот номер не совпал с номером кабинета, пароль не менялся. Если кабинет заведён на другой номер, откройте бота с того Telegram или напишите нам сюда.",
  failed: "Не получилось сменить пароль. Попробуйте ещё раз через минуту или напишите нам сюда.",
  done: (login: string, password: string, cabinetUrl: string) =>
    [
      "Пароль сменён.",
      "",
      `Логин: <code>${/^\d+$/.test(login) ? "+" : ""}${login}</code>`,
      `Новый пароль (показываем один раз):\n<code>${password}</code>`,
      "",
      `Войдите в кабинет: ${cabinetUrl}`,
      "После входа задайте свой пароль в «Настройках». Все прежние входы в кабинет закрыты.",
    ].join("\n"),
} as const;
