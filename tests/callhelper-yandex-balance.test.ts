import assert from "node:assert/strict";
import { constants, generateKeyPairSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  ALERT_DAYS,
  ALERT_RUB,
  IAM_URL,
  avgDailyRub,
  balanceAlertText,
  balanceOf,
  billingVerdict,
  buildJwt,
  daysLeft,
  iamVerdict,
  parseBillingForm,
  parseSaKey,
  pastDays,
  shouldAlert,
} from "@/lib/callhelper/yandex-balance";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
// Выдуманные номера: настоящих ключей в тестах нет.
const KEY_JSON = JSON.stringify({
  id: "ajetestkey0000000001",
  service_account_id: "ajetestsa00000000001",
  created_at: "2026-12-03T00:00:00Z",
  key_algorithm: "RSA_2048",
  public_key: publicKey.export({ type: "spki", format: "pem" }).toString(),
  private_key: `PLEASE DO NOT REMOVE THIS LINE! Yandex.Cloud SA Key ID <ajetestkey0000000001>\n${PEM}`,
});

test("авторизованный ключ: строка Яндекса сверху срезается, кривой JSON не принимается", () => {
  const key = parseSaKey(KEY_JSON);
  assert.ok(key);
  assert.equal(key.id, "ajetestkey0000000001");
  assert.equal(key.serviceAccountId, "ajetestsa00000000001");
  assert.match(key.privateKey, /^-----BEGIN PRIVATE KEY-----/);
  assert.equal(parseSaKey("не json"), null);
  assert.equal(parseSaKey(JSON.stringify({ id: "x", service_account_id: "y", private_key: PEM })), null);
  assert.equal(parseSaKey(JSON.stringify({ id: "ajetestkey0000000001", service_account_id: "ajetestsa00000000001", private_key: "-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----" })), null);

  const ok = parseBillingForm({ account: " DN2TESTACCOUNT000001 ", key: KEY_JSON });
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.account, "dn2testaccount000001");
    assert.doesNotMatch(ok.json, /PLEASE DO NOT REMOVE/);
  }
  assert.deepEqual(parseBillingForm({ account: "short", key: KEY_JSON }), { ok: false, field: "account" });
  assert.deepEqual(parseBillingForm({ account: "dn2testaccount000001", key: "{}" }), { ok: false, field: "key" });
});

test("JWT для IAM: PS256, kid, iss, aud, час жизни, подпись сходится с открытым ключом", () => {
  const key = parseSaKey(KEY_JSON)!;
  const jwt = buildJwt(key, 1_800_000_000);
  const [h, b, s] = jwt.split(".");
  const head = JSON.parse(Buffer.from(h, "base64url").toString());
  const body = JSON.parse(Buffer.from(b, "base64url").toString());
  assert.deepEqual(head, { typ: "JWT", alg: "PS256", kid: "ajetestkey0000000001" });
  assert.deepEqual(body, { aud: IAM_URL, iss: "ajetestsa00000000001", iat: 1_800_000_000, exp: 1_800_003_600 });
  const good = verify("sha256", Buffer.from(`${h}.${b}`), { key: publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, Buffer.from(s, "base64url"));
  assert.ok(good);
});

test("ответы Яндекса словом; тело BillingAccount — остаток и валюта", () => {
  assert.equal(iamVerdict(200), null);
  assert.equal(iamVerdict(401), "key");
  assert.equal(iamVerdict(503), "down");
  assert.equal(billingVerdict(403), "access");
  assert.equal(billingVerdict(404), "account");
  assert.equal(billingVerdict(500), "down");
  assert.deepEqual(balanceOf({ id: "x", currency: "RUB", balance: "1234.567" }), { balance: 1234.57, currency: "RUB" });
  assert.deepEqual(balanceOf({ currency: "KZT", balance: "-10" }), { balance: -10, currency: "KZT" });
  assert.equal(balanceOf({ currency: "RUB" }), null);
  assert.equal(balanceOf({ balance: "abc" }), null);
});

test("средний расход — 7 полных дней по Москве до сегодняшнего, дни — остаток на средний", () => {
  const now = new Date("2026-12-10T09:00:00Z");
  const days = pastDays(now);
  assert.equal(days.length, 7);
  assert.equal(days[0], "2026-12-09");
  assert.equal(days[6], "2026-12-03");
  // 700 единиц за неделю = 112 ₽, 16 ₽ в день; сегодняшние не считаются.
  const units = Object.fromEntries(days.map((d) => [d, 100]));
  assert.equal(avgDailyRub({ ...units, "2026-12-10": 5000 }, now), 16);
  assert.equal(avgDailyRub({}, now), 0);
  assert.equal(daysLeft(100, 16), 6);
  assert.equal(daysLeft(-5, 16), 0);
  assert.equal(daysLeft(100, 0), null);
});

test("когда писать владельцу: 3 дня и меньше или 300 ₽ и меньше", () => {
  assert.equal(ALERT_DAYS, 3);
  assert.equal(ALERT_RUB, 300);
  assert.ok(shouldAlert({ balance: 2000, currency: "RUB" }, 3));
  assert.ok(!shouldAlert({ balance: 2000, currency: "RUB" }, 4));
  assert.ok(shouldAlert({ balance: 300, currency: "RUB" }, null));
  assert.ok(!shouldAlert({ balance: 301, currency: "RUB" }, null));
  assert.ok(!shouldAlert({ balance: 100, currency: "USD" }, 20), "порог в рублях — только для рублёвого счёта");
  const text = balanceAlertText({ balance: 250, currency: "RUB" }, 2);
  assert.match(text, /^💳 Яндекс Облако: на счёте 250 ₽, при нынешнем расходе хватит примерно на 2 дня\. Пополните: console\.yandex\.cloud → Биллинг$/);
  assert.doesNotMatch(text, /—/);
});

test("проверка раз в день днём, строка только владельцу, ключ — в хранилище после ответа Яндекса", () => {
  const store = readFileSync("lib/callhelper/yandex-balance-store.ts", "utf8");
  assert.match(store, /if \(!messageWindow\(now\)\) return "skip";/);
  assert.match(store, /\.eq\("role", "admin"\)/);
  assert.match(store, /job: "callhelper-balance"/);
  assert.match(store, /sttFetch\(IAM_URL/, "в Яндекс напрямую, мимо прокси");
  const actions = readFileSync("app/admin/callhelper/actions.ts", "utf8");
  const save = actions.slice(actions.indexOf("export async function saveBillingKey"));
  assert.ok(save.indexOf("fetchBalance(") < save.indexOf("saveAppSecret("), "сначала Яндекс, потом хранилище");
  assert.match(save, /requireRole\("admin"\)/);
  assert.match(save, /callhelper\.billing_key_saved", \{[^}]*meta: \{ keys: \[BILLING_ACCOUNT, BILLING_SA_KEY\] \}/);
  const sweep = readFileSync("app/api/reminders/sweep/route.ts", "utf8");
  assert.match(sweep, /checkYandexBalance\(new Date\(\)\)/);
});
