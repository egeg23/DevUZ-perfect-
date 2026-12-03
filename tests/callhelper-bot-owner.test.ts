import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// Владелец, 03.12.2026: «Сообщения и обращения в бота по callhelper идут только мне, их могу видеть только я».
test("CallHelper в боте: слова о продукте узнаются, обычный колл-центр — нет", async () => {
  const { mentionsCallhelper } = await import("@/lib/qualify/callhelper-chat");
  for (const t of ["Хочу подключить CallHelper", "call helper для операторов", "коллхелпер сколько стоит", "Как работает ваш ИИ-суфлёр?", "нужны подсказки для операторов"])
    assert.ok(mentionsCallhelper(t), t);
  for (const t of ["Нужен сайт для колл-центра", "Хочу интернет-магазин", "", null]) assert.equal(mentionsCallhelper(t), false, String(t));
});

test("CallHelper в боте: обращение только владельцу, руководителю — нет", async () => {
  const { readersFor } = await import("@/lib/qualify/bot-inbox-store");
  const list = [
    { id: "o", owner: true },
    { id: "h", owner: false },
  ];
  assert.deepEqual(readersFor(list, true).map((r) => r.id), ["o"]);
  assert.deepEqual(readersFor(list, false).map((r) => r.id), ["o", "h"]);
});

test("CallHelper в боте: лид — за владельцем мимо очереди, отметка чата при регистрации и восстановлении", () => {
  const engine = read("lib/qualify/engine.ts");
  assert.match(engine, /options\.ownerOnly && !options\.existing[\s\S]{0,300}assignToOwner[\s\S]{0,200}CALLHELPER_LEAD_HEADING/);
  const hook = read("app/api/telegram/webhook/route.ts");
  assert.match(hook, /if \(reset \|\| signupTokenOf\(start\)\) await markCallhelperChat\(chat\.id\)/);
  assert.match(hook, /ownerOnly: callhelper,/);
  assert.equal((hook.match(/notifyInbox\(\{[^}]*callhelper[^}]*\}\)/g) ?? []).length, 3, "все три пути обращения знают о CallHelper");
  assert.match(read("lib/admin/inbox-store.ts"), /viewer\.role === "admin" \? new Set<number>\(\) : await callhelperChats/);
  assert.match(read("lib/qualify/lead-owner-notify.ts"), /input\.ownerOnly && staff\?\.role !== "admin"/);
});
