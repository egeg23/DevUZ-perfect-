import { scoutHealthDict } from "@/content/admin-panel/scout";
import { pick, type PanelLocale } from "@/lib/admin/i18n";
import { serviceClient } from "@/lib/supabase";

/**
 * Пульс скаута.
 *
 * Скаут живёт отдельным процессом на хосте, и всё, что он о себе
 * рассказывает, уходит в журнал systemd. Оттуда это не видно ни из панели,
 * ни из базы — а вопрос к нему всегда один: «в канале пусто, он сломался или
 * в чатах правда тихо?».
 *
 * Без записи в базу ответа нет. Пустой канал одинаково выглядит при мёртвом
 * процессе, при аккаунте, который не состоит ни в одном чате, при недоступной
 * модели и при спокойном вечере в чатах. Различают их не догадки, а числа:
 * когда был последний проход, сколько сообщений прошло каждую ступень и
 * сколько чатов удалось открыть.
 *
 * Сторож соединения (`watchdog.ts`) решает соседнюю задачу и не заменяет эту:
 * он вытаскивает процесс из тихого зависания, но снаружи по-прежнему ничего
 * не видно. Сторож чинит, пульс показывает.
 */

const KEY = "scout_health";

/** Пульс: мгновенный снимок того, что скаут видит и умеет. */
export type ScoutPulse = {
  /** Когда записан, ISO. */
  at: string;
  /** Когда процесс стартовал — отличает «работает давно» от «только что перезапустился». */
  startedAt: string;
  /** Сколько чатов в SCOUT_CHATS. */
  chatsWatched: number;
  /** В скольких из них аккаунт действительно состоит и читает. */
  chatsReading: number;
  /**
   * Какие именно не читаются: аккаунт в них не состоит или адрес не открылся.
   *
   * Одного числа «12 из 29» мало: вступать приходится руками, и без списка
   * непонятно куда. Раньше названия были только в журнале сервера.
   */
  unread?: string[];
  /** Накопительно за время жизни процесса. */
  seen: number;
  passedPrefilter: number;
  classified: number;
  saved: number;
  notified: number;
  /** Неуспешный проход, ожидающий повтора; отсутствует в старых снимках. */
  batchFailed?: boolean;
  /** Разбивка отсева: та же, что в журнале. */
  dropped: Record<string, number>;
};

export const EMPTY_PULSE: Omit<ScoutPulse, "at" | "startedAt"> = {
  chatsWatched: 0,
  chatsReading: 0,
  seen: 0,
  passedPrefilter: 0,
  classified: 0,
  saved: 0,
  notified: 0,
  dropped: {},
};

/** Что показывать человеку. «ok» не значит «есть лиды» — значит «механизм цел». */
export type ScoutVerdict = {
  state: "ok" | "quiet" | "stale" | "no_chats" | "model_down";
  /** Одна фраза на языке панели (бот — по-русски): её читают вместо чисел. */
  says: string;
};

/**
 * Через сколько молчания пульс считается протухшим.
 *
 * Скаут пишет пульс по таймеру, а не по сообщениям: в тихом чате проходов
 * нет вовсе, и пульс по проходам не отличил бы тишину от смерти — ровно ту
 * разницу, ради которой всё и затевалось.
 */
export const STALE_AFTER_MS = 15 * 60_000;

/**
 * Числа → ответ на вопрос «сломалось или тихо».
 *
 * Порядок проверок не случаен: он идёт от того, что отменяет остальное.
 * У мёртвого процесса числа чатов ничего не значат, а у аккаунта вне чатов
 * бессмысленно обсуждать отсев.
 */
