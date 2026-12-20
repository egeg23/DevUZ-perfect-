import { askable, idleDays, type IdleLead } from "@/lib/admin/lead-tidy";
import { seesEveryone, type Viewer } from "@/lib/admin/roles";

export const REVIEW_LINK = "/admin/leads/review";
export const REVIEW_PAGE = 40;

/** Те же полномочия, что и у общего списка лидов. */
export function reviewOffice(staff: Viewer) {
  if (!seesEveryone(staff.role)) return null;
  if (staff.role === "admin" && staff.office === "all") return "all";
  if (staff.role === "head" && (staff.office === "uz_ge" || staff.office === "pl")) return staff.office;
  return null;
}

type Lead = {
  id: string;
  priority: string;
  status: string;
  assigned_staff_id: string | null;
  created_at: string;
  request_no: string | null;
  office: string;
};

export function reviewLeads(rows: Lead[], idle: IdleLead[], active: Set<string>, now: Date) {
  const movement = new Map(idle.map(l => [l.id, l]));
  const groups = { inactive: [] as Lead[], free: [] as Lead[], idle: [] as Lead[], planned: [] as Lead[] };
  for (const row of rows) {
    if (row.status === "new" && !row.assigned_staff_id) {
      if (idleDays(row.created_at, now) >= 3 || row.priority === "hot") groups.free.push(row);
      continue;
    }
    if (row.status !== "taken") continue;
    if (!row.assigned_staff_id || !active.has(row.assigned_staff_id)) {
      groups.inactive.push(row);
      continue;
    }
    const lead = movement.get(row.id);
    if (!lead || lead.ownerId !== row.assigned_staff_id) continue;
    if (askable(lead, now)) groups.idle.push(row);
    else if (lead.snoozedUntil && Date.parse(lead.snoozedUntil) > now.getTime() && idleDays(lead.movedAt, now) >= 7) groups.planned.push(row);
  }
  for (const group of Object.values(groups)) {
    group.sort((a, b) => Number(b.priority === "hot") - Number(a.priority === "hot") ||
      Date.parse(movement.get(a.id)?.movedAt ?? a.created_at) - Date.parse(movement.get(b.id)?.movedAt ?? b.created_at));
  }
  return groups;
}
