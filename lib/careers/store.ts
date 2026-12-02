import { record } from "@/lib/admin/audit";
import type { Staff } from "@/lib/admin/session";
import { messageWindow } from "@/lib/admin/tasks";
import { sendForId } from "@/lib/qualify/telegram";
import { absoluteUrl } from "@/lib/seo";
import { serviceClient } from "@/lib/supabase";

import {
  JOB_PREFIX,
  botEntry,
  jobCard,
  jobKey,
  jobModeOn,
  jobMoreCard,
  mergeJob,
  readJob,
  sortJobs,
  wantsJob,
  type JobEntry,
  type JobRow,
} from "./apply";

/**
 * База откликов «Работа у нас» (lib/careers/apply.ts) и карточки владельцу и
 * руководителю. Только `stats_snapshots`: отклик не лид.
 */

export type StoredJob = JobRow & { key: string };

const LIST_URL = () => `${absoluteUrl("admin/candidates")}#jobs`;

async function load(key: string): Promise<JobRow | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data } = await db.from("stats_snapshots").select("payload").eq("key", key).maybeSingle();
  return readJob(data?.payload);
}

export async function saveJob(entry: JobEntry, now: Date = new Date()): Promise<StoredJob | null> {
  const db = serviceClient();
  if (!db) return null;
  const key = jobKey(entry);
  const row = mergeJob(await load(key), entry, now);
  const { error } = await db
    .from("stats_snapshots")
    .upsert({ key, payload: row, computed_at: now.toISOString() }, { onConflict: "key" });
  if (error) {
    console.error("careers: отклик не записан", error.message);
    return null;
  }
  return { ...row, key };
}

export async function listJobs(): Promise<StoredJob[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data, error } = await db.from("stats_snapshots").select("key, payload").like("key", `${JOB_PREFIX}%`).limit(300);
  if (error) return [];
  const rows: StoredJob[] = [];
  for (const r of data ?? []) {
    const row = readJob(r.payload);
    if (row) rows.push({ ...row, key: String(r.key) });
  }
  return sortJobs(rows);
}

/** Убрать отклик из списка. Ключ приходит из формы — берём только свой префикс. */
export async function dropJob(key: string, staff: Staff, ip: string): Promise<boolean> {
  const db = serviceClient();
  if (!db || !/^job-app:[0-9a-f]{20}$/.test(key)) return false;
  const row = await load(key);
  if (!row) return false;
  const { error } = await db.from("stats_snapshots").delete().eq("key", key);
  if (error) return false;
  await record("candidate.application_dropped", {
    actorStaffId: staff.id,
    targetType: "candidate",
    targetId: key.slice(JOB_PREFIX.length),
    meta: { source: row.source, name: row.name, first_at: row.first_at },
    ip,
  });
  return true;
}

type Reader = { chat: number };

/** Кому карточки: владелец и руководитель (слово владельца: «мне и Александру»). */
async function readers(): Promise<Reader[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data } = await db.from("staff").select("telegram_user_id").eq("is_active", true).in("role", ["admin", "head"]);
  return (data ?? []).map((r) => ({ chat: Number(r.telegram_user_id) })).filter((r) => r.chat);
}

/**
 * Сообщение каждому читателю. Кандидат из бота — номер сообщения пишется в
 * `bot_inbox_notices`: ответ на карточку уйдёт ему от бота тем же путём,
 * что ответ на «📩 Обращение в бота» (relayInboxReply).
 */
async function sendToReaders(text: string, clientChat: number | null): Promise<number> {
  const db = serviceClient();
  let sent = 0;
  for (const reader of await readers()) {
    if (reader.chat === clientChat) continue;
    const id = await sendForId(reader.chat, text);
    if (!id) continue;
    sent += 1;
    if (db && clientChat) {
      await db.from("bot_inbox_notices").insert({ staff_chat: reader.chat, message_id: id, client_chat: clientChat });
    }
  }
  return sent;
}

/**
 * Карточка отклика. Ночью (21:00–08:00) ничего: `told_at` остаётся пустым, и
 * утром её досылает свип. Строка сначала забирается (told_at), потом
 * отправляется: два прохода разом одну карточку дважды не пошлют.
 */
