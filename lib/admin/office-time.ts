import type { Office } from "@/lib/admin/office-context";

function clock(timeZone: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  });
}

const warsaw = clock("Europe/Warsaw");
const tashkent = clock("Asia/Tashkent");

function local(date: Date, office: Office) {
  const parts = (office === "pl" ? warsaw : tashkent).formatToParts(date);
  const part = (key: string) => parts.find((p) => p.type === key)!.value;
  return { day: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) };
}

export function officeDay(date: Date, office: Office): string {
  return local(date, office).day;
}

export function officeHour(date: Date, office: Office): number {
  return local(date, office).hour;
}

export function officeMessageWindow(date: Date, office: Office): boolean {
  const hour = officeHour(date, office);
  return hour >= 8 && hour < 21;
}

export function officeWorkingHours(date: Date, office: Office): boolean {
  const { day, hour } = local(date, office);
  const weekday = new Date(day).getUTCDay();
  return weekday >= 1 && weekday <= 5 && hour >= 8 && hour < 18;
}

// Оба офиса восточнее UTC. В Варшаве перевод часов происходит уже после
// 00:00 UTC, поэтому в эту минуту действует ещё смещение местной полуночи.
export function officeMidnight(day: string, office: Office): Date {
  const utc = new Date(`${day}T00:00:00Z`);
  return new Date(utc.getTime() - officeHour(utc, office) * 3600_000);
}
