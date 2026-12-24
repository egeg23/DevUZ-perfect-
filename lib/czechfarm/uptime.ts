import tls from "node:tls";

import { todayInTashkent } from "@/lib/admin/pulse";
import { messageWindow } from "@/lib/admin/tasks";
import { directDispatcher } from "@/lib/egress.mjs";
import { sendMessage } from "@/lib/qualify/telegram";
import { serviceClient } from "@/lib/supabase";

/**
 * Проверка сайта CZECHFARM каждые 5 минут (свип) — обещание допсоглашения о
 * поддержке: сайт, панель и бот открываются, копия делается каждый день,
 * обращения доходят, сертификат и домен не кончаются. Владелец, 24.12.2026.
 *
 * Сайт стоит на сервере компании, поэтому смотрим снаружи; что внутри — словами
 * «ok / error» из его /api/health (scripts/protos/chechfarm/app/lib/care.mjs).
 * Беда — со второй проверки подряд, строка владельцу одна на беду и одна, когда
 * прошло. Ночью (21:00–08:00) молчим: что было ночью — утром одной строкой.
 */
export const UPTIME_KEY = "czechfarm-uptime";
const SITE = "https://czechfarm.org";
const HOST = "czechfarm.org";
const RDAP = `https://rdap.publicinterestregistry.org/rdap/domain/${HOST}`;
/** Не наша ли сеть лежит: этот адрес отвечает всегда. */
const CONTROL = "https://www.google.com/generate_204";
const DAY = 86_400_000;
export const FAILS_TO_TELL = 2;
export const CERT_DAYS = 10;
export const DOMAIN_DAYS = 30;
export const BACKUP_MAX_MS = 2 * DAY;

export const ISSUES = {
  site: "сайт не открывается",
  admin: "панель не открывается",
  bot: "Telegram-бот не получает сообщения",
  backup: "нет свежей резервной копии",
  crm: "обращения не доходят в CRM",
  disk: "на сервере меньше 1 ГБ места",
  cert: "кончается сертификат HTTPS",
  domain: "кончается оплата домена",
} as const;
export type Issue = keyof typeof ISSUES;

type Open = { since: string; fails: number; told: boolean };
export type Outage = { issue: Issue; from: string; to: string };
export type UptimeState = {
  open: Partial<Record<Issue, Open>>;
  /** Прошло ночью, о чём ещё не сказали. */
  night: Outage[];
  /** Для ежемесячного отчёта клиенту. */
  log: Outage[];
  checkedAt?: string;
  domainUntil?: string;
  domainAt?: string;
  certUntil?: string;
  /** Последний ответ /api/health. */
  health?: Health;
  /** Счёт по дням Ташкента для недельной сводки (care.ts), последние KEEP_DAYS. */
  days?: Record<string, DayCount>;
};
/** Проверок, из них сайт не открылся, и есть ли копия этого дня. */
export type DayCount = { checks: number; down: number; backup?: boolean };
export const KEEP_DAYS = 40;
export const emptyState = (): UptimeState => ({ open: {}, night: [], log: [] });

export type Health = { ok?: boolean; backup?: string | null; bot?: string; crm?: string; disk?: string };

/** Что не так по ответу /api/health. Старая версия без этих полей — не беда. */
export function healthIssues(h: Health, now: Date): Issue[] {
  const out: Issue[] = [];
  if (h.bot === "error") out.push("bot");
  if (h.crm === "error") out.push("crm");
  if (h.disk === "low") out.push("disk");
  // Копия — днём по Ташкенту: конец этого дня и ещё сутки.
  if (h.backup !== undefined) {
    const made = h.backup ? Date.parse(`${h.backup}T00:00:00+05:00`) : NaN;
    if (!(now.getTime() - made < BACKUP_MAX_MS)) out.push("backup");
  }
  return out;
}

