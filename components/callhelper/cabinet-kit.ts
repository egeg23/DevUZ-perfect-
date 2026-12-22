import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";
import { demoReply, isDemo } from "@/components/callhelper/cabinet-demo";
import type { OrgStats } from "@/lib/callhelper/stats";
import type { CabinetRole } from "@/lib/callhelper/roles";

/**
 * Общее для кабинета CallHelper: запросы к API v1 с кукой сессии (ключ в
 * браузере не хранится), типы ответов, стили и форматы чисел.
 */

export const API = "/api/callhelper/v1";

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code);
  }
}

/** Запрос кабинета: кука сессии уходит сама, ключа в браузере нет. */
export async function cabinetApi(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
  // Демо для презентаций: ответы из браузера, на сервер ничего не уходит.
  if (isDemo()) {
    const reply = demoReply(method, path);
    if (!reply) throw new ApiError("demo", 403);
    return reply;
  }
  const response = await fetch(path.startsWith("/api/") ? path : API + path, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new ApiError(String(json.error ?? "failed"), response.status);
  return json;
}

/**
 * Файл сценария на разбор (`POST /scripts/import`): тело запроса — сам файл,
 * имя — в адресе. В демо — ответ из браузера, на сервер ничего не уходит.
 */
export async function cabinetUpload(path: string, file: File): Promise<Record<string, unknown>> {
  if (isDemo()) {
    const reply = demoReply("POST", path);
    if (!reply) throw new ApiError("demo", 403);
    return reply;
  }
  const response = await fetch(`${API}${path}?name=${encodeURIComponent(file.name.slice(0, 200))}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new ApiError(String(json.error ?? (response.status === 413 ? "too_big" : "failed")), response.status);
  return json;
}

export type Form = { product: string; goal: string; stages: string; objections: string; must: string; banned: string; mode?: string; niche?: string; company?: string; site?: string; about?: string };
export type Script = { id: string; name: string; form: Form };
export type Summary = { seconds: number; stages: { name: string; done: boolean }[]; stagesDone: number; objections: string[]; banned: string[]; missingMust?: string[]; recordNotice: boolean; outcome?: "booked" | "callback" | "refused" | "voicemail" };
export type Call = { id: string; operator: string | null; external_id?: string | null; started_at: string; ended_at: string | null; seconds: number | null; summary: Summary | null; summary_locked?: boolean };
export type Billing = { box?: import("@/lib/callhelper/box").BoxStatus; on: boolean; plan: string; operators: number; paid_until: string | null; tariffs: { key: string; name: string; rub: number; minutes: number }[]; months: number[]; packs?: { key: string; minutes: number; rub: number }[]; packs_allowed?: boolean; party?: import("@/lib/callhelper/party").Party; methods?: import("@/lib/callhelper/billing").PayMethod[] };
export type Balance = {
  plan: string;
  operators: number;
  paid_until: string | null;
  access: string;
  minutes_included: number;
  minutes_used: number;
  minutes_left: number;
  hours_left: number | null;
  /** Минуты тарифа (или тестового пакета) и докупленных пакетов этого месяца. */
  minutes_tariff?: number;
  minutes_packs?: number;
  price_rub: number | null;
  /** До старшего тарифа: минуты компании за всё время. */
  wow?: { name: string; after: number; used: number; left: number; open: boolean } | null;
};
export type StatsReply = { stats: OrgStats; locked: boolean; balance: Balance; trial?: { open: number; shown: number; hidden: number } };
export type Account = { login: string | null; company: string; country?: string; inn: string | null; phone: string | null; owner_name: string | null; key_hint: string; via: "key" | "session"; role?: CabinetRole; name?: string; temp_password?: boolean };
export type Payment = {
  id: string;
  created_at: string;
  plan: string;
  operators: number;
  months: number;
  amount_rub: number;
  status: string;
  paid_until: string | null;
  pack_minutes?: number | null;
  /** Счёт юрлица: номер и ссылки на счёт и акт (акт — после оплаты). */
  invoice_number?: string | null;
  invoice_url?: string | null;
  act_url?: string | null;
};
export type Me = {
  org: { name: string; plan: keyof typeof T.access.plan; operators: number; paid_until: string | null };
  login: string | null;
  via: "key" | "session";
  limits: { scripts: number };
  /** Права входа (lib/callhelper/users.ts): нет — хозяин кабинета. */
  role?: CabinetRole;
  user?: { name: string; email: string };
  must_change_password?: boolean;
};

export type ErrorKey = keyof typeof T.errors;
export const errorKey = (code: string | undefined): ErrorKey => (code && code in T.errors ? (code as ErrorKey) : "failed");

export const field = "w-full rounded-xl border border-line bg-ink/60 px-4 py-3 text-[0.95rem] text-white placeholder:text-white/40 focus:border-green/60 focus:outline-none";
export const card = "rounded-2xl border border-line bg-surface/60 p-5";
export const h2 = "font-display text-[1.35rem] font-bold text-white";
export const ghost = "rounded-full border border-white/20 px-4 py-2 text-[0.86rem] font-semibold text-white hover:border-white/50 disabled:opacity-50";
export const cta = "box-cta rounded-full px-5 py-2.5 text-[0.9rem] font-semibold text-ink disabled:opacity-60";
export const label = "text-[0.78rem] uppercase tracking-[0.14em] text-white/45";

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
export const rubs = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;
export const num = (n: number) => n.toLocaleString("ru-RU");
export const day = (iso: string) => new Date(iso).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" });
export const when = (iso: string) => new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });
export const minutes = (s: number) => Math.round(s / 60);

/** Цвет оценки: зелёный от 80, жёлтый от 60, ниже — красный. */
export const scoreTone = (v: number | null) => (v === null ? "text-white/40" : v >= 80 ? "text-green" : v >= 60 ? "text-gold" : "text-[#ff9b8a]");

/** Номер счёта из адреса возврата Platega: `?pay=<uuid>` (из кабинета) или `?buy=<uuid>` (покупка без кабинета). */
export function returnFromUrl(name: "pay" | "buy"): string {
  try {
    const id = new URLSearchParams(window.location.search).get(name) ?? "";
    return /^[0-9a-f-]{36}$/i.test(id) ? id : "";
  } catch {
    return "";
  }
}
