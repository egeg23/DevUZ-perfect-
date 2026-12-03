import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const REF = "0b6c2a1e-3f4d-4c5b-9a8e-1d2c3b4a5f60";

// Владелец, 03.12.2026: «тарифы селлер аи выведи также через форму оплаты через клодыри, также как мы сделали с callhelper».
test("Seller AI в Claudery: цена — только из заказа Seller AI, странный ответ не принимается", async () => {
  const { orderFrom, orderTitle } = await import("@/lib/seller-ai/shop");
  const ok = orderFrom({ ref: REF, status: "pending", amount_rub: 60000, purpose: "subscription", plan: "pro", label: "Pro", period_days: 30, email: "a@b.ru" }, REF);
  assert.equal(ok?.amountRub, 60000);
  assert.equal(ok?.status, "PENDING");
  assert.equal(orderTitle(ok!), "Seller AI: подписка Pro, 30 дней");
  assert.equal(orderFrom({ ref: "другой", status: "PENDING", amount_rub: 1 }, REF), null, "чужой номер");
  assert.equal(orderFrom({ ref: REF, status: "PENDING", amount_rub: 0 }, REF), null, "ноль");
  assert.equal(orderFrom({ ref: REF, status: "HACKED", amount_rub: 10 }, REF), null, "неизвестный статус");
  assert.equal(orderFrom({ ref: REF, status: "PENDING", amount_rub: 10, label: "<script>" }, REF)?.label, "script");
});

test("Seller AI в Claudery: «оплачено» — только CONFIRMED Platega, отказ не отменяет заказ", async () => {
  const { payStatusOf, statusOut, reusable, returnUrl, PAY_FRESH_MS } = await import("@/lib/seller-ai/shop");
  assert.equal(payStatusOf("CONFIRMED"), "paid");
  assert.equal(payStatusOf("CANCELED"), "failed");
  assert.equal(payStatusOf("PENDING"), "pending");
  const base = { txn: "t", url: "https://pay", at: new Date(0).toISOString(), amountRub: 100, paidAt: null, notifiedAt: null };
  assert.deepEqual(statusOut({ ...base, status: "paid" }), { status: "CONFIRMED", paymentDetails: { amount: 100, currency: "RUB" } });
  assert.deepEqual(statusOut({ ...base, status: "failed" }), { status: "PENDING" }, "можно оплатить новым счётом");
  assert.deepEqual(statusOut(null), { status: "PENDING" });
  assert.ok(reusable({ ...base, status: "pending" }, 100, PAY_FRESH_MS - 1));
  assert.ok(!reusable({ ...base, status: "pending" }, 100, PAY_FRESH_MS + 1), "старше 30 минут — новый счёт");
  assert.ok(!reusable({ ...base, status: "pending" }, 200, 1), "сумма поменялась — новый счёт");
  assert.equal(returnUrl(REF, true), `https://seller.maximov-tech.ru/payment/return?pid=${REF}&failed=1`);
});

test("Seller AI в Claudery: счёт на сумму из заказа, возврат через магазин, свип и витрина", () => {
  const store = read("lib/seller-ai/shop-store.ts");
  assert.match(store, /paymentDetails: \{ amount: order\.amountRub, currency: "RUB" \}/);
  assert.match(store, /return: back,[\s\S]{0,40}failedUrl: back/);
  assert.match(store, /\$\{siteUrl\}\/claudery\/seller-ai\/back\?ref=/);
  assert.match(store, /metadata: \{ user_email: buyerEmail\(order\) \}/);
  assert.match(read("app/api/reminders/sweep/route.ts"), /checkSellerAiPayments\(new Date\(\)\)/);
  assert.match(read("app/claudery/page.tsx"), /href=\{SELLER_AI_SHOP_PATH\}/);
  assert.match(read("app/claudery/seller-ai/pay/[ref]/page.tsx"), /robots: \{ index: false, follow: false \}/);
  const shop = (read("app/claudery/seller-ai/page.tsx") + read("content/seller-ai-shop.ts")).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(shop, /—|–| - /, "без длинных тире");
  assert.doesNotMatch(shop, /\d{2}[\s ]?\d{3}\s?₽/, "цен в тексте нет — только из каталога Seller AI");
});
