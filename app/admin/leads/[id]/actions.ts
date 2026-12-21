"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { requestIp, requireStaff } from "@/lib/admin/guard";
import { staffOffice, withOffice, type Office } from "@/lib/admin/office-context";
import { isPolishTeam } from "@/lib/admin/roles";
import { MAX_BODY, postMessage } from "@/lib/admin/messages";
import {
  completeReminder,
  createReminder,
  releaseLead,
  setAutoReminder,
  setStatus,
  takeLead,
  type OwnershipResult,
} from "@/lib/admin/ownership";
import { leadById } from "@/lib/admin/leads";
import { canEdit, canReveal, canSeeLead } from "@/lib/admin/ownership";
import { queueStaffReply, takeOverTalk, type StaffReplyError } from "@/lib/admin/outreach-talk-store";
import { record } from "@/lib/admin/audit";
import { decideTransfer, requestTransfer } from "@/lib/admin/transfers";
import { handledLabel, markLeadCards } from "@/lib/qualify/telegram";
import { assignAndNotify, attributeClientAndNotify } from "@/lib/partners/attribute";
import { setLeadInn } from "@/lib/partners/store";
import { writeToClient } from "@/lib/qualify/bot-inbox-store";
import { sendClaudery } from "@/lib/claudery/conversation";
import type { ReplyStatus } from "@/lib/claudery/dialog";
import type { BadLink } from "@/lib/admin/our-links";
import { trashLead } from "@/lib/admin/lead-trash-store";

/**
 * Переписать карточки лида в Telegram у всей команды.
 *
 * Лида берут не только кнопкой в боте, но и здесь, в панели. Без этого
 * вызова карточки у всех восьми оставались с живыми кнопками, хотя лид уже
 * в работе, — ровно то, что чинилось в боте.
 *
 * Через `after`: ответ действия — редирект, и ждать ради него девять правок
 * в Telegram незачем. `after` отрабатывает и после `redirect`.
 */
function syncCards(office: Office, leadId: string, status: string | null): void {
  after(async () => {
    try {
      await withOffice(office, () => markLeadCards(leadId, status));
    } catch (error) {
      console.error("карточки лида в Telegram не переписались", error);
    }
  });
}

/**
 * Результат действия едет обратно параметром в адресе, а не всплывающим
 * уведомлением. Причина простая: server action возвращает управление
 * редиректом, и любое состояние в памяти после него теряется. Параметр
 * переживает перезагрузку, и человек видит, чем кончилось, даже если
 * закрыл вкладку и открыл заново.
 */
function backTo(leadId: string, result: OwnershipResult, hash = ""): never {
  const status = result.ok ? "ok" : result.reason;
  redirect(`/admin/leads/${leadId}?r=${status}${hash}`);
}

function leadIdFrom(formData: FormData): string {
  const id = String(formData.get("lead") ?? "");
  if (!id) redirect("/admin");
  return id;
}

export async function take(formData: FormData) {
  const staff = await requireStaff();
  const leadId = leadIdFrom(formData);

  const result = await takeLead(leadId, staff, await requestIp());
  if (result.ok) syncCards(staffOffice(staff), leadId, handledLabel("take", staff));
  revalidatePath(`/admin/leads/${leadId}`);
  backTo(leadId, result);
}

/**
 * «🗑 Мусор» из карточки (lib/admin/lead-trash.ts): владелец и руководитель —
 * любой лид, менеджер — ничей или свой. Лида после этого нет — обратно в
 * список, результат плашкой сверху.
 */
export async function trashFromCard(formData: FormData) {
  const staff = await requireStaff();
  const leadId = leadIdFrom(formData);
  const result = await trashLead(leadId, staff, undefined, "panel");
  revalidatePath("/admin");
  if (result.ok) redirect("/admin?done=trashed");
  redirect(`/admin/leads/${leadId}?r=${result.reason === "gone" ? "gone" : result.reason === "failed" ? "failed" : "forbidden"}`);
}

export async function release(formData: FormData) {
  const staff = await requireStaff();
  const leadId = leadIdFrom(formData);

  const result = await releaseLead(leadId, staff, await requestIp());
  // Лид снова свободен — кнопки возвращаются: иначе карточки у команды
  // говорили бы «в работе» про лида, которого никто не ведёт.
  if (result.ok) syncCards(staffOffice(staff), leadId, null);
  revalidatePath(`/admin/leads/${leadId}`);
  backTo(leadId, result);
}

