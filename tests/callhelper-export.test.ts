import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "node:test";

import { CALLHELPER_EXPORT_COPY } from "@/content/callhelper-export";
import { CALLHELPER_API_DOCS, CALLHELPER_API_WEBHOOK } from "@/content/callhelper-api";
import { CALLHELPER_OFFER, CALLHELPER_OFFER_DATE } from "@/content/callhelper-offer";
import { CALLHELPER_PRIVACY, CALLHELPER_PRIVACY_DATE } from "@/content/callhelper-privacy";
import { safePost } from "@/lib/audit/fetch";
import { handleApi, type ApiRequest, type ApiStore, type StoredCall } from "@/lib/callhelper/api";
import {
  bitrixComment,
  bitrixTarget,
  crmEvent,
  crmModeOf,
  crmRequest,
  crmRetryable,
  crmSignatureOk,
  crmTestEvent,
  crmUrlOf,
  type CrmEvent,
} from "@/lib/callhelper/crm";
import { CSV_HEAD, callsCsv, csvCell, exportRange, externalIdOf } from "@/lib/callhelper/export";
import { keyHash, newOrgKey, type CallSummary, type Org } from "@/lib/callhelper/orgs";
import type { StatCall } from "@/lib/callhelper/stats";

/**
 * Выгрузка итогов звонков и номер звонка из АТС (владелец, 03.12.2026:
 * «Делай все пункты» на «Выгрузка итогов звонка в amoCRM и Битрикс24» и
 * «Связка с записью АТС: номер звонка из их АТС в нашем итоге»).
 */

const NOW = new Date("2026-12-15T10:00:00Z");
const KEY = newOrgKey();
const SECRET = "b".repeat(64);

const summary = (o: Partial<CallSummary> = {}): CallSummary => ({
  seconds: 120,
  lines: 8,
  stages: [
    { name: "Приветствие", done: true },
    { name: "Записать", done: false },
  ],
  stagesDone: 1,
  objections: ["Дорого"],
  banned: [],
  missingMust: [],
  recordNotice: true,
  ...o,
});

function world(over: Partial<Org> = {}, stat: StatCall[] = []) {
  const org: Org = { id: "org-1", name: "Тест", plan: "work", operators: 3, trialStartedAt: null, paidUntil: null, active: true, ...over };
  const calls: StoredCall[] = [];
  const sent: CrmEvent[] = [];
  const crm = { url: null as string | null };
  const store = {
    orgByKeyHash: async (h: string) => (h === keyHash(KEY) ? org : null),
    usedSeconds: async () => 0,
    startTrial: async () => undefined,
    scripts: async () => [],
    createCall: async (_o: string, c: { operator: string; externalId: string; source: string }, now: Date) => {
      const call: StoredCall = { id: `22222222-2222-4222-8222-00000000000${calls.length + 1}`, scriptId: null, startedAt: now.toISOString(), endedAt: null, operator: c.operator, externalId: c.externalId || null, source: c.source, seconds: 0, summary: null };
      calls.push(call);
      return call;
    },
    call: async (_o: string, id: string) => calls.find((c) => c.id === id) ?? null,
    activeCalls: async () => calls.filter((c) => !c.endedAt).length,
    tick: async () => undefined,
    endCall: async (_o: string, id: string, s: CallSummary, now: Date) => {
      const c = calls.find((x) => x.id === id)!;
      c.endedAt = now.toISOString();
      c.summary = s;
      c.seconds = s.seconds;
    },
    calls: async () => calls,
    limit: () => true,
    account: { statCalls: async () => stat },
    crm: {
      get: async () => ({ url: crm.url, mode: crm.url ? crmModeOf(crm.url) : null, last: null }),
      save: async (_o: string, url: string | null) => {
        crm.url = url;
        return { secret: url ? SECRET : null };
      },
      send: async (_o: string, e: CrmEvent) => {
        sent.push(e);
        return { at: NOW.toISOString(), status: 200, ok: true };
      },
    },
  } as unknown as ApiStore;
  const ask = (method: string, path: string, body?: unknown, now = NOW) => {
    const [p, q = ""] = path.split("?");
    const req: ApiRequest = { method, path: p.split("/").filter(Boolean), query: new URLSearchParams(q), auth: `Bearer ${KEY}`, json: async () => body ?? {}, bytes: async () => new Uint8Array() };
    return handleApi(req, store, now);
  };
  return { org, calls, sent, crm, ask };
}

test("номер звонка в АТС: до 120 знаков, латиница, цифры и ._:-; иначе 400", async () => {
  assert.equal(externalIdOf(undefined), "");
  assert.equal(externalIdOf(" deal:45 "), "deal:45");
  assert.equal(externalIdOf(1701853), "1701853");
  assert.equal(externalIdOf("a".repeat(121)), null);
  assert.equal(externalIdOf("звонок 1"), null);
  assert.equal(externalIdOf("+79001234567"), null, "телефон клиента с плюсом не пройдёт");
  const w = world();
  assert.equal((await w.ask("POST", "calls", { external_id: "x y" })).status, 400);
  const made = await w.ask("POST", "calls", { external_id: "1701853.4471" });
  assert.equal(made.status, 201);
  assert.equal((made.body as { call: { external_id: string } }).call.external_id, "1701853.4471");
  const list = (await w.ask("GET", "calls")).body as { calls: { external_id: string }[] };
  assert.equal(list.calls[0].external_id, "1701853.4471");
});

