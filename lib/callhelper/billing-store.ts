import { randomUUID } from "node:crypto";

import { messageWindow } from "@/lib/admin/tasks";
import { forgetOrg } from "@/lib/callhelper/api-store";
import {
  CALLHELPER_BACK_PATH,
  CALLHELPER_PAY_ON,
  buyerEmail,
  PAY_CHECK_MS,
  PAY_FRESH_MS,
  extendPaidUntil,
  invoiceRub,
  packAllowed,
  packPurpose,
  payPurpose,
  payStatusOf,
  type InvoiceAsk,
  type PayStatus,
} from "@/lib/callhelper/billing";
import { hashPassword, newSessionToken, readSignup, sessionHash, SESSION_DAYS, type BuyForm } from "@/lib/callhelper/account";
import { keyHash, keyHint, newOrgKey, usageMonth, type Org } from "@/lib/callhelper/orgs";
import type { CallPack } from "@/lib/callhelper/tariffs";
import { PLATEGA_SBP, plategaCall } from "@/lib/platega";
import { esc, sendMessage } from "@/lib/qualify/telegram";
import { absoluteUrl, siteUrl } from "@/lib/seo";
import { serviceClient } from "@/lib/supabase";

/**
 * База и Platega для оплаты тарифа CallHelper (правила — billing.ts).
 * Таблица `callhelper_payments` (миграция 0197): номер строки — номер
 * платежа у Platega.
 */

const TAG = "callhelper";

type PayRow = {
  id: string;
  org_id: string | null;
  plan: InvoiceAsk["plan"];
  operators: number;
  months: number;
  amount_rub: number;
  status: PayStatus;
  pay_url: string | null;
  created_at: string;
  paid_until: string | null;
  signup?: unknown;
  kind?: "tariff" | "pack" | null;
  pack_minutes?: number | null;
  pack_month?: string | null;
};
const COLS = "id, org_id, plan, operators, months, amount_rub, status, pay_url, created_at, paid_until, signup, kind, pack_minutes, pack_month";

/** Что куплено этим счётом — словами для Platega и строки владельцу. */
const purposeOf = (row: Pick<PayRow, "plan" | "operators" | "months" | "kind" | "pack_minutes">): string =>
  row.kind === "pack" && row.pack_minutes ? packPurpose({ minutes: row.pack_minutes }) : payPurpose({ plan: row.plan, operators: row.operators, months: row.months });

export type InvoiceResult = { id: string; url: string; amountRub: number } | { error: "pay_off" | "pay_failed" };
export type PaymentView = { id: string; status: PayStatus; amountRub: number; paidUntil: string | null };

/** Счёт на тариф. Тот же неоплаченный счёт моложе получаса — повторно. */
export async function createInvoice(org: Org, ask: InvoiceAsk, now: Date = new Date()): Promise<InvoiceResult> {
  if (!CALLHELPER_PAY_ON) return { error: "pay_off" };
  const db = serviceClient();
  if (!db) return { error: "pay_failed" };
  const amountRub = invoiceRub(ask);

  const since = new Date(now.getTime() - PAY_FRESH_MS).toISOString();
  const { data: same } = await db
    .from("callhelper_payments")
    .select(COLS)
    .eq("org_id", org.id)
    .eq("status", "pending")
    .eq("kind", "tariff")
    .eq("plan", ask.plan)
    .eq("operators", ask.operators)
    .eq("months", ask.months)
    .gte("created_at", since)
    .not("pay_url", "is", null)
    .order("created_at", { ascending: false })
    .limit(1);
  const fresh = (same?.[0] as PayRow | undefined) ?? null;
  if (fresh?.pay_url) return { id: fresh.id, url: fresh.pay_url, amountRub };

  const id = randomUUID();
  const { error } = await db.from("callhelper_payments").insert({ id, org_id: org.id, plan: ask.plan, operators: ask.operators, months: ask.months, amount_rub: amountRub });
  if (error) return { error: "pay_failed" };
  return askPlatega(id, payPurpose(ask), amountRub, `${siteUrl}${CALLHELPER_BACK_PATH}?pay=${id}`, buyerEmail(org.login, org.id));
}

export type PackResult = InvoiceResult | { error: "need_tariff" };

/**
 * Счёт на пакет минут. План, места и месяцы в строке — те, что у колл-центра
 * сейчас (проверки таблицы), «оплачено до» пакет не трогает. Месяц пакета
 * пишется при оплате. Тот же неоплаченный пакет моложе получаса — повторно.
 */
