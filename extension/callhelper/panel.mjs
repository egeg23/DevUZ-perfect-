// DevUz CallHelper: боковая панель оператора. Слушает микрофон и звук вкладки
// со звонком, режет речь на реплики, шлёт их в API CallHelper и показывает
// подсказку. Разговор живёт только в памяти этой панели до конца звонка.
import { LIVE_AUDIO, LIVE_META, Segmenter, callIsOver, insertLine, keepHeld, lineReader, liveFrame, makeResampler, phraseParts, toPcm16 } from "./audio-core.mjs";
import { EXT_ID_PROBLEM, OUTCOMES, extIdOf, toggleAction } from "./call-extras.mjs";
import { captureCode, captureHelp } from "./capture-help.mjs";
import { floatHelp, floatSupported, openFloat } from "./float.mjs";
import { nowTail, wordsEvent } from "./live-words.mjs";
import { CLOUD_WHERE, Takes, DISK_UPLOAD_HOST, folderReady, folderSupported, needsDiskHost, pickFolder, putFile, recName, saveFile, savedFolder, transcriptText } from "./recorder.mjs";
import { EXT_PAGE, apiCode, browserOf, extReport, versionNotice } from "./report.mjs";
import { API_PATH, CLOUD_ORIGIN, checkServer, isBox, permissionFor, quotaLine } from "./server.mjs";

const $ = (id) => document.getElementById(id);
const VIEWS = ["v-key", "v-ready", "v-script", "v-call", "v-summary"];

const ERRORS = {
  unauthorized: "Ключ не подошёл. Проверьте, что вставили его целиком.",
  trial_over: "Пробный период кончился. Напишите нам, подключим тариф.",
  unpaid: "Оплаченный срок кончился. Продлите подписку, и суфлёр заработает снова.",
  inactive: "Доступ колл-центра выключен. Напишите нам.",
  minutes_over: "Минуты на этот месяц кончились. Руководитель может докупить пакет минут в кабинете, во вкладке «Оплата», и подсказки сразу заработают.",
  call_limit: "На пробном периоде звонок до 5 минут. Звонок завершён.",
  seats: "Все оплаченные места заняты другими звонками. Завершите один из них или добавьте операторов.",
  scripts_limit: "На пробном периоде один сценарий. Измените существующий.",
  rate: "Слишком много запросов. Подождите минуту.",
  stt_down: "Распознавание речи сейчас не отвечает. Попробуйте через минуту.",
  stt_off: "Распознавание речи ещё не подключено. Напишите нам.",
  box_class: "Эта коробка DevUz не тянет живой суфлёр: он работает на модели «Про» и старше.",
  box_unknown: "Коробка ещё не узнала свою модель. Подождите минуту и попробуйте снова.",
  forbidden: "Менять сценарии на коробке может руководитель в «Офисе».",
  operator_off: "Руководитель отключил ваш ключ. Попросите у него новый.",
  region_closed: "В вашей стране CallHelper пока закрыт. Напишите нам.",
  use_operator_key: "В колл-центре теперь личные ключи операторов. Попросите у руководителя свой ключ: он начинается на cho_.",
};
const SCRIPT_PROBLEMS = {
  product: "Впишите, что продаёте.",
  goal: "Впишите цель звонка.",
  stages: "Нужен хотя бы один этап.",
  stageWords: "У каждого этапа третьей частью строки нужны слова, по которым он считается пройденным.",
  niche: "Выберите готовую нишу: в режиме «Наш скрипт» сценарий берётся из неё.",
};
const FORM_KEYS = ["mode", "niche", "company", "product", "goal", "stages", "objections", "must", "banned"];

let cfg = { key: "", operator: "", scriptId: "", shift: false, server: CLOUD_ORIGIN, source: "tab", showLines: false };
let box = false;
let scripts = [];
let editing = null;
let call = null;
let rig = null;
// Что сейчас на экране в подсказке: чтобы фраза ИИ не выбивала ответ сценария из-под глаз.
let shownPhrase = "";
let shownForObjection = false;
// Живой поток реплик: звук идёт на сервер, пока человек говорит. Сервер или
// браузер не умеют (коробка по http, старая версия) — работаем кусками, как раньше.
let liveOff = false;
// Запись разговора на компьютер оператора: включает руководитель в кабинете (record_local), файлы — в папку оператора.
let recordOn = false;
let recDir = null;
// Куда класть записи (0.11.0): "local" — компьютер, иначе облако, что выбрал руководитель.
let recTarget = "local";
const recCloud = () => recordOn && recTarget !== "local";
// Звонок целиком — в архив обучения DevUz (оферта, раздел 6): сервер говорит `train` в /me.
let trainOn = false;

function show(view) {
  for (const v of VIEWS) $(v).hidden = v !== view;
  $("gear").hidden = view !== "v-ready";
}

function alertText(text) {
  $("alert").textContent = text || "";
  $("alert").hidden = !text;
}

const explain = (error) => {
  if (error?.code === "call_limit" && box) return "Звонок дошёл до предела длительности на коробке и завершён.";
  if (ERRORS[error?.code]) return ERRORS[error.code];
  if (cfg.server !== CLOUD_ORIGIN && !error?.code)
    return "Коробка не отвечает. Проверьте, что компьютер в той же сети, что и коробка, и адрес верный. Если браузер ругается на сертификат, откройте адрес коробки во вкладке один раз и подтвердите.";
  return "Не получилось связаться с сервером. Проверьте интернет и попробуйте ещё раз.";
};

// Сбой у оператора — короткий отчёт нам (report.mjs): вид, код, ответ браузера,
// версия и браузер. Ни слов разговора, ни звука, ни адреса вкладки. Тот же сбой
// повторно не шлём 10 минут; сам отчёт ошибок не показывает.
const manifest = (() => {
  try {
    return chrome.runtime.getManifest() || {};
  } catch {
    return {};
  }
})();
const sentAt = new Map();
function report(kind, code, error) {
  if (!cfg.key || box) return;
  const body = extReport({ kind, code, error, version: manifest.version, browser: browserOf(navigator), source: cfg.source });
  const slot = `${body.kind}|${body.code}`;
  if (Date.now() - (sentAt.get(slot) || 0) < 10 * 60_000) return;
  sentAt.set(slot, Date.now());
  fetch(cfg.server + API_PATH + "/ext-errors", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {});
}

