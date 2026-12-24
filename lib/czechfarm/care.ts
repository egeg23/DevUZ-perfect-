import { todayInTashkent, tashkentDate } from "@/lib/admin/pulse";
import { tashkentHour } from "@/lib/admin/portion";
import { createTasks } from "@/lib/admin/task-store";
import type { Staff } from "@/lib/admin/session";
import { ISSUES, UPTIME_KEY, emptyState, type Outage, type UptimeState } from "@/lib/czechfarm/uptime";
import { sendMessage } from "@/lib/qualify/telegram";
import { CARE_PREFIX } from "@/lib/scout/saved-outbox";
import { serviceClient } from "@/lib/supabase";
import { siteUrl } from "@/lib/seo";

/**
 * Постоянное обслуживание CZECHFARM — уведомлениями. Владелец, 24.12.2026:
 * «Задачи постоянного обслуживания выведи в автоматические уведомления для
 * меня или через скаута в нашей группе с ними пишем».
 *
 * По понедельникам — сводка недели по проверкам сайта (uptime.ts) владельцу
 * ботом. В первый рабочий день месяца — то, что делает человек (отчёт и акт,
 * обновления, индексация), задачами в панели со сроком: о сроке и просрочке
 * бот напоминает сам, как о любой задаче.
 *
 * В группу с клиентом сводку шлёт скаут, и только если владелец это включил:
 * строка CARE_KEY `{ "group": "<номер чата>" }`. Есть незакрытая беда — в
 * группу не уходит, об этом пишет человек. Модели нет.
 */
export const CARE_KEY = "czechfarm-care";
/** Поддержка по допсоглашению: первый и последний месяц. */
export const CARE_FROM = "2027-01";
export const CARE_TO = "2027-12";
export const CARE_HOURS = [10, 20] as const;

const DAY = 86_400_000;
const MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
const MONTHS_OF = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const human = (day: string) => `${Number(day.slice(8))} ${MONTHS_OF[Number(day.slice(5, 7)) - 1]}`;
const moment = (iso: string) => {
  const local = new Date(Date.parse(iso) + 5 * 3_600_000).toISOString();
  return `${human(local.slice(0, 10))} ${local.slice(11, 16)}`;
};
const num = (n: number) => n.toLocaleString("ru-RU").replace(/\s/g, " ");

export type Week = {
  from: string;
  to: string;
  checks: number;
  down: number;
  /** Дней, о копии которых сайт сообщал, и дней с копией. */
  backupDays: number;
  backups: number;
  outages: Outage[];
  open: (keyof typeof ISSUES)[];
};

/** Прошлая неделя с понедельника по воскресенье. Проверок не было — null. */
export function weekOf(state: UptimeState, monday: string): Week | null {
  const from = shift(monday, -7);
  const to = shift(monday, -1);
  const days = Object.entries(state.days ?? {}).filter(([day]) => day >= from && day <= to).map(([, d]) => d);
  const checks = days.reduce((n, d) => n + d.checks, 0);
  if (!checks) return null;
  const start = Date.parse(`${from}T00:00:00+05:00`);
  const end = Date.parse(`${monday}T00:00:00+05:00`);
  const known = days.filter((d) => d.backup !== undefined);
  return {
    from,
    to,
    checks,
    down: days.reduce((n, d) => n + d.down, 0),
    backupDays: known.length,
    backups: known.filter((d) => d.backup).length,
    outages: state.log.filter((o) => Date.parse(o.to) >= start && Date.parse(o.from) < end),
    open: (Object.keys(state.open) as Week["open"]).filter((k) => (state.open[k]?.fails ?? 0) > 1),
  };
}

/** Общие строки: что проверено за неделю. */
function facts(w: Week, state: UptimeState): string[] {
  const h = state.health ?? {};
  const had = (...keys: Week["open"]) => w.open.some((k) => keys.includes(k)) || w.outages.some((o) => keys.includes(o.issue));
  const lines = [`${had("site", "admin") ? "⚠️" : "✅"} Сайт открылся в ${num(w.checks - w.down)} проверках из ${num(w.checks)}`];
  if (w.backupDays) lines.push(`${w.backups < w.backupDays ? "⚠️" : "✅"} Резервные копии: ${w.backups} из ${w.backupDays} дней`);
  if (!had("bot") && h.bot === "ok") lines.push("✅ Telegram-бот принимает сообщения");
  if (!had("crm") && h.crm === "ok") lines.push("✅ Обращения с сайта доходят");
  if (!had("disk") && h.disk === "ok") lines.push("✅ Места на сервере хватает");
  return lines;
}

