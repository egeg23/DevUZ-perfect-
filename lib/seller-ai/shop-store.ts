import { PLATEGA_SBP, plategaCall } from "@/lib/platega";
import { siteUrl } from "@/lib/seo";
import { serviceClient } from "@/lib/supabase";

import {
  CHECK_HOURS,
  ORDER_ID,
  SELLER_AI_URL,
  buyerEmail,
  orderFrom,
  orderTitle,
  payStatusOf,
  reusable,
  type PayState,
  type SellerOrder,
} from "./shop";

/**
 * Seller AI в магазине Claudery — сеть и база (правила — ./shop.ts).
 * Состояние оплаты — `stats_snapshots` «seller-ai-pay:<номер заказа>»: какой
 * счёт Platega выставлен, оплачен ли, сказали ли Seller AI. Текст ошибок
 * Platega и почта покупателя в журнал не идут.
 */
const TAG = "seller-ai";
const KEY = "seller-ai-pay:";

/** Заказ у Seller AI — единственный источник цены. */
export async function fetchOrder(ref: string): Promise<SellerOrder | null> {
  if (!ORDER_ID.test(ref)) return null;
  try {
    const res = await fetch(`${SELLER_AI_URL}/billing/claudery/order/${ref}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    return orderFrom(await res.json().catch(() => null), ref);
  } catch {
    return null;
  }
}

export async function readState(ref: string): Promise<PayState | null> {
  const db = serviceClient();
  if (!db || !ORDER_ID.test(ref)) return null;
  const { data } = await db.from("stats_snapshots").select("payload").eq("key", `${KEY}${ref}`).maybeSingle();
  return (data?.payload as PayState | undefined) ?? null;
}

async function writeState(ref: string, state: PayState): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  await db.from("stats_snapshots").upsert({ key: `${KEY}${ref}`, payload: state, computed_at: new Date().toISOString() }, { onConflict: "key" });
}

/**
 * «Оплатить»: счёт Platega магазина Claudery на сумму из заказа Seller AI.
 * Свежий неоплаченный счёт на ту же сумму — он же. Заказ уже оплачен или
 * отменён — счёта нет.
 */
export async function startPayment(ref: string, now: Date = new Date()): Promise<{ url: string } | { error: "gone" | "paid" | "pay_failed" }> {
  const order = await fetchOrder(ref);
  if (!order) return { error: "gone" };
  if (order.status === "CONFIRMED") return { error: "paid" };
  if (order.status !== "PENDING") return { error: "gone" };
  const state = await readState(ref);
  if (state?.status === "paid") return { error: "paid" };
  if (reusable(state, order.amountRub, now.getTime())) return { url: state!.url! };

  const txn = crypto.randomUUID();
  const back = `${siteUrl}/claudery/seller-ai/back?ref=${ref}`;
  const data = await plategaCall(TAG, "/transaction/process", {
    method: "POST",
    body: JSON.stringify({
      paymentMethod: PLATEGA_SBP,
      id: txn,
      paymentDetails: { amount: order.amountRub, currency: "RUB" },
      description: orderTitle(order).slice(0, 200),
      return: back,
      failedUrl: back,
      payload: JSON.stringify({ seller_ai: ref }),
      metadata: { user_email: buyerEmail(order) },
    }),
  });
  const url = typeof data?.redirect === "string" && /^https:\/\//.test(data.redirect) ? data.redirect : null;
  if (!url) return { error: "pay_failed" };
  await writeState(ref, {
    txn,
    older: [...(state?.txn ? [state.txn] : []), ...(state?.older ?? [])].slice(0, 5),
    url: url.slice(0, 1000),
    at: now.toISOString(),
    amountRub: order.amountRub,
    status: "pending",
    paidAt: null,
    notifiedAt: state?.notifiedAt ?? null,
  });
  return { url };
}

/** Сказать Seller AI «проверь заказ» — его вебхук сам спросит наш статус. */
async function notifySeller(ref: string): Promise<boolean> {
  try {
    const res = await fetch(`${SELLER_AI_URL}/billing/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: ref }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Статус заказа: спрашиваем Platega по последнему счёту. Оплачен — отметка
 * (один раз) и Seller AI говорим проверить. Возвращает состояние после.
 */
export async function settle(ref: string, now: Date = new Date()): Promise<PayState | null> {
  const state = await readState(ref);
  if (!state?.txn) return state;
  if (state.status !== "paid") {
    const data = await plategaCall(TAG, `/transaction/${encodeURIComponent(state.txn)}`);
    let remote = payStatusOf(data?.status);
    // Оплатили старый счёт (открыли вкладку раньше) — тоже оплата.
    for (const old of state.older ?? []) {
      if (remote === "paid") break;
      if (payStatusOf((await plategaCall(TAG, `/transaction/${encodeURIComponent(old)}`))?.status) === "paid") remote = "paid";
    }
    if (remote === "paid") {
      state.status = "paid";
      state.paidAt = now.toISOString();
      await writeState(ref, state);
    } else if (remote === "failed" && state.status !== "failed") {
      state.status = "failed";
      await writeState(ref, state);
    }
  }
  if (state.status === "paid" && !state.notifiedAt && (await notifySeller(ref))) {
    state.notifiedAt = now.toISOString();
    await writeState(ref, state);
  }
  return state;
}

/**
 * Свип: неоплаченные счета за CHECK_HOURS — спросить Platega; оплаченные, о
 * которых Seller AI ещё не знает, — сказать ему. До 10 за проход.
 */
export async function checkSellerAiPayments(now: Date = new Date()): Promise<number> {
  const db = serviceClient();
  if (!db) return 0;
  const since = new Date(now.getTime() - CHECK_HOURS * 3600_000).toISOString();
  const { data } = await db
    .from("stats_snapshots")
    .select("key, payload")
    .like("key", `${KEY}%`)
    .gte("computed_at", since)
    .limit(100);
  const open = (data ?? []).filter((r) => {
    const p = r.payload as PayState | null;
    return p && (p.status === "pending" || (p.status === "paid" && !p.notifiedAt));
  });
  let done = 0;
  for (const row of open.slice(0, 10)) {
    const after = await settle(String(row.key).slice(KEY.length), now).catch(() => null);
    if (after?.status === "paid") done += 1;
  }
  return done;
}

/** Цены Seller AI — из его каталога, раз в 10 минут. Не ответил — null. */
export async function sellerPrices(): Promise<Record<string, number> | null> {
  try {
    const res = await fetch(`${SELLER_AI_URL}/billing/plans`, { next: { revalidate: 600 }, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { subscriptions?: { id?: unknown; price?: unknown }[] } | null;
    const out: Record<string, number> = {};
    for (const s of data?.subscriptions ?? []) {
      const price = Number(s.price);
      if (typeof s.id === "string" && Number.isFinite(price) && price > 0) out[s.id] = price;
    }
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}
