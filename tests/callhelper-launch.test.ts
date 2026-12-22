import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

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

// Владелец, 22.12.2026: «Убираем лист ожидания и открываем регистрацию».
test("листа ожидания и отсчёта на сайте нет: главная и страница продукта ведут в регистрацию", () => {
  const page = read("app/[locale]/callhelper/page.tsx");
  const block = read("components/home/callhelper-block.tsx");
  for (const [name, text] of [["страница", page], ["главная", block], ["слова главной", read("content/callhelper.ts")], ["слова страницы", read("content/callhelper-page.ts")], ["агенты", read("lib/agent/markdown.ts")], ["агенты по-английски", read("content/callhelper-agent.ts")], ["статьи", read("content/callhelper-articles.ts")]]) {
    assert.doesNotMatch(text, /лист\S* ожидания|waitlist|LaunchCountdown|Запуск \{/i, name);
  }
  assert.match(block, /#start`/);
  assert.match(page, /open \? \(/, "закрыть регистрацию владелец по-прежнему может");
  assert.match(read("lib/callhelper/signup-store.ts"), /signupOpenAt\(now\.getTime\(\)/);
});
