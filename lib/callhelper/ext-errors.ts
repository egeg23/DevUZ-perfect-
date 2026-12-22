/**
 * Сбои расширения CallHelper у клиентов: расширение само сообщает нам, что
 * не открылся звук, не получилось войти, живой поток ушёл на запасной путь
 * или сервер ответил ошибкой.
 *
 * Владелец, 03.12.2026: «Делай все пункты» на список «мы не видим поломок у
 * клиентов». Раньше о сбое мы узнавали, только если клиент сам написал.
 *
 * В отчёте нет ни слов разговора, ни звука, ни адресов вкладок, ни имён:
 * вид сбоя, короткий код, ответ браузера (адреса, почта и длинные числа
 * вырезаются), версия расширения и браузер. Здесь нет базы и сети: разбор,
 * сложение и тексты; база — ext-errors-store.ts. Держит
 * tests/callhelper-ext-errors.test.ts.
 */

export const EXT_ERR_KINDS = ["audio", "mic", "login", "live", "api", "record"] as const;
export type ExtErrKind = (typeof EXT_ERR_KINDS)[number];

/** stats_snapshots «callhelper-ext-err:<день по Ташкенту>:<колл-центр>». */
export const EXT_ERR_PREFIX = "callhelper-ext-err:";
/** stats_snapshots «callhelper-ext-alert:<колл-центр>:<вид>»: когда владельцу ушла строка. */
export const EXT_ALERT_PREFIX = "callhelper-ext-alert:";
/** Не больше отчётов на колл-центр в час. */
export const EXT_ERR_HOUR_MAX = 20;
/** Тот же сбой (вид и код) того же колл-центра повторно не пишется 10 минут. */
export const EXT_ERR_DEDUP_MS = 10 * 60_000;
/** Строка владельцу — не чаще раза в 6 часов на колл-центр и вид сбоя. */
export const EXT_ALERT_GAP_MS = 6 * 60 * 60_000;
/** Блок «Сбои у клиентов» — за 7 дней. */
export const EXT_ERR_DAYS = 7;
export const EXT_RAW_MAX = 160;

export type ExtReport = {
  kind: ExtErrKind;
  code: string;
  raw: string;
  ext: string;
  browser: string;
  source: "tab" | "system" | "";
};

export type ExtErrItem = ExtReport & { count: number; first: string; last: string };
export type ExtErrDay = { org: string; company: string; items: Record<string, ExtErrItem> };

/** Ответ браузера без личного: адреса, почта, длинные числа (телефоны, номера) вырезаются. */
export function cleanRaw(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[адрес]")
    .replace(/\b[\w.+-]+@[\w-]+(\.[\w-]+)+\b/g, "[почта]")
    .replace(/\+?\d[\d\s()-]{4,}\d/g, "[число]")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, EXT_RAW_MAX);
}

/** Тело POST /v1/ext-errors → отчёт или null. Лишние поля отбрасываются. */
export function parseExtReport(body: unknown): ExtReport | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const kind = EXT_ERR_KINDS.find((k) => k === b.kind);
  if (!kind) return null;
  const code = typeof b.code === "string" && /^[a-z0-9_]{1,40}$/.test(b.code) ? b.code : "other";
  const ext = typeof b.ext_version === "string" && /^\d{1,3}(\.\d{1,4}){0,3}$/.test(b.ext_version) ? b.ext_version : "";
  const browser = typeof b.browser === "string" && /^[\p{L}\d .\/_-]{1,40}$/u.test(b.browser.trim()) ? b.browser.trim() : "";
  const source = b.source === "tab" || b.source === "system" ? b.source : "";
  return { kind, code, raw: cleanRaw(b.browser_raw), ext, browser, source };
}

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" });

/** День по Ташкенту: «2026-12-03». */
export const extErrDay = (now: Date): string => DAY.format(now);

export const extErrKey = (day: string, orgId: string): string => `${EXT_ERR_PREFIX}${day}:${orgId}`;

/** Добавить отчёт к дню колл-центра. Ответ браузера и версия — последние. */
export function addExtReport(day: ExtErrDay | null, orgId: string, company: string, report: ExtReport, now: Date): ExtErrDay {
  const items = { ...(day?.items ?? {}) };
  const slot = `${report.kind}|${report.code}`;
  const was = items[slot];
  const at = now.toISOString();
  items[slot] = {
    ...report,
    raw: report.raw || was?.raw || "",
    browser: report.browser || was?.browser || "",
    ext: report.ext || was?.ext || "",
    count: (was?.count ?? 0) + 1,
    first: was?.first ?? at,
    last: at,
  };
  return { org: orgId, company: company || day?.company || "", items };
}

/** Сколько раз за день был сбой этого вида (все коды вместе). */
export const kindCount = (day: ExtErrDay, kind: ExtErrKind): number =>
  Object.values(day.items).reduce((sum, i) => sum + (i.kind === kind ? i.count : 0), 0);