test("CSV: BOM, «;», шапка, формулы обезврежены, оценка из callScore", () => {
  const csv = callsCsv([
    { startedAt: "2026-12-14T07:05:00Z", operator: "=HYPERLINK(1)", seconds: 184, externalId: "call-1", summary: summary({ banned: ["гарантирую"], recordNotice: false }) },
    { startedAt: "2026-12-13T07:00:00Z", operator: "Анна; Ким", seconds: 60, summary: null, locked: true },
  ]);
  assert.ok(csv.startsWith("﻿"));
  const rows = csv.slice(1).trimEnd().split("\r\n");
  assert.equal(rows[0], CSV_HEAD.join(";"));
  assert.match(rows[1], /^13\.12\.2026 10:00;"Анна; Ким";1:00;разбор откроется после оплаты/, "старые первыми, время по Москве");
  assert.match(rows[2], /^14\.12\.2026 10:05;'=HYPERLINK\(1\);3:04;1;2;Дорого;нет;гарантирую;;42;call-1;$/);
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell("-5"), "'-5");
});

test("выгрузка: период до 90 дней, пробный закрытое не открывает", async () => {
  assert.ok(exportRange("2026-12-01", "2026-12-15", NOW));
  assert.equal(exportRange("2026-09-01", "2026-12-15", NOW), null, "длиннее 90 дней");
  assert.equal(exportRange("2026-12-16", "2026-12-16", NOW), null, "в будущем");
  assert.equal(exportRange("2026-12-10", "2026-12-01", NOW), null);

  const stat: StatCall[] = Array.from({ length: 7 }, (_, i) => ({ startedAt: `2026-12-${String(5 + i).padStart(2, "0")}T09:00:00Z`, operator: "Анна", seconds: 100, summary: summary(), externalId: `c-${i}` }));
  const trial = world({ plan: "trial" }, stat);
  const reply = await trial.ask("GET", "export?from=2026-12-01&to=2026-12-15");
  assert.equal(reply.status, 200);
  assert.ok(reply.file);
  assert.equal(reply.file.name, "callhelper-2026-12-01_2026-12-15.csv");
  assert.equal(reply.file.text.match(/разбор откроется после оплаты/g)?.length, 2, "после пятого звонка разбор закрыт и в файле");
  assert.match(reply.file.text, /c-6/, "номер в АТС виден и у закрытых");

  const paid = world({}, stat);
  const part = await paid.ask("GET", "export?from=2026-12-08&to=2026-12-09");
  assert.equal(part.file!.text.trimEnd().split("\r\n").length, 3, "шапка и два дня");
  assert.equal((await paid.ask("GET", "export?from=2026-01-01&to=2026-12-15")).status, 400);

  // Пароль задан — выгрузка только из кабинета.
  const locked = world({ login: "boss@example.ru" }, stat);
  assert.equal((await locked.ask("GET", "export?from=2026-12-01&to=2026-12-02")).status, 403);
});

test("CRM: адрес только https, секрет один раз, итог уходит после звонка", async () => {
  assert.equal(crmUrlOf("http://example.ru/x"), null);
  assert.equal(crmUrlOf("https://user:pass@example.ru/x"), null);
  assert.equal(crmUrlOf("https://127.0.0.1/x"), null);
  assert.equal(crmUrlOf("https://example.ru:22/x"), null);
  assert.equal(crmUrlOf("https://example.ru/hook?a=1"), "https://example.ru/hook?a=1");

  const w = world();
  assert.equal((await w.ask("PUT", "crm", { url: "http://example.ru" })).status, 400);
  const saved = await w.ask("PUT", "crm", { url: "https://example.ru/hook" });
  assert.equal(saved.status, 200);
  assert.equal((saved.body as { crm: { secret: string } }).crm.secret, SECRET);
  const got = (await w.ask("GET", "crm")).body as { crm: Record<string, unknown> };
  assert.equal(got.crm.url, "https://example.ru/hook");
  assert.equal("secret" in got.crm, false, "секрет второй раз не отдаётся");

  const start = await w.ask("POST", "calls", { operator: "Анна", external_id: "deal:45" });
  const id = (start.body as { call: { id: string } }).call.id;
  await w.ask("POST", `calls/${id}/end`, { lines: [{ who: "operator", text: "Здравствуйте, разговор записывается" }] }, new Date(NOW.getTime() + 90_000));
  assert.equal(w.sent.length, 1);
  assert.equal(w.sent[0].event, "call.ended");
  assert.equal(w.sent[0].external_id, "deal:45");
  assert.equal(w.sent[0].operator, "Анна");
  assert.equal(w.sent[0].seconds, 90);
  assert.equal(typeof w.sent[0].score, "number");

  const t = await w.ask("POST", "crm/test");
  assert.equal(t.status, 200);
  assert.equal(w.sent[1].event, "call.test");

  // Пароль задан — настройки CRM только из кабинета.
  assert.equal((await world({ login: "boss@example.ru" }).ask("GET", "crm")).status, 403);
});