export async function changeStatus(formData: FormData) {
  const staff = await requireStaff();
  const leadId = leadIdFrom(formData);
  const status = String(formData.get("status") ?? "");

  const result = await setStatus(leadId, status, staff, await requestIp());
  // Карточку трогают только два перехода: отказ и возврат в новые. Остальные
  // случаются с лидом, который уже в работе, — его карточка и так говорит,
  // у кого он.
  if (result.ok && status === "dropped") syncCards(staffOffice(staff), leadId, handledLabel("drop", staff));
  if (result.ok && status === "new") syncCards(staffOffice(staff), leadId, null);
  revalidatePath(`/admin/leads/${leadId}`);
  backTo(leadId, result);
}

/**
 * Раскрытие контакта — POST, а не ссылка.
 *
 * Next заранее подгружает ссылки при наведении. Ссылка «показать контакт»
 * означала бы строку в журнале от того, что человек провёл мышью мимо, —
 * и журнал, где половина записей случайна, перестаёт что-либо значить.
 */
export async function revealContactAction(formData: FormData) {
  await requireStaff();
  const leadId = leadIdFrom(formData);
  redirect(`/admin/leads/${leadId}?contact=1#client-contact`);
}

/** Переписка открывается тем же POST-ом и по той же причине, что и контакт. */
export async function revealTranscriptAction(formData: FormData) {
  await requireStaff();
  const leadId = leadIdFrom(formData);
  if (formData.get("contact") === "1") redirect(`/admin/leads/${leadId}?contact=1&transcript=1#transcript`);
  redirect(`/admin/leads/${leadId}?transcript=1#transcript`);
}

export async function writeClauderyAction(leadId: string, text: string, nonce: string): Promise<ReplyStatus> {
  const staff = await requireStaff();
  if (isPolishTeam(staff) || typeof leadId !== "string" || typeof text !== "string" || typeof nonce !== "string") return "forbidden";
  const lead = await leadById(leadId);
  if (!lead || lead.source !== "claudery" || !canSeeLead(lead, staff) || !canReveal(lead, staff)) return "forbidden";
  const result = await sendClaudery(lead, staff, text, nonce, await requestIp());
  if (result === "sent") revalidatePath(`/admin/leads/${lead.id}`);
  return result;
}

/**
 * «Отвечать самому»: менеджер забирает у модели первичку по касанию.
 *
 * Право проверяется по лиду, а не по проспекту: разговор принадлежит тому,
 * за кем закреплён лид, и забрать его у модели может только он. Форма на
 * странице этого не решает — её видно только своим, но видимость правом не
 * является.
 */
export async function takeOverTalkAction(formData: FormData) {
  const staff = await requireStaff();
  if (isPolishTeam(staff)) redirect("/admin");
  const leadId = leadIdFrom(formData);
  const prospectId = String(formData.get("prospect") ?? "");

  const lead = await leadById(leadId);
  if (!lead || !canEdit(lead, staff) || !prospectId) redirect(`/admin/leads/${leadId}`);

  if (!(await takeOverTalk(prospectId, staff.id, leadId))) redirect(`/admin/leads/${leadId}`);
  await record("prospect.taken_over", {
    actorStaffId: staff.id,
    targetType: "prospect",
    targetId: prospectId,
    ip: await requestIp(),
    meta: { lead: leadId },
  });
  revalidatePath(`/admin/leads/${leadId}`);
  redirect(`/admin/leads/${leadId}#talk`);
}

/**
 * Ответ клиенту из «Первички по касанию»: уйдёт с рабочего аккаунта
 * разговора (queueStaffReply). Зовётся из чата карточки, а не формой: чат
 * не перезагружает страницу и сразу показывает «отправляется».
 */
