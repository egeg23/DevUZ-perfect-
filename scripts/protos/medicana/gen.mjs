import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dzIntroSolo } from "../../../lib/proto/dz-video.mjs";
import { LANGS, CLINIC, DIRS, DOCTORS, WARD, PRICE, CHAPTERS, FAQ } from "./data.mjs";
import { BASE, ADDONS, OFFER_HOURS, ALL } from "./plan.mjs";

/*
 * Макет MEDICANA (Ташкент, Яшнабадский район), 07.12.2026. Факты — только с
 * medicana.uz (SOURCES.md, снимок «до» — BEFORE.md). Страницы на ru (главная)
 * и uz:
 *
 *   ""    — видео DevUz → пролёт по прокрутке (движок Nek): вывеска MEDICANA,
 *           ресепшен, люкс стационара, экран записи (кадры Higgsfield шифром,
 *           scene.py) → выбор «Сайт» / «Панель» → как проверить → конструктор
 *           цены (plan.mjs);
 *   site  — сайт клиники: 13 направлений, запись к врачу мастером на
 *           странице (направление → врач → день и время → данные → оплата
 *           Click, Payme, Uzum, картой или в клинике), «Моя запись», 13
 *           врачей с фильтром, стационар их словами, вопросы, контакты;
 *   panel — панель клиники (эталон Greenwell, вид Glassy V2 светлый): записи
 *           с сайта первой строкой, оплаты, расписание, цены приёма, которые
 *           сайт берёт сразу, стационар, роли, история.
 *
 * Формы ничего не отправляют наружу: запись и оплата — демо в браузере, их
 * видит панель. Модель макет не зовёт.
 */

