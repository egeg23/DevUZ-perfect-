import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_OFFER, CALLHELPER_OFFER_DATE } from "@/content/callhelper-offer";
import { CALLHELPER_CABINET } from "@/content/callhelper-page";
import { CALLHELPER_PRIVACY, CALLHELPER_PRIVACY_PATH } from "@/content/callhelper-privacy";
import { handleApi, type ApiRequest, type ApiStore, type StoredCall } from "@/lib/callhelper/api";
import { CALLHELPER_PAY_ON, PAY_MONTHS, extendPaidUntil, invoiceRub, parseInvoiceAsk, payPurpose, payStatusOf } from "@/lib/callhelper/billing";
import { keyHash, newOrgKey, type Org } from "@/lib/callhelper/orgs";
import { EXAMPLE_SCRIPT } from "@/lib/callhelper/script";
import { CALLHELPER_TARIFFS, CALLHELPER_WOW } from "@/lib/callhelper/tariffs";

/**
 * Оплата тарифа CallHelper из кабинета через Platega — собрана, но выключена
 * до одобрения Platega (владелец, 28.11.2026: «Давай»); правило пробного
 * «итог только у первого звонка»; политика конфиденциальности сервиса и
 * расширения.
 */

const read = (p: string) => readFileSync(p, "utf8");
const NOW = new Date("2026-12-15T10:00:00Z");
const KEY = newOrgKey();
const PAY_ID = "33333333-3333-4333-8333-333333333333";

function world(over: Partial<Org> = {}, billingOn = true) {
  const org: Org = { id: "org-1", name: "Тест", plan: "trial", operators: 1, trialStartedAt: null, paidUntil: null, active: true, ...over };
  const calls: StoredCall[] = [];
  const asked: unknown[] = [];
  const store: ApiStore = {
    orgByKeyHash: async (hash) => (hash === keyHash(KEY) ? org : null),
    usedSeconds: async () => 0,
    startTrial: async () => {},
    scripts: async () => [{ id: "s", name: "s", script: EXAMPLE_SCRIPT, updatedAt: NOW.toISOString() }],
    saveScript: async () => null,
    deleteScript: async () => false,
    createCall: async (_o, c, now) => {
      const call: StoredCall = { id: `22222222-2222-4222-8222-00000000000${calls.length + 1}`, scriptId: null, startedAt: now.toISOString(), endedAt: null, operator: c.operator, externalId: c.externalId, source: c.source, seconds: 0, summary: null };
      calls.push(call);
      return call;
    },
    call: async (_o, id) => calls.find((c) => c.id === id) ?? null,
    activeCalls: async () => calls.filter((c) => !c.endedAt).length,
    tick: async () => {},
    endCall: async (_o, id, summary, now) => {
      const call = calls.find((c) => c.id === id)!;
      Object.assign(call, { endedAt: now.toISOString(), summary, seconds: summary.seconds });
    },
    calls: async () => [...calls].reverse(),
    recognize: async () => ({ text: "" }),
    suggest: async () => ({ hint: {} as never, phrase: "", source: "code" }),
    limit: () => true,
    billing: {
      on: billingOn,
      invoice: async (_org, ask) => {
        asked.push(ask);
        return { id: PAY_ID, url: "https://pay.example/x", amountRub: invoiceRub(ask) };
      },
      payment: async (orgId, id) => (orgId === org.id && id === PAY_ID ? { id, status: "paid", amountRub: 4900, paidUntil: "2027-01-15T20:59:59.000Z" } : null),
    },
  };
  const ask = (method: string, path: string, body?: unknown, now = NOW) => {
    const req: ApiRequest = {
      method,
      path: path.split("?")[0].split("/").filter(Boolean),
      query: new URLSearchParams(path.split("?")[1] ?? ""),
      auth: `Bearer ${KEY}`,
      json: async () => body ?? {},
      bytes: async () => new Uint8Array(32_000),
    };
    return handleApi(req, store, now);
  };
  return { org, calls, asked, ask, store };
}

