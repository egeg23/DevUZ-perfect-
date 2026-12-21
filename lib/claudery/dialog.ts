import type { ChatMessage } from "@/lib/qualify/types";
import type { Flow } from "@/lib/claudery/flow";

export type OrderRef = { id: string; request_no: string | null; source: string };
export type DialogLine = ChatMessage & { clauderyMessageId?: number };
type TelegramRefusal = {
  outcome: "botBlocked" | "accountInactive" | "startNeeded" | "chatNotFound" | "telegramDenied" |
    "botSetup" | "rateLimited" | "telegramRejected" | "unconfirmed";
  code: number | null;
  retryAfter?: number;
};
export type ReplyStatus = "sent" | "sentUnlogged" | "unavailable" | "invalid" | "badLink" | "unconfirmed" |
  "forbidden" | "beforeSend" | "botSetup" | TelegramRefusal;

/** Только для ok=false. Не передаём сырой ответ Telegram в карточку или журнал. */
export function telegramRefusal(error: {
  error_code?: unknown; description?: unknown; parameters?: { retry_after?: unknown } | null;
}, httpStatus: number): TelegramRefusal {
  const validCode = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 400 && n < 600;
  const code = validCode(error.error_code) ? error.error_code : validCode(httpStatus) ? httpStatus : null;
  const reason = typeof error.description === "string" ? error.description.trim() : "";
  if (code === 429) {
    const seconds = error.parameters?.retry_after;
    return typeof seconds === "number" && Number.isSafeInteger(seconds) && seconds > 0
      ? { outcome: "rateLimited", code, retryAfter: seconds } : { outcome: "rateLimited", code };
  }
  if (code === 401) return { outcome: "botSetup", code };
  if (code === 403) {
    if (/^(?:Forbidden: )?bot was blocked by the user$/i.test(reason)) return { outcome: "botBlocked", code };
    if (/^(?:Forbidden: )?user is deactivated$/i.test(reason)) return { outcome: "accountInactive", code };
    if (/^(?:Forbidden: )?bot can't initiate conversation with a user$/i.test(reason)) return { outcome: "startNeeded", code };
    return { outcome: "telegramDenied", code };
  }
  if (code === 400 && /^(?:Bad Request: )?chat not found$/i.test(reason)) return { outcome: "chatNotFound", code };
  if (code && code >= 500) return { outcome: "unconfirmed", code };
  return { outcome: "telegramRejected", code };
}

export function matchesOrder(lead: OrderRef, flow: Flow | null, order: {
  leadId: string | null; requestNo: string; chatId: number;
} | null): boolean {
  return Boolean(lead.source === "claudery" && lead.id && lead.request_no &&
    order && Number.isSafeInteger(order.chatId) && order.chatId > 0 &&
    order.leadId === lead.id && order.requestNo === lead.request_no &&
    flow?.leadId === lead.id && flow.requestNo === lead.request_no);
}

/** Telegram может не вернуть username. Имя из профиля никогда не превращаем в адрес. */
export function telegramNick(raw?: string | null): string | null {
  const name = raw?.trim().replace(/^@/, "");
  return name && /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(name) ? `@${name}` : null;
}

export function acceptsReply(lines: readonly DialogLine[], replyTo?: number): boolean {
  return lines.some((line) => line.role === "assistant" && Boolean(line.clauderyMessageId) &&
    (replyTo == null || replyTo === line.clauderyMessageId));
}

/** В старых заявках бот дописывал контакт в обычные заметки. */
export function orderNotes(text: string | null): string | null {
  return text?.replace(/\s*Написать клиенту в Telegram: (?:tg:\d+|@[A-Za-z0-9_]+)\./g, "").trim() || null;
}
