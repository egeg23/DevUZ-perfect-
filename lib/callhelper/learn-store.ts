import type { LearnedReply, ReplyRow } from "@/lib/callhelper/learn";
import { serviceClient } from "@/lib/supabase";

/** Реплики операторов в базе (миграция 0200). Таблицы нет — молча ничего не делает. */

export async function saveReplies(
  orgId: string,
  callId: string,
  meta: { operator: string | null; niche: string | null; booked: boolean },
  replies: readonly LearnedReply[],
): Promise<void> {
  const db = serviceClient();
  if (!db || !replies.length) return;
  const rows = replies.map((r) => ({
    org_id: orgId,
    call_id: callId,
    operator: meta.operator?.slice(0, 120) ?? null,
    niche: meta.niche,
    objection: r.objection,
    stage: r.stage,
    reply: r.text,
    own: r.own,
    booked: meta.booked,
  }));
  const { error } = await db.from("callhelper_replies").upsert(rows, { onConflict: "call_id,objection", ignoreDuplicates: true });
  if (error) console.warn("[callhelper] реплики не сохранены:", error.code ?? "db");
}

export async function repliesFor(orgId: string, since: Date): Promise<ReplyRow[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data } = await db
    .from("callhelper_replies")
    .select("id, objection, stage, reply, own, booked, operator, created_at")
    .eq("org_id", orgId)
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: false })
    .limit(3000);
  return (data ?? []).map((r) => ({ id: r.id, objection: r.objection, stage: r.stage, text: r.reply, own: r.own, booked: r.booked, operator: r.operator, at: r.created_at }));
}

export async function replyById(orgId: string, id: string): Promise<ReplyRow | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db
    .from("callhelper_replies")
    .select("id, objection, stage, reply, own, booked, operator, created_at")
    .eq("org_id", orgId)
    .eq("id", id)
    .maybeSingle();
  return data ? { id: data.id, objection: data.objection, stage: data.stage, text: data.reply, own: data.own, booked: data.booked, operator: data.operator, at: data.created_at } : null;
}
