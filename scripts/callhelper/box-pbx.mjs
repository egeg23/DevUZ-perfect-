/** Запускать по событию завершения звонка в АТС или таймером на стороне компании.
 * Каталог только для одобренных пар <call-id>.json и <call-id>.wav. */
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { lstat, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const version = "2026-12-20";
const exec = promisify(execFile);
const [dir, keyFile] = process.argv.slice(2);
if (dir === "--init") {
  const secret = "chb_" + randomBytes(32).toString("hex");
  await writeFile(keyFile, secret, { flag: "wx", mode: 0o600 });
  console.log(createHash("sha256").update(secret).digest("hex"));
  process.exit(0);
}
const key = (await readFile(keyFile, "utf8")).trim();
if (!/^chb_[a-f0-9]{64}$/.test(key)) throw new Error("box credential");
const base = "https://devuz.studio/api/callhelper/box/";
async function send(id) {
  const file = join(dir, id + ".json");
  if (!(await lstat(file)).isFile()) throw new Error();
  const m = JSON.parse(await readFile(file, "utf8"));
  const headers = { Authorization: "Bearer " + key };
  const request = async (method, body) => {
    const response = await fetch(base + id, { method, headers, body, redirect: "error", signal: AbortSignal.timeout(90_000) });
    const state = (await response.json()).state;
    if (!response.ok && response.status !== 410) throw new Error();
    return state;
  };
  if (m.withdraw === true) return request("DELETE");
  if (m.source !== "pbx" || m.terms !== version || m.operatorAgreed !== true || m.callerAgreed !== true ||
      m.screened !== true || m.transferAllowed !== true) throw new Error();
  Object.assign(headers, {
    "X-Box-Source": "pbx-cleared", "X-Box-Terms": version,
    "X-Box-Operator": m.operatorBasis, "X-Box-Caller": m.callerBasis, "X-Box-Consent-At": m.consentAt,
  });
  const result = await request("GET");
  if (result !== "ready") return result;
  const path = join(dir, id + ".wav");
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > 700_000_000) throw new Error();
  const input = ["-v", "error", "-protocol_whitelist", "file", "-f", "wav", "-i", path];
  const check = await exec("ffprobe", [...input, "-show_entries", "stream=channels", "-of", "csv=p=0"], { timeout: 15_000 });
  if (check.stdout.trim() !== "2") throw new Error();
  const { stdout } = await exec("ffmpeg", [...input, "-nostdin", "-xerror", "-map", "0:a:0", "-map_metadata", "-1",
    "-af", "asetpts=N/SR/TB", "-ar", "48000", "-c:a", "libopus", "-b:a", "32k", "-vbr", "off", "-frame_duration", "20",
    "-f", "ogg", "pipe:1"], { encoding: "buffer", timeout: 120_000, maxBuffer: 16 * 1024 * 1024 });
  headers["Content-Type"] = "audio/ogg";
  return request("POST", stdout);
}
for (const name of await readdir(dir)) {
  if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
  try {
    const state = await send(name.slice(0, -5));
    if (["withdrawn", "verified"].includes(state)) await rename(join(dir, name), join(dir, name + "." + state));
    console.log(state);
  } catch {
    console.error("Box: передача не подтверждена");
    process.exitCode = 1;
  }
}
