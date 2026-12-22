import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_OFFER } from "@/content/callhelper-offer";
import { CALLHELPER_CABINET } from "@/content/callhelper-page";
import { handleApi, type ApiRequest, type ApiStore } from "@/lib/callhelper/api";
import { actDocPath, billLine, invoiceDocPath, invoiceNumber, invoiceRub, parseBankAsk, parseBuyer, rubWords } from "@/lib/callhelper/billing";
import { keyHash, newOrgKey, type Org } from "@/lib/callhelper/orgs";
import { EXAMPLE_SCRIPT } from "@/lib/callhelper/script";

/**
 * Оплата CallHelper: физлицо платит само (СБП или крипта), компания и ИП — по
 * счёту через поддержку (владелец, 22.12.2026: «Для физ лиц у нас есть платега
 * и крипта, для юр лиц - через поддержку оплата»). Счёт выставляет владелец в
 * панели → «Оплата пришла» → тот же settle, что после Platega → акт.
 */

const read = (p: string) => readFileSync(p, "utf8");
const NOW = new Date("2026-12-15T10:00:00Z");
const KEY = newOrgKey();
// Выдуманная компания: ИНН с верной контрольной суммой, но не наш.
const BUYER = { company: "ООО «Ромашка»", inn: "7707083893", kpp: "773601001", address: "г. Москва, ул. Примерная, д. 1" };

test("реквизиты покупателя: название, налоговый номер и адрес обязательны, страну не спрашиваем", () => {
  assert.equal(parseBuyer(BUYER).ok, true);
  assert.ok(parseBuyer({ ...BUYER, inn: "971240001315", kpp: "", account: "KZ86 125K ZT50 0410 0100", bik: "KCJBKZKX" }).ok, "компания другой страны: БИН, IBAN, SWIFT");
  assert.deepEqual(parseBuyer({ ...BUYER, inn: "123" }), { ok: false, error: "bad_inn" });
  assert.deepEqual(parseBuyer({ ...BUYER, company: "" }), { ok: false, error: "bad_company" });
  assert.deepEqual(parseBuyer({ ...BUYER, address: "" }), { ok: false, error: "bad_address" });
  assert.deepEqual(parseBuyer({ ...BUYER, kpp: "12" }), { ok: false, error: "bad_kpp" });
  assert.deepEqual(parseBuyer({ ...BUYER, kpp: "773601001", inn: "971240001315" }), { ok: false, error: "bad_kpp" });
  assert.deepEqual(parseBuyer({ ...BUYER, account: "123" }), { ok: false, error: "bad_account" });
  assert.deepEqual(parseBuyer({ ...BUYER, bik: "1" }), { ok: false, error: "bad_bik" });
  assert.deepEqual(parseBuyer({ ...BUYER, email: "нет" }), { ok: false, error: "bad_email" });
  const clean = parseBuyer({ ...BUYER, company: "ООО <script>Ромашка</script>\n" });
  assert.ok(clean.ok && !/[<>\n]/.test(clean.buyer.company), "без разметки и переводов строк");
});

