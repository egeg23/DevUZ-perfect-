import { todayInTashkent } from "@/lib/admin/pulse";
import { messageWindow } from "@/lib/admin/tasks";
import { STT_DAY_PREFIX } from "@/lib/callhelper/stt-meter";
import { sttFetch } from "@/lib/callhelper/stt-road";
import {
  BALANCE_SNAPSHOT,
  BILLING_ACCOUNT,
  BILLING_SA_KEY,
  IAM_URL,
  avgDailyRub,
  balanceAlertText,
  balanceOf,
  billingUrl,
  billingVerdict,
  buildJwt,
  daysLeft,
  iamVerdict,
  parseSaKey,
  pastDays,
  readSnapshot,
  shouldAlert,
  type Balance,
  type BalanceError,
  type BalanceSnapshot,
  type SaKey,
} from "@/lib/callhelper/yandex-balance";
import { sendMessage } from "@/lib/qualify/telegram";
import { appSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";

/**
 * Баланс Яндекс Облака: сеть, хранилище, снимок и ежедневная проверка из
 * свипа. Расчёт — `yandex-balance.ts`. Яндекс — напрямую, мимо прокси за
 * границей (`sttFetch`), как распознавание. Ни ключ, ни IAM-токен никуда не
 * пишутся: в снимке — только остаток, расход и слово об ошибке.
 */

export type BalanceResult = { ok: true; value: Balance } | { ok: false; error: BalanceError };

/** Спросить остаток: JWT → IAM-токен → BillingAccount.Get. */
export async function fetchBalance(account: string, key: SaKey): Promise<BalanceResult> {
  try {
    const iam = await sttFetch(IAM_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jwt: buildJwt(key) }),
      signal: AbortSignal.timeout(10_000),
    });
    const iamBad = iamVerdict(iam.status);
    if (iamBad) {
      await iam.body?.cancel().catch(() => undefined);
      return { ok: false, error: iamBad };
    }
    const token = String(((await iam.json().catch(() => null)) as { iamToken?: unknown } | null)?.iamToken ?? "");
    if (!token) return { ok: false, error: "down" };
    const res = await sttFetch(billingUrl(account), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    const bad = billingVerdict(res.status);
    if (bad) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, error: bad };
    }
    const value = balanceOf(await res.json().catch(() => null));
    return value ? { ok: true, value } : { ok: false, error: "down" };
  } catch {
    return { ok: false, error: "down" };
  }
}

/** Задано ли — без значений. */
export async function billingState(): Promise<{ account: boolean; key: boolean }> {
  const [account, key] = await Promise.all([appSecret(BILLING_ACCOUNT), appSecret(BILLING_SA_KEY)]);
  return { account: !!account, key: !!key };
}

async function storedKeys(): Promise<{ account: string; key: SaKey } | null> {
  const [account, json] = await Promise.all([appSecret(BILLING_ACCOUNT), appSecret(BILLING_SA_KEY)]);
  const key = json ? parseSaKey(json) : null;
  return account && key ? { account, key } : null;
}

/** Средний расход на распознавание за 7 полных дней — из счётчика `stt-meter.ts`. */
export async function avgSttRub(now: Date): Promise<number> {
  const db = serviceClient();
  if (!db) return 0;
  const keys = pastDays(now).map((d) => STT_DAY_PREFIX + d);
  const { data } = await db.from("stats_snapshots").select("key, payload").in("key", keys);
  const units: Record<string, number> = {};
  for (const row of data ?? []) units[String(row.key).slice(STT_DAY_PREFIX.length)] = Number((row.payload as { units?: unknown } | null)?.units) || 0;
  return avgDailyRub(units, now);
}

export async function loadSnapshot(): Promise<BalanceSnapshot | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("stats_snapshots").select("payload").eq("key", BALANCE_SNAPSHOT).maybeSingle();
  return readSnapshot(data?.payload);
}

async function saveSnapshot(snap: BalanceSnapshot): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const { error } = await db
    .from("stats_snapshots")
    .upsert({ key: BALANCE_SNAPSHOT, payload: snap, computed_at: snap.at }, { onConflict: "key" });
  if (error) console.error("callhelper: снимок баланса Яндекса не записан —", error.message);
}

/** Спросить и записать снимок; день и отметку «сказано» сохраняем из прошлого. */
async function refresh(account: string, key: SaKey, now: Date, prev: BalanceSnapshot | null, day?: string): Promise<BalanceSnapshot> {
  const got = await fetchBalance(account, key);
  const base = { at: now.toISOString(), day: day ?? prev?.day, alerted: prev?.alerted };
  const snap: BalanceSnapshot = got.ok
    ? await avgSttRub(now).then((avg) => ({ ...base, balance: got.value.balance, currency: got.value.currency, avg, days: daysLeft(got.value.balance, avg) }))
    : { ...base, balance: prev?.balance, currency: prev?.currency, avg: prev?.avg, days: prev?.days ?? null, error: got.error };
  await saveSnapshot(snap);
  return snap;
}

/** Сразу после сохранения ключа: снимок, без строки в бот. */
export async function refreshWith(account: string, key: SaKey, now: Date = new Date()): Promise<BalanceSnapshot> {
  return refresh(account, key, now, await loadSnapshot());
}

/** «Проверить сейчас» — тем ключом, что в хранилище. null — ключей нет. */
export async function refreshStored(now: Date = new Date()): Promise<BalanceSnapshot | null> {
  const keys = await storedKeys();
  return keys ? refresh(keys.account, keys.key, now, await loadSnapshot()) : null;
}

/**
 * Свип: раз в день по Ташкенту, только с 08:00 до 21:00 (строка владельцу
 * уходит в той же проверке). Ключей нет — молча ничего. Яндекс отказал —
 * слово в снимке, видно в блоке, в бот ничего. Денег на 3 дня или меньше
 * (или ≤ 300 ₽) — строка только владельцу (роль admin), раз в день.
 */
export async function checkYandexBalance(now: Date = new Date()): Promise<"skip" | "checked" | "alerted"> {
  if (!messageWindow(now)) return "skip";
  const db = serviceClient();
  if (!db) return "skip";
  const day = todayInTashkent(now);
  const prev = await loadSnapshot();
  if (prev?.day === day) return "skip";
  const keys = await storedKeys();
  if (!keys) return "skip";
  const { data: claimed, error } = await db
    .from("daily_claims")
    .upsert({ job: "callhelper-balance", day }, { onConflict: "job,day", ignoreDuplicates: true })
    .select("job");
  if (error || !claimed?.length) return "skip";

  const snap = await refresh(keys.account, keys.key, now, prev, day);
  if (snap.error || snap.balance === undefined || snap.alerted === day) return "checked";
  const balance: Balance = { balance: snap.balance, currency: snap.currency ?? "RUB" };
  if (!shouldAlert(balance, snap.days ?? null)) return "checked";

  const { data: owners } = await db.from("staff").select("telegram_user_id").eq("is_active", true).eq("role", "admin");
  const text = balanceAlertText(balance, snap.days ?? null);
  let sent = 0;
  for (const o of owners ?? []) {
    const chat = Number(o.telegram_user_id);
    if (chat && (await sendMessage(chat, text))) sent += 1;
  }
  if (sent) await saveSnapshot({ ...snap, alerted: day });
  return sent ? "alerted" : "checked";
}
