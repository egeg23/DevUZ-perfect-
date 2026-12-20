import { record } from "@/lib/admin/audit";
import type { Staff } from "@/lib/admin/session";
import { esc, sendMessage } from "@/lib/qualify/telegram";
import { siteUrl } from "@/lib/seo";
import { PRICE_RULE, fillTakenTenders, promoteTenders } from "@/lib/scout/tender-lead";
import { tenderRu } from "@/lib/scout/tender-ru";
import { SOURCE_LABEL, mergeLots, withContact, type SourceResult, type TenderLot, type TenderSource } from "@/lib/scout/tender-sources";
import { serviceClient } from "@/lib/supabase";

/**
 * Тендеры скаута: проход, лента и решения по лоту.
 *
 * Раз в `SCAN_EVERY_MS` свип читает площадки (lib/scout/tender-sources.ts),
 * кладёт наши лоты в `scout_tenders` (пара «площадка + номер» уникальна —
 * повтор не задваивает) и новые шлёт строкой в канал скаута, тот же, что
 * сигналы из групп. Итог прохода — `stats_snapshots` «tender-scan»: его
 * показывает раздел «Тендеры».
 *
 * С 10.11.2026 новый лот ещё и лид менеджеру (lib/scout/tender-lead.ts): у
 * новых лотов etender контакт дочитывается из карточки, потом `promoteTenders`.
 */

export const SCAN_KEY = "tender-scan";
export const SCAN_EVERY_MS = 30 * 60_000;
/** Одним проходом в канал — не больше; остальное видно в разделе. */
const NOTIFY_CAP = 8;

export const TENDER_STATUSES = ["new", "taken", "applied", "skipped"] as const;
export type TenderStatus = (typeof TENDER_STATUSES)[number];

export type TenderRow = {
  id: string;
  created_at: string;
  source: TenderSource;
  external_id: string;
  url: string;
  title: string;
  customer: string | null;
  region: string | null;
  kind: string | null;
  price: number | null;
  currency: string | null;
  published_at: string | null;
  deadline: string | null;
  topics: string[];
  status: TenderStatus;
  taken_by: string | null;
  taken_at: string | null;
  title_ru?: string | null;
  phone?: string | null;
  email?: string | null;
  contact_person?: string | null;
  customer_inn?: string | null;
  lead_id?: string | null;
};

export type ScanState = {
  at: string;
  sources: { source: TenderSource; seen: number; ours: number; error: string | null; lastOkAt?: string | null }[];
  running?: boolean;
  failedNotices?: number;
  lastSentAt?: string | null;
  processingErrors?: number;
  added: number;
};

export function isTenderStatus(value: string): value is TenderStatus {
  return (TENDER_STATUSES as readonly string[]).includes(value);
}

/** Пора ли проходу: прошлый был раньше чем полчаса назад (или его не было). */
export function scanDue(last: ScanState | null, now: Date): boolean {
  if (!last) return true;
  const at = new Date(last.at).getTime();
  return !Number.isFinite(at) || now.getTime() - at >= SCAN_EVERY_MS;
}

export function scanSources(results: SourceResult[], last: ScanState | null, at: string): ScanState["sources"] {
  return results.map(({ source, seen, lots, error }) => {
    const prev = last?.sources.find((row) => row.source === source);
    const previousOk = prev?.lastOkAt ?? (prev && !prev.error && !last?.running ? last?.at : null);
    return { source, seen, ours: lots.length, error, lastOkAt: error ? previousOk : at };
  });
}

/** Код сбоя без URL и тела ответа. Старые снимки могли содержать текст площадки. */
export function scanFailureCode(error: string): string {
  return error.match(/\b(?:HTTP_\d{3}|INVALID_(?:JSON|LIST)|E[A-Z_]{3,30}|UND_ERR_[A-Z_]{3,30}|NETWORK)\b/)?.[0] ?? "";
}

