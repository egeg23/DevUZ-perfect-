import assert from "node:assert/strict";
import { roleAllows } from "@/lib/callhelper/roles";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_API_DOCS, CALLHELPER_API_ERRORS } from "@/content/callhelper-api";
import type { ReplyRow } from "@/lib/callhelper/learn";
import { LIVE_AUDIO, LIVE_META, handleApi, specKey, type ApiRequest, type ApiStore, type StoredCall, type StoredScript } from "@/lib/callhelper/api";
import { AUDIO_MAX_BYTES, callSummary, keyFromHeader, keyHash, keyLooksRight, newOperatorKey, newOrgKey, operatorKeyLooksRight, orgGate, usageMonth, type Org } from "@/lib/callhelper/orgs";
import { parseOrgPatch } from "@/lib/callhelper/orgs-admin";
import { EXAMPLE_SCRIPT } from "@/lib/callhelper/script";
import { makeSttFetch } from "@/lib/callhelper/stt-road";
import { suggestStream } from "@/lib/callhelper/suggest";

/**
 * API DevUz CallHelper (владелец, 26.11.2026: «подготовить базу апи под
 * интеграции, чтобы и они могли к нам цепляться и мы к ним»): ключ
 * колл-центра, допуск по тарифу, звонок от начала до итога.
 */

const NOW = new Date("2026-12-15T10:00:00Z");
const KEY = newOrgKey();
const SID = "11111111-1111-4111-8111-111111111111";
const PAY = "33333333-3333-4333-8333-333333333333";
const RID = "55555555-5555-4555-8555-555555555555";

function world(over: Partial<Org> = {}) {
  const org: Org = { id: "org-1", name: "Тест", plan: "trial", operators: 1, trialStartedAt: null, paidUntil: null, active: true, ...over };
  const scripts: StoredScript[] = [];
  const calls: StoredCall[] = [];
  const rec = { link: null as { provider: "google" | "yandex"; account: string | null; connectedAt: string } | null, devuz: true, asks: [] as { name: string; origin: string | null; operator: string | null }[], done: [] as string[] };
  const replies: (ReplyRow & { callId?: string })[] = [];
  const state = { used: 0, total: 0, ticks: 0, limited: false, trialStarted: false, session: "", password: "", heard: 0, aborted: 0, liveText: "это дорого", asked: 0, onPartial: null as ((text: string, fixed: boolean) => void) | null, eou: false, keep: undefined as string | undefined, ended: "", asksEou: 0, quiet: [] as (boolean | undefined)[], gaps: [] as (() => void | Promise<void>)[], words: ["Понимаю, ", "давайте ", "посчитаем ", "точно, ", "это ", "бесплатно?"] };
  let n = 0;
  const ops: { id: string; name: string; hash: string; active: boolean; operatorId?: string }[] = [];
  const tr = { ready: true, asks: [] as Record<string, unknown>[], done: [] as { id: string; seconds: number | null }[], texts: [] as { callId: string; lines: number }[] };
  const store: ApiStore = {
    orgByKeyHash: async (hash) => (hash === keyHash(KEY) ? org : null),
    operators: {
      byKeyHash: async (hash) => {
        const o = ops.find((x) => x.hash === hash);
        return o ? { org, operator: { id: o.id, name: o.name, keyHint: "abcd", active: o.active, createdAt: NOW.toISOString() } } : null;
      },
      count: async () => ops.filter((o) => o.active).length,
      list: async () => ops.map((o) => ({ id: o.id, name: o.name, keyHint: "abcd", active: o.active, createdAt: NOW.toISOString(), onCall: false, lastCallAt: null })),
      create: async (_o, name) => {
        if (ops.some((o) => o.name.toLowerCase() === name.toLowerCase())) return "taken";
        const key = newOperatorKey();
        const id = `44444444-4444-4444-8444-00000000000${ops.length + 1}`;
        ops.push({ id, name, hash: keyHash(key), active: true });
        return { operator: { id, name, keyHint: key.slice(-4), active: true, createdAt: NOW.toISOString() }, key };
      },
      rotate: async (_o, id) => {
        const o = ops.find((x) => x.id === id);
        if (!o) return null;
        const key = newOperatorKey();
        o.hash = keyHash(key);
        return key;
      },
      setActive: async (_o, id, active) => {
        const o = ops.find((x) => x.id === id);
        if (o) o.active = active;
        return Boolean(o);
      },
    },
    usedSeconds: async () => state.used,
    totalSeconds: async () => state.total,
    startTrial: async () => {
      state.trialStarted = true;
    },
    scripts: async () => scripts,
    saveScript: async (_o, id, name, script) => {
      const row = { id: id ?? SID, name, script, updatedAt: NOW.toISOString() };
      if (id) {
        const i = scripts.findIndex((s) => s.id === id);
        if (i === -1) return null;
        scripts[i] = row;
      } else scripts.push(row);
      return row;
    },
    deleteScript: async (_o, id) => scripts.splice(0, scripts.length, ...scripts.filter((s) => s.id !== id)).length > scripts.length,
    createCall: async (_o, c, now) => {
      n += 1;
      const call: StoredCall & { operatorId?: string | null } = {
        id: `22222222-2222-4222-8222-00000000000${n}`,
        scriptId: c.scriptId,
        startedAt: now.toISOString(),
        endedAt: null,
        operator: c.operator,
        operatorId: c.operatorId ?? null,
        externalId: c.externalId,
        source: c.source,
        seconds: 0,
        summary: null,
      };
      calls.push(call);
      return call;
    },
    call: async (_o, id) => calls.find((c) => c.id === id) ?? null,
    activeCalls: async () => calls.filter((c) => !c.endedAt).length,
    tick: async () => {
      state.ticks += 1;
    },
    endCall: async (_o, id, summary, now) => {
      const call = calls.find((c) => c.id === id)!;
      call.endedAt = now.toISOString();
      call.summary = summary;
      call.seconds = summary.seconds;
    },
    setSummary: async (_o, id, summary) => {
      calls.find((c) => c.id === id)!.summary = summary;
    },
    calls: async () => calls,
    recognize: async () => ({ text: "а сколько это стоит" }),
    suggest: async (script, lines) => ({ hint: {} as never, phrase: `этапов ${script.stages.length}, реплик ${lines.length}`, source: "code" }),
    limit: () => !state.limited,
    siteFacts: async (url) => ({ site: url, about: ["Замер бесплатно"] }),
    importScript: async () => ({ form: { product: "", goal: "", stages: "", objections: "", must: "", banned: "" }, found: { stages: 0, objections: 0, must: 0, banned: 0 }, dropped: [] }),
    live: async (opts) => ({
      ...((state.onPartial = opts?.onPartial ?? null), (state.eou = opts?.eou === true), (state.keep = opts?.keep), {}),
      // Яндекс по просьбе сразу дописывает услышанное начисто.
      eou: () => {
        state.asksEou++;
        setTimeout(() => state.onPartial?.(state.liveText, true), 5);
      },
      write: (pcm) => {
        assert.equal(pcm.length % 2, 0, "звук уходит целыми отсчётами");
        state.heard += pcm.length;
      },
      abort: () => {
        state.aborted += 1;
      },
      end: async (quiet) => (state.quiet.push(quiet), { text: state.liveText }),
    }),
    liveEnd: (callId) => void (state.ended = callId),
    suggestStream: (script, lines) =>
      suggestStream(script, (state.asked++, lines), async function* () {
        for (const word of state.words) yield word;
      }),
    learn: {
      save: async (_o, callId, meta, list) => {
        for (const r of list) replies.push({ id: `${RID.slice(0, -1)}${replies.length}`, objection: r.objection, stage: r.stage, text: r.text, own: r.own, booked: meta.booked, operator: meta.operator, at: NOW.toISOString(), callId });
      },
      list: async () => replies,
      byId: async (_o, id) => replies.find((r) => r.id === id) ?? null,
    },
    account: {
      orgBySession: async (hash) => (hash === state.session ? org : null),
      get: async () => ({ login: org.login ?? null, company: org.name, party: "company" as const, inn: null, phone: null, ownerName: null, keyHint: "abcd" }),
      checkPassword: async (_o, password) => password === state.password,
      setCredentials: async (_o, change) => {
        if (change.login === "taken@example.ru") return "taken";
        if (change.login) org.login = change.login;
        if (change.password) state.password = change.password;
        return "ok";
      },
      rotateKey: async () => "chk_" + "N".repeat(40),
      payments: async () => [],
      statCalls: async () => calls.map((c) => ({ startedAt: c.startedAt, operator: c.operator, seconds: c.seconds, summary: c.summary })),
    },
    recording: {
      set: async (_o, change) => {
        org.recordLocal = change.on;
        if (change.target) org.recordTarget = change.target;
        if (change.days) org.recordDays = change.days;
        if (change.devuzAt) org.recordDevuzAt = change.devuzAt;
        return true;
      },
      link: async () => rec.link,
      connectUrl: async (_o, provider) => `https://auth.example/${provider}`,
      unlink: async () => {
        rec.link = null;
        return true;
      },
      devuzReady: async () => rec.devuz,
      upload: async (_o, ask) => {
        rec.asks.push(ask);
        return org.recordTarget === "devuz" ? { url: "https://uploader.example/put", id: RID, needsHost: "https://*.disk.yandex.net/*" } : { url: "https://upload.example/session" };
      },
      uploaded: async (_o, id) => {
        rec.done.push(id);
        return true;
      },
      list: async () => [{ id: RID, callId: null, operator: "Анна", name: "2026-12-15_10-00-00_Анна.webm", kind: "audio", size: 1000, createdAt: NOW.toISOString(), deleteAfter: NOW.toISOString() }],
      fileLink: async (_o, id) => (id === RID ? "https://downloader.example/file" : null),
    },
    train: {
      ready: async () => tr.ready,
      upload: async (call, size, origin) => {
        tr.asks.push({ ...call, size, origin });
        return { url: "https://www.googleapis.com/upload/drive/v3/files?upload_id=x", id: RID };
      },
      uploaded: async (_o, id, seconds) => {
        tr.done.push({ id, seconds });
        return true;
      },
      text: async (call, lines) => {
        tr.texts.push({ callId: call.callId, lines: lines.length });
        return true;
      },
    },
    crm: {
      get: async () => ({ url: null, mode: null, last: null }),
      save: async (_o, url) => ({ secret: url ? "a".repeat(64) : null }),
      send: async () => ({ at: NOW.toISOString(), status: 200, ok: true }),
    },
    billing: {
      on: true,
      invoice: async () => ({ id: PAY, url: "https://pay.example/x", amountRub: 4900 }),
      payment: async (_o, id) => (id === PAY ? { id, status: "pending", amountRub: 4900, paidUntil: null } : null),
    },
  };
  const ask = (method: string, path: string, body?: unknown, opts: { key?: string | null; session?: string; now?: Date; bytes?: Uint8Array; stream?: Uint8Array[] } = {}) => {
    const [p, q = ""] = path.split("?");
    const req: ApiRequest = {
      method,
      path: p.split("/").filter(Boolean),
      query: new URLSearchParams(q),
      auth: opts.key === null || opts.session ? null : `Bearer ${opts.key ?? KEY}`,
      session: opts.session ?? null,
      json: async () => body ?? {},
      bytes: async () => opts.bytes ?? new Uint8Array(32_000),
      stream: opts.stream
        ? async function* () {
            for (const chunk of opts.stream!) {
              // Пустой кусок — место, где тест вмешивается между кадрами (слова на лету, пауза).
              if (!chunk.length) await state.gaps.shift()?.();
              else yield chunk;
            }
          }
        : undefined,
    };
    return handleApi(req, store, opts.now ?? NOW);
  };
  return { org, scripts, calls, replies, state, ops, ask, rec, tr };
}

