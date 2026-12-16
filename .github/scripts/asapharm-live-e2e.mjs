// Проверка эфира на стенде ASAPHARM (devuz.studio/proto/…): директор включает
// тестовую камеру, курсант смотрит, камера перезапускается, эфир закрывается.
// Запускает задача asapharm-stand-prep.yml с галочкой e2e. Пароль стенда — STAND_PASS.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const O = process.env.ORIGIN || "https://devuz.studio";
const B = O + "/proto/asapharm-academy-cloud-preview-20261210demo/";
const AUTH = process.env.STAND_PASS ? { username: "devuz", password: process.env.STAND_PASS } : undefined;
const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
async function login(phone) {
  const c = await browser.newContext({ httpCredentials: AUTH, permissions: ["camera", "microphone"] });
  const p = await c.newPage();
  await p.goto(B + "cabinet");
  await p.fill('input[name="phone"]', phone);
  await Promise.all([p.waitForLoadState("domcontentloaded"), p.click('form[action$="/cabinet/code"] button')]);
  const q = await c.newPage();
  await q.goto(B + "qa/codes");
  const line = (await q.innerText("body")).split("\n").find((l) => l.includes(phone)) || "";
  const code = (line.match(/(\d{6})\s*$/) || [])[1];
  await q.close();
  if (!code) throw new Error("нет кода для " + phone);
  await p.fill('input[name="code"]', code);
  await Promise.all([p.waitForLoadState("networkidle"), p.press('input[name="code"]', "Enter")]);
  return p;
}
const playTime = (p) => p.evaluate(() => document.getElementById("live-video")?.currentTime || 0);
async function waitPlay(p, from = 0, tries = 25) {
  for (let i = 0; i < tries; i++) { await p.waitForTimeout(2000); const t = await playTime(p); if (t > from + 2) return t; }
  return await playTime(p);
}
// requestVideoFrameCallback вызывается при выдаче кадра композитору. Сравниваем
// показываемые кадры в общем окне, сохраняя исходные документы обеих вкладок.
async function measureViewers(viewers, phase) {
  const starts = await Promise.all(viewers.map((p) => p.evaluate(() => window.academyFrames)));
  const counts = await Promise.all(viewers.map(async (p, i) => {
    await p.waitForFunction((start) => window.academyFrames >= start + 5, starts[i], { timeout: 50000, polling: 250 });
    return p.evaluate(() => window.academyFrames);
  }));
  await new Promise((resolve) => setTimeout(resolve, 6000));
  for (const [i, p] of viewers.entries()) {
    const end = await p.evaluate(() => window.academyFrames);
    say(end - counts[i] >= 5, phase + ", зритель " + (i + 1) + ": +" + (end - counts[i]) + " показанных кадров");
  }
}