export function scanStale(scan: ScanState, now: number): boolean {
  const age = now - Date.parse(scan.at);
  return !Number.isFinite(age) || age >= (scan.running ? 15 * 60_000 : 2 * SCAN_EVERY_MS);
}

/** Цена словами для строки: «1 700 000 000 UZS». */
export function priceText(price: number | null, currency: string | null): string {
  if (!price) return "";
  return `${Math.round(price).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ${currency ?? ""}`.trim();
}

/** Дата в Ташкенте: «17.11, 16:13». */
export function tashkentShort(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(new Date(iso).getTime() + 5 * 3_600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getUTCDate())}.${pad(date.getUTCMonth() + 1)}, ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** Строка в канал скаута. */
export function tenderNotice(lot: TenderLot): string {
  return [
    `🏛 <b>Тендер</b> · ${esc(SOURCE_LABEL[lot.source])}${lot.kind ? ` · ${esc(lot.kind)}` : ""}`,
    "",
    `<b>${esc(lot.title.slice(0, 300))}</b>`,
    lot.titleRu && lot.titleRu !== lot.title ? `🇷🇺 ${esc(lot.titleRu)}` : "",
    lot.customer ? `Заказчик: ${esc(lot.customer)}` : "",
    lot.region ? `Регион: ${esc(lot.region)}` : "",
    lot.price ? `Стартовая цена: ${esc(priceText(lot.price, lot.currency))}` : "",
    lot.deadline ? `Приём заявок до: ${esc(tashkentShort(lot.deadline))} (Ташкент)` : "",
    lot.contact?.phone ? `Телефон заказчика: ${esc(lot.contact.phone)}` : "",
    "",
    `⚠️ ${esc(PRICE_RULE)}`,
    `Лот: ${lot.url}`,
    `В панели: ${siteUrl}/admin/tenders`,
  ]
    .filter((line, index, all) => line !== "" || (index > 0 && all[index - 1] !== ""))
    .join("\n");
}

async function readScan(): Promise<ScanState | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data, error } = await db.from("stats_snapshots").select("payload").eq("key", SCAN_KEY).maybeSingle();
  if (error) throw new Error("Не прочитано состояние проверки тендеров");
  const payload = (data?.payload ?? null) as ScanState | null;
  return payload && typeof payload.at === "string" && Array.isArray(payload.sources) ? payload : null;
}

async function writeScan(state: ScanState): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const { error } = await db.from("stats_snapshots").upsert({ key: SCAN_KEY, payload: state, computed_at: state.at }, { onConflict: "key" });
  if (error) throw new Error("Не записано состояние проверки тендеров");
}

export async function loadScan(): Promise<ScanState | null> {
  return readScan().catch(() => null);
}

/** Сохранить лоты; вернуть те, которых в базе ещё не было. */
async function saveLots(lots: TenderLot[]): Promise<TenderLot[] | null> {
  const db = serviceClient();
  if (!db || !lots.length) return db ? [] : null;
  const fresh: TenderLot[] = [];
  for (let i = 0; i < lots.length; i += 100) {
    const chunk = lots.slice(i, i + 100);
    const { data, error } = await db
      .from("scout_tenders")
      .upsert(
        chunk.map((lot) => ({
          source: lot.source,
          external_id: lot.externalId,
          url: lot.url,
          title: lot.title,
          customer: lot.customer,
          region: lot.region,
          kind: lot.kind,
          price: lot.price,
          currency: lot.currency,
          published_at: lot.publishedAt,
          deadline: lot.deadline,
          topics: lot.topics,
          phone: lot.contact?.phone ?? null,
          email: lot.contact?.email ?? null,
          contact_person: lot.contact?.person ?? null,
          customer_inn: lot.contact?.inn ?? null,
        })),
        { onConflict: "source,external_id", ignoreDuplicates: true },
      )
      .select("source, external_id");
    if (error) return null;
    const added = new Set((data ?? []).map((row) => `${row.source}:${row.external_id}`));
    fresh.push(...chunk.filter((lot) => added.has(`${lot.source}:${lot.externalId}`)));
  }
  return fresh;
}

