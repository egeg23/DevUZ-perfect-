import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_CABINET } from "@/content/callhelper-page";
import { CALLHELPER_PRIVACY } from "@/content/callhelper-privacy";
import { sessionHash } from "@/lib/callhelper/account";
import { handleApi, type ApiStore } from "@/lib/callhelper/api";
import type { Org } from "@/lib/callhelper/orgs";
import { parseUserForm, roleAllows, tabsFor, tempPassword, type CabinetRole, type SessionUser, type StoredUser } from "@/lib/callhelper/users";
import { demoReply } from "@/components/callhelper/cabinet-demo";

/**
 * Несколько входов в кабинет CallHelper (владелец, 03.12.2026: «Несколько
 * входов в кабинет: руководителю, старшему смены и контролю качества нужны
 * свои входы с разными правами»).
 */

const read = (p: string) => readFileSync(p, "utf8");
const NOW = new Date("2026-12-20T12:00:00Z");
const UID = "11111111-2222-4333-8444-555555555555";
const OTHER = "11111111-2222-4333-8444-666666666666";
const OP = "11111111-2222-4333-8444-777777777777";
const SCRIPT = "11111111-2222-4333-8444-888888888888";
const FIND = "11111111-2222-4333-8444-999999999999";

const TOKENS = { owner: "O".repeat(43), supervisor: "S".repeat(43), qa: "Q".repeat(43) };

function world() {
  const org: Org = { id: "o1", name: "Звонок", plan: "start", operators: 3, trialStartedAt: null, paidUntil: "2027-01-10T20:59:59Z", active: true, login: "boss@zvonok.ru" };
  const users: (StoredUser & { pass: string })[] = [
    { id: UID, name: "Светлана", email: "smena@zvonok.ru", role: "supervisor", active: true, tempPass: true, createdAt: NOW.toISOString(), lastLoginAt: null, pass: "Temp-pass-12" },
    { id: OTHER, name: "Дмитрий", email: "qa@zvonok.ru", role: "qa", active: true, tempPass: false, createdAt: NOW.toISOString(), lastLoginAt: null, pass: "Kontrol-777x" },
  ];
  const sessionUser = (u: (typeof users)[number]): SessionUser => ({ id: u.id, name: u.name, email: u.email, role: u.role, tempPass: u.tempPass });
  const state = { rotated: 0, saved: 0, invoices: 0, created: 0 };
  const store = {
    orgByKeyHash: async () => org,
    usedSeconds: async () => 600,
    limit: () => true,
    scripts: async () => [{ id: SCRIPT, name: "С", script: { product: "Окна", goal: "Замер", stages: [{ name: "Привет", say: "Здравствуйте" }], objections: [], must: [], banned: [] }, updatedAt: NOW.toISOString() }],
    saveScript: async (_o: string, id: string | null, name: string, script: unknown) => {
      state.saved += 1;
      return { id: id ?? SCRIPT, name, script, updatedAt: NOW.toISOString() };
    },
    deleteScript: async () => true,
    calls: async () => [],
    call: async () => null,
    operators: {
      byKeyHash: async () => null,
      count: async () => 0,
      list: async () => [{ id: OP, name: "Анна", keyHint: "abcd", active: true, createdAt: NOW.toISOString(), onCall: false, lastCallAt: null }],
      create: async () => ({ operator: { id: OP, name: "Пётр", keyHint: "zzzz", active: true, createdAt: NOW.toISOString() }, key: "cho_" + "P".repeat(40) }),
      rotate: async () => "cho_" + "R".repeat(40),
      setActive: async () => true,
    },
    learn: { save: async () => {}, list: async () => [], byId: async () => null },
    account: {
      orgBySession: async () => org,
      sessionOf: async (hash: string) => {
        if (hash === sessionHash(TOKENS.owner)) return { org, user: null };
        const id = hash === sessionHash(TOKENS.supervisor) ? UID : hash === sessionHash(TOKENS.qa) ? OTHER : null;
        const u = users.find((x) => x.id === id && x.active);
        return u ? { org, user: sessionUser(u) } : null;
      },
      get: async () => ({ login: org.login ?? null, company: org.name, inn: "7707083893", phone: "79001234567", ownerName: "Хозяин", keyHint: "abcd" }),
      checkPassword: async () => true,
      setCredentials: async () => "ok" as const,
      rotateKey: async () => {
        state.rotated += 1;
        return "chk_" + "Z".repeat(40);
      },
      payments: async () => [],
      statCalls: async () => [],
    },
    users: {
      list: async () => users.map(({ pass: _p, ...u }) => u),
      create: async (_o: string, form: { name: string; email: string; role: CabinetRole }) => {
        if (users.some((u) => u.email === form.email)) return "taken" as const;
        state.created += 1;
        const user = { id: "11111111-2222-4333-8444-aaaaaaaaaaaa", ...form, active: true, tempPass: true, createdAt: NOW.toISOString(), lastLoginAt: null };
        users.push({ ...user, pass: "x" });
        return { user, password: tempPassword() };
      },
      setRole: async (_o: string, id: string, role: CabinetRole) => {
        const u = users.find((x) => x.id === id);
        if (u) u.role = role;
        return Boolean(u);
      },
      setActive: async (_o: string, id: string, active: boolean) => {
        const u = users.find((x) => x.id === id);
        if (u) u.active = active;
        return Boolean(u);
      },
      resetPassword: async (_o: string, id: string) => (users.some((x) => x.id === id) ? tempPassword() : null),
      checkPassword: async (id: string, p: string) => users.find((x) => x.id === id)?.pass === p,
      setPassword: async (id: string, p: string) => {
        const u = users.find((x) => x.id === id)!;
        u.pass = p;
        u.tempPass = false;
        return true;
      },
    },
    billing: {
      on: true,
      invoice: async () => {
        state.invoices += 1;
        return { id: "11111111-2222-4333-8444-bbbbbbbbbbbb", url: "https://pay.example/x", amountRub: 4900 };
      },
      payment: async () => null,
    },
  } as unknown as ApiStore;
  const ask = (who: keyof typeof TOKENS | "key", method: string, path: string, body: unknown = {}) =>
    handleApi(
      {
        method,
        path: path.split("?")[0].split("/").filter(Boolean),
        query: new URLSearchParams(path.split("?")[1] ?? ""),
        auth: who === "key" ? `Bearer chk_${"K".repeat(40)}` : null,
        session: who === "key" ? null : TOKENS[who],
        json: async () => body,
        bytes: async () => new Uint8Array(),
      },
      store,
      NOW,
    );
  return { ask, state, users, org };
}