/** «с 4 по 10 января», на стыке месяцев «с 28 декабря по 3 января». */
const range = (w: Week) => `с ${w.from.slice(0, 7) === w.to.slice(0, 7) ? Number(w.from.slice(8)) : human(w.from)} по ${human(w.to)}`;
const outageLine = (o: Outage) => `${ISSUES[o.issue]}, с ${moment(o.from)} до ${moment(o.to)}`;

/** Сводка владельцу. */
export function ownerWeek(w: Week, state: UptimeState, group: "sent" | "off" | "held"): string {
  const lines = [`🛠 CZECHFARM: обслуживание за неделю, ${range(w)}`, "", ...facts(w, state)];
  if (state.certUntil) lines.push(`🔒 Сертификат HTTPS до ${human(todayInTashkent(new Date(state.certUntil)))}, продлевается сам`);
  if (state.domainUntil) lines.push(`🌐 Домен оплачен до ${human(state.domainUntil.slice(0, 10))} ${state.domainUntil.slice(0, 4)} года`);
  lines.push("");
  if (w.outages.length) lines.push("Сбои:", ...w.outages.map((o) => `• ${outageLine(o)}`));
  else if (!w.open.length) lines.push("Сбоев не было.");
  if (w.open.length) lines.push("Сейчас не в порядке:", ...w.open.map((k) => `🔴 ${ISSUES[k]}`));
  if (group === "sent") lines.push("", "Сводка уйдёт и в группу с клиентом.");
  if (group === "held") lines.push("", "В группу сводку не отправляю: есть незакрытая проблема, клиенту лучше написать самим.");
  return lines.join("\n");
}

/** Та же неделя для группы с клиентом. Есть незакрытая беда — null. */
export function clientWeek(w: Week, state: UptimeState): string | null {
  if (w.open.length) return null;
  return [
    `Добрый день! Обслуживание czechfarm.org за неделю, ${range(w)}:`,
    "",
    ...facts(w, state),
    "",
    ...(w.outages.length ? ["Были сбои, сейчас всё работает:", ...w.outages.map((o) => `• ${outageLine(o)}`)] : ["Сбоев не было."]),
    "",
    "Нужны правки, новости или карточки препаратов? Напишите сюда.",
  ].join("\n");
}

export type CareTask = { title: string; body: string; due: Date };

/** Первый рабочий день месяца; 1 января — выходной. */
export function firstWorkday(month: string): string {
  let day = month.endsWith("-01") ? `${month}-02` : `${month}-01`;
  while ([0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay())) day = shift(day, 1);
  return day;
}

/** Что по допсоглашению делает человек в этом месяце. После последнего — только отчёт. */
export function monthTasks(month: string): CareTask[] {
  const name = MONTHS[Number(month.slice(5)) - 1];
  const before = MONTHS[(Number(month.slice(5)) + 10) % 12];
  const at = (day: number) => new Date(`${month}-${String(day).padStart(2, "0")}T18:00:00+05:00`);
  const out: CareTask[] = [];
  if (month > CARE_FROM) {
    out.push({
      title: `CZECHFARM: отчёт и акт за ${before}`,
      body: "Часы из 20, статьи из 3, единицы контента из 30, посещаемость, сбои, предложения. Отчёт и акт клиенту до 5-го числа.",
      due: at(5),
    });
  }
  if (month > CARE_TO) return out;
  out.push(
    { title: `CZECHFARM: счёт на 500 $ за ${name}`, body: "Оплата вперёд, до 5-го числа, в сумах по курсу ЦБ.", due: at(5) },
    { title: `CZECHFARM: план на ${name}`, body: "Согласовать с клиентом: темы 3 SEO-статей, 30 единиц контента, работы на 20 часов.", due: at(7) },
    { title: "CZECHFARM: обновления безопасности", body: "Обновления сервера и сайта, журналы ошибок, место на диске.", due: at(15) },
    { title: "CZECHFARM: сайт в Google и Яндексе", body: "Search Console и Вебмастер: карта сайта, ошибки индексации, новые страницы в поиске.", due: at(20) },
    { title: `CZECHFARM: что осталось по пакету за ${name}`, body: "Сверить статьи, контент и часы. На следующий месяц переходят до 5 часов, контент не переносится.", due: at(25) },
  );
  return out;
}

