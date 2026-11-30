import { MAX_MESSAGE_CHARS, MAX_TURNS } from "@/lib/qualify/engine";
import { rateLimit } from "@/lib/qualify/limiter";
import type { ChatMessage } from "@/lib/qualify/types";

/**
 * Поток сообщений клиента в личку бота студии.
 *
 * Каждое обычное сообщение клиента — вызов модели первички (Opus) и строка
 * «📩 Обращение в бота» владельцу и руководителю. Без предела один чат,
 * присылающий сотни сообщений, жёг бы деньги на модели и заваливал команду
 * уведомлениями. Сотрудников, команды и кнопки предел не касается: он стоит
 * только перед первичкой и пересылкой вещей клиента.
 */

/** Всплеск: столько сообщений за десять минут. */
export const BOT_BURST = { limit: 20, windowMs: 10 * 60_000 };
/** Сутки: больше этого живой клиент боту не пишет. */
export const BOT_DAY = { limit: 150, windowMs: 24 * 3600_000 };

/**
 * ok — отвечаем как обычно; tell — предел только что превышен, клиенту один
 * раз короткая просьба подождать; quiet — уже сказали, молчим до конца окна.
 */
export type FloodVerdict = "ok" | "tell" | "quiet";

export function botFlood(chatId: number): FloodVerdict {
  const burst = rateLimit(`tg-bot:${chatId}`, BOT_BURST);
  const day = rateLimit(`tg-bot-day:${chatId}`, BOT_DAY);
  if (burst.ok && day.ok) return "ok";
  // Просьбу подождать — раз за окно, которое закрыло: иначе ответ на каждое
  // сообщение сам становится потоком.
  const windowMs = day.ok ? BOT_BURST.windowMs : BOT_DAY.windowMs;
  const told = rateLimit(`tg-bot-told:${chatId}:${day.ok ? "burst" : "day"}`, { limit: 1, windowMs });
  return told.ok ? "tell" : "quiet";
}

/** Текст клиента — той же длины, что в чате на сайте. */
export function clipClientText(text: string): string {
  return text.slice(0, MAX_MESSAGE_CHARS);
}

/**
 * Модели — только последние MAX_TURNS реплик, как в чате на сайте, и
 * начиная со слов клиента: разговор для модели не может начинаться с её
 * собственной реплики.
 */
export function lastTurns<T extends ChatMessage>(history: T[], max = MAX_TURNS): T[] {
  if (history.length <= max) return history;
  const tail = history.slice(-max);
  const first = tail.findIndex((m) => m.role === "user");
  return first > 0 ? tail.slice(first) : tail;
}
