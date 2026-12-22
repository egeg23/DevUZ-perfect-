import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_API_BASE } from "@/content/callhelper-api";
import { AUDIO_MAX_BYTES, AUDIO_MIN_BYTES, AUDIO_RATE } from "@/lib/callhelper/orgs";

import { LIVE_AUDIO, LIVE_META, RATE, SHIFT, Segmenter, callIsOver, insertLine, keepHeld, lineReader, liveFrame, makeResampler, phraseParts, splitLead, toPcm16 } from "../extension/callhelper/audio-core.mjs";
import { API_PATH, CLOUD_ORIGIN, checkServer, isBox, isLocalHost, permissionFor, quotaLine } from "../extension/callhelper/server.mjs";
import { ZIP_PATH, packExtension } from "../scripts/callhelper/pack-extension.mjs";

/**
 * Расширение DevUz CallHelper для Chrome (владелец, 26.11.2026: «клиенты
 * чтобы видели прям расширением»): нарезка речи на реплики, права, архив.
 */

const EXT = "extension/callhelper";

function tone(ms: number, amp: number, rate = RATE): Float32Array {
  const out = new Float32Array(Math.round((rate * ms) / 1000));
  for (let i = 0; i < out.length; i++) out[i] = amp * Math.sin((2 * Math.PI * 220 * i) / rate) + (Math.random() - 0.5) * 0.001;
  return out;
}
const join = (...parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
function feedAll(seg: InstanceType<typeof Segmenter>, signal: Float32Array, chunk = 2048) {
  const out = [];
  for (let i = 0; i < signal.length; i += chunk) out.push(...seg.feed(signal.subarray(i, i + chunk)));
  return out;
}

test("частота: 48 000 и 44 100 сводятся к 16 000, остаток между кусками не теряется", () => {
  assert.equal(RATE, AUDIO_RATE, "расширение и сервер говорят об одной частоте");
  for (const from of [48000, 44100]) {
    const resample = makeResampler(from);
    let got = 0;
    for (let i = 0; i < 100; i++) got += resample(new Float32Array(2048)).length;
    const want = (100 * 2048 * RATE) / from;
    assert.ok(Math.abs(got - want) <= 2, `${from}: ${got} против ${want}`);
  }
  assert.equal(makeResampler(16000)(new Float32Array(100)).length, 100);
  assert.deepEqual([...toPcm16(Float32Array.from([0, 1, -1, 2]))], [0, 32767, -32768, 32767]);
});

test("нарезка: одна фраза между паузами — одна реплика, щелчок и тишина не уходят", () => {
  const seg = new Segmenter();
  const out = feedAll(seg, join(tone(1000, 0), tone(1500, 0.2), tone(1500, 0)));
  assert.equal(out.length, 1);
  const ms = (out[0].pcm.length / RATE) * 1000;
  assert.ok(ms >= 1500 && ms <= 2100, `длина ${ms} мс: речь, немного до и хвост тишины`);
  assert.ok(out[0].startMs >= 700 && out[0].startMs <= 1050, `начало ${out[0].startMs} мс`);
  assert.ok(out[0].pcm.byteLength >= AUDIO_MIN_BYTES);

  assert.equal(feedAll(new Segmenter(), join(tone(800, 0), tone(120, 0.3), tone(1500, 0))).length, 0, "щелчок — не речь");
  assert.equal(feedAll(new Segmenter(), tone(5000, 0)).length, 0, "тишина не уходит на сервер");
});

test("нарезка: длинный монолог режется на куски, которые сервер примет", () => {
  const seg = new Segmenter();
  const out = feedAll(seg, join(tone(500, 0), tone(30_000, 0.2)));
  const last = seg.flush();
  if (last) out.push(last);
  assert.ok(out.length >= 3, `кусков ${out.length}`);
  for (const piece of out) assert.ok(piece.pcm.byteLength <= AUDIO_MAX_BYTES, "кусок не длиннее 20 секунд");
  for (let i = 1; i < out.length; i++) assert.ok(out[i].startMs > out[i - 1].startMs, "куски идут по времени");
});

test("реплики двух голосов встают по времени начала", () => {
  const lines: { who: string; text: string; t: number }[] = [];
  insertLine(lines, { who: "operator", text: "а", t: 100 });
  insertLine(lines, { who: "client", text: "в", t: 900 });
  insertLine(lines, { who: "operator", text: "б", t: 500 });
  assert.deepEqual(lines.map((l) => l.text), ["а", "б", "в"]);
});

test("расширение: третья версия манифеста, прав только нужные, ходит только на наш API или коробку", () => {
  const manifest = JSON.parse(readFileSync(`${EXT}/manifest.json`, "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual([...manifest.permissions].sort(), ["activeTab", "sidePanel", "storage", "tabCapture"]);
  assert.deepEqual(manifest.host_permissions, ["https://devuz.studio/*"], "облако — постоянное право");
  assert.deepEqual(manifest.optional_host_permissions, ["https://*/*", "http://*/*"], "адрес коробки — по запросу у человека");
  assert.equal(manifest.content_scripts, undefined, "в страницы колл-центра расширение не встраивается");
  const panel = readFileSync(`${EXT}/panel.mjs`, "utf8");
  assert.equal(CLOUD_ORIGIN + API_PATH, `https://devuz.studio${CALLHELPER_API_BASE}`, "адрес API");
  assert.match(panel, /fetch\(cfg\.server \+ API_PATH \+ path/, "запросы идут только на проверенный адрес");
  assert.match(panel, /chrome\.permissions\.request\(\{ origins: \[permissionFor/, "право на коробку спрашивается у человека");
  assert.match(panel, /checkServer\(saved\.server/, "сохранённый адрес проверяется заново");
  assert.doesNotMatch(panel, /innerHTML|insertAdjacentHTML|eval\(|new Function/, "текст разговора на экран только как текст");
  assert.match(panel, /source\.connect\(ctx\.destination\)/, "звук вкладки возвращается оператору");
  // Звонок в программе на компьютере (Zoiper, MicroSIP): звук компьютера без нового разрешения.
  assert.match(panel, /getDisplayMedia\(\{[\s\S]{0,200}systemAudio: "include"/, "звук компьютера");
  assert.match(panel, /track\.enabled = false/, "картинка экрана выключена сразу");
  assert.match(panel, /openRig\(tab, mic, scriptId, cfg\.shift, !fromSystem\)/, "звук компьютера второй раз не играем: эхо");
  assert.match(panel, /no_system_audio/);
  const html = readFileSync("extension/callhelper/panel.html", "utf8");
  assert.match(html, /id="source"[\s\S]{0,200}value="system"/);
  assert.match(html, /Картинку экрана суфлёр не читает/);
  assert.doesNotMatch(panel, /localStorage|indexedDB/, "разговор не хранится");
  for (const path of ["/me", "/scripts", "/calls", "/stt?who=", "/hint", "/end"]) assert.ok(panel.includes(path), path);
  for (const file of ["panel.html", "mic.html"]) {
    const html = readFileSync(`${EXT}/${file}`, "utf8");
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, `${file}: без встроенных скриптов`);
    assert.doesNotMatch(html, /https?:\/\//, `${file}: ничего со стороны`);
  }
});

test("архив расширения на сайте собран из текущих файлов", () => {
  assert.ok(packExtension().equals(readFileSync(ZIP_PATH)), "запустите node scripts/callhelper/pack-extension.mjs");
});

test("смена: звонок начинается по слову клиента и кончается по тишине, чужих сервисов не нужно", () => {
  assert.equal(callIsOver(0, SHIFT.silenceMs - 1), false);
  assert.equal(callIsOver(0, SHIFT.silenceMs), true, "полминуты тишины — звонок кончился");
  const held = keepHeld([{ startMs: 0 }, { startMs: 5_000 }, { startMs: 24_000 }], 25_000);
  assert.deepEqual(held.map((p: { startMs: number }) => p.startMs), [5_000, 24_000], "старое приветствие в новый звонок не идёт");
  assert.ok(keepHeld(Array.from({ length: 9 }, (_, i) => ({ startMs: i })), 10).length <= 4);

  const panel = readFileSync(`${EXT}/panel.mjs`, "utf8");
  assert.match(panel, /api\("POST", "\/stt\?who=client"/, "между звонками проверяется только голос клиента");
  assert.match(panel, /if \(who === "operator"\) rig\.held = keepHeld/, "оператор между звонками на сервер не уходит");
  assert.doesNotMatch(panel, /webhook|whk_/, "события от сервисов набора не нужны: расширение слушает само");
  assert.deepEqual(panel.match(/\S*\/events/g), ["API_PATH}/calls/${mine.id}/events"], "второй поток — только слова своего звонка");
  // Кнопка с display из .btn иначе видна и с hidden: «Завершить смену» стояла в обычном звонке.
  assert.match(readFileSync(`${EXT}/panel.css`, "utf8"), /\[hidden\] \{ display: none !important; \}/);
  const html = readFileSync(`${EXT}/panel.html`, "utf8");
  for (const id of ["shift", "stop-shift", "last-box"]) assert.ok(html.includes(`id="${id}"`), id);
});

test("адрес сервера: облако и коробка в сети офиса, ключ не уходит в чужой интернет", () => {
  const ok = (input: string, origin: string, local: boolean) => assert.deepEqual(checkServer(input), { ok: true, origin, local }, input);
  ok("https://devuz.studio", CLOUD_ORIGIN, false);
  ok("devuz.studio", CLOUD_ORIGIN, false);
  ok("https://devuz.studio/", CLOUD_ORIGIN, false);
  ok("https://devuz-1a2b.local", "https://devuz-1a2b.local", true);
  ok("devuz-1a2b.local", "https://devuz-1a2b.local", true);
  ok("http://devuz-1a2b.local", "http://devuz-1a2b.local", true);
  ok("https://192.168.1.10", "https://192.168.1.10", true);
  ok("http://10.0.0.5:8443", "http://10.0.0.5:8443", true);
  ok("https://172.20.3.4", "https://172.20.3.4", true);
  ok("http://[fd12::1]", "http://[fd12::1]", true);
  ok("http://[fe80::1]", "http://[fe80::1]", true);

  const bad = (input: string) => assert.equal(checkServer(input).ok, false, input);
  bad("");
  bad("http://devuz.studio"); // облако — только https
  bad("https://example.com"); // чужой сервер в интернете
  bad("http://example.com");
  bad("https://devuz.studio.evil.com");
  bad("https://8.8.8.8");
  bad("http://172.32.0.1");
  bad("http://192.169.0.1");
  bad("https://user:pass@192.168.1.10");
  bad("https://192.168.1.10/office");
  bad("https://192.168.1.10/?x=1");
  bad("https://192.168.1.10/#a");
  bad("ftp://192.168.1.10");
  bad("javascript:alert(1)");
  bad("https://.local");
  bad("http://[2001:db8::1]");

  assert.equal(isLocalHost("box.local"), true);
  assert.equal(isLocalHost("local"), false);
  assert.equal(isLocalHost("300.1.1.1"), false);
  assert.equal(permissionFor("http://10.0.0.5:8443"), "http://10.0.0.5/*", "право — на имя без порта");
  assert.equal(permissionFor("https://devuz-1a2b.local"), "https://devuz-1a2b.local/*");
});

test("ответ коробки без тарифа: «Коробка DevUz», без «null» и минут", () => {
  const boxMe = {
    org: { id: "box", name: "Клиника", plan: "box", operators: null },
    access: { ok: true, minutes_left: null, hours_left: null, minutes_included: null },
    box_class: "pro",
  };
  assert.equal(isBox(boxMe), true);
  assert.equal(quotaLine(boxMe), "Коробка DevUz, класс «pro».");
  assert.equal(quotaLine({ ...boxMe, box_class: null }), "Коробка DevUz.");
  assert.equal(quotaLine({ org: { plan: "box" }, access: { ok: true } }), "Коробка DevUz.", "полей минут может не быть вовсе");
  for (const me of [boxMe, { org: { plan: "box" }, access: { ok: true } }]) assert.doesNotMatch(quotaLine(me), /null|undefined|мин/);
  assert.equal(quotaLine({ ...boxMe, access: { ok: false, reason: "box_class" } }), "");

  assert.equal(isBox({ org: { plan: "start" }, access: { ok: true } }), false);
  assert.equal(quotaLine({ access: { ok: true, minutes_left: 40, hours_left: 50 } }), "Пробный период: осталось 40 мин и 50 ч.");
  assert.equal(quotaLine({ access: { ok: true, minutes_left: 900, minutes_included: 1000 } }), "Минут в этом месяце осталось: 900.");
  assert.equal(quotaLine({ access: { ok: true, minutes_left: 50, hours_left: null } }), "Пробный период: 50 минут с первого звонка.");
  assert.equal(quotaLine({ access: { ok: true, minutes_left: null } }), "", "облако без чисел — пустая строка, не «null»");

  const panel = readFileSync(`${EXT}/panel.mjs`, "utf8");
  for (const code of ["box_class", "box_unknown", "forbidden"]) assert.match(panel, new RegExp(`${code}: "`), `понятный текст для ${code}`);
  assert.match(panel, /\$\("quota"\)\.textContent = quotaLine\(me\)/);
});

test("установка: из Chrome Web Store и архивом, магазин — только настоящий адрес", async () => {
  const { CALLHELPER_EXT, CALLHELPER_EXT_STORE, CALLHELPER_EXT_ZIP } = await import("@/content/callhelper-extension");
  assert.ok(CALLHELPER_EXT_STORE === "" || /^https:\/\/chromewebstore\.google\.com\/detail\/[\w-]+\/[a-p]{32}$/.test(CALLHELPER_EXT_STORE), "адрес магазина");
  assert.ok(existsSync(`public${CALLHELPER_EXT_ZIP}`), "архив на месте");
  const page = readFileSync("app/[locale]/callhelper/extension/page.tsx", "utf8");
  assert.match(page, /CALLHELPER_EXT_STORE \?/, "без адреса магазина — «скоро»");
  assert.match(page, /download/, "архив скачивается");
  for (const t of [JSON.stringify(CALLHELPER_EXT.ways), JSON.stringify(CALLHELPER_EXT.storeSteps), JSON.stringify(CALLHELPER_EXT.use), JSON.stringify(CALLHELPER_EXT.more), JSON.stringify(CALLHELPER_EXT.notes)]) assert.doesNotMatch(t, /[—–]| - /);
  assert.ok(CALLHELPER_EXT.more.some((m) => /Запись/.test(m.t)) && CALLHELPER_EXT.more.some((m) => /клавиши/.test(m.t)), "новое — в «Что ещё умеет»");
  assert.match(readFileSync("app/[locale]/callhelper/page.tsx", "utf8"), /CALLHELPER_EXT_STORE/, "магазин — и на странице продукта");
});

test("подсказка: ответ сценария сразу, фраза ИИ следом и не выбивает его из-под глаз", () => {
  const panel = readFileSync("extension/callhelper/panel.mjs", "utf8");
  assert.match(panel, /\{ lines, fast: true \}/, "сначала быстрая подсказка без ИИ");
  assert.match(panel, /Или так: /, "на возражение фраза ИИ встаёт вариантом под ответом сценария");
  assert.match(panel, /operatorTalks\(\)/, "пока оператор говорит, фраза не меняется");
  assert.ok(readFileSync("extension/callhelper/panel.html", "utf8").includes('id="alt"'));

  assert.deepEqual(splitLead("Понимаю, вопрос цены важный. Точную сумму назовёт врач после осмотра. Когда вам удобно?"), [
    "Понимаю, вопрос цены важный.",
    "Точную сумму назовёт врач после осмотра. Когда вам удобно?",
  ]);
  assert.deepEqual(splitLead("Понимаю. Давайте посчитаем точно, это бесплатно?"), ["Понимаю. Давайте посчитаем точно, это бесплатно?", ""], "короткое начало не отрывается");
  assert.deepEqual(splitLead("Когда вам удобно подойти?"), ["Когда вам удобно подойти?", ""]);

  // Пауза конца реплики: меньше ждём — раньше подсказка, но не режем на вдохе.
  const pause = new Segmenter().o.endMs;
  assert.ok(pause >= 450 && pause <= 600, `пауза ${pause} мс`);
});

test("живой поток: реплика уходит по мере речи, щелчок отменяется, кадры и строки ответа", () => {
  // Речь: приёмник открывается, когда набралось голоса, и получает кадры с начала реплики.
  const opened: { startMs: number; frames: number; cancelled: boolean }[] = [];
  const seg = new Segmenter();
  seg.sink = {
    open(startMs: number) {
      const live = { startMs, frames: 0, cancelled: false, push() { live.frames++; }, cancel() { live.cancelled = true; } };
      opened.push(live);
      return live;
    },
  };
  const pieces = feedAll(seg, join(tone(300, 0), tone(1500, 0.2), tone(1500, 0)));
  assert.equal(pieces.length, 1);
  assert.equal(opened.length, 1, "на реплику один поток");
  assert.ok(pieces[0].live, "кусок помнит свой поток");
  assert.equal(opened[0].cancelled, false);
  assert.ok(opened[0].frames * 20 >= 1400, `кадры с начала речи, не с открытия: ${opened[0].frames}`);

  // Пауза началась: поток узнаёт о ней раньше конца реплики, один раз на паузу.
  let soon = 0;
  let pushedAtSoon = 0;
  let pushed = 0;
  const early = new Segmenter();
  early.sink = { open: () => ({ push() { pushed++; }, soon() { soon++; pushedAtSoon = pushed; }, cancel() {} }) };
  feedAll(early, join(tone(1500, 0.2), tone(300, 0), tone(900, 0.2), tone(1500, 0)));
  assert.equal(soon, 2, "пауза посреди речи и пауза в конце");
  assert.ok(new Segmenter().o.soonMs < new Segmenter().o.endMs / 2, "сигнал паузы заметно раньше конца реплики");
  assert.ok(pushedAtSoon < pushed, "после сигнала звук ещё шёл");

  // Приёмник отказал (нет звонка, поток выключен): реплика идёт обычным куском.
  const plain = new Segmenter();
  plain.sink = { open: () => null };
  const [piece] = feedAll(plain, join(tone(1500, 0.2), tone(1500, 0)));
  assert.ok(piece && !piece.live);

  // Кадр тела: вид, длина старшим байтом вперёд, данные.
  const f = liveFrame(LIVE_AUDIO, Uint8Array.from([7, 8, 9]));
  assert.deepEqual([...f], [1, 0, 0, 0, 3, 7, 8, 9]);
  assert.equal(liveFrame(LIVE_META, new Uint8Array(300))[3], 1);

  // Ответ строками: строка может прийти кусками, битая не роняет остальные.
  const events: unknown[] = [];
  const read = lineReader((e: unknown) => events.push(e));
  const bytes = new TextEncoder().encode('{"who":"client","text":"дорого"}\n{"del' + 'ta":"Понимаю "}\nмусор\n{"cut":true}\n');
  read(bytes.subarray(0, 30));
  read(bytes.subarray(30, 61));
  read(bytes.subarray(61));
  assert.deepEqual(events, [{ who: "client", text: "дорого" }, { delta: "Понимаю " }, { cut: true }]);
});

test("фраза на экране: присоединение отдельно, главное крупно", () => {
  const p = phraseParts("Понимаю вас. Давайте посчитаем точную сумму под ваш размер. Когда удобно приехать на замер?");
  assert.equal(p.opener, "Понимаю вас.");
  assert.match(p.lead, /^Давайте посчитаем/);
  assert.match(p.rest, /замер\?$/);
  assert.deepEqual(phraseParts("Когда вам удобно подойти?"), { opener: "", lead: "Когда вам удобно подойти?", rest: "" });
  assert.equal(phraseParts("").lead, "");
});

test("панель: поток с запасным путём, слова по мере прихода, старая подсказка не перебивает новую", () => {
  const panel = readFileSync("extension/callhelper/panel.mjs", "utf8");
  assert.match(panel, /duplex: "half"/, "тело запроса потоком");
  assert.match(panel, /liveOff/, "поток не завёлся: дальше обычным путём");
  assert.match(panel, /hintSeq/);
  assert.match(panel, /typeWord/);
  assert.doesNotMatch(panel, /innerHTML\s*=\s*[^"'`]/, "текст модели на экран только текстом");
});
