import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { menuOf } from "@/lib/admin/nav";
import { SECTIONS, homeOf, isPolishTeam, navOf, officeLabel, opens } from "@/lib/admin/roles";

const pl = { role: "head", office: "pl" } as const;

test("Польша видит рабочие разделы, даже когда родительская вкладка касаний закрыта", () => {
  const links = menuOf(pl).flatMap((group) => group.sections.map((s) => s.href));
  for (const href of ["/admin", "/admin/tasks", "/admin/team", "/admin/projects", "/admin/scout", "/admin/tenders", "/admin/help"]) {
    assert.ok(links.includes(href), href);
  }
  assert.ok(opens(pl, "/admin/settings"));
  assert.equal(homeOf(pl), "/admin");
  assert.equal(officeLabel(pl, "ru"), "Польша");
  assert.equal(officeLabel(pl, "pl"), "Polska");
});

test("галочка и роль не дают Польше доступ к общим аккаунтам, рассылкам и финансам", () => {
  const allOn = Object.fromEntries(SECTIONS.map((section) => [section.href, true]));
  const allowed = ["/admin", "/admin/tasks", "/admin/team", "/admin/projects", "/admin/scout", "/admin/tenders", "/admin/help", "/admin/settings", "/admin/markets"];
  for (const role of ["head", "manager"] as const) {
    const who = { ...pl, role, section_access: allOn };
    assert.deepEqual(navOf(who).map((section) => section.href).sort(), [...allowed].sort());
    assert.equal(opens(who, "/admin/unknown"), false);
  }
  assert.equal(opens({ ...pl, role: "manager" }, "/admin/team"), false);
  assert.equal(opens({ ...pl, section_access: { "/admin/projects": false } }, "/admin/projects"), false);
  assert.equal(opens({ ...pl, sections_off: ["/admin/scout"] }, "/admin/scout"), false);
});

test("у владельца все разделы, у руководителя УЗ/ГЕ прежнее меню", () => {
  const owner = { role: "admin", office: "all" } as const;
  const head = { role: "head", office: "uz_ge" } as const;
  assert.equal(isPolishTeam(owner), false);
  assert.deepEqual(navOf(owner), SECTIONS);
  assert.deepEqual(navOf(head), navOf({ role: "head" }));
  assert.ok(opens(head, "/admin/expenses"));
  assert.equal(officeLabel(head, "ru"), "Узбекистан и Грузия");
  assert.equal(officeLabel(owner, "ru"), "Все направления");
});

test("прямые действия с общими сервисами требуют проверки офиса до обращения к ним", () => {
  const read = (file: string) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
  for (const file of ["accounts", "expenses", "finance", "inbox", "prospect", "prospect/texts", "partners", "contracts", "mockups"]) {
    assert.ok(read("app/admin/" + file + "/actions.ts").includes("@/lib/admin/global-guard"), file);
  }
  const guard = read("lib/admin/global-guard.ts");
  assert.match(guard, /if \(isPolishTeam\(staff\)\) redirect/);
  assert.match(guard, /return staff && !isPolishTeam\(staff\) \? staff : null/);
  const scout = read("app/admin/scout/actions.ts");
  assert.equal(scout.match(/if \(isPolishTeam\(staff\)\) redirect/g)?.length, 2);
  const card = read("app/admin/leads/[id]/actions.ts");
  for (const call of ["takeOverTalk", "queueStaffReply", "writeToClient", "assignAndNotify"]) {
    const index = card.indexOf("await " + call + "(");
    assert.ok(index > 0, call);
    assert.match(card.slice(card.lastIndexOf("export async function", index), index), /if \(isPolishTeam\(staff\)\)/, call);
  }
});
