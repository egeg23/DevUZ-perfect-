import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { closeSync, fsyncSync, lstatSync, openSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { Buffer as ScoutBuffer, BufferedMessage, BufferJournal } from "./buffer";

const LIMIT = 10_000;
const MAX_BYTES = 64 * 1024;
const FORMAT = Buffer.from("SQ1");

function identity(m: BufferedMessage): string {
  if (!Number.isSafeInteger(m.chatId) || !Number.isSafeInteger(m.messageId)) throw new Error("scout queue: invalid identity");
  return `${m.chatId}:${m.messageId}`;
}

/** Single-worker, local encrypted journal. Directory is provisioned outside
 * the checkout, on persistent storage, with mode 0700. Never log records.
 * Acknowledgement follows successful processing, not model acceptance.
 */
export function createScoutJournal<T extends BufferedMessage>(
  directory: string, keyHex: string, limit = LIMIT,
): BufferJournal<T> & { hasCapacity: () => boolean } {
  if (!isAbsolute(directory) || !/^[a-fA-F0-9]{64}$/.test(keyHex)) throw new Error("scout queue: invalid configuration");
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > LIMIT) throw new Error("scout queue: invalid capacity");
  const dir = lstatSync(directory);
  if (!dir.isDirectory() || (dir.mode & 0o077) !== 0 || (process.getuid && dir.uid !== process.getuid())) {
    throw new Error("scout queue: directory must be private and owned by worker");
  }
  const key = Buffer.from(keyHex, "hex");
  const name = (m: T) => createHmac("sha256", key).update(identity(m)).digest("hex") + ".queue";
  const entries = () => readdirSync(directory).filter(f => /^[a-f0-9]{64}\.queue$/.test(f));
  const syncDirectory = () => {
    const fd = openSync(directory, "r");
    try { fsyncSync(fd); } finally { closeSync(fd); }
  };
  const decode = (file: string): T => {
    const p = join(directory, file);
    const stat = lstatSync(p);
    if (!stat.isFile() || stat.size > MAX_BYTES + 31 || stat.size < 31 || (stat.mode & 0o077)) throw new Error("scout queue: invalid record");
    const raw = readFileSync(p);
    if (!raw.subarray(0, 3).equals(FORMAT)) throw new Error("scout queue: unknown record version");
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(3, 15));
    decipher.setAAD(Buffer.from(file));
    decipher.setAuthTag(raw.subarray(15, 31));
    const plain = Buffer.concat([decipher.update(raw.subarray(31)), decipher.final()]);
    const m = JSON.parse(plain.toString("utf8")) as T;
    if (name(m) !== file) throw new Error("scout queue: identity mismatch");
    return m;
  };
  return {
    hasCapacity: () => entries().length < limit,
    load() {
      // Temporary files are uncommitted writes; no acknowledged record is discarded.
      const files = entries().sort((a, b) => lstatSync(join(directory, a)).mtimeMs - lstatSync(join(directory, b)).mtimeMs);
      if (files.length > limit) throw new Error("scout queue: capacity exceeded");
      return files.map(decode);
    },
    put(m) {
      const file = name(m);
      const p = join(directory, file);
      const files = entries();
      if (!files.includes(file) && files.length >= limit) throw new Error("scout queue: capacity exceeded");
      const plain = Buffer.from(JSON.stringify(m));
      if (plain.length > MAX_BYTES) throw new Error("scout queue: record too large");
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(Buffer.from(file));
      const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
      const data = Buffer.concat([FORMAT, nonce, cipher.getAuthTag(), encrypted]);
      const tmp = join(directory, "." + randomBytes(16).toString("hex") + ".tmp");
      try {
        const fd = openSync(tmp, "wx", 0o600);
        try { writeFileSync(fd, data); fsyncSync(fd); } finally { closeSync(fd); }
        renameSync(tmp, p);
        syncDirectory();
      } finally {
        try { unlinkSync(tmp); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
      }
    },
    ack(m) {
      const file = name(m);
      let actual: T;
      try { actual = decode(file); }
      catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return; throw e; }
      // A later edit may have been written while the earlier version was in flight.
      if (JSON.stringify(actual) !== JSON.stringify(m)) return;
      unlinkSync(join(directory, file));
      syncDirectory();
    },
  };
}

/** Bound startup retries on a full journal: keep intake closed while the
 * existing backoff rotates a failed batch and isolates its messages.
 * Do not keep retrying indefinitely during a global provider/disk outage. */
export const STARTUP_RETRY_LIMIT = 3;

export async function recoverBeforeIntake<T extends BufferedMessage>(
  buffer: Pick<ScoutBuffer<T>, "flush" | "waitForRetry">, journal: { hasCapacity: () => boolean },
): Promise<void> {
  await buffer.flush();
  for (let retry = 0; !journal.hasCapacity() && retry < STARTUP_RETRY_LIMIT; retry++) {
    if (!await buffer.waitForRetry()) break;
  }
  if (!journal.hasCapacity()) throw new Error("scout queue: no capacity after startup replay");
}