const code = (r: { status: number; body: unknown }) => [r.status, (r.body as { error?: string }).error ?? "ok"];

test("права ролей: хозяин всё, старший смены без денег и входов, контроль качества только смотрит", () => {
  for (const r of ["GET stats", "GET calls", "GET stats/:id", "GET findings"]) {
    assert.ok(roleAllows("qa", r), r);
    assert.ok(roleAllows("supervisor", r), r);
  }
  for (const r of ["PUT scripts/:id", "POST operators", "POST findings/:id/apply", "POST operators/:id/off"]) {
    assert.ok(roleAllows("supervisor", r), r);
    assert.ok(!roleAllows("qa", r), r);
  }
  for (const r of ["POST key", "GET payments", "GET billing", "POST billing", "GET users", "POST users", "POST calls", "POST stt"]) {
    assert.ok(!roleAllows("supervisor", r), r);
    assert.ok(!roleAllows("qa", r), r);
    assert.ok(roleAllows("owner", r), r);
  }
  assert.deepEqual([...tabsFor("qa")], ["overview", "team", "findings", "calls", "settings"]);
  assert.ok(!tabsFor("supervisor").includes("billing"));
  assert.ok(tabsFor(undefined).includes("billing"), "хозяин без роли видит всё");
});

test("сервер: контроль качества получает 403 «forbidden» везде, где не смотрит", async () => {
  const w = world();
  assert.equal((await w.ask("qa", "GET", "stats?days=7")).status, 200);
  assert.equal((await w.ask("qa", "GET", "calls")).status, 200);
  assert.equal((await w.ask("qa", "GET", "findings")).status, 200);
  assert.equal((await w.ask("qa", "GET", "stats/day?date=2026-12-19")).status, 200);
  const denied: [string, string, unknown?][] = [
    ["PUT", `scripts/${SCRIPT}`, { name: "x", form: { product: "a", goal: "b", stages: "c", objections: "", must: "", banned: "" } }],
    ["PUT", "scripts", {}],
    ["DELETE", `scripts/${SCRIPT}`],
    ["POST", "scripts/site", { url: "https://example.ru" }],
    ["POST", `findings/${FIND}/apply`, { script_id: SCRIPT }],
    ["GET", "operators"],
    ["POST", "operators", { name: "Пётр" }],
    ["POST", `operators/${OP}/key`],
    ["POST", "key"],
    ["GET", "payments"],
    ["GET", "billing"],
    ["POST", "billing", { plan: "start", operators: 1, months: 1 }],
    ["GET", "users"],
    ["POST", "users", { name: "Хакер", email: "h@x.ru", role: "owner" }],
    ["POST", `users/${UID}/role`, { role: "owner" }],
    ["POST", "calls", {}],
  ];
  for (const [m, p, b] of denied) assert.deepEqual(code(await w.ask("qa", m, p, b)), [403, "forbidden"], `${m} ${p}`);
  assert.equal(w.state.rotated + w.state.saved + w.state.invoices + w.state.created, 0, "ничего не поменялось");
});