const WHAT: Record<ExtErrKind, string> = {
  audio: "не открылся звук",
  mic: "не открылся микрофон",
  login: "не получилось войти в расширение",
  live: "живой поток не завёлся, подсказки шли запасным путём",
  api: "сервер ответил ошибкой",
  record: "не записался разговор",
};

const REASONS: Record<string, string> = {
  rec_unsupported: "браузер не умеет записывать звук в WebM",
  rec_start: "запись не запустилась",
  rec_empty: "запись вышла пустой",
  rec_save: "файл записи не сохранился",
  rec_upload: "запись не ушла в облако, расширение сохранило её на компьютер оператора",
  train_upload: "звук звонка не ушёл в архив обучения DevUz (текст разговора сервер пишет сам)",
  no_tab: "не нашлась вкладка со звонком",
  system_page: "была открыта служебная страница браузера",
  not_allowed: "браузер не разрешил слушать вкладку: оператор не нажал значок CallHelper на ней",
  busy: "вкладку уже слушает другое расширение или окно",
  unsupported: "браузер не даёт расширениям звук, нужен Google Chrome",
  no_system_audio: "в окне показа экрана не отметили системный звук",
  closed: "окно выбора экрана закрыли",
  no_mic: "не нашёлся микрофон",
  mic_busy: "микрофон занят другой программой или выключен в Windows",
  mic_denied: "не дали доступ к микрофону",
  network: "нет связи с сервером",
  fetch_failed: "браузер или сеть не дают слать звук потоком",
  stream_error: "поток оборвался посреди реплики",
  unauthorized: "ключ не подошёл",
  operator_off: "ключ оператора отключён",
  use_operator_key: "общий ключ вместо личного",
  trial_over: "пробный период кончился",
  unpaid: "оплаченный срок кончился",
  minutes_over: "кончились минуты",
  inactive: "доступ колл-центра выключен",
  seats: "все оплаченные места заняты",
  rate: "слишком много запросов",
  stt_down: "распознавание речи не отвечало",
  stt_off: "распознавание речи не подключено",
  too_big: "кусок звука слишком большой",
  call_limit: "звонок дошёл до предела длительности",
};

/** Что сломалось, словами. */
export const extWhat = (kind: ExtErrKind): string => WHAT[kind];

/** Причина простыми словами; незнакомый код — сам код. */
export function extReason(code: string): string {
  if (REASONS[code]) return REASONS[code];
  const http = /^http_(\d{3})$/.exec(code);
  if (http) return `сервер ответил кодом ${http[1]}`;
  return code === "other" ? "причина не распознана, смотрите ответ браузера" : code;
}

/** Строка владельцу в Telegram: только по сбоям, которые оператор видит сам; ошибки API — в блоке панели. */
export const extAlerts = (kind: ExtErrKind): boolean => kind !== "api";

/** «⚠️ CallHelper: у <компания> не открылся звук (N раз): <причина>». Компанию экранирует вызывающий. */
export function extAlertText(company: string, kind: ExtErrKind, count: number, code: string): string {
  return `⚠️ CallHelper: у ${company || "колл-центра"} ${WHAT[kind]} (${count} ${times(count)}): ${extReason(code)}`;
}

function times(n: number): string {
  const d = n % 10;
  const h = n % 100;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return "раза";
  return "раз";
}

export type ExtErrRow = {
  org: string;
  company: string;
  kind: ExtErrKind;
  code: string;
  what: string;
  reason: string;
  count: number;
  browser: string;
  ext: string;
  raw: string;
  last: string;
};

/** Строки блока «Сбои у клиентов»: дни сложены по колл-центру, виду и коду, свежие сверху. */
export function extErrRows(days: readonly ExtErrDay[]): ExtErrRow[] {
  const rows = new Map<string, ExtErrRow>();
  for (const day of days) {
    for (const item of Object.values(day.items ?? {})) {
      if (!EXT_ERR_KINDS.includes(item.kind)) continue;
      const slot = `${day.org}|${item.kind}|${item.code}`;
      const was = rows.get(slot);
      const fresher = !was || item.last > was.last;
      rows.set(slot, {
        org: day.org,
        company: (fresher ? day.company : was.company) || was?.company || "",
        kind: item.kind,
        code: item.code,
        what: WHAT[item.kind],
        reason: extReason(item.code),
        count: (was?.count ?? 0) + (Number(item.count) || 0),
        browser: fresher ? item.browser || was?.browser || "" : was.browser,
        ext: fresher ? item.ext || was?.ext || "" : was.ext,
        raw: fresher ? item.raw || was?.raw || "" : was.raw,
        last: fresher ? item.last : was.last,
      });
    }
  }
  return [...rows.values()].sort((a, b) => (a.last < b.last ? 1 : -1));
}

/** Версия v старше latest («0.7.0» и «0.8.0»). Пусто или не число — нет. */
export function extOlder(v: string, latest: string): boolean {
  const a = v.split(".").map(Number);
  const b = latest.split(".").map(Number);
  if (!v || !latest || a.some((n) => !Number.isFinite(n)) || b.some((n) => !Number.isFinite(n))) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return false;
}
