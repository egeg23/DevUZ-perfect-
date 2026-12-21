import Link from "next/link";

import { addProject } from "./actions";
import { AdminShell } from "@/components/admin/shell";
import { projectsListDict, stageLabel } from "@/content/admin-panel/projects";
import { money } from "@/lib/admin/finance";
import { requireSection } from "@/lib/admin/guard";
import { PANEL_INTL, pick, type PanelLocale } from "@/lib/admin/i18n";
import { loadPeople } from "@/lib/admin/ledger";
import { leadById } from "@/lib/admin/leads";
import { canReveal } from "@/lib/admin/ownership";
import { projectFlags, projectReview } from "@/lib/admin/project-review";
import { todayInTashkent } from "@/lib/admin/pulse";
import { opens } from "@/lib/admin/roles";
import { daysOnStage, listProjects, stageProgress } from "@/lib/admin/projects";

export const dynamic = "force-dynamic";

function shortDate(value: string | null, locale: PanelLocale): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(PANEL_INTL[locale], {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    timeZone: "Asia/Tashkent",
  }).format(new Date(value));
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ all?: string; r?: string; lead?: string }>;
}) {
  const staff = await requireSection("/admin/projects");
  const { all, r, lead: leadParam } = await searchParams;
  // «🏆 Выиграли» → «Завести проект»: форма заполнена из лида, ведущий —
  // тот, у кого лид (lib/admin/projects.ts, createProject).
  const requested = opens(staff, "/admin") && leadParam && /^[0-9a-f-]{36}$/i.test(leadParam) ? await leadById(leadParam) : null;
  const fromLead = requested && canReveal(requested, staff) ? requested : null;
  const locale = staff.panel_locale;
  const t = pick(projectsListDict, locale);

  const includeClosed = all === "1";
  const isAdmin = staff.role === "admin";
  const [projects, review, people] = await Promise.all([
    listProjects(includeClosed),
    projectReview(staff),
    // Ведущего при создании выбирает только владелец.
    isAdmin ? loadPeople() : Promise.resolve([]),
  ]);
  const leaders = people.filter((p) => p.is_active);
  const today = todayInTashkent(new Date());

  return (
    <AdminShell staff={staff}>
      <div className="flex flex-wrap items-baseline gap-4">
        <h1 className="text-lg font-semibold">{t.title}</h1>
        <Link
          href={includeClosed ? "/admin/projects" : "/admin/projects?all=1"}
          className="text-sm text-muted hover:text-text"
        >
          {includeClosed ? t.onlyActive : t.showClosed}
        </Link>
      </div>

      {r === "failed" ? (
        <p className="mt-4 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-gold">
          {t.createFailed}
        </p>
      ) : null}

      {review?.partial ? <p className="mt-4 text-sm text-gold">{t.partial}</p> : null}
      {review?.leads.length ? (
        <details className="mt-4 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium text-gold">
            {t.wonWithoutProject} · {review.total}
          </summary>
          <p className="mt-2 text-muted">{t.checkFirst}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {review.leads.map((lead) => (
              <li key={lead.id}>
                <Link className="block rounded-lg border border-line bg-surface px-3 py-2 text-green hover:underline"
                  href={`/admin/leads/${lead.id}`}>
                  {isAdmin ? (lead.office === "pl" ? "PL · " : "UZ/GE · ") : null}
                  {lead.request_no || lead.id.slice(0, 8)}
                </Link>
              </li>
            ))}
          </ul>
          {review.total > review.leads.length ? <p className="mt-2 text-xs text-muted">{t.latest}</p> : null}
        </details>
      ) : null}

      {projects.length ? (
        <ul className="mt-6 space-y-3">
          {projects.map((project) => {
            const progress = stageProgress(project.stage);
            const days = daysOnStage(project.stage_since);
            // Просрочка считается по календарю, а не по стадии: проект
            // может стоять в «разработке» и при этом уже опоздать.
            const overdue = progress !== null && project.deadline && project.deadline < today;
            const flags = review ? projectFlags(project, days, review) : [];

            return (
              <li key={project.id}>
                <Link
                  href={`/admin/projects/${project.id}`}
                  className="block rounded-xl border border-line bg-surface px-5 py-4 transition hover:border-green/30"
                >
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <span className="font-medium">{project.title}</span>
                    {project.client ? (
                      <span className="text-sm text-muted">{project.client}</span>
                    ) : null}
                    <span className="ml-auto font-mono text-sm text-muted">
                      {money(project.amount_usd, locale)}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                    <span className="rounded bg-surface-2 px-2 py-0.5 text-text">
                      {stageLabel(project.stage, locale)}
                    </span>
                    <span className="text-faint">
                      {days === 0 ? t.today : t.daysOnStage(days)}
                    </span>
                    {project.owner_name ? (
                      <span className="text-faint">{t.ledBy(project.owner_name)}</span>
                    ) : null}
                    <span className={overdue ? "text-gold" : "text-faint"}>
                      {t.due(shortDate(project.deadline, locale))}
                      {overdue ? t.overdue : ""}
                    </span>
                  </div>

                  {flags.length ? (
                    <ul className="mt-3 flex flex-wrap gap-2 text-xs text-gold">
                      {flags.map((flag) => (
                        <li key={flag} className="rounded border border-gold/30 px-2 py-1">{t[flag]}</li>
                      ))}
                    </ul>
                  ) : null}
                  {progress === null ? (
                    <p className="mt-3 text-xs text-faint">
                      {t.offLine(stageLabel(project.stage, locale))}
                    </p>
                  ) : (
                    <span className="mt-3 block h-1.5 overflow-hidden rounded-r-[4px] bg-line-soft">
                      <span
                        className="block h-full rounded-r-[4px]"
                        style={{
                          width: `${progress}%`,
                          background: "var(--color-chart-bar)",
                        }}
                      />
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-6 rounded-xl border border-line bg-surface px-5 py-8 text-center text-sm text-muted">
          {includeClosed ? t.emptyAll : t.emptyActive}
        </p>
      )}

      <section className="mt-8 rounded-xl border border-line bg-surface px-5 py-4">
        <h2 className="text-xs uppercase tracking-wider text-faint">{t.newProject}</h2>
        {fromLead ? (
          <p className="mt-2 text-sm text-green">{t.fromLead(fromLead.company || fromLead.contact_name || "—")}</p>
        ) : null}
        <form action={addProject} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {fromLead ? <input type="hidden" name="lead" value={fromLead.id} /> : null}
          {/* Проект, который владелец заводит на себя, никому не даёт
              начислений: владелец в них не участвует. Поэтому у него выбор
              ведущего обязателен и стоит первым. */}
          {isAdmin ? (
            <select
              name="owner"
              required
              defaultValue={fromLead?.assigned_staff_id ?? ""}
              aria-label={t.ownerAria}
              className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm sm:col-span-2 lg:col-span-4"
            >
              <option value="" disabled>
                {t.ownerPick}
              </option>
              {leaders.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.display_name}
                  {person.id === staff.id ? t.me : ""}
                  {person.role === "admin" ? t.noTeamAccrual : ""}
                </option>
              ))}
            </select>
          ) : null}
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={fromLead?.company ?? ""}
            placeholder={t.titlePh}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm"
          />
          <input
            name="client"
            maxLength={200}
            defaultValue={fromLead?.contact_name ?? ""}
            placeholder={t.clientPh}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm"
          />
          <input
            name="amount"
            type="number"
            min="0"
            step="100"
            placeholder={t.amountPh}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <input
              name="deadline"
              type="date"
              className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="shrink-0 rounded-lg bg-green px-4 py-2 text-xs font-semibold text-ink transition hover:bg-green-dim"
            >
              {t.create}
            </button>
          </div>
        </form>
        <p className="mt-3 text-xs text-faint">
          {isAdmin ? t.footAdmin : t.footStaff}
        </p>
      </section>
    </AdminShell>
  );
}