/** Вышла новая версия: архивом — скачать заново, из магазина Chrome — обновится сам. */
function showUpdate(latest) {
  const fromStore = Boolean(manifest.update_url);
  const text = versionNotice(latest, manifest.version, fromStore);
  $("update-text").textContent = text;
  $("update-link").href = EXT_PAGE;
  $("update").classList.toggle("store", fromStore);
  $("update").hidden = !text;
}

async function api(method, path, body, raw) {
  const headers = { Authorization: `Bearer ${cfg.key}` };
  if (raw) headers["Content-Type"] = "application/octet-stream";
  else if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(cfg.server + API_PATH + path, { method, headers, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    const error = new Error(data.error || `http_${res.status}`);
    error.code = data.error || "";
    error.data = data;
    report("api", apiCode(error));
    throw error;
  }
  return data;
}

// --- вход и сценарии ---

async function enter() {
  alertText("");
  const me = await api("GET", "/me");
  box = isBox(me);
  showUpdate(me.ext_latest);
  // Личный ключ: имя закреплено руководителем, своё не подставляем.
  if (me.operator?.name) {
    cfg.operator = me.operator.name;
    chrome.storage.local.set({ operator: cfg.operator });
  }
  $("org").textContent = me.operator?.name ? `${me.org?.name || ""} · ${me.operator.name}` : me.org?.name || "";
  const access = me.access || {};
  $("start").disabled = !access.ok;
  if (!access.ok) alertText(ERRORS[access.reason] || "Доступ закрыт.");
  $("quota").textContent = quotaLine(me);
  recordOn = Boolean(me.record_local);
  trainOn = Boolean(me.train);
  recTarget = CLOUD_WHERE[me.record_target] ? me.record_target : "local";
  if (recordOn && !recDir) recDir = await savedFolder();
  showRec();
  await loadScripts();
  show("v-ready");
}

async function loadScripts() {
  scripts = (await api("GET", "/scripts")).scripts || [];
  const select = $("script");
  select.textContent = "";
  for (const s of scripts) {
    const option = document.createElement("option");
    option.value = s.id;
    option.textContent = s.name;
    select.append(option);
  }
  if (!scripts.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Сценария ещё нет: нажмите «Новый сценарий»";
    select.append(option);
  }
  if (scripts.some((s) => s.id === cfg.scriptId)) select.value = cfg.scriptId;
  $("edit").disabled = !scripts.length;
}

let nichesLoaded = false;
/** Готовые ниши в выбор — один раз за открытие панели. */
async function loadNiches() {
  if (nichesLoaded) return;
  try {
    const { groups = {}, templates = [] } = await api("GET", "/templates");
    const select = $("script-form").elements.niche;
    for (const [group, label] of Object.entries(groups)) {
      const box = document.createElement("optgroup");
      box.label = label;
      for (const t of templates.filter((n) => n.group === group)) {
        const option = document.createElement("option");
        option.value = t.key;
        option.textContent = t.name;
        box.append(option);
      }
      select.append(box);
    }
    nichesLoaded = true;
  } catch {
    // Без списка ниш можно писать свой сценарий.
  }
}

async function openScript(script) {
  editing = script ? script.id : null;
  $("script-title").textContent = script ? "Изменить сценарий" : "Новый сценарий";
  $("script-problems").hidden = true;
  const form = $("script-form");
  form.reset();
  await loadNiches();
  if (script) fillScript(script.name, script.form);
  show("v-script");
}

function fillScript(name, fields) {
  const form = $("script-form");
  if (name) form.elements.name.value = name;
  for (const key of FORM_KEYS) form.elements[key].value = fields?.[key] || (key === "mode" ? "auto" : "");
}

async function saveScript(event) {
  event.preventDefault();
  const form = $("script-form");
  const fields = {};
  for (const key of FORM_KEYS) fields[key] = form.elements[key].value;
  try {
    const saved = await api("PUT", editing ? `/scripts/${editing}` : "/scripts", { name: form.elements.name.value, form: fields });
    cfg.scriptId = saved.script.id;
    await chrome.storage.local.set({ scriptId: cfg.scriptId });
    await loadScripts();
    show("v-ready");
  } catch (error) {
    const problems = error.data?.problems;
    $("script-problems").textContent = problems ? problems.map((p) => SCRIPT_PROBLEMS[p] || p).join(" ") : explain(error);
    $("script-problems").hidden = false;
  }
}

// --- запись разговора на компьютер оператора ---

/** Строка над «Начать звонок»: запись включена руководителем, куда ляжут файлы. */
function showRec() {
  $("rec-row").hidden = !recordOn && !trainOn;
  if (!recordOn) {
    if (trainOn) {
      $("rec-text").textContent = Takes.supported()
        ? "Звонки записываются для обучения подсказок DevUz: звук и текст разговора уходят в архив DevUz, на этом компьютере файлы не остаются."
        : "Звонки записываются для обучения подсказок, но этот браузер не умеет записывать звук: уйдёт только текст. Обновите Chrome.";
      $("rec-pick").hidden = true;
    }
    return;
  }
  showRecLeader();
  // Запись руководителя — его место, архив обучения DevUz — отдельно: оператор видит оба.
  if (trainOn) $("rec-text").textContent += " Ещё копия звука и текста уходит в архив обучения DevUz.";
}

/** Запись, которую включил руководитель: куда ложатся файлы. */
function showRecLeader() {
  if (!Takes.supported()) {
    $("rec-text").textContent = "Руководитель включил запись звонков, но этот браузер не умеет записывать звук. Обновите Chrome.";
    $("rec-pick").hidden = true;
    return;
  }
  if (recCloud()) {
    $("rec-text").textContent = `Запись звонков включена руководителем. Файлы уходят ${CLOUD_WHERE[recTarget]}; если облако не ответит, сохраним на этом компьютере.`;
    $("rec-pick").hidden = true;
    return;
  }
  const where = recDir ? `в папку «${recDir.name}»` : folderSupported() ? "в «Загрузки», пока не выбрана папка" : "в «Загрузки»";
  $("rec-text").textContent = `Запись звонков включена руководителем. Файлы сохраняются на этом компьютере ${where}${trainOn ? "" : ", к нам не уходят"}.`;
  $("rec-pick").hidden = !folderSupported();
  $("rec-pick").textContent = recDir ? "Другая папка" : "Выбрать папку";
}

async function choose() {
  try {
    recDir = await pickFolder();
  } catch (error) {
    if (error?.name !== "AbortError") alertText("Папку выбрать не получилось. Записи сохранятся в «Загрузки».");
  }
  showRec();
}

/** Звонок кончился: файл записи и текст разговора рядом. Возвращает имя или null. */
async function saveRecording(take, mine, summary) {
  if (!take) {
    report("record", "rec_empty");
    return null;
  }
  const meta = { at: new Date(take.at), operator: cfg.operator, externalId: mine.externalId };
  const name = recName(meta);
  const seconds = summary?.summary?.seconds ?? Math.round((Date.now() - mine.startedAt) / 1000);
  const text = { ...meta, seconds, lines: mine.lines, summary: summary?.summary || null };
  if (recCloud()) {
    try {
      await cloudSave(`${name}.webm`, take.blob, "audio/webm", mine.id);
      await cloudSave(`${name}.txt`, new Blob([transcriptText(text)], { type: "text/plain;charset=utf-8" }), "text/plain;charset=utf-8", mine.id);
      return { name, where: "cloud", text };
    } catch (error) {
      // Облако не приняло — запись не теряем: на этот компьютер, как раньше.
      report("record", "rec_upload", error);
    }
  }
  try {
    const where = await saveFile(recDir, `${name}.webm`, take.blob);
    await saveFile(recDir, `${name}.txt`, transcriptText(text));
    return { name, where, text };
  } catch (error) {
    report("record", "rec_save", error);
    return null;
  }
}

/** Файл в облако: сервер даёт одноразовую ссылку облака, файл уходит туда прямо из браузера. */
async function cloudSave(name, blob, type, callId) {
  const target = await api("POST", "/rec-upload", { name, size: blob.size, call_id: callId || null, origin: location.origin });
  await putFile(target.url, blob, type);
  if (target.id) await api("POST", `/rec-upload/${target.id}`, {});
}

/** Звук звонка в архив обучения: сервер даёт одноразовую ссылку Google, файл уходит прямо из браузера. */
async function trainSave(take, mine, summary, endedAt) {
  try {
    const target = await api("POST", `/calls/${mine.id}/train`, { size: take.blob.size, origin: location.origin });
    if (target.done || !target.url) return;
    await putFile(target.url, take.blob, "audio/webm");
    await api("POST", `/calls/${mine.id}/train-done`, { id: target.id, seconds: summary?.seconds ?? summary?.summary?.seconds ?? Math.round((endedAt - mine.startedAt) / 1000) });
  } catch (error) {
    report("record", "train_upload", error);
  }
}

/** Оператор отметил исход: дописываем его в текст рядом с записью (только в выбранной папке, «Загрузки» не перезаписать). */
async function noteOutcome(saved, outcome) {
  if (!saved || saved.where !== "folder") return;
  try {
    await saveFile(recDir, `${saved.name}.txt`, transcriptText({ ...saved.text, outcome }));
  } catch {
    // текст без исхода тоже годится
  }
}

// --- звук и звонок ---
// rig — открытый звук (микрофон и вкладка): на один звонок или на всю смену.
// call — идущий звонок. В смене звонков за один rig много.

async function tabStream() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || tab.id === undefined) throw new Error("no_tab");
  if (/^(chrome|browser|edge|about|chrome-extension):/.test(tab.url || "")) throw new Error("system_page");
  const id = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  return navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: id } }, video: false });
}

