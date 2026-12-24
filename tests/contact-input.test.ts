import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CONTACT_HINT, contactReachable } from "@/lib/contact-input";
import { locales } from "@/lib/i18n";

test("контакт: по чему можно ответить — проходит", () => {
  for (const ok of ["+998 90 123-45-67", "8 (900) 123 45 67", "WhatsApp +48 600 100 200", "@ivan_petrov", "ivan_petrov", "https://t.me/ivanp", "мой телеграм @ivanp", "a.b@mail.ru", "Иван, a@b.uz"]) {
    assert.equal(contactReachable(ok), true, ok);
  }
});

test("контакт: слово, обрывок номера и пустота — нет", () => {
  for (const bad of ["Тест", "Wy", "8898", "", "   ", "позвоните мне", "@", "test"]) {
    assert.equal(contactReachable(bad), false, bad);
  }
});

test("подсказка есть на каждом языке, проверка — в каждой форме и на сервере", () => {
  for (const l of locales) assert.ok(CONTACT_HINT[l].length > 10, l);
  const forms = execFileSync("grep", ["-rl", 'fetch("/api/lead"', "components", "app"], { encoding: "utf8" }).trim().split("\n");
  assert.ok(forms.length >= 5);
  for (const f of forms) assert.match(readFileSync(f, "utf8"), /if \(!checkContact\(/, f);
  assert.match(readFileSync("app/api/lead/route.ts", "utf8"), /contactReachable\(contact\)/);
});