const DIR = new URL(".", import.meta.url).pathname;
const IMG = "/protos/medicana";
const PUB = new URL("../../../public", import.meta.url).pathname;
// Комментарии уходят, метка числа `/*~*/` остаётся: её снимает отпечаток при показе.
const strip = (s) => s.replace(/\/\*(?!~\*\/)[\s\S]*?\*\//g, "");
const read = (f) => readFileSync(DIR + f, "utf8");
const CSS = strip(read("site.css")).replace(/\n\s*/g, "");
const JS = strip(read("site.js")).replace(/\n\s*\n/g, "\n");
const LAND_JS = strip(read("land.js")).replace(/\n\s*\n/g, "\n");
const PANEL_JS = strip(read("panel.js")).replace(/\n\s*\n/g, "\n");
const PANEL_CSS = strip(read("panel.css")).replace(/\n\s*/g, "");
const MEDIA = JSON.parse(read("media.json"));
const BASE_URL = "__PROTO_BASE__";
const TERMS = (l) => `https://devuz.studio/${l}/mockup-terms`;
const FONTS = "https://fonts.googleapis.com/css2?family=Onest:wght@400;700&display=swap";
const KEY = { ru: "", uz: "uz" };
const DEVUZ = "https://t.me/Devuz_studio_bot?start=medicana";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const href = (l, p = "") => BASE_URL + (KEY[l] ? "/" + KEY[l] : "") + "/" + p;
const T = (l) => (ru, uz) => (l === "ru" ? ru : uz);
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const usd = (n) => `${fmt(n)} $`;
const words = (txt) => txt.split(" ").map((w) => `<span class="w"><span>${w}</span></span>`).join(" ");
const json = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

const I = (dd) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${dd}</svg>`;
const ICON = {
  arrow: I('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  back: I('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  close: I('<path d="M6 6l12 12M18 6 6 18"/>'),
  check: I('<path d="m5 12 5 5 9-10"/>'),
  phone: I('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/>'),
  tg: I('<path d="M21 4 3 11l6 2 2 6 3-4 5 4Z"/><path d="m9 13 8-6"/>'),
  panel: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11"/>'),
  copy: I('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  pin: I('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  mail: I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
  cal: I('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  doc: I('<path d="M7 3h7l5 5v13H7Z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>'),
  card: I('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>'),
  bed: I('<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="2"/>'),
  bell: I('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  search: I('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  fly: I('<path d="M3 13.5 21 6l-4 14-5-5.5-3 3.5v-5z"/><path d="m12 14.5 9-8.5"/>'),
  lock: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path class="sh" d="M10 14v-4a6 6 0 0 1 12 0v4"/><rect x="7" y="14" width="18" height="13" rx="3"/><path d="M16 19v3"/></svg>',
  drop: I('<path d="M12 3.5s-6 6.6-6 10.5a6 6 0 0 0 12 0c0-3.9-6-10.5-6-10.5z"/><path d="M9.5 14a2.5 2.5 0 0 0 2.5 2.5"/>'),
  scalpel: I('<path d="M4 20 15 9l3 3L7 21z"/><path d="m15 9 4-4a2 2 0 0 1 3 3l-4 4"/>'),
  kidney: I('<path d="M9 4c-3 0-5 3-5 7.5S6 20 9 20c2 0 3-1.5 3-3.5 0-1.5-1.5-2.5-1.5-4.5S12 9 12 7.5C12 5.5 11 4 9 4z"/><path d="M15 4c3 0 5 3 5 7.5S18 20 15 20"/>'),
  wave: I('<path d="M3 12h3l2-5 3 10 3-8 2 3h5"/>'),
  nose: I('<path d="M12 3c-1 4-4 8-4 12a3 3 0 0 0 3 3h2a3 3 0 0 0 3-3"/><path d="M9 18c-1.5 0-3-.8-3-2.5M15 18c1.5 0 3-.8 3-2.5"/>'),
  bone: I('<path d="M7 17a2.5 2.5 0 1 1-3-3l10-10a2.5 2.5 0 1 1 3 3 2.5 2.5 0 1 1 3 3L10 20a2.5 2.5 0 1 1-3-3z"/>'),
  child: I('<circle cx="12" cy="6" r="3"/><path d="M8 21v-6l-2-3 3-2h6l3 2-2 3v6M10 21v-4h4v4"/>'),
  stomach: I('<path d="M9 3v4c0 2-3 3-3 7a6 6 0 0 0 6 6h2a5 5 0 0 0 5-5c0-3-3-3.5-5-3.5s-3-1.5-3-3.5V3"/>'),
  joint: I('<path d="M8 3v6a4 4 0 0 0 8 0V3"/><path d="M8 21v-5a4 4 0 0 1 8 0v5"/>'),
  brain: I('<path d="M12 5a3 3 0 0 0-5.6 1.5A3 3 0 0 0 5 12a3 3 0 0 0 2 5 3 3 0 0 0 5 1.5V5z"/><path d="M12 5a3 3 0 0 1 5.6 1.5A3 3 0 0 1 19 12a3 3 0 0 1-2 5 3 3 0 0 1-5 1.5"/>'),
  pulse: I('<path d="M3 12h4l2-6 4 12 2-6h6"/>'),
  flask: I('<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M7.5 15h9"/>'),
  heart: I('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M8 11h2l1-2 2 4 1-2h2"/>'),
};
const LOGO = (l, to = "site") => `<a class="logo" href="${href(l, to)}" aria-label="MEDICANA"><img src="${IMG}/logo.png" width="554" height="91" alt="MEDICANA"></a>`;
const MOTION = ["rise", "pop", "slide", "rise"];
const avatar = (d, l) => (d.photo ? `<img src="${IMG}/dr-${d.id}.webp" width="480" height="600" alt="${esc(d[l][0])}" loading="lazy">` : `<span class="av" aria-hidden="true">${d.init[l === "ru" ? 0 : 1]}</span>`);
const priceOf = (id) => (id === "us" ? PRICE.us : id === "lab" ? PRICE.lab : PRICE.visit);

function head(l, title, desc) {
  return `<!doctype html>
<html lang="${l}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="theme-color" content="#012e5e">
<link rel="icon" href="${IMG}/mark.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">`;
}

const langLinks = (l, p) => `<div class="langs">${LANGS.map((x) => `<a href="${href(x, p)}" hreflang="${x}" lang="${x}"${x === l ? ' aria-current="true"' : ""}>${x === "ru" ? "RU" : "UZ"}</a>`).join("")}</div>`;
const termsLine = (l, t) => `${t("Макет DevUz Studio. Пользуясь макетом, вы принимаете", "DevUz Studio maketi. Maketdan foydalanib, siz")} <a href="${TERMS(l)}" target="_blank" rel="noopener">${t("условия макета", "maket shartlarini qabul qilasiz")}</a>.`;

/* ── Сайт клиники ─────────────────────────────────────────────────── */
function header(l, t) {
  const nav = [["dirs", t("Направления", "Yo‘nalishlar")], ["team", t("Врачи", "Shifokorlar")], ["ward", t("Стационар", "Statsionar")], ["faq", t("Вопросы", "Savollar")], ["visit", t("Контакты", "Kontaktlar")]];
  return `<header class="top"><div class="mbar"><a href="${href(l)}">${ICON.back}<span>${t("Макет для MEDICANA", "MEDICANA uchun maket")}</span></a><a href="${href(l, "panel")}">${ICON.panel}<span>${t("Панель клиники", "Klinika paneli")}</span>${ICON.arrow}</a></div><div class="top-in glass">
${LOGO(l)}
<nav class="nav" aria-label="${t("Разделы", "Bo‘limlar")}">${nav.map(([id, n]) => `<a href="#${id}">${n}</a>`).join("")}</nav>
<button type="button" class="mine" id="mine">${ICON.doc}<span>${t("Моя запись", "Mening yozuvim")}</span><i></i></button>
${langLinks(l, "site")}
<a class="btn btn-l btn-s tel" href="tel:${CLINIC.tel}">${ICON.phone}<span>${CLINIC.phone}</span></a>
<button type="button" class="btn btn-a btn-s" data-book>${t("Записаться", "Yozilish")}</button>
</div></header>`;
}

function hero(l, t) {
  return `<section class="hero" id="top" aria-label="MEDICANA">
<div class="wrap hero-in">
<div>
<p class="kick rise"><i></i>${esc(CLINIC.kind[l])}</p>
<h1>${words(t("Запись к врачу <em>и оплата приёма</em> онлайн", "Shifokorga yozilish <em>va qabul uchun to‘lov</em> onlayn"))}</h1>
<p class="hsub rise">${esc(CLINIC.about[l])} ${t("Выберите направление, врача и время, оплатите приём через Click, Payme, Uzum или картой: администратор подтвердит запись, статус будет виден здесь же.", "Yo‘nalish, shifokor va vaqtni tanlang, qabul uchun Click, Payme, Uzum yoki karta orqali to‘lang: administrator yozuvni tasdiqlaydi, holati shu yerda ko‘rinadi.")}</p>
<div class="hero-act rise"><button type="button" class="btn btn-a" data-book>${ICON.cal}<span>${t("Записаться к врачу", "Shifokorga yozilish")}</span></button><a class="btn btn-l" href="tel:${CLINIC.tel}">${ICON.phone}<span>${t("Позвонить", "Qo‘ng‘iroq")}</span></a></div>
<ul class="hfacts rise"><li>${ICON.pin}<span>${esc(CLINIC.addr[l])}</span></li><li>${ICON.phone}<span>${CLINIC.phone} · ${CLINIC.phone2}</span></li></ul>
</div>
<div class="hero-ph"><div class="ph" data-par="0.1"><picture><source media="(max-width: 899px)" srcset="${IMG}/k2-9.webp"><img src="${IMG}/k2-16.webp" width="1600" height="900" alt="${t("Ресепшен MEDICANA со знаком клиники, иллюстрация", "MEDICANA qabulxonasi klinika belgisi bilan, illyustratsiya")}" fetchpriority="high"></picture></div>
<div class="slots glass" data-par="-0.05"><h3><i></i>${t("Ближайшие окна", "Eng yaqin bo‘sh vaqtlar")}</h3><ul id="slots"></ul><p class="demo">${t("Демо-расписание: клиника ведёт своё в панели", "Demo jadval: klinika o‘zinikini panelda yuritadi")}</p></div></div>
</div></section>`;
}

function velo(l) {
  const a = DIRS.map((d) => d[l][0]);
  return `<div class="velo" aria-hidden="true"><div class="row">${[0, 1].map(() => a.map((s) => `<span>${esc(s)}</span>`).join("")).join("")}</div></div>`;
}

function dirs(l, t) {
  const cnt = (id) => DOCTORS.filter((d) => d.dirs.includes(id)).length;
  return `<section class="sec" id="dirs"><div class="wrap">
<p class="kick rise"><i></i>${t("13 направлений", "13 yo‘nalish")}</p>
<h2 class="h2 rise">${t("Куда <b>записаться</b>", "Qayerga <b>yozilish</b>")}</h2>
<p class="lead rise">${t("Направления, как в меню клиники. Нажмите на любое: запись откроется уже с ним.", "Yo‘nalishlar klinika menyusidagidek. Istalganini bosing: yozilish shu yo‘nalish bilan ochiladi.")}</p>
<div class="dirs">${DIRS.map((d, i) => `<article class="dir ${MOTION[i % 4]}" style="transition-delay:${(i % 4) * 60}ms"><span class="di">${ICON[d.icon]}</span><h3>${esc(d[l][0])}</h3><p>${esc(d[l][1])}</p>${cnt(d.id) ? `<span class="dn">${t("Врачей на сайте", "Saytdagi shifokorlar")}: ${cnt(d.id)}</span>` : ""}<button type="button" data-book-dir="${d.id}">${t("Записаться", "Yozilish")}${ICON.arrow}</button></article>`).join("")}</div>
</div></section>`;
}

function book(l, t) {
  const st = [t("Направление", "Yo‘nalish"), t("Врач", "Shifokor"), t("Время", "Vaqt"), t("Данные", "Ma’lumotlar"), t("Оплата", "To‘lov")];
  return `<section class="sec soft" id="book"><div class="wrap">
<p class="kick rise"><i></i>${t("Запись и оплата", "Yozilish va to‘lov")}</p>
<h2 class="h2 rise">${t("Пять шагов, <b>без звонка</b>", "Besh qadam, <b>qo‘ng‘iroqsiz</b>")}</h2>
<div class="book">
<div class="bk" id="bk">
<ol class="steps" aria-hidden="true">${st.map(() => "<li></li>").join("")}</ol>
<div class="bk-h"><h3 id="bk-t">${st[0]}</h3><small id="bk-n">1 / 5</small></div>
<div class="pane on" data-step="0"><div class="opts" id="o-dir"></div></div>
<div class="pane" data-step="1"><div class="docs" id="o-doc"></div></div>
<div class="pane" data-step="2"><div class="days" id="o-day"></div><div class="times" id="o-time"></div></div>
<div class="pane" data-step="3"><form id="o-me" novalidate>
<div class="fld"><label for="f-name">${t("Имя и фамилия", "Ism va familiya")}</label><input id="f-name" autocomplete="name" required><span class="err" id="e-name"></span></div>
<div class="fld"><label for="f-tel">${t("Телефон", "Telefon")}</label><input id="f-tel" type="tel" inputmode="tel" autocomplete="tel" placeholder="+998 __ ___ __ __" required><span class="err" id="e-tel"></span></div>
<div class="fld"><label for="f-note">${t("Что беспокоит (необязательно)", "Nima bezovta qilyapti (ixtiyoriy)")}</label><input id="f-note" autocomplete="off"></div>
</form></div>
<div class="pane" data-step="4"><div class="payw" id="o-pay"></div><p class="note" id="pay-note"></p></div>
<div class="bk-nav"><button type="button" class="btn btn-l btn-s" id="bk-back" disabled>${ICON.back}<span>${t("Назад", "Orqaga")}</span></button><button type="button" class="btn btn-a" id="bk-next" disabled><span id="bk-go">${t("Дальше", "Keyingi")}</span>${ICON.arrow}</button></div>
</div>
<aside class="sumb" aria-live="polite"><h3>${t("Ваша запись", "Sizning yozuvingiz")}</h3>
<dl><div><dt>${t("Направление", "Yo‘nalish")}</dt><dd id="s-dir">·</dd></div><div><dt>${t("Врач", "Shifokor")}</dt><dd id="s-doc">·</dd></div><div><dt>${t("День и время", "Kun va vaqt")}</dt><dd id="s-time">·</dd></div></dl>
<div class="px"><small>${t("Приём", "Qabul")}</small><b id="s-px">·</b></div>
<p class="demo">${t("Цены клиника не публикует: здесь пример по рынку Ташкента, свои цены клиника ставит в панели.", "Klinika narxlarni e’lon qilmaydi: bu yerda Toshkent bozori bo‘yicha misol, klinika o‘z narxlarini panelda belgilaydi.")}</p>
</aside>
</div></div></section>`;
}

function team(l, t) {
  const used = DIRS.filter((d) => DOCTORS.some((x) => x.dirs.includes(d.id)));
  return `<section class="sec" id="team"><div class="wrap">
<p class="kick rise"><i></i>${t("Врачи", "Shifokorlar")}</p>
<h2 class="h2 rise">${t("Специалисты <b>высокой квалификации</b>", "Oliy <b>toifali</b> mutaxassislar")}</h2>
<p class="lead rise">${t("Звания и стаж как на сайте клиники.", "Unvon va staj klinika saytidagidek.")}</p>
<div class="flt" role="group" aria-label="${t("Фильтр по направлению", "Yo‘nalish bo‘yicha filtr")}"><button type="button" data-flt="" aria-pressed="true">${t("Все", "Hammasi")}</button>${used.map((d) => `<button type="button" data-flt="${d.id}" aria-pressed="false">${esc(d[l][0])}</button>`).join("")}</div>
<div class="team">${DOCTORS.map((d) => `<article class="dr" data-dirs="${d.dirs.join(" ")}"><div class="dp">${avatar(d, l)}</div><div class="dt"><h3>${esc(d[l][0])}</h3><p>${esc(d[l][1])}</p><button type="button" class="btn btn-l btn-s" data-book-doc="${d.id}">${t("Записаться", "Yozilish")}</button></div></article>`).join("")}</div>
</div></section>`;
}

function ward(l, t) {
  const w = WARD[l];
  return `<section class="sec dark" id="ward"><div class="wrap ward">
<div><p class="kick rise"><i></i>${t("Стационар", "Statsionar")}</p>
<h2 class="h2 rise">${esc(w.t)}</h2>
<p class="lead rise">${esc(w.d)}</p>
<ul class="wl rise">${w.list.map((x) => `<li>${ICON.check}<span>${esc(x)}</span></li>`).join("")}</ul>
<div class="add-block" data-addon="ward" data-tag="${t("доп", "qo‘shimcha")}"><div class="beds" id="beds" aria-label="${t("Места стационара, демо", "Statsionar o‘rinlari, demo")}"></div><p class="demo" style="color:rgb(255 255 255/.7)" id="beds-t"></p>
<div class="wardf"><button type="button" class="btn btn-w btn-s" data-ward="1">${ICON.bed}<span>${t("Одноместный люкс", "Bir o‘rinli lyuks")}</span></button><button type="button" class="btn btn-w btn-s" data-ward="2">${ICON.bed}<span>${t("Двухместный люкс", "Ikki o‘rinli lyuks")}</span></button></div></div>
</div>
<figure class="pop"><picture><source media="(max-width: 899px)" srcset="${IMG}/k3-9.webp"><img src="${IMG}/k3-16.webp" width="1600" height="900" alt="${t("Люкс стационара, иллюстрация", "Statsionar lyuksi, illyustratsiya")}" loading="lazy"></picture><figcaption>${t("Иллюстрация по описанию клиники", "Klinika tavsifi bo‘yicha illyustratsiya")}</figcaption></figure>
</div></section>`;
}

function why(l, t) {
  const nums = [[DIRS.length, t("направлений", "yo‘nalish")], [DOCTORS.length, t("врачей на сайте клиники", "klinika saytidagi shifokor")], [WARD.beds, t("мест в стационаре", "statsionar o‘rni")], [40, t("лет стажа у профессора Тиллашайхова", "yil: professor Tillashayxovning staji")]];
  const flow = [
    [t("Запись", "Yozilish"), t("Направление, врач и время на сайте, без звонка", "Saytda yo‘nalish, shifokor va vaqt, qo‘ng‘iroqsiz")],
    [t("Подтверждение", "Tasdiq"), t("Администратор подтверждает время, статус в «Моей записи»", "Administrator vaqtni tasdiqlaydi, holat «Mening yozuvim»da")],
    [t("Оплата", "To‘lov"), t("Click, Payme, Uzum, картой или в клинике в день приёма", "Click, Payme, Uzum, karta yoki qabul kuni klinikada")],
    [t("Приём", "Qabul"), t("Приходите ко времени: вас уже ждут", "Vaqtida keling: sizni allaqachon kutishmoqda")],
  ];
  return `<section class="sec" id="why"><div class="wrap">
<p class="kick rise"><i></i>${t("Почему MEDICANA", "Nega MEDICANA")}</p>
<h2 class="h2 rise">${t("Многопрофильный центр <b>со стационаром</b>", "<b>Statsionarli</b> ko‘p tarmoqli markaz")}</h2>
<div class="nums">${nums.map(([n, s], i) => `<div class="num ${MOTION[i]}"><b data-count="${n}">${n}</b><span>${s}</span></div>`).join("")}</div>
<ol class="flow">${flow.map(([b, s]) => `<li class="rise"><b>${b}</b><span>${s}</span></li>`).join("")}</ol>
</div></section>`;
}

function addonBlocks(l, t) {
  const tag = t("доп", "qo‘shimcha");
  const res = [[t("Общий анализ крови", "Umumiy qon tahlili"), t("Лаборатория · готов", "Laboratoriya · tayyor")], [t("УЗИ почек", "Buyrak UZI"), t("Заключение врача", "Shifokor xulosasi")], [t("Приём уролога", "Urolog qabuli"), t("Рекомендации", "Tavsiyalar")]];
  const pages = DIRS.slice(0, 8).map((d) => [d[l][0], `medicana.uz/${l}/${d.id}`]);
  return {
    fly: `<section class="sec add-block" data-addon="fly" data-tag="${tag}"><div class="wrap ward" style="align-items:center"><div><p class="kick rise"><i></i>${t("Пролёт", "Parvoz")}</p><h2 class="h2 rise">${t("Клиника <b>до визита</b>", "Klinika <b>tashrifdan oldin</b>")}</h2><p class="lead rise">${t("Пациент пролетает от вывески MEDICANA через ресепшен в люкс стационара и попадает прямо в запись.", "Bemor MEDICANA peshtoqidan qabulxona orqali statsionar lyuksiga uchib o‘tadi va to‘g‘ri yozilishga tushadi.")}</p><div class="hero-act rise"><a class="btn btn-a" href="${href(l)}#fly">${ICON.fly}<span>${t("Смотреть пролёт", "Parvozni ko‘rish")}</span></a></div></div><figure class="pop" style="margin:0;border-radius:28px;overflow:hidden"><img src="${IMG}/k1-16.webp" width="1600" height="900" alt="${t("Вывеска MEDICANA над входом, иллюстрация", "Kirish ustidagi MEDICANA peshtog‘i, illyustratsiya")}" loading="lazy"></figure></div></section>`,
    cabinet: `<section class="sec soft add-block" data-addon="cabinet" data-tag="${tag}" id="cab"><div class="wrap cab"><div><p class="kick rise"><i></i>${t("Кабинет пациента", "Bemor kabineti")}</p><h2 class="h2 rise">${t("Анализы <b>в телефоне</b>", "Tahlillar <b>telefonda</b>")}</h2><p class="lead rise">${t("Вход по номеру и коду из SMS. Результаты лаборатории и УЗИ, заключения и история визитов: не нужно ехать за бумагой.", "Raqam va SMS kod orqali kirish. Laboratoriya va UZI natijalari, xulosalar va tashriflar tarixi: qog‘oz uchun borish shart emas.")}</p></div>
<div class="phone pop"><div class="scr"><h4>${t("Мои результаты", "Mening natijalarim")}</h4>${res.map(([a, b]) => `<div class="res">${ICON.doc}<span><b>${a}</b>${b}</span><span class="st paid">PDF</span></div>`).join("")}<p class="demo">${t("Демо-данные", "Demo ma’lumotlar")}</p></div></div></div></section>`,
    remind: `<section class="sec add-block" data-addon="remind" data-tag="${tag}"><div class="wrap cab"><div><p class="kick rise"><i></i>${t("Напоминания", "Eslatmalar")}</p><h2 class="h2 rise">${t("Пациент <b>не забудет</b>", "Bemor <b>unutmaydi</b>")}</h2><p class="lead rise">${t("За день и за два часа до приёма в Telegram или SMS приходит время, врач и карта. «Не смогу» освобождает окно в расписании.", "Qabuldan bir kun va ikki soat oldin Telegram yoki SMS orqali vaqt, shifokor va xarita keladi. «Kela olmayman» jadvaldagi oynani bo‘shatadi.")}</p></div>
<div class="phone pop"><div class="scr chatm"><div class="bub">${t("Напоминаем: завтра приём у уролога. Ташкент, Яшнабадский район, 6-й проезд Ависозлар.", "Eslatamiz: ertaga urolog qabuli. Toshkent, Yashnobod tumani, Avisozlar 6-tor ko‘chasi.")}</div><div class="bub me">${t("Буду", "Kelaman")}</div><div class="bub">${t("Спасибо, ждём вас.", "Rahmat, sizni kutamiz.")}</div><p class="demo">${t("Демо-переписка", "Demo yozishma")}</p></div></div></div></section>`,
    admin: `<section class="sec soft add-block" data-addon="admin" data-tag="${tag}"><div class="wrap"><p class="kick rise"><i></i>${t("Панель клиники", "Klinika paneli")}</p><h2 class="h2 rise">${t("Запись сразу <b>у администратора</b>", "Yozuv darhol <b>administratorda</b>")}</h2><p class="lead rise">${t("Запись с сайта приходит в панель первой строкой, администратор подтверждает время, пациент видит статус в «Моей записи». Попробуйте: запишитесь и откройте панель.", "Saytdan yozuv panelga birinchi qatorda keladi, administrator vaqtni tasdiqlaydi, bemor holatni «Mening yozuvim»da ko‘radi. Sinab ko‘ring: yoziling va panelni oching.")}</p><div class="hero-act rise"><a class="btn btn-a" href="${href(l, "panel")}">${ICON.panel}<span>${t("Открыть панель", "Panelni ochish")}</span></a></div></div></section>`,
    pages: `<section class="sec add-block" data-addon="pages" data-tag="${tag}"><div class="wrap"><p class="kick rise"><i></i>${t("Страницы под поиск", "Qidiruv uchun sahifalar")}</p><h2 class="h2 rise">${t("Каждое направление <b>находится в Google</b>", "Har bir yo‘nalish <b>Googleda topiladi</b>")}</h2><div class="pg">${pages.map(([a, b]) => `<a href="#dirs"><b>${esc(a)}</b><small>${b}</small></a>`).join("")}</div></div></section>`,
  };
}

function faq(l, t) {
  return `<section class="sec soft" id="faq"><div class="wrap">
<p class="kick rise"><i></i>${t("Вопросы", "Savollar")}</p>
<h2 class="h2 rise">${t("Коротко <b>о главном</b>", "Asosiysi <b>qisqacha</b>")}</h2>
<div class="faq">${FAQ.map((q) => `<details class="rise"><summary>${esc(q[l][0])}</summary><p>${esc(q[l][1])}</p></details>`).join("")}</div>
</div></section>`;
}

function visit(l, t) {
  const grid = `<svg class="grid" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true"><g stroke="currentColor" stroke-width="10" fill="none"><path d="M-10 80 410 120M60-10 120 310M-10 220 410 190M260-10 300 310"/></g><g stroke="currentColor" stroke-width="3" fill="none"><path d="M-10 150h420M190-10v320M330-10 360 310"/></g></svg>`;
  return `<section class="sec" id="visit"><div class="wrap">
<p class="kick rise"><i></i>${t("Контакты", "Kontaktlar")}</p>
<h2 class="h2 rise">${t("Как <b>нас найти</b>", "Bizni qanday <b>topish mumkin</b>")}</h2>
<div class="vis">
<div class="card rise">
<div class="row">${ICON.pin}<span>${esc(CLINIC.addr[l])}</span></div>
<div class="row">${ICON.phone}<span><a href="tel:${CLINIC.tel}">${CLINIC.phone}</a><br><a href="tel:${CLINIC.tel2}">${CLINIC.phone2}</a></span></div>
<div class="row">${ICON.mail}<span><a href="mailto:${CLINIC.mail}">${CLINIC.mail}</a></span></div>
<div class="row">${ICON.clock}<span>${esc(CLINIC.hours[l])}</span></div>
<div class="hero-act" style="margin-top:8px"><button type="button" class="btn btn-a" data-book>${ICON.cal}<span>${t("Записаться", "Yozilish")}</span></button><a class="btn btn-l" href="tel:${CLINIC.tel}">${ICON.phone}<span>${t("Позвонить", "Qo‘ng‘iroq")}</span></a></div>
</div>
<div class="mapc pop">${grid}<div class="pinm"><i></i><b>MEDICANA</b></div><a class="btn btn-w btn-s" href="${CLINIC.map}" target="_blank" rel="noopener">${ICON.pin}<span>${t("Открыть в Яндекс Картах", "Yandex Xaritada ochish")}</span></a></div>
</div>
</div></section>`;
}

