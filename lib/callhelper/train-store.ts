/**
 * Звонки из расширения в архив обучения на Google Диске (train.ts — правила).
 * Подключение Диска то же, что у архива DevUz Box (`CALLHELPER_BOX_DRIVE`,
 * кнопка в /admin/callhelper#box); нет его — звонки не пишутся, расширение
 * об этом узнаёт из `train` в `GET /me`.
 */

import { boxDrive, driveLink, type BoxDrive } from "@/lib/callhelper/box-drive";
import type { CallLine } from "@/lib/callhelper/engine";
import { nicheByKey } from "@/lib/callhelper/niches";
import { TRAIN_UPLOAD_HOURS, trainDeleteAfter, trainFileName, trainFolderKey, trainFolderName, trainTranscript, type TrainSummary } from "@/lib/callhelper/train";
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

type Row = { id: string; uploaded: boolean; drive_id: string | null; deleted_at: string | null; created_at: string };

/**
 * Строка учёта: одна на звонок и вид файла; повтор (обрыв, второй запрос) — та же строка.
 * Номер файла на Диске заводится до загрузки и пишется сразу: подтверждение потерялось —
 * свип всё равно удалит файл по этому номеру. Записать номер не вышло — не загружаем.
 */
async function rowFor(drive: BoxDrive, call: TrainCall, kind: "audio" | "text", size: number | null): Promise<Row | null> {
  const db = serviceClient();
  if (!db) return null;
  const cols = "id, uploaded, drive_id, deleted_at, created_at";
  const { data: had, error } = await db.from("callhelper_train_files").select(cols).eq("call_id", call.callId).eq("kind", kind).maybeSingle();
  if (error) return null;
  if (had) return (had as Row).deleted_at || (had as Row).drive_id ? (had as Row) : null;
  const started = new Date(call.startedAt);
  const { data } = await db
    .from("callhelper_train_files")
    .insert({ org_id: call.orgId, call_id: call.callId, kind, niche: call.niche, size, drive_id: await drive.nextId(), delete_after: trainDeleteAfter(Number.isFinite(started.getTime()) ? started : new Date()).toISOString() })
    .select(cols)
    .single();
  return (data as Row | null) ?? null;
}

/** Ссылка загрузки звука для расширения. null — Диск не подключён или Google отказал; "done" — звук уже лежит. */
export async function trainUpload(call: TrainCall, size: number, origin: string | null, now = new Date()): Promise<{ url: string; id: string } | "done" | null> {
  const drive = await boxDrive().catch(() => null);
  if (!drive) return null;
  const row = await rowFor(drive, call, "audio", size);
  if (!row || row.deleted_at) return row?.deleted_at ? "done" : null;
  if (row.uploaded) return "done";
  // Ссылки на звук — только первые сутки от строки: последняя живёт до 8 дней, свип ждёт 9 (`ABANDONED_MS`).
  if (now.getTime() - Date.parse(row.created_at) > TRAIN_UPLOAD_HOURS * 3600_000) return "done";
  const parent = await folderOf(drive, call.niche);
  const url = await drive.session(parent, trainFileName(call.callId, "audio"), size, "audio/webm", origin, row.drive_id ?? undefined);
  return { url, id: row.id };
}

/** Расширение положило звук: сверяем, что файл правда в папке, и отмечаем. */
export async function trainUploaded(orgId: string, id: string, seconds: number | null): Promise<boolean> {
  const db = serviceClient();
  const drive = await boxDrive().catch(() => null);
  if (!db || !drive) return false;
  const { data } = await db.from("callhelper_train_files").select("call_id, niche, size, deleted_at").eq("org_id", orgId).eq("id", id).eq("kind", "audio").maybeSingle();
  const row = data as { call_id: string; niche: string | null; size: number | null; deleted_at: string | null } | null;
  // Свип уже удалил брошенную загрузку (и файл по номеру) — поздно подтверждать.
  if (!row || row.deleted_at) return false;
  const parent = await folderOf(drive, row.niche);
  const file = await drive.byName(parent, trainFileName(row.call_id, "audio"));
  if (!file || (row.size && file.size && file.size !== row.size)) return false;
  const { error } = await db.from("callhelper_train_files").update({ uploaded: true, drive_id: file.id, ...(seconds !== null ? { seconds } : {}) }).eq("id", id).is("deleted_at", null);
  return !error;
}

