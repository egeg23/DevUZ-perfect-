import { PER_USD } from "@/content/company";
import { usageCostUsd, type UsageRow } from "@/lib/ai-staff/plans";
import { NICHES } from "@/lib/callhelper/niches";
import { CALLHELPER_FEES, CALLHELPER_WOW } from "@/lib/callhelper/tariffs";

/**
 * Статистика CallHelper для владельца (владелец, 01.12.2026: «Сделай для
 * меня админ аккаунт, со всей статистикой по этому направлению. Сколько
 * минут израсходовано, сколько мы потратили на Яндекс обработку голоса,
 * сколько заработано минус себестоимость и налог. Чистыми. Сколько активных
 * клиентов, прогресс обновления на глобальной раг по нишам»).
 *
 * Считает код по строкам базы, модели нет. Строки собирает
 * `owner-stats-store.ts`.
 */

/** Яндекс SpeechKit: 0,16 ₽ за каждые начатые 15 секунд звука в запросе или сессии. */
export const STT_RUB_PER_UNIT = 0.16;
export const STT_UNIT_SECONDS = 15;

/**
 * Удачных ответов своими словами, с которых ниша годится в общий опыт
 * (WOW). Порог сбора, не обещание клиенту: поменять — здесь.
 */
export const RAG_NICHE_TARGET = 50;

/** Сколько единиц Яндекса стоит кусок звука. */
export function sttUnits(seconds: number): number {
  return seconds > 0 ? Math.ceil(seconds / STT_UNIT_SECONDS) : 0;
}

/**
 * Оценка Яндекса по минутам звонков, пока счётчика не было: оба голоса
 * целиком, по 15 секунд. Верхняя граница: тишина на сервер не уходит.
 */
export function sttEstimateRub(callSeconds: number): number {
  return round2(((callSeconds * 2) / STT_UNIT_SECONDS) * STT_RUB_PER_UNIT);
}

export type SttDay = { day: string; units: number; seconds: number };
export type PaidRow = { amountRub: number; paidAt: string };
export type CallRowLite = { orgId: string; startedAt: string; seconds: number };
export type UsageLite = { orgId: string; month: string; seconds: number };
export type OrgLite = { id: string; name: string; plan: string; active: boolean; paidUntil: string | null };
export type ReplyLite = { orgId: string; niche: string | null; own: boolean; booked: boolean };
export type ModelLite = UsageRow & { at: string };

export type Money = {
  revenue: number;
  stt: number;
  /** Часть расхода Яндекса — оценкой по минутам (дни до счётчика). */
  sttEstimated: number;
  model: number;
  fees: number;
  net: number;
};

