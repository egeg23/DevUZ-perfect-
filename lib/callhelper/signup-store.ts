import { CALLHELPER_CABINET_PATH, CALLHELPER_PAGE_PATH } from "@/content/callhelper-page";
import { CALLHELPER_EXT_PATH } from "@/content/callhelper-extension";
import { messageWindow } from "@/lib/admin/tasks";
import { esc, sendMessage } from "@/lib/qualify/telegram";
import { absoluteUrl } from "@/lib/seo";
import { serviceClient } from "@/lib/supabase";

import { hashPassword } from "./account";
import { openSession } from "./account-store";
import { createOrg } from "./orgs-admin";
import { taxLabel } from "./party";
import { CODE_SENDS, CODE_TRIES, SIGNUP_BOT, codeAlive, codeFits, codeHash, newCode, newSignupToken, pendingAlive, readPending, type Pending, type SignupForm } from "./signup";
import { signupOpenAt } from "./tariffs";
import { TRIAL, TRIAL_REPEAT_DAYS, ipPrint, normPhone, trialVerdict, type TrialSeen, type TrialVerdict } from "./trial";

/**
 * База регистрации CallHelper (lib/callhelper/signup.ts): выключатель
 * владельца, незаконченные регистрации (`stats_snapshots`) и выданные
 * пробные (`callhelper_trials`, миграция 0196).
 */

const OPEN_KEY = "callhelper-signup-open";
const PENDING = "callhelper-signup:";
const BY_CHAT = "callhelper-signup-chat:";

/**
 * Открыта ли регистрация. До запуска закрыта, с минуты запуска
 * (CALLHELPER_LAUNCH_AT) открыта сама; выключатель владельца в разделе
 * CallHelper главнее даты (signupOpenAt).
 */
export async function signupOpen(now: Date = new Date()): Promise<boolean> {
  const db = serviceClient();
  if (!db) return signupOpenAt(now.getTime(), null);
  const { data } = await db.from("stats_snapshots").select("payload, computed_at").eq("key", OPEN_KEY).maybeSingle();
  const open = (data?.payload as { open?: unknown } | null)?.open;
  return signupOpenAt(now.getTime(), data ? { open, at: data.computed_at as string | null } : null);
}

export async function setSignupOpen(open: boolean, now: Date = new Date()): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { error } = await db.from("stats_snapshots").upsert({ key: OPEN_KEY, payload: { open }, computed_at: now.toISOString() }, { onConflict: "key" });
  return !error;
}

/** Адрес хранится отпечатком; соль — секрет сервера, которого нет в репозитории. */
export function signupIpHash(ip: string): string {
  return ipPrint(ip, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "callhelper");
}

export async function savePending(form: SignupForm, ipHash: string, device: string, now: Date = new Date()): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;
  const token = newSignupToken();
  const payload: Pending = { ...form, token, ipHash, device, at: now.getTime() };
  const { error } = await db.from("stats_snapshots").insert({ key: `${PENDING}${token}`, payload, computed_at: now.toISOString() });
  if (error) {
    console.error("callhelper: регистрация не записана", error.message);
    return null;
  }
  return token;
}

async function pendingByToken(token: string): Promise<Pending | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("stats_snapshots").select("payload").eq("key", `${PENDING}${token}`).maybeSingle();
  return readPending(data?.payload);
}

/** `/start ch<токен>`: чат запомнен за регистрацией. Возвращает её или причину. */
export async function bindSignupChat(token: string, chat: number, now: Date = new Date()): Promise<Pending | "stale" | "closed"> {
  if (!(await signupOpen())) return "closed";
  const db = serviceClient();
  const pending = await pendingByToken(token);
  if (!db || !pending || !pendingAlive(pending, now.getTime())) return "stale";
  const { error } = await db.from("stats_snapshots").upsert({ key: `${BY_CHAT}${chat}`, payload: { token }, computed_at: now.toISOString() }, { onConflict: "key" });
  return error ? "stale" : pending;
}

/** Ждёт ли этот чат подтверждения номера. Дешёвая проверка перед разбором контакта. */
export async function signupWaits(chat: number): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { data } = await db.from("stats_snapshots").select("key").eq("key", `${BY_CHAT}${chat}`).maybeSingle();
  return !!data;
}

