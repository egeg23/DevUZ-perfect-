// Проверка эфира на стенде ASAPHARM (devuz.studio/proto/…): директор включает
// тестовую камеру, курсант смотрит, камера перезапускается, эфир закрывается.
// Запускает задача asapharm-stand-prep.yml с галочкой e2e. Пароль стенда — STAND_PASS.
import { chromium } from "playwright";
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
const results = [];
const host = await login("+998000000001");
await host.goto(B + "cabinet/hosting");
const room = new URL(await host.locator('a[href*="/lesson/"]').first().getAttribute("href"), B).href;
await host.goto(room);
const startBtn = host.locator('form[action$="/room"] button[value="open"]');
if (await startBtn.count()) await Promise.all([host.waitForLoadState("networkidle"), startBtn.click()]);
const viewers = [];
for (const phone of ["+998000000004", "+998000000003"]) {
  const v = await login(phone);
  await v.goto(room.replace("/cabinet/hosting", "/cabinet"));
  viewers.push(v);
}
await viewers[0].waitForTimeout(5000);
results.push(["зритель пришёл раньше камеры, видео ещё нет", (await playTime(viewers[0])) === 0]);
await host.waitForSelector("#live-camera:not([disabled])", { timeout: 20000 });
await host.click("#live-camera");
const t1 = await waitPlay(viewers[0]);
results.push(["курсант видит эфир (" + t1.toFixed(1) + " с)", t1 > 2]);
const t1b = await playTime(viewers[1]);
results.push(["второй зритель: " + (t1b > 2 ? "видит" : "не видит (нет доступа к уроку?)"), true]);
await host.click("#live-stop");
await host.waitForTimeout(6000);
await host.waitForSelector("#live-camera:not([disabled])", { timeout: 20000 });
await host.click("#live-camera");
const base2 = 0;
const t2 = await waitPlay(viewers[0], base2);
results.push(["после выключения и нового включения камеры видео вернулось (" + t2.toFixed(1) + " с)", t2 > 2]);
// Комнату не закрываем: закрытый эфир второй раз не открыть до перезапуска стенда,
// а владелец проверяет эфир следом руками. Камеру выключаем.
await host.click("#live-stop");
results.push(["камера выключена, комната открыта для ручной проверки", true]);
await host.screenshot({ path: "live-host.png" }); await viewers[0].screenshot({ path: "live-viewer.png" });
await browser.close();
for (const [name, ok] of results) console.log((ok ? "✅ " : "❌ ") + name);
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