function footer(l, t) {
  return `<footer class="foot"><div class="wrap"><div class="fgrid">
<div>${LOGO(l)}<p>${esc(CLINIC.kind[l])}. ${esc(CLINIC.addr[l])}</p><a class="ftel" href="tel:${CLINIC.tel}">${CLINIC.phone}</a></div>
<div><h4>${t("Направления", "Yo‘nalishlar")}</h4>${DIRS.slice(0, 5).map((d) => `<a href="#dirs">${esc(d[l][0])}</a>`).join("")}</div>
<div><h4>${t("Клиника", "Klinika")}</h4><a href="#team">${t("Врачи", "Shifokorlar")}</a><a href="#ward">${t("Стационар", "Statsionar")}</a><a href="#faq">${t("Вопросы", "Savollar")}</a><a href="#visit">${t("Контакты", "Kontaktlar")}</a></div>
<div><h4>${t("Связь", "Aloqa")}</h4><a href="tel:${CLINIC.tel2}">${CLINIC.phone2}</a><a href="mailto:${CLINIC.mail}">${CLINIC.mail}</a></div>
</div>
<div class="sm"><span>© 2026 MEDICANA</span><span>${termsLine(l, t)}</span></div>
</div></footer>`;
}

function siteData(l, t) {
  return {
    l,
    img: IMG,
    dirs: DIRS.map((d) => ({ id: d.id, n: d[l][0], icon: d.icon, p: priceOf(d.id) })),
    docs: DOCTORS.map((d) => ({ id: d.id, n: d[l][0], t: d[l][1], photo: d.photo, init: d.photo ? "" : d.init[l === "ru" ? 0 : 1], dirs: d.dirs })),
    icons: Object.fromEntries(DIRS.map((d) => [d.icon, ICON[d.icon]])),
    lock: ICON.lock,
    check: ICON.check,
    beds: WARD.beds,
    wd: l === "ru" ? ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"] : ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"],
    mon: l === "ru" ? ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"] : ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"],
    t: {
      steps: [t("Направление", "Yo‘nalish"), t("Врач", "Shifokor"), t("День и время", "Kun va vaqt"), t("Ваши данные", "Ma’lumotlaringiz"), t("Оплата", "To‘lov")],
      next: t("Дальше", "Keyingi"), confirm: t("Записаться", "Yozilish"), payN: t("Оплатить", "To‘lash"),
      any: t("Любой врач направления", "Yo‘nalishning istalgan shifokori"), anyS: t("Администратор подберёт свободного", "Administrator bo‘sh shifokorni tanlaydi"),
      free: t("свободно", "bo‘sh"), sum: t("сум", "so‘m"), today: t("сегодня", "bugun"), tomorrow: t("завтра", "ertaga"),
      noTime: t("Выберите день и время", "Kun va vaqtni tanlang"), noDoc: t("У направления пока нет врача на сайте: администратор подберёт специалиста.", "Yo‘nalishda hali saytda shifokor yo‘q: administrator mutaxassisni tanlaydi."),
      eName: t("Напишите имя", "Ismni yozing"), eTel: t("Номер вида +998 90 123 45 67", "Raqam ko‘rinishi +998 90 123 45 67"),
      pay: [["click", "Click", t("Оплата в приложении Click", "Click ilovasida to‘lov")], ["payme", "Payme", t("Оплата в приложении Payme", "Payme ilovasida to‘lov")], ["uzum", "Uzum", t("Uzum Bank, рассрочка по Uzum Nasiya", "Uzum Bank, Uzum Nasiya orqali bo‘lib to‘lash")], ["card", "Uzcard · Humo", t("Картой, Visa и Mastercard тоже", "Karta bilan, Visa va Mastercard ham")]],
      clinic: t("Оплатить в клинике", "Klinikada to‘lash"), clinicS: t("Наличными или картой в день приёма", "Qabul kuni naqd yoki karta bilan"),
      payNote: t("Оплата демо: деньги не списываются. Чек и статус оплаты увидит и клиника в панели.", "To‘lov demo: pul yechilmaydi. Chek va to‘lov holatini klinika ham panelda ko‘radi."),
      payOff: t("Онлайн-оплата выключена в конструкторе: пациент платит в клинике.", "Onlayn to‘lov konstruktorda o‘chirilgan: bemor klinikada to‘laydi."),
      cardT: t("Данные карты", "Karta ma’lumotlari"), cardN: t("Номер карты", "Karta raqami"), cardE: t("Срок", "Muddat"),
      codeT: t("Код из SMS", "SMS kod"), codeS: t("Отправили на номер", "Raqamga yubordik"), codeDemo: t("Демо-код", "Demo kod"), codeBad: t("Код не подошёл", "Kod mos kelmadi"),
      appT: t("Подтвердите в приложении", "Ilovada tasdiqlang"), appS: t("Откройте уведомление и введите код подтверждения", "Bildirishnomani oching va tasdiqlash kodini kiriting"),
      paid: t("Оплачено", "To‘landi"), booked: t("Вы записаны", "Siz yozildingiz"), wait: t("Администратор подтвердит время, статус будет в «Моей записи».", "Administrator vaqtni tasdiqlaydi, holat «Mening yozuvim»da bo‘ladi."),
      receipt: t("Чек", "Chek"), rDoc: t("Врач", "Shifokor"), rTime: t("Время", "Vaqt"), rSum: t("Сумма", "Summa"), rWay: t("Способ", "Usul"), rNo: t("Номер", "Raqam"),
      my: t("Моя запись", "Mening yozuvim"), myEmpty: t("Записей пока нет. Запишитесь: статус появится здесь.", "Hozircha yozuv yo‘q. Yoziling: holat shu yerda paydo bo‘ladi."), cancel: t("Отменить", "Bekor qilish"), cancelled: t("Запись отменена", "Yozuv bekor qilindi"),
      st: { new: t("Ждёт подтверждения", "Tasdiq kutilmoqda"), ok: t("Подтверждена", "Tasdiqlandi"), paid: t("Оплачена", "To‘langan"), came: t("Приём состоялся", "Qabul bo‘ldi"), off: t("Отменена", "Bekor qilingan") },
      done: t("Готово", "Tayyor"), close: t("Закрыть", "Yopish"), toBook: t("Запись открыта", "Yozilish ochildi"),
      ward: t("Заявка на стационар отправлена в панель", "Statsionar arizasi panelga yuborildi"), bedsT: t("Свободно мест: {n} из {m} · демо", "Bo‘sh o‘rinlar: {n} / {m} · demo"),
      slotsEmpty: t("Окна обновляются", "Bo‘sh vaqtlar yangilanmoqda"),
    },
  };
}

