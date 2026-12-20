/**
 * Куда расширение кладёт записи разговоров (владелец, 07.12.2026: «чтобы при
 * загрузке не на свой компьютер, а в какой-нибудь общий Google диск… Либо на
 * нашем Яндекс.Облаке… либо… на Google диск»; на выбор — «Оба варианта»).
 *
 * - `local` — компьютер оператора (0.10.0): папка или «Загрузки».
 * - `gdrive`, `ydisk` — диск самого колл-центра: руководитель один раз
 *   подключает его в кабинете, ключ обновления лежит у нас зашифрованным,
 *   файл расширение отправляет прямо в Google или Яндекс по одноразовой
 *   ссылке загрузки. Через наш сервер звук не идёт, у нас он не хранится.
 * - `devuz` — хранилище DevUz: наш Яндекс Диск, по договору поручения, со
 *   сроком хранения, который выбрал колл-центр; слушают записи в кабинете.
 *
 * Здесь — правила без сети и базы; токены, загрузка и срок — rec-storage-store.ts.
 */

export const RECORD_TARGETS = ["local", "gdrive", "ydisk", "devuz"] as const;
export type RecordTarget = (typeof RECORD_TARGETS)[number];
export const isRecordTarget = (v: unknown): v is RecordTarget => typeof v === "string" && (RECORD_TARGETS as readonly string[]).includes(v);

/** Диск колл-центра: какой провайдер у цели. */
export type DiskProvider = "google" | "yandex";
export const providerOf = (target: RecordTarget): DiskProvider | null => (target === "gdrive" ? "google" : target === "ydisk" ? "yandex" : null);

/** Сроки хранения в DevUz, дней: выбирает руководитель, по умолчанию 90. */
export const RECORD_DAYS = [30, 90, 180, 365] as const;
export const RECORD_DAYS_DEFAULT = 90;
export const recordDaysOf = (v: unknown): number | null => (typeof v === "number" && (RECORD_DAYS as readonly number[]).includes(v) ? v : null);

/** Один файл не больше 200 МБ: час разговора — около 14 МБ. */
export const REC_FILE_MAX = 200 * 1024 * 1024;

/** Имя файла от расширения: дата, оператор, номер сделки (recName) и .webm или .txt. */
const FILE_NAME = /^[\p{L}\p{N}._-]{5,140}\.(webm|txt)$/u;
export function recFileOf(raw: Record<string, unknown>): { name: string; kind: "audio" | "text"; size: number } | null {
  const name = typeof raw.name === "string" ? raw.name.normalize("NFC") : "";
  if (!FILE_NAME.test(name) || name.includes("..")) return null;
  const size = typeof raw.size === "number" && Number.isInteger(raw.size) ? raw.size : NaN;
  if (!(size > 0 && size <= REC_FILE_MAX)) return null;
  return { name, kind: name.endsWith(".webm") ? "audio" : "text", size };
}

/** Адрес расширения, от имени которого Google разрешит загрузку по ссылке (CORS сессии). */
const EXT_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;
export const extOriginOf = (v: unknown): string | null => (typeof v === "string" && EXT_ORIGIN.test(v) ? v : null);

/** Папка колл-центра в хранилище DevUz: имя латиницей и кусок номера — чужой путь не угадать по названию. */
export function devuzFolder(org: { id: string; name: string }): string {
  const slug = org.name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `disk:/CallHelper/${slug ? `${slug}-` : ""}${org.id.slice(0, 8)}`;
}

/** День по Москве для папки: записи раскладываются по дням. */
export const moscowDayOf = (at: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

/** Путь файла в хранилище DevUz. */
export const devuzPath = (org: { id: string; name: string }, at: Date, name: string) => `${devuzFolder(org)}/${moscowDayOf(at)}/${name}`;

/** Путь на Яндекс Диске колл-центра: папка приложения, по дням. */
export const appFolderPath = (at: Date, name: string) => `app:/${moscowDayOf(at)}/${name}`;

/** Когда удалить запись в DevUz. */
export const deleteAfter = (at: Date, days: number) => new Date(at.getTime() + days * 86400_000);

/** Папка на Google Диске колл-центра, которую заводит CallHelper. */
export const DRIVE_FOLDER = "DevUz CallHelper, записи разговоров";

/** Права, которые просим: Google — только файлы, созданные CallHelper; Яндекс — только папка приложения (у DevUz — свой диск целиком). */
export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const YANDEX_SCOPE_ORG = "cloud_api:disk.app_folder";
export const YANDEX_SCOPE_DEVUZ = "cloud_api:disk.read cloud_api:disk.write cloud_api:disk.info";

/** Что приходит в callback: подключение диска колл-центра или хранилища DevUz владельцем. */
export type LinkState = { kind: "org"; orgId: string } | { kind: "devuz"; staffId: string } | { kind: "box"; staffId: string };
export const stateBody = (s: LinkState) => (s.kind === "org" ? `org.${s.orgId}` : `${s.kind}.${s.staffId}`);
export function stateOfBody(body: string): LinkState | null {
  const [kind, id] = body.split(".");
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return kind === "org" ? { kind: "org", orgId: id } : kind === "devuz" || kind === "box" ? { kind, staffId: id } : null;
}

/** Как выглядят ключи приложения Яндекс OAuth (oauth.yandex.ru): 32 знака hex. */
export const YANDEX_CLIENT = /^[0-9a-f]{32}$/;

/** Свободное место DevUz: предупреждать владельца, когда занято больше 90%. */
export const DISK_WARN_SHARE = 0.9;

/** Запись в списке кабинета. */
export type StoredRecording = { id: string; callId: string | null; operator: string | null; name: string; kind: "audio" | "text"; size: number | null; createdAt: string; deleteAfter: string };
