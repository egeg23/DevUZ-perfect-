import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_CABINET, CALLHELPER_PAGE } from "@/content/callhelper-page";
import { CALLHELPER_PRIVACY } from "@/content/callhelper-privacy";
import {
  hashPassword,
  normLogin,
  parseBuy,
  passwordProblem,
  readSignup,
  sessionCookie,
  sessionFromCookie,
  sessionHash,
  verifyPassword,
} from "@/lib/callhelper/account";
import { handleApi, type ApiStore } from "@/lib/callhelper/api";
import type { CallSummary, Org } from "@/lib/callhelper/orgs";
import { callScore, orgStats, trialOpen, type StatCall } from "@/lib/callhelper/stats";

/**
 * Личный кабинет CallHelper (владелец, 29.11.2026: «Давай сделаем личные
 * кабинеты для пользователей, чтобы оплата автоматически создавала им
 * кабинет если до сих пор нет, там логин пароль, вся статистика по звонкам
 * для руководителя, главные ошибки по сотрудникам и тд. Баланс, оставшиеся
 * минуты»).
 */

const read = (p: string) => readFileSync(p, "utf8");
const NOW = new Date("2026-12-20T12:00:00Z");

test("почта, пароль и его отпечаток", () => {
  assert.equal(normLogin(" Boss@Example.RU "), "boss@example.ru");
  assert.equal(normLogin("не почта"), "");
  assert.equal(passwordProblem("short"), "short");
  assert.equal(passwordProblem("12345678abc"), "weak");
  assert.equal(passwordProblem("boss", "boss@x.ru"), "short");
  assert.equal(passwordProblem("Кофе-и-звонки-7"), null);
  const h = hashPassword("Кофе-и-звонки-7");
  assert.match(h, /^s1\$/);
  assert.doesNotMatch(h, /Кофе/);
  assert.ok(verifyPassword("Кофе-и-звонки-7", h));
  assert.ok(!verifyPassword("другой пароль", h));
  assert.ok(!verifyPassword("x", null));
  assert.notEqual(hashPassword("Кофе-и-звонки-7"), h, "соль разная");
});

test("сессия: в куке случайный токен, HttpOnly, только на /api/callhelper", () => {
  const token = "A".repeat(43);
  const cookie = sessionCookie(token);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /Path=\/api\/callhelper/);
  assert.equal(sessionFromCookie(`a=1; ch_s=${token}; b=2`), token);
  assert.equal(sessionFromCookie("ch_s=../../etc"), null);
  assert.equal(sessionHash(token).length, 64);
});