function sitePage(l) {
  const t = T(l);
  const A = addonBlocks(l, t);
  const title = t("MEDICANA · многопрофильный медицинский центр в Ташкенте, запись к врачу онлайн", "MEDICANA · Toshkentdagi ko‘p tarmoqli tibbiyot markazi, shifokorga onlayn yozilish");
  const desc = t("13 направлений, врачи высшей категории, стационар на 20 мест. Запись к врачу и оплата приёма онлайн: Click, Payme, Uzum, карта. Яшнабадский район, +998 90 914 72 01.", "13 yo‘nalish, oliy toifali shifokorlar, 20 o‘rinli statsionar. Shifokorga yozilish va qabul uchun onlayn to‘lov: Click, Payme, Uzum, karta. Yashnobod tumani, +998 90 914 72 01.");
  return `${head(l, title, desc)}
<style>${CSS}</style>
</head>
<body>
<a class="vh" href="#book">${t("К записи", "Yozilishga")}</a>
${header(l, t)}
<main>
${hero(l, t)}
${velo(l)}
${dirs(l, t)}
${book(l, t)}
${team(l, t)}
${A.fly}
${ward(l, t)}
${why(l, t)}
${A.cabinet}
${A.remind}
${A.admin}
${A.pages}
${faq(l, t)}
${visit(l, t)}
</main>
${footer(l, t)}
<a class="cfgb glass" href="${href(l)}#offer">${t("Конструктор", "Konstruktor")}</a>
<div class="dock glass" id="dock"><button type="button" class="btn btn-a" data-book>${ICON.cal}<span>${t("Записаться", "Yozilish")}</span></button><a class="btn btn-l" href="tel:${CLINIC.tel}">${ICON.phone}<span>${t("Звонок", "Qo‘ng‘iroq")}</span></a></div>
<div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-labelledby="shh"><div class="sh-bg" data-close></div><div class="box"><div class="bh"><b id="shh"></b><button type="button" class="x" data-close aria-label="${t("Закрыть", "Yopish")}">${ICON.close}</button></div><div class="bb" id="shb"></div></div></div>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="md-data">${json(siteData(l, t))}</script>
<script>
${JS}</script>
</body>
</html>`;
}

