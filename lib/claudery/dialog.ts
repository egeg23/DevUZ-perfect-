import type { ChatMessage } from "@/lib/qualify/types";
import type { Flow } from "@/lib/claudery/flow";

export type OrderRef = { id: string; request_no: string | null; source: string };
export type DialogLine = ChatMessage & { clauderyMessageId?: number };
export type ReplyStatus = "sent" | "sentUnlogged" | "unavailable" | "invalid" | "badLink" | "unconfirmed" | "forbidden";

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