test("покупка без кабинета: все поля проверены, пароль в счёт не идёт открытым", () => {
  const good = { plan: "start", operators: 3, months: 1, party: "person", method: "crypto", name: "Ольга Петрова", phone: "+7 900 123-45-67", login: "boss@zvonok.ru", password: "Кофе-и-звонки-7", consent: true };
  const ok = parseBuy(good);
  assert.ok(ok.ok);
  if (ok.ok) assert.equal(ok.form.phone, "79001234567");
  if (ok.ok) assert.equal(ok.form.method, "crypto");
  assert.equal((parseBuy({ ...good, method: "invoice" }) as { form: { method: string } }).form.method, "sbp", "чужой способ оплаты не проходит");
  // Компания платит через поддержку (владелец, 22.12.2026).
  assert.deepEqual(parseBuy({ ...good, party: "company", company: "Звонок", inn: "7707083893" }), { ok: false, error: "company_support" });
  assert.deepEqual(parseBuy({ ...good, party: undefined }), { ok: false, error: "company_support" });
  assert.deepEqual(parseBuy({ ...good, name: "" }), { ok: false, error: "name" });
  assert.deepEqual(parseBuy({ ...good, login: "boss" }), { ok: false, error: "bad_login" });
  assert.deepEqual(parseBuy({ ...good, password: "123" }), { ok: false, error: "short" });
  assert.deepEqual(parseBuy({ ...good, consent: false }), { ok: false, error: "consent" });
  assert.deepEqual(parseBuy({ ...good, months: 5 }), { ok: false, error: "bad_request" });
  assert.equal(readSignup({ login: "boss@zvonok.ru", password: "x" }), null, "без отпечатка пароля кабинет не заводится");
  const store = read("lib/callhelper/billing-store.ts");
  assert.match(store, /pass_hash: hashPassword\(form\.password\)/);
  assert.doesNotMatch(store, /password: form\.password/);
  const route = read("app/api/callhelper/buy/route.ts");
  assert.match(route, /if \(!CALLHELPER_PAY_ON\) return Response\.json\(\{ error: "pay_off" \}/, "пока оплата выключена, покупки нет");
});

test("кабинет заводится оплатой: только после подтверждения Platega, вход по ссылке возврата один раз", () => {
  const store = read("lib/callhelper/billing-store.ts");
  // Кабинет — внутри settle, после условного pending → paid.
  const settle = store.slice(store.indexOf("async function settle"), store.indexOf("async function orgFromSignup"));
  assert.ok(settle.indexOf('.eq("status", "pending")') < settle.indexOf("orgFromSignup(row, now)"));
  assert.match(store, /\.is\("session_given_at", null\)/);
  // Чужую почту не перезаписываем: занята — оплата идёт тому кабинету без смены пароля.
  const fromSignup = store.slice(store.indexOf("async function orgFromSignup"));
  assert.match(fromSignup.slice(0, 900), /if \(existing\) return existing\.id/);
  const mig = read("supabase/migrations/0198_callhelper_accounts.sql");
  assert.match(mig, /pass_hash text/);
  assert.doesNotMatch(mig, /\bpassword text/);
  assert.match(mig, /callhelper_sessions[\s\S]*enable row level security/);
});

const sum = (over: Partial<CallSummary> = {}): CallSummary => ({
  seconds: 120,
  lines: 10,
  stages: [
    { name: "Приветствие", done: true },
    { name: "Выяснить", done: true },
    { name: "Записать", done: false },
  ],
  stagesDone: 2,
  objections: ["Дорого"],
  banned: [],
  missingMust: [],
  recordNotice: true,
  ...over,
});

test("статистика: звонки, качество, ошибки по сотрудникам, прошлый период", () => {
  const calls: StatCall[] = [
    { startedAt: "2026-12-19T10:00:00Z", operator: "Анна", seconds: 120, summary: sum() },
    { startedAt: "2026-12-19T11:00:00Z", operator: "Анна", seconds: 60, summary: sum({ recordNotice: false, banned: ["гарантируем"] }) },
    { startedAt: "2026-12-18T11:00:00Z", operator: "Пётр", seconds: 300, summary: sum({ stagesDone: 3, stages: sum().stages.map((s) => ({ ...s, done: true })), objections: ["Подумаю"] }) },
    { startedAt: "2026-12-10T11:00:00Z", operator: "", seconds: 30, summary: null },
    { startedAt: "2026-12-01T11:00:00Z", operator: "Анна", seconds: 90, summary: sum() },
  ];
  const s = orgStats(calls, NOW, 7);
  assert.equal(s.calls, 3, "в окне 7 дней — три звонка");
  assert.equal(s.prev.calls, 1, "звонок 10 декабря — прошлая неделя");
  assert.equal(s.byDay.length, 7);
  assert.equal(s.byDay.reduce((a, d) => a + d.calls, 0), 3);
  assert.equal(s.recordRate, 67);
  assert.equal(s.bannedCalls, 1);
  const anna = s.operators.find((o) => o.name === "Анна")!;
  assert.equal(anna.calls, 2);
  assert.equal(anna.recordRate, 50);
  assert.ok(anna.errors.some((e) => e.kind === "banned" && e.label === "гарантируем"));
  assert.ok(anna.errors.some((e) => e.kind === "stage" && e.label === "Записать" && e.count === 2));
  const petr = s.operators.find((o) => o.name === "Пётр")!;
  assert.deepEqual(petr.errors, [], "у Петра ошибок нет");
  assert.ok((petr.score ?? 0) > (anna.score ?? 0), "у того, кто без ошибок, оценка выше");
  assert.deepEqual(s.stuck[0], { label: "Записать", count: 2 });
  assert.equal(callScore(sum({ stagesDone: 3, stages: sum().stages.map((x) => ({ ...x, done: true })) })), 100);
  // Месяц: безымянный оператор подписан, звонок без итога в качестве не участвует.
  const m = orgStats(calls, NOW, 30);
  assert.equal(m.calls, 5);
  assert.equal(m.withSummary, 4);
  assert.ok(m.operators.some((o) => o.name === "Без имени"));
  // Пробный: разбор у первых двух звонков с итогом, остальные считаются, но без итога.
  const t = trialOpen(calls, 2);
  assert.deepEqual([t.shown, t.hidden], [2, 2]);
  const ts = orgStats(t.calls, NOW, 30);
  assert.equal(ts.calls, 5, "звонки и минуты — все");
  assert.equal(ts.withSummary, 2, "в качество — только открытые");
  const first2 = [...calls].filter((c) => c.summary).sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)).slice(0, 2);
  assert.ok(t.calls.filter((c) => c.summary).every((c) => first2.includes(c)), "открыты самые ранние");
  assert.ok(t.calls.filter((c) => c.locked).every((c) => c.summary === null), "у закрытых итога нет");
});