/** Один заход: строка учёта с номером, файл на Диск, отметка. Повтор кладёт файл под тот же номер. */
async function textOnce(drive: BoxDrive, call: TrainCall, text: Buffer, seconds: number | null): Promise<boolean> {
  const row = await rowFor(drive, call, "text", text.length);
  if (!row || row.deleted_at) return Boolean(row?.deleted_at);
  if (row.uploaded) return true;
  const parent = await folderOf(drive, call.niche);
  const name = trainFileName(call.callId, "text");
  // Прошлый заход положил файл, но не успел отметить — второй с тем же номером Диск не примет.
  if (!(await drive.byName(parent, name))) await drive.put(row.drive_id!, parent, name, text);
  const db = serviceClient();
  const { error } = (await db?.from("callhelper_train_files").update({ uploaded: true, seconds }).eq("id", row.id)) ?? { error: true };
  return !error;
}

/** Текст разговора в архив: сервер пишет сам в конце звонка, Диск не ответил — ещё раз через 20 с. Сбой звонок не трогает. */
export async function trainText(call: TrainCall, lines: readonly CallLine[], summary: TrainSummary | null, now = new Date(), retryMs = 20_000): Promise<boolean> {
  void now;
  if (!lines.length) return false;
  const drive = await boxDrive().catch(() => null);
  if (!drive) return false;
  const text = Buffer.from(trainTranscript({ callId: call.callId, niche: nicheByKey(call.niche)?.name ?? call.niche, startedAt: call.startedAt, summary, lines }), "utf8");
  const seconds = summary?.seconds !== undefined ? Math.round(summary.seconds) : null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt) await new Promise((r) => setTimeout(r, retryMs));
    if (await textOnce(drive, call, text, seconds).catch(() => false)) return true;
  }
  return false;
}

/**
 * Ссылка Google на загрузку живёт неделю, а новую дают до суток после конца звонка
 * от строки учёта (`trainUpload`, `TRAIN_UPLOAD_HOURS`): брошенную загрузку убираем
 * через 9 дней от строки, когда последняя выданная ссылка точно мертва.
 */
const ABANDONED_MS = 9 * 86_400_000;

/** Свип: удалить загруженные файлы, у которых вышел срок, и неподтверждённые — только через 9 дней от строки (ссылка могла ещё жить). До 25 за проход. */
export async function sweepTrain(now = new Date()): Promise<number> {
  const db = serviceClient();
  if (!db) return 0;
  const { data } = await db
    .from("callhelper_train_files")
    .select("id, drive_id, uploaded")
    .is("deleted_at", null)
    .or(`and(uploaded.eq.true,delete_after.lt.${now.toISOString()}),and(uploaded.eq.false,created_at.lt.${new Date(now.getTime() - ABANDONED_MS).toISOString()})`)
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
  const [audio, text] = await Promise.all([base().eq("kind", "audio"), base().eq("kind", "text")]);
  if (audio.error || text.error) return null;
  // Часы — по всему архиву страницами: база отдаёт строками не больше тысячи за раз.
  let seconds = 0;
  for (let from = 0; ; from += 1000) {
    const page = await db.from("callhelper_train_files").select("seconds").eq("uploaded", true).eq("kind", "audio").is("deleted_at", null).order("id").range(from, from + 999);
    if (page.error) return null;
    const rows = (page.data ?? []) as { seconds: number | null }[];
    seconds += rows.reduce((a, r) => a + (r.seconds ?? 0), 0);
    if (rows.length < 1000) break;
  }
  return { calls: audio.count ?? 0, texts: text.count ?? 0, hours: Math.round((seconds / 3600) * 10) / 10 };
}
