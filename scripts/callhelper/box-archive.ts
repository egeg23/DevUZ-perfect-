// Изолированный офлайн-пилот. Нет маршрута загрузки, чтения клиентских дисков или фонового сбора.
import { execFile } from "node:child_process";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { nicheKnown } from "@/lib/callhelper/niches";
import { REC_FILE_MAX } from "@/lib/callhelper/rec-storage";

export const GOAL_MS = 10_000 * 3_600_000;

// Снимок из доверенного реестра. Все ссылки непрозрачные, на одно основание
// и один звонок. Их нельзя принимать от расширения или извлекать из имени файла.
export type Clearance = {
  purpose: "devuz-box-training";
  organization: string;
  operatorBasis: string;
  callerBasis: string;
  niche: string;
  professional: boolean;
  validFrom: number;
  capturedAt: number;
  endedAt: number;
  deleteAt: number;
  approvedMs: number; // После проверки и исключения пауз и чувствительных фрагментов.
};

const uuid = (id: string) => typeof id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);

function media(program: "ffprobe" | "ffmpeg", input: Buffer, format: string, args: string[]) {
  return new Promise<{ stdout: Buffer; stderr: Buffer }>((resolve, reject) => {
    const child = execFile(program, [
      "-v", "error", "-protocol_whitelist", "pipe", "-f", format, "-i", "pipe:0", ...args,
    ], { encoding: "buffer", timeout: 120_000, killSignal: "SIGKILL", maxBuffer: REC_FILE_MAX },
    (error, stdout, stderr) => {
      // Не передаём stderr с метаданными исходника в лог.
      if (error || !stdout.length) reject(new Error("audio rejected"));
      else resolve({ stdout, stderr });
    });
    child.stdin?.on("error", () => reject(new Error("audio rejected")));
    child.stdin?.end(input);
  });
}

async function pack(webm: Buffer) {
  if (!webm.length || webm.length > REC_FILE_MAX) throw new Error("invalid size");
  const probe = await media("ffprobe", webm, "matroska", ["-show_entries", "stream=codec_name,channels", "-of", "json"]);
  const { streams } = JSON.parse(probe.stdout.toString());
  if (streams?.length !== 1 || streams[0].codec_name !== "opus" || streams[0].channels !== 2)
    throw new Error("expected stereo Opus");
  const opus = (await media("ffmpeg", webm, "matroska", [
    "-xerror", "-map", "0:a:0", "-map_metadata", "-1", "-map_metadata:s:a", "-1",
    "-c:a", "copy", "-f", "opus", "pipe:1",
  ])).stdout;
  // MediaRecorder может не указывать duration. Считаем декодированные отсчёты
  // и отпечаток PCM, чтобы повторная упаковка не увеличивала счётчик часов.
  const decoded = await media("ffmpeg", opus, "ogg", [
    "-xerror", "-af", "asetpts=N/SR/TB", "-c:a", "pcm_s16le", "-f", "hash", "-hash", "sha256",
    "-progress", "pipe:2", "-nostats", "pipe:1",
  ]);
  const micros = [...decoded.stderr.toString().matchAll(/^out_time_us=(\d+)$/gm)].at(-1)?.[1];
  const ms = Math.floor(Number(micros) / 1000);
  if (!(ms > 0) || !decoded.stderr.toString().includes("progress=end")) throw new Error("unknown duration");
  return { opus, ms, pcm: decoded.stdout };
}

