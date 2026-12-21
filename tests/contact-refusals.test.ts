import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { contactConflict } from "@/lib/admin/manual-review";
import { readInbound, replyAllowed } from "@/lib/admin/outreach-talk";
import { isAutoReply } from "@/lib/admin/sales-after-reply";

const active = { status: "sent", ai_handling: true, closed_reason: null };

test("отказ от предложения не выдаёт условия макета, даже после письма или во время очереди", () => {
  for (const body of [
    "Нет, макет не делайте", "Нет, не высылайте макет", "Не хочу бесплатный макет",
    "Макет нам не интересен", "Обойдёмся без макета", "Мы не будем делать макет",
    "Спасибо, нет", "Спасибо, нет, не тратьте время на макет", "Прекратите рассылку",
    "Спасибо за сообщение. Удалите мои персональные данные", "Отпишите меня от рассылки",
    "Позовите менеджера. Макет не делайте", "Не связывайся со мной",
    "Nie chcę żadnej makiety", "Nie chcę otrzymywać wiadomości", "Nie życzę sobie kontaktu",
    "Proszę o usunięcie moich danych", "Dziękuję, nie!", "Meni bazadan olib tashlang",
    "Ma’lumotlarimni o‘chiring", "Maket tayyorlamang", "Maketni yasamang", "Мени базадан ўчиринг",
  ]) {
    for (const stage of [null, "circle", "letter"] as const) {
      assert.equal(readInbound(body, { stage }), "stop", body);
    }
    assert.equal(replyAllowed(active, "ai", body), false, body);
    assert.equal(replyAllowed(active, "staff", body), false, body);
  }
  for (const body of ["Нет", "Nie", "Yo‘q", "Йўқ"]) {
    assert.equal(readInbound(body, { stage: "letter" }), "stop", body);
    assert.equal(replyAllowed(active, "ai", body), false, body);
  }
});

test("вопрос, просьба позвать человека, согласие и стандартный автоответ различаются", () => {
  for (const body of [
    "А макет бесплатный?", "Не могли бы вы объяснить, что входит в макет?",
    "Сколько стоит макет?", "Ile kosztuje makieta?", "Maket qancha turadi?",
    "Пит-стоп у нас называется так. Можно узнать цену?", "Можно записаться на макетирование?",
    "Хотим сайт для non-stop магазина. Какие сроки?", "Не хочу терять клиентов. Что посоветуете?",
  ]) assert.equal(readInbound(body, { stage: "letter" }), "talk", body);
  for (const body of ["Позвоните насчёт макета", "Proszę o telefon", "Menejerga ulang"]) {
    assert.equal(readInbound(body, { stage: "letter" }), "human", body);
  }
  for (const body of ["Да, делайте", "Хочу бесплатный макет", "Poproszę makietę", "Maketni tayyorlang"]) {
    assert.equal(readInbound(body, { stage: "letter" }), "proto", body);
  }
  for (const body of ["Спасибо за обращение. Менеджер перезвонит", "Ваше сообщение получено. Для отписки отправьте СТОП"]) {
    assert.ok(isAutoReply(body));
    assert.ok(!["stop", "human"].includes(readInbound(body)));
  }
});

test("вторая карточка с отказом проверяется по ID, адресу, ссылке и номеру в том же офисе", async () => {
  const identity = {
    office: "uz_ge", target: "@Demo_Example", target_user_id: "123",
    contacts: { phones: ["+998900000000"] },
  };
  const lookup = (data: Record<string, unknown>[], error = false) => {
    const source = {
      from(table: string) { assert.equal(table, "prospects"); return this; },
      select(fields: string) {
        assert.doesNotMatch(fields, /\*|message|email|draft|body/);
        return this;
      },
      eq(key: string, value: string) {
        assert.ok((key === "office" && value === "uz_ge") || (key === "closed_reason" && value === "refused"));
        return this;
      },
      or(filters: string) {
        assert.ok(filters.includes("target_user_id.eq.123"));
        assert.ok(filters.includes("target.ilike.*demo_example*"));
        assert.ok(filters.includes("contacts->>telegram.ilike.*demo_example*"));
        return this;
      },
      limit(size: number) { return { data: data.slice(0, size), error }; },
    };
    return contactConflict(source as unknown as Parameters<typeof contactConflict>[0], identity);
  };
  for (const row of [
    { target_user_id: 123 }, { target: "@demo_EXAMPLE" }, { target: "https://t.me/Demo_Example" },
    { telegram: ["@DEMO_example"] }, { whatsapp: ["+998 (90) 000-00-00"] }, { phones: ["900000000"] },
  ]) assert.equal(await lookup([{ ...row, closed_reason: "refused" }]), "refused");
  for (const target of ["@demoXexample", "@demo_example_2", "@other"]) {
    assert.equal(await lookup([{ target, closed_reason: "refused" }]), null, target);
  }
  assert.equal(await lookup([], true), "unknown");
  assert.equal(await lookup(Array(21).fill({ target: "@other" })), "unknown");
  const source = readFileSync(new URL("../lib/admin/outreach-talk-store.ts", import.meta.url), "utf8");
  const check = source.split("export async function canDeliverReply(")[1].split("\n}")[0];
  assert.match(check, /await contactConflict\(db,/);
  assert.match(check, /if \(match === null\) return true/);
  assert.doesNotMatch(source, /words: words\.slice/);
});
