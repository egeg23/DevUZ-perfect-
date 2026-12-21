/**
 * Звонки из расширения в архив обучения на Google Диске (train.ts — правила).
 * Подключение Диска то же, что у архива DevUz Box (`CALLHELPER_BOX_DRIVE`,
 * кнопка в /admin/callhelper#box); нет его — звонки не пишутся, расширение
 * об этом узнаёт из `train` в `GET /me`.
 */

import { boxDrive, driveLink, type BoxDrive } from "@/lib/callhelper/box-drive";
import type { CallLine } from "@/lib/callhelper/engine";
import { nicheByKey } from "@/lib/callhelper/niches";
import { trainDeleteAfter, trainFileName, trainFolderKey, trainFolderName, trainTranscript, type TrainSummary } from "@/lib/callhelper/train";
import { serviceClient } from "@/lib/supabase";

/** Диск подключён: помним 5 минут, чтобы `GET /me` не ходил в хранилище каждый раз. */
let ready: { at: number; on: boolean } | null = null;
export async function trainReady(): Promise<boolean> {
  if (ready && Date.now() - ready.at < 5 * 60_000) return ready.on;
  const on = Boolean(await driveLink().catch(() => null));
  ready = { at: Date.now(), on };
  return on;
}

/** Папка ниши в корне архива: заводится один раз, номер — в `stats_snapshots`. */
async function folderOf(drive: BoxDrive, niche: string | null): Promise<string> {
  const db = serviceClient();
  if (!db) throw new Error("train db");
  await drive.folder(drive.root, "", undefined, false);
  const key = trainFolderKey(drive.root, niche);
  const lookup = () => db.from("stats_snapshots").select("payload").eq("key", key).maybeSingle();
  let found = await lookup();
  if (!found.data && !found.error) {
    await db.from("stats_snapshots").insert({ key, payload: { id: await drive.nextId() }, computed_at: new Date().toISOString() });
    found = await lookup();
  }
  const id = (found.data?.payload as { id?: string } | null)?.id;
  if (!id) throw new Error("train folder");
  await drive.folder(id, trainFolderName(nicheByKey(niche)?.name ?? null), drive.root);
  return id;
}

export type TrainCall = { orgId: string; callId: string; niche: string | null; startedAt: string };

/** Строка учёта: одна на звонок и вид файла; повтор (обрыв, второй запрос) — та же строка. */
async function rowFor(call: TrainCall, kind: "audio" | "text", size: number | null, now: Date): Promise<{ id: string; uploaded: boolean } | null> {
  const db = serviceClient();
  if (!db) return null;
  const { data: had } = await db.from("callhelper_train_files").select("id, uploaded").eq("call_id", call.callId).eq("kind", kind).maybeSingle();
  if (had) return had as { id: string; uploaded: boolean };
  const { data } = await db
    .from("callhelper_train_files")
    .insert({ org_id: call.orgId, call_id: call.callId, kind, niche: call.niche, size, delete_after: trainDeleteAfter(now).toISOString() })
    .select("id, uploaded")
    .single();
  return (data as { id: string; uploaded: boolean } | null) ?? null;
}

/** Ссылка загрузки звука для расширения. null — Диск не подключён или Google отказал; "done" — звук уже лежит. */
export async function trainUpload(call: TrainCall, size: number, origin: string | null, now = new Date()): Promise<{ url: string; id: string } | "done" | null> {
  const drive = await boxDrive().catch(() => null);
  if (!drive) return null;
  const row = await rowFor(call, "audio", size, now);
  if (!row) return null;
  if (row.uploaded) return "done";
  const parent = await folderOf(drive, call.niche);
  const url = await drive.session(parent, trainFileName(call.callId, "audio"), size, "audio/webm", origin);
  return { url, id: row.id };
}

