import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { contactChecks, routeAutoCard } from "@/lib/admin/manual-review";

const phone = "+998900000000";
const card = {
  office: "uz_ge", target: phone, target_user_id: null, contacts: { phones: [phone] },
  autopilot_at: "2026-12-01", dispatch_by: "scout", dispatch_at: "2026-12-02",
};
const head = { id: "head", office: "uz_ge" };

// Проверяем условия самого UPDATE. Перед записью карточку может взять сотрудник.
function fixture(options: {
  staff?: typeof head[]; matches?: { closed_reason: string | null }[];
  changed?: Record<string, unknown>; lookupError?: boolean;
} = {}) {
  const prospect: Record<string, unknown> = {
    ...card, id: "p", status: "sending", ai_handling: true, claimed_by: null, closed_reason: null,
    lead_id: null, touched_by: null, sent_at: null, autopilot_replied_at: null, ...options.changed,
  };
  const writes: Record<string, unknown>[] = [];
  const db = {
    from(table: string) {
      assert.ok(["prospects", "staff"].includes(table));
      let patch: Record<string, unknown> | null = null;
      const where: Record<string, unknown> = {};
      const query = {
        eq(k: string, value: unknown) { where[k] = value; return query; },
        is(k: string, value: unknown) { return query.eq(k, value); },
        neq(k: string, value: unknown) { assert.deepEqual([k, value], ["id", "p"]); return query; },
        or(filters: string) { assert.ok(filters.length > 0); return query; },
        update(values: Record<string, unknown>) { assert.equal(table, "prospects"); patch = values; return query; },
        select() {
          if (!patch) return query;
          if (!Object.entries(where).every(([key, value]) => prospect[key] === value)) return { data: [] };
          writes.push(patch);
          Object.assign(prospect, patch);
          return { data: [{ id: "p" }] };
        },
        limit() { return { data: options.matches?.map(m => ({ target: phone, ...m })) ?? [], error: options.lookupError }; },
        get data() {
          assert.deepEqual(where, { role: "head", is_active: true, office: "uz_ge" });
          return options.staff ?? [head];
        },
      };
      return query;
    },
  } as unknown as Parameters<typeof routeAutoCard>[0];
  return { db, writes, prospect };
}

test("ручной разбор получает единственный руководитель офиса, касания и лида нет", async () => {
  const { db, writes, prospect } = fixture({ staff: [head, { id: "other", office: "pl" }] });
  assert.equal(await routeAutoCard(db, "p", card, phone, null, "нет Telegram"), "manual");
  assert.equal(prospect.claimed_by, "head");
  assert.equal(prospect.target, phone);
  assert.equal(prospect.ai_handling, false);
  assert.equal(prospect.dispatch_by, null);
  assert.equal(prospect.dispatch_at, null);
  for (const column of ["touched_by", "touched_at", "lead_id", "sent_at"]) assert.ok(!(column in writes[0]));
  assert.equal(await routeAutoCard(db, "p", card, phone, null, "повтор"), null);
  assert.equal(writes.length, 1);
});

test("нет номера, дубль, отказ, неопределённый руководитель или сбой сверки — только на проверку", async () => {
  for (const options of [
    { staff: [] }, { staff: [head, head] }, { staff: [{ id: "other", office: "pl" }] },
    { matches: [{ closed_reason: "refused" }] }, { matches: [{ closed_reason: null }] },
    { lookupError: true }, { noPhone: true },
  ]) {
    const { db, prospect } = fixture(options);
    const hand = "noPhone" in options ? null : phone;
    const fallback = "matches" in options || "lookupError" in options ? "+998901111111" : null;
    assert.equal(await routeAutoCard(db, "p", card, hand, fallback, "нет Telegram"), "manual");
    assert.equal(prospect.claimed_by, null);
    assert.equal(prospect.target, null);
    assert.equal(prospect.ai_handling, false);
    assert.deepEqual(prospect.contacts, { phones: [phone] });
    assert.ok(String(prospect.failure).length > "нет Telegram".length);
    if (options.matches?.[0]?.closed_reason) assert.match(String(prospect.failure), /отказался/);
  }
  const orphan = fixture();
  await routeAutoCard(orphan.db, "p", { ...card, contacts: {} }, null, null, "нет Telegram");
  assert.equal(orphan.prospect.target, phone);
  assert.equal(orphan.prospect.claimed_by, null);
});

test("гонка за карточку и смена офиса не дают перезаписать назначение", async () => {
  for (const changed of [
    { claimed_by: "manager" }, { closed_reason: "refused" }, { lead_id: "lead" },
    { status: "sent" }, { touched_by: "manager" }, { office: "pl" }, { dispatch_by: "other" },
    { dispatch_at: "later" }, { ai_handling: false }, { target: "@other" }, { autopilot_at: null },
  ]) {
    const { db, writes } = fixture({ changed });
    assert.equal(await routeAutoCard(db, "p", card, phone, null, "нет Telegram"), null);
    assert.equal(writes.length, 0);
  }
});

test("до ручного разбора можно проверить следующий номер, если не было дубля или отказа", async () => {
  const { db, prospect } = fixture();
  const next = "+998901111111";
  const updated = { ...card, contacts: { phones: [phone, next] } };
  assert.equal(await routeAutoCard(db, "p", updated, phone, next, "нет Telegram"), "phone");
  assert.equal(prospect.target, next);
  assert.equal(prospect.status, "sending");
  assert.equal(prospect.claimed_by, null);
  const filters = contactChecks({ ...updated, target: "@studio", target_user_id: "123" });
  assert.ok(filters.includes("target.like.*9*0*1*1*1*1*1*1*1*"));
  assert.ok(filters.includes("target.ilike.*studio*"));
  assert.ok(filters.includes("target_user_id.eq.123"));
  assert.ok(filters.includes("contacts->>whatsapp.like.*9*0*0*0*0*0*0*0*0*"));
});

test("ручная карточка автопрогона не привязывается к входящему до реального контакта", () => {
  const read = (file: string) => readFileSync(new URL("../lib/admin/" + file + ".ts", import.meta.url), "utf8");
  assert.match(read("outreach-talk-store"), /status\.neq\.manual,autopilot_at\.is\.null/);
  assert.match(read("outreach-talk-store"), /prospect\.status === "manual" && prospect\.autopilot_at/);
  assert.match(read("outreach-queue"), /if \(data\.autopilot_at && data\.office === "uz_ge"\)/);
  assert.doesNotMatch(read("autopilot"), /карточки ушли на звонок/);
  assert.match(read("autopilot"), /Ждут ручного разбора/);
});
