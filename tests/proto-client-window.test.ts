import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { mockupLinks, OFFER_HOURS } from "@/lib/admin/mockup-offer";
import { autoCloseAt, closedText, publicationExpired } from "@/lib/proto/auto-close";
import { inputOf } from "@/lib/proto/auto-close-read";
import { codeCookieHeader } from "@/lib/proto/codes";
import { pinCookieHeader } from "@/lib/proto/lock";
import { protoRoot, withBase } from "@/lib/proto/pages";

const token = "aB_4-" + "Z".repeat(38);
const created = "2026-12-20T14:00:00Z";
const start = Date.parse(created);
const hours = (h: number) => start + h * 3600_000;
const row = { id: "", name: "", prospect_id: null, auto: false, closed_at: null, lock: null, lockAt: null, opened_at: null, created_at: created };

test("одна дата публикации, разные правила только по числовой метке записи", () => {
  const sent = { sent_at: new Date(hours(6)).toISOString(), lead_id: null, prospect_id: null };
  assert.equal(autoCloseAt(inputOf(row, sent)), hours(30));
  assert.equal(autoCloseAt(inputOf({ ...row, openHours: 48 }, sent)), hours(48));
  assert.equal(autoCloseAt(inputOf({ ...row, openHours: 48, closed_at: created }, sent)), null);
  const fresh = { ...row, facts: { openHours: 48 } };
  assert.equal(publicationExpired(fresh, hours(48) - 1), false);
  assert.equal(publicationExpired(fresh, hours(48)), true);
  assert.equal(publicationExpired({ ...fresh, created_at: "" }, start), true);
  assert.equal(publicationExpired({ ...fresh, auto: true }, hours(50)), false);
  assert.equal(publicationExpired({ ...fresh, facts: { openHours: 48, open: true } }, hours(50)), false);
  assert.equal(publicationExpired({ ...fresh, facts: { openHours: 48, lock: "owner" } }, hours(50)), false);
  assert.match(closedText("Demo", 48), /48 часов/);
  assert.equal(OFFER_HOURS, 48);
});

test("48 часов с первого открытия: до него открыт, отправка срок не запускает", () => {
  const sent = { sent_at: created, lead_id: null, prospect_id: null };
  const first = { ...row, openHours: "48-first" };
  assert.equal(autoCloseAt(inputOf(first, sent)), null);
  assert.equal(autoCloseAt(inputOf({ ...first, opened_at: new Date(hours(100)).toISOString() }, sent)), hours(148));
  assert.equal(publicationExpired({ ...first, facts: { openHours: "48-first" } }, hours(500)), false);
  assert.match(readFileSync("lib/proto/serve.ts", "utf8"), /!fromPanel\(cookie, TEAM_COOKIE\)/, "просмотр команды срок не запускает");
});

test("два пути к одному макету, раздельные куки, без дубликата предложения", () => {
  const old = "https://devuz.studio/proto/" + token;
  const link = "https://devuz.studio/cases/" + token;
  assert.deepEqual(mockupLinks(link + "/uz " + old), [{ kind: "proto", token }]);
  assert.deepEqual(mockupLinks("devuz.studio/cases/portfolio devuz.studio/ru/cases/" + token + " " + link + "z"), []);
  for (const root of ["proto", "cases"] as const) {
    const base = "/" + root + "/" + token;
    assert.equal(protoRoot(new Request("https://devuz.studio" + base)), root);
    assert.equal(withBase("__PROTO_BASE__/uz", token, root), base + "/uz");
    assert.ok(pinCookieHeader("p", "lock", token, root).includes("Path=" + base + ";"));
    const cookie = codeCookieHeader({ protoId: "p", token, root, codeId: "c", codeHash: "hash", expiresAt: new Date(hours(24)).toISOString(), now: start });
    assert.ok(cookie.includes("Path=" + base + ";"));
    assert.ok(cookie.includes("Max-Age=86400"));
  }
});

test("нельзя обойти закрытие через старый путь, вложенную страницу или ролик", () => {
  const route = readFileSync("app/cases/[token]/[[...page]]/route.ts", "utf8");
  for (const call of ["serveProto(", "unlockProto(", "servePromo("]) assert.ok(route.includes(call));
  for (const file of ["lib/proto/store.ts", "lib/proto/promo-store.ts"]) {
    assert.ok(readFileSync(file, "utf8").includes("Boolean(data.closed_at) || publicationExpired(data)"));
  }
  for (const file of ["lib/proto/store.ts", "lib/proto/instant/store.ts"]) {
    assert.match(readFileSync(file, "utf8"), /\.insert\(\{[\s\S]*?openHours: 48/);
  }
});
