import { hashPassword, verifyPassword } from "@/lib/callhelper/account";
import { record } from "@/lib/admin/audit";
import { isCabinetRole, tempPassword, type CabinetRole, type SessionUser, type StoredUser, type UserForm } from "@/lib/callhelper/users";
import { serviceClient } from "@/lib/supabase";

/**
 * База входов в кабинет CallHelper (правила — users.ts, таблица
 * `callhelper_users`, миграция 0202). Временный пароль показывается один раз:
 * в базе — только отпечаток.
 */

/** В журнал — кабинет, номер входа и что сделано, без почты и пароля. */
const note = (action: "callhelper.user_added" | "callhelper.user_changed", meta: Record<string, unknown>) => {
  void record(action, { meta }).catch(() => {});
};

type Row = { id: string; name: string; email: string; role: string; active: boolean; temp_pass: boolean; created_at: string; last_login_at: string | null };
const COLS = "id, name, email, role, active, temp_pass, created_at, last_login_at";
const userOf = (r: Row): StoredUser => ({
  id: r.id,
  name: r.name,
  email: r.email,
  role: isCabinetRole(r.role) ? r.role : "qa",
  active: r.active,
  tempPass: r.temp_pass,
  createdAt: r.created_at,
  lastLoginAt: r.last_login_at,
});

/** Почта занята на платформе: хозяином любого кабинета или чужим входом. */
export async function emailTaken(email: string, exceptUserId: string | null = null): Promise<boolean> {
  const db = serviceClient();
  if (!db) return true;
  const { data: org } = await db.from("callhelper_orgs").select("id").eq("login", email).maybeSingle();
  if (org) return true;
  let q = db.from("callhelper_users").select("id").eq("email", email);
  if (exceptUserId) q = q.neq("id", exceptUserId);
  const { data: user } = await q.maybeSingle();
  return Boolean(user);
}

export async function listUsers(orgId: string): Promise<StoredUser[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data } = await db.from("callhelper_users").select(COLS).eq("org_id", orgId).order("created_at", { ascending: true }).limit(200);
  return ((data ?? []) as Row[]).map(userOf);
}

export async function createUser(orgId: string, form: UserForm): Promise<{ user: StoredUser; password: string } | "taken" | "failed"> {
  const db = serviceClient();
  if (!db) return "failed";
  if (await emailTaken(form.email)) return "taken";
  const password = tempPassword();
  const { data, error } = await db
    .from("callhelper_users")
    .insert({ org_id: orgId, email: form.email, name: form.name, role: form.role, pass_hash: hashPassword(password), temp_pass: true })
    .select(COLS)
    .single();
  if (error || !data) return error?.code === "23505" ? "taken" : "failed";
  const user = userOf(data as Row);
  note("callhelper.user_added", { org: orgId, user: user.id, role: user.role });
  return { user, password };
}

export async function setUserRole(orgId: string, id: string, role: CabinetRole): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { data } = await db.from("callhelper_users").update({ role }).eq("org_id", orgId).eq("id", id).select("id");
  if (data?.length) note("callhelper.user_changed", { org: orgId, user: id, role });
  return Boolean(data?.length);
}

/** Выключили — все его сессии закрыты сразу. */
export async function setUserActive(orgId: string, id: string, active: boolean): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { data } = await db.from("callhelper_users").update({ active }).eq("org_id", orgId).eq("id", id).select("id");
  if (!data?.length) return false;
  if (!active) await db.from("callhelper_sessions").delete().eq("user_id", id);
  note("callhelper.user_changed", { org: orgId, user: id, active });
  return true;
}

/** Новый временный пароль: показывается один раз, сессии человека закрыты. */
export async function resetUserPassword(orgId: string, id: string): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const password = tempPassword();
  const { data } = await db.from("callhelper_users").update({ pass_hash: hashPassword(password), temp_pass: true }).eq("org_id", orgId).eq("id", id).select("id");
  if (!data?.length) return null;
  await db.from("callhelper_sessions").delete().eq("user_id", id);
  note("callhelper.user_changed", { org: orgId, user: id, password: "reset" });
  return password;
}

export async function checkUserPassword(userId: string, password: string): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { data } = await db.from("callhelper_users").select("pass_hash").eq("id", userId).maybeSingle();
  return verifyPassword(password, (data?.pass_hash as string | null) ?? null);
}

/** Человек сам меняет пароль: временный перестаёт быть временным. */
export async function setUserPassword(userId: string, password: string): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { error } = await db.from("callhelper_users").update({ pass_hash: hashPassword(password), temp_pass: false }).eq("id", userId);
  return !error;
}

export async function sessionUserById(id: string): Promise<(SessionUser & { orgId: string; active: boolean }) | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("callhelper_users").select("id, org_id, name, email, role, active, temp_pass").eq("id", id).maybeSingle();
  if (!data || !isCabinetRole(data.role)) return null;
  return { id: data.id, orgId: data.org_id, name: data.name, email: data.email, role: data.role, tempPass: data.temp_pass, active: data.active };
}