/** Строка владельцу о задачах месяца. */
export function monthText(month: string, tasks: readonly CareTask[]): string {
  return [
    `📋 CZECHFARM: задачи поддержки, ${MONTHS[Number(month.slice(5)) - 1]}`,
    "",
    ...tasks.map((t) => `• до ${human(todayInTashkent(t.due))}: ${t.title.replace("CZECHFARM: ", "")}`),
    "",
    `Поставил их вам задачами, о сроках напомню: ${siteUrl}/admin/tasks`,
  ].join("\n");
}

type Db = NonNullable<ReturnType<typeof serviceClient>>;

/** Один раз на ключ: кто вставил строку, тот и шлёт. */
async function claim(db: Db, key: string, now: Date): Promise<boolean> {
  const { data } = await db
    .from("stats_snapshots")
    .upsert({ key, payload: {}, computed_at: now.toISOString() }, { onConflict: "key", ignoreDuplicates: true })
    .select("key");
  return Boolean(data?.length);
}

export async function runCare(now: Date = new Date()): Promise<void> {
  const hour = tashkentHour(now);
  if (hour < CARE_HOURS[0] || hour >= CARE_HOURS[1]) return;
  const today = todayInTashkent(now);
  const month = today.slice(0, 7);
  const weekly = tashkentDate(now).weekday === 1;
  // После последнего месяца — ещё отчёт за него, на следующий месяц.
  const next = shift(`${CARE_TO}-28`, 5).slice(0, 7);
  const monthly = month >= CARE_FROM && month <= next && today === firstWorkday(month);
  if ((!weekly || month > next) && !monthly) return;

  const db = serviceClient();
  if (!db) return;
  const { data: owners } = await db.from("staff").select("*").eq("is_active", true).eq("role", "admin");
  const people = ((owners ?? []) as Staff[]).filter((o) => Number(o.telegram_user_id));
  if (!people.length) return;
  const tell = async (text: string) => {
    let sent = 0;
    for (const owner of people) if (await sendMessage(Number(owner.telegram_user_id), text)) sent += 1;
    return sent > 0;
  };

  if (weekly && month <= next) {
    const { data } = await db.from("stats_snapshots").select("key, payload").in("key", [UPTIME_KEY, CARE_KEY]);
    const payload = (key: string) => data?.find((r) => r.key === key)?.payload as Record<string, unknown> | undefined;
    const state = { ...emptyState(), ...(payload(UPTIME_KEY) as Partial<UptimeState> | undefined) };
    const week = weekOf(state, today);
    const key = `czechfarm-week:${today}`;
    if (week && (await claim(db, key, now))) {
      const chat = payload(CARE_KEY)?.group;
      const text = typeof chat === "string" && chat ? clientWeek(week, state) : null;
      const queued = text
        ? !(await db.from("stats_snapshots").insert({ key: `${CARE_PREFIX}${today}`, payload: { chat, items: [{ kind: "text", name: "week", text }] }, computed_at: now.toISOString() })).error
        : false;
      const ok = await tell(ownerWeek(week, state, queued ? "sent" : chat && week.open.length ? "held" : "off"));
      // Не дошло — следующий проход повторит; в группу второй раз не ставим.
      if (!ok && !queued) await db.from("stats_snapshots").delete().eq("key", key);
    }
  }

  if (monthly && (await claim(db, `czechfarm-month:${month}`, now))) {
    const tasks = monthTasks(month);
    const owner = people[0];
    for (const t of tasks) {
      const made = await createTasks(
        { ...t, assigneeIds: [owner.id], projectId: null, order: { mockup: false, leadId: null, prospectId: null, site: null } },
        owner,
        "sweep",
        now,
      );
      if (!made.ok) console.error("czechfarm, задача месяца не записалась:", made.reason);
    }
    await tell(monthText(month, tasks));
  }
}
