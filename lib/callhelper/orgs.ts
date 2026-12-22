import { createHash, randomBytes } from "node:crypto";

import { analyzeResolved, objectionOfLine, type CallLine } from "@/lib/callhelper/engine";
import { resolveScript } from "@/lib/callhelper/modes";
import type { Party } from "@/lib/callhelper/party";
import type { CallScript } from "@/lib/callhelper/script";
import { CALLHELPER_TARIFFS, CALLHELPER_WOW } from "@/lib/callhelper/tariffs";
import { TRIAL, TRIAL_LIMITS, trialLeft } from "@/lib/callhelper/trial";

/**
 * DevUz CallHelper — колл-центр как клиент API (владелец, 26.11.2026: «надо
 * для виртуальных станций подготовить базу апи под интеграции, чтобы и они
 * могли к нам цепляться и мы к ним, и клиенты чтобы видели прям
 * расширением»).
 *
 * Колл-центр — строка `callhelper_orgs` с ключом `chk_…`. Ключ показывается
 * один раз при выдаче, в базе лежит только отпечаток. Тем же ключом ходят
 * расширение браузера оператора и чужие программы (сервис набора, CRM).
 * Здесь — правила без базы: ключ, допуск по тарифу, итог звонка.
 */

export const KEY_PREFIX = "chk_";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/**
 * Личный ключ оператора (`cho_…`, миграция 0199): его выпускает руководитель
 * в кабинете, имя оператора закреплено за ключом. Кабинет им не открыть.
 */
export const OPERATOR_KEY_PREFIX = "cho_";