export async function createPackInvoice(org: Org, pack: CallPack, now: Date = new Date()): Promise<PackResult> {
  if (!CALLHELPER_PAY_ON) return { error: "pay_off" };
  if (!packAllowed(org, now.getTime()) || org.plan === "trial") return { error: "need_tariff" };
  const db = serviceClient();
  if (!db) return { error: "pay_failed" };
  const since = new Date(now.getTime() - PAY_FRESH_MS).toISOString();
  const { data: same } = await db
    .from("callhelper_payments")
    .select(COLS)
    .eq("org_id", org.id)
    .eq("status", "pending")
    .eq("kind", "pack")
    .eq("pack_minutes", pack.minutes)
    .gte("created_at", since)
    .not("pay_url", "is", null)
    .order("created_at", { ascending: false })
    .limit(1);
  const fresh = (same?.[0] as PayRow | undefined) ?? null;
  if (fresh?.pay_url) return { id: fresh.id, url: fresh.pay_url, amountRub: pack.rub };

  const id = randomUUID();
  const { error } = await db.from("callhelper_payments").insert({
    id,
    org_id: org.id,
    plan: org.plan,
    operators: Math.min(Math.max(1, org.operators), 500),
    months: 1,
    amount_rub: pack.rub,
    kind: "pack",
    pack_minutes: pack.minutes,
    pack_month: usageMonth(now),
  });
  if (error) return { error: "pay_failed" };
  return askPlatega(id, packPurpose(pack), pack.rub, `${siteUrl}${CALLHELPER_BACK_PATH}?pay=${id}`, buyerEmail(org.login, org.id));
}

/** Минуты пакетов, оплаченных на этот месяц. */
export async function packMinutesOf(orgId: string, now: Date = new Date()): Promise<number> {
  const db = serviceClient();
  if (!db) return 0;
  const { data } = await db
    .from("callhelper_payments")
    .select("pack_minutes")
    .eq("org_id", orgId)
    .eq("kind", "pack")
    .eq("status", "paid")
    .eq("pack_month", usageMonth(now));
  return (data ?? []).reduce((sum, r) => sum + (Number(r.pack_minutes) || 0), 0);
}

/**
 * Покупка без кабинета (владелец, 29.11.2026: «оплата автоматически
 * создавала им кабинет если до сих пор нет»): данные будущего кабинета — в
 * счёте, пароль — отпечатком. Почта уже занята кабинетом — `login_taken`:
 * такой человек входит и платит из кабинета.
 */
export async function createSignupInvoice(form: BuyForm): Promise<InvoiceResult | { error: "login_taken" }> {
  if (!CALLHELPER_PAY_ON) return { error: "pay_off" };
  const db = serviceClient();
  if (!db) return { error: "pay_failed" };
  const { data: taken } = await db.from("callhelper_orgs").select("id").eq("login", form.login).maybeSingle();
  if (taken) return { error: "login_taken" };
  const ask: InvoiceAsk = { plan: form.plan, operators: form.operators, months: form.months };
  const amountRub = invoiceRub(ask);
  const id = randomUUID();
  const signup = { company: form.company, inn: form.inn, name: form.name, phone: form.phone, login: form.login, pass_hash: hashPassword(form.password) };
  const { error } = await db.from("callhelper_payments").insert({ id, org_id: null, plan: ask.plan, operators: ask.operators, months: ask.months, amount_rub: amountRub, signup });
  if (error) return { error: "pay_failed" };
  return askPlatega(id, payPurpose(ask), amountRub, `${siteUrl}${CALLHELPER_BACK_PATH}?buy=${id}`, buyerEmail(form.login, id));
}

async function askPlatega(id: string, purpose: string, amountRub: number, back: string, email: string): Promise<InvoiceResult> {
  const db = serviceClient();
  if (!db) return { error: "pay_failed" };
  const data = await plategaCall(TAG, "/transaction/process", {
    method: "POST",
    body: JSON.stringify({
      paymentMethod: PLATEGA_SBP,
      id,
      paymentDetails: { amount: amountRub, currency: "RUB" },
      description: purpose.slice(0, 200),
      return: back,
      failedUrl: back,
      payload: JSON.stringify({ callhelper: id }),
      metadata: { user_email: email },
    }),
  });
  const url = typeof data?.redirect === "string" && /^https:\/\//.test(data.redirect) ? data.redirect : null;
  if (!url) {
    await db.from("callhelper_payments").update({ status: "failed" }).eq("id", id);
    return { error: "pay_failed" };
  }
  await db.from("callhelper_payments").update({ pay_url: url.slice(0, 1000) }).eq("id", id);
  return { id, url, amountRub };
}