export async function replyInTalkAction(
  leadId: string,
  prospectId: string,
  body: string,
): Promise<{ ok: true } | { ok: false; reason: StaffReplyError | "forbidden"; bad?: BadLink[] }> {
  const staff = await requireStaff();
  if (isPolishTeam(staff)) return { ok: false, reason: "forbidden" };
  const lead = await leadById(leadId);
  if (!lead || !canEdit(lead, staff) || !prospectId) return { ok: false, reason: "forbidden" };

  const result = await queueStaffReply({ prospectId, leadId, staffId: staff.id, body: String(body ?? "") });
  if (result.ok) {
    await record("prospect.staff_reply", {
      actorStaffId: staff.id,
      targetType: "prospect",
      targetId: prospectId,
      ip: await requestIp(),
      meta: { lead: leadId, chars: String(body ?? "").trim().length },
    });
    revalidatePath(`/admin/leads/${leadId}`);
  }
  return result;
}

/**
 * Одно поле ответа под лентой карточки (components/admin/lead-timeline.tsx):
 * куда уйдёт — выбрал человек, проверки — те же, что у прежних трёх полей.
 * Клиенту с рабочего аккаунта — replyInTalkAction; клиенту от бота — как
 * writeToClientAction (контакт должен быть открыт); заметка команде — как
 * sendMessageToThread. Ответ — кодом: страница сама подставит слова.
 */
export async function sendFromCardAction(
  leadId: string,
  channel: string,
  body: string,
  prospectId: string | null,
): Promise<{ ok: true } | { ok: false; reason: string; bad?: BadLink[] }> {
  if (channel === "touch") {
    if (!prospectId) return { ok: false, reason: "forbidden" };
    return replyInTalkAction(leadId, prospectId, body);
  }
  const staff = await requireStaff();
  const lead = await leadById(leadId);
  if (!lead) return { ok: false, reason: "forbidden" };
  if (channel === "bot") {
    if (lead.source === "claudery") return { ok: false, reason: "forbidden" };
    if (isPolishTeam(staff)) return { ok: false, reason: "forbidden" };
    if (!canReveal(lead, staff)) return { ok: false, reason: "forbidden" };
    const result = await writeToClient({ tgUsername: lead.tg_username, staff, text: String(body ?? "") });
    revalidatePath(`/admin/leads/${leadId}`);
    return result === "bot_sent" ? { ok: true } : { ok: false, reason: result };
  }
  if (channel !== "note") return { ok: false, reason: "forbidden" };
  // Заметку пишут те, кому лид виден (как страница карточки): менеджер в
  // чужой взятый лид не пишет.
  if (!canSeeLead(lead, staff)) return { ok: false, reason: "forbidden" };
  // Пустое поле кнопка не отправляет; пришло мимо неё — postMessage не запишет, ответ «не получилось».
  const ok = await postMessage(leadId, staff, String(body ?? "").slice(0, MAX_BODY), await requestIp());
  revalidatePath(`/admin/leads/${leadId}`);
  return ok ? { ok: true } : { ok: false, reason: "failed" };
}

export async function toggleAutoReminder(formData: FormData) {
  const staff = await requireStaff();
  const leadId = leadIdFrom(formData);
  const enabled = String(formData.get("enabled") ?? "") === "1";

  const result = await setAutoReminder(leadId, enabled, staff, await requestIp());
  revalidatePath(`/admin/leads/${leadId}`);
  backTo(leadId, result);
}

export async function addReminder(formData: FormData) {
  const staff = await requireStaff();
  const leadId = leadIdFrom(formData);

  const hours = Number.parseFloat(String(formData.get("hours") ?? ""));
  const note = String(formData.get("note") ?? "").trim().slice(0, 300);

  // Верхняя граница — год. Не из вредности: поле принимает то, что
  // напечатал человек, а «1е9» в часах уносит дату за пределы диапазона
  // timestamptz, и вставка падает уже в базе.
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 365) {
    backTo(leadId, { ok: false, reason: "failed" });
  }

  const ok = await createReminder(leadId, staff, {
    dueAt: new Date(Date.now() + hours * 3600_000).toISOString(),
    note: note || null,
    kind: "manual",
    ip: await requestIp(),
  });

  revalidatePath(`/admin/leads/${leadId}`);
  backTo(leadId, ok ? { ok: true } : { ok: false, reason: "failed" });
}

export async function finishReminder(formData: FormData) {
  const staff = await requireStaff();
  const leadId = leadIdFrom(formData);
  const reminderId = String(formData.get("reminder") ?? "");

  const ok = await completeReminder(reminderId, staff, await requestIp());
  revalidatePath(`/admin/leads/${leadId}`);
  backTo(leadId, ok ? { ok: true } : { ok: false, reason: "forbidden" });
}

