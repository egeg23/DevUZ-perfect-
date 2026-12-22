import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PER_USD } from "@/content/company";
import { RAG_NICHE_TARGET, STT_RUB_PER_UNIT, ownerStats, sttEstimateRub, sttUnits } from "@/lib/callhelper/owner-stats";
import { CALLHELPER_FEES } from "@/lib/callhelper/tariffs";

const now = new Date("2026-12-10T09:00:00Z");

const base = {
  now,
  month: "2026-12",
  orgs: [
    { id: "a", name: "Альфа", plan: "start", active: true, paidUntil: "2026-12-31T20:59:59Z" },
    { id: "b", name: "Бета", plan: "trial", active: true, paidUntil: null },
    { id: "c", name: "Гамма", plan: "work", active: false, paidUntil: "2027-01-31T20:59:59Z" },
  ],
  usage: [
    { orgId: "a", month: "2026-11", seconds: 600 },
    { orgId: "a", month: "2026-12", seconds: 1200 },
    { orgId: "b", month: "2026-12", seconds: 300 },
  ],
  calls: [
    { orgId: "a", startedAt: "2026-11-20T10:00:00Z", seconds: 600 },
    { orgId: "a", startedAt: "2026-12-09T10:00:00Z", seconds: 1200 },
    { orgId: "b", startedAt: "2026-12-02T10:00:00Z", seconds: 300 },
  ],
  paid: [
    { amountRub: 4900, paidAt: "2026-11-25T10:00:00Z" },
    { amountRub: 9900, paidAt: "2026-12-05T10:00:00Z" },
  ],
  stt: [{ day: "2026-12-01", units: 100, seconds: 1400 }],
  model: [{ at: "2026-12-09T10:00:00Z", model: "claude-haiku-5-5", input_tokens: 1_000_000, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0 }],
  modelCapped: false,
  replies: [
    { orgId: "a", niche: "implants", own: true, booked: true },
    { orgId: "a", niche: "implants", own: true, booked: false },
    { orgId: "b", niche: "implants", own: false, booked: true },
  ],
};

test("CallHelper владельцу: минуты, Яндекс, модель, сборы и чистыми", () => {
  const s = ownerStats(base);
  assert.deepEqual(s.minutes, { month: 25, total: 35, calls30: 3 });
  // Декабрь: счётчик 100 единиц, оценки нет (звонки декабря после первого дня счётчика).
  assert.equal(s.money.month.stt, 100 * STT_RUB_PER_UNIT);
  assert.equal(s.money.month.sttEstimated, 0);
  assert.equal(s.money.month.model, Math.round(0.1 * PER_USD.rub * 100) / 100);
  assert.equal(s.money.month.fees, 9900 * CALLHELPER_FEES);
  assert.equal(s.money.month.net, Math.round((9900 - 16 - s.money.month.model - 891) * 100) / 100);
  // Ноябрь до счётчика — оценкой: оба голоса, 600 с → 80 единиц.
  assert.equal(s.money.total.sttEstimated, sttEstimateRub(600));
  assert.equal(sttEstimateRub(600), 12.8);
  assert.equal(s.money.total.revenue, 14_800);
  assert.equal(s.sttSince, "2026-12-01");
});

test("CallHelper владельцу: клиенты, ниши к общему опыту, минуты к WOW", () => {
  const s = ownerStats(base);
  assert.deepEqual(s.clients, { total: 3, paid: 1, trial: 1, wow: 0, active7: 1, active30: 2, off: 1 });
  const implants = s.niches.find((n) => n.key === "implants");
  assert.ok(implants);
  assert.deepEqual({ r: implants.replies, o: implants.own, g: implants.good, orgs: implants.orgs }, { r: 3, o: 2, g: 1, orgs: 2 });
  assert.equal(implants.share, 1 / RAG_NICHE_TARGET);
  assert.equal(s.niches[0].key, "implants", "ниша с удачными ответами — первой");
  assert.deepEqual(s.toWow.map((o) => [o.name, o.minutes]), [["Альфа", 30], ["Бета", 5]]);
});

test("CallHelper владельцу: единицы Яндекса и счётчик в обоих путях распознавания", () => {
  assert.equal(sttUnits(0), 0);
  assert.equal(sttUnits(0.5), 1);
  assert.equal(sttUnits(15), 1);
  assert.equal(sttUnits(15.1), 2);
  const store = readFileSync("lib/callhelper/api-store.ts", "utf8");
  assert.match(store, /noteStt\(pcmSeconds\(pcm\.byteLength\)\)/, "синхронное распознавание считается");
  assert.match(store, /bytes \+= chunk\.byteLength/, "потоковое — по байтам сессии");
  const page = readFileSync("app/admin/callhelper/page.tsx", "utf8");
  assert.match(page, /owner && tab === "stats" \? <Stats/);
  assert.match(page, /async function Stats\([\s\S]*?<CallHelperStats/, "статистика — только владельцу");
});
