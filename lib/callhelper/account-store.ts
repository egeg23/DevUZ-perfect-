import { forgetOrg, ORG_COLS, orgOf } from "@/lib/callhelper/api-store";
import {
  SESSION_DAYS,
  hashPassword,
  newSessionToken,
  sessionHash,
  verifyPassword,
} from "@/lib/callhelper/account";
import { actDocPath, invoiceDocPath, invoiceNumber } from "@/lib/callhelper/billing";
import { keyHash, keyHint, newOrgKey, type Org } from "@/lib/callhelper/orgs";
import type { StatCall } from "@/lib/callhelper/stats";
import type { SessionUser } from "@/lib/callhelper/users";
import { sessionUserById } from "@/lib/callhelper/users-store";
import { serviceClient } from "@/lib/supabase";

/**
 * База личного кабинета CallHelper (правила — account.ts): вход по почте и
 * паролю, сессии, данные кабинета, новый ключ, история оплат и звонки для
 * статистики. Таблицы — миграция 0198.
 */

const DUMMY_HASH = hashPassword("ch-no-such-account-placeholder");

/** Сессия: без `userId` — хозяин кабинета, с ним — вход из «Входов в кабинет» (миграция 0202). */
async function openSession(orgId: string, now: Date, userId: string | null = null): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const token = newSessionToken();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400_000).toISOString();
  const { error } = await db
    .from("callhelper_sessions")
    .insert({ token_hash: sessionHash(token), org_id: orgId, expires_at: expires, ...(userId ? { user_id: userId } : {}) });
  if (error) return null;
  // Старые сессии этого кабинета — убрать, чтобы таблица не росла.
  await db.from("callhelper_sessions").delete().eq("org_id", orgId).lt("expires_at", now.toISOString());
  return token;
}

export type LoginResult = { token: string } | { error: "wrong" | "use_password" | "inactive" | "down" };

/**
 * Вход почтой и паролем: хозяин кабинета (почта колл-центра) или вход из
 * «Входов в кабинет». Нет такой почты — та же проверка пароля, чтобы время не выдавало.
 */
export async function loginWithPassword(login: string, password: string, now: Date = new Date()): Promise<LoginResult> {
  const db = serviceClient();
  if (!db) return { error: "down" };
  const { data } = await db.from("callhelper_orgs").select("id, pass_hash, active").eq("login", login).maybeSingle();
  if (!data) {
    const { data: user } = await db.from("callhelper_users").select("id, org_id, pass_hash, active").eq("email", login).maybeSingle();
    const fits = verifyPassword(password, (user?.pass_hash as string | null) ?? DUMMY_HASH);
    if (!user || !fits) return { error: "wrong" };
    const { data: org } = await db.from("callhelper_orgs").select("active").eq("id", user.org_id).maybeSingle();
    if (!user.active || !org?.active) return { error: "inactive" };
    const token = await openSession(user.org_id as string, now, user.id as string);
    if (token) await db.from("callhelper_users").update({ last_login_at: now.toISOString() }).eq("id", user.id);
    return token ? { token } : { error: "down" };
  }
  const ok = verifyPassword(password, (data.pass_hash as string | null) ?? DUMMY_HASH);
  if (!ok) return { error: "wrong" };
  if (!data.active) return { error: "inactive" };
  const token = await openSession(data.id as string, now);
  return token ? { token } : { error: "down" };
}

/** Вход ключом — только пока у кабинета нет почты и пароля: потом ключ остаётся операторам. */
export async function loginWithKey(key: string, now: Date = new Date()): Promise<LoginResult> {
  const db = serviceClient();
  if (!db) return { error: "down" };
  const { data } = await db.from("callhelper_orgs").select("id, login, active").eq("key_hash", keyHash(key)).maybeSingle();
  if (!data) return { error: "wrong" };
  if (data.login) return { error: "use_password" };
  if (!data.active) return { error: "inactive" };
  const token = await openSession(data.id as string, now);
  return token ? { token } : { error: "down" };
}

export async function logout(token: string): Promise<void> {
  const db = serviceClient();
  if (db) await db.from("callhelper_sessions").delete().eq("token_hash", sessionHash(token));
}

export async function orgBySession(hash: string, now: Date): Promise<Org | null> {
  return (await sessionOf(hash, now))?.org ?? null;
}

/** Кабинет и кто вошёл: `user: null` — хозяин; выключенный вход сессии не даёт. */
export async function sessionOf(hash: string, now: Date): Promise<{ org: Org; user: SessionUser | null } | null> {
  const db = serviceClient();
  if (!db) return null;
  const first = await db.from("callhelper_sessions").select("org_id, user_id, expires_at").eq("token_hash", hash).maybeSingle();
  // Миграция 0202 ещё не применена — колонки user_id нет: все сессии хозяйские, как раньше.
  const s: { org_id: string; user_id?: string | null; expires_at: string } | null = first.error
    ? (await db.from("callhelper_sessions").select("org_id, expires_at").eq("token_hash", hash).maybeSingle()).data
    : first.data;
  if (!s || Date.parse(s.expires_at as string) <= now.getTime()) return null;
  let user: SessionUser | null = null;
  if (s.user_id) {
    const found = await sessionUserById(s.user_id as string);
    if (!found || !found.active || found.orgId !== s.org_id) return null;
    user = { id: found.id, name: found.name, email: found.email, role: found.role, tempPass: found.tempPass };
  }
  const { data } = await db.from("callhelper_orgs").select(ORG_COLS).eq("id", s.org_id).maybeSingle();
  return data ? { org: orgOf(data as Parameters<typeof orgOf>[0]), user } : null;
}

