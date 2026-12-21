import { wants } from "@/lib/admin/notify-prefs";
import { withOffice } from "@/lib/admin/office-context";
import { officeDay, officeHour, officeMessageWindow, officeMidnight } from "@/lib/admin/office-time";
import { REPORT_HOUR } from "@/lib/admin/portion";
import { EXTRA_REPORT_WINDOW_MS, FRIDAY_REPORT_HOUR, WEEK_REPORT_HOUR, WEEK_REPORT_LATEST_HOUR } from "@/lib/admin/staff-week";
import { sendMessage } from "@/lib/qualify/telegram";
import { siteUrl } from "@/lib/seo";
import { serviceClient } from "@/lib/supabase";

type Period = { key: string; from: string; to: string; title: string };

// Порции и журнал старой команды закрыты для PL. Считаем только события
// местных лидов и задач, без догадок о времени в панели или работе менеджера.
export function polandPeriods(now: Date): Period[] {
  const day = officeDay(now, "pl");
  const weekday = new Date(day).getUTCDay();
  if (weekday === 0 || weekday === 6 || !officeMessageWindow(now, "pl")) return [];
  const hour = officeHour(now, "pl");
  const periods: Period[] = [];
  const midnight = (back: number) => officeMidnight(
    new Date(Date.parse(day) - back * 86400_000).toISOString().slice(0, 10), "pl",
  );
  const today = midnight(0);
  if (weekday === 1 && hour >= WEEK_REPORT_HOUR && hour < WEEK_REPORT_LATEST_HOUR) {
    periods.push({ key: `staff-week:pl:${day}`, from: midnight(7).toISOString(), to: today.toISOString(), title: "За прошлую неделю" });
  }
  if (weekday === 5 && hour >= FRIDAY_REPORT_HOUR && hour < FRIDAY_REPORT_HOUR + EXTRA_REPORT_WINDOW_MS / 3600_000) {
    const cutoff = new Date(today.getTime() + FRIDAY_REPORT_HOUR * 3600_000);
    periods.push({ key: `staff-friday:pl:${day}`, from: midnight(4).toISOString(), to: cutoff.toISOString(), title: "С начала недели по пятницу, 16:00" });
  }
  if (hour >= REPORT_HOUR) {
    periods.push({ key: `staff-report:pl:${day}`, from: today.toISOString(), to: now.toISOString(), title: "Сегодня" });
  }
  return periods;
}

export async function sendPolandReports(now: Date): Promise<number> {
  const periods = polandPeriods(now);
  if (!periods.length) return 0;
  return withOffice("pl", async () => {
    const db = serviceClient();
    if (!db) return 0;
    const heads = await db.from("staff").select("id, office, role, telegram_user_id, notify_off")
      .eq("is_active", true).eq("role", "head");
    if (heads.error) throw heads.error;
    const readers = (heads.data ?? []).filter((r) =>
      r.office === "pl" && r.role === "head" && /^[1-9]\d*$/.test(String(r.telegram_user_id)) && wants(r.notify_off, "reports"),
    );
    let sent = 0;
    for (const period of periods) {
      if (!readers.length) break;
      const done = await db.from("team_news_sent").select("staff_id").eq("news_id", period.key);
      if (done.error) throw done.error;
      const due = readers.filter((r) => !done.data?.some((d) => d.staff_id === r.id));
      if (!due.length) continue;

      const count = { count: "exact", head: true } as const;
      const [incoming, finished, free, overdue] = await Promise.all([
        db.from("leads").select("id", count).gte("created_at", period.from).lt("created_at", period.to),
        db.from("staff_tasks").select("id", count).eq("status", "done").gte("closed_at", period.from).lt("closed_at", period.to),
        db.from("leads").select("id", count).eq("status", "new").is("assigned_staff_id", null),
        db.from("staff_tasks").select("id", count).in("status", ["new", "in_work"]).lte("due_at", now.toISOString()),
      ]);
      for (const result of [incoming, finished, free, overdue]) {
        if (result.error || result.count == null) throw result.error ?? new Error("Не получены данные отчёта PL");
      }
      const text = [
        "<b>Польша · " + officeDay(now, "pl") + "</b>",
        `${period.title}. Получено лидов — ${incoming.count}, выполнено задач — ${finished.count}.`,
        `Сейчас без ответственного — ${free.count}, просрочено задач — ${overdue.count}.`,
        free.count ? siteUrl + "/admin?owner=free" : "",
      ].filter(Boolean).join("\n");

      for (const reader of due) {
        const claim = await db.from("team_news_sent")
          .upsert({ news_id: period.key, staff_id: reader.id }, { onConflict: "news_id,staff_id", ignoreDuplicates: true })
          .select("staff_id");
        if (claim.error) throw claim.error;
        if (!claim.data?.length) continue;
        let ok = false;
        try {
          ok = await sendMessage(Number(reader.telegram_user_id), text);
          if (ok) sent += 1;
        } finally {
          if (!ok) {
            const undo = await db.from("team_news_sent").delete().eq("news_id", period.key).eq("staff_id", reader.id);
            if (undo.error) throw undo.error;
          }
        }
      }
    }
    return sent;
  });
}
