import { reviewOffice, reviewLeads, REVIEW_PAGE } from "@/lib/admin/crm-review";
import { loadIdle } from "@/lib/admin/lead-tidy-store";
import { opens } from "@/lib/admin/roles";
import { withOffice } from "@/lib/admin/office-context";
import type { Staff } from "@/lib/admin/session";
import { serviceClient } from "@/lib/supabase";

const THREE_DAYS = 3 * 86400_000;
const cutoff = (now: Date) => new Date(now.getTime() - THREE_DAYS).toISOString();
type DB = NonNullable<ReturnType<typeof serviceClient>>;

// Только холодные карточки, которые бот не смог доставить. Ручной контакт
// уже состоялся или появился лид — дальше работают обычные карточки.
function manual(db: DB, count: boolean) {
  return db.from("prospects")
    .select("id, claimed_by, autopilot_at, label, host, target", count ? { count: "exact" } : {})
    .eq("office", "uz_ge").eq("status", "manual").eq("target_kind", "manual")
    .not("autopilot_at", "is", null).is("closed_reason", null).is("sent_at", null)
    .is("touched_by", null).is("lead_id", null);
}

export async function reviewData(staff: Staff, now: Date, page: number) {
  const db = serviceClient();
  const office = reviewOffice(staff);
  if (!db || !office || !opens(staff, "/admin")) return null;
  const callsAllowed = office !== "pl" && opens(staff, "/admin/prospect");
  return withOffice(office, async () => {
    const start = (page - 1) * REVIEW_PAGE;
    const [leads, staffRows, idle, calls, expired] = await Promise.all([
      db.from("leads").select("id, office, priority, status, assigned_staff_id, created_at, request_no", { count: "exact" })
        .in("status", ["new", "taken"]).order("created_at", { ascending: false }).limit(1000),
      db.from("staff").select("id, display_name").eq("is_active", true),
      // В PL нет чтения журнала. Не объявляем сделки старого офиса польскими.
      office === "pl" ? [] : withOffice("uz_ge", () => loadIdle(undefined, true)),
      callsAllowed ? manual(db, true).order("autopilot_at", { ascending: false }).order("id").range(start, start + REVIEW_PAGE - 1) : null,
      callsAllowed ? db.from("touch_portions").select("id", { count: "exact", head: true })
        .eq("office", "uz_ge").eq("outcome", "expired").gte("closed_at", new Date(now.getTime() - 7 * 86400_000).toISOString()) : null,
    ]);
    if (leads.error || staffRows.error || calls?.error || expired?.error) return null;
    const names = new Map<string, string>((staffRows.data ?? []).map(r => [String(r.id), String(r.display_name || "—")]));
    const groups = reviewLeads(leads.data ?? [], idle, new Set(names.keys()), now);
    return {
      groups, names, partial: leads.data?.length !== leads.count,
      movement: new Map(idle.map(r => [r.id, r])),
      manual: calls ? {
        rows: (calls.data ?? []).map(p => ({
          id: String(p.id), title: String(p.label || p.host || p.id.slice(0, 8)),
          owner: p.target && p.claimed_by ? names.get(String(p.claimed_by)) : undefined,
          since: String(p.autopilot_at),
        })),
        count: calls.count ?? 0, expired: expired?.count ?? 0,
      } : null,
    };
  });
}

// Внутренняя строка уже существующего вечернего отчёта. Никаких контактов
// и переназначений. Общая сумма ручных карточек не означает звонки.
export async function dailyReviewCounts(now: Date) {
  const db = serviceClient();
  if (!db) return null;
  return withOffice("uz_ge", async () => {
    const count = { count: "exact", head: true } as const;
    const [free, calls, overdue] = await Promise.all([
      db.from("leads").select("id", count).eq("status", "new").is("assigned_staff_id", null).lte("created_at", cutoff(now)),
      manual(db, true).gte("autopilot_at", new Date(now.getTime() - 7 * 86400_000).toISOString()).limit(1),
      db.from("staff_tasks").select("id", count).in("status", ["new", "in_work"]).lt("due_at", now.toISOString()),
    ]);
    if (free.count == null || calls.count == null || overdue.count == null) return null;
    return { free: free.count, manual: calls.count, overdue: overdue.count };
  });
}
