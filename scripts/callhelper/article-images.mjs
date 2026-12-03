#!/usr/bin/env node
//
// Картинки статей CallHelper: пары «было» и «стало» и обложки из них.
//
//   node scripts/callhelper/article-images.mjs <папка с исходниками>
//
// Исходники — генерации Higgsfield (GPT Image 2.6, 2048×1360), в репозиторий
// не кладём: b1/a1 — оператор, b2/a2 — руководитель, b3/a3 — менеджер.
// Подписи «Было» и «Стало» на обложке рисует код, не модель: текст на
// картинке от модели по-русски выходит с ошибками.
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

const src = process.argv[2];
if (!src) {
  console.error("Нужна папка с исходниками: b1.png, a1.png, b2.png, a2.png, b3.png, a3.png");
  process.exit(1);
}
const out = "public/callhelper/articles";
mkdirSync(out, { recursive: true });

// Номер исходника и сдвиг половины обложки по ширине кадра (0 — левый край,
// 1 — правый): лицо человека и экран должны попасть в свою половину.
const PAIRS = { operator: { n: 1, before: 1, after: 1 }, lead: { n: 2, before: 0, after: 0.12 }, manager: { n: 3, before: 0.45, after: 0.8 } };
const W = 1200;
const H = 800;
const CW = 1600;
const CH = 900;

function pill(text, x, tone) {
  const w = text.length * 21 + 44;
  const fill = tone === "after" ? "#3fd6c8" : "rgba(8,14,16,0.82)";
  const ink = tone === "after" ? "#04211f" : "#ffffff";
  return `<g transform="translate(${x},40)"><rect width="${w}" height="52" rx="26" fill="${fill}"/><text x="${w / 2}" y="35" text-anchor="middle" font-family="Inter, DejaVu Sans, sans-serif" font-weight="700" font-size="26" letter-spacing="2" fill="${ink}">${text}</text></g>`;
}

for (const [name, pair] of Object.entries(PAIRS)) {
  const n = pair.n;
  const sides = {};
  for (const [tone, file] of [["before", `b${n}.png`], ["after", `a${n}.png`]]) {
    const input = join(src, file);
    await sharp(input).resize(W, H, { fit: "cover" }).webp({ quality: 80 }).toFile(join(out, `${name}-${tone}.webp`));
    const meta = await sharp(input).metadata();
    const scaled = Math.round((meta.width * CH) / meta.height);
    const left = Math.round((scaled - CW / 2) * pair[tone]);
    sides[tone] = await sharp(input).resize(scaled, CH).extract({ left, top: 0, width: CW / 2, height: CH }).toBuffer();
  }
  const overlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${CH}"><rect x="${CW / 2 - 3}" width="6" height="${CH}" fill="#ffffff"/>${pill("БЫЛО", 40, "before")}${pill("СТАЛО", CW / 2 + 40, "after")}</svg>`,
  );
  await sharp({ create: { width: CW, height: CH, channels: 3, background: "#03100f" } })
    .composite([
      { input: sides.before, left: 0, top: 0 },
      { input: sides.after, left: CW / 2, top: 0 },
      { input: overlay, left: 0, top: 0 },
    ])
    .webp({ quality: 82 })
    .toFile(join(out, `${name}-cover.webp`));
  console.log(`${name}: было, стало, обложка`);
}
