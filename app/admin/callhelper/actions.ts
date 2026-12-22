"use server";

import { closedFromOpen } from "@/lib/callhelper/regions";
import { saveClosedRegions } from "@/lib/callhelper/regions-store";
import { checkYandexAi } from "@/lib/callhelper/yandex-ai";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { record } from "@/lib/admin/audit";
import { requestIp, requireRole } from "@/lib/admin/guard";
import { resetPassword } from "@/lib/callhelper/account-store";
import { cancelBankInvoice, confirmBankInvoice, issueBankInvoice } from "@/lib/callhelper/billing-store";
import { BOX_OAUTH } from "@/lib/callhelper/box-oauth";
import { blockHref } from "@/lib/callhelper/owner-tabs";
import { setBoxEnrollment } from "@/lib/callhelper/box-store";
import { createOrg, parseOrgPatch, reissueKey, updateOrg } from "@/lib/callhelper/orgs-admin";
import { setSignupOpen } from "@/lib/callhelper/signup-store";
import { STT_FOLDER, STT_KEY, checkStt, parseSttForm } from "@/lib/callhelper/stt-keys";
import { BILLING_ACCOUNT, BILLING_SA_KEY, parseBillingForm } from "@/lib/callhelper/yandex-balance";
import { fetchBalance, refreshStored, refreshWith } from "@/lib/callhelper/yandex-balance-store";
import { appSecret, saveAppSecret } from "@/lib/secrets";
import { YANDEX_CLIENT } from "@/lib/callhelper/rec-storage";
import { DEVUZ_TOKEN, YANDEX_ID, YANDEX_SECRET, linkUrl } from "@/lib/callhelper/rec-storage-store";

const PAGE = "/admin/callhelper";
const str = (form: FormData, name: string, max: number) => String(form.get(name) ?? "").trim().slice(0, max);

/**
 * «Сохранить и проверить» ключ распознавания речи. Только владелец
 * (владелец, 25.11.2026: «доступ к этим раздел пока только у меня»).
 * Пишется в хранилище, только если Яндекс ключ принял.
 */
export async function saveSttKey(form: FormData): Promise<void> {
  const staff = await requireRole("admin");
  const parsed = parseSttForm({ key: str(form, "key", 300), folder: str(form, "folder", 60) });
  if (!parsed.ok) redirect(blockHref("stt", { k: `bad-${parsed.field}` }));
  const check = await checkStt(parsed.key, parsed.folder);
  if (check !== "ok") redirect(blockHref("stt", { k: check }));
  const saved = (await saveAppSecret(STT_KEY, parsed.key)) && (await saveAppSecret(STT_FOLDER, parsed.folder));
  if (!saved) redirect(blockHref("stt", { k: "failed" }));
  await record("callhelper.stt_key_saved", { actorStaffId: staff.id, ip: await requestIp(), meta: { keys: [STT_KEY, STT_FOLDER] } });
  redirect(blockHref("stt", { k: "ok" }));
}

/** «Проверить ещё раз» — то, что уже лежит в хранилище. */
export async function recheckSttKey(): Promise<void> {
  await requireRole("admin");
  const [key, folder] = await Promise.all([appSecret(STT_KEY), appSecret(STT_FOLDER)]);
  if (!key || !folder) redirect(blockHref("stt", { k: "empty" }));
  redirect(blockHref("stt", { k: await checkStt(key, folder) }));
}

/**
 * «Баланс Яндекс Облака»: номер платёжного аккаунта и авторизованный ключ
 * сервисного аккаунта с ролью billing.accounts.viewer. Только владелец
 * (владелец, 03.12.2026: «спрашивать остаток раз в день и писать заранее»).
 * В хранилище — только если Яндекс по этому ключу отдал остаток; в журнал —
 * имена секретов без значений.
 */
