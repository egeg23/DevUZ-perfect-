import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { sweepIssues, transition, visibleIssues, type SweepHealth } from "@/lib/admin/sweep-health";

/**
 * Правило одно: сказать один раз про аварию и один раз про восстановление.
 *
 * Ошибка здесь не видна ни в типах, ни на глаз — она проявляется у
 * владельца либо двенадцатью сообщениями в час, либо тишиной вместо
 * тревоги. Второе хуже: механизм напоминаний существует ровно затем,
 * чтобы о лиде не забыли, и его молчаливая поломка означает остывшие
 * лиды, о которых узнают через неделю.
 */

const START = "2026-09-10T09:00:00.000Z";
const fail = (reason = "прокси не отвечает") => ({ ok: false as const, reason });
const ok = (at = START) => ({ ok: true as const, at });

/** Прогоняет цепочку исходов, собирая всё, о чём сообщили. */
function run(outcomes: Array<ReturnType<typeof fail> | ReturnType<typeof ok>>) {
  let state: SweepHealth | null = null;
  const said: string[] = [];
  for (const outcome of outcomes) {
    const step = transition(state, outcome);
    state = step.next;
    if (step.announce) said.push(step.announce);
  }
  return { state: state as SweepHealth, said };
}

test("о поломке сообщают на третьей неудаче, а не на первой", () => {
  // Одиночный сбой Telegram — обычное дело. Тревога на первой же неудаче
  // приучает её игнорировать, и настоящую аварию тоже не заметят.
  assert.deepEqual(run([fail()]).said, []);
  assert.deepEqual(run([fail(), fail()]).said, []);
  assert.deepEqual(run([fail(), fail(), fail()]).said, ["broken"]);
});

test("о поломке сообщают один раз, сколько бы она ни длилась", () => {
  const { said, state } = run(Array.from({ length: 40 }, () => fail()));
  assert.deepEqual(said, ["broken"], "авария разбудила владельца больше одного раза");
  assert.equal(state.consecutive_failures, 40);
  assert.equal(state.alerted, true);
});

test("восстановление сообщается ровно тогда, когда о поломке говорили", () => {
  assert.deepEqual(run([fail(), fail(), fail(), ok()]).said, ["broken", "recovered"]);

  // А вот пара неудач подряд, о которых не сообщали, восстановления не
  // заслуживает: иначе владелец получает «снова работает» о том, что и не
  // переставало.
  assert.deepEqual(run([fail(), fail(), ok()]).said, []);
  assert.deepEqual(run([ok()]).said, []);
});

test("удачный проход сбрасывает счётчик, и цикл считается заново", () => {
  const { state, said } = run([
    fail(), fail(), fail(),   // авария → сообщили
    ok(),                     // починилось → сообщили
    fail(), fail(),           // снова сбоит, но ещё не порог
  ]);
  assert.deepEqual(said, ["broken", "recovered"]);
  assert.equal(state.consecutive_failures, 2);
  assert.equal(state.alerted, false, "вторая авария не сможет разбудить владельца");

  // Третья неудача в новом цикле снова обязана сообщить.
  const third = transition(state, fail());
  assert.equal(third.announce, "broken");
});

test("последний удачный проход переживает аварию", () => {
  // По нему панель показывает, когда механизм работал в последний раз.
  // Затерев его при неудаче, мы бы лишились единственного признака,
  // отличающего «свип падает» от «свип не запускался вовсе».
  const { state } = run([ok("2026-09-10T09:00:00.000Z"), fail(), fail(), fail()]);
  assert.equal(state.last_ok_at, "2026-09-10T09:00:00.000Z");
  assert.equal(state.last_error, "прокси не отвечает");
});

test("длинную ошибку не тащим в базу целиком", () => {
  const { state } = run([fail("я".repeat(5000))]);
  assert.ok((state.last_error ?? "").length <= 200);
});

/**
 * Проход за раз — один. 07.10.2026 проходы накладывались друг на друга,
 * пока сервер был занят сборкой, и каждый новый отнимал процессор у тех,
 * что ещё шли.
 */
test("свип не накладывается сам на себя: второй проход отвечает «занято» и ничего не делает", () => {
  const route = readFileSync(new URL("../app/api/reminders/sweep/route.ts", import.meta.url), "utf8");
  const guard = route.indexOf("if (sweeping) return Response.json({ ok: false, busy: true");
  const body = route.indexOf("async function sweep()");
  assert.ok(guard > 0, "второй проход начнёт работу поверх первого");
  assert.ok(guard < body, "проверка «занято» стоит после начала работы");
  assert.match(route, /sweeping = true;\s*try \{\s*return await sweep\(\);\s*\} finally \{\s*sweeping = false;/, "флаг не снимается при ошибке — свип остановится навсегда");
});

test("частичная ошибка видна до следующего прохода, без общей тревоги и чужих данных", () => {
  const check = sweepIssues();
  check.flag("tasks", "pl");
  check.flag("tasks", "pl");
  check.flag("touches");
  check.flag("scout");
  check.flag("leads");
  check.flag("redelivery");
  check.reminder("uz_ge", "partial");
  check.reminder("pl", "ok");
  assert.equal(check.outage(0), null);
  const step = transition(null, { ok: true, at: START, issues: check.issues });
  assert.equal(step.next.last_ok_at, START);
  assert.equal(step.next.consecutive_failures, 0);
  assert.equal(step.announce, null);
  assert.deepEqual(visibleIssues(step.next.issues, "pl"), ["tasks"]);
  assert.deepEqual(visibleIssues(step.next.issues, "uz_ge"), ["leads", "redelivery", "reminders", "touches", "scout"]);
  assert.equal(visibleIssues(step.next.issues, "all").length, 6);
  assert.deepEqual(visibleIssues(undefined, "all"), []);
  const clean = transition(step.next, { ok: true, at: START, issues: sweepIssues().issues });
  assert.deepEqual(visibleIssues(clean.next.issues, "all"), []);
  assert.equal(clean.announce, null);
});

test("исключение или недоступность одного офиса не объявляет общую аварию", () => {
  const check = sweepIssues();
  check.reminder("pl", "unreadable");
  assert.equal(check.outage(0), null);
  check.reminder("uz_ge", "ok");
  assert.equal(check.outage(0), null);
  check.reminder("uz_ge", "unreadable");
  assert.ok(check.outage(0));
  check.reminder("pl", "offline");
  check.reminder("uz_ge", "offline");
  assert.ok(check.outage(0));
  assert.equal(check.outage(1), null);
});

test("из старого или повреждённого снимка на плашку выходят только известные метки", () => {
  const issues = JSON.parse('{"pl":["tasks","не показывать"],"uz_ge":["lead_id=42","tasks","tasks"]}');
  assert.deepEqual(visibleIssues(issues, "all"), ["tasks"]);
  const page = readFileSync(new URL("../app/admin/hq/page.tsx", import.meta.url), "utf8");
  assert.match(page, /staff\.office !== "pl" \? <SweepBanner locale=\{staff\.panel_locale\} issuesFor=\{staff\.office\}/);
  const route = readFileSync(new URL("../app/api/reminders/sweep/route.ts", import.meta.url), "utf8");
  for (const stage of ["tasks", "touches", "scout", "leads", "redelivery"]) assert.ok(route.includes('flag("' + stage + '"'));
  assert.equal(route.match(/await runLeadReminders\(/g)?.length, 1);
  assert.match(route, /if \(failure\) await recordFailure\(failure, issues\);\s*else await recordSuccess\(issues\);/);
});
