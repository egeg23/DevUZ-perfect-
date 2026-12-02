#!/usr/bin/env node
/**
 * Обложки статей «Новостей» CZECHFARM с заголовком на языке статьи.
 *
 *   NODE_USE_ENV_PROXY=1 node scripts/czechfarm-news-covers.mjs
 *
 * Фон — общая обложка статьи (docs/czechfarm-news/covers/<файл>.webp, без
 * текста), заголовок кладёт код, а не модель: генератор картинок путает
 * буквы, особенно в узбекском и арабском. Шрифты и цвета — сайта (Literata,
 * Onest, IBM Plex Sans Arabic; --deep, --gold, орёл из mark.json).
 *
 * Результат — public/protos/chechfarm/news/<адрес>-<язык>.webp, 1600×900:
 * имя файла со словами статьи помогает Google Картинкам. Сайт отдаёт их из
 * /protos/chechfarm/news/ (копирует выкатка czechfarm-app.yml), статье их
 * ставит `publish` с CF_COVERS=1 (scripts/czechfarm-news.mjs).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright-core";

/** Chromium из /opt/pw-browsers, как у scripts/kp-pdf.mjs. */
function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || "/opt/pw-browsers";
  if (!existsSync(root)) return undefined;
  for (const dir of readdirSync(root).filter((d) => d.startsWith("chromium-")).sort().reverse())
    for (const sub of ["chrome-linux/chrome", "chrome-linux64/chrome"]) if (existsSync(path.join(root, dir, sub))) return path.join(root, dir, sub);
  return undefined;
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const NEWS = path.join(ROOT, "docs/czechfarm-news");
const OUT = path.join(ROOT, "public/protos/chechfarm/news");
const LANGS = ["ru", "uz", "en", "ar"];
const ARTICLES = ["01-launch-pharma-brand", "02-gmp-uzbekistan", "03-bad-or-medicine"];
const LABEL = { ru: "Новости", uz: "Yangiliklar", en: "News", ar: "الأخبار" };
const MARK = JSON.parse(readFileSync(path.join(ROOT, "scripts/protos/chechfarm/mark.json"), "utf8"));
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Шрифты Google встраиваются в страницу: браузер в сессии сам за ними не ходит. */
async function fonts() {
  const url = "https://fonts.googleapis.com/css2?family=Literata:opsz,wght@7..72,700&family=Onest:wght@500;700&family=IBM+Plex+Sans+Arabic:wght@500;700&display=block";
  let css = await (await fetch(url, { headers: { "user-agent": UA } })).text();
  const files = [...new Set([...css.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]))];
  for (const f of files) {
    const buf = Buffer.from(await (await fetch(f)).arrayBuffer());
    css = css.split(f).join(`data:font/woff2;base64,${buf.toString("base64")}`);
  }
  return css;
}

function page(bg, title, l, fontCss) {
  const rtl = l === "ar";
  const len = [...title].length, size = len > 80 ? 58 : len > 60 ? 66 : 74;
  const fam = rtl ? "'IBM Plex Sans Arabic', sans-serif" : "Literata, serif";
  return `<!doctype html><html lang="${l}" dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>${fontCss}
*{margin:0;box-sizing:border-box}
html,body{width:1600px;height:900px;overflow:hidden;background:#071a18}
.c{position:relative;width:1600px;height:900px;background:url("data:image/webp;base64,${bg}") center/cover}
.c::after{content:"";position:absolute;inset:0;background:linear-gradient(${rtl ? "270deg" : "90deg"},rgba(7,26,24,.94) 0%,rgba(7,26,24,.82) 42%,rgba(7,26,24,.25) 78%,rgba(7,26,24,.05) 100%),linear-gradient(0deg,rgba(7,26,24,.75) 0%,rgba(7,26,24,0) 45%)}
.t{position:absolute;z-index:1;${rtl ? "right" : "left"}:96px;top:0;bottom:0;width:980px;display:flex;flex-direction:column;justify-content:center;gap:34px;color:#fff}
.br{display:flex;align-items:center;gap:16px;${rtl ? "justify-content:flex-end;" : ""}font:700 30px Onest,sans-serif;letter-spacing:.08em}
.br svg{width:64px;height:64px}.br .a{fill:#f61116}.br .b{fill:#fff}
.k{font:500 ${rtl ? 30 : 26}px ${rtl ? "'IBM Plex Sans Arabic'" : "Onest"},sans-serif;letter-spacing:${rtl ? 0 : ".14em"};text-transform:uppercase;color:#e2bd78;display:flex;align-items:center;gap:16px}
.k::before{content:"";width:56px;height:3px;background:#b98a3a}
h1{font:700 ${size}px/1.14 ${fam};letter-spacing:${rtl ? 0 : "-.01em"};text-wrap:balance}
.u{font:500 26px Onest,sans-serif;color:rgba(255,255,255,.72);direction:ltr;${rtl ? "text-align:right" : ""}}
</style></head><body><div class="c"><div class="t">
<div class="br" dir="ltr"><svg viewBox="0 0 40 40"><path class="a" fill-rule="evenodd" d="${MARK.a.d}"/><path class="b" d="${MARK.b.d}"/></svg>CZECHFARM</div>
<p class="k">${esc(LABEL[l])}</p>
<h1>${esc(title).replace(/(\S*\d)-(\p{L}+)/gu, '<span style="white-space:nowrap">$1-$2</span>')}</h1>
<p class="u">czechfarm.org</p>
</div></div></body></html>`;
}

const fontCss = await fonts();
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: chromiumPath(), args: ["--no-sandbox"] });
const tab = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
for (const name of ARTICLES) {
  const a = (await import(path.join(NEWS, name + ".mjs"))).default;
  const bg = readFileSync(path.join(NEWS, "covers", name + ".webp")).toString("base64");
  for (const l of LANGS) {
    await tab.setContent(page(bg, a[l].title, l, fontCss), { waitUntil: "load" });
    await tab.evaluate(() => document.fonts.ready);
    const h = await tab.evaluate(() => document.querySelector(".t").scrollHeight);
    if (h > 900) throw new Error(`${name} ${l}: заголовок не помещается (${h}px)`);
    const png = path.join(OUT, `${a.slug}-${l}.png`), webp = png.replace(/\.png$/, ".webp");
    await tab.screenshot({ path: png });
    execFileSync("python3", ["-I", "-c", "import sys;from PIL import Image;Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2],'WEBP',quality=84);import os;os.remove(sys.argv[1])", png, webp]);
    console.log(path.relative(ROOT, webp));
  }
}
await browser.close();
writeFileSync(path.join(OUT, "README.md"), "Обложки статей «Новостей» с заголовком на языке статьи. Собирает `scripts/czechfarm-news-covers.mjs` из `docs/czechfarm-news/covers/`; руками не править.\n");
