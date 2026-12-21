import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

import { open, seal } from "@/lib/ads/crypto";

export const BOX_MAX_BYTES = 16 * 1024 * 1024;
export const BOX_VERSION = "2026-12-20";
export const BOX_LIFETIME = 90 * 86_400_000;

const crc = Uint32Array.from({ length: 256 }, (_, i) => {
  let n = i << 24;
  for (let j = 0; j < 8; j++) n = (n << 1) ^ (n < 0 ? 0x04c11db7 : 0);
  return n;
});

/** Только профиль нашего экспортёра АТС. Один поток Ogg Opus, 20 мс / 80 байт.
 * Считаем пакеты, проверяем границы, CRC, преамбулу и обрезку последнего кадра.
 * Отпечаток не зависит от случайного серийного номера контейнера. */
export function inspectAudio(data: Buffer, master: Buffer) {
  if (data.length > BOX_MAX_BYTES || data.length < 100) return null;
  let page = 0, frames = 0, samples = 0, end = false;
  const hash = createHmac("sha256", master).update("box-fingerprint-v1");
  for (let i = 0; i < data.length; page++) {
    if (end || i + 27 > data.length || data.toString("latin1", i, i + 5) !== "OggS\0") return null;
    const flags = data[i + 5], count = data[i + 26];
    const start = i + 27 + count;
    if (!count || start > data.length || data.readUInt32LE(i + 14) !== data.readUInt32LE(14) || data.readUInt32LE(i + 18) !== page) return null;
    const sizes = data.subarray(i + 27, start);
    const next = start + sizes.reduce((a, b) => a + b, 0);
    if (next > data.length) return null;
    let sum = 0;
    for (let j = i; j < next; j++) {
      const byte = j >= i + 22 && j < i + 26 ? 0 : data[j];
      sum = (sum << 8) ^ crc[(sum >>> 24) ^ byte];
    }
    if ((sum >>> 0) !== data.readUInt32LE(i + 22)) return null;
    const body = data.subarray(start, next);
    if (page === 0) {
      if (flags !== 2 || count !== 1 || !body.equals(Buffer.from("4f707573486561640102380180bb0000000000", "hex"))) return null;
    } else if (page === 1) {
      if (flags || count !== 1 || body.toString("latin1", 0, 8) !== "OpusTags") return null;
    } else {
      end = flags === 4;
      if ((!end && flags !== 0) || sizes.some(n => n !== 80)) return null;
      for (let j = 0; j < body.length; j += 80) {
        const toc = body[j], config = toc >> 3;
        // libopus дополняет короткие кадры до 80 байт кодом 3 (RFC 6716 §3.2).
        const frameMs = config < 12 ? [10, 20, 40, 60][config % 4] : config < 16 ? [10, 20][config % 2] : [2.5, 5, 10, 20][config % 4];
        const code = toc & 3;
        const count = code === 3 ? body[j + 1] & 63 : code === 0 ? 1 : 2;
        if (count * frameMs !== 20) return null;
      }
      hash.update(body);
      frames += count;
      samples = Number(data.readBigUInt64LE(i + 6));
      const trimmed = frames * 960 - samples;
      if (trimmed < 0 || trimmed >= 960 || (!end && trimmed !== 0)) return null;
    }
    i = next;
  }
  const ms = Math.floor((samples - 312) / 48);
  return end && ms >= 1000 && ms <= 3_600_000 ? { ms, fingerprint: hash.digest("hex") } : null;
}

type Binding = { id: string; niche: string; ms: number; synthetic: boolean };
const aad = (b: Binding) => Buffer.from(JSON.stringify(["box-v1", b.id, b.niche, b.ms, b.synthetic]));

export function packAudio(data: Buffer, binding: Binding, master: Buffer) {
  const key = randomBytes(32);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce).setAAD(aad(binding));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return {
    ciphertext: Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64"),
    wrapped_key: seal(key.toString("base64"), master),
  };
}

export function restoreAudio(blob: Buffer, binding: Binding, wrapped: string, master: Buffer) {
  const key = open<string>(wrapped, master);
  if (!key) throw new Error("box key");
  const cipher = createDecipheriv("aes-256-gcm", Buffer.from(key, "base64"), blob.subarray(0, 12));
  cipher.setAAD(aad(binding)).setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([cipher.update(blob.subarray(28)), cipher.final()]);
}