export async function tellJob(key: string, now: Date = new Date()): Promise<boolean> {
  if (!messageWindow(now)) return false;
  const db = serviceClient();
  if (!db) return false;
  const row = await load(key);
  if (!row || row.told_at) return false;
  const stamp = now.toISOString();
  const { data: claimed } = await db
    .from("stats_snapshots")
    .update({ payload: { ...row, told_at: stamp } })
    .eq("key", key)
    .filter("payload->>told_at", "is", null)
    .select("key");
  if (!claimed?.length) return false;
  const sent = await sendToReaders(jobCard(row, LIST_URL()), row.chat).catch((error) => {
    console.error("careers: карточка не ушла", error);
    return 0;
  });
  if (!sent) {
    // Никому не дошло — вернём в ожидание, свип попробует ещё раз.
    await db.from("stats_snapshots").update({ payload: { ...row, told_at: null } }).eq("key", key);
    return false;
  }
  return true;
}

/** Свип: отклики, которые пришли ночью или не дошли с первого раза. */
export async function sendPendingJobs(now: Date = new Date()): Promise<number> {
  if (!messageWindow(now)) return 0;
  const db = serviceClient();
  if (!db) return 0;
  const { data, error } = await db
    .from("stats_snapshots")
    .select("key")
    .like("key", `${JOB_PREFIX}%`)
    .filter("payload->>told_at", "is", null)
    .limit(10);
  if (error || !data?.length) return 0;
  let sent = 0;
  for (const r of data) if (await tellJob(String(r.key), now)) sent += 1;
  return sent;
}

/**
 * Бот: человек пишет, что хочет работать в студии.
 *
 * Первое такое сообщение заводит отклик, следующие 48 часов его сообщения
 * дописываются к отклику, а не идут первичке: иначе модель расспрашивает
 * его как клиента и записывает отказом. Кто сейчас дописывает — в памяти
 * процесса; после выкатки память пуста, и первый раз спрашиваем базу.
 *
 * true — сообщение разобрано здесь, первичке его не отдавать.
 */
const inMode = new Map<number, number>();
const LEFT = -1;

export type JobBotDeps = {
  reply: (text: string) => Promise<unknown>;
  texts: { first: string; more: string };
  /** С кандидатом уже переписывается человек (ответил на карточку) — бот не встревает. */
  humanHolds?: () => Promise<boolean>;
};

export async function handleJobText(
  input: { chat: number; username: string | null; name: string; text: string; locale: string; cold: boolean },
  deps: JobBotDeps,
  now: Date = new Date(),
): Promise<boolean> {
  const entry = botEntry(input);
  const key = jobKey(entry);
  const mark = inMode.get(input.chat);
  let active = false;
  if (mark === LEFT) active = false;
  else if (mark !== undefined) active = jobModeOn({ at: new Date(mark).toISOString() }, now);
  else if (input.cold) active = jobModeOn(await load(key).catch(() => null), now);

  if (!active && !wantsJob(input.text)) return false;

  const row = await saveJob(entry, now);
  if (!row) return false;
  inMode.set(input.chat, now.getTime());

  const quiet = active && deps.humanHolds ? await deps.humanHolds().catch(() => false) : false;
  if (!quiet) await deps.reply(active ? deps.texts.more : deps.texts.first);

  if (!active) {
    await tellJob(row.key, now).catch((error) => console.error("careers: карточка", error));
    return true;
  }
  // Дописал днём — короткой строкой сразу; ночью — утром вся карточка.
  if (messageWindow(now)) {
    const db = serviceClient();
    const sent = await sendToReaders(jobMoreCard(row, input.text), row.chat).catch(() => 0);
    if (sent && db) {
      const { key: rowKey, ...plain } = row;
      await db.from("stats_snapshots").update({ payload: { ...plain, told_at: now.toISOString() } }).eq("key", rowKey);
    }
  }
  return true;
}

/** «/reset» в боте: человек начинает разговор заново, уже не про работу. */
export function leaveJobMode(chat: number): void {
  inMode.set(chat, LEFT);
}
