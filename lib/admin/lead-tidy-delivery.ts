import { tidySlot } from "@/lib/admin/lead-tidy";
import { todayInTashkent } from "@/lib/admin/pulse";

/** Время доставленного сообщения сравнивается по местному дню и окну напоминаний. */
export function sentInSlot(asked: string | null, now: Date): boolean {
  if (!asked) return false;
  const then = new Date(asked);
  return Number.isFinite(then.getTime()) && tidySlot(now) !== null &&
    todayInTashkent(then) === todayInTashkent(now) && tidySlot(then) === tidySlot(now);
}

/** Ошибка или усечённый ответ — это не доказательство отсутствия движения. */
export function requireFullRead(response: { data: readonly unknown[] | null; error: unknown; count: number | null }): void {
  if (response.error || !response.data || response.count !== response.data.length) {
    throw new Error("Получен неполный список действий по лидам");
  }
}