function world(org: Org, password = "Кофе-и-звонки-7") {
  const state = { password, login: org.login ?? null, rotated: 0 };
  const store = {
    orgByKeyHash: async () => org,
    usedSeconds: async () => 600,
    limit: () => true,
    account: {
      orgBySession: async (hash: string) => (hash === sessionHash("S".repeat(43)) ? org : null),
      get: async () => ({ login: org.login ?? null, company: org.name, inn: null, phone: null, ownerName: null, keyHint: "abcd" }),
      checkPassword: async (_o: string, p: string) => p === state.password,
      setCredentials: async (_o: string, c: { login?: string; password?: string }) => {
        if (c.login) org.login = c.login;
        if (c.password) state.password = c.password;
        return "ok" as const;
      },
      rotateKey: async () => {
        state.rotated += 1;
        return "chk_" + "Z".repeat(40);
      },
      payments: async () => [],
      statCalls: async () => [{ startedAt: "2026-12-19T10:00:00Z", operator: "Анна", seconds: 120, summary: sum() }],
    },
  } as unknown as ApiStore;
  const ask = (method: string, path: string, body: unknown, via: "key" | "session") =>
    handleApi(
      {
        method,
        path: path.split("?")[0].split("/"),
        query: new URLSearchParams(path.split("?")[1] ?? ""),
        auth: via === "key" ? `Bearer chk_${"K".repeat(40)}` : null,
        session: via === "session" ? "S".repeat(43) : null,
        json: async () => body,
        bytes: async () => new Uint8Array(),
      },
      store,
      NOW,
    );
  return { ask, state };
}

const paid: Org = { id: "o1", name: "Звонок", plan: "start", operators: 2, trialStartedAt: null, paidUntil: "2027-01-10T20:59:59Z", active: true, login: "boss@zvonok.ru" };