/** Контакт и русская фраза, дочитанные после записи, — в строку лота. */
async function saveExtras(lots: TenderLot[], errors: string[]): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  for (const lot of lots) {
    const patch: Record<string, unknown> = {};
    if (lot.contact) Object.assign(patch, { phone: lot.contact.phone, email: lot.contact.email, contact_person: lot.contact.person, customer_inn: lot.contact.inn });
    if (lot.titleRu) patch.title_ru = lot.titleRu.slice(0, 400);
    if (!Object.keys(patch).length) continue;
    const { error } = await db.from("scout_tenders").update(patch).eq("source", lot.source).eq("external_id", lot.externalId);
    if (error) errors.push("Тендеры, не сохранены дополнения");
  }
}

/** Новый лот: контакт заказчика и что он хочет по-русски. */
export async function enrichLot(lot: TenderLot): Promise<TenderLot> {
  const withPhone = await withContact(lot);
  return { ...withPhone, titleRu: await tenderRu(withPhone.title).catch(() => null) };
}

async function markNotified(lots: TenderLot[], errors: string[]): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  for (const lot of lots) {
    const { error } = await db.from("scout_tenders").update({ notified_at: new Date().toISOString() }).eq("source", lot.source).eq("external_id", lot.externalId);
    if (error) errors.push("Тендеры, не записана отметка доставки");
  }
}

/**
 * Проход свипа. Сам решает, пора ли; отметку времени пишет до чтения
 * площадок — два прохода подряд не читают их дважды.
 */
export async function runTenderScan(
  now: Date,
  read: () => Promise<SourceResult[]>,
  notify: (text: string) => Promise<boolean> = async (text) => {
    const channel = process.env.TELEGRAM_SCOUT_CHANNEL_ID;
    return channel ? Boolean(await sendMessage(channel, text)) : false;
  },
  toLeads: (now: Date) => Promise<{ errors: string[] }> = promoteTenders,
  enrich: (lot: TenderLot) => Promise<TenderLot> = enrichLot,
  fillTaken: (now: Date) => Promise<{ errors: string[] }> = fillTakenTenders,
): Promise<{ ran: boolean; added: number; errors: string[] }> {
  const db = serviceClient();
  if (!db) return { ran: false, added: 0, errors: [] };
  const last = await readScan();
  if (!scanDue(last, now)) return { ran: false, added: 0, errors: [] };
  const at = now.toISOString();
  // До окончания прохода видны предыдущие результаты, при обрыве — возраст прохода.
  await writeScan({ ...last, at, running: true, sources: last?.sources ?? [], added: 0 });

  const results = await read();
  const sources = scanSources(results, last, at);
  const lots = mergeLots(results.flatMap((result) => result.lots));
  const errors = results.map((result) => result.error).filter((error): error is string => Boolean(error));
  const saved = await saveLots(lots);
  // Новым лотам — контакт, которого не было в списке площадки, и русская фраза.
  let fresh: TenderLot[] | null = saved;
  if (saved?.length) {
    fresh = [];
    for (const lot of saved) fresh.push(await enrich(lot));
    await saveExtras(fresh.filter((lot, index) => lot.contact !== saved[index].contact || Boolean(lot.titleRu)), errors);
  }
  if (fresh === null) errors.push("scout_tenders: таблица не ответила (миграция 0184 применена?)");

  const toSend = (fresh ?? [])
    .slice()
    .sort((a, b) => (a.deadline ?? "9").localeCompare(b.deadline ?? "9"))
    .slice(0, NOTIFY_CAP);
  const sent: TenderLot[] = [];
  for (const lot of toSend) if (await notify(tenderNotice(lot)).catch(() => false)) sent.push(lot);
  let failedNotices = toSend.length - sent.length;
  await markNotified(sent, errors);
  if ((fresh?.length ?? 0) > toSend.length) {
    const ok = await notify(`🏛 Ещё ${(fresh?.length ?? 0) - toSend.length} новых тендеров — в разделе: ${siteUrl}/admin/tenders`).catch(() => false);
    if (!ok) failedNotices += 1;
  }

  // Новые наши лоты — лидами в очередь менеджеров.
  errors.push(...(await toLeads(now).catch((error) => ({ errors: [String(error)] }))).errors);
  // Взятым руками — контакт и русская фраза, которых им никто не дочитал.
  errors.push(...(await fillTaken(now).catch((error) => ({ errors: [String(error)] }))).errors);

  await writeScan({
    at, sources, failedNotices,
    added: fresh?.length ?? 0,
    lastSentAt: sent.length ? new Date().toISOString() : last?.lastSentAt ?? null,
    processingErrors: errors.length - results.filter((result) => result.error).length,
  });
  if (failedNotices) errors.push(`Тендеры, не подтверждена доставка в канал: ${failedNotices}`);
  return { ran: true, added: fresh?.length ?? 0, errors };
}

