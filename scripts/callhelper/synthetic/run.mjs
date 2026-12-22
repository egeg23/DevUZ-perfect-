// Синтетический звонок CallHelper через боевой API: две дороги на каждую реплику.
// Как запускать — README.md рядом. Ключ колл-центра — в CH_KEY, в git не кладётся.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { B, j, live, oldRoad } from "./client.mjs";

const here = new URL(".", import.meta.url).pathname;
const dir = (process.env.CH_AUDIO_DIR || here).replace(/\/?$/, "/");
const SCRIPT_ID = process.argv[2];
const MODE = process.argv[3] || "both"; // both | live | stt
const dialog = JSON.parse(readFileSync(here + "dialog.json", "utf8"));

const report = { started: new Date().toISOString(), base: B, turns: [] };
// Все реплики — до звонка: иначе звонок останется открытым и займёт место.
const pcmOf = dialog.map((_, i) => `${dir}${String(i).padStart(2, "0")}.pcm`);
const missing = pcmOf.filter((path) => !existsSync(path));
if (missing.length) throw new Error(`нет звука реплик: ${missing.join(", ")} — сначала tts.py и ffmpeg (README)`);
const call = await j("POST", "/calls", { script_id: SCRIPT_ID, operator: "Синтетика", external_id: "synth-" + Date.now(), source: "synthetic" });
console.log("call", call.status, call.data?.call?.id ?? call.data);
if (!call.data?.call?.id) throw new Error(`звонок не завёлся: ${call.status}`);
const callId = call.data.call.id;
const lines = [];
try {
  for (let i = 0; i < dialog.length; i++) {
    const [who, said] = dialog[i];
    const pcm = new Uint8Array(readFileSync(pcmOf[i]));
    const turn = { i, who, said, seconds: +(pcm.length / 32000).toFixed(1) };
    if (MODE !== "stt") turn.live = await live(callId, who, pcm, [...lines]);
    if (MODE !== "live") turn.old = await oldRoad(callId, who, pcm, [...lines]);
    delete turn.live?.events;
    const heard = turn.live?.text ?? turn.old?.text ?? said;
    lines.push({ who, text: heard });
    report.turns.push(turn);
    console.log(JSON.stringify(turn));
  }
} catch (error) {
  report.error = String(error?.message ?? error);
  console.error("сбой:", report.error);
} finally {
  // Звонок закрываем всегда, отчёт пишем и частичный.
  const end = await j("POST", `/calls/${callId}/end`, { lines, outcome: report.error ? undefined : "booked" }).catch((e) => ({ status: 0, data: { error: String(e) } }));
  report.end = { status: end.status, summary: end.data?.call?.summary, error: end.status === 200 ? undefined : end.data?.error };
  console.log("end", end.status, JSON.stringify(end.data?.call?.summary));
  writeFileSync(dir + `report-${Date.now()}.json`, JSON.stringify(report, null, 2));
}
if (report.error) process.exitCode = 1;
