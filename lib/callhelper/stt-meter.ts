import { AUDIO_RATE } from "@/lib/callhelper/orgs";
import { sttUnits } from "@/lib/callhelper/owner-stats";
import { serviceClient } from "@/lib/supabase";

/**
 * Счётчик звука, ушедшего в Яндекс SpeechKit: секунды и единицы оплаты
 * (каждые начатые 15 секунд запроса или сессии). Владелец видит расход в
 * «Статистике CallHelper»; до 01.12.2026 счётчика не было, тот расход —
 * оценкой по минутам звонков (`owner-stats.ts`).
 *
 * Копится в памяти процесса и пишется в `stats_snapshots`
 * «callhelper-stt:<день по Москве>» раз в полминуты: строка на каждую
 * реплику была бы лишним трафиком базы.
 */

export const STT_DAY_PREFIX = "callhelper-stt:";
const FLUSH_MS = 30_000;

type Pending = { units: number; seconds: number };
const pending = new Map<string, Pending>();
let timer: ReturnType<typeof setTimeout> | null = null;

function moscowDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Секунды звука 16 кГц, 16 бит, моно по числу байт. */
export const pcmSeconds = (bytes: number): number => bytes / (AUDIO_RATE * 2);

/** Один запрос или одна потоковая сессия распознавания. */
export function noteStt(seconds: number, now: Date = new Date()): void {
  if (!(seconds > 0)) return;
  const day = moscowDay(now);
  const p = pending.get(day) ?? { units: 0, seconds: 0 };
  p.units += sttUnits(seconds);
  p.seconds += seconds;
  pending.set(day, p);
  if (!timer) {
    timer = setTimeout(() => {
      timer = null;
      void flushStt();
    }, FLUSH_MS);
    timer.unref?.();
  }
}

export async function flushStt(now: Date = new Date()): Promise<void> {
  if (!pending.size) return;
  const batch = [...pending.entries()];
  pending.clear();
  const db = serviceClient();
  if (!db) return;
  for (const [day, add] of batch) {
    const key = STT_DAY_PREFIX + day;
    const { data } = await db.from("stats_snapshots").select("payload").eq("key", key).maybeSingle();
    const was = (data?.payload ?? {}) as { units?: unknown; seconds?: unknown };
    const payload = {
      units: (Number(was.units) || 0) + add.units,
      seconds: Math.round(((Number(was.seconds) || 0) + add.seconds) * 10) / 10,
    };
    const { error } = await db.from("stats_snapshots").upsert({ key, payload, computed_at: now.toISOString() }, { onConflict: "key" });
    if (error) console.error("callhelper: не записал счёт распознавания", error.message);
  }
}
