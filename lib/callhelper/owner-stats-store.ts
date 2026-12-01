import { usageMonth } from "@/lib/callhelper/orgs";
import { ownerStats, type ModelLite, type OwnerStats, type SttDay } from "@/lib/callhelper/owner-stats";
import { STT_DAY_PREFIX } from "@/lib/callhelper/stt-meter";
import { serviceClient } from "@/lib/supabase";

/**
 * Строки для «Статистики CallHelper» владельца. База отдаёт не больше 1000
 * строк за раз, поэтому читаем страницами; модель — до `MODEL_PAGES`
 * страниц с конца, дальше деньги модели помечаются нижней границей.
 */

const PAGE = 1000;
const MODEL_PAGES = 30;
const OTHER_PAGES = 20;

type Db = NonNullable<ReturnType<typeof serviceClient>>;

async function pages<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, max: number): Promise<{ rows: T[]; capped: boolean }> {
  const rows: T[] = [];
  for (let i = 0; i < max; i++) {
    const { data, error } = await read(i * PAGE, i * PAGE + PAGE - 1);
    if (error || !data) break;
    rows.push(...data);
    if (data.length < PAGE) return { rows, capped: false };
  }
  return { rows, capped: rows.length >= max * PAGE };
}

async function load(db: Db, now: Date): Promise<OwnerStats> {
  const [orgs, usage, calls, paid, stt, model, replies] = await Promise.all([
    pages<Record<string, unknown>>((a, b) => db.from("callhelper_orgs").select("id, name, plan, active, paid_until").order("created_at").range(a, b), 5),
    pages<Record<string, unknown>>((a, b) => db.from("callhelper_usage").select("org_id, month, seconds").range(a, b), OTHER_PAGES),
    pages<Record<string, unknown>>((a, b) => db.from("callhelper_calls").select("org_id, started_at, seconds").order("started_at", { ascending: false }).range(a, b), OTHER_PAGES),
    pages<Record<string, unknown>>((a, b) => db.from("callhelper_payments").select("amount_rub, paid_at").eq("status", "paid").range(a, b), 5),
    pages<Record<string, unknown>>((a, b) => db.from("stats_snapshots").select("key, payload").like("key", `${STT_DAY_PREFIX}%`).range(a, b), 5),
    pages<Record<string, unknown>>(
      (a, b) =>
        db
          .from("model_usage")
          .select("at, model, input_tokens, output_tokens, cache_write_tokens, cache_read_tokens")
          .eq("site", "callhelper")
          .order("at", { ascending: false })
          .range(a, b),
      MODEL_PAGES,
    ),
    pages<Record<string, unknown>>((a, b) => db.from("callhelper_replies").select("org_id, niche, own, booked").range(a, b), OTHER_PAGES),
  ]);
  const num = (v: unknown) => Number(v) || 0;
  return ownerStats({
    now,
    month: usageMonth(now),
    orgs: orgs.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name ?? ""),
      plan: String(r.plan ?? ""),
      active: r.active !== false,
      paidUntil: r.paid_until ? String(r.paid_until) : null,
    })),
    usage: usage.rows.map((r) => ({ orgId: String(r.org_id), month: String(r.month ?? ""), seconds: num(r.seconds) })),
    calls: calls.rows.map((r) => ({ orgId: String(r.org_id), startedAt: String(r.started_at ?? ""), seconds: num(r.seconds) })),
    paid: paid.rows.map((r) => ({ amountRub: num(r.amount_rub), paidAt: String(r.paid_at ?? "") })),
    stt: stt.rows.map((r): SttDay => {
      const p = (r.payload ?? {}) as { units?: unknown; seconds?: unknown };
      return { day: String(r.key).slice(STT_DAY_PREFIX.length), units: num(p.units), seconds: num(p.seconds) };
    }),
    model: model.rows.map(
      (r): ModelLite => ({
        at: String(r.at ?? ""),
        model: String(r.model ?? ""),
        input_tokens: num(r.input_tokens),
        output_tokens: num(r.output_tokens),
        cache_write_tokens: num(r.cache_write_tokens),
        cache_read_tokens: num(r.cache_read_tokens),
      }),
    ),
    modelCapped: model.capped,
    replies: replies.rows.map((r) => ({ orgId: String(r.org_id), niche: r.niche ? String(r.niche) : null, own: r.own === true, booked: r.booked === true })),
  });
}

/** Только владельцу: страница зовёт при `role === "admin"`. */
export async function loadOwnerStats(now: Date = new Date()): Promise<OwnerStats | null> {
  const db = serviceClient();
  if (!db) return null;
  try {
    return await load(db, now);
  } catch (e) {
    console.error("callhelper: статистика владельца не собралась", e instanceof Error ? e.message : e);
    return null;
  }
}
