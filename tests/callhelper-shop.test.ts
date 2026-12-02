import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_BACK_PATH, CALLHELPER_PAY_ON, CALLHELPER_SHOP_PATH, buyerEmail } from "@/lib/callhelper/billing";

const read = (f: string) => readFileSync(f, "utf8");

test("оплата тарифа — через магазин Claudery, который одобрила Platega", () => {
  assert.equal(CALLHELPER_SHOP_PATH, "/claudery/callhelper");
  assert.ok(CALLHELPER_BACK_PATH.startsWith(`${CALLHELPER_SHOP_PATH}/`), "возврат с оплаты — через магазин");
  const page = read("app/claudery/callhelper/page.tsx");
  assert.match(page, /CALLHELPER_PAY_ON \?/, "форма — только с включённой оплатой");
  assert.match(page, /<Footer s=\{seller\} \/>/, "подвал магазина: продавец, поддержка, документы");
  assert.match(page, /CALLHELPER_TARIFFS/, "цены — из tariffs.ts");
  assert.match(read("app/claudery/callhelper/buy.tsx"), /\/api\/callhelper\/buy/);
  assert.match(read("app/claudery/page.tsx"), /CALLHELPER_SHOP_PATH/, "карточка на витрине");
  assert.match(read("app/[locale]/callhelper/page.tsx"), /href=\{CALLHELPER_SHOP_PATH\}/, "«Подключить тариф» ведёт в магазин");
  assert.equal(existsSync("components/callhelper/buy.tsx"), false, "второй формы покупки нет");
  // Витрина Claudery — товар, а не услуга (правило Platega).
  for (const f of ["app/claudery/callhelper/page.tsx", "app/claudery/callhelper/buy.tsx"]) {
    assert.doesNotMatch(read(f), /помощ|консультац|услуг|специалист/i, f);
    assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\//g, ""), /[—–]/, `${f}: без длинных тире`);
  }
  assert.ok(CALLHELPER_PAY_ON);
});

test("возврат: только номер счёта дальше в кабинет, мусор не пропускается", async () => {
  const { GET } = await import("@/app/claudery/callhelper/back/route");
  const id = "11111111-2222-4333-8444-555555555555";
  const to = (q: string) => GET(new Request(`https://devuz.studio/claudery/callhelper/back${q}`)).headers.get("location") ?? "";
  assert.match(to(`?pay=${id}`), new RegExp(`/ru/callhelper/cabinet\\?pay=${id}$`));
  assert.match(to(`?buy=${id}`), new RegExp(`/ru/callhelper/cabinet\\?buy=${id}$`));
  assert.match(to("?pay=javascript:alert(1)"), /\/ru\/callhelper\/cabinet$/);
  assert.match(to(""), /\/ru\/callhelper\/cabinet$/);
});

test("номер покупателя для Platega: почта кабинета, иначе постоянный по номеру", () => {
  assert.equal(buyerEmail(" Boss@Call.RU ", "o1"), "boss@call.ru");
  assert.equal(buyerEmail(null, "o1"), "callhelper-o1@mail.ru");
  assert.equal(buyerEmail("не почта", "o2"), "callhelper-o2@mail.ru");
  const store = read("lib/callhelper/billing-store.ts");
  assert.match(store, /metadata: \{ user_email: email \}/);
  assert.match(store, /CALLHELPER_BACK_PATH\}\?pay=/);
  assert.match(store, /CALLHELPER_BACK_PATH\}\?buy=/);
});