/* ── Первая страница: пролёт, выбор, конструктор DevUz ─────────────── */
function offer(l, t) {
  return `<section class="sec offer" id="offer"><div class="wrap">
<p class="kick"><i></i>${t("Предложение DevUz Studio", "DevUz Studio taklifi")}</p>
<h2 class="h2">${t("Сайт <b>по этому макету</b>", "Shu maket <b>bo‘yicha sayt</b>")}</h2>
<p class="lead">${t(`48 часов с первого открытия макета: сайт ${usd(BASE.promo)} вместо ${usd(BASE.price)}. Допы включаются тумблером, и их блок на сайте тут же появляется или пропадает.`, `Maket birinchi ochilgandan 48 soat: sayt ${usd(BASE.price)} o‘rniga ${usd(BASE.promo)}. Qo‘shimchalar tugma bilan yoqiladi va ularning bloki saytda darhol paydo bo‘ladi yoki yo‘qoladi.`)}</p>
<div class="cst"><div>
<div class="base"><div class="hd"><b>${esc(BASE[l].t)}</b><span class="pp"><s>${usd(BASE.price)}</s>${usd(BASE.promo)}</span></div><p>${esc(BASE[l].d)}</p></div>
<div class="adds">${ADDONS.map((a) => `<label class="add"><input type="checkbox" data-add="${a.id}" checked><span class="sw" aria-hidden="true"></span><span><b>${esc(a[l].t)}</b>${a.star ? `<span class="star">${t("клиники берут первым", "klinikalar birinchi oladi")}</span>` : ""}<p>${esc(a[l].e)}</p><small>${esc(a[l].who)}</small></span><span class="ap">${usd(a.price)}</span></label>`).join("")}</div>
</div>
<aside class="sum glass" aria-live="polite">
<div class="row"><span>${t("Сайт", "Sayt")}</span><span>${usd(BASE.promo)}</span></div>
<div class="row"><span>${t("Допы", "Qo‘shimchalar")} <span id="addn"></span></span><span id="adds">0 $</span></div>
<div class="tot"><span>${t("Итого", "Jami")}</span><b id="total">${usd(ALL)}</b></div>
<p class="mu small">${t("Цена сайта держится:", "Sayt narxi amal qiladi:")}</p>
<div class="timer" id="timer"><span><b id="th">48</b><small>${t("часов", "soat")}</small></span><span><b id="tm">00</b><small>${t("минут", "daqiqa")}</small></span><span><b id="ts">00</b><small>${t("секунд", "soniya")}</small></span></div>
<div class="ctrl"><button type="button" class="btn btn-l btn-s" id="allon">${t("Всё из макета", "Maketdagi hammasi")}</button><button type="button" class="btn btn-l btn-s" id="alloff">${t("Только сайт", "Faqat sayt")}</button></div>
<button type="button" class="btn btn-l" id="copy">${ICON.copy}<span>${t("Скопировать состав", "Tarkibni nusxalash")}</span></button>
<a class="btn btn-a" href="${DEVUZ}" target="_blank" rel="noopener">${ICON.tg}<span>${t("Обсудить с DevUz Studio", "DevUz Studio bilan muhokama")}</span></a>
</aside></div>
</div></section>`;
}

