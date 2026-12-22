// Общее для синтетических звонков CallHelper: запросы к API v1, реплика потоком и
// прежним путём. Ключ колл-центра — только в CH_KEY, в git не кладётся.
const KEY = (process.env.CH_KEY || "").trim();
if (!KEY) throw new Error("нет CH_KEY");
export const B = process.env.BASE || "https://devuz.studio/api/callhelper/v1";
const H = { Authorization: `Bearer ${KEY}` };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = () => performance.now();
// Сколько кадров тишины по 30 мс после `soon` до конца реплики: 11 — как у расширения (пауза 540 мс).
const TAIL = Number(process.env.CH_TAIL ?? 11);

export async function j(method, path, body, raw) {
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

// События звонка вторым потоком (`calls/{id}/events`): слова, пока человек говорит, и ранний ответ сценария.
export async function listen(callId) {
  const r = await fetch(`${B}/calls/${callId}/events`, { headers: H });
  if (r.status !== 200) return null;
  const ear = { turns: new Map() };
  (async () => {
    const dec = new TextDecoder();
    let buf = "";
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const ev = JSON.parse(buf.slice(0, i) || "{}");
        buf = buf.slice(i + 1);
        if (ev.turn) ear.turns.get(ev.turn)?.at.push({ at: t0(), ev });
      }
    }
  })().catch(() => {});
  return ear;
}

// Реплика потоком: звук кусками по 100 мс в темпе речи, на конце — пауза 210 мс и кадр soon, потом итог.
let turns = 0;
export async function live(callId, who, pcm, lines, ear) {
  const turn = ear ? `s${++turns}` : "";
  if (ear) ear.turns.set(turn, { at: [] });
  const CH = 3200; // 100 мс
  let audioEnd = 0;
  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(ctl) {
      if (turn) ctl.enqueue(frame(2, enc.encode(JSON.stringify({ lines }))));
      for (let at = 0; at < pcm.length; at += CH) {
        ctl.enqueue(frame(1, pcm.subarray(at, Math.min(at + CH, pcm.length))));
        await sleep(100);
      }
      audioEnd = t0();
      // Тишина тоже уходит, как у расширения: распознаванию нужен её звук.
      for (let i = 0; i < 7; i++) { ctl.enqueue(frame(1, new Uint8Array(960))); await sleep(30); }
      ctl.enqueue(frame(2, enc.encode(JSON.stringify({ soon: true, lines }))));
      for (let i = 0; i < TAIL; i++) { ctl.enqueue(frame(1, new Uint8Array(960))); await sleep(30); }
      ctl.enqueue(frame(2, enc.encode(JSON.stringify({ lines }))));
      ctl.close();
    },
  });
  const r = await fetch(`${B}/calls/${callId}/live?who=${who}${process.env.CH_EOU ? `&eou=${process.env.CH_EOU}` : ""}${process.env.CH_AI ? `&ai=${process.env.CH_AI}` : ""}${process.env.CH_KEEP ? `&keep=${process.env.CH_KEEP}` : ""}${turn ? `&turn=${turn}` : ""}`, { method: "POST", headers: { ...H, "content-type": "application/octet-stream" }, body, duplex: "half" });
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
      if ("text" in ev && out.t.text === undefined) { out.t.text = dt; out.text = ev.text; out.ready = ev.ready; }
      if (ev.hint && out.t.hint === undefined) { out.t.hint = dt; out.objection = ev.hint.objection?.name ?? ev.hint.objection?.title ?? null; out.scriptAnswer = ev.phrase; }
      if (ev.hint?.objection && out.t.answer === undefined) {
        out.t.answer = dt;
        out.objection = ev.hint.objection.name ?? ev.hint.objection.title;
        out.scriptAnswer = ev.phrase;
      }
      if ("delta" in ev) { if (out.t.word === undefined) out.t.word = dt; phrase += ev.delta; }
      if (ev.source === "model" && ev.phrase) { out.t.phrase = dt; phrase = ev.phrase; }
      if (ev.cut) out.cut = true;
      if (ev.error) out.error = ev.error;
    }
  }
  out.phrase = phrase;
  if (ear) {
    const mine = ear.turns.get(turn).at;
    // Когда на экране уже стояли все слова реплики и когда пришёл ответ сценария: до конца звука — с минусом.
    const plain = (s) => (s ?? "").toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я]+/g, "");
    const whole = mine.find((e) => "words" in e.ev && plain(e.ev.words) === plain(out.text));
    const early = mine.find((e) => e.ev.early);
    const first = mine.find((e) => "words" in e.ev);
    if (first) out.t.first = Math.round(first.at - audioEnd);
    if (whole) out.t.words = Math.round(whole.at - audioEnd);
    if (early) (out.t.early = Math.round(early.at - audioEnd)), (out.early = early.ev.hint.objection.name);
  }
  return out;
}

export async function oldRoad(callId, who, pcm, lines) {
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