/** Статус у Platega — единственный источник «оплачено». */
async function remoteStatus(id: string): Promise<PayStatus | null> {
  const data = await plategaCall(TAG, `/transaction/${encodeURIComponent(id)}`);
  return payStatusOf(data?.status);
}

/**
 * Platega подтвердила: счёт — оплачен (один раз, условным обновлением), у
 * колл-центра — тариф, места и новое «оплачено до». Повторный вызов ничего
 * не продлевает.
 */
async function settle(row: PayRow, now: Date): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data: won } = await db
    .from("callhelper_payments")
    .update({ status: "paid", paid_at: now.toISOString() })
    .eq("id", row.id)
    .eq("status", "pending")
    .select("id");
  if (!won?.length) return null;
  if (row.kind === "pack") {
    // Пакет — на месяц, в котором подтверждена оплата; срок тарифа не трогаем.
    if (!row.org_id) return null;
    await db.from("callhelper_payments").update({ pack_month: usageMonth(now) }).eq("id", row.id);
    forgetOrg(row.org_id);
    const { data: org } = await db.from("callhelper_orgs").select("paid_until").eq("id", row.org_id).maybeSingle();
    return (org?.paid_until as string | null) ?? now.toISOString();
  }
  const orgId = row.org_id ?? (await orgFromSignup(row, now));
  if (!orgId) return null;
  const { data: org } = await db.from("callhelper_orgs").select("paid_until").eq("id", orgId).maybeSingle();
  const until = extendPaidUntil((org?.paid_until as string | null) ?? null, now, row.months);
  await db.from("callhelper_orgs").update({ plan: row.plan, operators: row.operators, paid_until: until, active: true }).eq("id", orgId);
  await db.from("callhelper_payments").update({ paid_until: until, org_id: orgId }).eq("id", row.id);
  forgetOrg(orgId);
  return until;
}

/**
 * Оплата без кабинета подтверждена — завести кабинет по данным из счёта.
 * Почту за это время занял другой кабинет — оплата идёт ему, пароль не
 * меняется (чужой пароль не перезаписываем). Ключ операторам выпускается в
 * кабинете («Новый ключ»): открытым видом он нигде не лежит.
 */
async function orgFromSignup(row: PayRow, now: Date): Promise<string | null> {
  const db = serviceClient();
  const s = readSignup(row.signup);
  if (!db || !s) return null;
  const { data: existing } = await db.from("callhelper_orgs").select("id").eq("login", s.login).maybeSingle();
  if (existing) return existing.id as string;
  // Почта уже вход сотрудника другого кабинета (миграция 0202): оплата — тому кабинету.
  const { data: member } = await db.from("callhelper_users").select("org_id").eq("email", s.login).maybeSingle();
  if (member) return member.org_id as string;
  const key = newOrgKey();
  const { data, error } = await db
    .from("callhelper_orgs")
    .insert({
      name: s.company,
      contact: s.phone ? `+${s.phone}` : s.login,
      key_hash: keyHash(key),
      key_hint: keyHint(key),
      plan: row.plan,
      operators: row.operators,
      login: s.login,
      pass_hash: s.pass_hash,
      inn: s.inn || null,
      phone: s.phone || null,
      owner_name: s.name || null,
      created_at: now.toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("callhelper: кабинет из оплаты не завёлся", error?.code);
    return null;
  }
  return data.id as string;
}

export type BuyView = { status: PayStatus; paidUntil: string | null; amountRub: number; login: string | null; session: string | null };

/**
 * Возврат с оплаты без кабинета: спросить Platega и, если оплачено, войти в
 * новый кабинет один раз (номер счёта знает только тот, кто платил: он в
 * адресе возврата). Повторный заход по той же ссылке входа не даёт.
 */
export async function buyStatus(id: string, now: Date = new Date()): Promise<BuyView | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("callhelper_payments").select(COLS).eq("id", id).maybeSingle();
  const row = (data as PayRow | null) ?? null;
  const signup = readSignup(row?.signup);
  if (!row || !signup) return null;
  const view = await check(row, now);
  const none = { status: view.status, paidUntil: view.paidUntil, amountRub: row.amount_rub, login: signup.login, session: null };
  if (view.status !== "paid") return none;
  // Вход один раз: отметка в счёте условным обновлением, потом сессия.
  const { data: mine } = await db
    .from("callhelper_payments")
    .update({ session_given_at: now.toISOString() })
    .eq("id", id)
    .is("session_given_at", null)
    .not("org_id", "is", null)
    .select("org_id");
  const orgId = mine?.[0]?.org_id as string | undefined;
  if (!orgId) return none;
  const token = newSessionToken();
  const { error } = await db.from("callhelper_sessions").insert({ token_hash: sessionHash(token), org_id: orgId, expires_at: new Date(now.getTime() + SESSION_DAYS * 86400_000).toISOString() });
  if (error) return none;
  return { status: "paid", paidUntil: view.paidUntil, amountRub: row.amount_rub, login: signup.login, session: token };
}

