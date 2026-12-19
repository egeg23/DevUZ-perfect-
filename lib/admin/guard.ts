import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { registerPanelOffice, staffOffice, withOffice } from "@/lib/admin/office-context";
import { opens, type Role } from "@/lib/admin/roles";
import { ipFromHeaders } from "@/lib/qualify/limiter";
import { SESSION_COOKIE, staffForSession, type Staff } from "@/lib/admin/session";

/**
 * Кто сейчас в панели, или null.
 *
 * Никаких «сотрудник по умолчанию» и никакого режима разработки, в котором
 * проверка отключается: такой режим однажды уезжает на боевой сервер, и
 * узнают об этом не по логам.
 */
const sessions = new WeakMap<object, { token: string; value: Promise<Staff | null> }>();

function verifiedStaff(jar: Awaited<ReturnType<typeof cookies>>, token: string) {
  const checked = sessions.get(jar);
  if (checked && checked.token === token) return checked.value;
  // Саму сессию ищем до выбора офиса. Только по проверенной сервером куке.
  const value = withOffice("all", () => staffForSession(token));
  sessions.set(jar, { token, value });
  return value;
}

async function requestOffice() {
  let jar: Awaited<ReturnType<typeof cookies>>;
  try {
    jar = await cookies();
  } catch (error) {
    // Фоновые вызовы вне запроса обслуживают исходный офис.
    if (error instanceof Error && /outside a request scope/.test(error.message)) return "uz_ge" as const;
    throw error;
  }
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return "uz_ge" as const;
  const staff = await verifiedStaff(jar, token);
  if (!staff) throw new Error("Inactive panel session");
  return staffOffice(staff);
}

registerPanelOffice(requestOffice);

export async function currentStaff(): Promise<Staff | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const staff = await verifiedStaff(jar, token);
  if (staff) staffOffice(staff);
  return staff;
}

/**
 * То же, но без сессии уводит на вход. Каждая страница панели начинается с
 * этого вызова — проверка в layout не годится: layout в Next кэшируется
 * отдельно от страницы и при переходах между разделами может не
 * выполниться повторно, то есть защита оказалась бы там, где её иногда нет.
 */
export async function requireStaff(): Promise<Staff> {
  const staff = await currentStaff();
  if (!staff) redirect("/admin/login");
  return staff;
}

/** Только для админа: раздел сотрудников, настройки, журнал. */
export async function requireAdmin(): Promise<Staff> {
  const staff = await requireStaff();
  if (staff.role !== "admin") redirect("/admin");
  return staff;
}

/** Любая из перечисленных ролей; остальных уводит на главную панели. */
export async function requireRole(...roles: Role[]): Promise<Staff> {
  const staff = await requireStaff();
  if (!roles.includes(staff.role)) redirect("/admin");
  return staff;
}

/**
 * Раздел панели: роль и галочки владельца (roles.ts, opens). Страница
 * каждого раздела начинается с этой проверки, а не с requireRole: иначе
 * галочка открыла бы пункт меню, а страница всё равно увела бы на главную.
 */
export async function requireSection(href: string): Promise<Staff> {
  const staff = await requireStaff();
  if (!opens(staff, href)) redirect("/admin");
  return staff;
}

/** IP текущего запроса — для журнала. */
export async function requestIp(): Promise<string> {
  return ipFromHeaders(await headers());
}
