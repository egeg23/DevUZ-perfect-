import { messageWindow } from "@/lib/admin/tasks";
import {
  EXT_ALERT_GAP_MS,
  EXT_ALERT_PREFIX,
  EXT_ERR_DAYS,
  EXT_ERR_PREFIX,
  addExtReport,
  extAlertText,
  extAlerts,
  extErrDay,
  extErrKey,
  extErrRows,
  kindCount,
  type ExtErrDay,
  type ExtErrKind,
  type ExtErrRow,
  type ExtReport,
} from "@/lib/callhelper/ext-errors";
import type { Org } from "@/lib/callhelper/orgs";
import { esc, sendMessage } from "@/lib/qualify/telegram";
import { serviceClient } from "@/lib/supabase";

/**
 * База для сбоев расширения CallHelper (ext-errors.ts): день колл-центра —
 * одна строка stats_snapshots, строка владельцу — не чаще раза в 6 часов на
 * колл-центр и вид сбоя, только 08:00–21:00 по Ташкенту (как stt-alert.ts).
 * Отчётов мало (20 в час на колл-центр самое большее), поэтому прочитать и
 * записать строку на каждый отчёт можно.
 */

const told = new Map<string, number>();
let prunedDay = "";

/** Дни старше недели с запасом удаляем раз в сутки на процесс: в политике обещано «около недели». */
async function prune(now: Date): Promise<void> {
  const day = extErrDay(now);
  if (prunedDay === day) return;
  prunedDay = day;
  const db = serviceClient();
  if (!db) return;
  const before = new Date(now.getTime() - (EXT_ERR_DAYS + 1) * 86400_000).toISOString();
  await db.from("stats_snapshots").delete().like("key", `${EXT_ERR_PREFIX}%`).lt("computed_at", before);
}

/** Записать отчёт и, если надо, сказать владельцу. Ошибок наружу не бросает. */
export async function saveExtReport(org: Org, report: ExtReport, now: Date = new Date()): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  try {
    const key = extErrKey(extErrDay(now), org.id);
    const { data } = await db.from("stats_snapshots").select("payload").eq("key", key).maybeSingle();
    const day = addExtReport((data?.payload as ExtErrDay | null) ?? null, org.id, org.name, report, now);
    await db.from("stats_snapshots").upsert({ key, payload: day, computed_at: now.toISOString() }, { onConflict: "key" });
    if (extAlerts(report.kind)) await alertOwner(day, report.kind, report.code, now);
    await prune(now);
  } catch (error) {
    console.error("callhelper: сбой расширения не записан —", error instanceof Error ? error.message : error);
  }
}

async function alertOwner(day: ExtErrDay, kind: ExtErrKind, code: string, now: Date): Promise<void> {
  if (!messageWindow(now)) return;
  const key = `${EXT_ALERT_PREFIX}${day.org}:${kind}`;
  if (now.getTime() - (told.get(key) ?? 0) < EXT_ALERT_GAP_MS) return;
  const db = serviceClient();
  if (!db) return;
  // Память процесса выкатку не переживает: сверяемся с базой.
  const { data: last } = await db.from("stats_snapshots").select("payload").eq("key", key).maybeSingle();
  const lastAt = Date.parse(String((last?.payload as { at?: string } | null)?.at ?? ""));
  if (Number.isFinite(lastAt) && now.getTime() - lastAt < EXT_ALERT_GAP_MS) {
    told.set(key, lastAt);
    return;
  }
  told.set(key, now.getTime());
  await db.from("stats_snapshots").upsert({ key, payload: { at: now.toISOString(), code }, computed_at: now.toISOString() }, { onConflict: "key" });
  const text = extAlertText(esc(day.company), kind, kindCount(day, kind), code);
  const { data } = await db.from("staff").select("telegram_user_id").eq("is_active", true).eq("role", "admin");
  for (const s of data ?? []) {
    const chat = Number(s.telegram_user_id);
    if (chat) await sendMessage(chat, text);
  }
}

/** Строки блока «Сбои у клиентов» за 7 дней. База не ответила — пусто. */
export async function loadExtErrors(now: Date = new Date()): Promise<ExtErrRow[]> {
  const db = serviceClient();
  if (!db) return [];
  const since = new Date(now.getTime() - EXT_ERR_DAYS * 86400_000).toISOString();
  const { data, error } = await db
    .from("stats_snapshots")
    .select("payload")
    .like("key", `${EXT_ERR_PREFIX}%`)
    .gte("computed_at", since)
    .order("computed_at", { ascending: false })
    .limit(500);
  if (error) return [];
  return extErrRows((data ?? []).map((r) => r.payload as ExtErrDay).filter((d) => d && typeof d === "object" && d.items));
}
