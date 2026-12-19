import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_OFFER } from "@/content/callhelper-offer";
import { CALLHELPER_CABINET } from "@/content/callhelper-page";
import { handleApi, type ApiRequest, type ApiStore } from "@/lib/callhelper/api";
import { actDocPath, billLine, invoiceDocPath, invoiceNumber, invoiceRub, parseBankAsk, parseBuyer, rubWords, type BankAsk } from "@/lib/callhelper/billing";
import { keyHash, newOrgKey, type Org } from "@/lib/callhelper/orgs";
import { EXAMPLE_SCRIPT } from "@/lib/callhelper/script";

/**
 * Оплата CallHelper по счёту для юрлиц и ИП (владелец, 03.12.2026, «Делай
 * все пункты»): реквизиты в кабинете → счёт с номером → «Оплата пришла» у
 * владельца → тот же settle, что после Platega → акт.
 */

const read = (p: string) => readFileSync(p, "utf8");
const NOW = new Date("2026-12-15T10:00:00Z");
const KEY = newOrgKey();
// Выдуманная компания: ИНН с верной контрольной суммой, но не наш.
const BUYER = { company: "ООО «Ромашка»", inn: "7707083893", kpp: "773601001", address: "г. Москва, ул. Примерная, д. 1" };

test("реквизиты покупателя: название, ИНН с контрольной суммой и адрес обязательны", () => {
  assert.equal(parseBuyer(BUYER).ok, true);
  assert.deepEqual(parseBuyer({ ...BUYER, inn: "7707083894" }), { ok: false, error: "bad_inn" });
  assert.deepEqual(parseBuyer({ ...BUYER, inn: "123" }), { ok: false, error: "bad_inn" });
  assert.deepEqual(parseBuyer({ ...BUYER, company: "" }), { ok: false, error: "bad_company" });
  assert.deepEqual(parseBuyer({ ...BUYER, address: "" }), { ok: false, error: "bad_address" });
  assert.deepEqual(parseBuyer({ ...BUYER, kpp: "12" }), { ok: false, error: "bad_kpp" });
  assert.deepEqual(parseBuyer({ ...BUYER, account: "123" }), { ok: false, error: "bad_account" });
  assert.deepEqual(parseBuyer({ ...BUYER, bik: "1" }), { ok: false, error: "bad_bik" });
  assert.deepEqual(parseBuyer({ ...BUYER, email: "нет" }), { ok: false, error: "bad_email" });
  const clean = parseBuyer({ ...BUYER, company: "ООО <script>Ромашка</script>\n" });
  assert.ok(clean.ok && !/[<>\n]/.test(clean.buyer.company), "без разметки и переводов строк");
});

test("заказ счёта: тариф из списка или пакет минут, без реквизитов не проходит", () => {
  const tariff = parseBankAsk({ method: "invoice", buyer: BUYER, plan: "work", operators: 2, months: 3 });
  assert.ok(tariff.ok && tariff.ask.order.kind === "tariff");
  const pack = parseBankAsk({ method: "invoice", buyer: BUYER, kind: "pack", pack: "p500" });
  assert.ok(pack.ok && pack.ask.order.kind === "pack" && pack.ask.order.pack.minutes === 500);
  assert.deepEqual(parseBankAsk({ method: "invoice", buyer: BUYER, plan: "trial", operators: 1, months: 1 }), { ok: false, error: "bad_request" });
  assert.deepEqual(parseBankAsk({ method: "invoice", plan: "start", operators: 1, months: 1 }), { ok: false, error: "bad_company" });
  assert.deepEqual(parseBankAsk({ plan: "start", operators: 1, months: 1 }), { ok: false, error: "bad_request" });
});

