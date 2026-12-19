import { AsyncLocalStorage } from "node:async_hooks";

export type Office = "uz_ge" | "pl" | "all";

// Один контекст на запрос/задачу, включая раздельные серверные чанки Next.
// В globalThis нет самого сотрудника, выбранного офиса или куки.
type Context = {
  explicit: AsyncLocalStorage<Office>;
  panel?: () => Promise<Office>;
};
const host = globalThis as typeof globalThis & { devuzOfficeContext?: Context };
const ctx: Context = host.devuzOfficeContext ??= { explicit: new AsyncLocalStorage<Office>() };

export function withOffice<T>(office: Office, work: () => T): T {
  return ctx.explicit.run(office, work);
}

export function explicitOffice(): Office | undefined {
  return ctx.explicit.getStore();
}

export function registerPanelOffice(resolve: () => Promise<Office>): void {
  ctx.panel = resolve;
}

// Существующий скаут и фоновые источники обслуживают UZ и GE.
// Для другого офиса свип запускает withOffice отдельно.
export async function currentOffice(): Promise<Office> {
  return explicitOffice() ?? ctx.panel?.() ?? "uz_ge";
}

export function hasOfficeContext(): boolean {
  return Boolean(ctx.panel || explicitOffice());
}

export function staffOffice(staff: { role: string; office?: string | null }): Office {
  if (staff.role === "admin" && staff.office === "all") return "all";
  if (staff.role !== "admin" && (staff.office === "pl" || staff.office === "uz_ge")) return staff.office;
  throw new Error("Missing staff office");
}
