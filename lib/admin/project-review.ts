import { staffOffice } from "@/lib/admin/office-context";
import type { Project } from "@/lib/admin/projects";
import { opens, seesEveryone } from "@/lib/admin/roles";
import type { Staff } from "@/lib/admin/session";
import { serviceClient } from "@/lib/supabase";

type Missing = Set<string> | null;
type Flag = "noLead" | "inactiveOwner" | "noTasks" | "noPayments" | "stalled" | "noDeadline";
type Lead = { id: string; request_no: string | null; office: string };

export function projectFlags(
  project: Pick<Project, "id" | "stage" | "owner_staff_id" | "owner_active" | "lead_id" | "deadline">,
  days: number,
  review: { noTasks: Missing; noPayments: Missing },
): Flag[] {
  if (["paused", "done", "cancelled"].includes(project.stage)) return [];
  const flags: Flag[] = [];
  if (!project.owner_staff_id || project.owner_active === false) flags.push("inactiveOwner");
  if (!project.lead_id) flags.push("noLead");
  if (!project.deadline) flags.push("noDeadline");
  if (days >= 30) flags.push("stalled");
  if (review.noTasks?.has(project.id)) flags.push("noTasks");
  if (review.noPayments?.has(project.id)) flags.push("noPayments");
  return flags;
}

/** Только сверка. Пустая связь исключает и старые закрытые проекты из списка побед без проекта.
 * Вложенная таблица в PostgREST фильтруется отдельно от основной. Данные контактов и суммы не нужны. */
export async function projectReview(staff: Staff) {
  if (!seesEveryone(staff.role)) return null;
  const office = staffOffice(staff);
  const db = serviceClient();
  if (!db) return null;
  const readLeads = opens(staff, "/admin");
  const readTasks = opens(staff, "/admin/tasks");
  const readPayments = staff.role === "admin";
  const won = db.from("leads").select("id, request_no, office, projects!projects_lead_id_fkey()", { count: "exact" })
    .eq("status", "won").is("projects", null).order("created_at", { ascending: false }).limit(30);
  const tasks = db.from("projects").select("id, staff_tasks!staff_tasks_project_id_fkey()", { count: "exact" })
    .not("stage", "in", "(paused,done,cancelled)").in("staff_tasks.status", ["new", "in_work"]).is("staff_tasks", null);
  if (office !== "all") {
    won.eq("office", office).eq("projects.office", office);
    tasks.eq("office", office).eq("staff_tasks.office", office);
  }
  const [leads, missingTasks, missingPayments] = await Promise.all([
    readLeads ? won : null,
    readTasks ? tasks : null,
    readPayments ? db.from("projects").select("id, project_payments!project_payments_project_id_fkey()", { count: "exact" })
      .not("stage", "in", "(paused,done,cancelled)").is("project_payments", null) : null,
  ]);

  function ids(result: { data: { id: string }[] | null; count: number | null } | null): Missing {
    if (!result?.data || result.data.length !== result.count) return null;
    return new Set(result.data.map((row) => row.id));
  }
  const noTasks = ids(missingTasks);
  const noPayments = ids(missingPayments);
  return {
    leads: (leads?.data ?? []) as Lead[],
    total: leads?.count ?? 0,
    partial: (readLeads && !leads?.data) || (readTasks && !noTasks) || (readPayments && !noPayments),
    noTasks,
    noPayments,
  };
}
