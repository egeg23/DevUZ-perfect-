import { currentOffice, type Office } from "@/lib/admin/office-context";

export const OFFICE_TABLES = new Set([
  "staff", "leads", "prospects", "projects", "staff_tasks",
  "staff_task_events", "staff_bell", "staff_broadcasts", "scout_signals", "scout_tenders",
  "scout_chats", "lead_messages", "lead_notices", "lead_offers", "lead_reminders",
  "lead_streams", "lead_transfers", "project_payments", "project_shares", "outreach_messages",
  "outreach_edits", "touch_portions", "talk_reviews", "sales_marks", "mockup_offers",
  "letter_texts", "protos", "proto_codes", "proto_views", "contracts",
  "contract_invoices", "orders", "tg_account_staff", "tg_accounts", "push_subscriptions",
  "panel_presence", "panel_usage", "learn_attempts", "reviews", "plans",
  "payouts", "team_invites", "team_news_sent", "voice_notes", "maps_campaigns",
  "maps_places", "bot_text_edits", "audit_events",
]);

// Служебные записи входа проверяются по подписанному/одноразовому токену.
// Доступ к дневнику аудита в PL нужен только для добавления записи.
const AUTH = new Set(["login_tokens", "staff_sessions", "app_login_codes"]);
const LOCAL_RPC = new Set(["bump_panel_usage", "tick_panel_presence", "app_secret"]);
const SHARED = new Set(["staff", "push_subscriptions"]);

function rejected() {
  return Response.json({ code: "42501", message: "Office access denied" }, { status: 403 });
}

/** Сервер сам задаёт фильтр, его нет в параметрах, принимаемых от клиента.
 * PostgREST применяет его также к count, HEAD, PATCH и DELETE. Вставки,
 * upsert и связи с записями других офисов проверяет триггер базы.
 */
export function officeFetch(send: typeof fetch, resolve: () => Promise<Office> = currentOffice): typeof fetch {
  return async (input, init) => {
    const original = input instanceof Request ? input : null;
    const url = new URL(original?.url ?? String(input));
    if (!url.pathname.startsWith("/rest/v1/")) return send(input, init);
    const table = decodeURIComponent(url.pathname.slice("/rest/v1/".length));
    if (AUTH.has(table)) return send(input, init);
    const office = await resolve();
    const method = (init?.method ?? original?.method ?? "GET").toUpperCase();
    const read = method === "GET" || method === "HEAD";
    const headers = new Headers(init?.headers ?? original?.headers);
    headers.set("x-devuz-office", office);
    if (office === "pl" && table === "audit_events" && method !== "POST") return rejected();
    if (office !== "all" && OFFICE_TABLES.has(table)) {
      if (method !== "POST") {
        url.searchParams.set("office", (read && SHARED.has(table)) ? "in.(" + office + ",all)" : "eq." + office);
        // Встроенные связи с автором/владельцем — отдельная выборка PostgREST.
        const selection = url.searchParams.get("select") ?? "";
        if (/staff!/.test(selection)) url.searchParams.set("staff.office", "in.(" + office + ",all)");
        if (/staff:staff_id/.test(selection)) url.searchParams.set("staff.office", "in.(" + office + ",all)");
        if (/payer:paid_by/.test(selection)) url.searchParams.set("payer.office", "in.(" + office + ",all)");
      }
    } else if (office === "pl") {
      if (table === "stats_snapshots" && read) {
        url.searchParams.append("key", "like.section-on:*");
      } else if (table === "help_videos" && read) {
        // Общие инструкции. Перед выдачей подписи проверяем права на раздел.
      } else if (!table.startsWith("rpc/") || !LOCAL_RPC.has(table.slice(4))) return rejected();
    }
    const next = { ...init, headers, cache: "no-store" as const };
    return send(original ? new Request(url, original) : url.toString(), next);
  };
}
