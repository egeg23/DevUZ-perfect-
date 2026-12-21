/** Участие подтверждает владелец, активность проверяется перед каждым новым счётом. */
export const BOX_MIN_OPERATORS = 11;
export const BOX_MINUTES = 2_000;
export const BOX_PERCENT = 35;
export type BoxStatus = "none" | "eligible" | "paused" | "used" | "unavailable";

export function boxSeatRub(rub: number, status: BoxStatus): number {
  return status === "eligible" ? Math.round((rub * (100 - BOX_PERCENT)) / 100) : rub;
}
