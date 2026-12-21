"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { ContractStage } from "@/content/contract";
import { requestIp, requireAdmin, requireStaff } from "@/lib/admin/global-guard";
import {
  confirmInvoicePayment,
  issueAccessLink,
  issueInvoice,
  markPaid,
  unmarkPaid,
  type PaidResult,
} from "@/lib/admin/invoice-store";
import {
  approveContract,
  createContract,
  setComposition,
  updateDraft,
  voidContract,
} from "@/lib/admin/contract-store";
import { compose, extrasFrom, planById, type Composition } from "@/lib/admin/mockup-plan";
import { detailsOf, parseRequisites } from "@/lib/admin/requisites-parse";
import {
  attachEstimate,
  attachSignedScan,
  setEstimateFromText,
  returnForRevision,
  sendForSignature,
  setDeadline,
} from "@/lib/admin/contract-store";
import { saveSignature } from "@/lib/admin/signature";
import { MAX_ESTIMATE_BYTES, MAX_SIGNED_SCAN_BYTES } from "@/lib/admin/upload-limits";
import { siteUrl } from "@/lib/seo";

/**
 * Этапы приходят из формы тремя параллельными списками полей.
 *
 * Разбираются в объекты здесь и с отбраковкой пустых строк: человек
 * добавляет строки кнопкой и часть оставляет незаполненной. Пустая строка,
 * доехавшая до базы, ломает сумму долей и выясняется это при подтверждении.
 */
function stagesFrom(formData: FormData): ContractStage[] {
  const titles = formData.getAll("stage_title").map(String);
  const percents = formData.getAll("stage_percent").map(String);
  const days = formData.getAll("stage_days").map(String);

  const out: ContractStage[] = [];
  for (let i = 0; i < titles.length; i++) {
    const title = titles[i]?.trim() ?? "";
    const percent = Number(percents[i]);
    const workdays = Number.parseInt(days[i] ?? "", 10);
    if (!title && !Number.isFinite(percent)) continue;
    out.push({
      title,
      percent: Number.isFinite(percent) ? percent : 0,
      workdays: Number.isFinite(workdays) ? workdays : 0,
    });
  }
  return out;
}