function landPage(l) {
  const t = T(l);
  const site = [
    t("13 направлений и 13 врачей с сайта клиники, фильтр по направлению", "Klinika saytidagi 13 yo‘nalish va 13 shifokor, yo‘nalish bo‘yicha filtr"),
    t("Запись к врачу в пять шагов: направление, врач, время, данные, оплата", "Besh qadamda yozilish: yo‘nalish, shifokor, vaqt, ma’lumotlar, to‘lov"),
    t("Оплата приёма: Click, Payme, Uzum, картой или в клинике, чек сразу", "Qabul uchun to‘lov: Click, Payme, Uzum, karta yoki klinikada, chek darhol"),
    t("«Моя запись»: статус от администратора виден пациенту", "«Mening yozuvim»: administrator holati bemorga ko‘rinadi"),
    t("Стационар их словами, вопросы, контакты, звонок в одно нажатие", "Statsionar ularning so‘zlari bilan, savollar, kontaktlar, bir bosishda qo‘ng‘iroq"),
  ];
  const pan = [
    t("Запись с сайта первой строкой, подтверждение и отметка оплаты", "Saytdan yozuv birinchi qatorda, tasdiq va to‘lov belgisi"),
    t("Оплаты по способам: Click, Payme, Uzum, карта, касса", "Usullar bo‘yicha to‘lovlar: Click, Payme, Uzum, karta, kassa"),
    t("Расписание врачей и цены приёма, которые сайт берёт сразу", "Shifokorlar jadvali va sayt darhol oladigan qabul narxlari"),
    t("Роли: администратор не видит выручку, история действий", "Rollar: administrator tushumni ko‘rmaydi, harakatlar tarixi"),
  ];
  const li = (a) => `<ul class="feat">${a.map((x) => `<li>${ICON.check}<span>${x}</span></li>`).join("")}</ul>`;
  const steps = [
    t("Откройте сайт и нажмите «Записаться к врачу»: выберите направление, врача и время.", "Saytni oching va «Shifokorga yozilish»ni bosing: yo‘nalish, shifokor va vaqtni tanlang."),
    t("Оплатите через Click, Payme, Uzum или картой: код из SMS в макете показан.", "Click, Payme, Uzum yoki karta orqali to‘lang: SMS kod maketda ko‘rsatilgan."),
    t("Откройте панель и подтвердите запись: сайт покажет это в «Моей записи».", "Panelni oching va yozuvni tasdiqlang: sayt buni «Mening yozuvim»da ko‘rsatadi."),
  ];
  const ch = CHAPTERS.map((c) => ({ at: c.at }));
  const ld = { base: BASE.promo, root: BASE_URL, hours: OFFER_HOURS, img: IMG, n: MEDIA.n, vn: MEDIA.vn, fps: MEDIA.fps, ch, add: ADDONS.map((a) => ({ id: a.id, p: a.price, t: a[l].t })), t: { copied: t("Состав скопирован", "Tarkib nusxalandi"), tot: t("Итого", "Jami") } };
  const pic = (k, alt, lazy = true) => `<picture><source media="(max-width: 899px)" srcset="${IMG}/k${k}-9.webp"><img src="${IMG}/k${k}-16.webp" width="1600" height="900" alt="${alt}"${lazy ? ' loading="lazy"' : ""}></picture>`;
  const alts = [t("Вывеска MEDICANA над входом, иллюстрация", "Kirish ustidagi MEDICANA peshtog‘i, illyustratsiya"), t("Ресепшен со знаком клиники, иллюстрация", "Klinika belgisi bilan qabulxona, illyustratsiya"), t("Люкс стационара, иллюстрация", "Statsionar lyuksi, illyustratsiya"), t("Экран записи в кабинете врача, иллюстрация", "Shifokor xonasidagi yozilish ekrani, illyustratsiya")];
  return `${head(l, t("MEDICANA · макет сайта с записью и оплатой и панель клиники · DevUz Studio", "MEDICANA · yozilish va to‘lovli sayt maketi va klinika paneli · DevUz Studio"), t("Макет для MEDICANA: сайт на русском и узбекском с пролётом, записью к врачу и оплатой приёма, панель клиники. Конструктор цены.", "MEDICANA uchun maket: rus va o‘zbek tillarida parvoz, shifokorga yozilish va qabul to‘lovi bilan sayt, klinika paneli. Narx konstruktori."))}
<link rel="preload" as="image" href="${IMG}/poster-9.webp" media="(max-width: 899px)">
<link rel="preload" as="image" href="${IMG}/poster-16.webp" media="(min-width: 900px)">
<style>${CSS}</style>
</head>
<body class="land">
${dzIntroSolo(l)}
<header class="top on-dark"><div class="top-in glass">
${LOGO(l, "")}
<nav class="nav" aria-label="${t("Разделы", "Bo‘limlar")}"><a href="#choose">${t("Что посмотреть", "Nimani ko‘rish")}</a><a href="#try">${t("Как проверить", "Qanday tekshirish")}</a><a href="#offer">${t("Стоимость", "Narx")}</a></nav>
${langLinks(l, "")}
<a class="btn btn-l btn-s" href="${href(l, "site")}">${t("Сайт", "Sayt")}</a>
<a class="btn btn-a btn-s" aria-label="${t("Панель клиники", "Klinika paneli")}" href="${href(l, "panel")}">${ICON.panel}<span class="hide-s">${t("Панель", "Panel")}</span></a>
</div></header>
<main>
<section class="hs" id="fly" aria-label="${t("Пролёт по MEDICANA", "MEDICANA bo‘ylab parvoz")}"><div class="hs-st">
<picture><source media="(max-width: 899px)" srcset="${IMG}/poster-9.webp"><img class="hs-a" src="${IMG}/poster-16.webp" width="1600" height="900" alt="${alts[0]}" fetchpriority="high"></picture>
<canvas aria-hidden="true"></canvas>
<video muted playsinline preload="none" disablepictureinpicture aria-hidden="true"></video>
<div class="hs-shade" aria-hidden="true"></div>
<div class="hs-ch">${CHAPTERS.map((c, i) => `<div class="cp${i === 0 ? " first" : ""}" data-cp="${i}"><span class="kick"><i></i>${i === 0 ? t("Макет DevUz Studio", "DevUz Studio maketi") : `0${i + 1} / 04`}</span>${i === 0 ? `<h1>${words(esc(c[l][0]) + " <em>" + esc(c[l][1]) + "</em>")}</h1>` : `<p class="cp-h">${esc(c[l][0])} <em>${esc(c[l][1])}</em></p>`}</div>`).join("")}</div>
<div class="hs-end"><a class="btn btn-a" href="#choose">${t("Смотреть макет", "Maketni ko‘rish")}${ICON.arrow}</a><small>${t("Кадры пролёта: иллюстрация с логотипом клиники.", "Parvoz kadrlari: klinika logotipi bilan illyustratsiya.")}</small></div>
<div class="hs-load" id="hs-load" aria-hidden="true"><span id="hs-n">0</span>%<i id="hs-b"></i></div>
<div class="hs-hint" aria-hidden="true"><span>${t("Листайте", "Aylantiring")}</span><i></i></div>
</div></section>
<section class="calm" aria-label="${t("Ключевые кадры пролёта", "Parvozning asosiy kadrlari")}"><div class="wrap">${CHAPTERS.map((c, i) => `<figure>${pic(i + 1, alts[i], i > 0)}<figcaption>${esc(c[l][0])} ${esc(c[l][1])}</figcaption></figure>`).join("")}</div></section>
<section class="sec" id="choose"><div class="wrap">
<p class="kick rise"><i></i>${t("Сайт и панель на ваших данных", "Ma’lumotlaringiz asosida sayt va panel")}</p>
<h2 class="h2 rise">${t("Что посмотреть <b>первым</b>", "Avval <b>nimani ko‘rish</b>")}</h2>
<p class="lead rise">${t("Работающий макет на ваших направлениях, врачах и словах с medicana.uz. Сайт, каким его видит пациент, или панель, где администратор ведёт записи и оплаты.", "medicana.uz dagi yo‘nalishlaringiz, shifokorlaringiz va so‘zlaringiz asosida ishlaydigan maket. Bemor ko‘radigan sayt yoki administrator yozuvlar va to‘lovlarni yuritadigan panel.")}</p>
<div class="choices">
<a class="choice rise" href="${href(l, "site")}"><span class="ch-k">${t("Для пациентов", "Bemorlar uchun")}</span><b>${t("Сайт", "Sayt")}</b>
<span class="ch-pic"><img src="${IMG}/k2-16.webp" width="1600" height="900" alt="${alts[1]}" loading="lazy"></span>
${li(site)}<span class="btn btn-l">${t("Открыть сайт", "Saytni ochish")}${ICON.arrow}</span></a>
<a class="choice rise" href="${href(l, "panel")}"><span class="ch-k">${t("Для вас и команды", "Siz va jamoa uchun")}</span><b>${t("Панель клиники", "Klinika paneli")}</b>
<span class="ch-pic"><span class="browser"><span class="bh"><i></i><i></i><i></i></span><span class="bb"><span class="kpi"><small>${t("Записи, неделя · демо", "Yozuvlar, hafta · demo")}</small><b>64</b></span><span class="kpi"><small>${t("Оплачено онлайн", "Onlayn to‘langan")}</small><b>41</b></span><span class="kpi wide"><small>${t("Записи по дням · демо", "Kunlar bo‘yicha yozuvlar · demo")}</small><span class="spark" id="lspark"></span></span></span></span></span>
${li(pan)}<span class="btn btn-a">${t("Открыть панель", "Panelni ochish")}${ICON.arrow}</span></a>
</div>
</div></section>
<section class="sec soft" id="try"><div class="wrap">
<p class="kick rise"><i></i>${t("Как проверить за минуту", "Bir daqiqada qanday tekshirish")}</p>
<h2 class="h2 rise">${t("Сайт и панель <b>связаны</b>", "Sayt va panel <b>bog‘langan</b>")}</h2>
<ol class="ol">${steps.map((s) => `<li class="rise">${s}</li>`).join("")}</ol>
<div class="hero-act rise"><a class="btn btn-a" href="${href(l, "site")}#book">${t("Начать с записи", "Yozilishdan boshlash")}${ICON.arrow}</a></div>
</div></section>
${offer(l, t)}
</main>
<footer class="foot"><div class="wrap"><div class="fgrid">
<div>${LOGO(l, "")}<p>${t("Направления, врачи, слова и контакты: сайт medicana.uz. Фото врачей: их сайт. Записи, оплаты и цифры в панели: демо. Кадры пролёта: Higgsfield, с логотипом клиники.", "Yo‘nalishlar, shifokorlar, so‘zlar va kontaktlar: medicana.uz sayti. Shifokorlar surati: ularning sayti. Paneldagi yozuvlar, to‘lovlar va raqamlar: demo. Parvoz kadrlari: Higgsfield, klinika logotipi bilan.")}</p></div>
<div><h4>${t("Макет", "Maket")}</h4><a href="${href(l, "site")}">${t("Сайт", "Sayt")}</a><a href="${href(l, "panel")}">${t("Панель", "Panel")}</a><a href="#offer">${t("Стоимость", "Narx")}</a></div>
<div><h4>DevUz Studio</h4><a href="https://devuz.studio" target="_blank" rel="noopener">devuz.studio</a><a href="${DEVUZ}" target="_blank" rel="noopener">Telegram</a></div>
<div><h4>MEDICANA</h4><a href="tel:${CLINIC.tel}">${CLINIC.phone}</a><a href="mailto:${CLINIC.mail}">${CLINIC.mail}</a></div>
</div>
<div class="sm"><span>${termsLine(l, t)}</span></div>
</div></footer>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="md-land">${json(ld)}</script>
<script>
${LAND_JS}</script>
</body>
</html>`;
}