export type AccountView = { login: string | null; company: string; inn: string | null; phone: string | null; ownerName: string | null; keyHint: string };

export async function accountOf(orgId: string): Promise<AccountView | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("callhelper_orgs").select("name, login, inn, phone, owner_name, key_hint").eq("id", orgId).maybeSingle();
  if (!data) return null;
  return { login: data.login, company: data.name, inn: data.inn, phone: data.phone, ownerName: data.owner_name, keyHint: data.key_hint };
}

export async function checkPassword(orgId: string, password: string): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { data } = await db.from("callhelper_orgs").select("pass_hash").eq("id", orgId).maybeSingle();
  return verifyPassword(password, (data?.pass_hash as string | null) ?? DUMMY_HASH);
}

/** Почта и (или) пароль. Почта занята другим кабинетом — `taken`. */
export async function setCredentials(orgId: string, change: { login?: string; password?: string }): Promise<"ok" | "taken" | "failed"> {
  const db = serviceClient();
  if (!db) return "failed";
  const patch: Record<string, string> = {};
  if (change.login) patch.login = change.login;
  if (change.password) patch.pass_hash = hashPassword(change.password);
  if (!Object.keys(patch).length) return "ok";
  if (change.login) {
    const { data: other } = await db.from("callhelper_orgs").select("id").eq("login", change.login).neq("id", orgId).maybeSingle();
    if (other) return "taken";
    // Почта одна на платформу: занята входом из «Входов в кабинет» — тоже занята.
    const { data: member } = await db.from("callhelper_users").select("id").eq("email", change.login).maybeSingle();
    if (member) return "taken";
  }
  const { error } = await db.from("callhelper_orgs").update(patch).eq("id", orgId);
  if (error) return error.code === "23505" ? "taken" : "failed";
  forgetOrg(orgId);
  return "ok";
}

/** Новый ключ операторам: старый перестаёт работать сразу. */
export async function rotateKey(orgId: string): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const key = newOrgKey();
  const { error } = await db.from("callhelper_orgs").update({ key_hash: keyHash(key), key_hint: keyHint(key) }).eq("id", orgId);
  if (error) return null;
  forgetOrg(orgId);
  return key;
}

export type PaymentRow = {
  id: string;
  createdAt: string;
  plan: string;
  operators: number;
  months: number;
  amountRub: number;
  status: string;
  paidUntil: string | null;
  packMinutes?: number | null;
  /** Оплата по счёту юрлица (миграция 0206): номер и ссылки на счёт и акт. */
  invoice?: { number: string; invoiceUrl: string; actUrl: string | null } | null;
};

export async function paymentsOf(orgId: string): Promise<PaymentRow[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data } = await db
    .from("callhelper_payments")
    .select("id, created_at, plan, operators, months, amount_rub, status, paid_until, kind, pack_minutes, method, invoice_no, doc_token")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .limit(50);
  return (data ?? []).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    plan: r.plan,
    operators: r.operators,
    months: r.months,
    amountRub: r.amount_rub,
    status: r.status,
    paidUntil: r.paid_until,
    packMinutes: r.kind === "pack" ? (r.pack_minutes ?? null) : null,
    invoice:
      r.method === "invoice" && r.doc_token
        ? { number: invoiceNumber(r.invoice_no), invoiceUrl: invoiceDocPath(r.doc_token), actUrl: r.status === "paid" ? actDocPath(r.doc_token) : null }
        : null,
  }));
}

/** Звонки для статистики: только итог и то, что нужно счёту. До 5 000 за период. */
export async function statCalls(orgId: string, since: Date): Promise<StatCall[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data } = await db
    .from("callhelper_calls")
    .select("started_at, operator, seconds, summary, external_id")
    .eq("org_id", orgId)
    .gte("started_at", since.toISOString())
    .order("started_at", { ascending: false })
    .limit(5000);
  return (data ?? []).map((r) => ({ startedAt: r.started_at, operator: r.operator, seconds: Number(r.seconds) || 0, summary: r.summary, externalId: r.external_id ?? null }));
}

/** Владелец сбрасывает пароль клиенту: новый пароль показывается один раз, сессии хозяина закрыты (входы сотрудников — со своими паролями). */
export async function resetPassword(orgId: string): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const password = newOrgKey().slice(4, 16);
  const { error } = await db.from("callhelper_orgs").update({ pass_hash: hashPassword(password) }).eq("id", orgId).not("login", "is", null);
  if (error) return null;
  const gone = await db.from("callhelper_sessions").delete().eq("org_id", orgId).is("user_id", null);
  if (gone.error) await db.from("callhelper_sessions").delete().eq("org_id", orgId);
  forgetOrg(orgId);
  return password;
}
