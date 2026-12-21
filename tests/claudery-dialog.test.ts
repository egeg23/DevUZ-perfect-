import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { acceptsReply, matchesOrder, orderNotes, telegramNick, telegramRefusal } from "@/lib/claudery/dialog";
import { clauderyReplyDict } from "@/content/admin-panel/lead-card";
import { PANEL_LOCALES, pick } from "@/lib/admin/i18n";
import { contactLink } from "@/lib/contact";

const read = (file: string) => readFileSync(file, "utf8");
const lead = { id: "L1", request_no: "D1", source: "claudery" };
const flow = { step: "pay", leadId: "L1", requestNo: "D1" };
const order = { leadId: "L1", requestNo: "D1", chatId: 7 };

test("отказ Telegram — один код 403 не доказывает блокировку, текст ответа остаётся на сервере", () => {
  for (const [code, description, outcome] of [
    [403, "Forbidden: bot was blocked by the user", "botBlocked"],
    [403, "Forbidden: user is deactivated", "accountInactive"],
    [403, "Forbidden: bot can't initiate conversation with a user", "startNeeded"],
    [403, "Forbidden: other reason", "telegramDenied"],
    [403, "", "telegramDenied"],
    [400, "Bad Request: chat not found", "chatNotFound"],
    [400, "unknown detail with private text", "telegramRejected"],
    [401, "Unauthorized", "botSetup"],
    [502, "Bad Gateway", "unconfirmed"],
  ] as const) {
    const result = telegramRefusal({ error_code: code, description }, 200);
    assert.deepEqual(result, { outcome, code });
    for (const locale of PANEL_LOCALES) assert.ok(pick(clauderyReplyDict, locale)[result.outcome].trim());
  }
  assert.deepEqual(telegramRefusal({ error_code: "403", description: null }, 403), { outcome: "telegramDenied", code: 403 });
  assert.deepEqual(telegramRefusal({ error_code: 90000 }, 200), { outcome: "telegramRejected", code: null });
});

test("лимит Telegram — только положительное целое время ожидания, подсказка на трёх языках", () => {
  assert.deepEqual(telegramRefusal({ parameters: { retry_after: 42 } }, 429),
    { outcome: "rateLimited", code: 429, retryAfter: 42 });
  for (const locale of PANEL_LOCALES) assert.match(pick(clauderyReplyDict, locale).waitSeconds(42), /42/);
  for (const value of [0, -1, 0.1, "private text", undefined, Number.MAX_SAFE_INTEGER + 1]) {
    assert.deepEqual(telegramRefusal({ parameters: { retry_after: value } }, 429), { outcome: "rateLimited", code: 429 });
  }
});

test("Telegram — только корректный @ник, без цифровых псевдонимов и ссылок из поля имени", () => {
  assert.equal(telegramNick(" @sample_user "), "@sample_user");
  assert.deepEqual(contactLink({ contact_handle: telegramNick("sample_user") }),
    { label: "@sample_user", url: "https://t.me/sample_user" });
  for (const raw of ["", "tg:12345678", "12345678", "@12345678", "a/bcd", "https://t.me/test", "Иван", undefined, null]) {
    assert.equal(telegramNick(raw), null);
  }
  assert.equal(orderNotes("Заказ. Написать клиенту в Telegram: tg:12345678."), "Заказ.");
  assert.equal(orderNotes("Заказ. Написать клиенту в Telegram: @old_name. Дальше"), "Заказ. Дальше");
});

test("чат только из активного заказа с совпадающими заявкой и номером", () => {
  assert.ok(matchesOrder(lead, flow, order));
  assert.ok(!matchesOrder({ ...lead, source: "form" }, flow, order));
  assert.ok(!matchesOrder({ ...lead, request_no: null }, flow, order));
  assert.ok(!matchesOrder(lead, null, order));
  assert.ok(!matchesOrder(lead, flow, null));
  for (const bad of [{ leadId: "L2" }, { requestNo: "D2" }]) {
    assert.ok(!matchesOrder(lead, { ...flow, ...bad }, order));
    assert.ok(!matchesOrder(lead, flow, { ...order, ...bad }));
  }
  for (const chatId of [0, -1, 0.1, Number.MAX_SAFE_INTEGER + 1]) {
    assert.ok(!matchesOrder(lead, flow, { ...order, chatId }));
  }
});

test("в переписку попадает ответ на ручное сообщение в этой заявке", () => {
  assert.equal(acceptsReply([]), false);
  assert.equal(acceptsReply([{ role: "assistant", content: "system" }]), false);
  const outgoing = { role: "assistant" as const, content: "Вопрос", clauderyMessageId: 15 };
  assert.ok(acceptsReply([outgoing]));
  assert.ok(acceptsReply([outgoing], 15));
  assert.ok(!acceptsReply([outgoing], 16));
  assert.ok(!acceptsReply([{ ...outgoing, role: "user" }], 15));
});

test("контакт раскрывается отдельно, действие повторно проверяет права и не принимает адресата", () => {
  const page = read("app/admin/leads/[id]/page.tsx");
  assert.match(page, /contact && sharedServices && reveals && isClaudery\s*\? await clauderyContact\(lead\)/);
  assert.match(page, /<ClauderyReply key=\{lead.id\} leadId=\{lead.id\} \/>/);
  const actions = read("app/admin/leads/[id]/actions.ts");
  const send = actions.slice(actions.indexOf("export async function writeClauderyAction"), actions.indexOf("export async function takeOverTalkAction"));
  for (const check of ["requireStaff()", "isPolishTeam(staff)", "leadById(leadId)", "canSeeLead(lead, staff)", "canReveal(lead, staff)"]) {
    assert.ok(send.includes(check) && send.indexOf(check) < send.indexOf("await sendClaudery("));
  }
  assert.doesNotMatch(send, /chatId|chat_id|tg_username/);
  assert.match(actions, /if \(lead.source === "claudery"\) return \{ ok: false, reason: "forbidden" \}/);
});
