// Тридцать синтетических звонков, по одному на нишу (niches.json): распознавание, возражения,
// скорость и фразы ИИ через боевой поток. Как запускать — README.md рядом.
//   CH_KEY=chk_… CH_AUDIO_DIR=<папка> node niches.mjs [сколько разом] [ниша,ниша]
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { B, j, live, listen } from "./client.mjs";

const here = new URL(".", import.meta.url).pathname;
const dir = (process.env.CH_AUDIO_DIR || here).replace(/\/?$/, "/");
const WIDTH = Number(process.argv[2]) || 5;
const only = (process.argv[3] || "").split(",").filter(Boolean);
const calls = JSON.parse(readFileSync(here + "niches.json", "utf8"))
  .map((call, n) => ({ ...call, phone: n % 2 === 1 }))
  .filter((call) => !only.length || only.includes(call.niche));

const pcmOf = (call, i) => `${dir}${call.niche}-${String(i).padStart(2, "0")}.pcm`;
const missing = calls.flatMap((call) => call.turns.map((_, i) => pcmOf(call, i))).filter((path) => !existsSync(path));
if (missing.length) throw new Error(`нет звука: ${missing.length} реплик, сначала voices.py (README)`);

// Числа сервис пишет цифрами («в 11», «2019 года»), в диалоге они словами: это не ошибка, из счёта убраны.
const NUMBER = /^(\d+|ноль|од(ин|на|ного)|дв[ае]|двух|вдвое|три|тр[её]х|четыре|пят(ь|ого|и)|шест(ь|и|ого)|сем(ь|и)|восемь|восьми|девят(ь|и|надцатого)|десят(ь|и|ого)|(один|две|три|четыр|пят|шест|сем|восем|девят)надцать|двадцать|тридцать|сорок|пятьдесят|шестьдесят|семьдесят|сто|двести|триста|тысяч[аи]?|миллион(ов)?|шестого)$/;
const words = (text) => (text ?? "").toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9\s]/g, " ").split(/\s+/).filter((w) => w && !NUMBER.test(w));
/** Доля ошибок в словах: сколько слов вставить, убрать или заменить на одно сказанное. */
function wer(said, heard) {
  const a = words(said);
  const b = words(heard);
  let row = b.map((_, i) => i + 1);
  row.unshift(0);
  a.forEach((w, i) => {
    const next = [i + 1];
    b.forEach((v, k) => next.push(Math.min(next[k] + 1, row[k + 1] + 1, row[k] + (w === v ? 0 : 1))));
    row = next;
  });
  return { errors: row.at(-1), words: a.length };
}

async function one(call) {
  const out = { niche: call.niche, phone: call.phone, turns: [] };
  const template = (await j("GET", `/templates/${call.niche}`)).data?.script;
  // Обычный путь компании: готовый сценарий ниши, режим «Наш скрипт», своё название.
  const saved = await j("PUT", "/scripts", { name: `Синтетика ${call.niche}`, script: { ...template, mode: "ours", niche: call.niche, company: call.company } });
  const script = saved.data?.script?.id ?? saved.data?.id;
  if (!script) return { ...out, error: `сценарий: ${saved.status} ${JSON.stringify(saved.data).slice(0, 200)}` };
  const started = await j("POST", "/calls", { script_id: script, operator: "Синтетика", external_id: `synth-${call.niche}`, source: "synthetic" });
  const id = started.data?.call?.id;
  if (!id) return { ...out, error: `звонок: ${started.status} ${JSON.stringify(started.data).slice(0, 200)}` };
  const lines = [];
  const ear = process.env.CH_EVENTS === "1" ? await listen(id) : null;
  try {
    for (const [i, [w, said, expected]] of call.turns.entries()) {
      const who = w === "o" ? "operator" : "client";
      const turn = { who, said, ...(who === "client" ? { expected: expected ?? null } : {}) };
      const got = await live(id, who, new Uint8Array(readFileSync(pcmOf(call, i))), [...lines], ear);
      const { events: _, ...rest } = got;
      Object.assign(turn, rest, { wer: wer(said, got.text) });
      out.turns.push(turn);
      lines.push({ who, text: got.text || said, ...(got.objection ? { tag: got.objection } : {}) });
    }
  } catch (error) {
    out.error = String(error?.message ?? error);
  } finally {
    const end = await j("POST", `/calls/${id}/end`, { lines, outcome: "booked" }).catch(() => null);
    out.summary = end?.data?.call?.summary ?? null;
    await j("DELETE", `/scripts/${script}`).catch(() => null);
  }
  return out;
}

const mid = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? null;
const p90 = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.9)] ?? null;

const results = [];
const queue = [...calls];
await Promise.all(Array.from({ length: WIDTH }, async () => {
  for (let call = queue.shift(); call; call = queue.shift()) {
    const done = await one(call);
    results.push(done);
    const client = done.turns.filter((t) => t.who === "client");
    const asked = client.filter((t) => t.expected);
    console.log(done.niche, done.error ?? "", "возражения", `${asked.filter((t) => t.objection === t.expected).length}/${asked.length}`, "фразы ИИ", `${client.filter((t) => t.phrase && t.t?.word !== undefined).length}/${client.length}`);
  }
}));

const turns = results.flatMap((r) => r.turns.map((t) => ({ ...t, phone: r.phone })));
const client = turns.filter((t) => t.who === "client");
const asked = client.filter((t) => t.expected);
const share = (list) => +(100 * list.reduce((n, t) => n + t.wer.errors, 0) / Math.max(1, list.reduce((n, t) => n + t.wer.words, 0))).toFixed(1);
const times = (key) => client.map((t) => t.t?.[key]).filter((v) => typeof v === "number");
const total = {
  base: B,
  calls: results.length,
  failed: results.filter((r) => r.error).map((r) => `${r.niche}: ${r.error}`),
  turns: turns.length,
  noText: turns.filter((t) => !t.text).length,
  wordErrors: { all: share(turns), clean: share(client.filter((t) => !t.phone)), phone: share(client.filter((t) => t.phone)) },
  objections: { asked: asked.length, right: asked.filter((t) => t.objection === t.expected).length, other: asked.filter((t) => t.objection && t.objection !== t.expected).length, none: asked.filter((t) => !t.objection).length, extra: client.filter((t) => !t.expected && t.objection).length },
  phrases: { client: client.length, ai: times("word").length, cut: client.filter((t) => t.cut).length },
  ms: Object.fromEntries(["text", "hint", "answer", "word", "phrase"].map((k) => [k, { median: mid(times(k)), p90: p90(times(k)) }])),
};
console.log(JSON.stringify(total, null, 2));
writeFileSync(`${dir}niches-${Date.now()}.json`, JSON.stringify({ total, results }, null, 2));
