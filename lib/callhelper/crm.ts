import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import type { CallSummary } from "@/lib/callhelper/orgs";
import { callScore } from "@/lib/callhelper/stats";

/**
 * DevUz CallHelper — итоги звонков в CRM колл-центра (владелец, 03.12.2026:
 * «Делай все пункты» на «Выгрузка итогов звонка в amoCRM и Битрикс24»).
 *
 * Руководитель ставит в кабинете адрес https. После каждого звонка
 * (`POST /calls/{id}/end`) сервер шлёт туда JSON с итогом и подписью
 * `X-CallHelper-Signature`: HMAC-SHA256 тела секретом кабинета, секрет
 * показывается один раз при сохранении адреса. Адрес входящего вебхука
 * Битрикс24 узнаётся сам: итог ложится комментарием в ленту лида или сделки,
 * номер которой пришёл в `external_id` («deal:45»). amoCRM своим приложением
 * не подключаем (нужно одобрение их маркетплейса): к ней ведёт тот же
 * вебхук через Albato, ApiX-Drive и похожие сервисы.
 *
 * Здесь — правила без базы и без сети. Отправка — crm-store.ts, только через
 * `safePost` (lib/audit/fetch.ts): адрес чужой, глобальный fetch нельзя.
 */

export const CRM_URL_MAX = 500;
export const CRM_TIMEOUT_MS = 5_000;
/** Повтор после неудачи — один, через столько мс. */
export const CRM_RETRY_MS = 20_000;
export const CRM_SIGNATURE = "X-CallHelper-Signature";
export const CRM_EVENT_HEADER = "X-CallHelper-Event";

/** Адрес для итогов: только https, без логина в адресе, обычный порт. Пусто — отключить. */
export function crmUrlOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > CRM_URL_MAX) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) return null;
  if (url.port && url.port !== "443" && url.port !== "8443") return null;
  if (!url.hostname.includes(".") || /^\[|^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)) return null;
  return url.href;
}

/** Входящий вебхук Битрикс24: `https://<портал>.bitrix24.ru/rest/<пользователь>/<ключ>/`. */
const BITRIX = /^https:\/\/[a-z0-9-]+\.bitrix24\.(ru|by|kz|com|ua|de|eu|in|es|fr|it|pl|br|uk)\/rest\/\d+\/[A-Za-z0-9_]+\/?$/i;
export const isBitrix = (url: string) => BITRIX.test(url);
export type CrmMode = "webhook" | "bitrix24";
export const crmModeOf = (url: string): CrmMode => (isBitrix(url) ? "bitrix24" : "webhook");

/** Метод Битрикс24 по адресу вебхука: `…/rest/1/abc/` + `crm.timeline.comment.add.json`. */
export const bitrixMethod = (url: string, method: string) => `${url.replace(/\/?$/, "/")}${method}.json`;

/** Сущность Битрикс24 из номера звонка: `lead:123`, `deal:45`, `contact:7`, `company:9`. */
export function bitrixTarget(externalId: string | null | undefined): { type: "lead" | "deal" | "contact" | "company"; id: number } | null {
  const m = /^(lead|deal|contact|company):(\d{1,12})$/i.exec(String(externalId ?? ""));
  return m ? { type: m[1].toLowerCase() as "lead" | "deal" | "contact" | "company", id: Number(m[2]) } : null;
}

/** Новый секрет подписи: 32 байта, hex. Показывается один раз. */
export const newCrmSecret = () => randomBytes(32).toString("hex");

export const crmSign = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("hex");

