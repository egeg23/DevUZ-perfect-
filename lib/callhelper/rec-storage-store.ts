import { createHmac, timingSafeEqual } from "node:crypto";

import { open, seal, tokenKey } from "@/lib/ads/crypto";
import {
  DRIVE_FOLDER,
  GOOGLE_SCOPE,
  YANDEX_SCOPE_DEVUZ,
  YANDEX_SCOPE_ORG,
  appFolderPath,
  deleteAfter,
  devuzFolder,
  devuzPath,
  moscowDayOf,
  stateBody,
  stateOfBody,
  type DiskProvider,
  type LinkState,
  type StoredRecording,
} from "@/lib/callhelper/rec-storage";
import { appSecret, saveAppSecret } from "@/lib/secrets";
import { siteUrl } from "@/lib/seo";
import { serviceClient } from "@/lib/supabase";

/**
 * Записи разговоров в облаке (rec-storage.ts): подключение диска колл-центра и
 * хранилища DevUz, одноразовые ссылки загрузки для расширения, список и
 * прослушивание в кабинете, удаление по сроку.
 *
 * Звук через наш сервер не идёт: сервер только выдаёт ссылку, по которой
 * расширение само кладёт файл в Google или Яндекс.
 *
 * Ключи приложений: Google — тот же OAuth-клиент проекта, что у «Рекламы»
 * (GOOGLE_ADS_CLIENT_ID / _SECRET; в проекте включён Drive API и добавлен адрес
 * возврата), Яндекс — своё приложение CallHelper (CALLHELPER_YANDEX_CLIENT_ID /
 * _SECRET). Ключ обновления диска колл-центра — зашифрованным в
 * callhelper_record_links, хранилища DevUz — в хранилище секретов
 * (CALLHELPER_DISK_TOKEN).
 */

const STATE_TTL_MS = 30 * 60_000;
export const YANDEX_ID = "CALLHELPER_YANDEX_CLIENT_ID";
export const YANDEX_SECRET = "CALLHELPER_YANDEX_CLIENT_SECRET";
export const DEVUZ_TOKEN = "CALLHELPER_DISK_TOKEN";
const DISK_API = "https://cloud-api.yandex.net/v1/disk";

export const storageCallback = (provider: DiskProvider) => `${siteUrl}/api/callhelper/storage/${provider}/callback`;

// --- state: кто просил подключение ---

export function signLinkState(state: LinkState, key: Buffer, at = Date.now()): string {
  const body = `${stateBody(state)}.${at}`;
  return `${body}.${createHmac("sha256", key).update(`chrec.${body}`).digest("base64url")}`;
}

export function verifyLinkState(raw: string, key: Buffer, now = Date.now()): LinkState | null {
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const [kind, id, at, mac] = parts;
  const body = `${kind}.${id}.${at}`;
  const want = createHmac("sha256", key).update(`chrec.${body}`).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const t = Number(at);
  if (!Number.isFinite(t) || now - t > STATE_TTL_MS || t > now + 60_000) return null;
  return stateOfBody(`${kind}.${id}`);
}

/** Адрес, куда руководитель (или владелец DevUz) уходит разрешать доступ. null — ключи приложения не заданы. */
export async function linkUrl(provider: DiskProvider, state: LinkState): Promise<string | null> {
  const key = await tokenKey();
  if (!key) return null;
  const signed = signLinkState(state, key);
  if (provider === "google") {
    const id = await appSecret("GOOGLE_ADS_CLIENT_ID");
    if (!id) return null;
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", id);
    url.searchParams.set("redirect_uri", storageCallback("google"));
    url.searchParams.set("scope", GOOGLE_SCOPE);
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    url.searchParams.set("state", signed);
    return url.toString();
  }
  const id = await appSecret(YANDEX_ID);
  if (!id) return null;
  const url = new URL("https://oauth.yandex.ru/authorize");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", id);
  url.searchParams.set("redirect_uri", storageCallback("yandex"));
  url.searchParams.set("scope", state.kind === "devuz" ? YANDEX_SCOPE_DEVUZ : YANDEX_SCOPE_ORG);
  url.searchParams.set("force_confirm", "yes");
  url.searchParams.set("state", signed);
  return url.toString();
}

type Tokens = { access: string; refresh: string | null; until: number };