export async function saveBillingKey(form: FormData): Promise<void> {
  const staff = await requireRole("admin");
  const parsed = parseBillingForm({ account: str(form, "account", 60), key: String(form.get("sakey") ?? "").slice(0, 10_000) });
  if (!parsed.ok) redirect(blockHref("balance", { b: `bad-${parsed.field}` }));
  const check = await fetchBalance(parsed.account, parsed.key);
  if (!check.ok) redirect(blockHref("balance", { b: check.error }));
  const saved = (await saveAppSecret(BILLING_ACCOUNT, parsed.account)) && (await saveAppSecret(BILLING_SA_KEY, parsed.json));
  if (!saved) redirect(blockHref("balance", { b: "failed" }));
  await record("callhelper.billing_key_saved", { actorStaffId: staff.id, ip: await requestIp(), meta: { keys: [BILLING_ACCOUNT, BILLING_SA_KEY] } });
  await refreshWith(parsed.account, parsed.key);
  redirect(blockHref("balance", { b: "ok" }));
}

/** «Проверить сейчас» — тем ключом, что в хранилище; строки в бот нет. */
export async function recheckBalance(): Promise<void> {
  await requireRole("admin");
  const snap = await refreshStored();
  if (!snap) redirect(blockHref("balance", { b: "empty" }));
  redirect(blockHref("balance", { b: snap.error ?? "fresh" }));
}

/** Открыть или закрыть регистрацию колл-центров на странице продукта. Только владелец. */
export async function switchSignup(form: FormData): Promise<void> {
  const staff = await requireRole("admin");
  const open = str(form, "open", 1) === "1";
  if (await setSignupOpen(open)) await record("callhelper.signup_switched", { actorStaffId: staff.id, ip: await requestIp(), meta: { open } });
  revalidatePath(PAGE);
  redirect(blockHref("signup"));
}

/** «Регионы с доступом»: отмеченные открыты, остальные закрыты. Только владелец. */
export async function saveRegions(form: FormData): Promise<void> {
  const staff = await requireRole("admin");
  const closed = form.get("all") === "1" ? [] : closedFromOpen(form.getAll("open").map(String));
  const saved = await saveClosedRegions(closed);
  if (saved) await record("callhelper.regions_saved", { actorStaffId: staff.id, ip: await requestIp(), meta: { closed } });
  revalidatePath(PAGE);
  redirect(blockHref("regions", { r: saved ? "saved" : "failed" }));
}

/** «Проверить модель»: пишет ли Яндекс фразы для стран без OpenAI тем ключом, что в хранилище. */
export async function checkRegionsAi(): Promise<void> {
  await requireRole("admin");
  await checkYandexAi();
  revalidatePath(PAGE);
  redirect(blockHref("regions"));
}

export type OrgKeyState = { ok: true; key: string; name: string } | { ok: false; error: "name" | "plan" | "failed" } | null;

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * «Выдать ключ» колл-центру. Только владелец. Ключ возвращается один раз —
 * в ответе этой формы; в базе и журнале его нет.
 */
export async function createOrgAction(_prev: OrgKeyState, form: FormData): Promise<OrgKeyState> {
  const staff = await requireRole("admin");
  const name = str(form, "name", 160);
  if (name.length < 2) return { ok: false, error: "name" };
  const patch = parseOrgPatch({ plan: str(form, "plan", 10), operators: str(form, "operators", 6) || "1", paidUntil: "", active: "1" });
  // WOW ставится только колл-центру, у которого набралось 5 000 минут: новому — нет.
  if (!patch || patch.plan === "wow") return { ok: false, error: "plan" };
  const made = await createOrg({ name, contact: str(form, "contact", 200), plan: patch.plan, operators: patch.operators, staffId: staff.id });
  if (!made) return { ok: false, error: "failed" };
  await record("callhelper.org_created", { actorStaffId: staff.id, ip: await requestIp(), meta: { org: made.id, name, plan: patch.plan } });
  revalidatePath(PAGE);
  return { ok: true, key: made.key, name };
}