export function openArchive(path: string, key: Buffer, lookup: (call: string) => Clearance | null) {
  if (key.length !== 32) throw new Error("missing archive key");
  const db = new DatabaseSync(path);
  const mac = (input: string | Buffer) => createHmac("sha256", key).update(input).digest("hex");
  const encryptionKey = Buffer.from(mac("box-archive-v1"), "hex");
  db.exec(`
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY, basis TEXT NOT NULL, pcm TEXT UNIQUE NOT NULL, ms INTEGER NOT NULL,
      deadline INTEGER NOT NULL, sealed BLOB NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS deadlines ON calls(deadline);
    CREATE TABLE IF NOT EXISTS withdrawn (token TEXT PRIMARY KEY) STRICT;
  `);
  const erase = db.prepare("DELETE FROM calls WHERE id=?");
  const purge = () => db.prepare("DELETE FROM calls WHERE deadline<=?").run(Date.now()).changes;
  function withdraw(id: string) {
    if (!uuid(id)) throw new Error("invalid reference");
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("INSERT OR IGNORE INTO withdrawn VALUES (?)").run(mac(id));
      erase.run(id);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  function clearance(id: string) {
    if (!uuid(id) || db.prepare("SELECT 1 FROM withdrawn WHERE token=?").get(mac(id))) return null;
    const c = lookup(id);
    if (!c || c.purpose !== "devuz-box-training" || c.professional !== true || !nicheKnown(c.niche)
      || ![c.organization, c.operatorBasis, c.callerBasis].every(uuid) || c.operatorBasis === c.callerBasis
      || ![c.validFrom, c.capturedAt, c.endedAt, c.deleteAt, c.approvedMs].every(Number.isSafeInteger)
      || c.approvedMs < 0 || c.validFrom > c.capturedAt || c.capturedAt >= c.endedAt
      || c.endedAt > Date.now() || c.deleteAt <= Date.now()) return null;
    const basis = mac(JSON.stringify([id, c.organization, c.operatorBasis, c.callerBasis, c.niche,
      c.validFrom, c.capturedAt, c.endedAt, c.deleteAt]));
    return { ...c, basis };
  }

  async function save(id: string, webm: Buffer) {
    const before = clearance(id);
    if (!before) throw new Error("outside scope");
    const { opus, ms, pcm } = await pack(webm);
    const digest = mac(pcm);
    db.exec("BEGIN IMMEDIATE");
    try {
      const c = clearance(id);
      if (c?.basis !== before.basis || ms > c.endedAt - c.capturedAt || c.approvedMs > ms)
        throw new Error("outside scope");
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
      cipher.setAAD(Buffer.from([c.basis, digest, ms].join("/")));
      const sealed = Buffer.concat([iv, cipher.update(opus), cipher.final(), cipher.getAuthTag()]);
      db.prepare("INSERT INTO calls VALUES (?,?,?,?,?,?)").run(id, c.basis, digest, ms, c.deleteAt, sealed);
      db.exec("COMMIT");
      return { ms, bytes: sealed.length };
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  function objectFor(id: string) {
    const c = clearance(id);
    if (!c) throw new Error("outside scope");
    const row = db.prepare("SELECT sealed FROM calls WHERE id=? AND basis=? AND deadline>?").get(id, c.basis, Date.now());
    if (!row) throw new Error("unavailable");
    return { niche: c.niche, name: mac("object/" + id) + ".box", data: Buffer.from(row.sealed as Uint8Array) };
  }

  function restore(id: string, remote?: Buffer) {
    const c = clearance(id);
    if (!c) throw new Error("outside scope");
    const row = db.prepare("SELECT pcm,ms FROM calls WHERE id=? AND basis=? AND deadline>?").get(id, c.basis, Date.now());
    if (!row || c.approvedMs !== row.ms) throw new Error("not fully reviewed");
    const bytes = remote ?? objectFor(id).data;
    const cipher = createDecipheriv("aes-256-gcm", encryptionKey, bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from([c.basis, row.pcm, row.ms].join("/")));
    cipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]);
  }

  function progress() {
    purge();
    const niches: Record<string, number> = {};
    let storedMs = 0, approvedMs = 0, bytes = 0;
    for (const row of db.prepare("SELECT id,basis,ms,length(sealed) AS bytes FROM calls").all()) {
      const c = clearance(String(row.id));
      if (!c || c.basis !== row.basis) continue;
      storedMs += Number(row.ms);
      bytes += Number(row.bytes);
      // В пилоте допускаем распаковку только целиком проверенных разговоров.
      if (c.approvedMs !== row.ms) continue;
      approvedMs += c.approvedMs;
      niches[c.niche] = (niches[c.niche] ?? 0) + c.approvedMs;
    }
    return { storedMs, bytes, approvedMs, byNicheMs: niches, remainingMs: Math.max(0, GOAL_MS - approvedMs) };
  }

  purge();
  return { save, objectFor, restore, withdraw, purge, progress, close: () => db.close() };
}
