import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { FLOAT_CSS, FLOAT_PARTS, floatHelp, floatSupported } from "../extension/callhelper/float.mjs";

// Владелец, 03.12.2026: «Давай окно поверх расширения первым делом делаем».

test("окно поверх всех окон: только где браузер умеет, причина отказа простыми словами", () => {
  assert.equal(floatSupported({}), false);
  assert.equal(floatSupported({ documentPictureInPicture: { requestWindow: () => {} } }), true);
  assert.match(floatHelp(Object.assign(new Error("requires user activation"), { name: "NotAllowedError" })), /только нажатием/);
  assert.match(floatHelp(new TypeError("Cannot read properties of undefined")), /Chrome или Edge версии 116/);
  assert.match(floatHelp(new Error("что-то")), /Ответ браузера: что-то/);
  for (const t of [floatHelp(new Error("x")), FLOAT_CSS]) assert.doesNotMatch(t, /—|–| - /);
});

test("окно — копия панели: те же части, кнопка в звонке, стоп через кнопку панели", () => {
  const html = readFileSync("extension/callhelper/panel.html", "utf8");
  for (const id of FLOAT_PARTS) assert.match(html, new RegExp(`id="${id}"`), `в панели есть #${id}`);
  assert.match(html, /id="float"[^>]*hidden/);
  const panel = readFileSync("extension/callhelper/panel.mjs", "utf8");
  assert.match(panel, /floatSupported\(window\)/);
  assert.match(panel, /onStop: \(\) => \$\("stop"\)\.click\(\)/);
  const manifest = JSON.parse(readFileSync("extension/callhelper/manifest.json", "utf8"));
  assert.equal(manifest.minimum_chrome_version, "116");
});
