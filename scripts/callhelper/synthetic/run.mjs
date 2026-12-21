// Синтетический звонок CallHelper через боевой API: две дороги на каждую реплику.
// Как запускать — README.md рядом. Ключ колл-центра — в CH_KEY, в git не кладётся.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const here = new URL(".", import.meta.url).pathname;
const dir = (process.env.CH_AUDIO_DIR || here).replace(/\/?$/, "/");
const KEY = (process.env.CH_KEY || "").trim();
if (!KEY) throw new Error("нет CH_KEY");
const B = process.env.BASE || "https://devuz.studio/api/callhelper/v1";
const SCRIPT_ID = process.argv[2];
const MODE = process.argv[3] || "both"; // both | live | stt
const dialog = JSON.parse(readFileSync(here + "dialog.json", "utf8"));
const H = { Authorization: `Bearer ${KEY}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = () => performance.now();

async function j(method, path, body, raw) {
  const r = await fetch(B + path, { method, headers: { ...H, ...(raw ? { "content-type": "application/octet-stream" } : body ? { "content-type": "application/json" } : {}) }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}

function frame(kind, data) {
  const out = new Uint8Array(5 + data.length);
  out[0] = kind;
  new DataView(out.buffer).setUint32(1, data.length);
  out.set(data, 5);
  return out;
}

// Реплика потоком: звук кусками по 100 мс в темпе речи, на конце — пауза 210 мс и кадр soon, потом итог.
async function live(callId, who, pcm, lines) {
  const CH = 3200; // 100 мс
  let audioEnd = 0;
  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(ctl) {
      for (let at = 0; at < pcm.length; at += CH) {
        ctl.enqueue(frame(1, pcm.subarray(at, Math.min(at + CH, pcm.length))));
        await sleep(100);
      }
      audioEnd = t0();
      await sleep(210);
      ctl.enqueue(frame(2, enc.encode(JSON.stringify({ soon: true, lines }))));
      await sleep(340);
      ctl.enqueue(frame(2, enc.encode(JSON.stringify({ lines }))));
      ctl.close();
    },
  });
  const r = await fetch(`${B}/calls/${callId}/live?who=${who}`, { method: "POST", headers: { ...H, "content-type": "application/octet-stream" }, body, duplex: "half" });
  if (r.status !== 200) return { status: r.status, error: await r.text() };
  const out = { status: 200, events: [], t: {} };
  const dec = new TextDecoder();
  let buf = "";
  let phrase = "";
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const ev = JSON.parse(line);
      const dt = Math.round(t0() - audioEnd);
      out.events.push(ev);
      if ("text" in ev && out.t.text === undefined) { out.t.text = dt; out.text = ev.text; }
      if (ev.hint && out.t.hint === undefined) { out.t.hint = dt; out.objection = ev.hint.objection?.name ?? ev.hint.objection?.title ?? null; out.scriptAnswer = ev.phrase; }
      if (ev.hint && out.objection == null && ev.hint.objection) out.objection = ev.hint.objection.name ?? ev.hint.objection.title;
      if ("delta" in ev) { if (out.t.word === undefined) out.t.word = dt; phrase += ev.delta; }
      if (ev.source === "model" && ev.phrase) { out.t.phrase = dt; phrase = ev.phrase; }
      if (ev.cut) out.cut = true;
      if (ev.error) out.error = ev.error;
    }
  }
  out.phrase = phrase;
  return out;
}

async function oldRoad(callId, who, pcm, lines) {
  let s = t0();
  const heard = await j("POST", `/calls/${callId}/stt?who=${who}`, null, pcm);
  const res = { status: heard.status, t: { stt: Math.round(t0() - s) }, text: heard.data?.text, error: heard.data?.error };
  if (heard.status !== 200 || who !== "client") return res;
  const all = [...lines, { who: "client", text: heard.data.text }];
  s = t0();
  const fast = await j("POST", `/calls/${callId}/hint`, { lines: all, fast: true });
  res.t.fast = Math.round(t0() - s);
  res.fastStatus = fast.status;
  if (fast.status !== 200) res.fastError = fast.data?.error ?? fast.data;
  res.fastObjection = fast.data?.hint?.objection?.name ?? null;
  s = t0();
  const ai = await j("POST", `/calls/${callId}/hint`, { lines: all });
  res.t.ai = Math.round(t0() - s);
  res.aiStatus = ai.status;
  if (ai.status !== 200) res.aiError = ai.data?.error ?? ai.data;
  res.objection = ai.data?.hint?.objection?.name ?? null;
  res.phrase = ai.data?.phrase;
  res.source = ai.data?.source;
  return res;
}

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
