"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isDealKind, isPurpose, parsePercent, parseUsd } from "@/lib/admin/finance";
import { requestIp, requireStaff } from "@/lib/admin/global-guard";
import {
  addExpense,
  addPayment,
  payerFromForm,
  recordPayout,
  removeExpense,
  removePayment,
  removePayout,
  setProjectMoney,
  setProjectShare,
  type MoneyResult,
} from "@/lib/admin/ledger";
import { setProjectPartner } from "@/lib/partners/store";

/**
 * Права проверяет книга (`ledger.ts`), а не эти обёртки: действие сервера —
 * это обычный POST, и форму можно отправить мимо кнопки. Здесь только
 * разбор формы и возврат на ту страницу, откуда пришли, с кодом результата.
 */

function code(result: MoneyResult): string {
  return result.ok ? "ok" : result.reason;
}

function dateOrNull(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

export async function saveMoney(formData: FormData) {
  const staff = await requireStaff();
  const projectId = String(formData.get("project") ?? "");

  const fields: Parameters<typeof setProjectMoney>[1] = {};
  const kindRaw = String(formData.get("kind") ?? "");
  if (kindRaw) fields.kind = isDealKind(kindRaw) ? kindRaw : "new";
  // Отключённое поле в форму не попадает — значит, и в правку тоже.
  if (formData.has("amount")) fields.amountUsd = parseUsd(formData.get("amount"));
  if (formData.has("tax")) {
    const tax = parsePercent(formData.get("tax"));
    if (tax === null) redirect(`/admin/projects/${projectId}?r=invalid`);
    fields.taxPercent = tax;
  }
  if (formData.has("cost")) fields.devCostUsd = parseUsd(formData.get("cost"));

  const result = await setProjectMoney(projectId, fields, staff, await requestIp());
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin/finance");
  redirect(`/admin/projects/${projectId}?r=${code(result)}`);
}

export async function confirmPayment(formData: FormData) {
  const staff = await requireStaff();
  const projectId = String(formData.get("project") ?? "");
  const purposeRaw = String(formData.get("purpose") ?? "");

  const result = await addPayment(
    projectId,
    {
      amountUsd: parseUsd(formData.get("amount")),
      paidOn: dateOrNull(formData.get("paid_on")),
      purpose: isPurpose(purposeRaw) ? purposeRaw : "advance",
      note: String(formData.get("note") ?? ""),
    },
    staff,
    await requestIp(),
  );
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin/finance");
  redirect(`/admin/projects/${projectId}?r=${result.ok ? "paid" : result.reason}`);
}

export async function deletePayment(formData: FormData) {
  const staff = await requireStaff();
  const projectId = String(formData.get("project") ?? "");
  const paymentId = String(formData.get("payment") ?? "");

  const result = await removePayment(paymentId, staff, await requestIp());
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin/finance");
  redirect(`/admin/projects/${projectId}?r=${code(result)}`);
}

export async function savePayout(formData: FormData) {
  const staff = await requireStaff();
  const staffId = String(formData.get("staff") ?? "");

  const result = await recordPayout(
    staffId,
    {
      amountUsd: parseUsd(formData.get("amount")),
      paidOn: dateOrNull(formData.get("paid_on")),
      note: String(formData.get("note") ?? ""),
    },
    staff,
    await requestIp(),
  );
  revalidatePath("/admin/finance");
  redirect(`/admin/finance?r=${code(result)}`);
}

export async function deletePayout(formData: FormData) {
  const staff = await requireStaff();
  const payoutId = String(formData.get("payout") ?? "");

  const result = await removePayout(payoutId, staff, await requestIp());
  revalidatePath("/admin/finance");
  redirect(`/admin/finance?r=${code(result)}`);
}

export async function saveShare(formData: FormData) {
  const staff = await requireStaff();
  const projectId = String(formData.get("project") ?? "");
  const staffId = String(formData.get("staff") ?? "");
  const reset = Boolean(formData.get("reset"));

  const percent = reset ? null : parsePercent(formData.get("percent"));
  if (!reset && percent === null) redirect(`/admin/projects/${projectId}?r=invalid`);

  const result = await setProjectShare(projectId, staffId, percent, staff, await requestIp());
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin/finance");
  redirect(`/admin/projects/${projectId}?r=${code(result)}`);
}

export async function savePartner(formData: FormData) {
  const staff = await requireStaff();
  const projectId = String(formData.get("project") ?? "");
  const partnerId = String(formData.get("partner") ?? "").trim() || null;
  const percentRaw = String(formData.get("percent") ?? "").trim();
  const percent = percentRaw ? parsePercent(percentRaw) : null;
  if (percentRaw && percent === null) redirect(`/admin/projects/${projectId}?r=invalid`);
  const voidReason = String(formData.get("void_reason") ?? "").trim() || null;
  // Поля агентства нет в форме — не трогаем; есть и пусто — снимаем.
  const agencyId = formData.has("agency") ? String(formData.get("agency") ?? "").trim() || null : undefined;

  const result = await setProjectPartner(
    projectId,
    { partnerId, percent, voidReason, agencyId },
    staff,
    await requestIp(),
  );
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin/finance");
  revalidatePath("/admin/partners");
  redirect(`/admin/projects/${projectId}?r=${result.ok ? "ok" : result.reason}`);
}

export async function saveExpense(formData: FormData) {
  const staff = await requireStaff();

  const result = await addExpense(
    {
      amountUsd: parseUsd(formData.get("amount")),
      spentOn: dateOrNull(formData.get("spent_on")),
      category: String(formData.get("category") ?? "other"),
      note: String(formData.get("note") ?? "") || null,
      paidBy: payerFromForm(formData.get("paid_by")),
    },
    staff,
    await requestIp(),
  );
  revalidatePath("/admin/finance");
  redirect(`/admin/finance?r=${code(result)}`);
}

export async function deleteExpense(formData: FormData) {
  const staff = await requireStaff();
  const expenseId = String(formData.get("expense") ?? "");

  const result = await removeExpense(expenseId, staff, await requestIp());
  revalidatePath("/admin/finance");
  redirect(`/admin/finance?r=${code(result)}`);
}
