import { clientRows, type ClientRow } from "@/lib/callhelper/clients";
import { serviceClient } from "@/lib/supabase";

/**
 * Строки для вкладки «Клиенты». База отдаёт не больше 1000 строк за раз,
 * поэтому читаем страницами; не прочиталась любая — null, а не таблица, где
 * у платящего клиента «звонков нет».
 */
const PAGE = 1000;
const MAX_PAGES = 30;

type Row = Record<string, unknown>;

async function all(read: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: unknown }>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await read(i * PAGE, i * PAGE + PAGE - 1);
    if (error || !data) throw new Error("callhelper: клиенты не прочитались");
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

export async function loadClients(now: Date = new Date()): Promise<ClientRow[] | null> {
  const db = serviceClient();
  if (!db) return null;
  try {
    const [orgs, calls, usage, scripts, operators, payments] = await Promise.all([
      all((a, b) => db.from("callhelper_orgs").select("id, name, contact, party, plan, active, created_at, paid_until").order("created_at", { ascending: false }).range(a, b)),
      all((a, b) => db.from("callhelper_calls").select("org_id, started_at").order("started_at", { ascending: false }).order("id").range(a, b)),
      all((a, b) => db.from("callhelper_usage").select("org_id, seconds").order("org_id").order("month").range(a, b)),
      all((a, b) => db.from("callhelper_scripts").select("org_id, niche:script->>niche").order("updated_at", { ascending: false }).order("id").range(a, b)),
      all((a, b) => db.from("callhelper_operators").select("org_id").eq("active", true).order("id").range(a, b)),
      all((a, b) => db.from("callhelper_payments").select("org_id, amount_rub").eq("status", "paid").order("id").range(a, b)),
    ]);
    const text = (v: unknown) => (v ? String(v) : null);
    return clientRows({
      now,
      orgs: orgs.map((r) => ({
        id: String(r.id),
        name: String(r.name ?? ""),
        contact: String(r.contact ?? ""),
        party: text(r.party),
        plan: String(r.plan ?? "trial"),
        active: r.active !== false,
        createdAt: String(r.created_at ?? ""),
        paidUntil: text(r.paid_until),
      })),
      calls: calls.map((r) => ({ orgId: String(r.org_id), startedAt: String(r.started_at ?? "") })),
      usage: usage.map((r) => ({ orgId: String(r.org_id), seconds: Number(r.seconds) || 0 })),
      scripts: scripts.map((r) => ({ orgId: String(r.org_id), niche: text(r.niche) })),
      operators: operators.map((r) => ({ orgId: String(r.org_id) })),
      payments: payments.map((r) => ({ orgId: String(r.org_id), amountRub: Number(r.amount_rub) || 0 })),
    });
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    return null;
  }
}
