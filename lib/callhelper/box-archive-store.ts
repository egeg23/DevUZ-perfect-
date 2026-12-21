import { randomUUID } from "node:crypto";

import { BOX_LIFETIME, BOX_MAX_BYTES, BOX_VERSION, inspectAudio, packAudio, restoreAudio } from "@/lib/callhelper/box-audio";
import { boxDrive, driveLink, type BoxDrive } from "@/lib/callhelper/box-drive";
import { nicheByKey } from "@/lib/callhelper/niches";
import { keyHash } from "@/lib/callhelper/orgs";
import { appSecret } from "@/lib/secrets";
import { serviceClient } from "@/lib/supabase";

const AUDIO = "callhelper_box_audio";
const uuid = (s: string) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(s);
const respond = (status: number, state: string) => Response.json({ state }, { status, headers: { "Cache-Control": "no-store" } });

async function masterKey() {
  const raw = await appSecret("CALLHELPER_BOX_ENCRYPTION_KEY");
  return raw && /^[\da-f]{64}$/.test(raw) ? Buffer.from(raw, "hex") : null;
}

export async function boxProgress() {
  const db = serviceClient();
  if (!db) return null;
  const [link, key, result] = await Promise.all([driveLink(), masterKey(), db.from("ch_box_progress").select("*").single()]);
  return result.error ? null : { ...result.data, root: link?.root, ready: Boolean(key) };
}

async function bodyOf(request: Request) {
  const length = Number(request.headers.get("content-length"));
  const reader = request.body?.getReader();
  if (!reader || !Number.isSafeInteger(length) || length < 100 || length > BOX_MAX_BYTES) return null;
  const buffer = Buffer.alloc(length);
  let pos = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return pos === length ? buffer : null;
    if (pos + value.length > length) { await reader.cancel(); return null; }
    buffer.set(value, pos);
    pos += value.length;
  }
}

// Только отдельный ключ АТС и записи по соглашению. Ключи расширения, куки,
// имя файла и пользовательское название ниши для маршрутизации не используются.
export async function boxRequest(request: Request, call: string) {
  const token = request.headers.get("authorization")?.match(/^Bearer (chb_[a-f0-9]{64})$/)?.[1];
  if (!token || !uuid(call)) return respond(401, "unauthorized");
  const db = serviceClient();
  if (!db) return respond(503, "offline");
  const remove = request.method === "DELETE";
  const auth = await db.from(remove ? "callhelper_box_pbx" : "ch_box_active")
    .select("org_id,agreement,approved_at,valid_until,synthetic").eq("key_hash", keyHash(token)).maybeSingle();
  if (auth.error) return respond(503, "offline");
  const p = auth.data;
  if (!p) return respond(403, "inactive");
  const org = p.org_id;
  if (remove) {
    const known = await db.from("callhelper_calls").select("id").eq("id", call).eq("org_id", org).maybeSingle();
    if (known.error) return respond(503, "offline");
    if (!known.data) return respond(404, "call");
    const { error } = await db.from("callhelper_box_stop").upsert({ org_id: org, call_id: call }, { ignoreDuplicates: true });
    return error ? respond(503, "offline") : respond(202, "withdrawn");
  }
  const stop = await db.from("callhelper_box_stop").select("call_id").eq("org_id", org).eq("call_id", call).maybeSingle();
  if (stop.error) return respond(503, "offline");
  if (stop.data) return respond(410, "withdrawn");
  const prev = await db.from(AUDIO).select("verified_at,withdrawn_at").eq("org_id", org).eq("call_id", call).maybeSingle();
  if (prev.error) return respond(503, "offline");
  if (prev.data) return prev.data.withdrawn_at ? respond(410, "withdrawn") : respond(200, prev.data.verified_at ? "verified" : "queued");
  const { data: c, error } = await db.from("callhelper_calls").select("started_at,ended_at,seconds,operator_id,script_id,source")
    .eq("id", call).eq("org_id", org).maybeSingle();
  if (error) return respond(503, "offline");
  if (!c?.operator_id || !c.script_id || !c.ended_at || !c.seconds || Date.parse(c.started_at) < Date.parse(p.approved_at) ||
      Date.now() - Date.parse(c.ended_at) > 86400_000 || p.synthetic !== (c.source === "synthetic-qa")) return respond(403, "call");
  const h = (name: string) => request.headers.get("x-box-" + name) ?? "";
  const operator = h("operator"), caller = h("caller"), consent = Date.parse(h("consent-at"));
  if (!uuid(operator) || !uuid(caller) || caller === operator || !Number.isFinite(consent) || consent > Date.parse(c.started_at) ||
      consent < Date.parse(p.approved_at) || h("terms") !== BOX_VERSION || h("source") !== "pbx-cleared") return respond(403, "consent");
  const script = await db.from("callhelper_scripts").select("script,updated_at").eq("org_id", org).eq("id", c.script_id).maybeSingle();
  const niche = nicheByKey(script.data?.script?.niche);
  if (script.error) return respond(503, "offline");
  if (!niche || Date.parse(script.data!.updated_at) > Date.parse(c.started_at)) return respond(422, "niche");
  const master = await masterKey();
  if (!master || (!p.synthetic && !(await driveLink()))) return respond(503, "storage");
  if (request.method === "GET") return respond(200, "ready");
  if (request.headers.get("content-type") !== "audio/ogg") return respond(415, "format");
  const audio = await bodyOf(request);
  if (!audio) return respond(413, "length");
  const info = inspectAudio(audio, master);
  if (!info || info.ms > (c.seconds + 2) * 1000) return respond(422, "audio");
  const binding = { id: randomUUID(), niche: niche.key, ms: info.ms, synthetic: p.synthetic as boolean };
  const saved = await db.from(AUDIO).insert({
    ...binding, ...packAudio(audio, binding, master), fingerprint: info.fingerprint,
    org_id: org, call_id: call, agreement: p.agreement, operator_basis: operator, caller_basis: caller,
    consent_at: new Date(consent).toISOString(),
    expires_at: new Date(Math.min(Date.parse(c.started_at) + BOX_LIFETIME, Date.parse(p.valid_until))).toISOString(),
  });
  if (saved.error) return saved.error.code === "23505" ? respond(409, "duplicate") : respond(503, "offline");
  return respond(202, "queued");
}