function amountFrom(value: FormDataEntryValue | null): number {
  const parsed = Number(String(value ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * «Состав из макета» из формы: макет, галочки допов, до трёх своих строк.
 * Не выбран макет — null, договор готовится как раньше.
 */
function compositionFrom(formData: FormData): Composition | null {
  const plan = planById(String(formData.get("plan") ?? ""));
  if (!plan) return null;
  const extras = extrasFrom(formData.getAll("extra_title").map(String), formData.getAll("extra_price").map(String));
  return compose(plan, formData.getAll("addon").map(String), extras);
}

/**
 * Поля заказчика: что человек вписал в поле, то и идёт; пустое поле
 * берётся из «Вставить реквизиты» тем же разбором, что раскладывает текст
 * в браузере (lib/admin/requisites-parse.ts). Пусто и там — пусто.
 */
function clientFrom(formData: FormData) {
  const field = (name: string) => String(formData.get(name) ?? "").trim();
  const parsed = parseRequisites(String(formData.get("requisites") ?? ""));
  return {
    clientName: field("client_name") || parsed.name,
    clientDetails: field("client_details") || detailsOf(parsed),
    clientTaxId: field("client_tax_id") || parsed.taxId,
    clientBankName: field("client_bank_name") || parsed.bank,
    clientAccount: field("client_account") || parsed.account,
    clientMfo: field("client_mfo") || parsed.mfo,
  };
}

export async function prepareContract(formData: FormData) {
  const staff = await requireStaff();
  const projectId = String(formData.get("project_id") ?? "");
  const comp = compositionFrom(formData);

  const result = await createContract(
    {
      projectId,
      signedDate: String(formData.get("signed_date") ?? "").slice(0, 10),
      ...clientFrom(formData),
      // Состав из макета главнее полей: сумма и предмет считаются из него.
      subject: comp?.subject ?? String(formData.get("subject") ?? ""),
      amountUsd: comp?.amountUsd ?? amountFrom(formData.get("amount")),
      stages: stagesFrom(formData),
      estimateItems: comp?.items,
      deadlineText: comp?.deadline ?? null,
    },
    staff,
  );

  revalidatePath(`/admin/projects/${projectId}`);
  // Договор у проекта уже был — открываем его и говорим об этом.
  if (result.ok) redirect(`/admin/contracts/${result.id}${result.existed ? "?existed=1" : ""}`);
  // Причину — в адрес кодами: карточка проекта покажет её над формой на
  // языке панели (content/admin-panel/contracts.ts).
  const detail = result.problems?.length ? `&detail=${encodeURIComponent(result.problems.join(","))}` : "";
  redirect(`/admin/projects/${projectId}?contract=${result.why}${detail}#contract`);
}

export async function editContract(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");

  const result = await updateDraft(
    id,
    {
      signedDate: String(formData.get("signed_date") ?? "").slice(0, 10) || undefined,
      clientName: String(formData.get("client_name") ?? ""),
      clientDetails: String(formData.get("client_details") ?? ""),
      clientTaxId: String(formData.get("client_tax_id") ?? ""),
      clientBankName: String(formData.get("client_bank_name") ?? ""),
      clientAccount: String(formData.get("client_account") ?? ""),
      clientMfo: String(formData.get("client_mfo") ?? ""),
      subject: String(formData.get("subject") ?? ""),
      amountUsd: amountFrom(formData.get("amount")),
      stages: stagesFrom(formData),
    },
    staff,
  );

  revalidatePath(`/admin/contracts/${id}`);
  redirect(result.ok ? `/admin/contracts/${id}` : `/admin/contracts/${id}?error=${result.why}`);
}

/** «Состав из макета» в черновике: смета, сумма, предмет и срок кнопкой. */
export async function composeContract(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");
  const comp = compositionFrom(formData);
  const result = comp ? await setComposition(id, comp, staff) : { ok: false as const, why: "invalid" as const };
  revalidatePath(`/admin/contracts/${id}`);
  redirect(result.ok ? `/admin/contracts/${id}?composed=1` : `/admin/contracts/${id}?error=${result.why}`);
}

/**
 * Реквизиты заказчика в черновике. Только поля заказчика: сумма, предмет и
 * этапы не трогаются (updateDraft меняет то, что ему передали).
 */
export async function saveClientDetails(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");
  const result = await updateDraft(id, clientFrom(formData), staff);
  revalidatePath(`/admin/contracts/${id}`);
  redirect(result.ok ? `/admin/contracts/${id}` : `/admin/contracts/${id}?error=${result.why}`);
}

/**
 * Подтверждение владельцем.
 *
 * `requireAdmin` здесь дублирует проверку внутри `approveContract`, и это
 * намеренно: одна проверка отвечает за «кто вообще вошёл», вторая — за
 * «кому можно это действие». Убрать любую из них можно только вместе с
 * пониманием, зачем она стояла.
 */
export async function confirmContract(formData: FormData) {
  const staff = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const result = await approveContract(id, staff);

  // Счёт рождается вместе с подписью, а не отдельной кнопкой «а теперь
  // выставьте счёт»: этот шаг и есть тот, который забывают, а потом
  // выясняют, почему заказчик не платит. Счёт на первый этап — по договору
  // каждый этап оплачивается авансом в 100%.
  if (result.ok) await issueInvoice(id, 0, staff);

  revalidatePath(`/admin/contracts/${id}`);
  if (result.ok) redirect(`/admin/contracts/${id}`);
  // Список незаполненного уезжает в адрес, чтобы владелец увидел всё сразу,
  // а не выяснял по одному.
  const detail = result.problems?.length ? `&detail=${encodeURIComponent(result.problems.join(","))}` : "";
  redirect(`/admin/contracts/${id}?error=${result.why}${detail}`);
}

export async function cancelContract(formData: FormData) {
  const staff = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const result = await voidContract(id, String(formData.get("reason") ?? ""), staff);
  revalidatePath(`/admin/contracts/${id}`);
  redirect(result.ok ? `/admin/contracts/${id}` : `/admin/contracts/${id}?error=${result.why}`);
}

/** Загрузка подписи. Только владелец: это его подпись. */
export async function uploadSignature(formData: FormData) {
  await requireAdmin();
  const file = formData.get("signature");
  if (!(file instanceof File) || file.size === 0) redirect("/admin/contracts?error=nofile");

  const result = await saveSignature(await file.arrayBuffer());
  revalidatePath("/admin/contracts");
  redirect(result.ok ? "/admin/contracts?saved=1" : `/admin/contracts?error=${result.why ?? "failed"}`);
}

/* ── Смета, срок, отправка на подпись, скан ─────────────────────────────── */


async function fileFrom(formData: FormData, field: string) {
  const file = formData.get(field);
  if (!(file instanceof File) || file.size === 0) return null;
  // Скан это фотографии страниц, и они тяжелее сметы. Больше — почти всегда
  // снято без сжатия, и такое проще переснять, чем хранить.
  const limit = field === "signed" ? MAX_SIGNED_SCAN_BYTES : MAX_ESTIMATE_BYTES;
  if (file.size > limit) return null;
  return { name: file.name, bytes: await file.arrayBuffer() };
}

export async function uploadEstimate(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");
  const file = await fileFrom(formData, "estimate");
  if (!file) redirect(`/admin/contracts/${id}?error=nofile`);

  const result = await attachEstimate(id, file, staff);
  revalidatePath(`/admin/contracts/${id}`);
  // Подсказка разбора уезжает в адрес кодом: менеджер должен увидеть, почему
  // строки не подтянулись, а не гадать, почему смета «пустая».
  const hint = "hint" in result && result.hint ? `?hint=${result.hint}` : "";
  redirect(result.ok ? `/admin/contracts/${id}${hint}` : `/admin/contracts/${id}?error=${result.why}`);
}

/** Строки сметы текстом — когда файл не разобрался или сметы файлом нет. */
export async function pasteEstimate(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");
  const result = await setEstimateFromText(id, String(formData.get("rows") ?? ""), staff);
  revalidatePath(`/admin/contracts/${id}`);
  if (result.ok) redirect(`/admin/contracts/${id}`);
  const hint = "hint" in result && result.hint ? result.hint : null;
  redirect(hint ? `/admin/contracts/${id}?hint=${hint}` : `/admin/contracts/${id}?error=${result.why}`);
}

export async function saveDeadline(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");
  const result = await setDeadline(id, String(formData.get("deadline") ?? ""), staff);
  revalidatePath(`/admin/contracts/${id}`);
  redirect(result.ok ? `/admin/contracts/${id}` : `/admin/contracts/${id}?error=${result.why}`);
}

/** Отправить владельцу на подпись — с уведомлением в Telegram. */
export async function sendToOwner(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");
  const result = await sendForSignature(id, siteUrl, staff);

  revalidatePath(`/admin/contracts/${id}`);
  if (!result.ok) {
    const detail = result.problems?.length
      ? `&detail=${encodeURIComponent(result.problems.join(","))}`
      : "";
    redirect(`/admin/contracts/${id}?error=${result.why}${detail}`);
  }
  // Неушедшее уведомление — не повод молчать: владелец не узнает о договоре,
  // а менеджер будет думать, что отправил.
  redirect(`/admin/contracts/${id}?sent=${result.notified ? "1" : "silent"}`);
}

export async function returnContract(formData: FormData) {
  const staff = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const result = await returnForRevision(id, staff);
  revalidatePath(`/admin/contracts/${id}`);
  redirect(result.ok ? `/admin/contracts/${id}` : `/admin/contracts/${id}?error=${result.why}`);
}

export async function uploadSignedScan(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");
  const file = await fileFrom(formData, "signed");
  if (!file) redirect(`/admin/contracts/${id}?error=nofile`);

  const result = await attachSignedScan(id, file, staff);
  revalidatePath(`/admin/contracts/${id}`);
  redirect(result.ok ? `/admin/contracts/${id}?signed=1` : `/admin/contracts/${id}?error=${result.why}`);
}

/** Счёт на следующий этап: первый выставляется сам, остальные — по кнопке. */
export async function issueInvoiceAction(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");
  const stage = Number(formData.get("stage") ?? -1);

  const result = await issueInvoice(id, stage, staff);
  revalidatePath(`/admin/contracts/${id}`);
  redirect(result.ok ? `/admin/contracts/${id}` : `/admin/contracts/${id}?error=${result.why}`);
}

function afterPaid(contractId: string, result: PaidResult, done: string): never {
  revalidatePath(`/admin/contracts/${contractId}`);
  redirect(
    result.ok
      ? `/admin/contracts/${contractId}?paid=${done}`
      : `/admin/contracts/${contractId}?error=${result.why}`,
  );
}

/**
 * Оплату отмечает тот, кто её увидел в банке. У владельца отметка сразу
 * становится платежом в проекте, у сотрудника — ждёт подтверждения
 * владельца (lib/admin/invoice-store.ts, markPaid).
 */
export async function markInvoicePaidAction(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");
  const result = await markPaid(String(formData.get("invoice") ?? ""), staff, await requestIp());
  afterPaid(id, result, result.ok && result.confirmed ? "confirmed" : "awaiting");
}

/** «Подтвердить платёж» — оплату отметил сотрудник, владелец записывает её в проект. */
export async function confirmInvoicePaymentAction(formData: FormData) {
  const staff = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const result = await confirmInvoicePayment(String(formData.get("invoice") ?? ""), staff, await requestIp());
  afterPaid(id, result, "confirmed");
}

/** «Оплаты не было» — снять ошибочную отметку, пока платёж не подтверждён. */
export async function unmarkInvoicePaidAction(formData: FormData) {
  const staff = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const result = await unmarkPaid(String(formData.get("invoice") ?? ""), staff, await requestIp());
  afterPaid(id, result, "unmarked");
}

/**
 * Ссылка для заказчика.
 *
 * Показывается один раз, сразу после выпуска: в базе лежит только хеш.
 * Выпустить новую можно всегда — старая при этом перестаёт работать, и это
 * ровно то, что нужно, когда ссылка ушла не туда.
 */
export async function issueLinkAction(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("id") ?? "");

  const token = await issueAccessLink(id, staff);
  revalidatePath(`/admin/contracts/${id}`);
  redirect(token ? `/admin/contracts/${id}?link=${token}` : `/admin/contracts/${id}?error=link`);
}
