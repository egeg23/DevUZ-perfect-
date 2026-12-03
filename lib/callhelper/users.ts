import { randomBytes } from "node:crypto";

import { normLogin } from "@/lib/callhelper/account";
import { isCabinetRole, type CabinetRole } from "@/lib/callhelper/roles";

/**
 * DevUz CallHelper — несколько входов в кабинет (владелец, 03.12.2026:
 * «Несколько входов в кабинет: руководителю, старшему смены и контролю
 * качества нужны свои входы с разными правами»).
 *
 * Правила без базы: роли, что каждой роли можно, временный пароль, разбор
 * формы. База — users-store.ts, таблица `callhelper_users` (миграция 0202).
 *
 * Хозяин кабинета — почта и пароль колл-центра (`callhelper_orgs.login`), как
 * было: его вход, сброс пароля через бота и покупка без кабинета не меняются.
 * Остальных заводит хозяин в «Настройках» → «Входы в кабинет».
 */

export {
  CABINET_ROLES,
  ROLE_NAMES,
  USERS_MAX,
  canEditScripts,
  canManageOperators,
  isCabinetRole,
  isOwner,
  roleAllows,
  tabsFor,
  type CabinetRole,
  type CabinetTab,
  type SessionUser,
  type StoredUser,
} from "@/lib/callhelper/roles";

/** Временный пароль: 12 знаков без похожих (0/O, 1/l), показывается один раз. */
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function tempPassword(): string {
  const bytes = randomBytes(24);
  let out = "";
  for (const b of bytes) {
    if (b >= 248) continue; // ровно делится: без перекоса к первым буквам
    out += ALPHABET[b % ALPHABET.length];
    if (out.length === 12) break;
  }
  return out.length === 12 ? out : tempPassword();
}

export type UserForm = { name: string; email: string; role: CabinetRole };
export type UserFormError = "bad_name" | "bad_login" | "bad_role";

export function parseUserForm(raw: unknown): { ok: true; form: UserForm } | { ok: false; error: UserFormError } {
  const body = (raw ?? {}) as Record<string, unknown>;
  const name = String(body.name ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  if (name.length < 2) return { ok: false, error: "bad_name" };
  const email = normLogin(body.email);
  if (!email) return { ok: false, error: "bad_login" };
  if (!isCabinetRole(body.role)) return { ok: false, error: "bad_role" };
  return { ok: true, form: { name, email, role: body.role } };
}
