/**
 * Права входов в кабинет CallHelper без зависимостей (их берёт и браузер
 * кабинета): роли, адреса API каждой роли, вкладки. Временный пароль и база —
 * users.ts и users-store.ts.
 */

export const CABINET_ROLES = ["owner", "supervisor", "qa"] as const;
export type CabinetRole = (typeof CABINET_ROLES)[number];
export const isCabinetRole = (v: unknown): v is CabinetRole => typeof v === "string" && (CABINET_ROLES as readonly string[]).includes(v);

export const ROLE_NAMES: Record<CabinetRole, string> = {
  owner: "Руководитель",
  supervisor: "Старший смены",
  qa: "Контроль качества",
};

/** Входов на колл-центр, кроме хозяина. */
export const USERS_MAX = 50;

/** Вход из «Входов в кабинет», как его видит хозяин. */
export type StoredUser = { id: string; name: string; email: string; role: CabinetRole; active: boolean; tempPass: boolean; createdAt: string; lastLoginAt: string | null };

/** Вход в сессии кабинета: `null` — хозяин кабинета (почта колл-центра). */
export type SessionUser = { id: string; name: string; email: string; role: CabinetRole; tempPass: boolean };

/** Строки адреса API, которые открывает сессия старшего смены и контроля качества. Всё прочее — 403 «forbidden». */
const READ = [
  "GET me",
  "GET stats",
  "GET stats/:id",
  "GET account",
  "PUT account",
  "GET calls",
  "GET calls/:id",
  "GET export",
  "GET findings",
  "GET scripts",
  "GET scripts/:id",
  "GET templates",
  "GET templates/:id",
  "GET recordings",
  "GET recordings/:id",
];
const SUPERVISOR = [
  ...READ,
  "PUT scripts",
  "PUT scripts/:id",
  "DELETE scripts/:id",
  "POST scripts/:id",
  "POST findings/:id/apply",
  "GET operators",
  "POST operators",
  "POST operators/:id/key",
  "POST operators/:id/off",
  "POST operators/:id/on",
];
const ALLOWED: Record<Exclude<CabinetRole, "owner">, ReadonlySet<string>> = {
  supervisor: new Set(SUPERVISOR),
  qa: new Set(READ),
};

/**
 * Можно ли роли этот адрес API (`route` — как в handleApi: «GET stats/:id»).
 * Хозяину — всё; старшему смены — работа с командой и сценариями без денег,
 * ключа и входов; контролю качества — только смотреть.
 */
export function roleAllows(role: CabinetRole, route: string): boolean {
  if (role === "owner") return true;
  return ALLOWED[role].has(route);
}

/** Вкладки кабинета по роли (порядок — как в CALLHELPER_CABINET.tabs). */
export type CabinetTab = "overview" | "team" | "findings" | "calls" | "scripts" | "billing" | "settings";
const TABS: Record<CabinetRole, readonly CabinetTab[]> = {
  owner: ["overview", "team", "findings", "calls", "scripts", "billing", "settings"],
  supervisor: ["overview", "team", "findings", "calls", "scripts", "settings"],
  qa: ["overview", "team", "findings", "calls", "settings"],
};
export const tabsFor = (role: CabinetRole | undefined): readonly CabinetTab[] => TABS[role ?? "owner"];

/** Что можно роли в самом кабинете: показ кнопок, проверка всё равно на сервере. */
export const canEditScripts = (role: CabinetRole | undefined) => (role ?? "owner") !== "qa";
export const canManageOperators = (role: CabinetRole | undefined) => (role ?? "owner") !== "qa";
export const isOwner = (role: CabinetRole | undefined) => (role ?? "owner") === "owner";
