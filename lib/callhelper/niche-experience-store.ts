import { NICHE_EXPERIENCE, experienceOf, sharedTactics, type ExperienceFn, type ExperienceRow } from "@/lib/callhelper/niche-experience";
import type { Org } from "@/lib/callhelper/orgs";
import { maskPersonal } from "@/lib/callhelper/suggest";
import { serviceClient } from "@/lib/supabase";

// Читаем без кеша, чтобы сразу учитывать отказ от сбора и исправление исхода.
async function rowsFor(self: string, niche: string, objection: string): Promise<ExperienceRow[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data, error } = await db
    .from("callhelper_replies")
    .select("reply, org_id, operator, callhelper_orgs!inner(name, learn_off, active)")
    .eq("niche", niche)
    .eq("objection", objection)
    .neq("org_id", self)
    .eq("callhelper_orgs.active", true)
    .eq("own", true)
    .eq("booked", true)
    .eq("callhelper_orgs.learn_off", false)
    .order("created_at", { ascending: false })
    .limit(NICHE_EXPERIENCE.scan);
  if (error) return [];
  const rows: ExperienceRow[] = (data ?? []).map((r) => {
    const o = (Array.isArray(r.callhelper_orgs) ? r.callhelper_orgs[0] : r.callhelper_orgs) as { name?: string; learn_off?: boolean } | null;
    return {
      text: maskPersonal(String(r.reply ?? "")),
      orgId: String(r.org_id),
      orgName: String(o?.name ?? ""),
      operator: r.operator ? String(r.operator) : null,
      learnOff: Boolean(o?.learn_off),
    };
  });
  return rows;
}

/** Опыт ниши для этого колл-центра: только тариф WOW, иначе null (подсказка без него). */
export function experienceFor(org: Org | null | undefined): ExperienceFn | null {
  if (!org || org.plan !== "wow" || !org.active) return null;
  return async (niche, objection) => sharedTactics(experienceOf(await rowsFor(org.id, niche, objection), org.id));
}
