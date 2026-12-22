/**
 * Лист ожидания DevUz CallHelper закрыт 22.12.2026 (владелец: «Убираем лист
 * ожидания и открываем регистрацию»): формы на сайте больше нет, новых строк не
 * будет. Уже собранные контакты (`stats_snapshots`, `callhelper-wait:<отпечаток>`)
 * остаются в разделе CallHelper, видит их только владелец. Здесь — чтение, без базы.
 */

export const WAIT_PREFIX = "callhelper-wait:";

export type WaitRow = {
  name: string;
  company: string;
  contact: string;
  /** Сколько операторов, 0 — не сказали. */
  operators: number;
  comment: string;
  at: string;
  first_at: string;
  times: number;
};

/** Разбор строки из базы: чужое и битое отбрасывается. */
export function readWait(payload: unknown): WaitRow | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.contact !== "string" || !p.contact) return null;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    name: s(p.name),
    company: s(p.company),
    contact: p.contact,
    operators: Number(p.operators) || 0,
    comment: s(p.comment),
    at: s(p.at),
    first_at: s(p.first_at) || s(p.at),
    times: Number(p.times) || 1,
  };
}

/** Новые сверху. */
export function sortWait(rows: WaitRow[]): WaitRow[] {
  return [...rows].sort((a, b) => b.at.localeCompare(a.at));
}
