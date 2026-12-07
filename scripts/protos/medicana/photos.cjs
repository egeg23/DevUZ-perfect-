// Фото врачей с medicana.uz (их собственные снимки, раздел «Наши врачи»):
// node scripts/protos/medicana/photos.cjs <папка с исходниками> public/protos/medicana
// Кадр 4:5 по голове, фон умножается на бледно-голубой цвет их знака, лица не меняются.
// Два снимка с водяным знаком чужого справочника (3.png, 4.png) не берём: у этих
// врачей на сайте макета — инициалы.
const sharp = require("sharp");
const [R, O] = process.argv.slice(2);
const MAP = {
  "1.png": "mirsamatov", "2.png": "mirhasilova", "photo_2026-07-24_23-18-20.jpg": "tillashayhov",
  "photo_2026-07-24_23-18-22-e1784917258942.jpg": "boyko", "photo_2026-07-24_23-18-24-e1784917339958.jpg": "akbarov",
  "123123.png": "holikov", "photo_2025-04-04_00-07-35.jpg": "mahkamov", "photo_2025-04-04_00-25-00.jpg": "kalegin",
  "photo_2025-04-04_00-06-53.jpg": "li", "photo_2026-02-11_09-55-44.jpg": "kim", "photo_2026-02-11_09-56-22.jpg": "hodjamberdieva",
};
(async () => {
  for (const [f, s] of Object.entries(MAP)) {
    const base = await sharp(`${R}/${f}`).flatten({ background: "#ffffff" }).resize(480, 600, { fit: "cover", position: "north" }).linear(1.03, -3).toBuffer();
    await sharp({ create: { width: 480, height: 600, channels: 3, background: "#EAF1FA" } }).composite([{ input: base, blend: "multiply" }]).webp({ quality: 76 }).toFile(`${O}/dr-${s}.webp`);
    console.log(s);
  }
})();