export async function tokenRequest(provider: DiskProvider, form: Record<string, string>): Promise<Tokens | null> {
  const [id, secret] =
    provider === "google"
      ? await Promise.all([appSecret("GOOGLE_ADS_CLIENT_ID"), appSecret("GOOGLE_ADS_CLIENT_SECRET")])
      : await Promise.all([appSecret(YANDEX_ID), appSecret(YANDEX_SECRET)]);
  if (!id || !secret) return null;
  const res = await fetch(provider === "google" ? "https://oauth2.googleapis.com/token" : "https://oauth.yandex.ru/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...form, client_id: id, client_secret: secret }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const json = res ? ((await res.json().catch(() => null)) as { access_token?: string; refresh_token?: string; expires_in?: number } | null) : null;
  if (!res?.ok || !json?.access_token) return null;
  return { access: json.access_token, refresh: json.refresh_token ?? null, until: Date.now() + Math.max(60, (json.expires_in ?? 3600) - 120) * 1000 };
}

/** Код из callback → ключи. */
export async function exchangeLinkCode(provider: DiskProvider, code: string): Promise<Tokens | null> {
  return tokenRequest(provider, { grant_type: "authorization_code", code, ...(provider === "google" ? { redirect_uri: storageCallback("google") } : {}) });
}

// --- доступ к диску: короткий ключ по долгому, в памяти процесса ---

const access = new Map<string, Tokens>();

async function accessFor(slot: string, provider: DiskProvider, stored: Tokens): Promise<string | null> {
  const hit = access.get(slot);
  if (hit && hit.until > Date.now()) return hit.access;
  if (stored.until > Date.now() + 60_000) {
    access.set(slot, stored);
    return stored.access;
  }
  if (!stored.refresh) return null;
  const fresh = await tokenRequest(provider, { grant_type: "refresh_token", refresh_token: stored.refresh });
  if (!fresh) return null;
  const next = { ...fresh, refresh: fresh.refresh ?? stored.refresh };
  access.set(slot, next);
  return next.access;
}

type LinkRow = { org_id: string; provider: DiskProvider; token: string; account: string | null; folder_id: string | null; connected_at: string };
export type OrgLink = { provider: DiskProvider; account: string | null; folderId: string | null; connectedAt: string; tokens: Tokens };

export async function orgLink(orgId: string): Promise<OrgLink | null> {
  const db = serviceClient();
  const key = await tokenKey();
  if (!db || !key) return null;
  const { data } = await db.from("callhelper_record_links").select("org_id, provider, token, account, folder_id, connected_at").eq("org_id", orgId).maybeSingle();
  const row = data as LinkRow | null;
  if (!row) return null;
  const tokens = open<Tokens>(row.token, key);
  if (!tokens) return null;
  return { provider: row.provider, account: row.account, folderId: row.folder_id, connectedAt: row.connected_at, tokens };
}

export async function dropOrgLink(orgId: string): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  access.delete(`org:${orgId}`);
  const { error } = await db.from("callhelper_record_links").delete().eq("org_id", orgId);
  return !error;
}

async function devuzTokens(): Promise<Tokens | null> {
  const raw = await appSecret(DEVUZ_TOKEN);
  const key = await tokenKey();
  return raw && key ? open<Tokens>(raw, key) : null;
}

/** Хранилище DevUz подключено (ключ лежит). */
export async function devuzReady(): Promise<boolean> {
  return Boolean(await devuzTokens());
}

async function devuzAccess(): Promise<string | null> {
  const t = await devuzTokens();
  return t ? accessFor("devuz", "yandex", t) : null;
}

