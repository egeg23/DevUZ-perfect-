import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { readEtender, readXarid } from "@/lib/scout/tender-sources";
import { newTenderDeadlines, scanFailureCode, scanSources, scanStale, type ScanState } from "@/lib/scout/tender-store";

const now = new Date("2026-12-20T08:30:00Z");
const old: ScanState = {
  at: "2026-12-20T08:00:00Z",
  added: 0,
  sources: [{ source: "etender", seen: 3, ours: 0, error: null }],
};

test("срок у новых тендеров общий для списка и счётчика, устаревшие формы не перезаписывают статус", () => {
  assert.equal(newTenderDeadlines(now), "deadline.is.null,deadline.gte.2026-12-19T08:30:00.000Z");
  const source = readFileSync("lib/scout/tender-store.ts", "utf8");
  assert.equal(source.split("query.or(newTenderDeadlines(now))").length - 1, 2);
  assert.ok(source.includes('.eq("status", previous)'));
});

test("снимок помнит последнее чтение даже после двух сбоев, ошибки не раскрывают тело ответа", () => {
  const failed = { source: "etender" as const, seen: 0, lots: [], error: "etender: ECONNRESET" };
  const sources = scanSources([failed], old, now.toISOString());
  assert.equal(sources[0].lastOkAt, old.at);
  const retry = scanSources([failed], { ...old, at: now.toISOString(), sources }, now.toISOString());
  assert.equal(retry[0].lastOkAt, old.at);
  assert.equal(scanSources([{ ...failed, error: null }], old, now.toISOString())[0].lastOkAt, now.toISOString());
  assert.equal(scanFailureCode(failed.error), "ECONNRESET");
  assert.equal(scanFailureCode("конкурсы: HTTP_503 / private"), "HTTP_503");
  assert.equal(scanFailureCode("https://example.com/secret"), "");
  assert.equal(scanStale(old, now.getTime()), false);
  assert.equal(scanStale(old, Date.parse(old.at) + 60 * 60_000), true);
  assert.equal(scanStale({ ...old, running: true }, Date.parse(old.at) + 15 * 60_000), true);
});

test("повторяем временный сбой, отказ в доступе и неожиданный формат показываем как ошибки", async () => {
  const original = globalThis.fetch;
  try {
    let calls = 0;
    globalThis.fetch = async () => ++calls === 1 ? new Response(null, { status: 503 }) : Response.json([]);
    assert.equal((await readEtender()).error, null);
    assert.equal(calls, 4);
    calls = 0;
    globalThis.fetch = async () => { calls++; return new Response(null, { status: 403 }); };
    assert.match((await readEtender()).error ?? "", /HTTP_403/);
    assert.equal(calls, 1);
    globalThis.fetch = async () => Response.json({ error: "denied" });
    assert.match((await readEtender()).error ?? "", /INVALID_LIST/);
    globalThis.fetch = async (url) => String(url).endsWith("GetMinimizedLotsList")
      ? new Response("Нет данных", { status: 500 }) : Response.json([]);
    assert.equal((await readXarid(now)).error, null);
    globalThis.fetch = async () => new Response("other", { status: 500 });
    assert.match((await readXarid(now)).error ?? "", /HTTP_500/);
  } finally {
    globalThis.fetch = original;
  }
});

test("автоматический разбор сигнала не подменяет отметку сотрудника, привязку лида или конверсию", () => {
  const store = readFileSync("lib/admin/scout.ts", "utf8");
  assert.ok(store.includes('count().not("answered_at", "is", null)'));
  assert.ok(store.includes('count().not("lead_id", "is", null)'));
  assert.doesNotMatch(readFileSync("app/admin/scout/page.tsx", "utf8"), /counts\.conversion|tileConversion/);
});

test("после создания лида сбой привязки или маршрутизации не отдаёт лот на повтор", () => {
  const store = readFileSync("lib/scout/tender-lead.ts", "utf8").split("export async function promoteTenders")[1];
  assert.ok(store.indexOf("saved = true;") > store.indexOf("if (!leadId)"));
  assert.ok(store.indexOf("saved = true;") < store.indexOf("await routeNewLead("));
  assert.ok(store.includes('if (!saved) await db.from("scout_tenders").update({ lead_at: null })'));
  assert.ok(store.includes('if (link.error || !link.data)'));
});