test("ключ колл-центра: вид, отпечаток, заголовок", () => {
  assert.ok(keyLooksRight(KEY));
  assert.notEqual(newOrgKey(), KEY);
  assert.equal(keyHash(KEY).length, 64);
  assert.equal(keyFromHeader(`Bearer ${KEY}`), KEY);
  assert.equal(keyFromHeader(`bearer ${KEY}`), KEY);
  assert.equal(keyFromHeader("Bearer chk_short"), null);
  assert.equal(keyFromHeader(null), null);
});

test("допуск: пробный с первого звонка, 3 дня и 50 минут; платный до даты, сверх пакета не закрывается", () => {
  const base: Org = { id: "o", name: "n", plan: "trial", operators: 1, trialStartedAt: null, paidUntil: null, active: true };
  const now = NOW.getTime();
  assert.deepEqual(orgGate(base, 0, now), { ok: true, minutesLeft: 50, hoursLeft: null, minutesIncluded: null });
  const started = { ...base, trialStartedAt: new Date(now - 24 * 3600_000).toISOString() };
  const day2 = orgGate(started, 10 * 60, now);
  assert.ok(day2.ok && day2.minutesLeft === 40 && day2.hoursLeft === 48);
  assert.deepEqual(orgGate(started, 50 * 60, now), { ok: false, reason: "trial_over" });
  assert.deepEqual(orgGate({ ...base, trialStartedAt: new Date(now - 4 * 24 * 3600_000).toISOString() }, 0, now), { ok: false, reason: "trial_over" });
  assert.deepEqual(orgGate({ ...base, active: false }, 0, now), { ok: false, reason: "inactive" });
  const paid: Org = { ...base, plan: "start", operators: 3, paidUntil: new Date(now + 1000).toISOString() };
  assert.deepEqual(orgGate(paid, 100 * 60, now), { ok: true, minutesLeft: 2900, hoursLeft: null, minutesIncluded: 3000 });
  // Перерасхода нет (владелец, 03.12.2026: «Оплатил - получил»): минуты кончились — подсказки встают.
  assert.deepEqual(orgGate(paid, 3000 * 60, now), { ok: false, reason: "minutes_over" });
  // Докупленный пакет прибавляет минуты месяца.
  assert.deepEqual(orgGate(paid, 3000 * 60, now, 500), { ok: true, minutesLeft: 500, hoursLeft: null, minutesIncluded: 3500 });
  assert.equal(orgGate({ ...base, trialStartedAt: null }, 0, now, 500).ok, true, "на пробном пакеты не считаются");
  assert.deepEqual(orgGate({ ...paid, paidUntil: new Date(now - 1000).toISOString() }, 0, now), { ok: false, reason: "unpaid" });
  assert.equal(usageMonth(new Date("2026-12-31T22:30:00Z")), "2027-01", "месяц по Москве");
});

