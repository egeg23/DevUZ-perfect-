import { roadFetch } from "@/lib/egress.mjs";
import { toPlain, type Platform } from "@/lib/outside/posts";
import { appSecret, saveAppSecret } from "@/lib/secrets";

/**
 * Tenchat — публикация тем же API, которым пользуется их веб-редактор.
 *
 * Владелец, 30.11.2026: «В разделе "статьи на площадках" сделай чтобы ты сам
 * выкладывал… Дзен и тенчат, я могу тебе сделать аккаунты, а дальше ты
 * действуешь сам», 01.12.2026: «Тенчат зарегистрировал». Открытого API у
 * Tenchat нет, всё ниже — то, что делает их сайт в браузере:
 *   вход у них только по номеру и коду из SMS, и запрос кода закрыт капчей
 *   (Yandex SmartCaptcha), поэтому с сервера войти нельзя и капчу мы не
 *   обходим. Человек входит в своём браузере и один раз вставляет в панель
 *   ключ сессии — значение куки `TCRF` сайта tenchat.ru;
 *   ключ доступа — POST tenchat.ru/tenchat-oauth2/oauth/token с
 *   `refresh_token` и `grant_type=refresh_token` в адресе (так делает их
 *   сайт) → `access_token` и новый `refresh_token`: ключ сессии меняется при
 *   каждом обновлении, новый сразу пишем в хранилище;
 *   запросы — `Authorization: Bearer <ключ доступа>`;
 *   черновик — POST …/user/post/draft (JSON записи) → номер; тематика —
 *   GET …/draft/<номер>/predicted → `tagCodes`, с ними PUT …/draft/id/<номер>
 *   (без тематики их редактор публиковать не даёт); публикация —
 *   PUT …/draft/publish/id/<номер>; адрес — tenchat.ru/media/<номер>.
 * Поменяют API — публикация вернёт причину, черновик останется в «Ждут
 * публикации», и его опубликует человек, как раньше.
 *
 * Ключ сессии — в хранилище секретов (`app.TENCHAT_REFRESH`). В коде, журнале
 * и на экране его нет; адрес запроса с ключом в журнал не пишем. Кука живёт
 * 14 дней, поэтому раз в несколько дней свип обновляет ключ сам
 * (`tenchatKeepAlive`).
 */

export const TENCHAT_REFRESH_KEY = "TENCHAT_REFRESH";
export const TENCHAT_SITE = "https://tenchat.ru";
export const TENCHAT_API = `${TENCHAT_SITE}/gostinder/api/web/auth`;
export const TENCHAT_TOKEN = `${TENCHAT_SITE}/tenchat-oauth2/oauth/token`;
/** Их редактор не публикует запись с заголовком длиннее 80 знаков. */
export const TENCHAT_TITLE_MAX = 80;
/** Предел текста записи без подписки. */
export const TENCHAT_TEXT_MAX = 7000;
/** Ключ сессии обновляем сами, если его не трогали столько дней (кука живёт 14). */
export const TENCHAT_KEEP_DAYS = 3;

/**
 * Что вставил человек → ключ сессии: само значение куки, «TCRF=…» или вся
 * строка кук. Пробелы, кавычки и чужие знаки — не ключ.
 */