test("API кабинета: статистика и ключ — по паролю, ключом только пока пароля нет", async () => {
  const w = world({ ...paid });
  assert.equal((await w.ask("GET", "stats", null, "key")).status, 403, "ключ оператора статистику не открывает");
  assert.equal((await w.ask("POST", "key", null, "key")).status, 403);
  const stats = await w.ask("GET", "stats?days=7", null, "session");
  assert.equal(stats.status, 200);
  const body = stats.body as { stats: { calls: number; days: number }; balance: { minutes_included: number; minutes_used: number; minutes_left: number } };
  assert.equal(body.stats.days, 7);
  assert.equal(body.balance.minutes_included, 2000, "пакет «Старт» на два места");
  assert.equal(body.balance.minutes_used, 10);
  assert.equal(body.balance.minutes_left, 1990);
  // Сценарии и звонки ключом — как раньше (расширение операторов).
  assert.notEqual((await w.ask("GET", "me", null, "key")).status, 403);

  // Пароль меняется только с текущим.
  assert.equal((await w.ask("PUT", "account", { password: "Новый-пароль-99", current_password: "не тот" }, "session")).status, 403);
  assert.equal((await w.ask("PUT", "account", { password: "Новый-пароль-99", current_password: "Кофе-и-звонки-7" }, "session")).status, 200);
  assert.equal(w.state.password, "Новый-пароль-99");
  assert.equal((await w.ask("PUT", "account", { password: "12345678", current_password: "Новый-пароль-99" }, "session")).status, 400);
  const key = await w.ask("POST", "key", null, "session");
  assert.equal(key.status, 201);
  assert.match((key.body as { key: string }).key, /^chk_/);
});

test("кабинет без пароля: ключом можно задать почту и пароль, потом ключ кабинет не открывает", async () => {
  const org: Org = { ...paid, login: null };
  const w = world(org, "");
  assert.equal((await w.ask("GET", "stats", null, "key")).status, 200);
  assert.equal((await w.ask("PUT", "account", { login: "boss@zvonok.ru" }, "key")).status, 400, "без пароля не задаётся");
  assert.equal((await w.ask("PUT", "account", { login: "boss@zvonok.ru", password: "Кофе-и-звонки-7" }, "key")).status, 200);
  assert.equal(org.login, "boss@zvonok.ru");
  assert.equal((await w.ask("GET", "stats", null, "key")).status, 403);
});

test("пробный: разбор первых пяти звонков в статистике, дальше счёт закрытых", async () => {
  const w = world({ ...paid, plan: "trial", trialStartedAt: "2026-12-19T09:00:00Z" });
  const r = (await w.ask("GET", "stats", null, "session")).body as { locked: boolean; trial: { open: number; shown: number; hidden: number }; stats: { score: number | null; calls: number; withSummary: number } };
  assert.deepEqual(r.trial, { open: 5, shown: r.stats.withSummary, hidden: 0 });
  assert.equal(r.locked, false, "пока звонков с итогом не больше пяти, закрытого нет");
  assert.ok(r.stats.score !== null, "разбор качества виден");
  assert.equal(r.stats.calls, 1);
});