/**
 * Передать лида коллеге.
 *
 * Менеджер этим действием просит, руководитель и владелец — передают сразу.
 * Различает не форма, а книга передач: форму можно отправить и мимо кнопки.
 */
export async function askTransfer(formData: FormData) {
  const staff = await requireStaff();
  const leadId = leadIdFrom(formData);
  const targetId = String(formData.get("to") ?? "");
  const note = String(formData.get("note") ?? "");

  const result = await requestTransfer(leadId, targetId, note, staff, await requestIp());
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath("/admin");

  if (!result.ok) redirect(`/admin/leads/${leadId}?r=${result.reason}`);
  // Передал сам — лид уже не его, и смотреть на него больше незачем.
  redirect(result.moved ? "/admin?r=moved" : `/admin/leads/${leadId}?r=asked`);
}

/** Решение руководителя или владельца по просьбе. */
export async function decideTransferAction(formData: FormData) {
  const staff = await requireStaff();
  const leadId = leadIdFrom(formData);
  const transferId = String(formData.get("transfer") ?? "");
  const decision = String(formData.get("decision") ?? "") === "approved" ? "approved" : "declined";

  const result = await decideTransfer(transferId, decision, staff, await requestIp());
  revalidatePath(`/admin/leads/${leadId}`);
  revalidatePath("/admin");
  redirect(
    result.ok
      ? `/admin/leads/${leadId}?r=${decision === "approved" ? "approved" : "declined"}`
      : `/admin/leads/${leadId}?r=${result.reason}`,
  );
}

/**
 * «Промокод или кто привёл» в карточке лида. Вписать может тот, у кого лид,
 * руководитель и владелец — как ИНН. Лид уже чей-то — не перезаписывается
 * (lib/partners/store.ts, assignLeadPartner).
 */
export async function savePartnerAction(formData: FormData) {
  const staff = await requireStaff();
  if (isPolishTeam(staff)) redirect("/admin");
  const leadId = leadIdFrom(formData);
  const lead = await leadById(leadId);
  if (!lead) redirect("/admin");
  if (!canEdit(lead, staff)) redirect(`/admin/leads/${leadId}?pr=forbidden#partner`);

  let code = "failed";
  try {
    const result = await assignAndNotify(leadId, String(formData.get("promo") ?? ""), staff, await requestIp());
    code = result.ok ? (result.attribution.reason ? "void" : "ok") : result.reason === "offline" ? "failed" : result.reason;
  } catch (error) {
    console.error("partners: промокод из карточки лида", error);
  }
  revalidatePath(`/admin/leads/${leadId}`);
  redirect(`/admin/leads/${leadId}?pr=${code}#partner`);
}

/**
 * ИНН компании в карточке лида. Вписать может тот, у кого лид, руководитель
 * и владелец — как и всё остальное в карточке. Вписанный ИНН сразу
 * сверяется с клиентами, которых партнёры закрепили вручную: совпал — лид
 * становится клиентом партнёра, партнёру уходит сообщение.
 */
export async function saveInnAction(formData: FormData) {
  const staff = await requireStaff();
  const leadId = leadIdFrom(formData);
  const lead = await leadById(leadId);
  if (!lead) redirect("/admin");
  if (!canEdit(lead, staff)) redirect(`/admin/leads/${leadId}?inn=forbidden#inn`);

  const result = await setLeadInn(leadId, String(formData.get("inn") ?? ""));
  if (!result.ok) redirect(`/admin/leads/${leadId}?inn=${result.reason === "invalid" ? "bad" : "failed"}#inn`);

  await record("lead.inn_set", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: leadId,
    ip: await requestIp(),
    meta: { inn: result.inn },
  });
  // Уведомление партнёру не должно ронять сохранение.
  let claimed = false;
  if (result.inn && !isPolishTeam(staff)) {
    try {
      claimed = Boolean(await attributeClientAndNotify(leadId));
    } catch (error) {
      console.error("partners: закрепление по ИНН из карточки", error);
    }
  }
  revalidatePath(`/admin/leads/${leadId}`);
  redirect(`/admin/leads/${leadId}?inn=${claimed ? "client" : "saved"}#inn`);
}