/* ── Панель (эталон Greenwell, вид Glassy V2 светлый) ── */
function panelData(l, t) {
  const pats = l === "ru"
    ? ["Дилноза [[t:0]]ова", "Тимур Рахимов", "Севара [[t:1]]", "Бахтиёр Юсупов", "Нигора Каримова", "Азиз Турсунов", "Гульнора Ахмедова", "Шерзод Ганиев", "Малика Исмоилова", "Рустам Хасанов", "Камола Назарова", "Отабек Саидов"]
    : ["Dilnoza [[t:0]]ova", "Timur Rahimov", "Sevara [[t:1]]", "Baxtiyor Yusupov", "Nigora Karimova", "Aziz Tursunov", "Gulnora Ahmedova", "Sherzod Ganiyev", "Malika Ismoilova", "Rustam Hasanov", "Kamola Nazarova", "Otabek Saidov"];
  return {
    l,
    img: IMG,
    site: href(l, "site"),
    dirs: DIRS.map((d) => ({ id: d.id, n: d[l][0], p: priceOf(d.id) })),
    docs: DOCTORS.map((d) => ({ id: d.id, n: d[l][0], photo: d.photo, init: d.photo ? "" : d.init[l === "ru" ? 0 : 1], dirs: d.dirs })),
    pats,
    beds: WARD.beds,
    wd: l === "ru" ? ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"] : ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"],
    t: {
      nav: [["sum", t("Сводка", "Umumiy")], ["rec", t("Записи", "Yozuvlar")], ["pay", t("Оплаты", "To‘lovlar")], ["sch", t("Расписание", "Jadval")], ["price", t("Цены", "Narxlar")], ["ward", t("Стационар", "Statsionar")], ["log", t("История", "Tarix")]],
      roles: [["chief", t("Главный врач", "Bosh shifokor")], ["admin", t("Администратор", "Administrator")]],
      role: t("Роль", "Rol"), demo: t("демо-данные", "demo ma’lumotlar"), toSite: t("На сайт", "Saytga"),
      k: { today: t("Записи сегодня", "Bugungi yozuvlar"), site: t("С сайта, ждут подтверждения", "Saytdan, tasdiq kutmoqda"), paid: t("Оплачено онлайн, неделя", "Onlayn to‘langan, hafta"), rev: t("Выручка, неделя", "Tushum, hafta"), beds: t("Свободно в стационаре", "Statsionarda bo‘sh"), vsw: t("к прошлой неделе", "o‘tgan haftaga") },
      chart: t("Записи по дням", "Kunlar bo‘yicha yozuvlar"), ways: t("Оплаты по способам", "Usullar bo‘yicha to‘lovlar"), load: t("Загрузка врачей сегодня", "Bugun shifokorlar bandligi"), hidden: t("скрыто для роли «Администратор»", "«Administrator» roli uchun yashirin"),
      tabs: [["all", t("Все", "Hammasi")], ["new", t("Новые", "Yangi")], ["ok", t("Подтверждены", "Tasdiqlangan")], ["paid", t("Оплачены", "To‘langan")], ["came", t("Пришли", "Kelgan")], ["off", t("Отмена", "Bekor")]],
      search: t("Поиск по пациенту или врачу", "Bemor yoki shifokor bo‘yicha qidiruv"),
      th: [t("Когда", "Qachon"), t("Пациент", "Bemor"), t("Врач", "Shifokor"), t("Оплата", "To‘lov"), t("Статус", "Holat"), ""],
      fromSite: t("с сайта", "saytdan"),
      st: { new: t("Новая", "Yangi"), ok: t("Подтверждена", "Tasdiqlangan"), paid: t("Оплачена", "To‘langan"), came: t("Пришёл", "Keldi"), off: t("Отмена", "Bekor") },
      act: { ok: t("Подтвердить", "Tasdiqlash"), paid: t("Оплата получена", "To‘lov olindi"), came: t("Пришёл", "Keldi"), off: t("Отменить", "Bekor qilish") },
      way: { click: "Click", payme: "Payme", uzum: "Uzum", card: "Uzcard · Humo", cash: t("Касса", "Kassa"), none: t("не оплачено", "to‘lanmagan") },
      sum: t("сум", "so‘m"), mln: t("млн сум", "mln so‘m"), none: t("Ничего не нашлось", "Hech narsa topilmadi"),
      payT: [t("Когда", "Qachon"), t("Пациент", "Bemor"), t("Способ", "Usul"), t("Чек", "Chek"), t("Сумма", "Summa")],
      schDoc: t("Врач", "Shifokor"), free: t("свободно", "bo‘sh"), busy: t("занято", "band"), fromS: t("запись с сайта", "saytdan yozuv"),
      priceH: t("Цены приёма", "Qabul narxlari"), priceS: t("Сайт берёт цену сразу: поменяйте и откройте запись на сайте.", "Sayt narxni darhol oladi: o‘zgartiring va saytda yozilishni oching."), save: t("Сохранить", "Saqlash"), saved: t("Цены сохранены: сайт уже показывает новые", "Narxlar saqlandi: sayt yangilarini ko‘rsatmoqda"), priceRole: t("Цены меняет главный врач", "Narxlarni bosh shifokor o‘zgartiradi"),
      wardH: t("Места стационара", "Statsionar o‘rinlari"), wardReq: t("Заявки с сайта", "Saytdan arizalar"), wardNone: t("Заявок с сайта пока нет", "Saytdan hali ariza yo‘q"), w1: t("одноместный люкс", "bir o‘rinli lyuks"), w2: t("двухместный люкс", "ikki o‘rinli lyuks"), occ: t("занято", "band"), freeB: t("свободно", "bo‘sh"),
      logH: t("История действий", "Harakatlar tarixi"),
      did: { ok: t("подтвердил запись", "yozuvni tasdiqladi"), paid: t("отметил оплату", "to‘lovni belgiladi"), came: t("отметил приём", "qabulni belgiladi"), off: t("отменил запись", "yozuvni bekor qildi"), price: t("поменял цены приёма", "qabul narxlarini o‘zgartirdi"), site: t("новая запись с сайта", "saytdan yangi yozuv") },
      who: { chief: t("Главный врач", "Bosh shifokor"), admin: t("Администратор", "Administrator"), site: t("Сайт", "Sayt") },
      toast: { ok: t("Запись подтверждена: пациент видит это на сайте", "Yozuv tasdiqlandi: bemor buni saytda ko‘radi"), paid: t("Оплата отмечена", "To‘lov belgilandi"), came: t("Приём отмечен", "Qabul belgilandi"), off: t("Запись отменена", "Yozuv bekor qilindi") },
      today: t("сегодня", "bugun"),
    },
  };
}

