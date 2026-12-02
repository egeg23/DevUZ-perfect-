#!/usr/bin/env node
/**
 * Коммерческое предложение из вёрстки в PDF.
 *
 *   node scripts/kp-pdf.mjs kp/mavera.html kp/mavera.pdf
 *
 * КП уходит клиенту файлом в мессенджер, а не ссылкой: ссылку он не откроет
 * с чужого телефона, а файл перешлёт начальнику. Верстаем один раз в HTML —
 * правка строки, а не перерисовка в редакторе, — и снимаем в PDF.
 *
 * Страница открывается по своему настоящему пути, а не копией во временной
 * папке, как у `shot.mjs`: шрифты и стили лежат рядом с документом, и копия
 * оставила бы их за бортом.
 *
 * Подпись владельца (`--sign`):
 *
 *   node scripts/kp-pdf.mjs kp/asapharm-dogovor.html .private/out/asapharm-dogovor.pdf --sign
 *
 * Владелец, 02.12.2026: «для кп мою оригинальную подпись ставим. Используй
 * её для всех кп и договоров». Подпись ставится в каждое место
 * `data-sign="owner"`, реквизиты студии — в `data-fill="<ключ>"`. Картинка и
 * реквизиты лежат только в `.private/` (в git не идёт), исходник — в
 * хранилище секретов (`app.OWNER_SIGNATURE_PNG_B64`, реквизиты —
 * `app.INVOICE_*`), как вернуть их в новую сессию — kp/README.md.
 * Подписанный PDF в открытый репозиторий не попадает: скрипт отказывается
 * писать его туда, где git его увидит. Без `--sign` места подписи и
 * реквизитов остаются пустыми линиями — такой PDF можно коммитить.
 */
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

/** Высота листа A4 в пикселях CSS: 297 мм при 96 dpi. */
const A4 = (297 / 25.4) * 96;

async function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || "/opt/pw-browsers";
  if (!existsSync(root)) return undefined;
  const dirs = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("chromium-"))
    .map((entry) => entry.name)
    .sort()
    .reverse();
  for (const dir of dirs) {
    for (const layout of ["chrome-linux/chrome", "chrome-linux64/chrome"]) {
      const candidate = path.join(root, dir, layout);
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

const args = process.argv.slice(2);
const sign = args.includes("--sign");
const [source, out] = args.filter((a) => !a.startsWith("--"));
if (!source || !out) {
  console.error("Нужны файл и куда: node scripts/kp-pdf.mjs kp/mavera.html kp/mavera.pdf [--sign]");
  process.exit(2);
}

const PRIVATE = path.resolve(".private");
const SIGNATURE = path.join(PRIVATE, "signature/owner.png");
const REQUISITES = path.join(PRIVATE, "requisites.json");

/** Файл увидит git: внутри репозитория и не в .gitignore. */
function gitWouldTrack(file) {
  try {
    execFileSync("git", ["check-ignore", "-q", file], { stdio: "ignore" });
    return false; // игнорируется
  } catch {
    try {
      const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
      return path.resolve(file).startsWith(root + path.sep);
    } catch {
      return false;
    }
  }
}

let signature = null;
let requisites = {};
if (sign) {
  if (gitWouldTrack(out)) {
    console.error(`Подписанный PDF не кладём туда, где его увидит git: ${out}. Пишите в .private/ или во временную папку.`);
    process.exit(2);
  }
  if (!existsSync(SIGNATURE)) {
    console.error("Нет .private/signature/owner.png. Как вернуть подпись из хранилища — kp/README.md, раздел «Подпись».");
    process.exit(2);
  }
  signature = `data:image/png;base64,${readFileSync(SIGNATURE).toString("base64")}`;
  if (existsSync(REQUISITES)) requisites = JSON.parse(readFileSync(REQUISITES, "utf8"));
}

const browser = await chromium.launch({ executablePath: await chromiumPath(), args: ["--no-sandbox"] });
const tab = await browser.newPage();
await tab.goto(`file://${path.resolve(source)}`, { waitUntil: "load" });
// Метрики антиквы заметно отличаются от подменного шрифта, и лист, померенный
// до загрузки, врёт про переполнение в обе стороны.
await tab.evaluate(() => document.fonts.ready);

if (sign) {
  const placed = await tab.evaluate(
    async ({ src, req }) => {
      const spots = [...document.querySelectorAll('[data-sign="owner"]')];
      for (const spot of spots) {
        const img = document.createElement("img");
        img.src = src;
        img.alt = "";
        spot.appendChild(img);
      }
      for (const el of document.querySelectorAll("[data-fill]")) {
        const value = req[el.getAttribute("data-fill")];
        if (value) {
          el.textContent = value;
          el.classList.remove("blank", "s", "w", "w2");
        }
      }
      await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
      return spots.length;
    },
    { src: signature, req: requisites },
  );
  if (!placed) console.error("В документе нет места для подписи (data-sign=\"owner\").");
}

const sheets = await tab.evaluate(() =>
  [...document.querySelectorAll(".sheet")].map((el) => Math.round(el.scrollHeight)),
);

await tab.pdf({ path: out, format: "A4", printBackground: true, preferCSSPageSize: true });
await browser.close();

// Лист, переросший A4, в PDF разрывается пополам, и вторая половина уезжает
// на пустую страницу с обрезанным подвалом. Молча такое не выпускаем.
const over = sheets
  .map((height, i) => ({ page: i + 1, height, spill: Math.round(height - A4) }))
  .filter((sheet) => sheet.spill > 1);

console.log(`${out} — листов ${sheets.length}`);
for (const sheet of over) console.error(`лист ${sheet.page}: +${sheet.spill} px сверх A4`);
if (over.length) process.exit(1);
