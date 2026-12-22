import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import { CLIENT_STATES, clientRows, clientState, clientsSummary } from "@/lib/callhelper/clients";
import { OWNER_TABS, TAB_OF_BLOCK, blockHref, ownerTab, tabOfHash } from "@/lib/callhelper/owner-tabs";

const now = new Date("2026-12-22T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

test("раздел CallHelper — вкладками: у каждого блока своя, старая ссылка с # находит её", () => {
  assert.equal(ownerTab(undefined), "clients");
  assert.equal(ownerTab("чужое"), "clients");
  assert.equal(ownerTab("records"), "records");
  assert.equal(tabOfHash("#box"), "records");
  assert.equal(tabOfHash("#stt"), "settings");
  assert.equal(tabOfHash("#constructor"), null);
  assert.equal(tabOfHash(""), null);
  assert.equal(blockHref("regions", { r: "saved" }), "/admin/callhelper?tab=settings&r=saved#regions");
  // Каждый якорь блока на странице знает свою вкладку, пустых вкладок нет.
  const files = readdirSync("components/admin").filter((f) => f.startsWith("callhelper-"));
  const ids = files.flatMap((f) => [...readFileSync(`components/admin/${f}`, "utf8").matchAll(/<section id="([\w-]+)"/g)].map((m) => m[1]));
  for (const id of ids) assert.ok(Object.hasOwn(TAB_OF_BLOCK, id), `блок #${id} без вкладки`);
  for (const tab of OWNER_TABS) assert.ok(Object.values(TAB_OF_BLOCK).includes(tab), `пустая вкладка ${tab}`);
  assert.doesNotMatch(readFileSync("app/admin/callhelper/actions.ts", "utf8"), /redirect\(`\$\{PAGE\}/, "возврат после действия — в свою вкладку");
  const page = readFileSync("app/admin/callhelper/page.tsx", "utf8");
  assert.match(page, /owner && tab === "clients" \? <Clients/, "клиенты — только владельцу");
  assert.match(page, /!owner \|\| tab === "desk" \? <CallHelperDesk/, "с галочкой раздела — один суфлёр");
});

test("клиент: новый, пробует, пользуется, затих, не начал, отключён", () => {
  const at = now.getTime();
  const state = (registered: number, last: number | null, paidNow = false, active = true) =>
    clientState({ active, paidNow, registeredAt: Date.parse(ago(registered)), lastCallAt: last === null ? null : Date.parse(ago(last)) }, at);
  assert.equal(state(1, null), "new");
  assert.equal(state(8, null), "idle");
  assert.equal(state(1, 0), "trying");
  assert.equal(state(30, 2, true), "using");
  assert.equal(state(30, 15, true), "quiet");
  assert.equal(state(1, 0, true, false), "off");
});

test("таблица клиентов: регистрация, ниша по сценарию, звонки, деньги; отключённые в «всего» не входят", () => {
  const org = (id: string, over: object = {}) => ({ id, name: id, contact: "", party: null, plan: "trial", active: true, createdAt: ago(1), paidUntil: null, ...over });
  const rows = clientRows({
    now,
    orgs: [org("старый", { plan: "start", createdAt: ago(20), paidUntil: ago(-10) }), org("новый", { party: "person" }), org("ушёл", { active: false })],
    calls: [{ orgId: "старый", startedAt: ago(10) }, { orgId: "старый", startedAt: ago(1) }],
    usage: [{ orgId: "старый", seconds: 90 }, { orgId: "старый", seconds: 45 }],
    scripts: [{ orgId: "старый", niche: "windows" }, { orgId: "старый", niche: "windows" }, { orgId: "новый", niche: null }],
    operators: [{ orgId: "старый" }],
    payments: [{ orgId: "старый", amountRub: 4900 }],
  });
  assert.deepEqual(rows.map((r) => r.name), ["новый", "ушёл", "старый"], "свежие сверху");
  const old = rows[2];
  assert.deepEqual([old.state, old.calls, old.calls7, old.minutes, old.operators, old.paidRub, old.paidNow], ["using", 2, 1, 2, 1, 4900, true]);
  assert.equal(old.niches.length, 1);
  assert.equal(old.lastCallAt, ago(1));
  assert.deepEqual([rows[0].state, rows[0].party, rows[0].niches.length], ["new", "person", 0]);
  const sum = clientsSummary(rows, now);
  assert.deepEqual([sum.total, sum.registered7, sum.registered30, sum.paying], [2, 1, 2, 1]);
  assert.equal(CLIENT_STATES.reduce((n, s) => n + sum.byState[s], 0), rows.length);
  assert.match(readFileSync("lib/callhelper/clients-store.ts", "utf8"), /throw new Error/, "неполную таблицу не показываем");
});