/** Расширение положило звук: сверяем, что файл правда в папке, и отмечаем. */
export async function trainUploaded(orgId: string, id: string, seconds: number | null): Promise<boolean> {
  const db = serviceClient();
  const drive = await boxDrive().catch(() => null);
  if (!db || !drive) return false;
  const { data } = await db.from("callhelper_train_files").select("call_id, niche, size").eq("org_id", orgId).eq("id", id).eq("kind", "audio").maybeSingle();
  const row = data as { call_id: string; niche: string | null; size: number | null } | null;
  if (!row) return false;
  const parent = await folderOf(drive, row.niche);
  const file = await drive.byName(parent, trainFileName(row.call_id, "audio"));
  if (!file || (row.size && file.size && file.size !== row.size)) return false;
  const { error } = await db.from("callhelper_train_files").update({ uploaded: true, drive_id: file.id, ...(seconds !== null ? { seconds } : {}) }).eq("id", id);
  return !error;
}

/** Текст разговора в архив: сервер пишет сам в конце звонка. Сбой звонок не трогает. */
export async function trainText(call: TrainCall, lines: readonly CallLine[], summary: TrainSummary | null, now = new Date()): Promise<boolean> {
  if (!lines.length) return false;
  const drive = await boxDrive().catch(() => null);
  if (!drive) return false;
  const text = Buffer.from(trainTranscript({ callId: call.callId, niche: nicheByKey(call.niche)?.name ?? call.niche, startedAt: call.startedAt, summary, lines }), "utf8");
  const row = await rowFor(call, "text", text.length, now);
  if (!row || row.uploaded) return Boolean(row?.uploaded);
  const parent = await folderOf(drive, call.niche);
  const id = await drive.nextId();
  await drive.put(id, parent, trainFileName(call.callId, "text"), text);
  const db = serviceClient();
  const { error } = (await db?.from("callhelper_train_files").update({ uploaded: true, drive_id: id, seconds: summary?.seconds !== undefined ? Math.round(summary.seconds) : null }).eq("id", row.id)) ?? { error: true };
  return !error;
}

/** Свип: удалить файлы, у которых вышел срок, и забыть брошенные загрузки звука старше суток. До 25 за проход. */
export async function sweepTrain(now = new Date()): Promise<number> {
  const db = serviceClient();
  if (!db) return 0;
  const { data } = await db
    .from("callhelper_train_files")
    .select("id, drive_id, uploaded")
    .is("deleted_at", null)
    .or(`delete_after.lt.${now.toISOString()},and(uploaded.eq.false,created_at.lt.${new Date(now.getTime() - 86_400_000).toISOString()})`)
    .limit(25);
  const rows = (data ?? []) as { id: string; drive_id: string | null; uploaded: boolean }[];
  if (!rows.length) return 0;
  const drive = rows.some((r) => r.drive_id) ? await boxDrive().catch(() => null) : null;
  let done = 0;
  for (const r of rows) {
    try {
      if (r.drive_id) {
        if (!drive) continue;
        await drive.remove(r.drive_id);
      }
      await db.from("callhelper_train_files").update({ deleted_at: now.toISOString() }).eq("id", r.id);
      done += 1;
    } catch {
      // Диск не ответил — следующий проход попробует снова.
    }
  }
  return done;
}

/** Для владельца: сколько звонков и часов звука в архиве обучения. */
export async function trainProgress(): Promise<{ calls: number; texts: number; hours: number } | null> {
  const db = serviceClient();
  if (!db) return null;
  const base = () => db.from("callhelper_train_files").select("id", { count: "exact", head: true }).eq("uploaded", true).is("deleted_at", null);
  const [audio, text, secs] = await Promise.all([
    base().eq("kind", "audio"),
    base().eq("kind", "text"),
    db.from("callhelper_train_files").select("seconds").eq("uploaded", true).eq("kind", "audio").is("deleted_at", null).limit(20_000),
  ]);
  if (audio.error || text.error) return null;
  const seconds = ((secs.data ?? []) as { seconds: number | null }[]).reduce((a, r) => a + (r.seconds ?? 0), 0);
  return { calls: audio.count ?? 0, texts: text.count ?? 0, hours: Math.round((seconds / 3600) * 10) / 10 };
}
