import { randomUUID } from "node:crypto";

import { CALLHELPER_CABINET_PATH } from "@/content/callhelper-page";
import { messageWindow } from "@/lib/admin/tasks";
import { forgetOrg } from "@/lib/callhelper/api-store";
import {
  CALLHELPER_PAY_ON,
  PAY_CHECK_MS,
  PAY_FRESH_MS,
  extendPaidUntil,
  invoiceRub,
  payPurpose,
  payStatusOf,
  type InvoiceAsk,
  type PayStatus,
} from "@/lib/callhelper/billing";
import type { Org } from "@/lib/callhelper/orgs";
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
};
const COLS = "id, org_id, plan, operators, months, amount_rub, status, pay_url, created_at, paid_until";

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

  const back = `${siteUrl}/ru/${CALLHELPER_CABINET_PATH}?pay=${id}`;
  const data = await plategaCall(TAG, "/transaction/process", {
    method: "POST",
    body: JSON.stringify({
      paymentMethod: PLATEGA_SBP,
      id,
      paymentDetails: { amount: amountRub, currency: "RUB" },
      description: payPurpose(ask).slice(0, 200),
      return: back,
      failedUrl: back,
      payload: JSON.stringify({ callhelper: id }),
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
  if (!won?.length || !row.org_id) return null;
  const { data: org } = await db.from("callhelper_orgs").select("paid_until").eq("id", row.org_id).maybeSingle();
  const until = extendPaidUntil((org?.paid_until as string | null) ?? null, now, row.months);
  await db.from("callhelper_orgs").update({ plan: row.plan, operators: row.operators, paid_until: until }).eq("id", row.org_id);
  await db.from("callhelper_payments").update({ paid_until: until }).eq("id", row.id);
  forgetOrg(row.org_id);
  return until;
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
    .select("id, org_id, plan, operators, months, amount_rub, paid_until")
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
    const ask = { plan: p.plan, operators: p.operators, months: p.months } as InvoiceAsk;
    const until = p.paid_until ? new Date(p.paid_until).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" }) : "";
    const text = `💳 CallHelper: оплата ${p.amount_rub.toLocaleString("ru-RU")} ₽\n${esc(String(name))}\n${esc(payPurpose(ask))}${until ? `\nОплачено до ${until}` : ""}\nСписок: ${absoluteUrl("admin/callhelper")}#orgs`;
    for (const s of owners ?? []) {
      const chat = Number(s.telegram_user_id);
      if (chat) await sendMessage(chat, text);
    }
  }
}