test("CRM: подпись HMAC, Битрикс24 комментарием в ленту, пробный закрыт", () => {
  const e = crmEvent({ id: "c1", externalId: "deal:45", operator: "Анна", startedAt: NOW.toISOString(), seconds: 184, summary: summary({ recordNotice: false }) });
  const req = crmRequest("https://example.ru/hook", SECRET, e);
  assert.notEqual(req, "no_entity");
  if (req === "no_entity") return;
  assert.equal(req.body, JSON.stringify(e));
  assert.ok(crmSignatureOk(req.body, SECRET, req.headers["X-CallHelper-Signature"]));
  assert.ok(!crmSignatureOk(req.body + " ", SECRET, req.headers["X-CallHelper-Signature"]));
  assert.equal(req.headers["X-CallHelper-Event"], "call.ended");

  const bx = "https://portal.bitrix24.ru/rest/1/abc123/";
  assert.equal(crmModeOf(bx), "bitrix24");
  assert.deepEqual(bitrixTarget("deal:45"), { type: "deal", id: 45 });
  assert.equal(bitrixTarget("1701853.4471"), null);
  const b = crmRequest(bx, SECRET, e);
  assert.ok(b !== "no_entity");
  assert.equal(b.url, `${bx}crm.timeline.comment.add.json`);
  const fields = JSON.parse(b.body).fields;
  assert.equal(fields.ENTITY_TYPE, "deal");
  assert.equal(fields.ENTITY_ID, 45);
  assert.match(fields.COMMENT, /не предупредил о записи/);
  assert.doesNotMatch(bitrixComment(e), /[—–]| - /, "без длинных тире");
  assert.equal(crmRequest(bx, SECRET, { ...e, external_id: "x" }), "no_entity");
  const probe = crmRequest(bx, SECRET, crmTestEvent(NOW));
  assert.ok(probe !== "no_entity" && probe.url.endsWith("/profile.json"));

  const locked = crmEvent({ id: "c2", externalId: null, operator: null, startedAt: NOW.toISOString(), seconds: 60, summary: summary(), locked: true });
  assert.equal(locked.summary, null);
  assert.equal(locked.score, null);
  assert.equal(locked.summary_locked, true);

  assert.ok(crmRetryable({ at: "", status: 503, ok: false }));
  assert.ok(crmRetryable({ at: "", status: null, ok: false, error: "timeout" }));
  assert.ok(!crmRetryable({ at: "", status: 400, ok: false }));
  assert.ok(!crmRetryable({ at: "", status: null, ok: false, error: "blocked" }));
});

test("safePost: внутренние адреса и http не пускает", async () => {
  const server = createServer((_q, r) => r.end("ok"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  try {
    await assert.rejects(safePost(`http://127.0.0.1:${port}/`, "{}"), /scheme|Blocked|http/i);
    await assert.rejects(safePost("https://127.0.0.1/", "{}"));
    await assert.rejects(safePost("https://[::1]/", "{}"));
    await assert.rejects(safePost("https://169.254.169.254/latest", "{}"));
  } finally {
    server.close();
  }
});

test("тексты: документы с новой датой, без имени распознавания и без длинных тире", () => {
  assert.equal(CALLHELPER_PRIVACY_DATE, "07.12.2026");
  assert.equal(CALLHELPER_OFFER_DATE, "07.12.2026");
  const privacy = JSON.stringify(CALLHELPER_PRIVACY);
  assert.match(privacy, /адрес для итогов/);
  const offer = JSON.stringify(CALLHELPER_OFFER);
  assert.match(offer, /итоги звонков на адрес, который Заказчик сам задал/);
  const all = [JSON.stringify(CALLHELPER_EXPORT_COPY), JSON.stringify(CALLHELPER_API_WEBHOOK), privacy, offer, ...CALLHELPER_API_DOCS.map((d) => d.title + d.what)].join("\n");
  assert.doesNotMatch(all, /Яндекс(?! Диск)|Yandex(?! Disk)|SpeechKit/i);
  assert.doesNotMatch(all, /[—–]/);
  assert.doesNotMatch(JSON.stringify(CALLHELPER_EXPORT_COPY), / - /);
  assert.match(JSON.stringify(CALLHELPER_EXPORT_COPY), /Albato/, "amoCRM — через сервис связки");

  // Чужой адрес — только safePost, без глобального fetch.
  const store = readFileSync("lib/callhelper/crm-store.ts", "utf8");
  assert.match(store, /safePost\(/);
  assert.doesNotMatch(store, /\bfetch\(/);
  const sql = readFileSync("supabase/migrations/0203_callhelper_crm.sql", "utf8");
  assert.match(sql, /crm_url text/);
  assert.match(sql, /crm_url like 'https:\/\/%'/);
});
