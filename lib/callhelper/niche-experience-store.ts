import { NICHE_EXPERIENCE, experienceOf, type ExperienceFn, type ExperienceRow } from "@/lib/callhelper/niche-experience";
import type { Org } from "@/lib/callhelper/orgs";
import { maskPersonal } from "@/lib/callhelper/suggest";
import { serviceClient } from "@/lib/supabase";

/**
 * Общий опыт ниши из базы (callhelper_replies, миграция 0200): удачные ответы
 * своими словами по нише и возражению, от компаний, которые не отказались от
 * сбора. Прочитанное держим в памяти `NICHE_EXPERIENCE.cacheMs`: подсказка не
 * ждёт базу на каждой реплике. Ошибка базы — пустой список.
 */

const cache = new Map<string, { at: number; rows: ExperienceRow[] }>();

async function rowsFor(niche: string, objection: string): Promise<ExperienceRow[]> {
  const key = `${niche}\u0000${objection}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < NICHE_EXPERIENCE.cacheMs) return hit.rows;
  const db = serviceClient();
  if (!db) return [];
  const { data, error } = await db
    .from("callhelper_replies")
    .select("reply, org_id, operator, callhelper_orgs!inner(name, learn_off)")
    .eq("niche", niche)
    .eq("objection", objection)
    .eq("own", true)
    .eq("booked", true)
    .eq("callhelper_orgs.learn_off", false)
    .order("created_at", { ascending: false })
    .limit(NICHE_EXPERIENCE.scan);
  if (error) return hit?.rows ?? [];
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
  if (cache.size > 500) cache.clear();
  cache.set(key, { at: Date.now(), rows });
  return rows;
}

/** Опыт ниши для этого колл-центра: только тариф WOW, иначе null (подсказка без него). */
export function experienceFor(org: Org | null | undefined): ExperienceFn | null {
  if (!org || org.plan !== "wow" || !org.active) return null;
  return async (niche, objection) => experienceOf(await rowsFor(niche, objection), org.id);
}