test("кабинет и страница: тексты без тире, вход и покупка на месте, политика про кабинет", () => {
  for (const text of [JSON.stringify(CALLHELPER_CABINET), JSON.stringify(CALLHELPER_PAGE.buy), JSON.stringify(CALLHELPER_PRIVACY)]) assert.doesNotMatch(text, /[—–]| - /);
  assert.match(JSON.stringify(CALLHELPER_PRIVACY), /Пароль хранится только отпечатком/);
  assert.match(read("app/[locale]/callhelper/page.tsx"), /id="buy"/);
  const login = read("app/api/callhelper/login/route.ts");
  assert.match(login, /rateLimit\(`ch-login:\$\{login\}`/);
  const v1 = read("app/api/callhelper/v1/[...path]/route.ts");
  assert.match(v1, /request\.method !== "GET" && !sameOrigin\(request\)/, "меняющий запрос с кукой — только со своего сайта");
  const admin = read("app/admin/callhelper/actions.ts");
  const part = admin.slice(admin.indexOf("export async function resetOrgPasswordAction"));
  assert.match(part.slice(0, 200), /requireRole\("admin"\)/);
});

test("разбор дня: записались и отпали, воронка, советы оператору", async () => {
  const { dayStats } = await import("@/lib/callhelper/stats");
  const done = sum({ stagesDone: 3, stages: sum().stages.map((x) => ({ ...x, done: true })) });
  const calls: StatCall[] = [
    { startedAt: "2026-12-19T07:10:00Z", operator: "Анна", seconds: 200, summary: done },
    { startedAt: "2026-12-19T07:40:00Z", operator: "Анна", seconds: 150, summary: { ...done, objections: ["Дорого"] } },
    { startedAt: "2026-12-19T08:05:00Z", operator: "Игорь", seconds: 90, summary: sum({ recordNotice: false, banned: ["гарантируем"], objections: ["Дорого"] }) },
    { startedAt: "2026-12-19T08:30:00Z", operator: "Игорь", seconds: 60, summary: sum({ objections: ["Дорого"] }) },
    { startedAt: "2026-12-18T08:30:00Z", operator: "Игорь", seconds: 60, summary: sum() },
  ];
  const d = dayStats(calls, "2026-12-19");
  assert.equal(d.calls, 4, "только звонки этого дня по Москве");
  assert.equal(d.goal, 2);
  assert.equal(d.dropped, 2);
  assert.equal(d.goalRate, 50);
  assert.deepEqual(d.funnel.map((f) => f.count), [4, 4, 2]);
  assert.equal(d.byHour[10].calls, 2, "10:10 и 10:40 по Москве");
  const dorogo = d.objections.find((o) => o.label === "Дорого")!;
  assert.deepEqual([dorogo.count, dorogo.goal], [4, 2]);
  const igor = d.operators.find((o) => o.name === "Игорь")!;
  assert.equal(igor.goal, 0);
  assert.deepEqual(igor.dropAt[0], { label: "Записать", count: 2 });
  assert.ok(igor.advice.some((a) => a.includes("разговор записывается")));
  assert.ok(igor.advice.some((a) => a.includes("«гарантируем»")));
  assert.ok(igor.advice.some((a) => a.includes("«Дорого»")), "возражение, после которого не записываются");
  const anna = d.operators.find((o) => o.name === "Анна")!;
  assert.ok(anna.strengths.some((x) => x.includes("Записать")), "Анна лучше команды на этапе записи");
  assert.equal(anna.best?.goal, true);
  const l = dayStats(trialOpen(calls, 1).calls, "2026-12-19");
  assert.equal(l.calls, 4, "звонки дня — все");
  assert.equal(l.withSummary, 0, "первый с итогом — 18-го, в этот день открытых нет");
  assert.equal(l.list.filter((c) => c.locked).length, 4);
  assert.ok(l.list.every((c) => c.score === null && !c.flags.length));

  const w = world({ ...paid });
  const r = await w.ask("GET", "stats/day?date=2026-12-19", null, "session");
  assert.equal(r.status, 200);
  assert.equal((await w.ask("GET", "stats/day?date=2027-02-01", null, "session")).status, 400, "будущий день");
  assert.equal((await w.ask("GET", "stats/day?date=..%2F", null, "session")).status, 400);
  assert.equal((await w.ask("GET", "stats/day?date=2026-12-19", null, "key")).status, 403);
});

test("пробный: разбор первых пяти звонков, дальше подписка по пунктам", async () => {
  const { TRIAL_LIMITS } = await import("@/lib/callhelper/trial");
  assert.equal(TRIAL_LIMITS.summaries, 5);
  const kit = readFileSync("components/callhelper/cabinet-locked.tsx", "utf8");
  assert.match(kit, /UPGRADE_EVENT/);
  assert.match(readFileSync("components/callhelper/cabinet.tsx", "utf8"), /addEventListener\(UPGRADE_EVENT/);
  for (const f of ["cabinet-overview", "cabinet-team", "cabinet-day"]) {
    assert.match(readFileSync(`components/callhelper/${f}.tsx`, "utf8"), /<TrialUpsell /, f);
  }
  const tr = CALLHELPER_CABINET.trial;
  assert.ok(tr.points.length >= 4);
  for (const t of [tr.progress, tr.hidden, tr.dayHidden, tr.lead, tr.cta, tr.callLocked, ...tr.points]) assert.doesNotMatch(t, /—|–| - /);
});