function randomKey(prefix: string): string {
  const bytes = randomBytes(40);
  let out = prefix;
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

/** Новый ключ: `chk_` и 40 знаков без похожих букв. */
export const newOrgKey = (): string => randomKey(KEY_PREFIX);
/** Новый личный ключ оператора: `cho_` и 40 знаков. */
export const newOperatorKey = (): string => randomKey(OPERATOR_KEY_PREFIX);

/** Общий ключ колл-центра (он же вход в кабинет, пока нет пароля). */
export const keyLooksRight = (key: string) => /^chk_[A-Za-z0-9]{40}$/.test(key);
export const operatorKeyLooksRight = (key: string) => /^cho_[A-Za-z0-9]{40}$/.test(key);
export const keyHash = (key: string) => createHash("sha256").update(key).digest("hex");
export const keyHint = (key: string) => key.slice(-4);

/** Ключ из заголовка `Authorization: Bearer chk_…` или личный `cho_…`. */
export function keyFromHeader(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(String(header ?? "").trim());
  return m && (keyLooksRight(m[1]) || operatorKeyLooksRight(m[1])) ? m[1] : null;
}

/**
 * `wow` — тариф WOW (tariffs.ts): подсказки с общим опытом ниши. Не
 * покупается на сайте: ставит владелец в «Колл-центрах и ключах», когда у
 * компании набралось `CALLHELPER_WOW.afterMinutes` минут (orgs-admin.ts).
 */
export const ORG_PLANS = ["trial", "start", "work", "wow"] as const;
export type OrgPlan = (typeof ORG_PLANS)[number];
export const isOrgPlan = (v: unknown): v is OrgPlan => (ORG_PLANS as readonly string[]).includes(String(v));

export type Org = {
  id: string;
  name: string;
  plan: OrgPlan;
  operators: number;
  trialStartedAt: string | null;
  paidUntil: string | null;
  active: boolean;
  /** Компания платит через поддержку, физлицо — само (party.ts). Не задано — не ограничиваем. */
  party?: Party;
  /** Почта входа в кабинет; нет — кабинет открывается ключом, пока её не задали. */
  login?: string | null;
  /** Реплики операторов не сохраняются: только тариф WOW и только по просьбе (оферта, раздел 6). */
  learnOff?: boolean;
  /**
   * Свой пакет минут на месяц (тестовый доступ): вместо пакета тарифа, и
   * сверх него подсказки встают (`minutes_over`). Нет — пакет тарифа × места.
   */
  minutesCap?: number | null;
  /** Запись разговора на компьютер оператора (миграция 0208): включает руководитель кабинета, звук к нам не приходит. */
  recordLocal?: boolean;
  /** Куда пишутся записи (rec-storage.ts): нет — компьютер оператора. */
  recordTarget?: "local" | "gdrive" | "ydisk" | "devuz";
  /** Срок хранения в DevUz, дней. */
  recordDays?: number;
  /** Когда руководитель согласился хранить записи у DevUz. */
  recordDevuzAt?: string | null;
};

export type GateReason = "inactive" | "trial_over" | "unpaid" | "minutes_over";
export type Gate =
  | { ok: true; minutesLeft: number | null; hoursLeft: number | null; minutesIncluded: number | null }
  | { ok: false; reason: GateReason };

/**
 * Можно ли колл-центру пользоваться суфлёром сейчас. `usedSeconds` — за
 * пробный целиком или за текущий месяц у платного. `packMinutes` — пакеты
 * минут, купленные в этом месяце (владелец, 03.12.2026: «Перерасход минут мы
 * не делаем. Оплатил - получил»): минуты тарифа и пакетов кончились —
 * подсказки встают (`minutes_over`), пока не докупят пакет.
 */
export function orgGate(org: Org, usedSeconds: number, now: number, packMinutes = 0): Gate {
  if (!org.active) return { ok: false, reason: "inactive" };
  const usedMinutes = Math.floor(usedSeconds / 60);
  if (org.plan === "trial") {
    if (!org.trialStartedAt) return { ok: true, minutesLeft: TRIAL.minutes, hoursLeft: null, minutesIncluded: null };
    const left = trialLeft({ startedAt: Date.parse(org.trialStartedAt), minutes: usedMinutes }, now);
    if (left.over) return { ok: false, reason: "trial_over" };
    return { ok: true, minutesLeft: left.minutes, hoursLeft: left.hours, minutesIncluded: null };
  }
  if (org.paidUntil && Date.parse(org.paidUntil) < now) return { ok: false, reason: "unpaid" };
  const included = monthMinutes(org) + Math.max(0, Math.floor(packMinutes));
  if (usedMinutes >= included) return { ok: false, reason: "minutes_over" };
  return { ok: true, minutesLeft: included - usedMinutes, hoursLeft: null, minutesIncluded: included };
}

/** Минуты тарифа на одно место в месяц. */
export function planMinutes(plan: OrgPlan): number {
  if (plan === "wow") return CALLHELPER_WOW.minutes;
  return CALLHELPER_TARIFFS.find((t) => t.key === plan)?.minutes ?? 0;
}

/** Цена тарифа за одно место в месяц, ₽. Пробный — null. */
export function planRub(plan: OrgPlan): number | null {
  if (plan === "wow") return CALLHELPER_WOW.rub;
  return CALLHELPER_TARIFFS.find((t) => t.key === plan)?.rub ?? null;
}

/** Минуты месяца без пакетов: свой пакет тестового доступа или тариф × места. */
export function monthMinutes(org: Org): number {
  if (org.minutesCap && org.minutesCap > 0) return org.minutesCap;
  return planMinutes(org.plan) * org.operators;
}

/** Сколько звонков разом: на пробном один оператор, у платного — сколько оплачено мест. */
export const seatsOf = (org: Org) => (org.plan === "trial" ? TRIAL_LIMITS.operators : org.operators);

/** Сколько сценариев можно держать. */
export const scriptsLimitOf = (org: Org) => (org.plan === "trial" ? TRIAL_LIMITS.scripts : 50);

/** На пробном звонок не длиннее стольких секунд, у платного предела нет (4 часа — защита от забытого звонка). */
export const callSecondsLimit = (org: Org) => (org.plan === "trial" ? TRIAL_LIMITS.callMinutes * 60 : 4 * 3600);

const monthFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit" });

/** Месяц счёта минут, `2026-11`, по Москве: клиенты в России. */
export function usageMonth(now: Date): string {
  return monthFormat.format(now).slice(0, 7);
}

/** Кусок звука для распознавания: 16 кГц, 16 бит, моно. До 20 секунд. */
export const AUDIO_RATE = 16_000;
export const AUDIO_MAX_BYTES = AUDIO_RATE * 2 * 20;
export const AUDIO_MIN_BYTES = AUDIO_RATE * 2 * 0.2;

export type CallSummary = {
  seconds: number;
  lines: number;
  /** Обязательные этапы: по ним «пройдено N из M», оценка и где звонок остановился. */
  stages: { name: string; done: boolean }[];
  stagesDone: number;
  /** Этапы «по ситуации»: какие прозвучали, без ошибки за остальные. */
  extra?: { name: string; done: boolean }[];
  /** Возражения клиента за звонок, каждое один раз, по порядку. */
  objections: string[];
  banned: string[];
  missingMust: string[];
  recordNotice: boolean;
  /** false — сценарий не требует предупреждать о записи; тогда recordNotice = true и ошибки нет. */
  recordRequired?: false;
  /** Итог словами оператора (расширение 0.9.0): главнее итога по этапам. */
  outcome?: CallOutcome;
};

/**
 * Итог звонка, который отмечает сам оператор (владелец, 04.12.2026: «Делаем
 * 1-2-3», пункт «Итог звонка от оператора»): «записался» по этапам сценария
 * код угадывает, а оператор знает. Есть отметка — статистика берёт её.
 */
export const CALL_OUTCOMES = ["booked", "callback", "refused", "voicemail"] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

/** Отметка из запроса: пусто — `undefined`, чужое значение — `null`. */
export function outcomeOf(value: unknown): CallOutcome | null | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return typeof value === "string" && (CALL_OUTCOMES as readonly string[]).includes(value) ? (value as CallOutcome) : null;
}