export function diagnose(pulse: ScoutPulse | null, now = Date.now(), locale: PanelLocale = "ru"): ScoutVerdict {
  // Русский — для бота (утренняя сводка), язык панели — для раздела «Поиск».
  const t = pick(scoutHealthDict, locale);
  if (!pulse) {
    return { state: "stale", says: t.never };
  }

  const silentMs = now - Date.parse(pulse.at);
  if (silentMs > STALE_AFTER_MS) {
    const minutes = Math.round(silentMs / 60_000);
    return { state: "stale", says: t.stale(minutes) };
  }

  if (pulse.chatsReading === 0) {
    return { state: "no_chats", says: t.noChats };
  }

  // A thrown batch never reaches accumulate; a fresh heartbeat alone cannot
  // prove that the model/database is working.
  if (pulse.batchFailed) {
    return { state: "model_down", says: t.batchFailed };
  }

  // A historical partial result is still a gap, even after some successes.
  if (pulse.classified < pulse.passedPrefilter) {
    return { state: "model_down", says: t.modelDown(pulse.passedPrefilter, pulse.classified) };
  }

  if (pulse.seen === 0) {
    return { state: "quiet", says: t.noMessages(pulse.chatsReading) };
  }

  if (pulse.saved === 0) {
    return { state: "quiet", says: t.quiet(pulse.seen, pulse.passedPrefilter) };
  }

  return { state: "ok", says: t.ok(pulse.seen, pulse.passedPrefilter, pulse.saved, pulse.notified) };
}

/**
 * Сколько заданных чатов аккаунт не читает.
 *
 * Тревога поднималась только на полном нуле, а 21 сентября в пульсе стояло
 * «читает 13 из 29»: шестнадцать чатов не читались больше суток, и панель
 * при этом писала «механизм цел». Наполовину работающий скаут выглядит как
 * работающий — этим он и опасен.
 */
export function unreadChats(pulse: ScoutPulse | null): number {
  if (!pulse) return 0;
  return Math.max(0, pulse.chatsWatched - pulse.chatsReading);
}

/** Прибавить итоги одного прохода к накопленному пульсу. */
export function accumulate(
  pulse: ScoutPulse,
  run: { seen: number; passedPrefilter: number; classified: number; saved: number; notified: number; dropped: Record<string, number> },
): ScoutPulse {
  const dropped = { ...pulse.dropped };
  for (const [reason, count] of Object.entries(run.dropped)) {
    dropped[reason] = (dropped[reason] ?? 0) + count;
  }

  return {
    ...pulse,
    batchFailed: false,
    seen: pulse.seen + run.seen,
    passedPrefilter: pulse.passedPrefilter + run.passedPrefilter,
    classified: pulse.classified + run.classified,
    saved: pulse.saved + run.saved,
    notified: pulse.notified + run.notified,
    dropped,
  };
}

/** Credit irreversible effects from a failed pass, without counting the input
 * again when the durable queue replays it. The failed pass remains unhealthy.
 */
export function accumulatePersistenceFailure(
  pulse: ScoutPulse,
  progress: Pick<ScoutPulse, "saved" | "notified">,
): ScoutPulse {
  return {
    ...pulse,
    batchFailed: true,
    saved: pulse.saved + progress.saved,
    notified: pulse.notified + progress.notified,
  };
}

export async function writePulse(pulse: ScoutPulse): Promise<void> {
  const db = serviceClient();
  if (!db) return;

  const { error } = await db
    .from("stats_snapshots")
    .upsert(
      { key: KEY, payload: pulse, computed_at: pulse.at },
      { onConflict: "key" },
    );

  // Не роняем скаут из-за диагностики: пульс — это про наблюдение, а не про
  // работу. Упавший пульс не должен уносить с собой чтение чатов.
  if (error) console.error("scout: не записал пульс", error.message);
}

export async function readPulse(): Promise<ScoutPulse | null> {
  const db = serviceClient();
  if (!db) return null;

  const { data } = await db
    .from("stats_snapshots")
    .select("payload")
    .eq("key", KEY)
    .maybeSingle();

  return (data?.payload as ScoutPulse | undefined) ?? null;
}