/**
 * Звонок идёт не во вкладке, а в программе на компьютере (Zoiper, MicroSIP,
 * приложение АТС): берём звук компьютера. Chrome отдаёт его только вместе с
 * показом экрана, поэтому просим экран с самой маленькой картинкой и не
 * читаем её: наружу уходит только звук. Картинку держим, пока идёт звук:
 * часть версий Chrome гасит звук вместе с ней.
 */
async function systemStream() {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 1, width: 320, height: 180 },
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    systemAudio: "include",
    selfBrowserSurface: "exclude",
    monitorTypeSurfaces: "include",
  });
  if (!stream.getAudioTracks().length) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error("no_system_audio");
  }
  for (const track of stream.getVideoTracks()) track.enabled = false;
  return stream;
}

const FATAL = ["trial_over", "unpaid", "minutes_over", "inactive", "unauthorized"];
// Номер сделки — на один звонок: после начала поле очищается.
const newCall = async () => {
  const externalId = extIdOf($("ext-id").value) || "";
  const made = await api("POST", "/calls", { script_id: rig.scriptId, operator: cfg.operator, source: "extension", ...(externalId ? { external_id: externalId } : {}) });
  made.externalId = externalId;
  $("ext-id").value = "";
  $("call-ext").textContent = externalId ? `№ ${externalId}` : "";
  $("call-ext").hidden = !externalId;
  return made;
};

async function start() {
  alertText("");
  // Ссылки Яндекс Диска: доступ расширения к их адресу браузер даёт только по нажатию, поэтому спрашиваем первым делом.
  if (recCloud() && needsDiskHost(recTarget)) chrome.permissions.request({ origins: [DISK_UPLOAD_HOST] }).catch(() => false);
  if (extIdOf($("ext-id").value) === null) {
    alertText(EXT_ID_PROBLEM);
    $("ext-id").focus();
    return;
  }
  $("start").disabled = true;
  let tab = null;
  let mic = null;
  try {
    const fromSystem = $("source").value === "system";
    try {
      // Первым делом, пока нажатие ещё «свежее»: окно выбора экрана Chrome открывает только по нажатию.
      tab = fromSystem ? await systemStream() : await tabStream();
    } catch (error) {
      alertText(captureHelp(error, fromSystem ? "system" : "tab"));
      cfg.source = fromSystem ? "system" : "tab";
      report("audio", captureCode(error, cfg.source), error);
      return;
    }
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    } catch (error) {
      alertText(captureHelp(error, "mic"));
      report("mic", captureCode(error, "mic"), error);
      if (!/NotFound|NotReadable|TrackStart|Could not start|Requested device/i.test(`${error?.name} ${error?.message}`)) chrome.tabs.create({ url: chrome.runtime.getURL("mic.html") });
      return;
    }
    // Право писать в папку браузер спрашивает только по нажатию: спрашиваем здесь, не дали — запись уйдёт в «Загрузки».
    if (recordOn && recDir && !recCloud()) await folderReady(recDir, true);
    const scriptId = $("script").value || null;
    cfg.scriptId = scriptId || "";
    cfg.shift = $("shift").checked;
    cfg.source = fromSystem ? "system" : "tab";
    chrome.storage.local.set({ scriptId: cfg.scriptId, shift: cfg.shift, source: cfg.source });
    await openRig(tab, mic, scriptId, cfg.shift, !fromSystem);
    tab = null;
    mic = null;
    if (rig.shift) showIdle();
    else beginCall(await newCall());
    show("v-call");
  } catch (error) {
    alertText(explain(error));
    closeRig();
  } finally {
    for (const s of [tab, mic]) s?.getTracks().forEach((t) => t.stop());
    if (!rig) $("start").disabled = false;
  }
}

