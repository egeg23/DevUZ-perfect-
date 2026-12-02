import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { partsOf } from "@/components/callhelper/launch-countdown";
import { CALLHELPER_LAUNCH, CALLHELPER_LAUNCH_AT, launchMs, signupOpenAt } from "@/lib/callhelper/tariffs";

const read = (f: string) => readFileSync(f, "utf8");
const MIN = 60_000;

test("запуск: минута запуска в день CALLHELPER_LAUNCH, 10:00 по Москве", () => {
  assert.ok(CALLHELPER_LAUNCH_AT.startsWith(`${CALLHELPER_LAUNCH}T10:00:00+03:00`));
  assert.equal(new Date(launchMs()).toISOString(), `${CALLHELPER_LAUNCH}T07:00:00.000Z`);
});

test("регистрация открывается сама с минуты запуска, выключатель владельца главнее", () => {
  const t = launchMs();
  // Без нажатий владельца решает дата.
  assert.equal(signupOpenAt(t - MIN, null), false);
  assert.equal(signupOpenAt(t, null), true);
  assert.equal(signupOpenAt(t + 30 * 24 * 60 * MIN, null), true);
  // «Открыть» открывает и до запуска.
  assert.equal(signupOpenAt(t - MIN, { open: true, at: new Date(t - 5 * MIN).toISOString() }), true);
  // «Закрыть» до запуска дату не отменяет: в минуту запуска регистрация открыта.
  const before = { open: false, at: new Date(t - 5 * MIN).toISOString() };
  assert.equal(signupOpenAt(t - MIN, before), false);
  assert.equal(signupOpenAt(t + MIN, before), true);
  // «Закрыть» после запуска держит закрытой.
  assert.equal(signupOpenAt(t + 10 * MIN, { open: false, at: new Date(t + 5 * MIN).toISOString() }), false);
  // Мусор в записи не открывает раньше времени.
  assert.equal(signupOpenAt(t - MIN, { open: "yes", at: null }), false);
});

test("обратный отсчёт: дни, часы, минуты, секунды; ниже нуля не уходит", () => {
  assert.deepEqual(partsOf(((2 * 24 + 3) * 60 + 4) * MIN + 5_000), [2, 3, 4, 5]);
  assert.deepEqual(partsOf(999), [0, 0, 0, 0]);
  assert.deepEqual(partsOf(-5_000), [0, 0, 0, 0]);
});

test("отсчёт стоит на странице продукта и на главной, после нуля страница перечитывается", () => {
  const page = read("app/[locale]/callhelper/page.tsx");
  assert.match(page, /<LaunchCountdown at=\{CALLHELPER_LAUNCH_AT\} refresh \/>/);
  assert.match(read("components/home/callhelper-block.tsx"), /<LaunchCountdown at=\{CALLHELPER_LAUNCH_AT\} compact after=/);
  const timer = read("components/callhelper/launch-countdown.tsx");
  assert.match(timer, /if \(done && refresh\) router\.refresh\(\)/);
  // Сервер решает по той же минуте, что видит отсчёт.
  assert.match(read("lib/callhelper/signup-store.ts"), /signupOpenAt\(now\.getTime\(\)/);
});
