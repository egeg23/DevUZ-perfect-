import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { appFolderPath, devuzFolder, devuzPath, extOriginOf, providerOf, recFileOf, recordDaysOf, stateOfBody } from "@/lib/callhelper/rec-storage";
import { signLinkState, verifyLinkState } from "@/lib/callhelper/rec-storage-store";

/**
 * Записи разговоров в облако (владелец, 07.12.2026: «чтобы при загрузке не на
 * свой компьютер, а в какой-нибудь общий Google диск… Либо на нашем
 * Яндекс.Облаке»; на выбор — «Оба варианта»).
 */

const ORG = "5a344f81-9e24-4666-b22b-e8bcf1040d93";

test("файл записи: имя из расширения, размер до 200 МБ, без путей", () => {
  assert.deepEqual(recFileOf({ name: "2026-12-07_14-32-05_Анна_deal-45.webm", size: 1000 }), { name: "2026-12-07_14-32-05_Анна_deal-45.webm", kind: "audio", size: 1000 });
  assert.equal(recFileOf({ name: "2026-12-07_14-32-05_Анна.txt", size: 10 })?.kind, "text");
  for (const bad of [{ name: "a/b.webm", size: 1 }, { name: "../x.webm", size: 1 }, { name: "x.exe", size: 1 }, { name: "2026-12-07.webm", size: 0 }, { name: "2026-12-07.webm", size: 201 * 1024 * 1024 }, { name: "2026-12-07.webm", size: 1.5 }]) {
    assert.equal(recFileOf(bad), null, JSON.stringify(bad));
  }
});

test("пути: папка колл-центра в хранилище DevUz по дням по Москве, на Яндекс Диске компании — папка приложения", () => {
  const at = new Date("2026-12-07T22:30:00Z"); // по Москве уже 8 декабря
  assert.equal(devuzFolder({ id: ORG, name: "Сияние Севера (тестовый доступ)" }), "disk:/CallHelper/5a344f81", "кириллица в имени не нужна: папку узнаём по номеру");
  assert.equal(devuzFolder({ id: ORG, name: "Ulybka Clinic" }), "disk:/CallHelper/ulybka-clinic-5a344f81");
  assert.equal(devuzPath({ id: ORG, name: "Ulybka" }, at, "f.webm"), "disk:/CallHelper/ulybka-5a344f81/2026-12-08/f.webm");
  assert.equal(appFolderPath(at, "f.webm"), "app:/2026-12-08/f.webm");
});

test("цели и сроки: только из списка", () => {
  assert.equal(providerOf("gdrive"), "google");
  assert.equal(providerOf("ydisk"), "yandex");
  assert.equal(providerOf("devuz"), null);
  assert.equal(recordDaysOf(90), 90);
  assert.equal(recordDaysOf(45), null);
  assert.equal(extOriginOf("chrome-extension://ngkpojnedlpoefaehigmmddpllapgdop"), "chrome-extension://ngkpojnedlpoefaehigmmddpllapgdop");
  assert.equal(extOriginOf("https://evil.example"), null);
});

test("подключение диска: state подписан, на чужой колл-центр не подменить, живёт полчаса", () => {
  const key = Buffer.alloc(32, 7);
  const now = Date.parse("2026-12-07T10:00:00Z");
  const signed = signLinkState({ kind: "org", orgId: ORG }, key, now);
  assert.deepEqual(verifyLinkState(signed, key, now + 60_000), { kind: "org", orgId: ORG });
  assert.equal(verifyLinkState(signed, key, now + 31 * 60_000), null, "старше получаса");
  assert.equal(verifyLinkState(signed.replace(ORG, "6a344f81-9e24-4666-b22b-e8bcf1040d93"), key, now), null, "подменили колл-центр");
  assert.equal(verifyLinkState(signed, Buffer.alloc(32, 8), now), null, "чужой ключ");
  assert.deepEqual(stateOfBody(`devuz.${ORG}`), { kind: "devuz", staffId: ORG });
  assert.equal(stateOfBody("admin.x"), null);
});

test("звук через наш сервер не идёт, ключ диска только зашифрованным, Google — только файлы CallHelper", () => {
  const store = readFileSync("lib/callhelper/rec-storage-store.ts", "utf8");
  assert.match(store, /seal\(tokens, key\)/, "ключ обновления — только зашифрованным");
  assert.doesNotMatch(store, /req\.bytes|arrayBuffer\(\)|\.stream\(/, "сервер файл не принимает, только выдаёт ссылку");
  const pure = readFileSync("lib/callhelper/rec-storage.ts", "utf8");
  assert.match(pure, /auth\/drive\.file"/, "Google: только файлы, созданные CallHelper");
  assert.match(pure, /cloud_api:disk\.app_folder"/, "Яндекс Диск компании: только папка приложения");
  const panel = readFileSync("extension/callhelper/panel.mjs", "utf8");
  assert.match(panel, /report\("record", "rec_upload", error\)/, "облако не приняло — отчёт о сбое");
  assert.match(panel, /saveFile\(recDir, `\$\{name\}\.webm`, take\.blob\)/, "и запись на компьютер оператора, чтобы не пропала");
  const manifest = JSON.parse(readFileSync("extension/callhelper/manifest.json", "utf8"));
  assert.ok(manifest.optional_host_permissions.includes("https://*/*"), "доступ к адресу загрузки Яндекс Диска — необязательным разрешением, по нажатию");
});