test("сервер: старший смены работает с операторами и сценариями, но не с деньгами, ключом и входами", async () => {
  const w = world();
  assert.equal((await w.ask("supervisor", "GET", "operators")).status, 200);
  assert.equal((await w.ask("supervisor", "POST", "operators", { name: "Пётр" })).status, 201);
  assert.equal((await w.ask("supervisor", "POST", `operators/${OP}/off`)).status, 200);
  for (const [m, p] of [
    ["POST", "key"],
    ["GET", "payments"],
    ["GET", "billing"],
    ["POST", "billing"],
    ["GET", "users"],
    ["POST", "users"],
    ["POST", `users/${OTHER}/off`],
    ["POST", `users/${OTHER}/password`],
  ]) {
    assert.deepEqual(code(await w.ask("supervisor", m, p)), [403, "forbidden"], `${m} ${p}`);
  }
  assert.equal(w.state.rotated + w.state.invoices, 0);
});

test("хозяин заводит вход: временный пароль один раз, роль, выключение, сброс; себя не трогает", async () => {
  const w = world();
  const made = await w.ask("owner", "POST", "users", { name: "Ольга Иванова", email: " Olga@Zvonok.RU ", role: "qa" });
  assert.equal(made.status, 201);
  const body = made.body as { user: { email: string; role: string; temp_password: boolean }; password: string };
  assert.equal(body.user.email, "olga@zvonok.ru");
  assert.equal(body.user.role, "qa");
  assert.ok(body.user.temp_password);
  assert.match(body.password, /^[A-Za-z0-9]{12}$/);
  const list = (await w.ask("owner", "GET", "users")).body as { users: Record<string, unknown>[]; owner: { email: string } };
  assert.equal(list.owner.email, "boss@zvonok.ru");
  assert.ok(list.users.every((u) => !("pass" in u) && !("password" in u) && !("pass_hash" in u)), "пароль и отпечаток в списке не уходят");
  assert.deepEqual(code(await w.ask("owner", "POST", "users", { name: "Повтор", email: "smena@zvonok.ru", role: "qa" })), [409, "login_taken"]);
  assert.deepEqual(code(await w.ask("owner", "POST", "users", { name: "Хозяин", email: "boss@zvonok.ru", role: "qa" })), [409, "login_taken"], "почта хозяина занята");
  assert.deepEqual(code(await w.ask("owner", "POST", "users", { name: "Яна", email: "x@x.ru", role: "admin" })), [400, "bad_role"]);
  assert.deepEqual(code(await w.ask("owner", "POST", "users", { name: "Яна", email: "не почта", role: "qa" })), [400, "bad_login"]);
  assert.equal((await w.ask("owner", "POST", `users/${OTHER}/role`, { role: "supervisor" })).status, 200);
  assert.equal(w.users.find((u) => u.id === OTHER)!.role, "supervisor");
  assert.equal((await w.ask("owner", "POST", `users/${UID}/off`)).status, 200);
  assert.equal((await w.ask("supervisor", "GET", "stats")).status, 401, "выключенный вход больше не открывает кабинет");
  const reset = await w.ask("owner", "POST", `users/${OTHER}/password`);
  assert.equal(reset.status, 201);
  assert.match((reset.body as { password: string }).password, /^[A-Za-z0-9]{12}$/);
  assert.deepEqual(code(await w.ask("key", "GET", "users")), [403, "use_password"], "ключом входы не открыть");
});