test("без ключа и с чужим ключом — 401, и ничего больше", async () => {
  const w = world();
  assert.equal((await w.ask("GET", "me", undefined, { key: null })).status, 401);
  assert.equal((await w.ask("GET", "me", undefined, { key: newOrgKey() })).status, 401);
  assert.equal((await w.ask("POST", "calls", {}, { key: "chk_bad" })).status, 401);
});

test("звонок от начала до итога: сценарий, звук, подсказка, итог", async () => {
  const w = world();
  const me = await w.ask("GET", "me");
  assert.equal(me.status, 200);
  assert.deepEqual((me.body as { access: unknown }).access, { ok: true, minutes_left: 50, hours_left: null, minutes_included: null });

  const bad = await w.ask("PUT", "scripts", { name: "Пусто", script: {} });
  assert.equal(bad.status, 400);
  const put = await w.ask("PUT", "scripts", { name: "Кухни", script: EXAMPLE_SCRIPT });
  assert.equal(put.status, 200);
  assert.equal((await w.ask("PUT", "scripts", { name: "Второй", script: EXAMPLE_SCRIPT })).status, 402, "на пробном один сценарий");
  assert.equal((await w.ask("PUT", `scripts/${SID}`, { name: "Кухни 2", script: EXAMPLE_SCRIPT })).status, 200, "правка своего сценария лимитом не считается");

  const start = await w.ask("POST", "calls", { script_id: SID, operator: " Анна ", external_id: "call-1", source: "test" });
  assert.equal(start.status, 201);
  assert.ok(w.state.trialStarted, "пробный отсчитывается с первого звонка");
  const id = w.calls[0].id;
  assert.equal(w.calls[0].operator, "Анна");
  assert.equal((await w.ask("POST", "calls", {})).status, 409, "на пробном один звонок разом");

  const stt = await w.ask("POST", `calls/${id}/stt?who=operator`);
  assert.deepEqual(stt.body, { who: "operator", text: "а сколько это стоит" });
  assert.equal((await w.ask("POST", `calls/${id}/stt`, undefined, { bytes: new Uint8Array(AUDIO_MAX_BYTES + 2) })).status, 413);
  assert.equal((await w.ask("POST", `calls/${id}/stt`, undefined, { bytes: new Uint8Array(101) })).status, 400);

  const lines = [
    { who: "operator", text: EXAMPLE_SCRIPT.stages[0].say },
    { who: "client", text: "это дорого" },
  ];
  const hint = await w.ask("POST", `calls/${id}/hint`, { lines });
  assert.equal(hint.status, 200);
  assert.equal((hint.body as { phrase: string }).phrase, `этапов ${EXAMPLE_SCRIPT.stages.length}, реплик 2`);
  assert.ok(w.state.ticks >= 2, "живой звонок отмечается");

  // «fast» — ответ сценария без модели: сразу, с найденным возражением, минуты не отмечает.
  const ticks = w.state.ticks;
  const quick = await w.ask("POST", `calls/${id}/hint`, { lines, fast: true });
  assert.equal(quick.status, 200);
  const q = quick.body as { phrase: string; source: string; hint: { objection: { name: string; answer: string } | null } };
  assert.equal(q.source, "code");
  assert.ok(q.hint.objection, "возражение «дорого» найдено кодом");
  assert.equal(q.phrase, q.hint.objection!.answer, "фраза — ответ сценария на возражение");
  assert.equal(w.state.ticks, ticks, "быстрая подсказка звонок не отмечает");

  const late = new Date(NOW.getTime() + 6 * 60_000);
  assert.equal((await w.ask("POST", `calls/${id}/hint`, { lines }, { now: late })).status, 402, "на пробном звонок до 5 минут");

  const end = await w.ask("POST", `calls/${id}/end`, { lines }, { now: new Date(NOW.getTime() + 90_000) });
  assert.equal(end.status, 200);
  const summary = (end.body as { call: { seconds: number; summary: ReturnType<typeof callSummary> } }).call;
  assert.equal(summary.seconds, 90);
  assert.deepEqual(summary.summary.objections, ["Дорого"]);
  assert.equal(summary.summary.lines, 2);
  assert.equal((await w.ask("POST", `calls/${id}/stt`)).status, 409, "после итога звук не принимается");
  // Итог оператора после звонка (расширение 0.9.0).
  assert.equal((await w.ask("POST", `calls/${id}/outcome`, { outcome: "won" })).status, 400);
  const marked = await w.ask("POST", `calls/${id}/outcome`, { outcome: "callback" });
  assert.equal(marked.status, 200);
  assert.equal((marked.body as { call: { summary: { outcome: string } } }).call.summary.outcome, "callback");
  assert.equal(w.calls.find((c) => c.id === id)!.summary!.outcome, "callback");
  const next = await w.ask("POST", "calls", {});
  assert.equal(next.status, 201, "место освободилось");
  const nextId = (next.body as { call: { id: string } }).call.id;
  assert.equal((await w.ask("POST", `calls/${nextId}/outcome`, { outcome: "booked" })).status, 409, "не завершён — итог не ставится");
  assert.equal((await w.ask("POST", `calls/${nextId}/end`, { lines, outcome: "nope" })).status, 400);
  const endBooked = await w.ask("POST", `calls/${nextId}/end`, { lines, outcome: "booked" });
  assert.equal((endBooked.body as { call: { summary: { outcome: string } } }).call.summary.outcome, "booked");
  assert.equal(((await w.ask("GET", "calls?limit=5")).body as { calls: unknown[] }).calls.length, 2);
});

test("пробный кончился или колл-центр выключен: звонок не начать, ключ проверить можно", async () => {
  for (const over of [{ active: false }, { trialStartedAt: "2026-12-01T00:00:00Z" }] as Partial<Org>[]) {
    const w = world(over);
    assert.equal((await w.ask("POST", "calls", {})).status, 402);
    const me = await w.ask("GET", "me");
    assert.equal(me.status, 200);
    assert.equal((me.body as { access: { ok: boolean } }).access.ok, false);
  }
});

test("слишком часто — 429", async () => {
  const w = world();
  await w.ask("POST", "calls", {});
  w.state.limited = true;
  assert.equal((await w.ask("POST", `calls/${w.calls[0].id}/stt`)).status, 429);
  assert.equal((await w.ask("POST", `calls/${w.calls[0].id}/hint`, { lines: [] })).status, 429);
});

test("итог звонка считает код: этапы, возражения, запрещённое, запись", () => {
  const s = callSummary(
    EXAMPLE_SCRIPT,
    [
      { who: "operator", text: "Здравствуйте, разговор записывается" },
      { who: "client", text: "мне некогда" },
      { who: "client", text: "и вообще дорого" },
      { who: "client", text: "очень дорого" },
    ],
    61.4,
  );
  assert.equal(s.seconds, 61);
  assert.equal(s.lines, 4);
  assert.equal(s.objections.length, 2, "каждое возражение один раз");
  assert.equal(s.recordNotice, true);
  assert.equal(s.stages.length, EXAMPLE_SCRIPT.stages.length);
});

