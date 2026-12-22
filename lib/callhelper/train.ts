/**
 * Звонки из расширения для обучения CallHelper (владелец, 21.12.2026: «Мы
 * должны полностью записывать разговоры чтобы по ним дообучать наш сервис»;
 * на выбор места — «Текст и звук», «будем хранить на гугл диске просто»).
 *
 * Каждый звонок колл-центра, у которого обучение не выключено (`learn_off`,
 * только тариф WOW через поддержку, оферта раздел 6), уходит в архив DevUz на
 * Google Диске — то же подключение, что у архива DevUz Box (box-drive.ts), своя
 * папка на нишу: звук звонка (стерео WebM, оператор слева, клиент справа)
 * расширение кладёт само по одноразовой ссылке Google, текст разговора сервер
 * пишет в конце звонка. В тексте телефоны, почта и номера документов вырезаны
 * (`maskPersonal`), имени компании и оператора нет: файл называется номером
 * звонка. Срок — `TRAIN_DAYS`, потом файл удаляет свип.
 *
 * Здесь — правила без сети и базы; Google и база — train-store.ts.
 */

import { maskPersonal } from "@/lib/callhelper/openai";
import type { CallLine } from "@/lib/callhelper/engine";

/** Сколько дней звонок лежит в архиве обучения. */
export const TRAIN_DAYS = 180;

/** Звук одного звонка — не больше, чем у записей в облако: час разговора около 14 МБ. */
export const TRAIN_AUDIO_MAX = 200 * 1024 * 1024;

/** Звук принимаем в течение суток после конца звонка: дальше ссылку не выдаём. */
export const TRAIN_UPLOAD_HOURS = 24;

/** Папка ниши в архиве: рядом с папками архива DevUz Box, но отдельно от них. */
export const trainFolderName = (niche: string | null) => `Звонки из расширения · ${niche ?? "Без ниши"}`;

/** Ключ папки ниши для памяти (`stats_snapshots`): номер папки на Диске один на корень и нишу. */
export const trainFolderKey = (root: string, niche: string | null) => `ch-train-folder:${root}:${niche ?? "none"}`;

/** Имя файла: только номер звонка — по имени не узнать ни компанию, ни оператора. */
export const trainFileName = (callId: string, kind: "audio" | "text") => `${callId}.${kind === "audio" ? "webm" : "txt"}`;

export const trainDeleteAfter = (at: Date) => new Date(at.getTime() + TRAIN_DAYS * 86_400_000);

/** Размер звука от расширения: целое число байт, не пусто и не больше предела. */
export const trainSizeOf = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= TRAIN_AUDIO_MAX ? v : null);

/** Ссылку на звук выдаём, пока звонок закончен меньше суток назад (или ещё идёт, в смене звук уходит сразу после конца). */
export function trainUploadOpen(call: { endedAt: string | null; startedAt: string }, now: Date): boolean {
  const from = Date.parse(call.endedAt ?? call.startedAt);
  return Number.isFinite(from) && now.getTime() - from <= TRAIN_UPLOAD_HOURS * 3600_000;
}

/** Итог звонка, который кладём рядом с текстом: этапы, возражения, отметка оператора. */
export type TrainSummary = {
  seconds?: number;
  stagesDone?: number;
  stages?: readonly { name: string; done: boolean }[];
  objections?: readonly string[];
  outcome?: string;
};

/**
 * Текст разговора для обучения: обе стороны, по репликам, контакты вырезаны.
 * Шапка — ниша, длительность, итог; без названия компании и имени оператора.
 */
export function trainTranscript(input: { callId: string; niche: string | null; startedAt: string; summary: TrainSummary | null; lines: readonly CallLine[] }): string {
  const s = input.summary;
  const out = [`Звонок ${input.callId}`, `Ниша: ${input.niche ?? "без ниши"}`, `Начало: ${input.startedAt}`];
  if (s?.seconds !== undefined) out.push(`Длительность: ${Math.round(s.seconds)} с`);
  if (s?.stages?.length) out.push(`Этапы: ${s.stagesDone ?? s.stages.filter((x) => x.done).length} из ${s.stages.length}`);
  if (s?.objections?.length) out.push(`Возражения: ${s.objections.map((o) => maskPersonal(o)).join(", ")}`);
  if (s?.outcome) out.push(`Итог оператора: ${s.outcome}`);
  out.push("", "Разговор:");
  for (const l of input.lines) {
    const text = maskPersonal(l.text).replace(/\s+/g, " ").trim();
    const tag = l.tag ? maskPersonal(l.tag).replace(/\s+/g, " ").trim() : "";
    if (text) out.push(`${l.who === "operator" ? "Оператор" : "Клиент"}${tag ? ` [${tag}]` : ""}: ${text}`);
  }
  out.push("");
  return out.join("\n");
}