test("вход-руководитель управляет входами, но не выключает и не понижает сам себя", async () => {
  const w = world();
  // Отдельный вход с ролью «Руководитель» (не хозяин кабинета).
  const sessionOf = async () => ({ org: w.org, user: { id: UID, name: "Светлана", email: "smena@zvonok.ru", role: "owner" as const, tempPass: false } });
  const ask = (m: string, p: string, b: unknown = {}) =>
    handleApi(
      { method: m, path: p.split("/"), query: new URLSearchParams(), auth: null, session: TOKENS.supervisor, json: async () => b, bytes: async () => new Uint8Array() },
      {
        ...({} as ApiStore),
        orgByKeyHash: async () => w.org,
        usedSeconds: async () => 0,
        limit: () => true,
        account: { orgBySession: async () => w.org, sessionOf, get: async () => null, checkPassword: async () => true, setCredentials: async () => "ok", rotateKey: async () => "chk_" + "Z".repeat(40), payments: async () => [], statCalls: async () => [] },
        users: { list: async () => [], create: async () => "failed", setRole: async () => true, setActive: async () => true, resetPassword: async () => "x", checkPassword: async () => true, setPassword: async () => true },
      } as ApiStore,
      NOW,
    );
  assert.equal((await ask("GET", "users")).status, 200);
  assert.equal((await ask("GET", "payments")).status, 200, "роль «Руководитель» видит оплату");
  assert.equal((await ask("POST", "key")).status, 201);
  assert.deepEqual(code(await ask("POST", `users/${UID}/off`)), [403, "forbidden"]);
  assert.deepEqual(code(await ask("POST", `users/${UID}/role`, { role: "qa" })), [403, "forbidden"]);
  assert.equal((await ask("POST", `users/${OTHER}/off`)).status, 200);
});

test("вход сотрудника: /me с ролью и временным паролем, свой пароль меняет со старым, почту — нет", async () => {
  const w = world();
  const me = (await w.ask("supervisor", "GET", "me")).body as { role: string; login: string; must_change_password: boolean; user: { name: string } };
  assert.equal(me.role, "supervisor");
  assert.equal(me.login, "smena@zvonok.ru");
  assert.equal(me.must_change_password, true);
  const acc = (await w.ask("supervisor", "GET", "account")).body as { account: Record<string, unknown> };
  assert.equal(acc.account.inn, null, "ИНН и телефон компании сотруднику не отдаём");
  assert.equal(acc.account.key_hint, "", "конец общего ключа тоже");
  assert.deepEqual(code(await w.ask("supervisor", "PUT", "account", { password: "Новый-пароль-9", current_password: "не тот" })), [403, "wrong_password"]);
  assert.deepEqual(code(await w.ask("supervisor", "PUT", "account", { login: "chuzhaya@x.ru", password: "Новый-пароль-9", current_password: "Temp-pass-12" })), [403, "forbidden"]);
  assert.deepEqual(code(await w.ask("supervisor", "PUT", "account", { password: "12345678", current_password: "Temp-pass-12" })), [400, "weak_password"]);
  assert.equal((await w.ask("supervisor", "PUT", "account", { password: "Новый-пароль-9", current_password: "Temp-pass-12" })).status, 200);
  assert.equal(((await w.ask("supervisor", "GET", "me")).body as { must_change_password: boolean }).must_change_password, false);
  const owner = (await w.ask("owner", "GET", "me")).body as { role: string; login: string };
  assert.deepEqual([owner.role, owner.login], ["owner", "boss@zvonok.ru"], "хозяин — как раньше");
});