/**
 * Автоответчик (тестовый прогон 07.12.2026: «Автоответчики не распознаёт… Их
 * отмечаю как "перезвонить", нужно бы добавить кнопку "автоответчик"»): звонок
 * и минуты считаются, разговора не было — ни оценки, ни ошибок, ни «записался».
 */
export const isVoicemail = (summary: Pick<CallSummary, "outcome"> | null | undefined) => summary?.outcome === "voicemail";

/** Записался ли клиент: отметка оператора, без неё — все этапы пройдены. */
export function bookedOf(summary: Pick<CallSummary, "stages" | "stagesDone" | "outcome">): boolean | null {
  if (summary.outcome === "voicemail") return null;
  if (summary.outcome) return summary.outcome === "booked";
  return summary.stages.length ? summary.stagesDone === summary.stages.length : null;
}

/**
 * Итог звонка — кодом, без модели и без хранения разговора: что из сценария
 * пройдено, какие возражения звучали, что оператор нарушил.
 */
export function callSummary(script: CallScript, lines: readonly CallLine[], seconds: number): CallSummary {
  const resolved = resolveScript(script);
  const hint = analyzeResolved(resolved, lines);
  const objections: string[] = [];
  for (const line of lines) {
    if (line.who !== "client") continue;
    const found = objectionOfLine(line, resolved.script, resolved.base);
    if (found && !objections.includes(found.name)) objections.push(found.name);
  }
  const required = hint.stages.filter((s) => !s.optional).map(({ name, done }) => ({ name, done }));
  const extra = hint.stages.filter((s) => s.optional).map(({ name, done }) => ({ name, done }));
  return {
    seconds: Math.max(0, Math.round(seconds)),
    lines: lines.length,
    stages: required,
    stagesDone: required.filter((s) => s.done).length,
    ...(extra.length ? { extra } : {}),
    objections,
    banned: hint.banned,
    missingMust: hint.missingMust,
    recordNotice: hint.recordRequired ? !hint.noRecordNotice && lines.some((l) => l.who === "operator") : true,
    ...(hint.recordRequired ? {} : { recordRequired: false as const }),
  };
}
