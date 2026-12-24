import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { emptyState, healthIssues, step, type Issue, type UptimeState } from "@/lib/czechfarm/uptime";

const T = (time: string) => new Date(`2027-01-12T${time}:00+05:00`);

function run(passes: [string, Issue[], boolean?][], from: UptimeState = emptyState()) {
  let state = from;
  const said: string[][] = [];
  for (const [time, found, mayTell = true] of passes) {
    const r = step(state, found, T(time), mayTell);
    state = r.state;
    said.push(r.lines);
  }
  return { state, said };
}

test("сайт CZECHFARM: строка со второй проверки подряд, одна, и одна, когда прошло", () => {
  const { said, state } = run([["10:00", ["site"]], ["10:05", ["site"]], ["10:10", ["site"]], ["10:15", []], ["10:20", []]]);
  assert.deepEqual(said.map((l) => l.length), [0, 1, 0, 1, 0]);
  assert.match(said[1][0], /сайт не открывается\. С 12\.01, 10:00/);
  assert.match(said[3][0], /снова в порядке/);
  assert.equal(state.log.length, 1);
});

test("сайт CZECHFARM: одиночный сбой (выкатка) — ни строки, ни записи", () => {
  const { said, state } = run([["10:00", ["site", "admin"]], ["10:05", []]]);
  assert.deepEqual(said.flat(), []);
  assert.deepEqual(state.log, []);
});

test("сайт CZECHFARM: ночью молчим, утром одна строка о прошедшем, о стоящем — сразу", () => {
  const night = run([["02:00", ["site"], false], ["02:05", ["site"], false], ["02:10", [], false], ["07:00", ["bot"], false], ["07:05", ["bot"], false]]);
  assert.deepEqual(night.said.flat(), []);
  const morning = run([["08:00", ["bot"]], ["08:05", ["bot"]]], night.state);
  assert.equal(morning.said[0].length, 2);
  assert.match(morning.said[0].join("\n"), /бот не получает/);
  assert.match(morning.said[0].join("\n"), /сайт не открывается: 12\.01, 02:00/);
  assert.deepEqual(morning.said[1], []);
});

test("сайт CZECHFARM: ответ о здоровье — копия, бот, CRM, диск", () => {
  const good = { ok: true, backup: "2027-01-11", bot: "ok", crm: "ok", disk: "ok" };
  assert.deepEqual(healthIssues(good, T("02:55")), [], "до ночной копии вчерашняя — свежая");
  assert.deepEqual(healthIssues({ ...good, backup: "2027-01-10" }, T("12:00")), ["backup"]);
  assert.deepEqual(healthIssues({ ...good, backup: null }, T("12:00")), ["backup"]);
  assert.deepEqual(healthIssues({ ok: true }, T("12:00")), [], "прежняя версия сайта без этих полей — не беда");
  assert.deepEqual(healthIssues({ ...good, bot: "error", crm: "error", disk: "low" }, T("12:00")), ["bot", "crm", "disk"]);
  assert.deepEqual(healthIssues({ ...good, bot: "off" }, T("12:00")), []);
});

test("сайт CZECHFARM: проверку зовёт свип, пишет только владельцу и в разрешённые часы", () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  assert.match(read("app/api/reminders/sweep/route.ts"), /checkCzechfarm\(new Date\(\)\)/);
  const src = read("lib/czechfarm/uptime.ts");
  assert.match(src, /\.eq\("role", "admin"\)/);
  assert.match(src, /messageWindow\(now\)/);
});
