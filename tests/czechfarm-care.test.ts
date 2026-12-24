import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { clientWeek, firstWorkday, monthTasks, monthText, ownerWeek, weekOf } from "@/lib/czechfarm/care";
import { countDay, emptyState, type DayCount, type UptimeState } from "@/lib/czechfarm/uptime";
import { dashSpots } from "@/lib/proto/plain-text";

const HEALTH = { ok: true, backup: "2027-01-10", bot: "ok", crm: "ok", disk: "ok" };
const DAYS: Record<string, DayCount> = Object.fromEntries(
  [4, 5, 6, 7, 8, 9, 10, 11].map((d) => [`2027-01-${String(d).padStart(2, "0")}`, { checks: 288, down: 0, backup: true }]),
);
const good = (): UptimeState => ({ ...emptyState(), days: structuredClone(DAYS), health: HEALTH, certUntil: "2027-03-01T00:00:00Z", domainUntil: "2027-11-11T00:00:00Z" });
const show = (text: string) => process.env.SHOW && console.log(`\n${text}\n`);

test("обслуживание CZECHFARM: спокойная неделя — владельцу и в группу", () => {
  const state = good();
  const week = weekOf(state, "2027-01-11")!;
  assert.equal(week.checks, 2016, "только прошлая неделя, без сегодняшнего дня");
  const mine = ownerWeek(week, state, "off");
  const theirs = clientWeek(week, state)!;
  show(mine);
  show(theirs);
  for (const text of [mine, theirs]) {
    assert.match(text, /с 4 по 10 января/);
    assert.match(text, /в 2 016 проверках из 2 016/);
    assert.match(text, /копии: 7 из 7 дней/);
    assert.match(text, /Сбоев не было/);
    assert.deepEqual(dashSpots(text), []);
  }
  assert.match(mine, /Домен оплачен до 11 ноября 2027/);
});

test("обслуживание CZECHFARM: сбой назван со временем, незакрытая беда в группу не уходит", () => {
  const state = good();
  state.days!["2027-01-07"] = { checks: 288, down: 4, backup: false };
  state.log = [
    { issue: "site", from: "2027-01-07T09:05:00Z", to: "2027-01-07T09:25:00Z" },
    { issue: "bot", from: "2026-12-30T09:05:00Z", to: "2026-12-30T09:25:00Z" },
  ];
  const week = weekOf(state, "2027-01-11")!;
  const text = clientWeek(week, state)!;
  show(text);
  assert.match(text, /⚠️ Сайт открылся в 2 012 проверках из 2 016/);
  assert.match(text, /⚠️ Резервные копии: 6 из 7/);
  assert.match(text, /сайт не открывается, с 7 января 14:05 до 7 января 14:25/);
  assert.doesNotMatch(text, /бот не получает/, "сбой прошлой недели сюда не идёт");
  assert.doesNotMatch(text, /Сбоев не было/);

  state.open = { crm: { since: "2027-01-10T09:00:00Z", fails: 9, told: true } };
  const now = weekOf(state, "2027-01-11")!;
  assert.equal(clientWeek(now, state), null);
  assert.match(ownerWeek(now, state, "held"), /🔴 обращения не доходят в CRM[\s\S]*В группу сводку не отправляю/);
  assert.equal(weekOf(emptyState(), "2027-01-11"), null, "проверок не было — сводки нет");
});

test("обслуживание CZECHFARM: счёт проверок по дням", () => {
  const at = (iso: string) => new Date(iso);
  let days = countDay(undefined, ["site"], undefined, at("2027-01-04T18:55:00Z"));
  days = countDay(days, [], { ...HEALTH, backup: "2027-01-04" }, at("2027-01-04T19:05:00Z"));
  days = countDay(days, [], { ...HEALTH, backup: "2027-01-05" }, at("2027-01-05T00:05:00Z"));
  assert.deepEqual(days, { "2027-01-04": { checks: 1, down: 1 }, "2027-01-05": { checks: 2, down: 0, backup: true } });
});

test("обслуживание CZECHFARM: задачи месяца — в первый рабочий день и со сроком впереди", () => {
  assert.equal(firstWorkday("2027-01"), "2027-01-04");
  assert.equal(firstWorkday("2027-05"), "2027-05-03");
  for (let m = 1; m <= 12; m += 1) {
    const month = `2027-${String(m).padStart(2, "0")}`;
    const start = Date.parse(`${firstWorkday(month)}T10:00:00+05:00`);
    for (const t of monthTasks(month)) assert.ok(t.due.getTime() > start, `${t.title}: срок прошёл`);
  }
  assert.ok(!monthTasks("2027-01").some((t) => /отчёт/.test(t.title)), "за декабрь отчёта нет: поддержки ещё не было");
  assert.match(monthTasks("2027-02")[0].title, /отчёт и акт за январь/);
  assert.deepEqual(monthTasks("2028-01").map((t) => t.title), ["CZECHFARM: отчёт и акт за декабрь"]);
  const text = monthText("2027-02", monthTasks("2027-02"));
  show(text);
  assert.match(text, /до 5 февраля: отчёт и акт за январь/);
});

test("обслуживание CZECHFARM: в группу пишет скаут, только включённую и только их чат", () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  assert.match(read("app/api/reminders/sweep/route.ts"), /runCare\(new Date\(\)\)/);
  const care = read("lib/czechfarm/care.ts");
  assert.match(care, /payload\(CARE_KEY\)\?\.group/);
  assert.match(care, /\.eq\("role", "admin"\)/);
  const scout = read("scout/runner.mjs");
  assert.match(scout, /if \(!title\.includes\(CARE_TITLE\)\)/);
  assert.ok(scout.indexOf("title.includes(CARE_TITLE)") < scout.indexOf("peer = dialog.entity"));
});