test("счёт: номер по порядку, строка тарифа и пакета, сумма прописью", () => {
  assert.equal(invoiceNumber(1), "CH-0001");
  assert.equal(invoiceNumber(12345), "CH-12345");
  const line = billLine({ plan: "work", operators: 2, months: 3, amount_rub: invoiceRub({ plan: "work", operators: 2, months: 3 }) });
  assert.equal(line.qty, 6);
  assert.equal(line.price, 9_900);
  assert.equal(line.sum, 59_400);
  assert.match(line.name, /тариф «Рабочий», 2 места оператора на 3 мес\./);
  const pack = billLine({ plan: "start", operators: 1, months: 1, amount_rub: 1490, kind: "pack", pack_minutes: 500 });
  assert.equal(pack.qty, 1);
  assert.match(pack.name, /пакет 500 минут/);
  assert.equal(rubWords(59_400), "Пятьдесят девять тысяч четыреста рублей 00 копеек");
  assert.equal(rubWords(4_900), "Четыре тысячи девятьсот рублей 00 копеек");
  assert.equal(rubWords(1_490), "Одна тысяча четыреста девяносто рублей 00 копеек");
  assert.equal(rubWords(2_221_001), "Два миллиона двести двадцать одна тысяча один рубль 00 копеек");
  assert.equal(rubWords(22_000), "Двадцать две тысячи рублей 00 копеек");
  assert.match(invoiceDocPath("a".repeat(32)), /^\/ru\/callhelper\/invoice\/a{32}$/);
  assert.match(actDocPath("a".repeat(32)), /^\/ru\/callhelper\/act\/a{32}$/);
});

function world(over: Partial<Org> = {}) {
  const org: Org = { id: "org-1", name: "Тест", plan: "start", operators: 2, trialStartedAt: null, paidUntil: "2027-01-01T00:00:00Z", active: true, ...over };
  const banked: BankAsk[] = [];
  const store: ApiStore = {
    orgByKeyHash: async (hash) => (hash === keyHash(KEY) ? org : null),
    usedSeconds: async () => 0,
    startTrial: async () => {},
    scripts: async () => [{ id: "s", name: "s", script: EXAMPLE_SCRIPT, updatedAt: NOW.toISOString() }],
    saveScript: async () => null,
    deleteScript: async () => false,
    createCall: async () => null as never,
    call: async () => null,
    activeCalls: async () => 0,
    tick: async () => {},
    endCall: async () => {},
    calls: async () => [],
    recognize: async () => ({ text: "" }),
    suggest: async () => ({ hint: {} as never, phrase: "", source: "code" }),
    limit: () => true,
    billing: {
      on: true,
      invoice: async () => ({ error: "pay_failed" }),
      payment: async () => null,
      bank: async (_org, ask) => {
        banked.push(ask);
        return { id: "p1", number: "CH-0007", docUrl: invoiceDocPath("b".repeat(32)), amountRub: ask.order.kind === "pack" ? ask.order.pack.rub : invoiceRub(ask.order.ask) };
      },
    },
  };
  const ask = (method: string, path: string, body?: unknown) => {
    const req: ApiRequest = {
      method,
      path: path.split("/").filter(Boolean),
      query: new URLSearchParams(),
      auth: `Bearer ${KEY}`,
      json: async () => body ?? {},
      bytes: async () => new Uint8Array(0),
    };
    return handleApi(req, store, NOW);
  };
  return { org, banked, ask, store };
}