test("оплата включена по слову владельца (Platega одобрила магазин Claudery, 02.12.2026), выключатель на месте", () => {
  assert.equal(CALLHELPER_PAY_ON, true, "владелец, 02.12.2026: «Подключаем оплату тарифов»");
  const api = read("lib/callhelper/api-store.ts");
  assert.match(api, /billing: \{ on: CALLHELPER_PAY_ON/);
  const store = read("lib/callhelper/billing-store.ts");
  assert.match(store, /if \(!CALLHELPER_PAY_ON\) return \{ error: "pay_off" \}/, "счёт не выставляется");
  assert.match(store, /export async function checkCallhelperPayments[^{]*\{\s*if \(!CALLHELPER_PAY_ON\) return;/, "свип не ходит в Platega");
  assert.match(read("app/api/reminders/sweep/route.ts"), /checkCallhelperPayments/);
});

test("заказ тарифа: только наши тарифы, места 1–500, срок из списка; сумма — цена × места × месяцы", () => {
  assert.deepEqual(PAY_MONTHS, [1, 3, 6, 12]);
  assert.deepEqual(parseInvoiceAsk({ plan: "start", operators: 3, months: 1 }), { plan: "start", operators: 3, months: 1 });
  for (const bad of [{ plan: "trial", operators: 1, months: 1 }, { plan: "start", operators: 0, months: 1 }, { plan: "start", operators: 501, months: 1 }, { plan: "start", operators: 1.5, months: 1 }, { plan: "work", operators: 1, months: 2 }, null, "x"]) {
    assert.equal(parseInvoiceAsk(bad), null, JSON.stringify(bad));
  }
  const start = CALLHELPER_TARIFFS.find((t) => t.key === "start")!.rub;
  const work = CALLHELPER_TARIFFS.find((t) => t.key === "work")!.rub;
  assert.equal(invoiceRub({ plan: "start", operators: 3, months: 1 }), start * 3);
  assert.equal(invoiceRub({ plan: "work", operators: 2, months: 12 }), work * 24);
  assert.equal(payPurpose({ plan: "start", operators: 1, months: 1 }), "DevUz CallHelper, тариф «Старт», 1 место, 1 мес.");
  assert.equal(payPurpose({ plan: "work", operators: 5, months: 3 }), "DevUz CallHelper, тариф «Рабочий», 5 мест, 3 мес.");
  assert.equal(payPurpose({ plan: "work", operators: 22, months: 3 }), "DevUz CallHelper, тариф «Рабочий», 22 места, 3 мес.");
});

test("оплаченный срок: прибавляется к ещё действующему, иначе от сегодня, конец дня по Москве", () => {
  assert.equal(extendPaidUntil(null, NOW, 1), "2027-01-15T20:59:59.000Z");
  assert.equal(extendPaidUntil("2026-12-01T00:00:00Z", NOW, 1), "2027-01-15T20:59:59.000Z", "кончившийся срок — от сегодня");
  assert.equal(extendPaidUntil("2027-01-20T20:59:59.000Z", NOW, 3), "2027-04-20T20:59:59.000Z", "действующий — от его конца");
  assert.equal(extendPaidUntil(null, new Date("2027-01-31T12:00:00Z"), 1), "2027-02-28T20:59:59.000Z", "31 января + месяц — конец февраля");
  assert.equal(extendPaidUntil(null, new Date("2026-12-31T22:30:00Z"), 12), "2028-01-01T20:59:59.000Z", "день по Москве, не по UTC");
});

test("«оплачено» — только CONFIRMED от Platega", () => {
  assert.equal(payStatusOf("CONFIRMED"), "paid");
  assert.equal(payStatusOf("confirmed"), "paid");
  assert.equal(payStatusOf("CANCELED"), "failed");
  assert.equal(payStatusOf("CHARGEBACKED"), "failed");
  assert.equal(payStatusOf("PENDING"), "pending");
  assert.equal(payStatusOf(""), null);
  assert.equal(payStatusOf(undefined), null);
  const store = read("lib/callhelper/billing-store.ts");
  assert.match(store, /\.update\(\{ status: "paid", paid_at: now\.toISOString\(\) \}\)\s*\.eq\("id", row\.id\)\s*\.eq\("status", "pending"\)/, "продление один раз: условным обновлением");
  assert.match(store, /\.eq\("id", id\)\.eq\("org_id", orgId\)/, "чужой счёт не читается");
});

test("API оплаты: выключена — pay_off; включена — счёт и статус своего платежа", async () => {
  const off = world({}, false);
  assert.equal(((await off.ask("GET", "billing")).body as { on: boolean }).on, false);
  assert.deepEqual((await off.ask("POST", "billing", { plan: "start", operators: 1, months: 1 })).body, { error: "pay_off" });
  assert.equal((await off.ask("POST", "billing", { plan: "start", operators: 1, months: 1 })).status, 503);

  const on = world({ trialStartedAt: "2026-12-01T00:00:00Z" });
  const info = (await on.ask("GET", "billing")).body as { on: boolean; tariffs: { key: string }[]; months: number[] };
  assert.equal(info.on, true);
  assert.deepEqual(info.tariffs.map((t) => t.key), ["start", "work"]);
  assert.equal((await on.ask("POST", "billing", { plan: "trial", operators: 1, months: 1 })).status, 400);
  const made = await on.ask("POST", "billing", { plan: "work", operators: 2, months: 3 });
  assert.equal(made.status, 201, "оплатить можно и с кончившимся пробным");
  assert.equal((made.body as { payment: { amount_rub: number } }).payment.amount_rub, invoiceRub({ plan: "work", operators: 2, months: 3 }));
  assert.deepEqual(on.asked, [{ plan: "work", operators: 2, months: 3 }]);
  assert.equal(((await on.ask("GET", `billing/${PAY_ID}`)).body as { payment: { status: string } }).payment.status, "paid");
  assert.equal((await on.ask("GET", "billing/44444444-4444-4444-8444-444444444444")).status, 404);
  assert.equal((await on.ask("GET", "billing/abc")).status, 404);
});

test("пробный: итог показывается у первых пяти звонков, у платного — у всех", async () => {
  const lines = [{ who: "client", text: "это дорого" }];
  for (const plan of ["trial", "start"] as const) {
    const w = world(plan === "start" ? { plan, operators: 1, paidUntil: "2027-01-01T00:00:00Z" } : {});
    const ends = [];
    for (let i = 0; i < 6; i += 1) {
      const at = new Date(NOW.getTime() + i * 600_000);
      await w.ask("POST", "calls", {}, at);
      ends.push((await w.ask("POST", `calls/${w.calls[i].id}/end`, { lines }, new Date(at.getTime() + 60_000))).body as { call: { summary: unknown; summary_locked?: boolean } });
    }
    for (let i = 0; i < 5; i += 1) assert.ok(ends[i].call.summary, `${plan}: звонок ${i + 1} с итогом`);
    if (plan === "trial") {
      assert.equal(ends[5].call.summary, null, "шестой — под замком");
      assert.equal(ends[5].call.summary_locked, true);
      const list = (await w.ask("GET", "calls")).body as { calls: { id: string; summary: unknown; summary_locked?: boolean }[] };
      assert.equal(list.calls.filter((c) => c.summary).length, 5);
      assert.equal(list.calls.find((c) => c.id === w.calls[5].id)?.summary_locked, true);
      assert.equal(w.calls[5].summary !== null, true, "итог хранится: откроется после оплаты");
    } else {
      assert.ok(ends[5].call.summary, "у платного итог у каждого звонка");
      assert.equal(ends[5].call.summary_locked, undefined);
    }
  }
  assert.match(read("components/callhelper/cabinet-parts.tsx"), /summary_locked/);
  assert.ok(CALLHELPER_CABINET.calls.locked.includes("первых пяти"));
});

test("оферта: правило итога на пробном, порядок оплаты — только с включённой оплатой и новой редакцией", () => {
  const all = CALLHELPER_OFFER.sections.flatMap((s) => s.items).join("\n");
  assert.match(all, /итог звонка и его разбор в кабинете показываются у первых 5 звонков/);
  if (CALLHELPER_PAY_ON) {
    assert.notEqual(CALLHELPER_OFFER_DATE, "30.11.2026", "включили оплату — новая дата редакции оферты");
    assert.match(all, /Platega/);
  } else {
    assert.doesNotMatch(all, /Platega/);
    assert.match(all, /публикуется в этой оферте к началу продаж/);
  }
});

test("политика конфиденциальности: что собирает расширение, кому уходит, без длинных тире и без имён поставщиков", () => {
  const text = [CALLHELPER_PRIVACY.title, CALLHELPER_PRIVACY.lead, ...CALLHELPER_PRIVACY.sections.flatMap((s) => [s.title, ...s.items])].join("\n");
  for (const must of ["Звук вкладки", "микрофона", "chrome.storage", "распознавание речи в сервис, расположенный в России", "в России", "поставщику технологии ИИ (США)", "Limited Use", "не хранится", "152-ФЗ"]) {
    assert.ok(text.includes(must), must);
  }
  assert.doesNotMatch(text, /[—–]/, "длинных тире нет");
  assert.doesNotMatch(text, /anthropic|claude|антропик|клод/i, "поставщик ИИ по имени не называется");
  assert.doesNotMatch(text, /speechkit|яндекс(?! диск)|yandex(?! disk)/i, "сервис распознавания по имени не называется");
  // То, что видят клиенты и поисковики: страницы продукта, оферта, описание API, расширение.
  for (const file of ["content/callhelper.ts", "content/callhelper-page.ts", "content/callhelper-offer.ts", "content/callhelper-api.ts", "content/callhelper-extension.ts", "content/callhelper-privacy.ts", "extension/callhelper/panel.html", "extension/callhelper/panel.mjs", "extension/callhelper/manifest.json"]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /speechkit|яндекс(?! браузер| диск)|yandex(?! browser| disk)/i, `${file}: сервис распознавания по имени не называется`);
  }
  assert.equal(CALLHELPER_PAY_ON ? /Platega/.test(text) : !/Platega/.test(text), true, "раздел об оплате — вместе с оплатой");
  const titles = CALLHELPER_PRIVACY.sections.map((s) => Number.parseInt(s.title, 10));
  assert.deepEqual(titles, titles.map((_, i) => i + 1), "разделы по порядку");

  assert.ok(read(`app/[locale]/${CALLHELPER_PRIVACY_PATH}/page.tsx`).includes("INVOICE_RU_PAYEE"), "исполнитель из хранилища");
  for (const file of ["app/sitemap.ts", "lib/agent/markdown.ts", "app/[locale]/callhelper/page.tsx", "app/[locale]/callhelper/offer/page.tsx", "app/[locale]/callhelper/extension/page.tsx"]) {
    assert.match(read(file), /CALLHELPER_PRIVACY_PATH/, file);
  }
  assert.match(read("components/callhelper/signup.tsx"), /privacyHref/, "согласие при регистрации — со ссылкой на политику");
});

test("оферта: обучение на репликах операторов и тариф WOW — в оферте и на странице продукта", () => {
  const offer = CALLHELPER_OFFER.sections.flatMap((s) => s.items).join("\n");
  assert.match(offer, /Сохранение реплик включено по умолчанию/);
  assert.match(offer, /реплики собеседника не сохраняются/i);
  assert.match(offer, /тарифе «WOW»: 24 990 ₽ за одно место оператора в месяц, в пакете 3 000 минут/);
  assert.match(offer, /набралось 5 000 минут/);
  assert.match(offer, /по всем её операторам вместе/);
  assert.match(offer, /на тарифах «Старт» и «Рабочий» и на пробном периоде и на них не отключается/);
  assert.match(offer, /Отключить сохранение можно только на тарифе «WOW»/);
  assert.equal(CALLHELPER_WOW.rub, 24_990);
  assert.ok(!CALLHELPER_TARIFFS.some((t) => t.rub === CALLHELPER_WOW.rub), "WOW не в списке тарифов сайта");
  // Владелец, 30.11.2026: «Больше никуда не выноси»; 01.12.2026: «добавь его
  // на промо странице» — страница продукта и её двойник для агентов.
  assert.match(read("app/[locale]/callhelper/page.tsx"), /CALLHELPER_WOW\.rub/);
  assert.match(read("lib/agent/markdown.ts"), /CALLHELPER_WOW\.afterMinutes/);
  // 02.12.2026: «Сделай третий, но он открывается из под замка после 5000
  // минут у компании» — карточка в магазине без покупки, в форме его нет.
  const shop = read("app/claudery/callhelper/page.tsx");
  assert.match(shop, /CALLHELPER_WOW\.afterMinutes/);
  assert.match(shop, /aria-disabled="true"/);
  assert.match(shop, /tariffs=\{CALLHELPER_TARIFFS\.map/);
  const elsewhere = [
    "content/callhelper.ts",
    "content/callhelper-api.ts",
    "content/callhelper-extension.ts",
    "components/home/callhelper-block.tsx",
    "components/callhelper/cabinet.tsx",
    "extension/callhelper/panel.mjs",
  ].map((f) => read(f)).join("\n") + JSON.stringify(CALLHELPER_PRIVACY);
  assert.doesNotMatch(elsewhere, /WOW|24[\s ]?990/);
});

test("DevUz Box: цену назначает сервер по компании, проверяет повторно при оплате и отклоняет старую сумму", async () => {
  const w = world({ plan: "work", operators: 5 });
  const order = { plan: "work", operators: 5, months: 1 };
  const full = 9900 * 5;
  const discounted = 6435 * 5;
  const billing = w.store.billing!;
  billing.box = async (orgId, now) => {
    assert.equal(orgId, w.org.id);
    assert.equal(now, NOW);
    return "eligible";
  };
  const info = (await w.ask("GET", "billing")).body as { box: string; months: number[]; tariffs: { rub: number }[] };
  assert.equal(info.box, "eligible");
  assert.deepEqual(info.tariffs.map((t) => t.rub), [3185, 6435]);
  assert.deepEqual(info.months, [1]);
  for (const months of [3, 6, 12]) {
    assert.deepEqual((await w.ask("POST", "billing", { ...order, months })).body, { error: "box_monthly" });
  }
  const paid = await w.ask("POST", "billing", { ...order, expected_rub: discounted });
  assert.equal((paid.body as { payment: { amount_rub: number } }).payment.amount_rub, discounted);
  billing.box = async () => "paused";
  assert.deepEqual((await w.ask("POST", "billing", { ...order, expected_rub: discounted })).body, { error: "price_changed" });
  billing.box = async () => "unavailable";
  assert.equal((await w.ask("POST", "billing", order)).status, 503);
  assert.equal(w.asked.length, 1);
  billing.box = async () => "none";
  const fake = await w.ask("POST", "billing", { ...order, box: true, discount: 35, org_id: "other" });
  assert.equal((fake.body as { payment: { amount_rub: number } }).payment.amount_rub, full);
  assert.deepEqual(w.asked[1], order);
  assert.match(read("lib/callhelper/billing-store.ts"), /\.eq\("amount_rub", amountRub\)/);
});

test("проверка цены и сценарии не читают квоту, у звонка всё ещё проверяется остаток", async () => {
  const { ask, store } = world({ plan: "work" });
  const reads: string[] = [];
  store.usedSeconds = async () => { reads.push("usage"); return 2500 * 60; };
  store.packMinutes = async () => { reads.push("packs"); return 0; };
  store.billing!.box = async () => { reads.push("box"); return "paused"; };
  assert.equal((await ask("GET", "billing")).status, 200);
  assert.equal((await ask("GET", "scripts")).status, 200);
  assert.equal((await ask("POST", "billing", { plan: "work", months: 1, operators: 1, expected_rub: 6435 })).status, 409);
  assert.deepEqual(reads, ["box", "box"]);
  assert.equal((await ask("POST", "calls")).status, 402);
  assert.deepEqual(reads.slice(2), ["usage", "packs"]);
});