export type OwnerStats = {
  month: string;
  minutes: { month: number; total: number; calls30: number };
  money: { month: Money; total: Money };
  /** С какого дня Яндекс считается счётчиком, а не оценкой. */
  sttSince: string | null;
  clients: { total: number; paid: number; trial: number; wow: number; active7: number; active30: number; off: number };
  niches: Array<{ key: string; name: string; replies: number; own: number; good: number; orgs: number; share: number }>;
  /** Компании и их минуты к порогу WOW (5 000 минут). */
  toWow: Array<{ name: string; minutes: number; share: number }>;
  /** Модели строк больше, чем прочитали: деньги модели — нижняя граница. */
  modelCapped: boolean;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function money(revenue: number, sttMeasured: number, sttEstimated: number, modelUsd: number): Money {
  const stt = round2(sttMeasured + sttEstimated);
  const model = round2(modelUsd * PER_USD.rub);
  const fees = round2(revenue * CALLHELPER_FEES);
  return { revenue: round2(revenue), stt, sttEstimated: round2(sttEstimated), model, fees, net: round2(revenue - stt - model - fees) };
}

/** День по Москве из ISO-времени: так считает месяц `usageMonth`. */
function moscowDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function ownerStats(input: {
  now: Date;
  month: string;
  orgs: OrgLite[];
  usage: UsageLite[];
  calls: CallRowLite[];
  paid: PaidRow[];
  stt: SttDay[];
  model: ModelLite[];
  modelCapped: boolean;
  replies: ReplyLite[];
}): OwnerStats {
  const { now, month } = input;
  const nowMs = now.getTime();
  const inMonth = (iso: string) => moscowDay(iso).slice(0, 7) === month;

  const totalSeconds = input.usage.reduce((s, u) => s + u.seconds, 0);
  const monthSeconds = input.usage.filter((u) => u.month === month).reduce((s, u) => s + u.seconds, 0);

  // Яндекс: дни со счётчиком — счётчиком, звонки до первого дня счётчика — оценкой.
  const sttSince = input.stt.map((d) => d.day).sort()[0] ?? null;
  const measured = (filter: (d: SttDay) => boolean) =>
    input.stt.filter(filter).reduce((s, d) => s + d.units, 0) * STT_RUB_PER_UNIT;
  const beforeCounter = (c: CallRowLite) => !sttSince || moscowDay(c.startedAt) < sttSince;
  const estimated = (filter: (c: CallRowLite) => boolean) =>
    sttEstimateRub(input.calls.filter((c) => beforeCounter(c) && filter(c)).reduce((s, c) => s + c.seconds, 0));

  const revenue = (filter: (p: PaidRow) => boolean) => input.paid.filter(filter).reduce((s, p) => s + p.amountRub, 0);
  const modelUsd = (filter: (m: ModelLite) => boolean) => usageCostUsd(input.model.filter(filter));

  const monthMoney = money(
    revenue((p) => inMonth(p.paidAt)),
    measured((d) => d.day.slice(0, 7) === month),
    estimated((c) => inMonth(c.startedAt)),
    modelUsd((m) => inMonth(m.at)),
  );
  const totalMoney = money(revenue(() => true), measured(() => true), estimated(() => true), modelUsd(() => true));

  const since = (days: number) => nowMs - days * 86_400_000;
  const activeIn = (days: number) =>
    new Set(input.calls.filter((c) => new Date(c.startedAt).getTime() >= since(days)).map((c) => c.orgId)).size;
  const live = input.orgs.filter((o) => o.active);
  const paidNow = live.filter((o) => o.plan !== "trial" && o.paidUntil && new Date(o.paidUntil).getTime() >= nowMs);

  const niches = NICHES.map((n) => {
    const rows = input.replies.filter((r) => r.niche === n.key);
    const good = rows.filter((r) => r.own && r.booked).length;
    return {
      key: n.key,
      name: n.name,
      replies: rows.length,
      own: rows.filter((r) => r.own).length,
      good,
      orgs: new Set(rows.map((r) => r.orgId)).size,
      share: Math.min(1, good / RAG_NICHE_TARGET),
    };
  }).sort((a, b) => b.good - a.good || b.replies - a.replies || a.name.localeCompare(b.name, "ru"));

  const perOrg = new Map<string, number>();
  for (const u of input.usage) perOrg.set(u.orgId, (perOrg.get(u.orgId) ?? 0) + u.seconds);
  const toWow = input.orgs
    .map((o) => {
      const minutes = Math.floor((perOrg.get(o.id) ?? 0) / 60);
      return { name: o.name, minutes, share: Math.min(1, minutes / CALLHELPER_WOW.afterMinutes) };
    })
    .filter((o) => o.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 10);

  return {
    month,
    minutes: {
      month: Math.floor(monthSeconds / 60),
      total: Math.floor(totalSeconds / 60),
      calls30: input.calls.filter((c) => new Date(c.startedAt).getTime() >= since(30)).length,
    },
    money: { month: monthMoney, total: totalMoney },
    sttSince,
    clients: {
      total: input.orgs.length,
      paid: paidNow.length,
      trial: live.filter((o) => o.plan === "trial").length,
      wow: live.filter((o) => o.plan === "wow").length,
      active7: activeIn(7),
      active30: activeIn(30),
      off: input.orgs.length - live.length,
    },
    niches,
    toWow,
    modelCapped: input.modelCapped,
  };
}