/** «Новый ключ»: прежний перестаёт работать сразу. */
export async function reissueOrgKeyAction(_prev: OrgKeyState, form: FormData): Promise<OrgKeyState> {
  const staff = await requireRole("admin");
  const id = str(form, "org", 40);
  if (!UUID.test(id)) return { ok: false, error: "failed" };
  const key = await reissueKey(id);
  if (!key) return { ok: false, error: "failed" };
  await record("callhelper.org_key_reissued", { actorStaffId: staff.id, ip: await requestIp(), meta: { org: id } });
  revalidatePath(PAGE);
  return { ok: true, key, name: str(form, "name", 160) };
}

export type OrgPassState = { ok: true; password: string; name: string } | { ok: false } | null;

/**
 * «Сбросить пароль» кабинета колл-центра (клиент забыл пароль и написал нам).
 * Только владелец. Новый пароль — один раз в ответе формы, все сессии
 * кабинета закрываются; в журнале — без пароля.
 */
export async function resetOrgPasswordAction(_prev: OrgPassState, form: FormData): Promise<OrgPassState> {
  const staff = await requireRole("admin");
  const id = str(form, "org", 40);
  if (!UUID.test(id)) return { ok: false };
  const password = await resetPassword(id);
  if (!password) return { ok: false };
  await record("callhelper.org_password_reset", { actorStaffId: staff.id, ip: await requestIp(), meta: { org: id } });
  return { ok: true, password, name: str(form, "name", 160) };
}

/** Отдельное подтверждение участия компании. Не меняет запись и доступ к аудио. */
export async function boxEnrollmentAction(form: FormData): Promise<void> {
  const staff = await requireRole("admin");
  const id = str(form, "org", 40);
  const value = form.get("enrolled");
  if (!UUID.test(id) || (value !== "1" && value !== "0")) redirect(blockHref("orgs", { o: "bad" }));
  const enrolled = value === "1";
  const saved = await setBoxEnrollment(id, enrolled);
  if (saved === "saved") await record("callhelper.box_enrollment", { actorStaffId: staff.id, ip: await requestIp(), meta: { org: id, enrolled } });
  revalidatePath(PAGE);
  redirect(blockHref("orgs", { o: saved }));
}

/** Тариф, места, «оплачено до» и «включён» у колл-центра. */
export async function updateOrgAction(form: FormData): Promise<void> {
  const staff = await requireRole("admin");
  const id = str(form, "org", 40);
  const patch = parseOrgPatch({
    plan: str(form, "plan", 10),
    operators: str(form, "operators", 6),
    paidUntil: str(form, "paid_until", 10),
    active: form.get("active") ? "1" : "0",
  });
  if (!UUID.test(id) || !patch) redirect(blockHref("orgs", { o: "bad" }));
  const saved = await updateOrg(id, patch);
  if (saved === "saved") await record("callhelper.org_updated", { actorStaffId: staff.id, ip: await requestIp(), meta: { org: id, ...patch } });
  redirect(blockHref("orgs", { o: saved }));
}

/**
 * «Выставить счёт» компании, которая написала в поддержку (владелец,
 * 22.12.2026: «для юр лиц - через поддержку оплата»): только владелец. Ошибка
 * возвращается в форму, вписанные реквизиты не теряются. В журнале — номер
 * счёта и сумма, без реквизитов покупателя.
 */
export async function issueInvoiceAction(form: FormData): Promise<{ error: string } | { number: string; url: string }> {
  const staff = await requireRole("admin");
  const org = str(form, "org", 40);
  if (!UUID.test(org)) return { error: "bad_request" };
  const what = str(form, "what", 20);
  const buyer = Object.fromEntries(["company", "inn", "kpp", "address", "account", "bank", "bik", "email"].map((k) => [k, str(form, k, 300)]));
  const order = what.startsWith("pack:") ? { kind: "pack", pack: what.slice(5) } : { plan: what, operators: Number(str(form, "operators", 5)), months: Number(str(form, "months", 3)) };
  const made = await issueBankInvoice(org, { buyer, ...order });
  if ("error" in made) return { error: made.error };
  await record("callhelper.invoice_issued", { actorStaffId: staff.id, ip: await requestIp(), meta: { payment: made.id, number: made.number, org, amount_rub: made.amountRub } });
  revalidatePath(PAGE);
  return { number: made.number, url: made.docUrl };
}

