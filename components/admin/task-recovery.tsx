import Link from "next/link";

import { recoverTaskAction } from "@/app/admin/tasks/actions";
import { SubmitButton } from "@/components/admin/submit-button";
import { tasksDict } from "@/content/admin-panel/tasks";
import { defineDict, pick } from "@/lib/admin/i18n";
import type { Staff } from "@/lib/admin/session";
import { taskRecovery } from "@/lib/admin/task-store";
import { byDue, formatDue, isOpen } from "@/lib/admin/tasks";

const recoveryDict = defineDict({
  title: { ru: "Открытые задачи под контролем владельца", uz: "Egasi nazoratidagi ochiq vazifalar", pl: "Otwarte zadania pod nadzorem właściciela" },
  mixed: { ru: "Между офисами · только просмотр", uz: "Ofislar o‘rtasida · faqat ko‘rish", pl: "Między biurami · tylko podgląd" },
  inactive: { ru: "Исполнитель отключён", uz: "Ijrochi faolsizlantirilgan", pl: "Konto wykonawcy jest nieaktywne" },
  choose: { ru: "Выберите исполнителя", uz: "Ijrochini tanlang", pl: "Wybierz wykonawcę" },
  assign: { ru: "Переназначить", uz: "Qayta tayinlash", pl: "Przypisz ponownie" },
  uz_ge: { ru: "Узбекистан и Грузия", uz: "O‘zbekiston va Gruziya", pl: "Uzbekistan i Gruzja" },
  pl: { ru: "Польша", uz: "Polsha", pl: "Polska" },
});

export async function TaskRecovery({ staff }: { staff: Staff }) {
  if (staff.role !== "admin" || staff.office !== "all") return null;
  const data = await taskRecovery(staff);
  const t = pick(tasksDict, staff.panel_locale);
  const r = pick(recoveryDict, staff.panel_locale);
  if (!data) return <p role="status" className="text-sm text-gold">{r.title} · {t.offline}</p>;

  const people = new Map(data.people.map((person) => [person.id, person]));
  const open = data.tasks.filter((task) => isOpen(task.status)).sort(byDue);
  const inactive = open.filter((task) =>
    (task.office === "pl" || task.office === "uz_ge") && people.get(task.assignee_id)?.is_active === false,
  );
  const mixed = open.filter((task) => task.office === "private");
  if (!inactive.length && !mixed.length) return null;

  return (
    <section id="task-recovery" className="scroll-mt-28 space-y-3">
      <h2 className="text-lg font-semibold">{r.title} · {inactive.length + mixed.length}</h2>
      {[{ title: r.inactive, tasks: inactive }, { title: r.mixed, tasks: mixed }].map(({ title, tasks }) =>
        tasks.length ? (
          <details key={title} className="rounded-xl border border-line bg-surface px-4">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-green">
              {title} · {tasks.length}
            </summary>
            <ul className="divide-y divide-line border-t border-line">
              {tasks.map((task) => (
                <li key={task.id} className="grid gap-3 py-3 [overflow-wrap:anywhere] md:flex md:items-center md:justify-between">
                  <div className="min-w-0">
                    <Link href={`/admin/tasks/${task.id}`} className="text-sm font-medium underline underline-offset-4 hover:text-green">
                      {task.title}
                    </Link>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      {task.office === "pl" || task.office === "uz_ge" ? r[task.office] + " · " : null}
                      {t.from(people.get(task.creator_id)?.display_name ?? "—")} · {t.to(people.get(task.assignee_id)?.display_name ?? "—")}
                      {" · "}{task.due_at ? t.due(formatDue(task.due_at)) : t.noDue}
                    </p>
                  </div>
                  {task.office === "pl" || task.office === "uz_ge" ? (
                    <form action={recoverTaskAction} className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] md:w-96 md:shrink-0">
                      <input type="hidden" name="task" value={task.id} />
                      <input type="hidden" name="previous" value={task.assignee_id} />
                      <input type="hidden" name="version" value={task.updated_at} />
                      <select name="assignee" required defaultValue="" aria-label={`${r.choose} · ${task.title}`}
                        className="min-h-11 w-full min-w-0 rounded-lg border border-line bg-ink px-2 text-sm text-text">
                        <option value="" disabled>{r.choose}</option>
                        <option value={staff.id}>{t.self(staff.display_name)}</option>
                        {data.people.filter((p) => p.is_active && p.office === task.office && p.id !== staff.id).map((p) => (
                          <option key={p.id} value={p.id}>{p.display_name}</option>
                        ))}
                      </select>
                      <SubmitButton base="min-h-11 rounded-lg px-3 text-sm" pendingLabel={r.assign}>{r.assign}</SubmitButton>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null,
      )}
    </section>
  );
}