const clock = (iso: string) =>
  new Date(iso).toLocaleString("ru-RU", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Один шаг: что нашли сейчас → новое состояние и строки владельцу. Без сети и базы. */
export function step(prev: UptimeState, found: readonly Issue[], now: Date, mayTell: boolean): { state: UptimeState; lines: string[] } {
  const at = now.toISOString();
  const state: UptimeState = { ...prev, open: {}, night: [...prev.night], log: [...prev.log], checkedAt: at };
  const lines: string[] = [];
  for (const issue of new Set(found)) {
    const was = prev.open[issue];
    const next: Open = was ? { ...was, fails: was.fails + 1 } : { since: at, fails: 1, told: false };
    if (!next.told && next.fails >= FAILS_TO_TELL && mayTell) {
      next.told = true;
      lines.push(`🔴 CZECHFARM: ${ISSUES[issue]}. С ${clock(next.since)}.`);
    }
    state.open[issue] = next;
  }
  for (const [key, was] of Object.entries(prev.open) as [Issue, Open][]) {
    if (state.open[key] || was.fails < FAILS_TO_TELL) continue;
    const outage = { issue: key, from: was.since, to: at };
    state.log = [...state.log, outage].slice(-200);
    if (was.told && mayTell) lines.push(`✅ CZECHFARM: снова в порядке (${ISSUES[key]}, ${clock(was.since)} – ${clock(at)}).`);
    else state.night.push(outage);
  }
  if (mayTell && state.night.length) {
    lines.push(
      ["🌙 CZECHFARM, пока бот молчал (сейчас в порядке):", ...state.night.slice(-10).map((o) => `• ${ISSUES[o.issue]}: ${clock(o.from)} – ${clock(o.to)}`)].join("\n"),
    );
    state.night = [];
  }
  return { state, lines };
}

/** Проверка — в счёт дня. Копия засчитана дню, когда сайт назвал её этим днём. */
export function countDay(days: Record<string, DayCount> = {}, found: readonly Issue[], health: Health | undefined, now: Date): Record<string, DayCount> {
  const day = todayInTashkent(now);
  const was = days[day] ?? { checks: 0, down: 0 };
  const next: DayCount = { ...was, checks: was.checks + 1, down: was.down + (found.includes("site") ? 1 : 0) };
  if (health?.backup !== undefined) next.backup = was.backup === true || health.backup === day;
  return Object.fromEntries(Object.entries({ ...days, [day]: next }).sort().slice(-KEEP_DAYS));
}

/* Напрямую, мимо прокси: упавший прокси — не упавший сайт. */
async function get(url: string): Promise<{ status: number; text: string } | null> {
  try {
    const dispatcher = directDispatcher() ?? undefined;
    const res = await fetch(url, {
      dispatcher,
      cache: "no-store",
      headers: { "user-agent": "DevUz-uptime" },
      signal: AbortSignal.timeout(15_000),
    } as RequestInit);
    return { status: res.status, text: await res.text() };
  } catch {
    return null;
  }
}

/** До какого числа сертификат; не узнали — null. */
function certUntil(): Promise<number | null> {
  return new Promise((resolve) => {
    const socket = tls.connect({ host: HOST, port: 443, servername: HOST, timeout: 10_000 }, () => {
      const until = Date.parse(socket.getPeerCertificate().valid_to);
      socket.end();
      resolve(Number.isFinite(until) ? until : null);
    });
    const fail = () => {
      socket.destroy();
      resolve(null);
    };
    socket.on("error", fail);
    socket.on("timeout", fail);
  });
}

type Seen = { found: Issue[]; facts: Pick<UptimeState, "domainUntil" | "domainAt" | "certUntil" | "health"> };

async function look(prev: UptimeState, now: Date): Promise<Seen | null> {
  const [home, admin, health, cert] = await Promise.all([get(`${SITE}/`), get(`${SITE}/admin`), get(`${SITE}/api/health`), certUntil()]);
  const found: Issue[] = [];
  if (home?.status !== 200 || !home.text.includes("CZECHFARM")) found.push("site");
  if (admin?.status !== 200) found.push("admin");
  if (!home && !admin && !health && !(await get(CONTROL))) return null;
  const facts: Seen["facts"] = {};
  try {
    const said = JSON.parse(health?.text ?? "{}") as Health;
    found.push(...healthIssues(said, now));
    if (said.ok) facts.health = said;
  } catch {
    /* вместо ответа страница ошибки: это уже «сайт не открывается» */
  }
  if (cert !== null) facts.certUntil = new Date(cert).toISOString();
  if (cert !== null && cert - now.getTime() < CERT_DAYS * DAY) found.push("cert");
  let domainUntil = prev.domainUntil;
  if (!prev.domainAt || now.getTime() - Date.parse(prev.domainAt) > DAY) {
    const answer = await get(RDAP);
    try {
      const events = (JSON.parse(answer?.text ?? "{}") as { events?: { eventAction: string; eventDate: string }[] }).events ?? [];
      domainUntil = events.find((e) => e.eventAction === "expiration")?.eventDate ?? domainUntil;
    } catch {
      /* реестр не ответил: остаётся прежняя дата */
    }
    Object.assign(facts, { domainUntil, domainAt: now.toISOString() });
  }
  if (domainUntil && Date.parse(domainUntil) - now.getTime() < DOMAIN_DAYS * DAY) found.push("domain");
  return { found, facts };
}

export async function checkCzechfarm(now: Date = new Date()): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const { data, error } = await db.from("stats_snapshots").select("payload").eq("key", UPTIME_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  const prev = { ...emptyState(), ...((data?.payload as Partial<UptimeState> | null) ?? {}) };
  const seen = await look(prev, now);
  if (!seen) return;
  const { state, lines } = step(prev, seen.found, now, messageWindow(now));
  // Сначала запись: повтор строки каждые 5 минут хуже потерянной.
  const { error: failed } = await db
    .from("stats_snapshots")
    .upsert({ key: UPTIME_KEY, payload: { ...state, ...seen.facts, days: countDay(prev.days, seen.found, seen.facts.health, now) }, computed_at: now.toISOString() }, { onConflict: "key" });
  if (failed) throw new Error(failed.message);
  if (!lines.length) return;
  const { data: owners } = await db.from("staff").select("telegram_user_id").eq("is_active", true).eq("role", "admin");
  for (const owner of owners ?? []) {
    const chat = Number(owner.telegram_user_id);
    if (chat) await sendMessage(chat, lines.join("\n\n"));
  }
}
