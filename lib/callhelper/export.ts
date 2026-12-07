import type { CallSummary } from "@/lib/callhelper/orgs";
import { callScore } from "@/lib/callhelper/stats";

/**
 * DevUz CallHelper — выгрузка итогов звонков и номер звонка из АТС
 * (владелец, 03.12.2026: «Делай все пункты» на «Выгрузка итогов звонка в
 * amoCRM и Битрикс24» и «Связка с записью АТС: номер звонка из их АТС в
 * нашем итоге»).
 *
 * Здесь — правила без базы и без сети: номер звонка в АТС, период выгрузки и
 * сам CSV. Файл для Excel в России: UTF-8 с BOM, разделитель «;». Кабинет
 * собирает из этого же файла демо-выгрузку, поэтому здесь ничего серверного.
 */

/** Номер звонка в АТС клиента: до 120 знаков, латиница, цифры и `._:-`. */
export const EXTERNAL_ID_MAX = 120;
const EXTERNAL_ID = /^[A-Za-z0-9._:-]{1,120}$/;

/** Пусто — номера нет; не того вида — `null` (ошибка `bad_external_id`). */
export function externalIdOf(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string" && typeof value !== "number") return null;
  const v = String(value).trim();
  if (!v) return "";
  return EXTERNAL_ID.test(v) ? v : null;
}

/** Выгрузка — не длиннее 90 дней (как разбор дня и статистика). */
export const EXPORT_MAX_DAYS = 90;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Период выгрузки: дни по Москве `ГГГГ-ММ-ДД`, `to` включительно. Не в
 * будущем, не длиннее `EXPORT_MAX_DAYS` дней и не старше года.
 */
export function exportRange(from: string | null, to: string | null, now: Date): { from: number; to: number } | null {
  if (!from || !to || !DAY_RE.test(from) || !DAY_RE.test(to)) return null;
  const start = Date.parse(`${from}T00:00:00+03:00`);
  const end = Date.parse(`${to}T00:00:00+03:00`) + 86400_000;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  if (start > now.getTime() || now.getTime() - start > 366 * 86400_000) return null;
  if (end - start > EXPORT_MAX_DAYS * 86400_000) return null;
  return { from: start, to: end };
}

export type ExportCall = {
  startedAt: string;
  operator: string | null;
  seconds: number;
  externalId?: string | null;
  summary: CallSummary | null;
  /** Пробный: итог после пятого звонка закрыт до оплаты и в файле тоже. */
  locked?: boolean;
};

export const CSV_HEAD = [
  "Дата и время (МСК)",
  "Оператор",
  "Длительность",
  "Этапов пройдено",
  "Этапов в сценарии",
  "Возражения",
  "Предупредил о записи",
  "Запрещённые слова",
  "Не сказал обязательное",
  "Оценка",
  "Номер в АТС",
  "Итог оператора",
] as const;

/** Итог, который отметил оператор (расширение 0.9.0), словами для таблицы. */
export const OUTCOME_WORDS: Record<NonNullable<CallSummary["outcome"]>, string> = { booked: "записался", callback: "перезвонить", refused: "отказ", voicemail: "автоответчик" };

const LOCKED = "разбор откроется после оплаты";

const when = (iso: string) => {
  const parts = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(iso));
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("day")}.${p("month")}.${p("year")} ${p("hour")}:${p("minute")}`;
};
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * Ячейка CSV. В кавычках, если есть `;`, кавычка или перевод строки. Текст,
 * который Excel принял бы за формулу (`=`, `+`, `-`, `@`), — с апострофом:
 * имя оператора и номер звонка пишет колл-центр, а формула в чужом файле —
 * готовая дыра.
 */
export function csvCell(value: string | number | null | undefined): string {
  let v = value === null || value === undefined ? "" : String(value);
  v = v.replace(/\r\n?|\n/g, " ");
  if (/^[=+\-@\t]/.test(v)) v = `'${v}`;
  return /[;"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function csvRow(c: ExportCall): string[] {
  const s = c.summary;
  const seconds = Math.max(0, c.seconds || s?.seconds || 0);
  const base = [when(c.startedAt), c.operator || "Без имени", mmss(seconds)];
  if (!s) return [...base, c.locked ? LOCKED : "", "", "", "", "", "", "", c.externalId ?? "", ""];
  return [
    ...base,
    String(s.stagesDone),
    String(s.stages.length),
    s.objections.join(", "),
    s.recordRequired === false ? "не требуется" : s.recordNotice ? "да" : "нет",
    s.banned.join(", "),
    (s.missingMust ?? []).join(", "),
    String(callScore(s)),
    c.externalId ?? "",
    s.outcome ? OUTCOME_WORDS[s.outcome] : "",
  ];
}

/** Весь файл: BOM, шапка, звонки старые первыми, строки через CRLF. */
export function callsCsv(calls: readonly ExportCall[]): string {
  const sorted = [...calls].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  const lines = [CSV_HEAD.map(csvCell).join(";"), ...sorted.map((c) => csvRow(c).map(csvCell).join(";"))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** Имя файла: `callhelper-2026-12-01_2026-12-03.csv`. */
export const csvName = (from: string, to: string) => `callhelper-${from}_${to}.csv`;