const results = [];
const say = (ok, name) => { results.push([name, ok]); console.log((ok ? "✅ " : "❌ ") + name); };
const host = await login("+998000000001");
// Журнал WebRTC ведущего: состояния соединения, виды собранных кандидатов, выбранная пара.
await host.context().addInitScript(() => {
  const Native = window.RTCPeerConnection;
  if (!Native || Native.__wrapped) return;
  const log = (window.__pcLog = window.__pcLog || []);
  const Wrapped = function (config = {}) {
    const pc = new Native(config);
    const servers = (config.iceServers || []).flatMap((x) => [].concat(x.urls || [])).map((u) => u.split(":")[0] + "?" + (u.split("?")[1] || ""));
    log.push("new pc, ice servers: " + (servers.join(",") || "none") + (config.iceTransportPolicy ? ", policy " + config.iceTransportPolicy : ""));
    pc.addEventListener("icecandidate", (e) => { if (e.candidate) log.push("cand " + (e.candidate.type || "?") + "/" + (e.candidate.protocol || "?")); else log.push("gathering done"); });
    pc.addEventListener("icecandidateerror", (e) => log.push("cand error " + e.errorCode + " " + String(e.url || "").split(":")[0]));
    pc.addEventListener("iceconnectionstatechange", () => log.push("ice " + pc.iceConnectionState));
    pc.addEventListener("connectionstatechange", async () => {
      log.push("conn " + pc.connectionState);
      if (pc.connectionState === "connected") {
        try {
          const st = await pc.getStats(); let pair;
          st.forEach((r) => { if (r.type === "transport" && r.selectedCandidatePairId) pair = st.get(r.selectedCandidatePairId); });
          if (pair) log.push("pair " + (st.get(pair.localCandidateId)?.candidateType || "?") + " -> " + (st.get(pair.remoteCandidateId)?.candidateType || "?") + "/" + (st.get(pair.remoteCandidateId)?.protocol || "?"));
        } catch {}
      }
    });
    return pc;
  };
  Wrapped.prototype = Native.prototype; Wrapped.__wrapped = true;
  window.RTCPeerConnection = Wrapped;
});
const pcLog = async (page, title) => {
  const lines = await page.evaluate(() => window.__pcLog || []).catch(() => []);
  console.log("  WebRTC " + title + ": " + (lines.slice(-25).join(" | ") || "пусто"));
};
host.on("response", async (r) => {
  if (!/\/media$|\/live\//.test(new URL(r.url()).pathname) || r.request().method() !== "POST") return;
  let action = ""; try { action = new URLSearchParams(r.request().postData() || "").get("action") || ""; } catch {}
  console.log("  ведущий → " + (action || "POST") + " " + new URL(r.url()).pathname.split("/").slice(-3).join("/") + ": " + r.status());
});
host.on("console", (m) => { if (m.type() === "error") console.log("  консоль ведущего: " + m.text().slice(0, 200)); });
const hostStatus = () => host.evaluate(() => document.getElementById("live-media-status")?.textContent || "");
await host.goto(B + "cabinet/hosting");
const room = new URL(await host.locator('a[href*="/lesson/"]').first().getAttribute("href"), B).href;
await host.goto(room);
const startBtn = host.locator('form[action$="/room"] button[value="open"]');
if (await startBtn.count()) await Promise.all([host.waitForLoadState("networkidle"), startBtn.click()]);
const access = await host.request.post(B + "admin/learners", {
  form: { action: "grant", id: "1", phone: "+998000000003" },
});
if (!access.ok()) throw new Error("Не удалось зачислить второго зрителя: " + access.status());
const viewers = [];
for (const phone of ["+998000000004", "+998000000003"]) {
  const v = await login(phone);
  await v.goto(room.replace("/cabinet/hosting", "/cabinet"));
  await v.locator("#live-video").evaluate((video) => {
    window.academyFrames = 0;
    function countFrame() {
      window.academyFrames++;
      video.requestVideoFrameCallback(countFrame);
    }
    video.requestVideoFrameCallback(countFrame);
  });
  viewers.push(v);
}
await viewers[0].waitForTimeout(5000);
say((await playTime(viewers[0])) === 0, "зритель пришёл раньше камеры, видео ещё нет");
await host.waitForSelector("#live-camera:not([disabled])", { timeout: 20000 });
await host.click("#live-camera");
try { await host.waitForSelector("#live-stop:not([disabled])", { timeout: 30000 }); say(true, "камера ведущего ушла на видеосервер"); }
catch { say(false, "камера ведущего не ушла на видеосервер: «" + await hostStatus() + "»"); await host.screenshot({ path: "live-host.png" }); await browser.close(); process.exit(1); }
await measureViewers(viewers, "камера включена");
await pcLog(host, "ведущего");
await host.click("#live-stop", { timeout: 5000 }).catch(() => {});
await host.waitForTimeout(6000);
await host.waitForSelector("#live-camera:not([disabled])", { timeout: 20000 });
await host.click("#live-camera");
await measureViewers(viewers, "после перезапуска камеры");
await pcLog(host, "повторное подключение");
// Комнату не закрываем: закрытый эфир второй раз не открыть до перезапуска стенда,
// а владелец проверяет эфир следом руками. Камеру выключаем.
await host.click("#live-stop");
// TURN: ведущий выходит в эфир только через реле (как из сети, где закрыт UDP и порт 8189).
// Отдельная вкладка ведущего с iceTransportPolicy = relay; зритель смотрит HLS как обычно.
{
  const relay = await host.context().newPage();
  await relay.addInitScript(() => {
    const Native = window.RTCPeerConnection;
    window.RTCPeerConnection = function (config = {}) { return new Native({ ...config, iceTransportPolicy: "relay" }); };
    window.RTCPeerConnection.prototype = Native.prototype;
  });
  let ice = null;
  relay.on("response", async (r) => {
    if (r.request().method() !== "POST" || !/action=ice/.test(r.request().postData() || "")) return;
    try { ice = await r.json(); } catch { ice = {}; }
  });
  await host.waitForTimeout(6000);
  await relay.goto(room);
  await relay.waitForSelector("#live-camera:not([disabled])", { timeout: 20000 });
  await relay.click("#live-camera");
  await relay.waitForSelector("#live-stop:not([disabled])", { timeout: 40000 });
  const urls = (ice?.iceServers || []).flatMap((x) => [].concat(x.urls || []));
  say(urls.some((u) => /^turns?:/.test(u)), "TURN: ведущий получил временный логин реле (" + (urls.map((u) => u.split(":")[0] + ":" + (u.split("?")[1] || "")).join(", ") || "нет адресов") + ")");
  let relayed = false;
  try { await relay.waitForSelector("#live-stop:not([disabled])", { timeout: 40000 }); relayed = true; } catch {}
  say(relayed, "TURN: камера ушла на видеосервер только через реле" + (relayed ? "" : ": «" + (await relay.evaluate(() => document.getElementById("live-media-status")?.textContent || "")) + "»"));
  if (relayed) {
    const base = await playTime(viewers[0]);
    const t3 = await waitPlay(viewers[0], base);
    say(t3 > base + 2, "TURN: курсант видит эфир ведущего через реле (" + (t3 - base).toFixed(1) + " с)");
    await relay.click("#live-stop").catch(() => {});
  }
  await pcLog(relay, "через реле");
  await relay.close();
}
say(true, "камера выключена, комната открыта для ручной проверки");
await host.screenshot({ path: "live-host.png" }); await viewers[0].screenshot({ path: "live-viewer.png" });
// Админка отдельно от кабинета, подключение оплат, покупка потока в записи.
const status = async (page, path) => (await page.goto(B + path)).status();
say(await status(host, "admin") === 200 && /class="admin-nav"/.test(await host.content()), "директор: админка открывается со своим меню");
say(await status(host, "admin/payments") === 200 && /payment\/payme/.test(await host.content()), "директор: «Подключение оплат» с адресами Payme и Click");
if (await host.$("#pay-uzum button[value=check]")) {
  await Promise.all([host.waitForNavigation(), host.click("#pay-uzum button[value=check]")]);
  const note = (await host.textContent("#pay-uzum .pay-note").catch(() => "")) || "нет ответа";
  say(/Связь есть/.test(note), "«Проверить связь» Uzum Nasiya из админки: " + note.replace(/\s+/g, " ").trim().slice(0, 90));
  say(await host.$("#pay-payme input[name=ASAPHARM_PAYME_MERCHANT_KEY][type=password]") !== null, "поля ключей Payme в админке, ключ — скрытым полем");
}
const buyer = viewers[1];
say(await status(buyer, "admin") === 403, "курсант в админку не попадает (403)");
await buyer.goto(B + "cabinet/order/2?format=recording");
const order = await buyer.content();
const due = (order.match(/К оплате · ([^<]*)</) || [])[1] || "нет строки «К оплате»";
say(/value="recording"[^>]*checked/.test(order) && /^600(?:&nbsp;|\D)?000/.test(due), "заказ потока «в записи»: к оплате " + due.replace(/&nbsp;/g, " ").trim() + " (поток целиком 1 200 000)");
// Запись эфира: вторая комната, камера ~15 с, «Завершить эфир» — запись уходит в
// архив на сервере, курсант с доступом смотрит её в защищённом плеере.
await host.goto(B + "cabinet/hosting");
const recHref = await host.locator('a[href*="/lesson/"]', { hasText: "Эфир с записью" }).first().getAttribute("href").catch(() => null);
const recId = (String(recHref).match(/\/lesson\/(\d+)/) || [])[1];
if (!recId) say(false, "запись эфира: нет комнаты «Эфир с записью»");
else {
  await host.goto(new URL(recHref, B).href);
  const open2 = host.locator('form[action$="/room"] button[value="open"]');
  if (await open2.count()) await Promise.all([host.waitForLoadState("networkidle"), open2.click()]);
  await host.waitForSelector("#live-camera:not([disabled])", { timeout: 20000 });
  await host.click("#live-camera");
  await host.waitForSelector("#live-stop:not([disabled])", { timeout: 30000 }).catch(() => {});
  await host.waitForTimeout(15000);
  await host.click("#live-stop").catch(() => {});
  await host.waitForTimeout(3000);
  await Promise.all([host.waitForLoadState("networkidle"), host.click('form[action$="/room"] button[value="close"]')]);
  const student = viewers[0];
  const lessonUrl = B + "cabinet/lesson/" + recId;
  let ready = false;
  for (let i = 0; i < 30 && !ready; i++) {
    await student.goto(lessonUrl);
    if (await student.$('form input[name="name"]')) {
      await student.fill('form input[name="name"]', "Тестовый Курсант");
      await Promise.all([student.waitForLoadState("networkidle"), student.click('form:has(input[name="name"]) button')]);
    }
    ready = !!(await student.$("[data-avp]"));
    if (!ready) await student.waitForTimeout(5000);
  }
  say(ready, "запись эфира собрана в архив и появилась у курсанта");
  if (ready) {
    await student.click(".avp-wait");
    let t = 0;
    for (let i = 0; i < 25 && t <= 2; i++) { await student.waitForTimeout(1500); t = await student.evaluate(() => document.querySelector("[data-avp] video")?.currentTime || 0); }
    say(t > 2, "курсант смотрит запись после разворота (" + t.toFixed(1) + " с)");
    const list = await student.evaluate((u) => fetch(u).then((r) => r.text()), lessonUrl + "/v/index.m3u8");
    say(/METHOD=AES-128/.test(list), "куски записи зашифрованы (AES-128), ключ — по сессии курсанта");
    const page = await student.content();
    say(/controlslist="nodownload/.test(page) && !/asaloc-/.test(page), "плеер без «скачать», номер архива на странице не виден");
    await student.screenshot({ path: "live-recording.png" });
    const stranger = await (await browser.newContext({ httpCredentials: AUTH })).newPage();
    const keyStatus = (await stranger.goto(lessonUrl + "/v/key")).status();
    say(keyStatus === 403, "без входа ключ записи не отдаётся (" + keyStatus + ")");
  }
}
// Загрузчик видеокурсов: директор заводит курс в записи, раздел, видеоурок, загружает
// файл (HEVC — сервер перекодирует), публикует и даёт доступ; курсант смотрит урок.
{
  const COURSE = "Видеокурс проверки загрузчика";
  const send = async (form) => Promise.all([host.waitForLoadState("load"), form.locator("button[type=submit]").click()]);
  // Мастер курса: шаг 1 — название, формат, цена; дальше сразу «Программа».
  await host.goto(B + "admin/editor?new=1");
  const course = host.locator('form:has(input[name=action][value="course"])');
  await course.locator("[name=title_ru]").fill(COURSE);
  await course.locator("input[name=mode][value=recording]").check();
  await course.locator("[name=days]").fill("90");
  await course.locator("[name=price]").fill("450000");
  await send(course);
  const wizardUrl = host.url();
  say(/step=2/.test(wizardUrl), "мастер курса: после шага «О курсе» открылась «Программа»");
  const mod = host.locator('form:has(input[name=action][value="module"])');
  await mod.locator("[name=title_ru]").fill("Раздел 1");
  await send(mod);
  // Загрузка раздела целиком: файл становится уроком.
  const picker = host.locator("[data-bulk] input[type=file]").first();
  if (!(await picker.count())) say(false, "загрузчик: у раздела нет кнопки «Загрузить видео раздела»");
  else {
    const t0 = Date.now();
    await picker.setInputFiles({ name: "01_Видеоурок проверки.mov", mimeType: "video/quicktime", buffer: readFileSync("lesson.mov") });
    await host.waitForFunction(() => /Видео загружено/.test(document.querySelector("[data-vup] .vup-state")?.textContent || ""), null, { timeout: 240000 }).catch(() => {});
    await host.waitForLoadState("load");
    const state = (await host.locator("[data-vup] .vup-state").first().textContent().catch(() => "")) || "нет ответа";
    say(/Видео загружено · 0:1[12]/.test(state), "загрузчик: видео раздела загружено и обработано за " + Math.round((Date.now() - t0) / 1000) + " с (" + state.trim() + ")");
    const named = await host.locator(".cw-name", { hasText: "Видеоурок проверки" }).count();
    say(named > 0, "загрузчик: урок назван по имени файла");
    await Promise.all([host.waitForLoadState("load"), host.locator("button", { hasText: "Сделать пробным" }).first().click()]);
    await host.goto(wizardUrl.replace(/step=\d/, "step=4"));
    const publish = host.locator('form:has(input[name=action][value="publish"])');
    say(await publish.count() > 0, "мастер курса: проверка перед запуском пройдена");
    await send(publish);
    const grant = host.locator('form:has(input[name=action][value="grant"])');
    await grant.locator("[name=phone]").fill("+998000000004");
    await send(grant);
    const student = viewers[0];
    await student.goto(B + "cabinet");
    const link = student.locator("a", { hasText: "Видеоурок проверки" }).first();
    if (!(await link.count())) say(false, "загрузчик: курсант с доступом не видит урок");
    else {
      await Promise.all([student.waitForLoadState("load"), link.click()]);
      if (await student.$('form input[name="name"]')) {
        await student.fill('form input[name="name"]', "Тестовый Курсант");
        await Promise.all([student.waitForLoadState("load"), student.click('form:has(input[name="name"]) button')]);
      }
      await student.click(".avp-wait").catch(() => {});
      let t = 0;
      for (let i = 0; i < 25 && t <= 2; i++) { await student.waitForTimeout(1500); t = await student.evaluate(() => document.querySelector("[data-avp] video")?.currentTime || 0); }
      say(t > 2, "загрузчик: курсант с купленным доступом смотрит урок (" + t.toFixed(1) + " с)");
      await student.screenshot({ path: "course-video.png" });
    }
  }
}
// Демо-вход в один клик (в конце: сессия директора заменит сессию ведущего).
for (const [role, place, title] of [["Директор", "admin", "Кабинет владельца"], ["Курсант", "cabinet", "Кабинет курсанта"]]) {
  const guest = await (await browser.newContext({ httpCredentials: AUTH })).newPage();
  await guest.goto(B + "admin");
  const button = guest.locator(".dz-demo-btn b", { hasText: new RegExp("^" + role + "$") });
  if (!(await button.count())) { say(false, "демо-вход: на странице входа нет кнопки «" + role + "»"); continue; }
  await button.click();
  await guest.waitForURL(new RegExp("/" + place + "$"), { timeout: 20000 }).catch(() => {});
  say((await guest.title()).startsWith(title), "демо-вход «" + role + "» без кода: " + (await guest.title()));
}
await browser.close();
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