async function openRig(tab, mic, scriptId, shift, playback = true) {
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule(chrome.runtime.getURL("tap.js"));
  rig = { ctx, ears: [], scriptId, shift, closing: false, held: [], probeQ: Promise.resolve() };
  // Вкладку играем обратно в наушники: захваченный звук иначе пропадает у оператора.
  // Звук компьютера оператор и так слышит: второй раз играть его нельзя, будет эхо.
  rig.ears.push(listen(tab, "client", playback), listen(mic, "operator", false));
  if (recordOn || trainOn) rig.takes = openTakes(rig);
  tab.getAudioTracks()[0]?.addEventListener("ended", () => stopAll());
  $("stop-shift").hidden = !shift;
  $("last-box").hidden = true;
}

/** Запись разговора: оператор в левом канале, клиент в правом. Не вышло — звонок идёт без записи. */
function openTakes(mine) {
  if (!Takes.supported()) {
    report("record", "rec_unsupported");
    return null;
  }
  try {
    const merger = mine.ctx.createChannelMerger(2);
    for (const ear of mine.ears) ear.source.connect(merger, 0, ear.who === "operator" ? 0 : 1);
    const dest = mine.ctx.createMediaStreamDestination();
    merger.connect(dest);
    const takes = new Takes(dest.stream);
    if (mine.shift) takes.startIdle();
    return takes;
  } catch (error) {
    report("record", "rec_start", error);
    return null;
  }
}

function closeRig() {
  const mine = rig;
  if (!mine) return;
  rig = null;
  mine.takes?.close();
  for (const ear of mine.ears) {
    ear.node.port.onmessage = null;
    ear.stream.getTracks().forEach((t) => t.stop());
  }
  mine.ctx.close().catch(() => {});
}

function listen(stream, who, playback) {
  const { ctx } = rig;
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "tap", {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    channelCount: 1,
    channelCountMode: "explicit",
    channelInterpretation: "speakers",
  });
  source.connect(node);
  if (playback) source.connect(ctx.destination);
  const resample = makeResampler(ctx.sampleRate);
  const segmenter = new Segmenter();
  segmenter.sink = { open: (startMs) => openLive(who, startMs) };
  node.port.onmessage = (event) => {
    if (!rig || rig.closing) return;
    for (const piece of segmenter.feed(resample(event.data))) route(who, piece);
  };
  return { stream, node, segmenter, who, source };
}

/** Куда идёт реплика: в идущий звонок, а в смене между звонками — на проверку «это клиент заговорил?». */
function route(who, piece) {
  if (piece.live) {
    // Реплика уже ушла потоком: ждём текст. Поток не справился — тот же звук идёт куском.
    const mine = call;
    piece.live.end().then((done) => {
      if (!done && call === mine && mine && !mine.ending) hear(who, piece);
    });
    return;
  }
  if (call && !call.ending) return hear(who, piece);
  if (!rig.shift) return;
  // Оператор между звонками: на сервер не шлём, держим последние секунды на случай, если это уже приветствие.
  if (who === "operator") rig.held = keepHeld([...rig.held, piece], piece.startMs);
  else probe(piece);
}

/** Смена, звонка нет: клиент сказал слово — начинаем звонок сами. Гудки и тишина дают пустой текст. */
function probe(piece) {
  const mine = rig;
  mine.probeQ = mine.probeQ.then(async () => {
    if (call?.ending) await call.gone;
    if (rig !== mine || mine.closing) return;
    if (call) return hear("client", piece);
    try {
      const heard = await api("POST", "/stt?who=client", null, piece.pcm.buffer);
      if (rig !== mine || mine.closing || !heard.text) return;
      const made = await newCall();
      if (rig !== mine || mine.closing) {
        api("POST", `/calls/${made.call.id}/end`, { lines: [] }).catch(() => {});
        return;
      }
      beginCall(made);
      insertLine(call.lines, { who: "client", text: heard.text, t: piece.startMs });
      // Приветствие оператора догоняет звонок: подсказку просим, когда оно распознано, иначе она советует поздороваться ещё раз.
      const back = keepHeld(mine.held.splice(0), piece.startMs);
      call.catchup = back.length;
      for (const p of back) hear("operator", p, true);
      renderLines();
      askHint();
    } catch (error) {
      if (FATAL.includes(error.code) || error.code === "stt_off") {
        alertText(explain(error));
        stopAll();
      }
    }
  });
}

function beginCall(made) {
  let finish;
  const gone = new Promise((resolve) => (finish = resolve));
  call = {
    id: made.call.id,
    limit: made.limits?.call_seconds || 0,
    startedAt: Date.now(),
    lastHeard: Date.now(),
    lines: [],
    queue: { client: Promise.resolve(), operator: Promise.resolve() },
    catchup: 0,
    hintSeq: 0,
    // Второй поток звонка: слова клиента по ходу речи. `turn` — его реплика, которая идёт сейчас.
    words: false,
    turns: 0,
    turn: "",
    hintBusy: false,
    hintAgain: false,
    ending: false,
    externalId: made.externalId || "",
    gone,
    finish,
  };
  rig?.takes?.begin();
  $("rec-dot").hidden = !rig?.takes;
  $("lines").textContent = "";
  $("warn").textContent = "";
  $("stages").textContent = "";
  $("objection").hidden = true;
  $("phrase").textContent = "Слушаю разговор…";
  $("alt").hidden = true;
  shownPhrase = "";
  shownForObjection = false;
  $("live").classList.remove("idle");
  $("stop").disabled = false;
  showNow("");
  void hearWords(call);
  call.timer = setInterval(tick, 1000);
  tick();
}

