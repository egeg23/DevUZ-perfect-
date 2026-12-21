import { currentOffice } from "@/lib/admin/office-context";
import { serviceClient } from "@/lib/supabase";

/** Общие каналы привязаны к Узбекистану и Грузии. */
export async function salesChat(): Promise<string> {
  return (await currentOffice()) === "pl" ? "" : (process.env.TELEGRAM_SALES_CHAT_ID ?? "").trim();
}

export async function allowsTelegramChat(chat: string | number): Promise<boolean> {
  const id = String(chat).trim();
  if (!/^[1-9]\d*$/.test(id)) return (await currentOffice()) !== "pl";
  const shared = id === process.env.TELEGRAM_SALES_CHAT_ID?.trim() || id === process.env.TELEGRAM_SCOUT_CHANNEL_ID?.trim();
  if (!shared || (await currentOffice()) !== "pl") return true;
  // В конфигурации старой команды чат продаж может совпадать с личкой владельца.
  const db = serviceClient();
  if (!db) return false;
  const { data } = await db.from("staff")
    .select("id")
    .eq("telegram_user_id", id)
    .eq("is_active", true)
    .eq("role", "admin")
    .maybeSingle();
  return Boolean(data);
}

/**
 * В адресатах могут остаться сохранённые раньше чаты (повторные отправки,
 * изменения статуса). Даже для владельца область рассылки определяет лид.
 * Фильтр стоит до Telegram, push, колокольчика и сохранения копий.
 */
export async function leadTargets(leadId: string, requested: readonly string[]): Promise<string[]> {
  const ids = [...new Set(requested.map((id) => id.trim()).filter(Boolean))];
  if (!ids.length) return [];

  const scope = await currentOffice();
  const db = serviceClient();
  // Сайт без настроенной базы по-прежнему принимает заявки в свою продажу.
  if (!db) return scope === "uz_ge" ? ids : [];

  let office = scope === "pl" ? "pl" : "uz_ge";
  if (leadId && leadId !== "unsaved") {
    const { data, error } = await db.from("leads").select("office").eq("id", leadId).maybeSingle();
    if (error || (data?.office !== "uz_ge" && data?.office !== "pl")) return [];
    if (scope !== "all" && scope !== data.office) return [];
    office = data.office;
  }

  const allowed = new Set<string>();
  const sales = (process.env.TELEGRAM_SALES_CHAT_ID ?? "").trim();
  if (office === "uz_ge" && /^(-\d+|@\w+)$/.test(sales)) allowed.add(sales);
  const privateIds = ids.filter((id) => /^[1-9]\d*$/.test(id));
  if (privateIds.length) {
    const { data, error } = await db.from("staff")
      .select("telegram_user_id, office, role")
      .eq("is_active", true)
      .in("telegram_user_id", privateIds);
    if (!error) {
      for (const row of data ?? []) {
        if (row.office === office || row.role === "admin") allowed.add(String(row.telegram_user_id));
      }
    }
  }
  return ids.filter((id) => allowed.has(id));
}