/**
 * «Оплата пришла» у счёта юрлица: только владелец. Тот же settle, что после
 * подтверждения Platega (тариф и «оплачено до» или минуты пакета), один раз.
 * В журнале — номер платежа, колл-центр и сумма, без реквизитов покупателя.
 */
export async function confirmInvoiceAction(form: FormData): Promise<void> {
  const staff = await requireRole("admin");
  const id = str(form, "payment", 40);
  if (!UUID.test(id)) redirect(blockHref("invoices", { i: "bad" }));
  const done = await confirmBankInvoice(id);
  if (done.ok) await record("callhelper.invoice_paid", { actorStaffId: staff.id, ip: await requestIp(), meta: { payment: id, org: done.orgId, amount_rub: done.amountRub, paid_until: done.paidUntil } });
  redirect(blockHref("invoices", { i: done.ok ? "paid" : "failed" }));
}

/** «Отменить счёт»: ждущий оплаты счёт — «не прошла», доступ не меняется. Только владелец. */
export async function cancelInvoiceAction(form: FormData): Promise<void> {
  const staff = await requireRole("admin");
  const id = str(form, "payment", 40);
  if (!UUID.test(id)) redirect(blockHref("invoices", { i: "bad" }));
  const done = await cancelBankInvoice(id);
  if (done) await record("callhelper.invoice_cancelled", { actorStaffId: staff.id, ip: await requestIp(), meta: { payment: id } });
  redirect(blockHref("invoices", { i: done ? "cancelled" : "failed" }));
}

/**
 * Хранилище записей DevUz (rec-storage.ts): ключи приложения Яндекс, подключение
 * и отключение нашего Яндекс Диска. Только владелец; в журнал — имена без значений.
 */
export async function saveDiskKeys(form: FormData): Promise<void> {
  const staff = await requireRole("admin");
  const id = str(form, "client_id", 64).toLowerCase();
  const secret = str(form, "client_secret", 64).toLowerCase();
  if (!YANDEX_CLIENT.test(id) || !YANDEX_CLIENT.test(secret)) redirect(blockHref("storage", { d: "bad" }));
  const saved = (await saveAppSecret(YANDEX_ID, id)) && (await saveAppSecret(YANDEX_SECRET, secret));
  if (!saved) redirect(blockHref("storage", { d: "failed" }));
  await record("callhelper.disk_keys_saved", { actorStaffId: staff.id, ip: await requestIp(), meta: { keys: [YANDEX_ID, YANDEX_SECRET] } });
  redirect(blockHref("storage", { d: "saved" }));
}

export async function connectDevuzDisk(): Promise<void> {
  const staff = await requireRole("admin");
  const url = await linkUrl("yandex", { kind: "devuz", staffId: staff.id });
  if (!url) redirect(blockHref("storage", { d: "nokeys" }));
  redirect(url);
}

export async function dropDevuzDisk(): Promise<void> {
  const staff = await requireRole("admin");
  if (!(await saveAppSecret(DEVUZ_TOKEN, null))) redirect(blockHref("storage", { d: "failed" }));
  await record("callhelper.disk_dropped", { actorStaffId: staff.id, ip: await requestIp(), meta: {} });
  redirect(blockHref("storage", { d: "dropped" }));
}

export async function connectBoxDrive(): Promise<void> {
  const staff = await requireRole("admin");
  const url = await linkUrl("google", { kind: "box", staffId: staff.id });
  if (!url) redirect(blockHref("box", { box: "failed" }));
  (await cookies()).set(BOX_OAUTH.state, new URL(url).searchParams.get("state")!, {
    httpOnly: true, secure: true, sameSite: "lax", maxAge: 1800, path: BOX_OAUTH.callback,
  });
  await record("callhelper.disk_keys_saved", { actorStaffId: staff.id, ip: await requestIp(), meta: { action: "box_google_start" } });
  redirect(url);
}