async function disk(token: string, path: string, init: RequestInit = {}): Promise<Response | null> {
  return fetch(`${DISK_API}${path}`, {
    ...init,
    headers: { Authorization: `OAuth ${token}`, Accept: "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
}

/** Папки на Яндекс Диске по одной, 409 «уже есть» — не ошибка. */
async function ensureFolders(token: string, full: string): Promise<boolean> {
  const [root, ...rest] = full.split("/").filter(Boolean);
  let path = root.endsWith(":") ? `${root}/` : root;
  for (const part of rest) {
    path = path.endsWith("/") ? `${path}${part}` : `${path}/${part}`;
    const res = await disk(token, `/resources?path=${encodeURIComponent(path)}`, { method: "PUT" });
    if (!res || (!res.ok && res.status !== 409)) return false;
  }
  return true;
}

async function googleAccount(token: string): Promise<string | null> {
  const res = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const json = res?.ok ? ((await res.json().catch(() => null)) as { user?: { emailAddress?: string } } | null) : null;
  return json?.user?.emailAddress ?? null;
}

async function googleFolder(token: string): Promise<string | null> {
  const res = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: DRIVE_FOLDER, mimeType: "application/vnd.google-apps.folder" }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const json = res?.ok ? ((await res.json().catch(() => null)) as { id?: string } | null) : null;
  return json?.id ?? null;
}

async function yandexAccount(token: string): Promise<string | null> {
  const res = await fetch("https://login.yandex.ru/info?format=json", { headers: { Authorization: `OAuth ${token}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const json = res?.ok ? ((await res.json().catch(() => null)) as { default_email?: string; login?: string } | null) : null;
  return json?.default_email ?? json?.login ?? null;
}

/** Callback: сохранить подключение. Ответ — для страницы возврата. */
export async function finishLink(provider: DiskProvider, state: LinkState, code: string): Promise<"ok" | "keys" | "denied" | "folder" | "failed"> {
  if (state.kind === "box") return "failed";
  const tokens = await exchangeLinkCode(provider, code);
  if (!tokens) return "denied";
  const key = await tokenKey();
  if (!key) return "keys";
  if (state.kind === "devuz") {
    if (provider !== "yandex") return "failed";
    access.delete("devuz");
    return (await saveAppSecret(DEVUZ_TOKEN, seal(tokens, key))) ? "ok" : "failed";
  }
  const db = serviceClient();
  if (!db) return "failed";
  let folder: string | null = null;
  let account: string | null = null;
  if (provider === "google") {
    account = await googleAccount(tokens.access);
    folder = await googleFolder(tokens.access);
    if (!folder) return "folder";
  } else {
    account = await yandexAccount(tokens.access);
  }
  access.delete(`org:${state.orgId}`);
  const { error } = await db
    .from("callhelper_record_links")
    .upsert({ org_id: state.orgId, provider, token: seal(tokens, key), account, folder_id: folder, connected_at: new Date().toISOString() }, { onConflict: "org_id" });
  return error ? "failed" : "ok";
}

export type UploadTarget = { url: string; id?: string; needsHost?: string };
export type UploadAsk = { name: string; kind: "audio" | "text"; size: number; callId: string | null; operator: string | null; origin: string | null };

/** Одноразовая ссылка загрузки для расширения. null — диск не подключён или отказал. */
export async function uploadTarget(
  org: { id: string; name: string; recordTarget: string; recordDays: number },
  ask: UploadAsk,
  now = new Date(),
): Promise<UploadTarget | null> {
  if (org.recordTarget === "devuz") {
    const token = await devuzAccess();
    const db = serviceClient();
    if (!token || !db) return null;
    const path = devuzPath(org, now, ask.name);
    if (!(await ensureFolders(token, `${devuzFolder(org)}/${moscowDayOf(now)}`))) return null;
    const res = await disk(token, `/resources/upload?path=${encodeURIComponent(path)}&overwrite=false`);
    const json = res?.ok ? ((await res.json().catch(() => null)) as { href?: string } | null) : null;
    if (!json?.href) return null;
    const { data } = await db
      .from("callhelper_recordings")
      .insert({ org_id: org.id, call_id: ask.callId, operator: ask.operator, name: ask.name, kind: ask.kind, path, size: ask.size, delete_after: deleteAfter(now, org.recordDays).toISOString() })
      .select("id")
      .single();
    return { url: json.href, id: (data as { id: string } | null)?.id, needsHost: "https://*.disk.yandex.net/*" };
  }
  const link = await orgLink(org.id);
  if (!link) return null;
  const token = await accessFor(`org:${org.id}`, link.provider, link.tokens);
  if (!token) return null;
  if (org.recordTarget === "ydisk" && link.provider === "yandex") {
    if (!(await ensureFolders(token, `app:/${moscowDayOf(now)}`))) return null;
    const res = await disk(token, `/resources/upload?path=${encodeURIComponent(appFolderPath(now, ask.name))}&overwrite=false`);
    const json = res?.ok ? ((await res.json().catch(() => null)) as { href?: string } | null) : null;
    return json?.href ? { url: json.href, needsHost: "https://*.disk.yandex.net/*" } : null;
  }
  if (org.recordTarget === "gdrive" && link.provider === "google" && link.folderId) {
    // Сессия загрузки Google: ссылка сама даёт право один раз положить файл, Origin — чтобы браузер расширения её принял.
    const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": ask.kind === "audio" ? "audio/webm" : "text/plain",
        "X-Upload-Content-Length": String(ask.size),
        ...(ask.origin ? { Origin: ask.origin } : {}),
      },
      body: JSON.stringify({ name: ask.name, parents: [link.folderId] }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    const url = res?.ok ? res.headers.get("location") : null;
    return url ? { url } : null;
  }
  return null;
}

/** Расширение положило файл в DevUz: отметить. */
export async function markUploaded(orgId: string, id: string): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { error } = await db.from("callhelper_recordings").update({ uploaded: true }).eq("org_id", orgId).eq("id", id);
  return !error;
}

type RecRow = { id: string; call_id: string | null; operator: string | null; name: string; kind: "audio" | "text"; size: number | null; created_at: string; delete_after: string; path?: string };

export async function listRecordings(orgId: string, since: Date, limit = 300): Promise<StoredRecording[]> {
  const db = serviceClient();
  if (!db) return [];
  const { data } = await db
    .from("callhelper_recordings")
    .select("id, call_id, operator, name, kind, size, created_at, delete_after")
    .eq("org_id", orgId)
    .eq("uploaded", true)
    .is("deleted_at", null)
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: false })
    .limit(limit);
  return ((data ?? []) as RecRow[]).map((r) => ({ id: r.id, callId: r.call_id, operator: r.operator, name: r.name, kind: r.kind, size: r.size, createdAt: r.created_at, deleteAfter: r.delete_after }));
}

/** Временная ссылка Яндекса на файл в DevUz: послушать или скачать в кабинете. */
export async function recordingLink(orgId: string, id: string): Promise<string | null> {
  const db = serviceClient();
  const token = await devuzAccess();
  if (!db || !token) return null;
  const { data } = await db.from("callhelper_recordings").select("path").eq("org_id", orgId).eq("id", id).eq("uploaded", true).is("deleted_at", null).maybeSingle();
  const path = (data as { path?: string } | null)?.path;
  if (!path) return null;
  const res = await disk(token, `/resources/download?path=${encodeURIComponent(path)}`);
  const json = res?.ok ? ((await res.json().catch(() => null)) as { href?: string } | null) : null;
  return json?.href ?? null;
}

/** Свип: удалить из DevUz записи, у которых вышел срок, и брошенные загрузки старше суток. До 25 за проход. */
export async function sweepRecordings(now = new Date()): Promise<number> {
  const db = serviceClient();
  if (!db) return 0;
  const { data } = await db
    .from("callhelper_recordings")
    .select("id, path, uploaded, created_at, delete_after")
    .is("deleted_at", null)
    .or(`delete_after.lt.${now.toISOString()},and(uploaded.eq.false,created_at.lt.${new Date(now.getTime() - 86400_000).toISOString()})`)
    .limit(25);
  const rows = (data ?? []) as { id: string; path: string }[];
  if (!rows.length) return 0;
  const token = await devuzAccess();
  if (!token) return 0;
  let done = 0;
  for (const r of rows) {
    const res = await disk(token, `/resources?path=${encodeURIComponent(r.path)}&permanently=true`, { method: "DELETE" });
    if (res && (res.ok || res.status === 404)) {
      await db.from("callhelper_recordings").update({ deleted_at: now.toISOString() }).eq("id", r.id);
      done += 1;
    }
  }
  return done;
}

/** Место в хранилище DevUz: для владельца в разделе. */
export async function devuzDisk(): Promise<{ account: string | null; total: number; used: number } | null> {
  const token = await devuzAccess();
  if (!token) return null;
  const res = await disk(token, "");
  const json = res?.ok ? ((await res.json().catch(() => null)) as { total_space?: number; used_space?: number; user?: { login?: string } } | null) : null;
  if (!json) return null;
  return { account: json.user?.login ?? null, total: json.total_space ?? 0, used: json.used_space ?? 0 };
}

/** Сколько записей и места у колл-центров в DevUz (владельцу). */
export async function devuzUsage(): Promise<{ files: number; bytes: number }> {
  const db = serviceClient();
  if (!db) return { files: 0, bytes: 0 };
  const { data } = await db.from("callhelper_recordings").select("size").eq("uploaded", true).is("deleted_at", null).limit(100_000);
  const rows = (data ?? []) as { size: number | null }[];
  return { files: rows.length, bytes: rows.reduce((a, r) => a + (r.size ?? 0), 0) };
}