export function sessionKeyOf(raw: string): string | null {
  let value = raw.trim().replace(/^["']|["']$/g, "");
  const named = value.match(/(?:^|[;\s])TCRF[=:\s]+([^;\s]+)/);
  if (named) value = named[1];
  else if (/[;\s=]/.test(value.replace(/=+$/, ""))) return null;
  try {
    value = decodeURIComponent(value);
  } catch {
    return null;
  }
  return /^[A-Za-z0-9._~+/=-]{20,4000}$/.test(value) ? value : null;
}

/** Заголовок под их предел: по границе слова, без хвостового знака. */
export function tenchatTitle(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim();
  if (clean.length <= TENCHAT_TITLE_MAX) return clean;
  const cut = clean.slice(0, TENCHAT_TITLE_MAX + 1);
  const at = cut.lastIndexOf(" ");
  return (at > 40 ? cut.slice(0, at) : clean.slice(0, TENCHAT_TITLE_MAX)).replace(/[\s,;:.-]+$/, "");
}

/** Запись для их редактора: поля как в его хранилище, текст — простой, ссылка адресом. */
export function tenchatPost(title: string, body: string, platform: Platform, topicKey: string, tagCodes: readonly unknown[] = []) {
  return {
    adminTagTechNames: [] as string[],
    attachments: [] as string[],
    metadata: "",
    pictures: [] as string[],
    picturesDto: [] as unknown[],
    tagCodes: [...tagCodes],
    text: toPlain(body, platform, topicKey).slice(0, TENCHAT_TEXT_MAX),
    title: tenchatTitle(title),
    videos: [] as string[],
    videosDto: [] as unknown[],
  };
}

/** Запрос за ключом доступа: ключ сессии — в адресе, как у их сайта. */
export function tenchatTokenRequest(refresh: string): { url: string; init: RequestInit } {
  const query = new URLSearchParams({ refresh_token: refresh, grant_type: "refresh_token" });
  return {
    url: `${TENCHAT_TOKEN}?${query.toString()}`,
    init: { method: "POST", headers: { Accept: "application/json", Origin: TENCHAT_SITE, "Content-Length": "0" } },
  };
}

/** Запрос к API записи. */
export function tenchatRequest(method: "GET" | "POST" | "PUT", path: string, access: string, body?: unknown): { url: string; init: RequestInit } {
  const headers: Record<string, string> = { Accept: "application/json", Authorization: `Bearer ${access}`, Origin: TENCHAT_SITE };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return { url: `${TENCHAT_API}/${path}`, init: { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) } };
}

/** Причина словами по ответу API. */
export function tenchatError(status: number, json: unknown): string {
  if (status === 401 || status === 403) return "Tenchat не принял вход: вставьте новый ключ сессии в «Статьях на площадках»";
  if (status === 429) return "Tenchat: слишком часто, повторим позже";
  const r = (json ?? {}) as { message?: unknown; userDescription?: unknown; name?: unknown };
  const message = [r.userDescription, r.message, r.name].find((v) => typeof v === "string" && v) as string | undefined;
  return `Tenchat ответил ${status}${message ? `: ${message.slice(0, 160)}` : ""}`;
}

type Answer = { json: unknown } | { error: string };

async function call(method: "GET" | "POST" | "PUT", path: string, access: string, body?: unknown): Promise<Answer> {
  const { url, init } = tenchatRequest(method, path, access, body);
  try {
    const response = await roadFetch(url, { ...init, signal: AbortSignal.timeout(25_000) });
    const text = await response.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (response.status < 200 || response.status >= 300) return { error: tenchatError(response.status, json) };
    return { json };
  } catch (error) {
    return { error: `Tenchat недоступен: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export type TenchatPair = { accessToken: string; refreshToken: string };

/** Пара ключей из ответа oauth/token. */
export function pairOf(json: unknown): TenchatPair | null {
  const r = (json ?? {}) as { access_token?: unknown; refresh_token?: unknown };
  return typeof r.access_token === "string" && r.access_token && typeof r.refresh_token === "string" && r.refresh_token
    ? { accessToken: r.access_token, refreshToken: r.refresh_token }
    : null;
}

/** Обмен ключа сессии на пару: новая пара или причина. Хранилище не трогает. */
export async function tenchatExchange(refresh: string): Promise<TenchatPair | { error: string }> {
  const { url, init } = tenchatTokenRequest(refresh);
  try {
    const response = await roadFetch(url, { ...init, signal: AbortSignal.timeout(25_000) });
    const json = await response.json().catch(() => null);
    const pair = response.status >= 200 && response.status < 300 ? pairOf(json) : null;
    if (pair) return pair;
    if (response.status === 400 || response.status === 401) return { error: "Tenchat не принял ключ сессии: он устарел или скопирован не целиком" };
    return { error: tenchatError(response.status, json) };
  } catch (error) {
    // В тексте ошибки сети адреса с ключом нет: пишем только имя ошибки.
    return { error: `Tenchat недоступен: ${error instanceof Error ? error.name : "сеть"}` };
  }
}

/** Ключ доступа по сохранённому ключу сессии; новый ключ сессии — сразу в хранилище. */
export async function tenchatAccess(): Promise<string | { error: string }> {
  const refresh = await appSecret(TENCHAT_REFRESH_KEY);
  if (!refresh) return { error: "вход Tenchat не задан" };
  const pair = await tenchatExchange(refresh);
  if ("error" in pair) return pair;
  if (!(await saveAppSecret(TENCHAT_REFRESH_KEY, pair.refreshToken))) return { error: "новый ключ сессии Tenchat не сохранился" };
  return pair.accessToken;
}

export type TenchatMe = { name: string; url: string | null };

/** Имя и адрес профиля из ответа …/account — поля берём те, что есть. */
export function meOf(json: unknown): TenchatMe {
  const r = (json ?? {}) as { name?: unknown; surname?: unknown; username?: unknown };
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const username = str(r.username);
  const name = [str(r.name), str(r.surname)].filter(Boolean).join(" ") || username || "аккаунт Tenchat";
  return { name: name.slice(0, 120), url: /^[A-Za-z0-9._-]{2,64}$/.test(username) ? `${TENCHAT_SITE}/${username}` : null };
}

/** Чей аккаунт. */
export async function tenchatMe(access: string): Promise<TenchatMe | { error: string }> {
  const res = await call("GET", "account", access);
  return "error" in res ? res : meOf(res.json);
}

/** Номер черновика из ответа: число или объект с `id`. */
export function draftIdOf(json: unknown): number | null {
  const raw = typeof json === "object" && json !== null ? (json as { id?: unknown }).id : json;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Тематика, которую Tenchat подобрал записи сам. */
export function tagCodesOf(json: unknown): unknown[] {
  const codes = (json as { tagCodes?: unknown } | null)?.tagCodes;
  return Array.isArray(codes) ? codes.filter((c) => typeof c === "number" || typeof c === "string").slice(0, 10) : [];
}

export const tenchatUrl = (id: number) => `${TENCHAT_SITE}/media/${id}`;

/** Черновик, тематика и публикация: адрес вышедшей записи или почему не вышло. */
export async function tenchatPublish(title: string, body: string, platform: Platform, topicKey: string): Promise<{ url: string } | { error: string }> {
  const access = await tenchatAccess();
  if (typeof access !== "string") return access;
  const saved = await call("POST", "user/post/draft", access, tenchatPost(title, body, platform, topicKey));
  if ("error" in saved) return saved;
  const id = draftIdOf(saved.json);
  if (!id) return { error: "Tenchat не вернул номер черновика" };
  const left = (why: string) => ({ error: `черновик ${id} лежит в Tenchat, но не опубликован: ${why}` });
  const predicted = await call("GET", `user/post/draft/${id}/predicted`, access);
  if ("error" in predicted) return left(predicted.error);
  const tags = tagCodesOf(predicted.json);
  if (!tags.length) return left("Tenchat не подобрал тематику, выберите её в их редакторе");
  const tagged = await call("PUT", `user/post/draft/id/${id}`, access, tenchatPost(title, body, platform, topicKey, tags));
  if ("error" in tagged) return left(tagged.error);
  const published = await call("PUT", `user/post/draft/publish/id/${id}`, access);
  if ("error" in published) return left(published.error);
  return { url: tenchatUrl(id) };
}

/** Есть ли ключ сессии. */
export async function tenchatReady(): Promise<boolean> {
  return Boolean(await appSecret(TENCHAT_REFRESH_KEY));
}

/** Пора ли обновить ключ сессии самим: его не трогали `TENCHAT_KEEP_DAYS` дней. */
export function keepDue(lastAt: string | null | undefined, now: Date): boolean {
  const at = lastAt ? Date.parse(lastAt) : NaN;
  return !Number.isFinite(at) || now.getTime() - at >= TENCHAT_KEEP_DAYS * 86_400_000;
}
