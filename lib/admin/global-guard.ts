import { redirect } from "next/navigation";

import { currentStaff as current, requireStaff as signedIn, requireRole as byRole } from "@/lib/admin/guard";
import { isPolishTeam, type Role } from "@/lib/admin/roles";
import type { Staff } from "@/lib/admin/session";

export { requestIp, requireAdmin, requireSection } from "@/lib/admin/guard";

/**
 * Общие аккаунты, касса и другие сервисы пока обслуживают только УЗ/ГЕ.
 * Server Actions и маршруты проверяют это сами, даже при прямом вызове.
 */
function checkOffice(staff: Staff): Staff {
  if (isPolishTeam(staff)) redirect("/admin");
  return staff;
}

export async function requireStaff(): Promise<Staff> {
  return checkOffice(await signedIn());
}

export async function requireRole(...roles: Role[]): Promise<Staff> {
  return checkOffice(await byRole(...roles));
}

export async function currentStaff(): Promise<Staff | null> {
  const staff = await current();
  return staff && !isPolishTeam(staff) ? staff : null;
}