test("заказ счёта: тариф из списка или пакет минут, без реквизитов не проходит", () => {
  const tariff = parseBankAsk({ buyer: BUYER, plan: "work", operators: 2, months: 3 });
  assert.ok(tariff.ok && tariff.ask.order.kind === "tariff");
  const pack = parseBankAsk({ buyer: BUYER, kind: "pack", pack: "p500" });
  assert.ok(pack.ok && pack.ask.order.kind === "pack" && pack.ask.order.pack.minutes === 500);
  assert.deepEqual(parseBankAsk({ buyer: BUYER, plan: "trial", operators: 1, months: 1 }), { ok: false, error: "bad_request" });
  assert.deepEqual(parseBankAsk({ plan: "start", operators: 1, months: 1 }), { ok: false, error: "bad_company" });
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
  const paid: { method: string; rub: number }[] = [];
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
      invoice: async (_org, order, method) => {
        paid.push({ method, rub: invoiceRub(order) });
        return { id: "p1", url: "https://pay.invalid/1", amountRub: invoiceRub(order) };
      },
      pack: async (_org, pack, method) => {
        paid.push({ method, rub: pack.rub });
        return { id: "p2", url: "https://pay.invalid/2", amountRub: pack.rub };
      },
      payment: async () => null,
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
  return { org, paid, ask, store };
}

test("API: физлицо платит само, СБП или криптой; компании — ответ «через поддержку»", async () => {
  const w = world({ party: "person" });
  const view = (await w.ask("GET", "billing")).body as { party: string; methods: string[] };
  assert.deepEqual([view.party, view.methods], ["person", ["sbp", "crypto"]]);
  assert.equal((await w.ask("POST", "billing", { plan: "start", operators: 3, months: 1 })).status, 201);
  assert.equal((await w.ask("POST", "billing", { plan: "start", operators: 3, months: 1, method: "crypto" })).status, 201);
  assert.equal((await w.ask("POST", "billing", { kind: "pack", pack: "p1000", method: "crypto" })).status, 201);
  assert.equal((await w.ask("POST", "billing", { plan: "start", operators: 1, months: 1, method: "invoice" })).status, 201);
  assert.deepEqual(w.paid, [{ method: "sbp", rub: 14_700 }, { method: "crypto", rub: 14_700 }, { method: "crypto", rub: 2_950 }, { method: "sbp", rub: 4_900 }]);
  const firm = world({ party: "company" });
  assert.deepEqual(((await firm.ask("GET", "billing")).body as { methods: string[] }).methods, []);
  for (const body of [{ plan: "start", operators: 1, months: 1 }, { kind: "pack", pack: "p500" }]) {
    const no = await firm.ask("POST", "billing", body);
    assert.deepEqual([no.status, no.body], [409, { error: "company_support" }]);
  }
  assert.equal(firm.paid.length, 0);
});

test("крипта: способ 13 у Platega; не включена — «выберите СБП», а не сбой", () => {
  const store = read("lib/callhelper/billing-store.ts");
  assert.match(store, /paymentMethod: method === "crypto" \? PLATEGA_CRYPTO : PLATEGA_SBP/);
  assert.match(store, /error: method === "crypto" \? "crypto_off" : "pay_failed"/);
  assert.match(read("lib/platega.ts"), /PLATEGA_CRYPTO = 13/);
  assert.match(read("supabase/migrations/0221_callhelper_party.sql"), /method in \('sbp', 'crypto', 'invoice'\)/);
});

test("счёт Platega не спрашивает; «Оплата пришла» идёт через тот же settle, только владелец, журнал без реквизитов", () => {
  const store = read("lib/callhelper/billing-store.ts");
  assert.match(store, /if \(row\.method === "invoice"\) return view\("pending", null\);/, "статус счёта решает владелец, не Platega");
  assert.match(store, /export async function confirmBankInvoice[\s\S]*?const until = await settle\(row, now\);/, "общий settle");
  assert.match(store, /\.eq\("method", "invoice"\)\.eq\("status", "pending"\)/);
  const actions = read("app/admin/callhelper/actions.ts");
  for (const name of ["issueInvoiceAction", "confirmInvoiceAction", "cancelInvoiceAction"]) {
    assert.match(actions, new RegExp(`export async function ${name}[^\\n]*\\{\\n\\s*const staff = await requireRole\\("admin"\\)`), name);
  }
  for (const what of ["callhelper.invoice_paid", "callhelper.invoice_issued"]) {
    const meta = actions.slice(actions.indexOf(what), actions.indexOf(what) + 200).split("\n")[0];
    assert.doesNotMatch(meta, /buyer|inn\b|company|address/, "реквизиты в журнал не идут");
  }
  const page = read("app/admin/callhelper/page.tsx");
  assert.match(page, /owner && tab === "plans" \? <Plans/);
  assert.match(page, /async function Plans\([\s\S]*?<CallHelperInvoices/);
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
  const texts = [JSON.stringify(CALLHELPER_CABINET.pay, (_k, v) => (typeof v === "function" ? v("Старт", 1, 1) : v)), CALLHELPER_OFFER.sections.flatMap((s) => s.items).join("\n"), read("components/callhelper/bill-doc.tsx").replace(/\/\*[\s\S]*?\*\//g, "")];
  for (const t of texts) {
    assert.doesNotMatch(t, /[—–]| - /, "без длинных тире");
    assert.doesNotMatch(t, /speechkit|яндекс(?! диск)/i);
  }
  assert.match(CALLHELPER_OFFER.sections.flatMap((s) => s.items).join("\n"), /оплачивает тариф или пакет минут по счёту безналичным переводом/);
});

test("DevUz Box: та же скидка в счёте компании из панели, только на месяц", () => {
  const line = billLine({ plan: "start", operators: 11, months: 1, amount_rub: 35035 });
  assert.equal(line.price, 3185);
  assert.equal(line.sum, 35035);
  const store = read("lib/callhelper/billing-store.ts");
  const issue = store.slice(store.indexOf("export async function issueBankInvoice"), store.indexOf("export type BankInvoiceResult"));
  assert.match(issue, /box === "unavailable"\) return \{ error: "pay_failed" \}/);
  assert.match(issue, /order\.ask\.months !== 1\) return \{ error: "box_monthly" \}/);
  assert.match(issue, /order\.ask\.box = true/);
});
