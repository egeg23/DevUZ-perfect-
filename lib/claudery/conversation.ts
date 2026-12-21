import { record } from "@/lib/admin/audit";
import { badOurLinks } from "@/lib/admin/our-links";
import { acceptsReply, matchesOrder, telegramNick, telegramRefusal, type DialogLine, type OrderRef, type ReplyStatus } from "@/lib/claudery/dialog";
import type { Flow } from "@/lib/claudery/flow";
import { appSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";

/** Ищем только текущий личный чат этого заказа. Не берём адрес из формы, заметок или ника. */
async function activeChat(lead: OrderRef): Promise<number | null> {
  const db = serviceClient();
  if (!db || lead.source !== "claudery" || !lead.request_no) return null;
  const { data } = await db.from("stats_snapshots").select("key, payload")
    .like("key", "claudery-flow:%").eq("payload->>leadId", lead.id)
    .eq("payload->>requestNo", lead.request_no).maybeSingle();
  const flow = data?.payload as Flow | undefined;
  const token = flow?.order?.token;
  if (!flow || !token || !/^[a-f0-9]{32}$/.test(token)) return null;
  const { data: row } = await db.from("stats_snapshots").select("payload")
    .eq("key", `claudery-order:${token}`).maybeSingle();
  const order = row?.payload;
  if (!order || data?.key !== `claudery-flow:${order.chatId}` || !matchesOrder(lead, flow, order)) return null;
  return order.chatId;
}

/** Открытие контакта может только читать Telegram. Не подставляем старый ник после его смены. */
export async function clauderyContact(lead: OrderRef) {
  const chatId = await activeChat(lead);
  if (!chatId) return null;
  const token = await appSecret("CLAUDERY_BOT_TOKEN");
  if (!token) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getChat`, {
      method: "POST", cache: "no-store", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId }), signal: AbortSignal.timeout(2500),
    });
    const { ok, result } = await res.json();
    if (ok && result?.id === chatId && result.type === "private") {
      return { nick: telegramNick(result.username), checked: true };
    }
  } catch { /* Сбой проверки ника не меняет подтверждённый адрес заказа. */ }
  return { nick: null, checked: false };
}

/** Сохраняем реплики в штатной закрытой переписке. Сравнение по свободному
 * индексу защищает от потери одновременного ответа без текста в URL запроса. */
async function appendLine(lead: OrderRef, line: DialogLine, replyTo?: number): Promise<boolean> {
  const db = serviceClient();
  if (!db || !lead.request_no || lead.source !== "claudery") return false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data } = await db.from("leads").select("transcript").eq("id", lead.id)
      .eq("office", "uz_ge").eq("request_no", lead.request_no).eq("source", "claudery").maybeSingle();
    if (!Array.isArray(data?.transcript)) return false;
    const lines: DialogLine[] = data.transcript;
    if (line.role === "user" && !acceptsReply(lines, replyTo)) return false;
    if (lines.some((l) => l.clauderyMessageId === line.clauderyMessageId)) return true;
    const write = await db.from("leads").update({ transcript: [...lines, line] })
      .eq("id", lead.id).eq("office", "uz_ge").eq("source", "claudery").eq("request_no", lead.request_no)
      .is(`transcript->${lines.length}`, null).select("id").maybeSingle();
    if (write.error) return false;
    if (write.data) return true;
  }
  return false;
}

/** Авторизацию и office проверяет серверное действие. Никаких повторов POST после тайм-аута. */
export async function sendClaudery(lead: OrderRef, staff: { id: string; display_name: string },
  text: string, nonce: string, ip: string): Promise<ReplyStatus> {
  const body = text.trim();
  if (!body || body.length > 3500 || !/^[a-f0-9-]{36}$/.test(nonce)) return "invalid";
  if (badOurLinks(body).length) return "badLink";
  const db = serviceClient();
  if (!db) return "beforeSend";
  const chatId = await activeChat(lead);
  if (!chatId) return "unavailable";
  const token = await appSecret("CLAUDERY_BOT_TOKEN");
  if (!token) return "botSetup";
  // Один идентификатор на нажатие. Повторный POST с тем же идентификатором безопасен.
  const claim = await db.from("stats_snapshots").insert({
    key: `claudery-send:${lead.id}:${nonce}`, payload: {}, computed_at: new Date().toISOString(),
  });
  if (claim.error) return claim.error.code === "23505" ? "unconfirmed" : "beforeSend";
  let outcome: ReplyStatus = "unconfirmed";
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: body, link_preview_options: { is_disabled: true },
        reply_markup: { force_reply: true } }),
      signal: AbortSignal.timeout(12000),
    });
    const response = await res.json();
    const { ok, result } = response;
    if (ok === false) outcome = telegramRefusal(response, res.status);
    if (res.ok && ok === true && result?.chat?.id === chatId && Number.isSafeInteger(result.message_id) && result.message_id > 0) {
      outcome = "sentUnlogged";
      if (await appendLine(lead, { role: "assistant", content: `[${staff.display_name}] ${body}`, clauderyMessageId: result.message_id })) outcome = "sent";
    }
  } catch { /* Не печатаем адрес с токеном и не повторяем возможную отправку. */ }
  const meta = typeof outcome === "string" ? { outcome } : outcome;
  await record("claudery.replied", { actorStaffId: staff.id, targetType: "lead", targetId: lead.id, ip, meta });
  return outcome;
}

export async function receiveClaudery(chatId: number, messageId: number, text: string, replyTo?: number): Promise<boolean> {
  if (!Number.isSafeInteger(messageId) || messageId <= 0 || !text.trim() || text.trimStart().startsWith("/")) return false;
  const db = serviceClient();
  if (!db) return false;
  const { data } = await db.from("stats_snapshots").select("payload").eq("key", `claudery-flow:${chatId}`).maybeSingle();
  const flow = data?.payload as Flow | undefined;
  if (!flow?.leadId || !flow.requestNo || !["pay", "paid"].includes(flow.step)) return false;
  const lead = { id: flow.leadId, request_no: flow.requestNo, source: "claudery" };
  if (await activeChat(lead) !== chatId) return false;
  return appendLine(lead, { role: "user", content: text.slice(0, 4096), clauderyMessageId: messageId }, replyTo);
}