test("API: счёт юрлицу выставляется по реквизитам, ссылка на счёт в ответе", async () => {
  const w = world();
  assert.equal(((await w.ask("GET", "billing")).body as { invoice: boolean }).invoice, true);
  const made = await w.ask("POST", "billing", { method: "invoice", buyer: BUYER, plan: "start", operators: 3, months: 1 });
  assert.equal(made.status, 201);
  const pay = (made.body as { payment: { number: string; invoice_url: string; amount_rub: number } }).payment;
  assert.equal(pay.number, "CH-0007");
  assert.match(pay.invoice_url, /^\/ru\/callhelper\/invoice\//);
  assert.equal(pay.amount_rub, 14_700);
  assert.equal(w.banked.length, 1);
  assert.equal((await w.ask("POST", "billing", { method: "invoice", buyer: { ...BUYER, inn: "1" }, plan: "start", operators: 1, months: 1 })).status, 400);
  const pack = await w.ask("POST", "billing", { method: "invoice", buyer: BUYER, kind: "pack", pack: "p1000" });
  assert.equal(pack.status, 201);
  // Пакет — только к действующему тарифу.
  const trial = world({ plan: "trial", paidUntil: null });
  assert.equal((await trial.ask("POST", "billing", { method: "invoice", buyer: BUYER, kind: "pack", pack: "p500" })).status, 409);
});

test("счёт Platega не спрашивает; «Оплата пришла» идёт через тот же settle, только владелец, журнал без реквизитов", () => {
  const store = read("lib/callhelper/billing-store.ts");
  assert.match(store, /if \(row\.method === "invoice"\) return view\("pending", null\);/, "статус счёта решает владелец, не Platega");
  assert.match(store, /export async function confirmBankInvoice[\s\S]*?const until = await settle\(row, now\);/, "общий settle");
  assert.match(store, /\.eq\("method", "invoice"\)\.eq\("status", "pending"\)/);
  assert.match(store, /export async function tellOwnerInvoices[^{]*\{\s*if \(!messageWindow\(now\)\) return;/, "ночью строки нет");
  const actions = read("app/admin/callhelper/actions.ts");
  for (const name of ["confirmInvoiceAction", "cancelInvoiceAction"]) {
    assert.match(actions, new RegExp(`export async function ${name}[^{]*\\{\\s*const staff = await requireRole\\("admin"\\)`), name);
  }
  const paid = actions.slice(actions.indexOf("callhelper.invoice_paid"), actions.indexOf("callhelper.invoice_paid") + 300);
  assert.doesNotMatch(paid, /buyer|inn|company|address/, "реквизиты в журнал не идут");
  assert.match(read("app/api/reminders/sweep/route.ts"), /tellOwnerInvoices/);
  assert.match(read("app/admin/callhelper/page.tsx"), /owner \? <CallHelperInvoices/);
});

test("документы: реквизиты Исполнителя из хранилища, акт только после оплаты, поисковикам закрыты", () => {
  const doc = read("components/callhelper/bill-doc.tsx");
  for (const k of ["INVOICE_RU_PAYEE", "INVOICE_RU_TAX_ID", "INVOICE_RU_BANK_ACCOUNT", "INVOICE_RU_BANK_BIK"]) assert.match(doc, new RegExp(k));
  assert.match(doc, /НДС не облагается/);
  assert.doesNotMatch(doc, /\b\d{20}\b/, "номера счёта в коде нет");
  const act = read("app/[locale]/callhelper/act/[token]/page.tsx");
  assert.match(act, /doc\.status !== "paid"\) notFound\(\)/);
  for (const p of [act, read("app/[locale]/callhelper/invoice/[token]/page.tsx")]) assert.match(p, /robots: \{ index: false/);
  const mig = read("supabase/migrations/0206_callhelper_invoices.sql");
  assert.match(mig, /method text not null default 'sbp'/);
  assert.match(mig, /doc_token text unique/);
});

test("тексты клиенту: без длинных тире и без имени сервиса распознавания", () => {
  const texts = [JSON.stringify(CALLHELPER_CABINET.invoice, (_k, v) => (typeof v === "function" ? v("CH-0001", 1, 1, "1 ₽") : v)), CALLHELPER_OFFER.sections.flatMap((s) => s.items).join("\n"), read("components/callhelper/bill-doc.tsx").replace(/\/\*[\s\S]*?\*\//g, "")];
  for (const t of texts) {
    assert.doesNotMatch(t, /[—–]| - /, "без длинных тире");
    assert.doesNotMatch(t, /speechkit|яндекс(?! диск)/i);
  }
  assert.match(CALLHELPER_OFFER.sections.flatMap((s) => s.items).join("\n"), /оплатить тариф или пакет минут по счёту безналичным переводом/);
});

test("DevUz Box: та же скидка в счёте и акте, пакет минут по полной цене", async () => {
  const w = world();
  w.store.billing!.box = async () => "eligible";
  const ask = { method: "invoice", buyer: BUYER, plan: "start", operators: 11, months: 1 };
  assert.deepEqual((await w.ask("POST", "billing", { ...ask, months: 12 })).body, { error: "box_monthly" });
  const issued = await w.ask("POST", "billing", { ...ask, expected_rub: 35035 });
  assert.equal((issued.body as { payment: { amount_rub: number } }).payment.amount_rub, 35035);
  const line = billLine({ ...ask, amount_rub: 35035 });
  assert.equal(line.price, 3185);
  assert.equal(line.sum, 35035);
  w.store.billing!.box = async () => "paused";
  assert.equal((await w.ask("POST", "billing", { ...ask, expected_rub: 35035 })).status, 409);
  w.store.billing!.box = async () => "eligible";
  const pack = await w.ask("POST", "billing", { method: "invoice", buyer: BUYER, kind: "pack", pack: "p500" });
  assert.equal((pack.body as { payment: { amount_rub: number } }).payment.amount_rub, 1490);
  assert.equal(w.banked.length, 2);
});
