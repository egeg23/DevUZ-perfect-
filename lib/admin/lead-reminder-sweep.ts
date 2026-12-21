import { record } from "@/lib/admin/audit";
import { wants } from "@/lib/admin/notify-prefs";
import { withOffice, type Office } from "@/lib/admin/office-context";
import { officeMessageWindow } from "@/lib/admin/office-time";
import { DELIVERY_GIVE_UP } from "@/lib/admin/ownership";
import { esc, sendWithButtons, telegramReachable } from "@/lib/qualify/telegram";
import type { serviceClient } from "@/lib/supabase";

type Database = NonNullable<ReturnType<typeof serviceClient>>;
type Scope = Exclude<Office, "all">;

// По пачке на офис, чтобы недоступные адресаты не вытесняли соседнюю очередь.
const BATCH = 25;

export async function runLeadReminders(
  db: Database,
  clock = () => new Date(),
  report?: (office: Scope, status: "ok" | "partial" | "offline" | "unreadable") => void,
) {
  const result = { sent: 0, skipped: 0, failed: 0, queued: 0, errors: [] as string[] };
  for (const office of ["uz_ge", "pl"] as const) {
    if (!officeMessageWindow(clock(), office)) continue;
    try {
      const part = await withOffice(office, () => deliver(db, office, clock));
      result.sent += part.sent;
      result.skipped += part.skipped;
      result.failed += part.failed;
      result.queued += part.queued;
      if (part.errors) result.errors.push(office);
      report?.(office, part.offline ? "offline" : part.errors || part.failed ? "partial" : "ok");
    } catch (error) {
      report?.(office, "unreadable");
      console.error("reminders:", office, error);
      result.errors.push(office);
    }
  }
  return result;
}

async function deliver(db: Database, office: Scope, clock: () => Date) {
  const now = clock().toISOString();
  const { data, error } = await db
    .from("lead_reminders")
    .select("id, lead_id, staff_id, due_at, note, kind, attempts")
    .lte("due_at", now)
    .is("sent_at", null)
    .is("done_at", null)
    .is("cancelled_at", null)
    .lt("attempts", DELIVERY_GIVE_UP)
    .order("due_at", { ascending: true })
    .limit(BATCH);

  if (error) throw error;

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  let errors = 0;
  let offline = false;

  for (const reminder of data ?? []) {
    const mark = async (patch: Record<string, unknown>) => {
      // Не перезаписываем срок, если сотрудник уже нажал «+2 часа».
      const result = await db.from("lead_reminders").update(patch)
        .eq("id", reminder.id).eq("due_at", reminder.due_at)
        .is("done_at", null).is("cancelled_at", null).is("sent_at", null);
      if (result.error) errors += 1;
    };
    const [staff, lead] = await Promise.all([
      db
        .from("staff")
        .select("role, office, telegram_user_id, is_active, notify_off")
        .eq("id", reminder.staff_id as string)
        .maybeSingle(),
      db
        .from("leads")
        .select("office, request_no, company, contact_name, assigned_staff_id")
        .eq("id", reminder.lead_id as string)
        .maybeSingle(),
    ]);

    // Сбой чтения не должен отменять действующее напоминание.
    if (staff.error || lead.error) {
      errors += 1;
      continue;
    }
    const owner = staff.data?.role === "admin" && staff.data.office === "all";
    const local = staff.data?.office === office && ["head", "manager"].includes(staff.data.role);
    // Сотрудник отключён — напоминание гасим, а не копим: слать в личку
    // человеку, у которого уже нет доступа к панели, незачем.
    if (!staff.data?.is_active || (!owner && !local) || lead.data?.office !== office ||
        (staff.data.role === "manager" && lead.data.assigned_staff_id !== reminder.staff_id)) {
      await mark({ cancelled_at: now });
      skipped += 1;
      continue;
    }

    // Галочка «Напоминания по лидам» снята: напоминание считаем отданным —
    // оно видно в карточке лида, — но в личку не шлём. Не копим: иначе
    // включённая обратно галочка обрушила бы на человека всё накопленное.
    if (!wants(staff.data.notify_off as string[] | null, "reminders")) {
      await mark({ sent_at: clock().toISOString() });
      skipped += 1;
      continue;
    }

    // Владелец получает общие уведомления по Ташкенту. Не расходуем попытки ночью.
    const at = clock();
    if (!officeMessageWindow(at, office)) break;
    if (owner && !officeMessageWindow(at, "all")) continue;
    const chat = Number(staff.data.telegram_user_id);
    if (!Number.isSafeInteger(chat) || chat <= 0) {
      errors += 1;
      continue;
    }

    const who =
      (lead.data?.company as string | null) ||
      (lead.data?.contact_name as string | null) ||
      "без названия";
    const number = (lead.data?.request_no as string | null) ?? String(reminder.lead_id).slice(0, 8);

    // Кнопки прямо под напоминанием: разбирать его человек должен там, где
    // он его читает. «Открой панель, найди лид, отметь готово» — три
    // действия вместо одного, и после третьего раза их перестают делать.
    const ok = await sendWithButtons(
      chat,
      [
        "<b>Напоминание по лиду</b>",
        "",
        `<b>${esc(number)}</b> — ${esc(who)}`,
        reminder.note ? esc(String(reminder.note)) : "",
      ]
        .filter(Boolean)
        .join("\n"),
      [
        // «Открыть» — вход в карточку, а не просто ссылка: напоминание
        // читают с телефона, а браузер внутри Telegram держит свои куки
        // отдельно, и обычная ссылка каждый раз приводила на вход.
        { text: "Открыть", panel: `/admin/leads/${reminder.lead_id}` },
        { text: "+2 часа", callback_data: `rem:snooze:${reminder.id}` },
        { text: "Готово", callback_data: `rem:done:${reminder.id}` },
      ],
    );

    // Пометка «отправлено» ставится только после успеха. Иначе первый же
    // сбой Telegram молча съедал бы напоминание навсегда.
    if (!ok) {
      // До Telegram нет дороги вообще — напоминание не виновато, и попытку
      // ему не засчитываем: 26 сентября так были брошены два напоминания
      // после пяти проходов, пока сервер сутки не видел Telegram. Остальным
      // в этом проходе не дойти тем более.
      if (!(await telegramReachable())) {
        offline = true;
        failed += 1;
        break;
      }
      await mark({
        attempts: ((reminder.attempts as number | null) ?? 0) + 1,
        last_attempt_at: clock().toISOString(),
      });
      failed += 1;
      continue;
    }

    await mark({ sent_at: clock().toISOString() });

    await record("reminder.sent", {
      actorStaffId: reminder.staff_id as string,
      targetType: "lead",
      targetId: reminder.lead_id as string,
      meta: { kind: reminder.kind, due_at: reminder.due_at },
    });

    sent += 1;
  }

  return { sent, skipped, failed, errors, offline, queued: data?.length ?? 0 };
}