function panelPage(l) {
  const t = T(l);
  return `${head(l, t("Панель MEDICANA · записи и оплаты · макет DevUz Studio", "MEDICANA paneli · yozuvlar va to‘lovlar · DevUz Studio maketi"), t("Панель клиники MEDICANA: записи с сайта, оплаты, расписание врачей, цены приёма, стационар.", "MEDICANA klinika paneli: saytdan yozuvlar, to‘lovlar, shifokorlar jadvali, qabul narxlari, statsionar."))}
<style>${PANEL_CSS}</style>
</head>
<body class="pn">
<div class="pn-bg" aria-hidden="true" style="background-image:url(${IMG}/k2-16.webp)"></div>
<div class="pn-app">
<aside class="pn-side"><a class="pn-logo" href="${href(l, "panel")}"><img src="${IMG}/logo.png" width="554" height="91" alt="MEDICANA"></a><nav class="pn-nav" id="pn-nav" aria-label="${t("Разделы панели", "Panel bo‘limlari")}"></nav>
<div class="pn-foot"><a href="${href(l)}">${ICON.back}<span>${t("К макету", "Maketga")}</span></a></div></aside>
<div class="pn-main">
<header class="pn-top"><h1 id="pn-h"></h1><span class="pn-demo">${t("демо-данные", "demo ma’lumotlar")}</span>
<label class="pn-role"><span>${t("Роль", "Rol")}</span><select id="pn-role"></select></label>
<div class="pn-langs">${LANGS.map((x) => `<a href="${href(x, "panel")}" hreflang="${x}" lang="${x}"${x === l ? ' aria-current="true"' : ""}>${x.toUpperCase()}</a>`).join("")}</div>
<a class="pn-btn" href="${href(l, "site")}">${t("На сайт", "Saytga")}${ICON.arrow}</a></header>
<main class="pn-body" id="pn-body"></main>
<p class="pn-terms">${termsLine(l, t)}</p>
</div></div>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="md-panel">${json(panelData(l, t))}</script>
<script>
${PANEL_JS}</script>
</body>
</html>`;
}

const out = {};
for (const l of LANGS) {
  const k = KEY[l];
  out[k] = landPage(l);
  out[(k ? k + "/" : "") + "site"] = sitePage(l);
  out[(k ? k + "/" : "") + "panel"] = panelPage(l);
}
for (const [k, v] of Object.entries(out)) {
  const vis = v.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style>[\s\S]*?<\/style>/g, "");
  if (/[—–]/.test(vis)) throw new Error(`${k}: длинное тире на странице`);
  if (k.startsWith("uz")) {
    const m = (vis + (v.match(/<script type="application\/json"[\s\S]*?<\/script>/g) || []).join("")).match(/[^\s<>"]*[А-Яа-яЁё][^\s<>"]*/g);
    if (m) throw new Error(`${k}: кириллица на узбекской странице: ${[...new Set(m)].slice(0, 12).join(" ")}`);
  }
  for (const m of v.matchAll(/\/protos\/medicana\/[\w./-]+\.(?:webp|png|js)/g)) if (!existsSync(PUB + m[0])) throw new Error(`${k}: нет файла ${m[0]}`);
}
mkdirSync(DIR + "out", { recursive: true });
writeFileSync(DIR + "out/pages.json", JSON.stringify(out));

/* Сборка для сервера (lib/proto/bundles): стили и скрипты один раз. */
const parts = { J: `<script>\n${JS}</script>`, C: `<style>${CSS}</style>`, PJ: `<script>\n${PANEL_JS}</script>`, PC: `<style>${PANEL_CSS}</style>`, LJ: `<script>\n${LAND_JS}</script>` };
const pages = {};
for (const [key, html] of Object.entries(out)) {
  let p = html;
  for (const [name, part] of Object.entries(parts)) p = p.split(part).join(`@@${name}@@`);
  pages[key] = p;
}
const bundleDir = new URL("../../../content/proto-bundles/", import.meta.url).pathname;
writeFileSync(bundleDir + "medicana.json", JSON.stringify({ parts, pages }));
for (const [k, v] of Object.entries(out)) console.log((k || "(ru)").padEnd(10), v.length);
