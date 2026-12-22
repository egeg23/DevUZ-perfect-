import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { NOW_MAX, nowTail, wordsEvent } from "../extension/callhelper/live-words.mjs";

/** Слова клиента, пока он говорит (владелец, 22.12.2026: «Мне важна скорость»). */
test("строка «Клиент: …»: хвост сказанного целыми словами", () => {
  assert.equal(nowTail("  это   дорого "), "это дорого");
  const long = nowTail("слово ".repeat(60));
  assert.ok(long.length <= NOW_MAX + 1 && long.startsWith("…слово"), long);
  assert.equal(nowTail(null), "");
});

test("события второго потока: только текущая реплика клиента, ранний ответ — с возражением", () => {
  assert.deepEqual(wordsEvent({ turn: "c2", words: "это до" }, "c2"), { show: "это до" });
  assert.equal(wordsEvent({ turn: "c1", words: "старое" }, "c2"), null, "опоздавшие слова прошлой реплики не показываем");
  assert.equal(wordsEvent({ turn: "c2", words: "поздно" }, ""), null, "реплика кончилась: дальше решает ответ на неё");
  const early = { turn: "c2", early: true, phrase: "Понимаю.", hint: { objection: { name: "Дорого" } } };
  assert.deepEqual(wordsEvent(early, "c2"), { early });
  assert.equal(wordsEvent({ ...early, hint: {} }, "c2"), null);
  assert.equal(wordsEvent({ beat: true }, "c2"), null);
});

test("панель: второй поток закрывается с концом звонка, без него всё идёт как раньше", () => {
  const panel = readFileSync("extension/callhelper/panel.mjs", "utf8");
  assert.match(panel, /mine\.listen\?\.abort\(\)/);
  assert.match(panel, /mine\.words && who === "client"/, "номер реплики — только когда второй поток открыт");
  assert.match(panel, /got\?\.early && !operatorTalks\(\)/, "пока оператор говорит, текст под глазами не меняется");
  assert.match(readFileSync("extension/callhelper/panel.html", "utf8"), /id="now"[\s\S]*id="objection"/, "слова над подсказкой");
  assert.match(readFileSync("extension/callhelper/panel.css", "utf8"), /\.said \{ height:/, "высота постоянная: подсказка не прыгает");
});