/** Проверка подписи на стороне получателя: пример для описания API и тест. */
export function crmSignatureOk(body: string, secret: string, signature: string): boolean {
  const want = Buffer.from(crmSign(body, secret), "hex");
  const got = Buffer.from(String(signature).trim(), "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

export type CrmCall = {
  id: string;
  externalId: string | null;
  operator: string | null;
  startedAt: string;
  seconds: number;
  summary: CallSummary | null;
  /** Пробный: итог после пятого звонка закрыт до оплаты, в CRM тоже. */
  locked?: boolean;
};

export type CrmEvent = {
  event: "call.ended" | "call.test";
  call_id: string;
  external_id: string | null;
  operator: string | null;
  started_at: string;
  seconds: number;
  summary: CallSummary | null;
  score: number | null;
  summary_locked?: true;
};

export function crmEvent(call: CrmCall, event: CrmEvent["event"] = "call.ended"): CrmEvent {
  const open = call.summary && !call.locked ? call.summary : null;
  return {
    event,
    call_id: call.id,
    external_id: call.externalId || null,
    operator: call.operator || null,
    started_at: call.startedAt,
    seconds: Math.max(0, Math.round(call.seconds || call.summary?.seconds || 0)),
    summary: open,
    score: open ? callScore(open) : null,
    ...(call.locked && call.summary ? { summary_locked: true as const } : {}),
  };
}

/** Пробное событие «Проверить»: выдуманный звонок, по нему видно, что адрес принимает. */
export function crmTestEvent(now: Date): CrmEvent {
  return crmEvent(
    {
      id: "00000000-0000-4000-8000-000000000000",
      externalId: "test-1",
      operator: "Проверка",
      startedAt: now.toISOString(),
      seconds: 95,
      summary: {
        seconds: 95,
        lines: 6,
        stages: [
          { name: "Приветствие", done: true },
          { name: "Выяснить задачу", done: true },
          { name: "Записать", done: false },
        ],
        stagesDone: 2,
        objections: ["Дорого"],
        banned: [],
        missingMust: [],
        recordNotice: true,
      },
    },
    "call.test",
  );
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** Комментарий в ленту Битрикс24: простыми словами, без разметки. */
export function bitrixComment(e: CrmEvent): string {
  const lines = [`DevUz CallHelper: итог звонка${e.operator ? `, оператор ${e.operator}` : ""}, длительность ${mmss(e.seconds)}.`];
  const s = e.summary;
  if (!s) {
    lines.push(e.summary_locked ? "Разбор звонка откроется после оплаты тарифа." : "Итога у звонка нет.");
    return lines.join("\n");
  }
  if (s.stages.length) lines.push(`Этапы сценария: пройдено ${s.stagesDone} из ${s.stages.length}.`);
  const stop = s.stages.find((st) => !st.done);
  if (stop) lines.push(`Остановились на этапе «${stop.name}».`);
  if (s.objections.length) lines.push(`Возражения: ${s.objections.join(", ")}.`);
  if (!s.recordNotice) lines.push("Оператор не предупредил о записи разговора.");
  if (s.banned.length) lines.push(`Запрещённые слова: ${s.banned.join(", ")}.`);
  if (s.missingMust?.length) lines.push(`Не сказал обязательное: ${s.missingMust.join(", ")}.`);
  if (e.score !== null) lines.push(`Оценка звонка: ${e.score} из 100.`);
  return lines.join("\n");
}

/** Что отправить: адрес, тело и заголовки. `null` — отправлять нечего (Битрикс24 без номера сделки). */
export function crmRequest(url: string, secret: string, e: CrmEvent): { url: string; body: string; headers: Record<string, string> } | "no_entity" {
  if (isBitrix(url)) {
    if (e.event === "call.test") return { url: bitrixMethod(url, "profile"), body: "{}", headers: { "Content-Type": "application/json" } };
    const target = bitrixTarget(e.external_id);
    if (!target) return "no_entity";
    const body = JSON.stringify({ fields: { ENTITY_ID: target.id, ENTITY_TYPE: target.type, COMMENT: bitrixComment(e) } });
    return { url: bitrixMethod(url, "crm.timeline.comment.add"), body, headers: { "Content-Type": "application/json" } };
  }
  const body = JSON.stringify(e);
  return {
    url,
    body,
    headers: { "Content-Type": "application/json", [CRM_SIGNATURE]: crmSign(body, secret), [CRM_EVENT_HEADER]: e.event },
  };
}

/** Последняя отправка: код ответа или причина, время. Видно руководителю в «Настройках». */
export type CrmLast = { at: string; status: number | null; ok: boolean; error?: "timeout" | "blocked" | "network" | "no_entity"; test?: boolean };

/** Повторять ли: сеть, таймаут, 5xx и 429. 4xx — адрес сам отказал, повтор не поможет. */
export const crmRetryable = (last: CrmLast) => !last.ok && last.error !== "blocked" && last.error !== "no_entity" && (last.status === null || last.status >= 500 || last.status === 429);