function showIdle() {
  $("live").classList.add("idle");
  $("timer").textContent = "Смена";
  $("ears").textContent = "жду звонок";
  $("stop").disabled = true;
  $("objection").hidden = true;
  $("warn").textContent = "";
  $("stages").textContent = "";
  $("lines").textContent = "";
  $("phrase").textContent = "Жду звонок. Начну сам, как только услышу клиента.";
  showNow("");
  $("alt").hidden = true;
  shownPhrase = "";
  shownForObjection = false;
}

/** Строка «Клиент: …» над подсказкой: одна высота всегда, чтобы подсказка не прыгала. */
function showNow(words) {
  $("now").textContent = words ? `Клиент: ${nowTail(words)}` : "";
}

/** Слушает второй поток звонка. Не вышло — слова просто придут в конце реплики, как раньше. */
async function hearWords(mine) {
  mine.listen = new AbortController();
  try {
    const res = await fetch(`${cfg.server + API_PATH}/calls/${mine.id}/events`, { headers: { Authorization: `Bearer ${cfg.key}` }, signal: mine.listen.signal });
    if (!res.ok || !res.body) return;
    mine.words = true;
    const feed = lineReader((event) => {
      if (call !== mine || mine.ending) return;
      const got = wordsEvent(event, mine.turn);
      if (got?.show) showNow(got.show);
      // Возражение прозвучало, клиент ещё договаривает: ответ сценария уже на экране.
      if (got?.early && !operatorTalks()) {
        mine.hintSeq += 1;
        renderHint(got.early, false);
      }
    });
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      feed(value);
    }
  } catch {
    // обрыв или конец звонка
  } finally {
    mine.words = false;
  }
}

/**
 * Живой поток одной реплики. Звук уходит кадрами, пока человек говорит; в
 * конце — кадр с репликами разговора. Ответ читается по строкам: текст, ответ
 * сценария, фраза ИИ по словам. Отдаёт приёмник кадров для нарезки.
 */
function openLive(who, startMs) {
  const mine = call;
  if (!mine || mine.ending || liveOff || mine.catchup > 0) return null;
  let feed;
  const body = new ReadableStream({
    start(controller) {
      feed = controller;
    },
  });
  let open = true;
  const put = (kind, data) => {
    if (!open) return;
    try {
      feed.enqueue(liveFrame(kind, data));
    } catch {
      open = false;
    }
  };
  const turn = mine.words && who === "client" ? `c${++mine.turns}` : "";
  const talk = (extra) => put(LIVE_META, new TextEncoder().encode(JSON.stringify({ lines: mine.lines.slice(-60).map(wire), ...extra })));
  if (who === "client") mine.turn = turn;
  // Разговор до этой реплики — первым кадром: по нему сервер узнаёт возражение, пока клиент говорит.
  if (turn) talk();
  const done = readLive(mine, who, startMs, body, turn);
  return {
    push: (frame) => put(LIVE_AUDIO, new Uint8Array(toPcm16(frame).buffer)),
    // Клиент замолчал на миг: реплики разговора уходят заранее, подсказка готовится до конца реплики.
    soon() {
      if (who === "client") talk({ soon: true });
    },
    end() {
      if (who === "client") talk();
      else put(LIVE_META, new TextEncoder().encode(JSON.stringify({ lines: [] })));
      // Реплика кончилась: дальше текст и подсказка идут ответом на неё, а не вторым потоком.
      if (turn && mine.turn === turn) mine.turn = "";
      if (open) {
        open = false;
        try {
          feed.close();
        } catch {
          // поток уже оборван
        }
      }
      return done;
    },
    cancel() {
      open = false;
      try {
        feed.error(new Error("cancel"));
      } catch {
        // поток уже закрыт
      }
    },
  };
}

