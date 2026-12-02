import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { ALERT_GAP_MS, sttAlertText, sttRefusal } from "@/lib/callhelper/stt-alert";

test("отказ распознавания по счёту или ключу: что считается отказом, что нет", () => {
  for (const d of ["http 402", "http 401", "http 403", "http 429", "grpc 7: Permission denied", "grpc 16: Unauthenticated", "grpc 8: quota"]) {
    assert.ok(sttRefusal(d), d);
  }
  // Сеть, таймаут и сбой самого Яндекса — не про деньги.
  for (const d of ["http 500", "http 503", "grpc 14: unavailable", "grpc 4: deadline", "closed", "timeout", "aborted", "connect", ""]) {
    assert.equal(sttRefusal(d), null, d);
  }
  assert.equal(sttRefusal("grpc 7: Permission denied"), "grpc 7");
});

test("строка владельцу: что случилось и куда смотреть, без тире и разметки из ответа", () => {
  const text = sttAlertText("grpc 7", "grpc 7: <b>billing</b> account is not active");
  assert.match(text, /Биллинг/);
  assert.match(text, /у всех клиентов/);
  assert.doesNotMatch(text, /<b>billing/);
  assert.ok(ALERT_GAP_MS >= 60 * 60 * 1000, "не чаще раза в несколько часов");
});

test("строка уходит только владельцу, в окно бота, и висит на обоих путях распознавания", () => {
  const alert = readFileSync("lib/callhelper/stt-alert.ts", "utf8");
  assert.match(alert, /\.eq\("role", "admin"\)/);
  assert.match(alert, /if \(!messageWindow\(now\)\) return;/);
  const store = readFileSync("lib/callhelper/api-store.ts", "utf8");
  assert.match(store, /void alertSttRefusal\(detail\)/);
  assert.match(store, /void alertSttRefusal\(`http \$\{res\.status\}`\)/);
});
