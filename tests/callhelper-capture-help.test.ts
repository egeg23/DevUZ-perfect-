import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { captureHelp, rawOf } from "../extension/callhelper/capture-help.mjs";

// Владелец, 03.12.2026: «Сделай чтобы было видно настоящую причину и как решить, простым языком».

test("звук вкладки: своя причина и шаги на каждый ответ браузера", () => {
  const invoked = captureHelp(new Error("Extension has not been invoked for the current page (see activeTab permission). Chrome pages cannot be captured."), "tab");
  assert.match(invoked, /не разрешил слушать эту вкладку/);
  assert.match(invoked, /значок CallHelper/);
  assert.match(invoked, /Ответ браузера: Extension has not been invoked/);

  assert.match(captureHelp(new Error("Cannot capture a tab with an active stream."), "tab"), /уже слушает что-то другое/);
  assert.match(captureHelp(new TypeError("Cannot read properties of undefined (reading 'getMediaStreamId')"), "tab"), /не даёт расширениям слушать вкладку/);
  assert.match(captureHelp(new Error("no_tab"), "tab"), /Не нашёл вкладку/);
  assert.match(captureHelp(new Error("system_page"), "tab"), /служебная страница/);
  assert.match(captureHelp(new Error("что-то новое"), "tab"), /Не получилось подключиться к звуку вкладки.*Ответ браузера: что-то новое/);
});

test("звук компьютера и микрофон: причины простыми словами", () => {
  assert.match(captureHelp(new Error("no_system_audio"), "system"), /Также поделиться системным звуком/);
  const denied = Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
  assert.match(captureHelp(denied, "system"), /Окно выбора экрана закрыли/);
  assert.match(captureHelp(Object.assign(new Error("Requested device not found"), { name: "NotFoundError" }), "mic"), /Не нашёл микрофон/);
  assert.match(captureHelp(Object.assign(new Error("Could not start audio source"), { name: "NotReadableError" }), "mic"), /занят другой программой/);
  assert.match(captureHelp(denied, "mic"), /Нужен доступ к микрофону/);
});

test("ответ браузера короткий, тексты без длинных тире, панель берёт их отсюда", () => {
  assert.equal(rawOf(null), "");
  assert.ok(rawOf(new Error("x".repeat(500))).length <= 160);
  for (const [e, w] of [[new Error("no_tab"), "tab"], [new Error("no_system_audio"), "system"], [new Error("?"), "mic"]] as const) {
    assert.doesNotMatch(captureHelp(e, w), /[—–]| - /);
  }
  const panel = readFileSync("extension/callhelper/panel.mjs", "utf8");
  assert.match(panel, /captureHelp\(error, fromSystem \? "system" : "tab"\)/);
  assert.match(panel, /captureHelp\(error, "mic"\)/);
});
