import { CALLHELPER_CABINET_PATH } from "@/content/callhelper-page";
import { record } from "@/lib/admin/audit";
import { esc } from "@/lib/qualify/telegram";
import { absoluteUrl } from "@/lib/seo";
import { serviceClient } from "@/lib/supabase";

import { resetPassword } from "./account-store";
import { RESET_BOT, phoneMatches, readReset, resetAlive, type ResetPending } from "./reset";
import { newSignupToken } from "./signup";

/**
 * База восстановления пароля CallHelper (reset.ts): заявка и чат, который
 * ждёт номер, — строками `stats_snapshots`. Номера кабинета: `phone` самого
 * колл-центра (покупка) и номер из его пробного (`callhelper_trials`).
 */

const PENDING = "callhelper-reset:";
const BY_CHAT = "callhelper-reset-chat:";

/** Заявка заводится на любую почту: ответ сайта не выдаёт, есть ли такой кабинет. */
export async function startReset(login: string, now: Date = new Date()): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const token = newSignupToken();
  const payload: ResetPending = { token, login, at: now.getTime() };
  const { error } = await db.from("stats_snapshots").insert({ key: `${PENDING}${token}`, payload, computed_at: now.toISOString() });
  return error ? null : token;
}

async function pendingByToken(token: string): Promise<ResetPending | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("stats_snapshots").select("payload").eq("key", `${PENDING}${token}`).maybeSingle();
  return readReset(data?.payload);
}

/** `/start chp<токен>`: чат запомнен за заявкой. */
export async function bindResetChat(token: string, chat: number, now: Date = new Date()): Promise<boolean> {
  const db = serviceClient();
  const pending = await pendingByToken(token);
  if (!db || !pending || !resetAlive(pending, now.getTime())) return false;
  const { error } = await db.from("stats_snapshots").upsert({ key: `${BY_CHAT}${chat}`, payload: { token }, computed_at: now.toISOString() }, { onConflict: "key" });
  return !error;
}

export async function resetWaits(chat: number): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { data } = await db.from("stats_snapshots").select("key").eq("key", `${BY_CHAT}${chat}`).maybeSingle();
  return !!data;
}

export type ResetDone = { ok: true; text: string } | { ok: false; reason: "stale" | "nomatch" | "failed" };

/**
 * Человек поделился своим номером. Заявка одноразовая: строки чата и заявки
 * удаляются до проверки, второй попытки с той же ссылкой нет.
 */
export async function finishReset(chat: number, phoneRaw: string, now: Date = new Date()): Promise<ResetDone> {
  const db = serviceClient();
  if (!db) return { ok: false, reason: "failed" };
  const claimed = await db.from("stats_snapshots").delete().eq("key", `${BY_CHAT}${chat}`).select("payload");
  const token = String((claimed.data?.[0]?.payload as { token?: unknown } | undefined)?.token ?? "");
  const pending = token ? await pendingByToken(token) : null;
  if (token) await db.from("stats_snapshots").delete().eq("key", `${PENDING}${token}`);
  if (!pending || !resetAlive(pending, now.getTime())) return { ok: false, reason: "stale" };

  const org = await db.from("callhelper_orgs").select("id, login, phone, active").eq("login", pending.login).maybeSingle();
  if (org.error) return { ok: false, reason: "failed" };
  if (!org.data || org.data.active === false) return { ok: false, reason: "nomatch" };
  const trials = await db.from("callhelper_trials").select("phone").eq("org_id", org.data.id).limit(5);
  const known = [org.data.phone as string | null, ...((trials.data ?? []).map((t) => String(t.phone ?? "")))];
  if (!phoneMatches(phoneRaw, known)) return { ok: false, reason: "nomatch" };

  const password = await resetPassword(String(org.data.id));
  if (!password) return { ok: false, reason: "failed" };
  await record("callhelper.password_self_reset", { meta: { org: org.data.id } }).catch(() => {});
  return { ok: true, text: RESET_BOT.done(esc(pending.login), password, absoluteUrl(`ru/${CALLHELPER_CABINET_PATH}`)) };
}
