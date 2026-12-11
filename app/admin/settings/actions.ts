"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { record } from "@/lib/admin/audit";
import { requestIp, requireRole, requireSection } from "@/lib/admin/guard";
import { leadOffFromForm } from "@/lib/admin/lead-kinds";
import { notifyOffOf, offFromForm, setLeadKinds, setNotices, setTouchNiches, wants } from "@/lib/admin/notify-prefs";
import { messageWindow } from "@/lib/admin/tasks";
import { nicheOffFromForm } from "@/lib/admin/touch-niches";
import { forgetReserveConfig } from "@/lib/llm/reserve";
import { MAIN_KEY, OPENAI_KEY, checkOpenAiKey, parseMain, parseOpenAiKey } from "@/lib/llm/reserve-keys";
import { esc, sendMessage } from "@/lib/qualify/telegram";
import { appSecret, saveAppSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";

/**
 * Свои «Какие лиды присылать» (lib/admin/lead-kinds.ts). Владелец,
 * 13.11.2026: «Пусть будет возможность самим настроить это всё» — себе
 * каждый, id берётся из сессии, а не из формы.
 */
export async function saveMyLeadKinds(formData: FormData) {
  const staff = await requireSection("/admin/settings");
  const checked = formData.getAll("on").map(String);
  const result = await setLeadKinds(staff.id, leadOffFromForm(checked), staff, await requestIp());
  revalidatePath("/admin/settings");
  redirect(`/admin/settings?done=${result.ok ? "lead_kinds" : "fail_lead_kinds"}#leads`);
}

/**
 * Свои галочки «Что бот присылает» (lib/admin/notify-prefs.ts). Владелец,
 * 09.12.2026: «галочку поставил - приходит, не поставил - бот не присылает.
 * Чтобы каждый настраивал все под себя». Себе каждый, id — из сессии.
 *
 * Снял себе «Новые заявки по очереди» — он больше не в очереди тёплых
 * лидов. Это его выбор, но владелец и руководитель должны об этом знать:
 * им строка под «Отчётами», днём.
 */
export async function saveMyNotices(formData: FormData) {
  const staff = await requireSection("/admin/settings");
  const before = await notifyOffOf(staff.id);
  const off = offFromForm(formData.getAll("on").map(String), staff.role);
  const result = await setNotices(staff.id, off, staff, await requestIp());
  if (result.ok && before !== undefined && wants(before, "queue") && off.includes("queue") && staff.role !== "admin") {
    await tellBosses(`🔕 ${staff.display_name}: в «Настройках» снята галочка «Новые заявки по очереди», тёплые лиды по очереди больше не предлагаются.`);
  }
  revalidatePath("/admin/settings");
  redirect(`/admin/settings?done=${result.ok ? "notices" : "fail_notices"}#bot`);
}

/** Свои ниши порции дня и потока (lib/admin/touch-niches.ts). */
export async function saveMyNiches(formData: FormData) {
  const staff = await requireSection("/admin/settings");
  const checked = formData.getAll("on").map(String);
  const result = await setTouchNiches(staff.id, nicheOffFromForm(checked), staff, await requestIp());
  revalidatePath("/admin/settings");
  redirect(`/admin/settings?done=${result.ok ? "niches" : "fail_niches"}#niches`);
}

/**
 * «Запасная модель»: ключ OpenAI и какую модель звать первой. Только
 * владелец. Ключ пишется в хранилище, только если OpenAI его принял; пустое
 * поле ключ не трогает — меняется только выбор основной. В журнал — имена
 * секретов без значений.
 */
export async function saveReserveKey(formData: FormData) {
  const staff = await requireRole("admin");
  const raw = String(formData.get("key") ?? "").slice(0, 400);
  const main = parseMain(formData.get("main"));
  const saved: string[] = [];
  if (raw.trim()) {
    const key = parseOpenAiKey(raw);
    if (!key) redirect("/admin/settings?r=bad#reserve");
    const check = await checkOpenAiKey(key);
    if (check !== "ok") redirect(`/admin/settings?r=${check}#reserve`);
    if (!(await saveAppSecret(OPENAI_KEY, key))) redirect("/admin/settings?r=failed#reserve");
    saved.push(OPENAI_KEY);
  } else if (main === "openai" && !(await appSecret(OPENAI_KEY))) {
    redirect("/admin/settings?r=nokey#reserve");
  }
  if (!(await saveAppSecret(MAIN_KEY, main === "openai" ? "openai" : null))) redirect("/admin/settings?r=failed#reserve");
  saved.push(MAIN_KEY);
  forgetReserveConfig();
  await record("llm.reserve_saved", { actorStaffId: staff.id, ip: await requestIp(), meta: { keys: saved, main } });
  revalidatePath("/admin/settings");
  redirect("/admin/settings?r=ok#reserve");
}

/** «Проверить ещё раз» — ключ, что уже лежит в хранилище или .env. */
export async function recheckReserveKey() {
  await requireRole("admin");
  const key = await appSecret(OPENAI_KEY);
  if (!key) redirect("/admin/settings?r=empty#reserve");
  redirect(`/admin/settings?r=${await checkOpenAiKey(key)}#reserve`);
}

/** Владельцу и руководителю — под галочкой «Отчёты», только днём. */
async function tellBosses(text: string): Promise<void> {
  if (!messageWindow(new Date())) return;
  const db = serviceClient();
  if (!db) return;
  const { data } = await db
    .from("staff")
    .select("telegram_user_id, notify_off")
    .eq("is_active", true)
    .in("role", ["admin", "head"]);
  for (const r of data ?? []) {
    if (!Number(r.telegram_user_id) || !wants((r.notify_off as string[] | null) ?? [], "reports")) continue;
    await sendMessage(Number(r.telegram_user_id), esc(text)).catch((e) => console.error("настройки: строка владельцу не ушла", e));
  }
}
