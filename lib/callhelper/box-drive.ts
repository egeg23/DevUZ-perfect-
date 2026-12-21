import { createHash, randomUUID } from "node:crypto";

import { open, seal, tokenKey } from "@/lib/ads/crypto";
import { nicheByKey } from "@/lib/callhelper/niches";
import { exchangeLinkCode, tokenRequest } from "@/lib/callhelper/rec-storage-store";
import { appSecret, saveAppSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";

const SLOT = "CALLHELPER_BOX_DRIVE";
const FOLDER = "application/vnd.google-apps.folder";
type DriveLink = { root: string; refresh: string };
type Meta = { id: string; mimeType: string; ownedByMe: boolean; shared: boolean; trashed: boolean; parents?: string[]; sha256Checksum?: string };
const fields = "id,mimeType,ownedByMe,shared,trashed,parents,sha256Checksum";

export async function driveLink() {
  const [key, encrypted] = await Promise.all([tokenKey(), appSecret(SLOT)]);
  return key && encrypted ? open<DriveLink>(encrypted, key) : null;
}

export class BoxDrive {
  private token: string;
  readonly root: string;

  constructor(token: string, root: string) {
    this.token = token;
    this.root = root;
  }

  private async request(path: string, init?: RequestInit, upload = false) {
    const r = await fetch(`https://www.googleapis.com/${upload ? "upload/" : ""}drive/v3/files${path}`, {
      ...init, headers: { ...init?.headers, Authorization: `Bearer ${this.token}` },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(45_000),
    });
    if (!r.ok && r.status !== 404 && r.status !== 409) throw new Error("box drive");
    return r;
  }

  async nextId(): Promise<string> {
    const id = (await (await this.request("/generateIds?count=1&space=drive")).json()).ids?.[0];
    if (typeof id !== "string" || !/^[\w-]{8,180}$/.test(id)) throw new Error("box id");
    return id;
  }

  async meta(id: string): Promise<Meta | null> {
    const r = await this.request(`/${encodeURIComponent(id)}?fields=${fields}`);
    if (r.status === 404) return null;
    const m: Meta = await r.json();
    if (m.id !== id || m.trashed !== false || m.shared !== false || m.ownedByMe !== true) throw new Error("box private");
    return m;
  }

  async folder(id: string, name: string, parent?: string, create = true) {
    let meta = await this.meta(id);
    if (!meta && create) {
      await this.request("", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name, mimeType: FOLDER, parents: parent ? [parent] : undefined }),
      });
      meta = await this.meta(id);
    }
    if (!meta || meta.mimeType !== FOLDER || (parent && !meta.parents?.includes(parent))) throw new Error("box folder");
  }

  async destination(niche: string, synthetic: boolean) {
    const template = nicheByKey(niche);
    const db = serviceClient();
    if (!db || !template) throw new Error("box niche");
    await this.folder(this.root, "", undefined, false);
    const code = synthetic ? `test-${niche}` : niche;
    const key = `ch-box-folder:${this.root}:${code}`;
    const lookup = () => db.from("stats_snapshots").select("payload").eq("key", key).maybeSingle();
    let result = await lookup();
    if (!result.data && !result.error) {
      await db.from("stats_snapshots").insert({ key, payload: { id: await this.nextId() }, computed_at: new Date().toISOString() });
      result = await lookup();
    }
    const id = result.data?.payload?.id;
    if (!id) throw new Error("box directory");
    await this.folder(id, synthetic ? `Тесты · ${template.name}` : template.name, this.root);
    return String(id);
  }

  async put(id: string, parent: string, name: string, data: Buffer) {
    const boundary = randomUUID();
    const metadata = JSON.stringify({ id, parents: [parent], name });
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`),
      data, Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const result = await this.request("?uploadType=multipart", {
      method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body: new Uint8Array(body),
    }, true);
    // При обрыве после загрузки повтор с прежним ID вернёт 409. Всё равно сверяем байты.
    if (!result.ok && result.status !== 409) throw new Error("box upload");
    const saved = await this.meta(id);
    if (!saved?.parents?.includes(parent) || saved.sha256Checksum !== createHash("sha256").update(data).digest("hex")) throw new Error("box verify");
  }

  /**
   * Одноразовая ссылка загрузки Google (resumable) в папку `parent`: файл
   * кладёт браузер расширения сам, через наш сервер звук не идёт. `origin` —
   * адрес расширения, иначе Google не примет загрузку из браузера.
   */
  /** `id` — номер, заведённый заранее (`nextId`): учёт знает файл до загрузки, свип удалит его и без подтверждения. */
  async session(parent: string, name: string, size: number, mime: string, origin: string | null, id?: string): Promise<string> {
    const r = await this.request("?uploadType=resumable&fields=id", {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": mime,
        "X-Upload-Content-Length": String(size),
        ...(origin ? { Origin: origin } : {}),
      },
      body: JSON.stringify({ ...(id ? { id } : {}), name, parents: [parent] }),
    }, true);
    const url = r.ok ? r.headers.get("location") : null;
    if (!url?.startsWith("https://www.googleapis.com/")) throw new Error("box session");
    return url;
  }

  /** Файл в папке `parent` по имени: расширение загрузило — узнаём номер на Диске. */
  async byName(parent: string, name: string): Promise<{ id: string; size: number } | null> {
    const q = `name = '${name.replace(/['\\]/g, "")}' and '${parent.replace(/['\\]/g, "")}' in parents and trashed = false`;
    const r = await this.request(`?q=${encodeURIComponent(q)}&fields=files(id,size,ownedByMe,shared)&pageSize=2`);
    const files = ((await r.json().catch(() => null)) as { files?: { id: string; size?: string; ownedByMe?: boolean; shared?: boolean }[] } | null)?.files ?? [];
    const f = files.find((x) => x.ownedByMe && !x.shared);
    return f ? { id: f.id, size: Number(f.size ?? 0) } : null;
  }

  async remove(id: string) {
    await this.folder(this.root, "", undefined, false);
    const response = await this.request(`/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!response.ok && response.status !== 404) throw new Error("box delete");
  }
}

export async function finishBoxDrive(code: string) {
  const [tokens, key, old, encrypted] = await Promise.all([exchangeLinkCode("google", code), tokenKey(), driveLink(), appSecret(SLOT)]);
  if (!tokens?.refresh || !key || (encrypted && !old)) return false;
  const drive = new BoxDrive(tokens.access, "");
  const root = old?.root ?? await drive.nextId();
  await drive.folder(root, "DevUz Box · CallHelper", undefined, !old);
  return saveAppSecret(SLOT, seal({ root, refresh: tokens.refresh }, key));
}

export async function boxDrive() {
  const link = await driveLink();
  if (!link) return null;
  const tokens = await tokenRequest("google", { grant_type: "refresh_token", refresh_token: link.refresh });
  return tokens ? new BoxDrive(tokens.access, link.root) : null;
}