async function seenTrials(inn: string, phone: string, tg: number, now: number): Promise<TrialSeen[] | null> {
  const db = serviceClient();
  if (!db) return null;
  const cols = "inn, phone, tg_id, ip_hash, device, created_at";
  // Значения — цифры и латиница: налоговый номер и телефон прошли проверку, Telegram — число.
  const same = await db.from("callhelper_trials").select(cols).or(`${inn ? `inn.eq.${inn},` : ""}phone.eq.${phone},tg_id.eq.${tg}`).limit(50);
  const recent = await db
    .from("callhelper_trials")
    .select(cols)
    .gte("created_at", new Date(now - TRIAL_REPEAT_DAYS * 86_400_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(2000);
  if (same.error || recent.error) return null;
  return [...(same.data ?? []), ...(recent.data ?? [])].map((r) => ({
    inn: String(r.inn ?? ""),
    phone: String(r.phone ?? ""),
    tg: r.tg_id ? String(r.tg_id) : null,
    ipHash: String(r.ip_hash ?? ""),
    device: String(r.device ?? ""),
    at: Date.parse(String(r.created_at)),
  }));
}

type Refusal = Exclude<TrialVerdict, { ok: true }>["reason"];

async function verdictOf(p: Pending, phone: string, tg: number, now: Date): Promise<TrialVerdict | null> {
  const seen = await seenTrials(p.inn, phone, tg, now.getTime());
  return seen && trialVerdict({ party: p.party, inn: p.inn, phone, tg: String(tg), ipHash: p.ipHash, device: p.device }, seen, now.getTime());
}

export type CodeSent = { ok: true; code: string; phone: string; url: string } | { ok: false; reason: Refusal | "stale" | "closed" | "many" | "failed" };

/**
 * Человек поделился своим номером: правила пробного и код для сайта. Нажал
 * кнопку ещё раз — приходит новый код, прежний больше не действует.
 */
export async function sendSignupCode(chat: number, tgId: number, phoneRaw: string, now: Date = new Date()): Promise<CodeSent> {
  const db = serviceClient();
  if (!db) return { ok: false, reason: "failed" };
  if (!(await signupOpen())) return { ok: false, reason: "closed" };
  const phone = normPhone(phoneRaw);
  if (!phone) return { ok: false, reason: "phone" };
  const { data: bound } = await db.from("stats_snapshots").select("payload").eq("key", `${BY_CHAT}${chat}`).maybeSingle();
  const token = String((bound?.payload as { token?: unknown } | null)?.token ?? "");
  const pending = token ? await pendingByToken(token) : null;
  if (!pending || !pendingAlive(pending, now.getTime())) {
    await db.from("stats_snapshots").delete().eq("key", `${BY_CHAT}${chat}`);
    return { ok: false, reason: "stale" };
  }
  const verdict = await verdictOf(pending, phone, tgId, now);
  if (!verdict) return { ok: false, reason: "failed" };
  if (!verdict.ok) {
    await db.from("stats_snapshots").delete().in("key", [`${PENDING}${token}`, `${BY_CHAT}${chat}`]);
    return { ok: false, reason: verdict.reason };
  }
  const sends = (pending.code?.sends ?? 0) + 1;
  if (sends > CODE_SENDS) return { ok: false, reason: "many" };
  const code = newCode();
  const payload: Pending = { ...pending, at: now.getTime(), code: { hash: codeHash(token, code), at: now.getTime(), tries: 0, sends, phone, tg: tgId, chat } };
  const { error } = await db.from("stats_snapshots").update({ payload, computed_at: now.toISOString() }).eq("key", `${PENDING}${token}`);
  if (error) return { ok: false, reason: "failed" };
  return { ok: true, code, phone, url: absoluteUrl(`ru/${CALLHELPER_PAGE_PATH}?code=${token}#start`) };
}

export type SignupDone =
  | { ok: true; key: string; phone: string; session: string | null }
  | { ok: false; reason: "stale" | "closed" | "code" | "tries" | "used" | "failed" };

/**
 * Код с сайта и пароль: кабинет заводится здесь. Попытка считается до сверки
 * условным обновлением, поэтому подбором в несколько потоков лимит не обойти;
 * заявка забирается удалением строки — второе нажатие второго кабинета не заведёт.
 */
export async function confirmSignup(token: string, code: string, password: string, now: Date = new Date()): Promise<SignupDone> {
  const db = serviceClient();
  if (!db) return { ok: false, reason: "failed" };
  if (!(await signupOpen())) return { ok: false, reason: "closed" };
  const p = await pendingByToken(token);
  if (!p?.code || !pendingAlive(p, now.getTime())) return { ok: false, reason: "stale" };
  if (!codeAlive(p.code, now.getTime())) return { ok: false, reason: p.code.tries >= CODE_TRIES ? "tries" : "stale" };
  const key = `${PENDING}${token}`;
  const counted = await db
    .from("stats_snapshots")
    .update({ payload: { ...p, code: { ...p.code, tries: p.code.tries + 1 } } })
    .eq("key", key)
    .eq("payload->code->>tries", String(p.code.tries))
    .eq("payload->code->>hash", p.code.hash)
    .select("key");
  if (counted.error) return { ok: false, reason: "failed" };
  if (!counted.data?.length || !codeFits(token, p.code, code)) return { ok: false, reason: p.code.tries + 1 >= CODE_TRIES ? "tries" : "code" };

  const { phone, tg, chat } = p.code;
  const claimed = await db.from("stats_snapshots").delete().eq("key", key).select("key");
  if (claimed.error || !claimed.data?.length) return { ok: false, reason: "stale" };
  // Не завёлся — заявка возвращается, тот же код можно ввести ещё раз.
  const giveBack = async (reason: "failed"): Promise<SignupDone> => {
    await db.from("stats_snapshots").insert({ key, payload: p, computed_at: now.toISOString() });
    return { ok: false, reason };
  };
  // Пока человек вводил код, пробный мог взять он же с другой вкладки.
  const verdict = await verdictOf(p, phone, tg, now);
  if (!verdict) return giveBack("failed");
  const taken = await db.from("callhelper_orgs").select("id").eq("login", phone).maybeSingle();
  if (taken.error) return giveBack("failed");
  if (!verdict.ok || taken.data) return { ok: false, reason: "used" };

  // Строка пробного пишется раньше ключа: ключ без неё дал бы компании второй пробный.
  const trial = await db
    .from("callhelper_trials")
    .insert({ company: p.company, party: p.party, inn: p.inn || null, phone, tg_id: tg, ip_hash: p.ipHash, device: p.device })
    .select("id")
    .maybeSingle();
  if (trial.error || !trial.data) return giveBack("failed");
  const made = await createOrg({
    name: p.company,
    contact: [p.party === "person" ? "физлицо" : p.name, `+${phone}`, p.inn && `${taxLabel(p.inn)} ${p.inn}`].filter(Boolean).join(" · ").slice(0, 200),
    plan: "trial",
    operators: 1,
    staffId: null,
    account: { login: phone, passHash: hashPassword(password), phone, party: p.party, inn: p.inn, ownerName: p.name },
  });
  if (!made) {
    await db.from("callhelper_trials").delete().eq("id", trial.data.id);
    return giveBack("failed");
  }
  await db.from("callhelper_trials").update({ org_id: made.id }).eq("id", trial.data.id);
  await db.from("stats_snapshots").delete().eq("key", `${BY_CHAT}${chat}`);
  // Ключ — секрет: без пуша и колокольчика, если регистрируется сотрудник.
  await sendMessage(chat, doneText(made.key, phone), { mirror: false }).catch(() => undefined);
  await tellOwnerSignup(p.company, now).catch((error) => console.error("callhelper: строка владельцу о регистрации", error));
  return { ok: true, key: made.key, phone, session: await openSession(made.id, now) };
}

export function doneText(key: string, phone: string): string {
  return SIGNUP_BOT.done(key, phone, TRIAL.days, TRIAL.minutes, absoluteUrl(`ru/${CALLHELPER_EXT_PATH}`), absoluteUrl(`ru/${CALLHELPER_CABINET_PATH}`));
}

/** Строка владельцу (только роль admin), 08:00–21:00 по Ташкенту. Ключа в ней нет. */
export async function tellOwnerSignup(company: string, now: Date = new Date()): Promise<void> {
  if (!messageWindow(now)) return;
  const db = serviceClient();
  if (!db) return;
  const { data } = await db.from("staff").select("telegram_user_id").eq("is_active", true).eq("role", "admin");
  const text = `📞 CallHelper: новый колл-центр на пробном\n${esc(company)}\nСписок: ${absoluteUrl("admin/callhelper")}?tab=clients`;
  for (const s of data ?? []) {
    const chat = Number(s.telegram_user_id);
    if (chat) await sendMessage(chat, text);
  }
}