/** Читает ответ живого потока. true — реплика обработана (текст получен или его нет), false — нужен запасной путь. */
async function readLive(mine, who, startMs, body, turn) {
  let res;
  try {
    res = await fetch(`${cfg.server + API_PATH}/calls/${mine.id}/live?who=${who}${turn ? `&turn=${turn}` : ""}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/octet-stream" },
      body,
      duplex: "half",
    });
  } catch (error) {
    // Браузер или сеть не дают слать тело потоком (нужен HTTP/2): дальше кусками.
    liveOff = true;
    report("live", "fetch_failed", error);
    return false;
  }
  if (!res.ok || !res.body) {
    if (res.status === 404 || res.status === 405 || res.status === 501) liveOff = true;
    report("live", `http_${res.status}`);
    return false;
  }
  let heard = false;
  let failed = false;
  const seq = ++mine.hintSeq;
  const current = () => call === mine && !mine.ending && mine.hintSeq === seq;
  const onEvent = (event) => {
    if (event.error) {
      failed = true;
      report("live", typeof event.error === "string" ? event.error : "stream_error");
      return;
    }
    if (typeof event.text === "string") {
      heard = true;
      if (call !== mine || !event.text) return;
      mine.lastHeard = Date.now();
      insertLine(mine.lines, { who, text: event.text, t: startMs });
      renderLines();
      if (who === "client") showNow(event.text);
      // Реплика оператора двигает этапы: спрашиваем подсказку обычным путём.
      if (who === "operator") askHint();
      return;
    }
    if (!current()) return;
    if (event.hint) {
      tagLast(mine, event.hint);
      renderHint(event, false);
    } else if (typeof event.delta === "string") typeWord(event.delta);
    else if (event.cut) typeEnd(null);
    else if (event.phrase) typeEnd(event.phrase);
  };
  const feed = lineReader(onEvent);
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      feed(value);
    }
  } catch (error) {
    failed = true;
    report("live", "stream_error", error);
  }
  return heard || !failed;
}

/** Реплика ушла на распознавание. По одной на голос за раз: порядок внутри голоса не путается. */
function hear(who, piece, late = false) {
  const mine = call;
  mine.queue[who] = mine.queue[who].then(async () => {
    if (late) mine.catchup -= 1;
    if (call !== mine) return;
    try {
      const heard = await api("POST", `/calls/${mine.id}/stt?who=${who}`, null, piece.pcm.buffer);
      if (call !== mine) return;
      if (!heard.text) {
        if (late && !mine.catchup) askHint();
        return;
      }
      mine.lastHeard = Date.now();
      insertLine(mine.lines, { who, text: heard.text, t: piece.startMs });
      renderLines();
      askHint();
    } catch (error) {
      if (error.code === "call_limit") {
        alertText(explain(error));
        endCall();
      } else if (FATAL.includes(error.code)) {
        alertText(explain(error));
        stopAll();
      }
    }
  });
}

function tick() {
  if (!call) return;
  const seconds = Math.floor((Date.now() - call.startedAt) / 1000);
  $("timer").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const you = call.lines.filter((l) => l.who === "operator").length;
  $("ears").textContent = `вы: ${you} · клиент: ${call.lines.length - you}`;
  if (call.limit && seconds >= call.limit) {
    alertText(explain({ code: "call_limit" }));
    endCall();
  } else if (rig?.shift && callIsOver(call.lastHeard, Date.now())) {
    endCall();
  }
}

function renderLines() {
  const list = $("lines");
  list.textContent = "";
  for (const line of call.lines.slice(-30)) {
    const li = document.createElement("li");
    li.className = line.who;
    const who = document.createElement("b");
    who.textContent = line.who === "operator" ? "Вы" : "Клиент";
    li.append(who, line.text);
    list.append(li);
  }
  // Прокручиваем только сам список: подсказка наверху не двигается.
  list.scrollTop = list.scrollHeight;
}

/** Распознанный текст по кнопке: по умолчанию скрыт, выбор запоминается. */
function showLines(on) {
  cfg.showLines = on;
  $("lines").hidden = !on;
  const btn = $("lines-toggle");
  btn.textContent = on ? "Скрыть разговор" : "Показать разговор";
  btn.setAttribute("aria-expanded", String(on));
  if (on) $("lines").scrollTop = $("lines").scrollHeight;
}
$("lines-toggle").addEventListener("click", () => {
  showLines(!cfg.showLines);
  chrome.storage.local.set({ showLines: cfg.showLines });
});

/** Реплика для сервера: с названием возражения, если ИИ его узнал. */
const wire = (l) => (l.tag ? { who: l.who, text: l.text, tag: l.tag } : { who: l.who, text: l.text });

/**
 * ИИ узнал возражение по смыслу («кусается сумма» это «Дорого»): помечаем
 * последнюю реплику клиента. С меткой возражение попадает в итог звонка и в
 * находки, а следующая подсказка видит его сразу.
 */
function tagLast(mine, hint) {
  const last = mine.lines[mine.lines.length - 1];
  if (hint?.objection?.name && last?.who === "client") last.tag = hint.objection.name;
}

async function askHint() {
  const mine = call;
  if (!mine || mine.ending || mine.catchup > 0) return;
  if (mine.hintBusy) {
    mine.hintAgain = true;
    return;
  }
  mine.hintBusy = true;
  try {
    const lines = mine.lines.slice(-60).map(wire);
    const path = `/calls/${mine.id}/hint`;
    const seq = ++mine.hintSeq;
    const shown = () => call === mine && !mine.ending && mine.hintSeq === seq;
    // Ответ сценария приходит сразу (без ИИ), фраза ИИ — следом: оператор не
    // ждёт модель, чтобы увидеть, что сказать на возражение.
    let full = false;
    api("POST", path, { lines, fast: true })
      .then((quick) => {
        if (shown() && !full) renderHint(quick, false);
      })
      .catch(() => {});
    const result = await api("POST", path, { lines });
    full = true;
    if (shown()) {
      tagLast(mine, result.hint);
      renderHint(result, true);
    }
  } catch (error) {
    if (error.code === "call_limit") {
      alertText(explain(error));
      endCall();
    }
  } finally {
    mine.hintBusy = false;
    if (mine.hintAgain) {
      mine.hintAgain = false;
      askHint();
    }
  }
}

/** Оператор сейчас говорит: фразу под рукой не меняем, он её читает. */
const operatorTalks = () => Boolean(rig?.ears.find((ear) => ear.who === "operator")?.segmenter.seg);

/**
 * Довод крупно, присоединение перед ним и остаток после — обычным текстом: во
 * время разговора читается одна строка. `plain` — фраза ещё печатается по
 * словам: показываем как есть, без перестановок на ходу.
 */
function setPhrase(text, plain = false) {
  const box = $("phrase");
  const parts = plain ? { opener: "", lead: text, rest: "" } : phraseParts(text);
  box.textContent = "";
  const add = (cls, value) => {
    if (!value) return;
    const span = document.createElement("span");
    span.className = cls;
    span.textContent = value;
    box.append(span);
  };
  add("opener", parts.opener ? `${parts.opener} ` : "");
  add("lead", parts.lead);
  add("more", parts.rest ? ` ${parts.rest}` : "");
}

// Куда печатается фраза ИИ по словам: под ответ сценария («Или так») или на его место.
let typing = null;

/** Слово фразы ИИ пришло: печатаем сразу, оператор начинает читать, не дожидаясь конца. */
function typeWord(word) {
  if (!typing) {
    if (shownForObjection && shownPhrase) {
      typing = { where: "alt", text: "" };
      $("alt").hidden = false;
    } else if (!shownPhrase || !operatorTalks()) {
      typing = { where: "main", text: "", backup: shownPhrase };
    } else typing = { where: "none", text: "" };
  }
  typing.text += word;
  if (typing.where === "alt") $("alt").textContent = `Или так: ${typing.text}`;
  else if (typing.where === "main") setPhrase(typing.text, true);
}

/** Фраза ИИ дописана (`phrase`) или отброшена проверкой (null): тогда на экране остаётся ответ сценария. */
function typeEnd(phrase) {
  const was = typing;
  typing = null;
  if (!phrase) {
    if (was?.where === "alt") $("alt").hidden = true;
    else if (was?.where === "main") setPhrase(was.backup || "…");
    return;
  }
  if (!was) {
    // Слов по одному не было (фраза пришла разом): те же правила, что у печати.
    typeWord(phrase);
    return typeEnd(phrase);
  }
  if (was.where === "alt") $("alt").textContent = `Или так: ${phrase}`;
  else if (was.where === "main") {
    setPhrase(phrase);
    shownPhrase = phrase;
  }
}

/**
 * `final` — ответ с фразой ИИ. Ответ сценария на возражение фраза ИИ не
 * заменяет, а встаёт под ним вариантом: текст, который оператор уже читает,
 * не прыгает. Без возражения фраза ИИ заменяет пример этапа, если оператор
 * ещё не заговорил.
 */
function renderHint(result, final = true) {
  const hint = result.hint || {};
  const alt = $("alt");
  const byModel = result.source === "model";
  if (!final || !byModel) {
    if (result.phrase && (!final || !shownPhrase)) {
      setPhrase(result.phrase);
      shownPhrase = result.phrase;
      shownForObjection = Boolean(hint.objection);
    }
    if (!final) {
      alt.hidden = true;
      typing = null;
    }
  } else if (shownForObjection && shownPhrase && result.phrase !== shownPhrase) {
    alt.textContent = `Или так: ${result.phrase}`;
    alt.hidden = false;
  } else if (!shownPhrase || !operatorTalks()) {
    setPhrase(result.phrase);
    shownPhrase = result.phrase;
    alt.hidden = true;
  }
  $("objection").hidden = !hint.objection;
  if (hint.objection) $("objection").textContent = `Возражение: ${hint.objection.name}`;

  const stages = $("stages");
  stages.textContent = "";
  (hint.stages || []).forEach((stage, i) => {
    const li = document.createElement("li");
    li.textContent = stage.name;
    if (stage.done) li.className = "done";
    else if (i === hint.current) li.className = "now";
    stages.append(li);
  });

  const warn = $("warn");
  warn.textContent = "";
  const items = [];
  if (hint.banned?.length) items.push(`Прозвучало запрещённое: ${hint.banned.join(", ")}`);
  if (hint.noRecordNotice) items.push("Вы не предупредили, что разговор записывается.");
  for (const text of items) {
    const li = document.createElement("li");
    li.textContent = text;
    warn.append(li);
  }
}

/** Завершить идущий звонок. В смене звук остаётся открытым и суфлёр ждёт следующий. */
async function endCall() {
  const mine = call;
  if (!mine) return;
  if (mine.ending) return mine.gone;
  mine.ending = true;
  mine.listen?.abort();
  const endedAt = Date.now();
  clearInterval(mine.timer);
  $("stop").disabled = true;
  $("rec-dot").hidden = true;
  // Запись останавливаем первой, пока звук ещё открыт: иначе хвост разговора не попадёт в файл.
  const takeDone = rig?.takes ? rig.takes.finish() : null;
  // В смене звук не закрываем, поэтому ждём только уже отправленное, но не дольше трёх секунд.
  if (!rig?.shift || rig.closing) closeRig();
  await Promise.race([Promise.allSettled([mine.queue.client, mine.queue.operator]), new Promise((r) => setTimeout(r, 3000))]);
  let summary = null;
  try {
    const ended = await api("POST", `/calls/${mine.id}/end`, { lines: mine.lines.slice(-400).map(wire) });
    summary = ended.call;
  } catch {
    summary = null;
  }
  call = null;
  if (rig && !rig.closing && rig.shift) rig.takes?.startIdle();
  const take = takeDone ? await takeDone : null;
  // Архив обучения — сам по себе, не ждём: оператор видит итог сразу.
  if (take && trainOn) void trainSave(take, mine, summary, endedAt);
  const saved = takeDone && recordOn ? await saveRecording(take, mine, summary) : undefined;
  if (rig && !rig.closing) {
    renderSummary(summary, $("last"), saved);
    $("last-box").hidden = false;
    showIdle();
  } else {
    $("stop").disabled = false;
    $("start").disabled = false;
    renderSummary(summary, $("summary"), saved);
    show("v-summary");
  }
  mine.finish();
}

/** Завершить всё: звонок, если идёт, и смену. */
async function stopAll() {
  closeFloat();
  if (!rig && !call) return;
  if (rig) rig.closing = true;
  if (call) return endCall();
  closeRig();
  $("start").disabled = false;
  show("v-ready");
}

function block(title, text, bad) {
  const div = document.createElement("div");
  div.className = bad ? "sum bad" : "sum";
  const b = document.createElement("b");
  b.textContent = title;
  div.append(b, document.createElement("br"), text);
  return div;
}

/** Где запись звонка: `undefined` — запись выключена, null — не сохранилась. */
function recBlock(saved) {
  if (saved === undefined) return null;
  if (!saved) return block("Запись звонка", "Не сохранилась. Звонок и итог при этом в порядке.", true);
  if (saved.where === "cloud") return block("Запись звонка", `Отправлена ${CLOUD_WHERE[recTarget] || "в облако"}: ${saved.name}.webm и текст разговора ${saved.name}.txt`);
  const where = saved.where === "folder" ? `в папку «${recDir?.name || ""}»` : "в «Загрузки»";
  return block("Запись звонка", `Сохранена ${where}: ${saved.name}.webm и текст разговора ${saved.name}.txt`);
}

function renderSummary(ended, box, saved) {
  box.textContent = "";
  const rec = recBlock(saved);
  const s = ended?.summary;
  if (!s) {
    if (rec) box.append(rec);
    box.append(block("Итог не сохранился", "Звонок завершён, но сервер не ответил. Минуты посчитаны по времени звонка."));
    return;
  }
  const minutes = `${Math.floor(s.seconds / 60)} мин ${s.seconds % 60} с`;
  box.append(block("Длительность", minutes));
  const open = s.stages.filter((x) => !x.done).map((x) => x.name);
  box.append(block(`Этапы: ${s.stagesDone} из ${s.stages.length}`, open.length ? `Не пройдены: ${open.join(", ")}` : "Все этапы пройдены.", open.length > 0));
  box.append(block("Возражения клиента", s.objections.length ? s.objections.join(", ") : "Не было."));
  if (s.banned.length) box.append(block("Запрещённые слова", s.banned.join(", "), true));
  if (s.missingMust.length) box.append(block("Не прозвучало обязательное", s.missingMust.join("; "), true));
  if (!s.recordNotice) box.append(block("Запись разговора", "Вы не предупредили клиента о записи.", true));
  if (rec) box.append(rec);
  if (ended.id) box.append(outcomeBlock(ended, saved));
}

/** «Чем кончился звонок»: отметка оператора главнее итога по этапам в статистике. */
function outcomeBlock(ended, saved) {
  const div = document.createElement("div");
  div.className = "sum";
  const b = document.createElement("b");
  b.textContent = "Чем кончился звонок";
  const row = document.createElement("div");
  row.className = "outcome";
  const note = document.createElement("span");
  note.className = "note";
  const paint = (current) => {
    for (const btn of row.children) btn.setAttribute("aria-pressed", String(btn.dataset.key === current));
    note.textContent = current ? "Отмечено. Руководитель увидит это в статистике." : "Отметьте исход: так статистика «записался» будет точной.";
  };
  for (const o of OUTCOMES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.key = o.key;
    btn.textContent = o.label;
    btn.addEventListener("click", async () => {
      for (const x of row.children) x.disabled = true;
      try {
        const got = await api("POST", `/calls/${ended.id}/outcome`, { outcome: o.key });
        paint(got.call?.summary?.outcome || o.key);
        noteOutcome(saved, o.key);
      } catch (error) {
        alertText(explain(error));
      } finally {
        for (const x of row.children) x.disabled = false;
      }
    });
    row.append(btn);
  }
  paint(ended.summary?.outcome || "");
  div.append(b, row, note);
  return div;
}

// --- запуск ---

/** Право ходить на адрес коробки: спрашиваем в самом нажатии, иначе браузер откажет. */
function askAccess(server) {
  if (!server.local) return Promise.resolve(true);
  return chrome.permissions.request({ origins: [permissionFor(server.origin)] }).catch(() => false);
}

$("key-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const server = checkServer($("server").value);
  if (!server.ok) {
    alertText(server.error);
    return;
  }
  const granted = askAccess(server);
  $("server").value = server.origin;
  if (!(await granted)) {
    alertText("Браузер не дал расширению доступ к адресу коробки. Нажмите «Войти» ещё раз и выберите «Разрешить».");
    return;
  }
  cfg.server = server.origin;
  cfg.key = $("key").value.trim();
  cfg.operator = $("operator").value.trim();
  try {
    await enter();
    await chrome.storage.local.set({ key: cfg.key, operator: cfg.operator, server: cfg.server });
  } catch (error) {
    alertText(explain(error));
    // Неверный ключ сервер всё равно не примет: про него отчёт не шлём.
    if (error?.code !== "unauthorized") report("login", apiCode(error), error);
  }
});
$("gear").addEventListener("click", () => {
  $("server").value = cfg.server;
  $("key").value = "";
  $("operator").value = cfg.operator;
  show("v-key");
});
$("script").addEventListener("change", () => {
  cfg.scriptId = $("script").value;
  chrome.storage.local.set({ scriptId: cfg.scriptId });
});
$("edit").addEventListener("click", () => openScript(scripts.find((s) => s.id === $("script").value) || scripts[0]));
$("new").addEventListener("click", () => openScript(null));
$("script-back").addEventListener("click", () => show("v-ready"));
$("script-form").addEventListener("submit", saveScript);
$("take-niche").addEventListener("click", async () => {
  const form = $("script-form");
  const niche = form.elements.niche.value;
  if (!niche) return alertText(SCRIPT_PROBLEMS.niche);
  try {
    const got = await api("GET", `/templates/${encodeURIComponent(niche)}`);
    fillScript(form.elements.name.value || got.template.name, { ...got.form, mode: form.elements.mode.value, company: form.elements.company.value });
  } catch (error) {
    alertText(explain(error));
  }
});
$("example").addEventListener("click", async () => {
  try {
    const example = await api("GET", "/scripts/example");
    fillScript($("script-form").elements.name.value || "Пример: запись на консультацию", example.form);
  } catch (error) {
    alertText(explain(error));
  }
});
$("start").addEventListener("click", start);
$("rec-pick").addEventListener("click", choose);
// Alt+Shift+S из service worker: начать или завершить звонок.
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== "call-toggle") return;
  const view = VIEWS.find((v) => !$(v).hidden) || "";
  const action = toggleAction({ view, inCall: Boolean(call && !call.ending), shift: Boolean(rig?.shift), source: $("source").value });
  if (action === "end") endCall();
  else if (action === "stop-shift") stopAll();
  else if (action === "start") (view === "v-summary" ? enter().then(start) : start()).catch((error) => alertText(explain(error)));
  else if (action === "press-button") alertText("Звонок в программе на компьютере начните кнопкой «Начать звонок»: звук компьютера Chrome открывает только по нажатию.");
});
$("stop").addEventListener("click", endCall);
$("stop-shift").addEventListener("click", stopAll);

// Окно поверх всех окон (Chrome 116+): копия подсказки над программой для звонков.
let floatWin = null;
function closeFloat() {
  if (floatWin && !floatWin.closed) floatWin.close();
  floatWin = null;
  $("float").textContent = "Подсказки поверх всех окон";
}
$("float").hidden = !floatSupported(window);
$("float").addEventListener("click", async () => {
  if (floatWin && !floatWin.closed) return closeFloat();
  try {
    floatWin = await openFloat(window, { onStop: () => $("stop").click() });
    $("float").textContent = "Убрать окно поверх всех окон";
    floatWin.addEventListener("pagehide", () => {
      floatWin = null;
      $("float").textContent = "Подсказки поверх всех окон";
    }, { once: true });
  } catch (error) {
    alertText(floatHelp(error));
  }
});
const startLabel = () => ($("start").textContent = $("shift").checked ? "Начать смену" : "Начать звонок");
$("shift").addEventListener("change", startLabel);
const sourceSteps = () => {
  const system = $("source").value === "system";
  $("steps-tab").hidden = system;
  $("steps-system").hidden = !system;
};
$("source").addEventListener("change", sourceSteps);
$("again").addEventListener("click", async () => {
  try {
    await enter();
  } catch (error) {
    alertText(explain(error));
    show("v-ready");
  }
});

(async () => {
  const saved = await chrome.storage.local.get(["key", "operator", "scriptId", "shift", "server", "source", "showLines"]);
  // Сохранённый адрес проверяем заново: в память могли положить что угодно.
  const server = checkServer(saved.server || CLOUD_ORIGIN);
  cfg = { key: saved.key || "", operator: saved.operator || "", scriptId: saved.scriptId || "", shift: !!saved.shift, server: server.ok ? server.origin : CLOUD_ORIGIN, source: saved.source === "system" ? "system" : "tab", showLines: saved.showLines === true };
  showLines(cfg.showLines);
  $("server").value = cfg.server;
  $("source").value = cfg.source;
  sourceSteps();
  $("shift").checked = cfg.shift;
  startLabel();
  if (!cfg.key || !server.ok) {
    show("v-key");
    return;
  }
  if (server.local && !(await chrome.permissions.contains({ origins: [permissionFor(server.origin)] }))) {
    alertText("Нет доступа к адресу коробки. Нажмите «Войти», чтобы разрешить его снова.");
    $("operator").value = cfg.operator;
    $("key").value = cfg.key;
    show("v-key");
    return;
  }
  try {
    await enter();
  } catch (error) {
    alertText(explain(error));
    show("v-key");
  }
})();