async function syncOne(id: string, drive: BoxDrive | null) {
  const db = serviceClient();
  if (!db) return;
  const { data: row } = await db.from(AUDIO).select("id,ms,niche,synthetic,drive_id,withdrawn_at,wrapped_key,ciphertext").eq("id", id).single();
  if (!row) return;
  if (row.withdrawn_at) {
    if (row.drive_id) {
      if (!drive) return;
      await drive.remove(row.drive_id);
    }
    await db.from(AUDIO).update({ deleted_at: new Date().toISOString(), drive_id: null, verified_at: null }).eq("id", id);
    return;
  }
  if (!drive || !row.ciphertext) return;
  const key = await masterKey();
  if (!key) return;
  const data = Buffer.from(row.ciphertext, "base64");
  restoreAudio(data, { id, ms: row.ms, niche: row.niche, synthetic: row.synthetic }, row.wrapped_key, key);
  const parent = await drive.destination(row.niche, row.synthetic);
  const file = row.drive_id ?? await drive.nextId();
  if (!row.drive_id) {
    const claim = await db.from(AUDIO).update({ drive_id: file }).eq("id", id).is("withdrawn_at", null).is("drive_id", null).select("id").single();
    if (claim.error) return;
  }
  const current = await db.from("ch_box_current").select("id").eq("id", id).single();
  if (!current.data) return;
  await drive.put(file, parent, id + ".box", data);
  const verified = new Date().toISOString();
  const result = await db.from(AUDIO).update({ verified_at: verified, retry_at: verified, ciphertext: null }).eq("id", id).is("withdrawn_at", null);
  if (result.error) throw new Error("box commit");
}

let syncing = false;
export async function sweepBox() {
  const db = serviceClient();
  if (!db || syncing) return;
  syncing = true;
  try {
    const { data, error } = await db.rpc("ch_box_jobs");
    if (error) throw new Error("box queue");
    // Удалять только истёкшие отметки, не терять ID до подтверждения Google.
    const now = new Date().toISOString();
    const expired = await db.from(AUDIO).select("id").lte("expires_at", now).not("deleted_at", "is", null).limit(100);
    if (expired.data?.length) await db.from(AUDIO).delete().in("id", expired.data.map(a => a.id)).not("deleted_at", "is", null).lte("expires_at", now);
    const stops = await db.from("callhelper_box_stop").select("call_id").lte("expires_at", now).limit(100);
    if (stops.data?.length) await db.from("callhelper_box_stop").delete().in("call_id", stops.data.map(a => a.call_id)).lte("expires_at", now);
    if (!data?.length) return;
    const drive = await boxDrive().catch(() => null);
    for (const { id } of data) await syncOne(id, drive).catch(() => console.error("CallHelper Box: повтор выгрузки или удаления"));
  } finally { syncing = false; }
}