/** Срок и время для списка и счётчика совпадают. Сохраняем сутки на разбор недавно закрытых лотов. */
export function newTenderDeadlines(now: Date): string {
  return `deadline.is.null,deadline.gte.${new Date(now.getTime() - 86_400_000).toISOString()}`;
}

export const TENDER_LIST_LIMIT = 300;
export async function listTenders(status: TenderStatus | "all", now = new Date()): Promise<TenderRow[] | null> {
  const db = serviceClient();
  if (!db) return null;
  let query = db.from("scout_tenders").select("*").order("deadline", { ascending: true, nullsFirst: false }).limit(TENDER_LIST_LIMIT);
  if (status !== "all") query = query.eq("status", status);
  if (status === "new") query = query.or(newTenderDeadlines(now));
  const { data, error } = await query;
  if (error) return null;
  return (data ?? []) as TenderRow[];
}

export async function tenderCounts(now = new Date()): Promise<Record<TenderStatus, number> | null> {
  const db = serviceClient();
  if (!db) return null;
  const out = {} as Record<TenderStatus, number>;
  for (const status of TENDER_STATUSES) {
    let query = db.from("scout_tenders").select("id", { count: "exact", head: true }).eq("status", status);
    if (status === "new") query = query.or(newTenderDeadlines(now));
    const { count, error } = await query;
    if (error) return null;
    out[status] = count ?? 0;
  }
  return out;
}

/** У заявки на площадке и лида разные этапы. Прочитать статусы доступных
 * лидов одним запросом с тем же серверным фильтром офиса. */
export async function tenderLeads(rows: TenderRow[]) {
  const db = serviceClient();
  const leads = new Map<string, { status: string; assigned_staff_id: string | null }>();
  const ids = [...new Set(rows.flatMap((row) => row.lead_id ? [row.lead_id] : []))];
  if (!db || !ids.length) return leads;
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db.from("leads").select("id,status,assigned_staff_id").in("id", ids.slice(i, i + 100));
    if (error) return null;
    for (const lead of data ?? []) leads.set(lead.id, lead);
  }
  return leads;
}

/** «Беру», «Подали», «Не наше», «Вернуть» — любой, кому открыт раздел. */
export async function setTenderStatus(staff: Staff, id: string, status: string, ip: string, previous: string): Promise<boolean> {
  const db = serviceClient();
  if (!db || !isTenderStatus(status) || !isTenderStatus(previous) || status === previous || !/^[0-9a-f-]{36}$/.test(id)) return false;
  const patch: Record<string, unknown> = { status };
  if (status === "taken") Object.assign(patch, { taken_by: staff.id, taken_at: new Date().toISOString() });
  if (status === "new") Object.assign(patch, { taken_by: null, taken_at: null });
  const { data, error } = await db.from("scout_tenders").update(patch).eq("id", id).eq("status", previous).select("id, title").maybeSingle();
  if (error || !data) return false;
  await record("scout.tender_status", { actorStaffId: staff.id, targetType: "tender", targetId: id, meta: { status }, ip });
  return true;
}