test("форма входа и временный пароль", () => {
  assert.deepEqual(parseUserForm({ name: "А", email: "a@b.ru", role: "qa" }), { ok: false, error: "bad_name" });
  const ok = parseUserForm({ name: "  Анна   Ким ", email: "A@B.RU", role: "supervisor" });
  assert.deepEqual(ok, { ok: true, form: { name: "Анна Ким", email: "a@b.ru", role: "supervisor" } });
  const seen = new Set(Array.from({ length: 50 }, () => tempPassword()));
  assert.equal(seen.size, 50);
  for (const p of seen) assert.doesNotMatch(p, /[0O1lI]/);
});

test("база: таблица, сессия с user_id, почта одна на платформу, сброс через бота только хозяину", () => {
  const mig = read("supabase/migrations/0202_callhelper_users.sql");
  assert.match(mig, /create table if not exists public\.callhelper_users/);
  assert.match(mig, /role in \('owner', 'supervisor', 'qa'\)/);
  assert.match(mig, /pass_hash text not null/);
  assert.doesNotMatch(mig, /\bpassword text/);
  assert.match(mig, /callhelper_users enable row level security/);
  assert.match(mig, /callhelper_sessions\s+add column if not exists user_id/);
  const acc = read("lib/callhelper/account-store.ts");
  assert.match(acc, /from\("callhelper_users"\)\.select\("id"\)\.eq\("email", change\.login\)/, "почту хозяина не дать занятую входом");
  assert.match(acc, /\.is\("user_id", null\)/, "сброс пароля хозяина не выкидывает сотрудников");
  const users = read("lib/callhelper/users-store.ts");
  assert.match(users, /emailTaken/);
  assert.match(users, /delete\(\)\.eq\("user_id", id\)/, "выключили или сбросили — сессии закрыты");
  assert.doesNotMatch(read("lib/callhelper/reset-store.ts"), /callhelper_users/, "сброс через бота — только хозяину");
  const bill = read("lib/callhelper/billing-store.ts");
  assert.match(bill, /from\("callhelper_users"\)\.select\("org_id"\)\.eq\("email", s\.login\)/, "покупка на почту входа — тому кабинету");
});

test("кабинет: вкладки по роли, раздел «Входы в кабинет» у хозяина, демо отвечает", () => {
  const cab = read("components/callhelper/cabinet.tsx");
  assert.match(cab, /filter\(\(t\) => tabs\.includes\(t\)\)/);
  assert.match(cab, /<CabinetUsers/);
  assert.match(cab, /isOwner\(m\.role\)/, "оплату сотруднику не запрашиваем");
  assert.match(read("components/callhelper/cabinet-kit.ts"), /from "@\/lib\/callhelper\/roles"/);
  assert.doesNotMatch(read("lib/callhelper/roles.ts"), /node:/, "права без node: их берёт браузер");
  const demo = demoReply("GET", "/api/callhelper/v1/users") as { users: { role: string }[] };
  assert.ok(demo.users.length >= 2);
  assert.equal(demoReply("POST", "/api/callhelper/v1/users"), null, "в демо завести вход нельзя: ответ «это демо»");
  const T = CALLHELPER_CABINET;
  const texts = [T.users.title, T.users.lead, ...Object.values(T.users.roles), T.users.passwordOnce, T.settings.tempNotice, T.login.forgotMember, T.errors.forbidden, T.errors.users_limit];
  for (const t of texts) {
    assert.doesNotMatch(t, /[—–]| - /, t);
    assert.doesNotMatch(t, /Яндекс(?! Диск)|SpeechKit|Yandex(?! Disk)/i, t);
  }
  const privacy = JSON.stringify(CALLHELPER_PRIVACY);
  assert.match(privacy, /Входы в кабинет/);
});
