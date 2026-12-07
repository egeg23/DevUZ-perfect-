// Снимки макета MEDICANA: node shots.mjs <папка> [ширины] [язык] — нужен
// запущенный serve.mjs (SCENE_KEY=… для кадров пролёта). Пишет пролёт на
// пяти точках, выбор, конструктор, сайт по разделам, запись с оплатой →
// панель → «Моя запись». Сообщает ошибки консоли и прокрутку вбок.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
const require = createRequire(execSync("npm root -g").toString().trim() + "/playwright/package.json");
const { chromium } = require("playwright");
const [out = "shots", ws = "390,768,1440", lang = ""] = process.argv.slice(2);
const R = "http://localhost:4872/proto/" + "A".repeat(43) + (lang ? "/" + lang : "");
const b = await chromium.launch();
const errs = [];
const shot = (p, name) => p.screenshot({ path: `${out}/${name}${lang ? "-" + lang : ""}.png` });
for (const w of ws.split(",").map(Number)) {
  const h = w < 700 ? 844 : w < 1000 ? 1024 : 900;
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("dz-intro", "1"); } catch (e) {} });
  const p = await ctx.newPage();
  p.on("console", (m) => { if (m.type() === "error" && !/fonts\.g/.test(m.text())) errs.push(`${w}: ${m.text()}`); });
  p.on("pageerror", (e) => errs.push(`${w}: ${e.message}`));
  const over = async (where) => { const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 0) errs.push(`${w} ${where}: прокрутка вбок на ${o}px`); };
  await p.goto(R + "/", { waitUntil: "load" });
  await p.evaluate(() => { document.getElementById("dzi")?.remove(); });
  await p.waitForTimeout(4500);
  await over("land");
  for (const k of [0, 0.3, 0.6, 0.85, 1]) {
    await p.evaluate((k) => { const s = document.querySelector(".hs"); scrollTo(0, (s.offsetHeight - innerHeight) * k); }, k);
    await p.waitForTimeout(1600);
    await shot(p, `fly-${Math.round(k * 100)}-${w}`);
  }
  for (const id of ["choose", "offer"]) { await p.evaluate((id) => document.getElementById(id).scrollIntoView(), id); await p.waitForTimeout(900); await shot(p, `${id}-${w}`); }
  await p.goto(R + "/site", { waitUntil: "load" }); await p.waitForTimeout(1500);
  await shot(p, `hero-${w}`);
  await over("site");
  for (const id of ["dirs", "book", "team", "ward", "why", "cab", "faq", "visit"]) {
    await p.evaluate((id) => { const e = document.getElementById(id); scrollTo(0, e.getBoundingClientRect().top + scrollY - 40); }, id);
    await p.waitForTimeout(1000);
    await shot(p, `${id}-${w}`);
  }
  /* Запись: направление, врач, время, данные, оплата Click с кодом. */
  await p.click('[data-book-dir="uro"]'); await p.waitForTimeout(700);
  await p.click('#o-doc [data-doc="tillashayhov"]'); await p.waitForTimeout(600);
  await p.click("#o-day .day:not([disabled]) >> nth=1"); await p.waitForTimeout(200);
  await p.click("#o-time .tm:not([disabled]) >> nth=0"); await p.waitForTimeout(200);
  await shot(p, `book-time-${w}`);
  await p.click("#bk-next"); await p.waitForTimeout(300);
  await p.fill("#f-name", lang ? "Aziza Karimova" : "Азиза Каримова"); await p.click("#f-tel"); await p.type("#f-tel", "901234567");
  await p.click("#bk-next"); await p.waitForTimeout(400);
  await p.click('#o-pay [data-pay="click"]'); await p.waitForTimeout(200);
  await shot(p, `book-pay-${w}`);
  await p.click("#bk-next"); await p.waitForTimeout(700);
  await shot(p, `pay-code-${w}`);
  const code = await p.evaluate(() => document.querySelector("#shb .ctr.mu b").textContent);
  await p.type("#otp-i", code); await p.waitForTimeout(1800);
  await shot(p, `receipt-${w}`);
  await p.goto(R + "/panel", { waitUntil: "load" }); await p.waitForTimeout(1200);
  await shot(p, `panel-sum-${w}`); await over("panel");
  await p.click('[data-sec="rec"]'); await p.waitForTimeout(400); await shot(p, `panel-rec-${w}`);
  await p.click('.fresh [data-act="came"]').catch(() => {}); await p.waitForTimeout(300);
  await p.click('[data-sec="pay"]'); await p.waitForTimeout(400); await shot(p, `panel-pay-${w}`);
  await p.click('[data-sec="sch"]'); await p.click('[data-doc="tillashayhov"]'); await p.waitForTimeout(400); await shot(p, `panel-sch-${w}`);
  await p.click('[data-sec="price"]'); await p.waitForTimeout(300); await shot(p, `panel-price-${w}`);
  await p.selectOption("#pn-role", "admin"); await p.click('[data-sec="sum"]'); await p.waitForTimeout(400); await shot(p, `panel-admin-${w}`);
  await p.selectOption("#pn-role", "chief");
  await p.goto(R + "/site", { waitUntil: "load" }); await p.waitForTimeout(800);
  await p.evaluate(() => document.getElementById("mine").click());
  await p.waitForTimeout(600); await shot(p, `mine-${w}`);
  await ctx.close();
}
await b.close();
console.log(errs.length ? errs.join("\n") : "ошибок нет");