/** Счёт колл-центра: спросить Platega, если ещё не решено. Чужой счёт — null. */
export async function paymentStatus(orgId: string, id: string, now: Date = new Date()): Promise<PaymentView | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("callhelper_payments").select(COLS).eq("id", id).eq("org_id", orgId).maybeSingle();
  const row = (data as PayRow | null) ?? null;
  if (!row) return null;
  return check(row, now);
}

async function check(row: PayRow, now: Date): Promise<PaymentView> {
  const view = (status: PayStatus, paidUntil: string | null): PaymentView => ({ id: row.id, status, amountRub: row.amount_rub, paidUntil });
  if (row.status !== "pending") return view(row.status, row.paid_until);
  const remote = await remoteStatus(row.id);
  if (remote === "paid") {
    const until = await settle(row, now);
    if (until) return view("paid", until);
    // Оплату уже провёл другой запрос: прочитать, что он записал.
    const { data } = await serviceClient()!.from("callhelper_payments").select("status, paid_until").eq("id", row.id).maybeSingle();
    return view((data?.status as PayStatus) ?? "paid", (data?.paid_until as string | null) ?? null);
  }
  if (remote === "failed") {
    await serviceClient()!.from("callhelper_payments").update({ status: "failed" }).eq("id", row.id).eq("status", "pending");
    return view("failed", null);
  }
  return view("pending", null);
}

/**
 * Свип: неоплаченные счета моложе 48 часов — спросить Platega, до 10 за
 * проход; днём — строка владельцу о каждой новой оплате.
 */
export async function checkCallhelperPayments(now: Date = new Date()): Promise<void> {
  if (!CALLHELPER_PAY_ON) return;
  const db = serviceClient();
  if (!db) return;
  const { data } = await db
    .from("callhelper_payments")
    .select(COLS)
    .eq("status", "pending")
    .gte("created_at", new Date(now.getTime() - PAY_CHECK_MS).toISOString())
    .not("pay_url", "is", null)
    .order("created_at", { ascending: true })
    .limit(10);
  for (const row of (data ?? []) as PayRow[]) await check(row, now);
  await tellOwnerPaid(now);
}

/** Строка владельцу (роль admin) о каждой оплате, раз на счёт, с 08:00 до 21:00. */
async function tellOwnerPaid(now: Date): Promise<void> {
  if (!messageWindow(now)) return;
  const db = serviceClient();
  if (!db) return;
  const { data: paid } = await db
    .from("callhelper_payments")
    .select("id, org_id, plan, operators, months, amount_rub, paid_until, kind, pack_minutes")
    .eq("status", "paid")
    .is("told_at", null)
    .order("paid_at", { ascending: true })
    .limit(10);
  if (!paid?.length) return;
  const { data: owners } = await db.from("staff").select("telegram_user_id").eq("is_active", true).eq("role", "admin");
  const ids = [...new Set(paid.map((p) => p.org_id).filter(Boolean))] as string[];
  const { data: orgs } = ids.length ? await db.from("callhelper_orgs").select("id, name").in("id", ids) : { data: [] };
  for (const p of paid) {
    // Отметка до сообщения: строка не повторится, даже если Telegram ответил ошибкой.
    const { data: mine } = await db.from("callhelper_payments").update({ told_at: now.toISOString() }).eq("id", p.id).is("told_at", null).select("id");
    if (!mine?.length) continue;
    const name = orgs?.find((o) => o.id === p.org_id)?.name ?? "колл-центр";
    const until = p.paid_until && p.kind !== "pack" ? new Date(p.paid_until).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" }) : "";
    const text = `💳 CallHelper: оплата ${p.amount_rub.toLocaleString("ru-RU")} ₽\n${esc(String(name))}\n${esc(purposeOf(p as PayRow))}${until ? `\nОплачено до ${until}` : ""}\nСписок: ${absoluteUrl("admin/callhelper")}#orgs`;
    for (const s of owners ?? []) {
      const chat = Number(s.telegram_user_id);
      if (chat) await sendMessage(chat, text);
    }
  }
}