test("проверка до звонка: текст без звонка и без минут, по тарифу и с пределом частоты", async () => {
  const w = world();
  const heard = await w.ask("POST", "stt?who=client");
  assert.equal(heard.status, 200);
  assert.deepEqual(heard.body, { who: "client", text: "а сколько это стоит" });
  assert.equal(w.calls.length, 0, "звонок не заводится");
  assert.ok(!w.state.trialStarted, "пробный не начинается");
  assert.equal((await w.ask("POST", "stt", undefined, { bytes: new Uint8Array(101) })).status, 400);
  assert.equal((await w.ask("POST", "stt", undefined, { bytes: new Uint8Array(AUDIO_MAX_BYTES + 2) })).status, 413);
  assert.equal((await world({ active: false }).ask("POST", "stt")).status, 402);
  assert.equal((await w.ask("POST", "stt", undefined, { key: null })).status, 401);
});

test("описание API: каждый адрес со страницы есть в коде, каждая ошибка названа", async () => {
  const w = world({ plan: "work", operators: 5 });
  await w.ask("PUT", "scripts", { name: "Кухни", script: EXAMPLE_SCRIPT });
  await w.ask("POST", "calls", {});
  const callId = w.calls[0].id;
  await w.ask("POST", "operators", { name: "Для описания" });
  const opId = w.ops[0].id;
  w.replies.push({ id: RID, objection: "Дорого", stage: null, text: "Понимаю вас, давайте я посчитаю под ваш размер.", own: true, booked: true, operator: "Анна", at: NOW.toISOString() });
  for (const doc of CALLHELPER_API_DOCS) {
    const id = doc.path.startsWith("/findings") ? RID : doc.path.startsWith("/scripts") ? SID : doc.path.startsWith("/billing") ? PAY : doc.path.startsWith("/operators") ? opId : callId;
    const reply = await w.ask(doc.method, doc.path.replace("{id}", id).slice(1), { name: "x", script: EXAMPLE_SCRIPT, lines: [], plan: "start", operators: 1, months: 1 });
    assert.notEqual(reply.status, 404, `${doc.method} ${doc.path}`);
    assert.doesNotMatch(doc.title + doc.what, /[—–]/, "без длинных тире");
  }
  const api = readFileSync("lib/callhelper/api.ts", "utf8");
  const named = new Set(CALLHELPER_API_ERRORS.map((e) => e.code));
  for (const m of api.matchAll(/fail\(\d+, "([a-z_]+)"/g)) {
    if (m[1] === "bad_json" || m[1] === "save_failed" || m[1] === "stt_off") continue;
    assert.ok(named.has(m[1]), `ошибка ${m[1]} описана на странице`);
  }
  assert.equal((await w.ask("GET", "nothing")).status, 404);
});

test("ключ не хранится, таблицы закрыты, блок ключей только владельцу", () => {
  const sql = readFileSync("supabase/migrations/0195_callhelper_orgs.sql", "utf8");
  for (const t of ["callhelper_orgs", "callhelper_scripts", "callhelper_calls", "callhelper_usage"]) {
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`));
  }
  assert.match(sql, /key_hash text not null unique/);
  assert.doesNotMatch(sql, /\bkey text\b/, "самого ключа в базе нет");
  const admin = readFileSync("lib/callhelper/orgs-admin.ts", "utf8");
  assert.doesNotMatch(admin, /\.select\("[^"]*key_hash/, "отпечаток наружу не читается");
  const actions = readFileSync("app/admin/callhelper/actions.ts", "utf8");
  for (const name of ["createOrgAction", "reissueOrgKeyAction", "updateOrgAction"]) {
    assert.match(actions, new RegExp(`export async function ${name}[^{]*\\{\\s*const staff = await requireRole\\("admin"\\)`), name);
  }
  assert.doesNotMatch(actions, /meta: \{[^}]*key[:,]/, "ключ в журнал не пишется");
  const page = readFileSync("app/admin/callhelper/page.tsx", "utf8");
  assert.match(page, /owner && tab === "plans" \? <Plans/);
  assert.match(page, /async function Plans\([\s\S]*?<CallHelperOrgs/);
  const route = readFileSync("app/api/callhelper/v1/[...path]/route.ts", "utf8");
  assert.doesNotMatch(route, /cookies\(|currentStaff/, "API ходит по ключу, не по куке панели");
  assert.equal(parseOrgPatch({ plan: "gold", operators: "1", paidUntil: "", active: "1" }), null);
  assert.equal(parseOrgPatch({ plan: "start", operators: "0", paidUntil: "", active: "1" }), null);
  assert.deepEqual(parseOrgPatch({ plan: "work", operators: "12", paidUntil: "2027-01-31", active: "" }), {
    plan: "work",
    operators: 12,
    paidUntil: "2027-01-31T20:59:59.000Z",
    active: false,
  });
});

test("готовые ниши: список, сценарий ниши и сохранение в режиме «Наш скрипт»", async () => {
  const w = world({ plan: "work", operators: 2 });
  const list = await w.ask("GET", "templates");
  assert.equal(list.status, 200);
  assert.equal((list.body as { templates: unknown[] }).templates.length, 30);
  const one = await w.ask("GET", "templates/implants");
  assert.equal(one.status, 200);
  assert.equal((one.body as { form: { niche: string } }).form.niche, "implants");
  assert.equal((await w.ask("GET", "templates/nope")).status, 404);
  const saved = await w.ask("PUT", "scripts", { name: "Имплантация", form: { mode: "ours", niche: "implants", company: "Улыбка" } });
  assert.equal(saved.status, 200);
  assert.equal(w.scripts[0].script.mode, "ours");
  const bad = await w.ask("PUT", "scripts", { name: "Без ниши", form: { mode: "ours" } });
  assert.equal(bad.status, 400);
});

test("личные ключи операторов: имя закреплено, один отключается, общий ключ больше не звонит", async () => {
  const w = world({ plan: "work", operators: 5, paidUntil: "2027-02-01T00:00:00Z" });
  // Без пароля кабинет открывается общим ключом: руководитель заводит операторов.
  const anna = await w.ask("POST", "operators", { name: "Анна Смирнова" });
  assert.equal(anna.status, 201);
  const annaKey = (anna.body as { key: string }).key;
  assert.ok(operatorKeyLooksRight(annaKey) && !keyLooksRight(annaKey), "личный ключ cho_, кабинет им не открыть");
  assert.equal((await w.ask("POST", "operators", { name: "анна смирнова" })).status, 409, "имя не повторяется");
  assert.equal((await w.ask("POST", "operators", { name: "А" })).status, 400);
  const igorKey = ((await w.ask("POST", "operators", { name: "Игорь" })).body as { key: string }).key;

  // Общий ключ звонков больше не начинает, читать может.
  assert.deepEqual((await w.ask("POST", "calls", {})).body, { error: "use_operator_key" });
  assert.equal((await w.ask("POST", "stt")).status, 403);
  assert.equal((await w.ask("GET", "scripts")).status, 200);

  // Имя из ключа, а не из того, что прислало расширение.
  const me = (await w.ask("GET", "me", undefined, { key: annaKey })).body as { via: string; operator: { name: string } };
  assert.deepEqual([me.via, me.operator.name], ["operator", "Анна Смирнова"]);
  const call = await w.ask("POST", "calls", { operator: "Кто угодно" }, { key: annaKey });
  assert.equal(call.status, 201);
  assert.equal(w.calls.at(-1)?.operator, "Анна Смирнова");
  assert.equal((w.calls.at(-1) as { operatorId?: string }).operatorId, w.ops[0].id);
  assert.equal((await w.ask("GET", "stats", undefined, { key: annaKey })).status, 403, "кабинет личным ключом не открыть");
  assert.equal((await w.ask("GET", "operators", undefined, { key: annaKey })).status, 403);

  // Отключили Анну: её ключ не звонит, Игорь звонит.
  assert.equal((await w.ask("POST", `operators/${w.ops[0].id}/off`)).status, 200);
  assert.deepEqual((await w.ask("GET", "me", undefined, { key: annaKey })).body, { error: "operator_off" });
  assert.equal((await w.ask("POST", "calls", {}, { key: igorKey })).status, 201);

  // Новый ключ Игорю: старый перестаёт работать сразу.
  const fresh = await w.ask("POST", `operators/${w.ops[1].id}/key`);
  assert.equal(fresh.status, 201);
  assert.equal((await w.ask("GET", "me", undefined, { key: igorKey })).status, 401);
  assert.equal((await w.ask("GET", "me", undefined, { key: (fresh.body as { key: string }).key })).status, 200);

  // Все отключены — общий ключ звонит снова.
  await w.ask("POST", `operators/${w.ops[1].id}/off`);
  const list = (await w.ask("GET", "operators")).body as { shared_key_calls: boolean; operators: unknown[] };
  assert.equal(list.operators.length, 2);
  assert.equal(list.shared_key_calls, true);
  assert.equal((await w.ask("POST", "calls", {})).status, 201);
});

test("nginx пропускает звук до предела кода: лимит тела у /api/callhelper/v1/ выше AUDIO_MAX_BYTES", () => {
  // 30.11.2026: на боевом сервере реплика длиннее ~4 с получала 413 от nginx
  // (общий лимит сайта 128 КБ), до приложения звук не доходил.
  const conf = readFileSync("deploy/nginx-extra/devuz-callhelper.conf", "utf8");
  assert.match(conf, /location \^~ \/api\/callhelper\/v1\/ \{/);
  const m = conf.match(/client_max_body_size (\d+)([km])/);
  assert.ok(m, "client_max_body_size задан");
  const bytes = Number(m![1]) * (m![2] === "m" ? 1024 * 1024 : 1024);
  assert.ok(bytes > AUDIO_MAX_BYTES, `лимит nginx ${bytes} должен быть больше ${AUDIO_MAX_BYTES}`);
  // Расширение режет речь не длиннее 12 с — это меньше предела кода.
  const ext = readFileSync("extension/callhelper/audio-core.mjs", "utf8");
  const maxMs = Number(ext.match(/maxMs: (\d+)/)![1]);
  assert.ok((maxMs / 1000) * 16000 * 2 <= AUDIO_MAX_BYTES);
});

test("звук идёт в Яндекс напрямую, прокси — только если прямая дорога оборвалась", async () => {
  const seen: string[] = [];
  const agent = { direct: true };
  const ok = makeSttFetch({
    direct: () => agent,
    fetchImpl: async (_url, init) => {
      seen.push(init?.dispatcher === agent ? "direct" : "plain");
      return new Response("{}");
    },
    fallback: async () => {
      seen.push("proxy");
      return new Response("{}");
    },
    log: () => {},
  });
  await ok("https://stt.api.cloud.yandex.net/x");
  assert.deepEqual(seen, ["direct"]);

  const lines: string[] = [];
  const broken = makeSttFetch({
    direct: () => agent,
    fetchImpl: async () => {
      throw new TypeError("fetch failed");
    },
    fallback: async () => new Response("запасная"),
    log: (line) => lines.push(line),
  });
  assert.equal(await (await broken("https://stt.api.cloud.yandex.net/x")).text(), "запасная");
  await broken("https://stt.api.cloud.yandex.net/x");
  assert.equal(lines.length, 1, "о запасной дороге пишем один раз");

  // Прокси не задан: обычный fetch, он и так прямой.
  const plain = makeSttFetch({ direct: () => null, fetchImpl: async (_u, init) => new Response(init?.dispatcher ? "агент" : "обычный") });
  assert.equal(await (await plain("https://stt.api.cloud.yandex.net/x")).text(), "обычный");

  for (const file of ["lib/callhelper/api-store.ts", "lib/callhelper/stt-keys.ts"]) {
    const src = readFileSync(file, "utf8");
    assert.ok(src.includes("await sttFetch(url"), `${file}: распознавание ходит своей дорогой`);
  }
});

/** Тело запроса `live`: кадры звука и в конце кадр с репликами — нарезанное неровными кусками. */
function liveBody(meta: unknown, pcmBytes: number): Uint8Array[] {
  const framed = (kind: number, data: Uint8Array) => {
    const out = new Uint8Array(5 + data.length);
    out[0] = kind;
    new DataView(out.buffer).setUint32(1, data.length);
    out.set(data, 5);
    return out;
  };
  const parts: Uint8Array[] = [];
  for (let at = 0; at < pcmBytes; at += 961) parts.push(framed(LIVE_AUDIO, new Uint8Array(Math.min(961, pcmBytes - at))));
  if (meta !== null) parts.push(framed(LIVE_META, new TextEncoder().encode(JSON.stringify(meta))));
  const all = Buffer.concat(parts);
  const out: Uint8Array[] = [all.subarray(0, 3)];
  for (let at = 3; at < all.length; at += 1001) out.push(all.subarray(at, at + 1001));
  return out;
}

async function events(reply: { stream?: AsyncIterable<unknown> }): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for await (const event of reply.stream ?? []) out.push(event as Record<string, unknown>);
  return out;
}

test("реплика потоком: звук идёт по мере речи, в ответ текст, ответ сценария и фраза ИИ по словам", async () => {
  const w = world({ plan: "work", operators: 2, paidUntil: new Date(NOW.getTime() + 86_400_000).toISOString() });
  await w.ask("PUT", "scripts", { name: "С", script: EXAMPLE_SCRIPT });
  const id = ((await w.ask("POST", "calls", { script_id: w.scripts[0].id })).body as { call: { id: string } }).call.id;
  const lines = [{ who: "operator", text: EXAMPLE_SCRIPT.stages[0].say }];

  const reply = await w.ask("POST", `calls/${id}/live?who=client`, undefined, { stream: liveBody({ lines }, 32_000) });
  assert.equal(reply.status, 200);
  const got = await events(reply);
  assert.equal(w.state.heard, 32_000, "весь звук ушёл в распознавание, без служебного начала");
  assert.deepEqual(got[0], { who: "client", text: "это дорого", ready: false });
  assert.equal(got[1].source, "code");
  assert.equal((got[1].hint as { objection: { name: string } }).objection.name, "Дорого");
  const deltas = got.filter((e) => "delta" in e).map((e) => e.delta);
  assert.ok(deltas.length >= 4, "фраза ИИ пришла по словам");
  assert.deepEqual(got.at(-1), { phrase: "Понимаю, давайте посчитаем точно, это бесплатно?", source: "model" });
  assert.equal(deltas.join("").trim(), "Понимаю, давайте посчитаем точно, это");

  // Оператор: только текст, подсказка не нужна.
  const mine = await events(await w.ask("POST", `calls/${id}/live?who=operator`, undefined, { stream: liveBody({}, 32_000) }));
  assert.deepEqual(mine, [{ who: "operator", text: "это дорого" }]);

  // Запрещённое слово посреди фразы: фраза обрывается, остаётся ответ сценария.
  w.state.words = ["Мы ", `${EXAMPLE_SCRIPT.banned[0]} `, "результат."];
  const cut = await events(await w.ask("POST", `calls/${id}/live?who=client`, undefined, { stream: liveBody({ lines }, 32_000) }));
  assert.deepEqual(cut.at(-1), { cut: true });
  assert.ok(!cut.some((e) => typeof e.delta === "string" && e.delta.includes(EXAMPLE_SCRIPT.banned[0])), "запрещённое слово оператору не показано");

  // Щелчок вместо речи и мусор в начале: распознавание бросается.
  const before = w.state.aborted;
  assert.deepEqual(await events(await w.ask("POST", `calls/${id}/live?who=client`, undefined, { stream: liveBody({ lines }, 1_000) })), [{ error: "audio" }]);
  assert.deepEqual(await events(await w.ask("POST", `calls/${id}/live?who=client`, undefined, { stream: [Uint8Array.from([9, 0, 0, 0, 1, 2])] })), [{ error: "bad_frame" }]);
  assert.equal(w.state.aborted, before + 2);
  assert.deepEqual((await events(await w.ask("POST", `calls/${id}/live?who=client`, undefined, { stream: liveBody({ lines }, 700_000) }))).at(-1), { error: "too_big" });

  // Запрос без потока тела (старый клиент) — такого адреса нет.
  assert.equal((await w.ask("POST", `calls/${id}/live?who=client`)).status, 400);
});

test("подсказка готовится на паузе: слова на лету совпали с итогом — второго запроса нет, не совпали — заново", async () => {
  const w = world({ plan: "work", operators: 2, paidUntil: new Date(NOW.getTime() + 86_400_000).toISOString() });
  await w.ask("PUT", "scripts", { name: "С", script: EXAMPLE_SCRIPT });
  const id = ((await w.ask("POST", "calls", { script_id: w.scripts[0].id })).body as { call: { id: string } }).call.id;
  const lines = [{ who: "operator", text: EXAMPLE_SCRIPT.stages[0].say }];
  const framed = (meta: unknown) => {
    const data = new TextEncoder().encode(JSON.stringify(meta));
    const out = new Uint8Array(5 + data.length);
    out[0] = LIVE_META;
    new DataView(out.buffer).setUint32(1, data.length);
    out.set(data, 5);
    return out;
  };
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const turn = async (heard: string) => {
    const audio = liveBody(null, 32_000);
    const gap = new Uint8Array(0);
    // Звук, слова на лету устоялись, расширение заметило паузу, сервер успел начать, конец реплики.
    w.state.gaps = [async () => (w.state.onPartial?.(heard, false), wait(140)), () => wait(60)];
    return events(await w.ask("POST", `calls/${id}/live?who=client&eou=0`, undefined, { stream: [...audio, gap, framed({ lines, soon: true }), gap, framed({ lines })] }));
  };

  // Прежний путь (eou=0): заготовка по черновым словам. Яндекс на лету пишет без заглавной и точки, итог — с ними: это те же слова.
  w.state.liveText = "Это дорого.";
  const same = await turn("это дорого");
  assert.equal(w.state.asked, 1, "подсказка писалась один раз, заранее");
  assert.deepEqual(same[0], { who: "client", text: "Это дорого.", ready: true });
  assert.equal((same[1].hint as { objection: { name: string } }).objection.name, "Дорого");
  assert.deepEqual(same.at(-1), { phrase: "Понимаю, давайте посчитаем точно, это бесплатно?", source: "model" });

  // Клиент договорил иначе: заготовка выброшена, подсказка по итоговым словам.
  w.state.asked = 0;
  w.state.liveText = "это дорого";
  const other = await turn("это очень");
  assert.equal(w.state.asked, 2);
  assert.equal(other.filter((e) => e.source === "code").length, 1, "от заготовки на экран ничего не попало");
  assert.equal((other[1].hint as { objection: { name: string } }).objection.name, "Дорого");

  // Старое расширение паузу не сообщает: всё как раньше, одним запросом после конца реплики.
  w.state.asked = 0;
  w.state.gaps = [];
  await events(await w.ask("POST", `calls/${id}/live?who=client&eou=0`, undefined, { stream: liveBody({ lines }, 32_000) }));
  assert.equal(w.state.asked, 1);
  assert.equal(specKey("Да, Ёлки-палки… 5 000?"), "да елки палки 5 000");
});

// Разведка скорости 22.12.2026: по черновым словам заготовка угадывала одну реплику из десяти.
test("конец фразы сообщаем сами: заготовка идёт по дописанному тексту, в конце реплики ждать нечего", async () => {
  const w = world({ plan: "work", operators: 2, paidUntil: new Date(NOW.getTime() + 86_400_000).toISOString() });
  await w.ask("PUT", "scripts", { name: "С", script: EXAMPLE_SCRIPT });
  const id = ((await w.ask("POST", "calls", { script_id: w.scripts[0].id })).body as { call: { id: string } }).call.id;
  const lines = [{ who: "operator", text: EXAMPLE_SCRIPT.stages[0].say }];
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const gap = new Uint8Array(0);
  const turn = async (after: number, query = "&eou=1") => {
    // Черновик отстаёт от речи: последнего слова в нём ещё нет.
    w.state.gaps = [async () => (w.state.onPartial?.("это", false), wait(5)), () => wait(80)];
    w.state.asked = 0;
    const stream = [...liveBody(null, 32_000), gap, ...liveBody({ lines, soon: true }, 0), gap, ...liveBody({ lines }, after)];
    return events(await w.ask("POST", `calls/${id}/live?who=client${query}`, undefined, { stream }));
  };
  const got = await turn(32 * 340);
  assert.deepEqual([w.state.eou, w.state.asksEou, w.state.asked, w.state.quiet.at(-1)], [true, 1, 1, true]);
  assert.deepEqual(got[0], { who: "client", text: "это дорого", ready: true });
  assert.deepEqual(got.at(-1), { phrase: "Понимаю, давайте посчитаем точно, это бесплатно?", source: "model" });
  // После паузы человек говорил дальше: итог ждём как обычно.
  await turn(32 * 900);
  assert.equal(w.state.quiet.at(-1), false);
  // Без просьбы — прежний путь.
  await turn(32 * 340, "&eou=0");
  assert.deepEqual([w.state.eou, w.state.quiet.at(-1), w.state.asksEou], [false, false, 2]);
});

test("события звонка: слова клиента и ответ сценария приходят, пока он говорит; общее подключение — у всех", async () => {
  const w = world({ plan: "work", operators: 2, paidUntil: new Date(NOW.getTime() + 86_400_000).toISOString() });
  await w.ask("PUT", "scripts", { name: "С", script: EXAMPLE_SCRIPT });
  const id = ((await w.ask("POST", "calls", { script_id: w.scripts[0].id })).body as { call: { id: string } }).call.id;
  w.calls[0].startedAt = new Date().toISOString();
  const listening = await w.ask("GET", `calls/${id}/events`);
  assert.equal(listening.status, 200);
  const heard = events(listening);
  const lines = [{ who: "operator", text: EXAMPLE_SCRIPT.stages[0].say }];
  const say = (words: string) => () => w.state.onPartial?.(words, false);
  w.state.gaps = [say("это"), say("это дорого"), say("это дорого очень")];
  const gap = new Uint8Array(0);
  const stream = [...liveBody({ lines }, 0), gap, ...liveBody(null, 32_000), gap, gap, ...liveBody({ lines }, 0)];
  await events(await w.ask("POST", `calls/${id}/live?who=client&turn=c-7`, undefined, { stream }));
  assert.equal(w.state.keep, id, "реплика идёт в подключении своего звонка");
  // Без номера реплики событий нет: старое расширение их не ждёт.
  w.state.gaps = [say("молчу")];
  await events(await w.ask("POST", `calls/${id}/live?who=client&keep=0`, undefined, { stream: [gap, ...liveBody({ lines }, 32_000)] }));
  assert.equal(w.state.keep, undefined, "keep=0 — своё подключение на реплику");
  await w.ask("POST", `calls/${id}/end`, { lines });
  const got = await heard;
  assert.deepEqual(got.filter((e) => "words" in e).map((e) => [e.turn, e.who, e.words]), [["c-7", "client", "это"], ["c-7", "client", "это дорого"], ["c-7", "client", "это дорого очень"]]);
  const early = got.filter((e) => "hint" in e);
  assert.equal(early.length, 1, "одно возражение — один ответ, а не на каждое новое слово");
  assert.deepEqual([early[0].early, early[0].source, (early[0].hint as { objection: { name: string } }).objection.name], [true, "code", "Дорого"]);
  assert.equal(got.indexOf(early[0]), 2, "ответ приходит сразу за словом, до конца реплики");
  assert.deepEqual(got.at(-1), { end: true });
  assert.equal(w.state.ended, id, "подключения распознавания закрыты вместе со звонком");
  assert.equal((await w.ask("GET", `calls/${id}/events`)).status, 409);
});

test("обучение: в конце звонка сохраняется ответ оператора на возражение, слова клиента не идут", async () => {
  const w = world({ plan: "work", operators: 3 });
  await w.ask("PUT", "scripts", { name: "Кухни", script: EXAMPLE_SCRIPT });
  await w.ask("POST", "calls", { operator: "Анна" });
  const id = w.calls[0].id;
  const lines = [
    { who: "operator", text: "Здравствуйте, разговор записывается." },
    { who: "client", text: "Это дорого, у меня телефон +7 999 123-45-67" },
    { who: "operator", text: "Слышу вас. У соседей такая же кухня стоит пятый год, давайте я приеду и покажу образцы. Мой номер +7 900 000-00-00." },
    { who: "client", text: "ну давайте" },
  ];
  assert.equal((await w.ask("POST", `calls/${id}/end`, { lines })).status, 200);
  assert.equal(w.replies.length, 1);
  const saved = w.replies[0];
  assert.equal(saved.objection, "Дорого");
  assert.equal(saved.own, true, "ответ своими словами, не с экрана");
  assert.match(saved.text, /образцы/);
  assert.doesNotMatch(saved.text, /999|900 000|у меня телефон/, "ни слов клиента, ни номеров");
  assert.equal(saved.operator, "Анна");

  // Отключено (только WOW, по просьбе): ничего не сохраняется.
  const off = world({ plan: "work", learnOff: true });
  await off.ask("PUT", "scripts", { name: "Кухни", script: EXAMPLE_SCRIPT });
  await off.ask("POST", "calls", {});
  await off.ask("POST", `calls/${off.calls[0].id}/end`, { lines });
  assert.equal(off.replies.length, 0);
});

test("находки: счёт по возражению, ответ в сценарий одним запросом, пробному закрыто", async () => {
  const w = world({ plan: "work", operators: 3 });
  await w.ask("PUT", "scripts", { name: "Кухни", script: EXAMPLE_SCRIPT });
  const row = (over: Partial<ReplyRow>): ReplyRow => ({ id: RID, objection: "Дорого", stage: null, text: "Понимаю вас, давайте я посчитаю под ваш размер кухни.", own: true, booked: true, operator: "Анна", at: NOW.toISOString(), ...over });
  w.replies.push(row({}), row({ id: RID.replace(/5$/, "6"), operator: "Олег", booked: false, text: "Ну это не дорого на самом деле, вы посмотрите." }), row({ id: RID.replace(/5$/, "7"), own: false, text: "с экрана" }));
  const got = await w.ask("GET", "findings");
  assert.equal(got.status, 200);
  const f = (got.body as { findings: { objection: string; calls: number; booked: number; scriptAnswer: string | null; operators: { name: string; booked: number }[]; replies: { id: string; booked: boolean }[] }[] }).findings[0];
  assert.equal(f.objection, "Дорого");
  assert.equal(f.calls, 3);
  assert.equal(f.booked, 2);
  assert.ok(f.scriptAnswer, "видно, что отвечает сценарий");
  assert.equal(f.operators[0].name, "Анна");
  assert.deepEqual(f.replies.map((r) => r.booked), [true, false], "только свои слова, удачные первыми");

  const applied = await w.ask("POST", `findings/${RID}/apply`, { script_id: SID });
  assert.equal(applied.status, 200);
  const mine = w.scripts[0].script.objections.find((o) => o.name === "Дорого")!;
  assert.match(mine.answer, /посчитаю под ваш размер/);
  assert.ok(mine.words.length, "слова возражения остались");
  assert.equal((await w.ask("POST", `findings/${PAY}/apply`, { script_id: SID })).status, 404);

  const trial = world();
  const locked = await trial.ask("GET", "findings");
  assert.equal((locked.body as { locked: boolean }).locked, true);
  assert.equal((await trial.ask("POST", `findings/${RID}/apply`, {})).status, 402);
});

test("до тарифа WOW: минуты компании за всё время в me и в статистике", async () => {
  const w = world();
  w.state.total = 3720 * 60 + 59;
  const me = (await w.ask("GET", "me")).body as { wow: { name: string; after: number; used: number; left: number; open: boolean } };
  assert.deepEqual(me.wow, { name: "WOW", after: 5000, used: 3720, left: 1280, open: false });
  w.state.total = 5000 * 60;
  const again = (await w.ask("GET", "me")).body as { wow: { left: number; open: boolean } };
  assert.equal(again.wow.left, 0);
  assert.equal(again.wow.open, true);
});

test("запись на компьютер оператора: галочка руководителя, /me говорит расширению, старшему смены нельзя", async () => {
  const w = world({ plan: "work", operators: 3 });
  assert.equal(((await w.ask("GET", "me")).body as { record_local: boolean }).record_local, false);
  assert.equal(((await w.ask("GET", "recording")).body as { on: boolean }).on, false);
  assert.equal((await w.ask("PUT", "recording", { on: "да" })).status, 400);
  const put = await w.ask("PUT", "recording", { on: true });
  assert.equal(put.status, 200);
  assert.equal(((await w.ask("GET", "me")).body as { record_local: boolean }).record_local, true);
  assert.equal(roleAllows("supervisor", "PUT recording"), false);
  assert.equal(roleAllows("qa", "GET recording"), false);
  assert.equal(roleAllows("owner", "PUT recording"), true);
  // С паролем у кабинета ключ меняет только кабинет.
  assert.equal((await world({ login: "boss@example.ru" }).ask("PUT", "recording", { on: true })).status, 403);
});

test("записи в облако: диск компании, хранилище DevUz с согласием, ссылка загрузки расширению, список и прослушивание", async () => {
  const w = world({ plan: "work", operators: 3 });
  const st = (await w.ask("GET", "recording")).body as { target: string; cloud: boolean; devuz_ready: boolean; link: unknown };
  assert.equal(st.target, "local");
  assert.equal(st.cloud, true);
  // Диск не подключён — выбрать его нельзя.
  assert.equal((await w.ask("PUT", "recording", { on: true, target: "gdrive" })).status, 409);
  const connect = await w.ask("POST", "recording/connect", { provider: "google" });
  assert.equal((connect.body as { url: string }).url, "https://auth.example/google");
  assert.equal((await w.ask("POST", "recording/connect", { provider: "dropbox" })).status, 400);
  w.rec.link = { provider: "google", account: "boss@example.ru", connectedAt: NOW.toISOString() };
  assert.equal((await w.ask("PUT", "recording", { on: true, target: "ydisk" })).status, 409, "подключён Google, а выбран Яндекс Диск");
  assert.equal((await w.ask("PUT", "recording", { on: true, target: "gdrive" })).status, 200);
  assert.equal(((await w.ask("GET", "me")).body as { record_target: string }).record_target, "gdrive");

  // Расширение просит ссылку: имя проверяется, адрес расширения передаётся Google.
  assert.equal((await w.ask("POST", "rec-upload", { name: "../x.webm", size: 10 })).status, 400);
  assert.equal((await w.ask("POST", "rec-upload", { name: "2026-12-15_10-00-00_Анна.webm", size: 300 * 1024 * 1024 })).status, 400, "больше 200 МБ");
  const up = await w.ask("POST", "rec-upload", { name: "2026-12-15_10-00-00_Анна.webm", size: 1000, origin: "chrome-extension://ngkpojnedlpoefaehigmmddpllapgdop" });
  assert.equal((up.body as { url: string }).url, "https://upload.example/session");
  assert.equal(w.rec.asks[0].origin, "chrome-extension://ngkpojnedlpoefaehigmmddpllapgdop");
  assert.equal((await w.ask("POST", "rec-upload", { name: "2026-12-15_10-00-00_Анна.txt", size: 10, origin: "https://evil.example" })).status, 200);
  assert.equal(w.rec.asks[1].origin, null, "чужой адрес Google не передаём");

  // Хранилище DevUz — только с согласием, срок из списка.
  assert.equal((await w.ask("PUT", "recording", { on: true, target: "devuz" })).status, 409);
  assert.equal((await w.ask("PUT", "recording", { on: true, target: "devuz", accept_devuz: true, days: 45 })).status, 400, "срок не из списка");
  const devuz = await w.ask("PUT", "recording", { on: true, target: "devuz", accept_devuz: true, days: 180 });
  assert.equal(devuz.status, 200);
  assert.equal((devuz.body as { days: number; devuz_accepted: boolean }).days, 180);
  assert.equal(w.org.recordDevuzAt, NOW.toISOString());
  const put = (await w.ask("POST", "rec-upload", { name: "2026-12-15_10-00-00_Анна.webm", size: 1000 })).body as { id: string; needs_host: string };
  assert.equal(put.id, RID);
  assert.equal(put.needs_host, "https://*.disk.yandex.net/*");
  assert.equal((await w.ask("POST", `rec-upload/${RID}`, {})).status, 200);
  assert.deepEqual(w.rec.done, [RID]);
  assert.equal(((await w.ask("GET", "recordings")).body as { recordings: unknown[] }).recordings.length, 1);
  assert.equal(((await w.ask("GET", `recordings/${RID}`)).body as { url: string }).url, "https://downloader.example/file");
  // Слушать могут старший смены и контроль качества, менять — только руководитель.
  assert.equal(roleAllows("qa", "GET recordings"), true);
  assert.equal(roleAllows("qa", "GET recordings/:id"), true);
  assert.equal(roleAllows("supervisor", "POST recording/:id"), false);

  // Отключили диск компании, когда он выбран, — дальше пишет компьютер оператора.
  await w.ask("PUT", "recording", { on: true, target: "gdrive" });
  assert.equal((await w.ask("DELETE", "recording/link")).status, 200);
  assert.equal(w.org.recordTarget, "local");
  // Запись выключена — ссылки нет.
  await w.ask("PUT", "recording", { on: false });
  assert.equal((await w.ask("POST", "rec-upload", { name: "2026-12-15_10-00-00_Анна.webm", size: 1000 })).status, 409);
});

test("архив обучения: /me говорит train, звук — по одноразовой ссылке, текст — в конце звонка, WOW с отключением — ничего", async () => {
  const w = world({ plan: "work", operators: 3 });
  assert.equal((((await w.ask("GET", "me")).body) as { train: boolean }).train, true);
  await w.ask("PUT", "scripts", { name: "Кухни", script: EXAMPLE_SCRIPT });
  await w.ask("POST", "calls", { operator: "Анна" });
  const id = w.calls[0].id;
  const lines = [{ who: "operator", text: "Здравствуйте" }, { who: "client", text: "Дорого" }];
  assert.equal((await w.ask("POST", `calls/${id}/end`, { lines })).status, 200);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(w.tr.texts, [{ callId: id, lines: 2 }], "текст разговора ушёл в архив сам");

  const asked = await w.ask("POST", `calls/${id}/train`, { size: 50_000, origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop" });
  assert.equal(asked.status, 200);
  assert.match((asked.body as { url: string }).url, /^https:\/\/www\.googleapis\.com\//);
  assert.equal(w.tr.asks[0].origin, "chrome-extension://abcdefghijklmnopabcdefghijklmnop");
  assert.equal(w.tr.asks[0].size, 50_000);
  assert.equal((await w.ask("POST", `calls/${id}/train`, { size: 0 })).status, 400);
  assert.equal((await w.ask("POST", `calls/${id}/train`, { size: 300 * 1024 * 1024 })).status, 400, "больше 200 МБ не берём");
  assert.equal((await w.ask("POST", `calls/${id}/train-done`, { id: RID, seconds: 61 })).status, 200);
  assert.deepEqual(w.tr.done, [{ id: RID, seconds: 61 }]);
  assert.equal((await w.ask("POST", `calls/${id}/train`, { size: 1000 }, { now: new Date(NOW.getTime() + 25 * 3600_000) })).status, 409, "через сутки ссылку не даём");

  // Диск не подключён — расширение не пишет.
  w.tr.ready = false;
  assert.equal((((await w.ask("GET", "me")).body) as { train: boolean }).train, false);

  // Отключено (только WOW, по просьбе): ни флага, ни адреса, ни текста.
  const off = world({ plan: "work", learnOff: true });
  assert.equal((((await off.ask("GET", "me")).body) as { train: boolean }).train, false);
  await off.ask("PUT", "scripts", { name: "Кухни", script: EXAMPLE_SCRIPT });
  await off.ask("POST", "calls", {});
  const offId = off.calls[0].id;
  await off.ask("POST", `calls/${offId}/end`, { lines });
  assert.equal(off.tr.texts.length, 0);
  assert.equal((await off.ask("POST", `calls/${offId}/train`, { size: 1000 })).status, 404);
});
