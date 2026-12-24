/* Сервер сайта CZECHFARM на сервере компании: сайт, панель, комната
   инвестора и вебхук Telegram одним процессом на node:http, без фреймворка.
   Образ собирает GitHub (.github/workflows/czechfarm-app.yml), сервер
   компании его только запускает (deploy/remote.sh). */
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { createReadStream, existsSync, statSync, readFileSync, mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { basename, extname, join, normalize, resolve, sep } from "node:path";
import { openDb } from "./lib/db.mjs";
import { makeCore, ROLES, STATUS, KINDS, LANGS, PAGES, CONTACT_KEYS, SEGMENTS, ACC_STATUS } from "./lib/core.mjs";
import { makeCare } from "./lib/care.mjs";
import { sameSecret } from "./lib/crypt.mjs";
import { HERO_SLOTS, heroStyle, imageSize } from "./lib/hero.mjs";
import { blocksOf, applyTexts, applyImages, orderBlocks, hideBlocks } from "./lib/site-text.mjs";
import { addCustom, titleOf, cleanBlocks } from "./lib/custom-blocks.mjs";
import { translate, trState, fillLangs, productPlan, TR_LANGS, columns } from "./lib/translate.mjs";
import { llmsText } from "./lib/agent.mjs";
import { articlePage, articlePath, hasLang, imgOf, newsLinks, slugOf, LANGS as ART_LANGS } from "./lib/articles.mjs";
import { readSheet } from "./lib/sheet.mjs";
import { cardHtml, goneHtml, vcard, normCard, THEMES, ANIMS, ACCENTS, CARD_LANGS } from "./lib/cards.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".mp4": "video/mp4", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
  ".pdf": "application/pdf", ".bin": "application/octet-stream",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation", ".doc": "application/msword", ".xls": "application/vnd.ms-excel",
  ".ppt": "application/vnd.ms-powerpoint", ".odt": "application/vnd.oasis.opendocument.text", ".ods": "application/vnd.oasis.opendocument.spreadsheet",
  ".odp": "application/vnd.oasis.opendocument.presentation", ".rtf": "application/rtf", ".csv": "text/csv; charset=utf-8",
  ".wasm": "application/wasm", ".mjs": "text/javascript; charset=utf-8", ".onnx": "application/octet-stream",
};
const COOKIE = "cf_s", ACOOKIE = "cf_a";
/* Страница визитки: без скриптов; встраивать можно только в свою панель (предпросмотр). */
const CARD_CSP = "default-src 'none'; img-src 'self' data: https:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
const SITE_PAGES = ["", "about", "products", "partners", "investors", "news", "contacts", "privacy", "account"];
/* Страницы для карты сайта и IndexNow: кабинет (вход) поисковикам не нужен. */
const MAP_PAGES = SITE_PAGES.filter((p) => p !== "account");
const MAP_LANGS = ["ru", "uz", "en", "ar"];
const mapFile = (siteDir, l, pg) => join(siteDir, ...(l === "ru" ? [] : [l]), ...(pg ? [pg] : []), "index.html");
const pagePath = (l, pg) => `/${l === "ru" ? "" : l + "/"}${pg}`;
/** Адреса страниц, которые есть в сборке (для карты сайта и IndexNow). */
export function sitePaths(siteDir) {
  const out = [];
  for (const l of MAP_LANGS) for (const pg of MAP_PAGES) if (existsSync(mapFile(siteDir, l, pg))) out.push(pagePath(l, pg));
  return out;
}
/** Адреса опубликованных статей на всех их языках (карта сайта, IndexNow). */
export function articlePaths(core) {
  const out = [];
  for (const n of core.news.list()) if (n.pub) for (const l of ART_LANGS) if (hasLang(n, l)) out.push(articlePath(l, slugOf(n)));
  return out;
}
/** Отпечаток сборки страниц: время главной. Новая выкатка — новый отпечаток. */
export function buildStamp(siteDir) {
  try { return String(Math.round(statSync(join(siteDir, "index.html")).mtimeMs)); } catch { return ""; }
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function limiter() {
  const seen = new Map();
  /* Чистим по самому длинному окну (час): минутный маршрут не должен стирать счётчики
     часового (регистрация) и 15-минутного. */
  const tidy = (t) => { if (seen.size > 5000) for (const [k, v] of seen) if (!v.length || t - v[v.length - 1] > 36e5) seen.delete(k); };
  const allow = (key, max, ms) => {
    const t = Date.now(), a = (seen.get(key) || []).filter((x) => t - x < ms);
    if (a.length >= max) { seen.set(key, a); return false; }
    a.push(t); seen.set(key, a);
    tidy(t);
    return true;
  };
  /* Счёт только неудач (вход): full — предел уже набран, hit — записать неудачу. */
  /* Неудачи входа — своя карта: чистка лимитов с минутным окном не должна
     стирать счётчики, которые живут 15 минут и час. */
  const fails = new Map();
  allow.full = (key, max, ms) => { const t = Date.now(); return (fails.get(key) || []).filter((x) => t - x < ms).length >= max; };
  allow.hit = (key) => {
    const t = Date.now();
    fails.set(key, [...(fails.get(key) || []).filter((x) => t - x < 36e5), t]);
    if (fails.size > 5000) for (const [k, v] of fails) if (!v.length || t - v[v.length - 1] > 36e5) fails.delete(k);
  };
  return allow;
}

class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

/* Файл из панели: JPG, PNG, WebP или PDF по первым байтам, не по имени. */
export function fileKind(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return "jpg";
  if (buf.subarray(0, 4).toString("hex") === "89504e47") return "png";
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "webp";
  if (buf.subarray(0, 5).toString() === "%PDF-") return "pdf";
  return "";
}

/* Документ для комнаты инвестора (владелец DevUz, 23.11.2026: «возможность
   добавления всех видов документов, таблиц и презентаций, не только пдф»):
   PDF, Word, Excel, PowerPoint, OpenDocument, RTF, CSV, TXT и фото. Вид — по
   первым байтам, а среди ZIP- и OLE-файлов — по расширению имени: внутри
   они одинаковые. Чужое (исполняемое, HTML, SVG) не принимается. */
export const DOC_KINDS = ["pdf", "docx", "xlsx", "pptx", "doc", "xls", "ppt", "odt", "ods", "odp", "rtf", "csv", "txt", "jpg", "png", "webp"];
export function docKind(buf, name) {
  const k = fileKind(buf); if (k) return k;
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(String(name || "")) || [])[1]?.toLowerCase() || "";
  const hex = buf.subarray(0, 4).toString("hex");
  if (hex === "504b0304" && ["docx", "xlsx", "pptx", "odt", "ods", "odp"].includes(ext)) return ext;
  if (hex === "d0cf11e0" && ["doc", "xls", "ppt"].includes(ext)) return ext;
  if (buf.subarray(0, 5).toString() === "{\\rtf") return "rtf";
  if (["csv", "txt"].includes(ext) && !buf.includes(0) && !/<\s*(script|html|svg)/i.test(buf.subarray(0, 4096).toString("utf8"))) return ext;
  return "";
}

/* Какой из текстов блока на другом языке — перевод исходной фразы: сходство по
   тройкам букв, лучший с запасом над вторым, иначе — никакой (лучше не
   перевести, чем подменить чужой текст). */
const grams = (s) => { const t = " " + String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ", g = new Set(); for (let i = 0; i + 3 <= t.length; i++) g.add(t.slice(i, i + 3)); return g; };
export function matchText(want, list) {
  if (!want || !list?.length) return null;
  const a = grams(want);
  if (a.size < 2) return null;
  const sc = list.map((t) => { const b = grams(t.def); let n = 0; for (const x of a) if (b.has(x)) n++; return { t, s: (2 * n) / (a.size + b.size) }; }).sort((x, y) => y.s - x.s);
  return sc[0].s >= 0.45 && (sc.length < 2 || sc[0].s - sc[1].s >= 0.1) ? sc[0].t : null;
}

/* Адрес страницы → [язык, страница]: /, /about, /uz/, /en/news, /ar/contacts. */
export function routeOf(p) {
  const parts = p.replace(/\/index\.html$/, "").split("/").filter(Boolean);
  let lang = "ru";
  if (parts.length && ["uz", "en", "ar"].includes(parts[0])) lang = parts.shift();
  if (parts.length > 1) return null;
  const page = parts[0] || "";
  return SITE_PAGES.includes(page) ? [lang, page] : null;
}

/* Язык посетителя (владелец DevUz, 16.11.2026: «В зависимости от
   определённого языка у посетителя сайт, упаковки и весь текст становятся на
   этом языке»): первый заход на русскую страницу без выбранного языка (кука
   cf-lang, её ставит site.js) — по Accept-Language браузера. Русский или
   нет заголовка (роботы) — остаёмся; язык, которого у сайта нет, — английский. */
export const LANG_COOKIE = "cf-lang";
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|lighthouse|yandex|google/i;
export function visitorLang(accept, ua = "") {
  if (!accept || BOT.test(ua)) return "";
  const want = String(accept).split(",").map((x, i) => {
    const [tag, ...ps] = x.trim().toLowerCase().split(";");
    const q = ps.map((y) => y.trim()).find((y) => y.startsWith("q="));
    return { l: tag.split("-")[0], q: q ? Number(q.slice(2)) || 0 : 1, i };
  }).filter((x) => x.l && x.l !== "*" && x.q > 0).sort((a, b) => b.q - a.q || a.i - b.i);
  if (!want.length) return "";
  const hit = want.find((x) => ["ru", "uz", "en", "ar"].includes(x.l))?.l;
  const l = hit || "en";
  return l === "ru" ? "" : l;
}

export function createApp({ core, siteDir, adminDir, dataDir = "", setupCode = "", publicUrl = "", trustProxy = false, commit = "", sceneKey = "", tr = translate, trOn = () => trState(), cols = columns, care = null }) {
  /* Перевод в панели (lib/translate.mjs): свои блоки, новости, продукты.
     Не вышел — сохраняется как есть, панель пишет почему. */
  const trCall = (from, to, items) => (trOn().on ? tr(from, to, items) : Promise.resolve(null));
  async function trBlocks(page, lang, list) {
    const before = new Map(core.site.custom(page).map((b) => [b.id, b])), done = new Set();
    let failed = false;
    const next = cleanBlocks(list);
    for (const b of next) {
      const prev = before.get(b.id);
      /* Подписи к фото — полями того же перевода: c0, c1, … */
      const v = (x) => { const o = {}; for (const l of TR_LANGS) { o[l] = { ...(x?.t?.[l] || {}) }; (x?.photos || []).forEach((p, i) => { if (p.cap?.[l]) o[l]["c" + i] = p.cap[l]; }); } o.auto = x?.auto; return o; };
      const n = v(b), pv = prev ? v(prev) : null;
      const fields = Object.keys(n[lang] || {});
      const r = await fillLangs(n, pv, lang, fields, trCall);
      failed = failed || r.failed;
      r.langs.forEach((l) => done.add(l));
      for (const l of TR_LANGS) {
        const one = {}; for (const k of ["sub", "title", "text", "btn"]) if (n[l]?.[k]) one[k] = n[l][k];
        if (Object.keys(one).length) b.t[l] = one; else delete b.t[l];
        b.photos.forEach((p, i) => { if (n[l]?.["c" + i]) p.cap[l] = n[l]["c" + i]; });
      }
      if (Object.keys(n.auto || {}).length) b.auto = n.auto;
    }
    return { next, tr: { langs: [...done], failed } };
  }
  async function trNews(id, d) {
    const prev = id ? core.news.list().find((x) => x.id === id) : null;
    const n = { ...d }; for (const l of TR_LANGS) { n[l] = { title: String(d?.[l]?.title || "").trim(), body: String(d?.[l]?.body || "").trim(), desc: String(d?.[l]?.desc || "").trim() }; if (d?.[l] && "img" in d[l]) n[l].img = d[l].img; }
    const r = await fillLangs(n, prev ? { ...prev, auto: prev.auto } : null, "ru", ["title", "body", "desc"].filter((k) => n.ru[k]), trCall);
    return { d: n, tr: r };
  }
  async function trProduct(id, d) {
    const prev = id ? core.products.list().find((x) => x.id === id) : null;
    const { tr: t, items } = productPlan(d, prev, core.catTr(prev?.key || ""));
    let r = { langs: [], failed: false };
    if (Object.keys(items).length) {
      const to = TR_LANGS.slice(1), out = await trCall("ru", to, items);
      if (!out) r.failed = true;
      else for (const l of to) { const got = out[l] || {}; if (!Object.keys(items).every((k) => got[k])) { r.failed = true; continue; } t[l] = { ...(t[l] || {}), ...got }; r.langs.push(l); }
    }
    return { d: { ...d, tr: t }, tr: r };
  }
  const allow = limiter();
  /* Вход: считаются только неудачи, удачный вход счёт не тратит. Строго — логин с этого
     адреса и сам адрес; мягко — логин со всех адресов (подбор с многих адресов), предел
     высокий, чтобы чужой человек не запер вход владельцу. */
  const loginGate = (kind, ip, login) => {
    /* Ключ — так же, как вход ищет человека (`cut` в core.mjs и audience.mjs): иначе
       «owner» и «owner » считались бы разными логинами. */
    const l = String(login == null ? "" : login).replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, kind === "alogin" ? 160 : 40).toLowerCase();
    const keys = [[`${kind}:ip:${ip}`, 20, 15 * 6e4], [`${kind}:${l}|${ip}`, 10, 15 * 6e4], [`${kind}:${l}`, 50, 60 * 6e4]];
    return { blocked: keys.some(([k, m, ms]) => allow.full(k, m, ms)), fail: () => keys.forEach(([k]) => allow.hit(k)) };
  };
  const cardPreviews = new Map();
  const randomTok = () => randomBytes(18).toString("base64url");
  const uploadsDir = dataDir ? join(dataDir, "uploads") : "", irDir = dataDir ? join(dataDir, "ir") : "";
  /* Адрес посетителя — последний в X-Forwarded-For: его дописал наш прокси (Caddy, nginx
     выкатки или веб-сервер компании). Первые адреса присылает сам посетитель — по ним
     пределы входа и заявок обходились подменой заголовка. */
  const ipOf = (req) => (trustProxy && String(req.headers["x-forwarded-for"] || "").split(",").map((x) => x.trim()).filter(Boolean).pop()) || req.socket.remoteAddress || "?";
  const cookies = (req) => Object.fromEntries(String(req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).filter((x) => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]));
  const secure = publicUrl.startsWith("https://");
  const setCookie = (res, v, age, name = COOKIE) => res.setHeader("Set-Cookie", `${name}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? "; Secure" : ""}`);
  const accOf = (req) => core.aud.acc.of(cookies(req)[ACOOKIE]);

  function send(res, code, body, headers = {}) {
    const isJson = typeof body !== "string";
    res.writeHead(code, { "Content-Type": isJson ? MIME[".json"] : "text/plain; charset=utf-8", "Cache-Control": "no-store", ...headers });
    res.end(isJson ? JSON.stringify(body) : body);
  }

  async function body(req, limit = 64 * 1024) {
    let size = 0; const parts = [];
    for await (const ch of req) { size += ch.length; if (size > limit) throw new HttpError(413, "Слишком большой файл или запрос"); parts.push(ch); }
    if (!size) return {};
    try { return JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { throw new HttpError(400, "Ожидался JSON"); }
  }

  function staticFile(req, res, root, rel, cache, extra = {}) {
    const base = resolve(root), file = normalize(join(base, rel));
    if (file !== base && !file.startsWith(base + sep)) return false;
    if (!existsSync(file) || !statSync(file).isFile()) return false;
    const st = statSync(file), type = MIME[extname(file).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": cache, "Content-Length": st.size, "Last-Modified": st.mtime.toUTCString(), "X-Content-Type-Options": "nosniff", ...extra });
    if (req.method === "HEAD") return res.end(), true;
    createReadStream(file).pipe(res); return true;
  }

  /* Страница сайта: файл из образа + то, что правится в панели (продукты,
     новости, контакты, заголовки, счётчики). Сжатая копия живёт до правки. */
  const pageFile = (lang, pg) => join(siteDir, ...(lang === "ru" ? [] : [lang]), ...(pg ? [pg] : []), "index.html");
  /* Блоки и тексты страницы для панели: что написано в сборке и что поменяли. */
  function pagesView(lang, pg) {
    if (!LANGS.includes(lang)) lang = "ru";
    const star = pg === "*";
    if (!star && !PAGES.includes(pg)) throw new HttpError(400, "Нет такой страницы");
    const f = pageFile(lang, star || pg === "home" ? "" : pg);
    const custom = star ? [] : core.site.custom(pg);
    let html = existsSync(f) ? readFileSync(f, "utf8").split("__SITE_URL__").join(publicUrl) : "";
    if (html) html = addCustom(html, custom, lang);
    const { blocks, chrome } = blocksOf(html);
    const list = star ? (chrome ? [chrome] : []) : blocks;
    /* Свои блоки правятся своей формой, не по текстам. */
    for (const b of list) { const c = custom.find((x) => x.id === b.id); if (c) { b.custom = c; b.name = "Свой блок · " + titleOf(c, lang); b.texts = []; b.images = []; b.canHide = true; } }
    const own = Object.fromEntries(core.site.own(lang, pg).map((r) => [r.h, r]));
    const known = new Set();
    for (const b of list) { for (const t of b.texts) { known.add(t.h); t.val = own[t.h]?.v || ""; } for (const i of b.images) { known.add(i.h); i.val = own[i.h]?.v || ""; } }
    /* Блоки — в том порядке, в каком они стоят на сайте сейчас. */
    const order = star ? [] : core.site.order(pg);
    if (order.length) { const rank = (b) => { const i = order.indexOf(b.id); return b.canMove ? (i < 0 ? 500 + list.indexOf(b) : i) : (b.id === "data" ? 9999 : -1); }; list.sort((x, y) => rank(x) - rank(y)); }
    /* Правки, исходный текст которых в новой версии сайта уже другой. */
    const stale = Object.values(own).filter((r) => !known.has(r.h)).map((r) => ({ h: r.h, def: r.def, val: r.v, img: r.h[0] === "i" }));
    return { lang, page: pg, blocks: list, hidden: star ? [] : core.site.hidden(pg), order, stale, customMax: 12, customCount: custom.length, translate: trOn() };
  }
  /* Тексты страницы по блокам: { блок: [{ h, def }] } — у всех языков страница
     собрана одним шаблоном, текст блока на месте i есть тот же текст на другом
     языке. Блок, где число текстов не совпало, не переводится. */
  function slotsOf(lang, pg) {
    const star = pg === "*", f = pageFile(lang, star || pg === "home" ? "" : pg);
    if (!existsSync(f)) return null;
    let html = readFileSync(f, "utf8").split("__SITE_URL__").join(publicUrl);
    if (!star) html = addCustom(html, core.site.custom(pg), lang);
    const { blocks, chrome } = blocksOf(html);
    const out = {};
    for (const bl of star ? (chrome ? [chrome] : []) : blocks) out[bl.id] = bl.texts;
    return out;
  }
  /* Правка на одном языке — сразу на остальных (владелец DevUz, 23.11.2026:
     «когда меняли слово на одном языке, автоматически тянулось на всех.
     Хайку наш подключи на тот же срок»): переводит тот же Haiku, что свои
     блоки и новости, до TR_UNTIL. Язык, где текст поправили руками, перевод
     не трогает (site_text.auto = 0); вернули исходный текст — уходят и
     переводы с него. */
  async function translateTexts(b, before) {
    if (!LANGS.includes(b.lang) || !b.texts || typeof b.texts !== "object") return null;
    const src = slotsOf(b.lang, b.page); if (!src) return null;
    const where = new Map();
    for (const [id, list] of Object.entries(src)) list.forEach((t, i) => where.set(t.h, [id, i]));
    const others = LANGS.filter((l) => l !== b.lang), slots = Object.fromEntries(others.map((l) => [l, slotsOf(l, b.page)]));
    /* Где этот текст на другом языке: в блоке с тем же числом текстов — на том же
       месте; иначе — тот текст блока, что ближе всего к переводу исходной фразы. */
    const jobs = [];
    for (const [h, x] of Object.entries(b.texts)) {
      const v = String(x?.v || "").trim().replace(/\s+/g, " "), was = before[h];
      if (!where.has(h) || v === (was?.v || "")) continue;
      const [id, i] = where.get(h), dst = {}, guess = {};
      for (const l of others) { const list = slots[l]?.[id]; if (!list?.length) continue; if (list.length === src[id].length) dst[l] = list[i]; else guess[l] = list; }
      if (Object.keys(dst).length || Object.keys(guess).length) jobs.push({ v, def: src[id][i].def, dst, guess });
    }
    if (!jobs.length) return null;
    const anyGuess = jobs.some((j) => Object.keys(j.guess).length);
    const items = {};
    jobs.forEach((j, n) => { if (j.v) items["t" + n] = j.v; if (Object.keys(j.guess).length) items["d" + n] = j.def; });
    let out = null;
    if (Object.keys(items).length) {
      if (!trOn().on) { if (jobs.some((j) => j.v)) return { langs: [], failed: false, off: true }; }
      else { out = await tr(b.lang, others, items); if (!out && (jobs.some((j) => j.v) || anyGuess)) return { langs: [], failed: true }; }
    }
    const langs = new Set(); let failed = false;
    jobs.forEach((j, n) => {
      for (const l of others) {
        const t = j.dst[l] || (j.guess[l] && matchText(out?.[l]?.["d" + n], j.guess[l]));
        if (!t) { if (j.guess[l] || j.dst[l]) failed = failed || !!j.v; continue; }
        if (!j.v) { core.site.setAuto(l, b.page, t.h, "", t.def); continue; }
        const v = out?.[l]?.["t" + n];
        if (!v) { failed = true; continue; }
        if (core.site.setAuto(l, b.page, t.h, v, t.def)) langs.add(l);
      }
    });
    return jobs.some((j) => j.v) ? { langs: [...langs], failed } : null;
  }
  /* Шапка «Продуктов»: на подиум встаёт упаковка, выбранная в панели;
     ширина — по её пропорциям в рамке места (hero.mjs). */
  function imgFile(u) {
    if (u.startsWith("/uploads/") && uploadsDir) return join(uploadsDir, basename(u));
    if (/^\/protos\/chechfarm\/products\/[\w-]+\.webp$/.test(u)) return join(siteDir, u);
    return "";
  }
  function heroPacks(html, lang) {
    const slots = core.hero.get();
    if (!slots.some((x) => x)) return html;
    const prod = new Map(core.live(lang).prod.map((p) => [p.id, p]));
    slots.forEach((id, i) => {
      const p = id && prod.get(id), slot = HERO_SLOTS[i];
      if (!p?.img || !slot) return;
      const f = imgFile(p.img), sz = f && existsSync(f) ? imageSize(readFileSync(f)) : null;
      const m = /^(\/protos\/chechfarm\/products\/[\w-]+)-960\.webp$/.exec(p.img), v = core.version();
      const img = m ? `<img src="${m[1]}-480.webp?h=${v}" srcset="${m[1]}-480.webp?h=${v} 480w, ${m[1]}-960.webp?h=${v} 960w" sizes="(max-width: 760px) 30vw, 14vw" alt="" decoding="async">` : `<img src="${esc(p.img)}" alt="" decoding="async">`;
      const span = `<span class="pk pk-d${slot.d.n} pk-m${slot.m.n}" data-slot="${i}" style="${heroStyle(slot, sz ? sz.h / sz.w : 0)}" aria-hidden="true">${img}</span>`;
      html = html.replace(new RegExp(`<span class="pk [^"]*" data-slot="${i}"[^>]*>[\\s\\S]*?</span>`), () => span);
    });
    return html;
  }
  const trJobs = new Map(); let trSeq = 0;
  let cache = new Map(), seen = 0;
  function page(lang, pg) {
    if (core.version() !== seen) { cache = new Map(); seen = core.version(); }
    const key = lang + ":" + pg;
    if (!cache.has(key)) {
      const f = join(siteDir, ...(lang === "ru" ? [] : [lang]), ...(pg ? [pg] : []), "index.html");
      let html = existsSync(f) ? readFileSync(f, "utf8") : "";
      if (html) {
        html = html.split("__SITE_URL__").join(publicUrl);
        const own = core.site.texts(lang, pg || "home");
        html = addCustom(html, core.site.custom(pg || "home"), lang);
        html = hideBlocks(orderBlocks(applyImages(applyTexts(html, own), own), core.site.order(pg || "home")), core.site.hidden(pg || "home"));
        html = html.replace('"live":null', '"live":' + JSON.stringify(core.live(lang)).replace(/</g, "\\u003c"));
        if (pg === "products") html = heroPacks(html, lang);
        /* Статьи ссылками прямо в странице: поисковик видит их и без скриптов. */
        if (pg === "news") { const ls = core.live(lang).news; if (ls.length) html = html.replace('<div class="news" id="news-l" aria-live="polite"></div>', `<div class="news" id="news-l" aria-live="polite">${newsLinks(ls.map((x) => ({ ...x, slug: x.url.split("/").pop() })), lang)}</div>`); }
        const s = core.seoFor(lang, pg || "home");
        if (s?.t) html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(s.t)}</title>`).replace(/(<meta property="og:title" content=")[^"]*"/, `$1${esc(s.t)}"`);
        if (s?.d) html = html.replace(/(<meta name="description" content=")[^"]*"/, `$1${esc(s.d)}"`).replace(/(<meta property="og:description" content=")[^"]*"/, `$1${esc(s.d)}"`);
        const c = core.counters(), head = [];
        if (c.yandex) head.push(`<meta name="yandex-verification" content="${esc(c.yandex)}">`);
        if (c.google) head.push(`<meta name="google-site-verification" content="${esc(c.google)}">`);
        if (c.metrika) head.push(`<script>(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})(window,document,"script","https://mc.yandex.ru/metrika/tag.js","ym");ym(${Number(c.metrika)},"init",{clickmap:true,trackLinks:true,accurateTrackBounce:true,webvisor:true});</script>`);
        if (head.length) html = html.replace("</head>", head.join("\n") + "\n</head>");
      }
      cache.set(key, html && { html, gz: gzipSync(html) });
    }
    return cache.get(key);
  }
  /* Страница статьи — из готовой страницы «Новости» того же языка (lib/articles.mjs). */
  function article(lang, slug) {
    const n = core.news.list().find((x) => x.pub && slugOf(x) === slug);
    if (!n) return null;
    if (!hasLang(n, lang)) return { moved: hasLang(n, "ru") ? articlePath("ru", slugOf(n)) : null };
    if (core.version() !== seen) { cache = new Map(); seen = core.version(); }
    const key = `${lang}:news/${slug}`;
    if (!cache.has(key)) {
      const base = page(lang, "news");
      if (!base) return null;
      const html = articlePage(base.html, n, lang, publicUrl);
      cache.set(key, { html, gz: gzipSync(html) });
    }
    return cache.get(key);
  }
  function sendHtml(req, res, pg, code = 200) {
    if (!pg) return send(res, code === 404 ? 404 : 503, code === 404 ? "Страница не найдена" : "Сайт ещё собирается");
    /* no-store: телефон, открывший вкладку снова, не показывает страницу из памяти до правки в панели. */
    const h = { "Content-Type": MIME[".html"], "Cache-Control": "no-store", Vary: "Accept-Encoding", "X-Frame-Options": "SAMEORIGIN" };
    if (/\bgzip\b/.test(String(req.headers["accept-encoding"] || ""))) { res.writeHead(code, { ...h, "Content-Encoding": "gzip", "Content-Length": pg.gz.length }); return res.end(req.method === "HEAD" ? undefined : pg.gz); }
    res.writeHead(code, { ...h, "Content-Length": Buffer.byteLength(pg.html) }); res.end(req.method === "HEAD" ? undefined : pg.html);
  }

  function saveFile(dataUrl, dir, allowKinds, max, fileName = "") {
    if (!dir) throw new HttpError(400, "Загрузка работает на сервере компании");
    const m = /^data:[\w/+.-]*;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
    if (!m) throw new HttpError(400, "Файл не прочитался, выберите его ещё раз");
    const buf = Buffer.from(m[1], "base64"), ext = allowKinds === DOC_KINDS ? docKind(buf, fileName) : fileKind(buf);
    if (!allowKinds.includes(ext)) throw new HttpError(400, allowKinds === DOC_KINDS ? "Нужен документ: PDF, Word, Excel, PowerPoint, OpenDocument, CSV, TXT или фото" : allowKinds.includes("pdf") && allowKinds.length === 1 ? "Нужен PDF" : "Нужно фото JPG, PNG, WebP или PDF");
    if (buf.length > max) throw new HttpError(400, `Файл больше ${Math.round(max / 1048576)} МБ`);
    const name = createHash("sha256").update(buf).digest("hex").slice(0, 32) + "." + ext;
    mkdirSync(dir, { recursive: true });
    if (!existsSync(join(dir, name))) writeFileSync(join(dir, name), buf);
    return { name, size: buf.length };
  }

  /* ── Комната инвестора: /room/<ссылка> ─────────────────────────── */
  const ROOM = {
    ru: ["Комната инвестора", "Материалы CZECHFARM", "Документы", "Пока документов нет: компания добавит их и сообщит вам.", "Открыть", "Ссылка личная: пожалуйста, не пересылайте её. Компания видит, когда материалы открывали.", "Ссылка не работает", "Попросите у CZECHFARM новую ссылку."],
    uz: ["Investor xonasi", "CZECHFARM materiallari", "Hujjatlar", "Hozircha hujjatlar yo‘q: kompaniya ularni qo‘shib, sizga xabar beradi.", "Ochish", "Havola shaxsiy: iltimos, uni boshqalarga yubormang. Kompaniya materiallar qachon ochilganini ko‘radi.", "Havola ishlamaydi", "CZECHFARMdan yangi havola so‘rang."],
    en: ["Investor room", "CZECHFARM materials", "Documents", "No documents yet: the company will add them and let you know.", "Open", "This link is personal: please do not forward it. The company can see when the materials were opened.", "This link does not work", "Please ask CZECHFARM for a new link."],
    ar: ["غرفة المستثمر", "مواد CZECHFARM", "المستندات", "لا توجد مستندات بعد: ستضيفها الشركة وتبلغكم.", "فتح", "هذا الرابط شخصي: يرجى عدم مشاركته. ترى الشركة متى تم فتح المواد.", "هذا الرابط لا يعمل", "يرجى طلب رابط جديد من CZECHFARM."],
  };
  function roomHtml(r) {
    const lang = r?.link?.lang || "ru", T = ROOM[lang] || ROOM.ru, dir = lang === "ar" ? ' dir="rtl"' : "";
    const list = !r ? `<h1>${T[6]}</h1><p>${T[7]}</p>` : `<p class="k">${T[0]}</p><h1>${T[1]}</h1><p class="who">${esc(r.link.name)}${r.link.org ? ` · ${esc(r.link.org)}` : ""}</p><h2>${T[2]}</h2>${r.docs.length ? `<ul>${r.docs.map((d) => `<li><span><b>${esc(d.title)}</b><small>${esc(d.name)} · ${(d.size / 1048576).toFixed(1)} МБ</small></span><a href="/room/${esc(r.link.token)}/doc/${d.id}" target="_blank" rel="noopener">${T[4]}</a></li>`).join("")}</ul>` : `<p>${T[3]}</p>`}<p class="n">${T[5]}</p>`;
    return `<!doctype html><html lang="${lang}"${dir}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${T[0]} · CZECHFARM</title><link rel="icon" href="/protos/chechfarm/icon.svg">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Literata:opsz,wght@7..72,400&family=Onest:wght@400;600&display=swap"><style>body{margin:0;font:16px/1.55 Onest,system-ui,-apple-system,"Segoe UI",sans-serif;background:#04100f;color:#f1f7f5;min-height:100vh;overflow-x:hidden}.bg{position:fixed;inset:0;pointer-events:none;background:radial-gradient(60% 55% at 10% 6%,rgb(11 90 83/.55),transparent 70%),radial-gradient(50% 50% at 95% 100%,rgb(25 36 107/.5),transparent 70%)}.bg img{position:absolute;right:-8vmin;top:50%;width:min(92vmin,900px);transform:translateY(-50%)}.bg .g{filter:blur(46px);opacity:.42}.bg .m{opacity:.14}main{position:relative;max-width:760px;margin:0 auto;padding:48px 20px 64px}.logo{width:56px;height:56px;display:block;margin-bottom:22px}.k{letter-spacing:.18em;text-transform:uppercase;font-size:12px;color:#e5c98f;margin:0}h1{font:400 clamp(32px,5.4vw,46px)/1.1 Literata,Georgia,serif;margin:8px 0 6px}.who{font-size:18px;color:rgb(241 247 245/.75);margin:0 0 34px}h2{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:rgb(241 247 245/.6);font-weight:600}ul{list-style:none;padding:0;display:grid;gap:12px}li{display:flex;gap:16px;align-items:center;justify-content:space-between;padding:18px 20px;border:1px solid rgb(255 255 255/.12);border-radius:22px;background:rgb(10 28 26/.55);-webkit-backdrop-filter:blur(24px) saturate(1.4);backdrop-filter:blur(24px) saturate(1.4);box-shadow:0 18px 40px rgb(0 0 0/.28)}li span{display:grid;gap:2px}small{color:rgb(241 247 245/.6)}a{color:#fff;background:#f61116;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:600;white-space:nowrap}.n{margin-top:32px;font-size:14px;color:rgb(241 247 245/.6)}@media (max-width:560px){li{flex-wrap:wrap}li a{width:100%;text-align:center}}</style></head><body><div class="bg" aria-hidden="true"><img class="g" src="/admin/eagle.svg" alt=""><img class="m" src="/admin/eagle.svg" alt=""></div><main><img class="logo" src="/admin/eagle.svg" alt="CZECHFARM">${list}</main></body></html>`;
  }

  async function admin(req, res, path, user) {
    const M = req.method, id = Number((/\/(\d+)(?:\/|$)/.exec(path) || [])[1]) || 0, who = user.name;
    const owner = () => { if (user.role !== "owner") throw new HttpError(403, "Это может только владелец"); };
    const lead = () => { if (user.role === "manager") throw new HttpError(403, "Это может руководитель или владелец"); };
    if (M === "GET" && path === "/summary") return core.summary(user);
    if (M === "GET" && path === "/meta") return { roles: ROLES, status: STATUS, kinds: KINDS, langs: LANGS, pages: PAGES, contactKeys: CONTACT_KEYS, me: user, users: core.users.list().filter((u) => !u.disabled).map((u) => ({ id: u.id, name: u.name })) };
    if (M === "GET" && path === "/leads") { const q = new URL(req.url, "http://x").searchParams; return { leads: core.leads.list(user, { status: q.get("status") || "", kind: q.get("kind") || "", q: q.get("q") || "" }) }; }
    if (M === "GET" && /^\/leads\/\d+$/.test(path)) { const l = core.leads.get(user, id); if (!l) throw new HttpError(404, "Нет такого обращения"); return l; }
    if (M === "POST" && /^\/leads\/\d+$/.test(path)) {
      const b = await body(req);
      if (b.status) core.leads.setStatus(user, id, b.status);
      if (typeof b.note === "string") core.leads.setNote(user, id, b.note);
      if (b.take) core.leads.take(user, id);
      if ("owner" in b) core.leads.assign(user, id, Number(b.owner) || 0);
      return core.leads.get(user, id);
    }
    if (M === "POST" && /^\/leads\/\d+\/crm$/.test(path)) { core.leads.check(user, id); return { crm: await core.leads.toCrm(id, who) }; }
    if (M === "POST" && /^\/leads\/\d+\/reply$/.test(path)) { await core.leads.reply(user, id, (await body(req)).text); return core.leads.get(user, id); }

    /* Продукты и новости — любой сотрудник. */
    if (M === "GET" && path === "/products") return { translate: trOn(), products: core.products.list(), hero: core.hero.get(), heroSlots: HERO_SLOTS.map((x) => ({ key: x.key, where: x.where })) };
    /* Упаковки на подиумах шапки «Продуктов» — руководитель и владелец. */
    if (M === "POST" && path === "/hero") { lead(); return { hero: core.hero.save((await body(req)).slots, who) }; }
    if (M === "POST" && (path === "/products" || /^\/products\/\d+$/.test(path))) { const x = await trProduct(id, await body(req)); const nid = core.products.save(id, x.d, who); return { id: nid, products: core.products.list(), tr: trOn().on ? x.tr : null }; }
    if (M === "POST" && /^\/products\/\d+\/(pub|unpub|del)$/.test(path)) { const a = path.split("/")[3]; if (a === "del") core.products.remove(id, who); else core.products.publish(id, a === "pub", who); return { products: core.products.list() }; }
    if (M === "GET" && path === "/news") return { translate: trOn(), news: core.news.list() };
    if (M === "POST" && (path === "/news" || /^\/news\/\d+$/.test(path))) { const x = await trNews(id, await body(req, 256 * 1024)); const nid = core.news.save(id, x.d, who); return { id: nid, news: core.news.list(), tr: trOn().on ? x.tr : null }; }
    if (M === "POST" && /^\/news\/\d+\/(pub|unpub|del)$/.test(path)) { const a = path.split("/")[3]; if (a === "del") core.news.remove(id, who); else core.news.publish(id, a === "pub", who); return { news: core.news.list() }; }
    if (M === "POST" && path === "/upload") { const b = await body(req, 22 * 1024 * 1024); const f = saveFile(b.data, uploadsDir, ["jpg", "png", "webp", "pdf"], 15 * 1048576); return { url: "/uploads/" + f.name }; }

    /* Сайт: контакты — любой; заголовки и счётчики — руководитель и владелец (в макете менеджер SEO не видит). */
    if (M === "GET" && path === "/site") return { contacts: core.contacts.get(), seo: user.role === "manager" ? null : core.seo.all(), counters: user.role === "manager" ? null : core.counters(), faq: core.faq.list(), botTexts: core.faq.texts(), bot: { ...core.botProfile.get(), on: core.settingsView().tg.on, username: core.settingsView().tg.bot } };
    if (M === "POST" && path === "/site/contacts") { core.contacts.save(await body(req), who); return { ok: true }; }
    if (M === "POST" && path === "/site/seo") { lead(); core.seo.save(await body(req), who); return { seo: core.seo.all() }; }
    if (M === "POST" && path === "/site/bot") { lead(); return { bot: await core.botProfile.save(await body(req), who) }; }
    /* Страницы сайта: тексты каждого блока и какие блоки показывать — руководитель и владелец. */
    /* Страницы сайта — всем ролям (владелец DevUz, 19.11.2026: «полное
       управление сайтом внутри», открыть и менеджерам). */
    if (M === "GET" && path === "/pages") { const q = new URL(req.url, "http://x").searchParams; return pagesView(q.get("lang") || "ru", q.get("page") || "home"); }
    if (M === "POST" && path === "/pages") {
      const b = await body(req, 512 * 1024);
      const before = LANGS.includes(b.lang) ? Object.fromEntries(core.site.own(b.lang, b.page).map((r) => [r.h, r])) : {};
      core.site.save(b, who);
      /* Сохранение одного поля (владелец DevUz, 23.11.2026: «не сразу видно изменение»,
         «кнопку сохранить рядом с каждым полем»): ответ сразу после записи, перевод на
         остальные языки идёт следом, панель спрашивает итог по номеру. */
      if (b.quick) {
        let job = 0;
        if (b.texts && trOn().on) {
          job = ++trSeq; trJobs.set(job, null);
          translateTexts(b, before).then((r) => trJobs.set(job, r || { langs: [], failed: false }), (e) => { console.error("перевод страницы", e.message); trJobs.set(job, { langs: [], failed: true }); });
          for (const k of trJobs.keys()) { if (trJobs.size <= 300) break; trJobs.delete(k); }
        }
        return { ok: true, job };
      }
      const tr = await translateTexts(b, before);
      return { ...pagesView(b.lang, b.page), tr };
    }
    if (M === "GET" && /^\/pages\/tr\/\d+$/.test(path)) { const r = trJobs.get(id); return r === undefined ? { gone: true } : r === null ? { pending: true } : { done: true, tr: r }; }
    if (M === "POST" && path === "/pages/custom") {
      const b = await body(req, 256 * 1024);
      if (!PAGES.includes(b.page) || !LANGS.includes(b.lang)) throw new HttpError(400, "Нет такой страницы");
      let x; try { x = await trBlocks(b.page, b.lang, b.blocks); core.site.saveCustom(b.page, x.next, who); } catch (e) { throw new HttpError(400, e.message); }
      return { ...pagesView(b.lang, b.page), tr: trOn().on ? x.tr : null };
    }
    if (M === "POST" && path === "/site/counters") { lead(); core.connect.counters(await body(req), who); return { ok: true }; }
    if (M === "POST" && path === "/site/faq") { const b = await body(req, 256 * 1024); if (b.texts) core.faq.setTexts(b.texts, who); return { faq: core.faq.save(b.faq, who), botTexts: core.faq.texts() }; }

    /* Электронные визитки — любой сотрудник; менеджер правит свои, руководитель и владелец — любые. */
    if (path.startsWith("/cards")) {
      const C = core.cards, view = () => ({ cards: C.list(), site: C.site, me: user.id, themes: Object.fromEntries(Object.entries(THEMES).map(([k, v]) => [k, { name: v.name, light: v.light, bg: v.bg, g1: v.g1, g2: v.g2 }])), anims: ANIMS, accents: ACCENTS, langs: CARD_LANGS });
      const act = (fn) => { try { return fn(); } catch (e) { throw new HttpError(e.code === 403 ? 403 : 400, e.message); } };
      if (M === "GET" && path === "/cards") return view();
      if (M === "POST" && path === "/cards/slug") { const b = await body(req); return { slug: C.slugFor(b.name || "", Number(b.id) || 0) }; }
      if (M === "POST" && path === "/cards/preview") {
        const b = await body(req, 32 * 1024);
        let d; try { d = normCard({ ...b, name: b.name || "Имя Фамилия", phones: b.phones && b.phones.some((x) => x && x.value) ? b.phones : [{ value: "+998 00 000 00 00" }] }, { site: C.site }); } catch (e) { throw new HttpError(400, e.message); }
        const tk = randomTok();
        cardPreviews.set(tk, { html: cardHtml(d, { slug: "" }), user: user.id, until: Date.now() + 10 * 6e4 });
        for (const [k, v] of cardPreviews) if (v.until < Date.now() || cardPreviews.size > 200) cardPreviews.delete(k);
        return { token: tk };
      }
      if (M === "POST" && (path === "/cards" || /^\/cards\/\d+$/.test(path))) { const b = await body(req, 32 * 1024); const nid = act(() => C.save(user, id, b)); return { id: nid, card: C.get(nid), ...view() }; }
      if (M === "POST" && /^\/cards\/\d+\/(off|on|del)$/.test(path)) { const a = path.split("/")[3]; act(() => (a === "del" ? C.remove(user, id) : C.setOff(user, id, a === "off"))); return view(); }
      throw new HttpError(404, "Нет такого адреса");
    }

    /* Комната инвестора — руководитель и владелец. */
    if (path.startsWith("/ir")) {
      lead();
      if (M === "GET" && path === "/ir") return { docs: core.ir.docs(), links: core.ir.links() };
      if (M === "POST" && path === "/ir/docs") { const b = await body(req, 70 * 1024 * 1024); const f = saveFile(b.data, irDir, DOC_KINDS, 50 * 1048576, b.name); core.ir.addDoc({ title: b.title, file: f.name, name: b.name, size: f.size }, who); return { docs: core.ir.docs() }; }
      if (M === "POST" && /^\/ir\/docs\/\d+\/del$/.test(path)) { const file = core.ir.removeDoc(id, who); if (file && irDir && !core.ir.fileUsed(file)) try { unlinkSync(join(irDir, file)); } catch { /* уже нет */ } return { docs: core.ir.docs() }; }
      if (M === "POST" && path === "/ir/links") { const url = core.ir.addLink(await body(req), who); return { url, links: core.ir.links() }; }
      const lk = /^\/ir\/links\/([\w-]+)(\/revoke)?$/.exec(path);
      if (lk && M === "POST" && lk[2]) { core.ir.revoke(lk[1], who); return { links: core.ir.links() }; }
      if (lk && M === "GET") return { views: core.ir.views(lk[1]) };
    }

    /* Подписчики бота и рассылки — руководитель и владелец (менеджеру не видно). */
    if (path === "/audience" && M === "GET") { lead(); return { counts: core.aud.subs.counts(), broadcasts: core.aud.bc.list(), segments: SEGMENTS, groups: core.aud.grp.list() }; }
    /* Группы рассылки: аптеки одной сети, врачи одного направления — руководитель и владелец. */
    if (path.startsWith("/groups")) {
      lead();
      const G = core.aud.grp, view = (gid) => ({ group: G.get(gid), members: G.members(gid), groups: G.list() });
      if (M === "POST" && path === "/groups") { const b = await body(req); return view(G.create(b.name, who)); }
      if (!/^\/groups\/\d+(\/\w+)?$/.test(path) || !G.get(id)) throw new HttpError(404, "Нет такой группы");
      if (M === "GET" && path === `/groups/${id}`) return view(id);
      if (M === "GET" && path === `/groups/${id}/find`) return { found: G.find(new URL(req.url, "http://x").searchParams.get("q") || "", id) };
      if (M === "POST" && path === `/groups/${id}/add`) { const n = G.add(id, (await body(req, 256 * 1024)).refs, who); return { added: n, ...view(id) }; }
      if (M === "POST" && path === `/groups/${id}/drop`) { G.drop(id, (await body(req)).ref, who); return view(id); }
      if (M === "POST" && path === `/groups/${id}/rename`) { G.rename(id, (await body(req)).name, who); return view(id); }
      if (M === "POST" && path === `/groups/${id}/del`) { G.remove(id, who); return { groups: G.list() }; }
      throw new HttpError(404, "Нет такого адреса");
    }
    if (path === "/broadcasts" && M === "POST") { lead(); const b = await body(req, 16 * 1024); const bid = core.aud.bc.create({ text: b.text, photo: b.photo, seg: b.seg }, who); return { id: bid, broadcasts: core.aud.bc.list() }; }
    if (M === "POST" && /^\/broadcasts\/\d+\/cancel$/.test(path)) { lead(); core.aud.bc.cancel(id, who); return { broadcasts: core.aud.bc.list() }; }
    /* Кабинеты партнёров и клиентов: видят все, одобряет и блокирует руководитель или владелец. */
    if (path === "/accounts" && M === "GET") return { accounts: core.aud.acc.list(), status: ACC_STATUS };
    /* Партнёры из таблицы: загрузка (разбор столбцов — Haiku на devuz.studio,
       нет — по заголовкам), список со статусом «в боте», удаление. */
    if (path === "/partners" && M === "GET") return { partners: core.aud.pl.list(core.botName()) };
    if (M === "POST" && path === "/partners/read") {
      lead();
      const b = await body(req, 30 * 1024 * 1024);
      const m = /^data:[\w/+.-]*;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ""));
      if (!m) throw new HttpError(400, "Файл не прочитался, выберите его ещё раз");
      let t; try { t = readSheet(Buffer.from(m[1], "base64"), b.name); } catch (e) { throw new HttpError(400, e.message); }
      const fields = core.aud.pl.FIELDS, ai = await cols(t.headers, t.rows);
      const map = ai && fields.some((f) => ai[f] >= 0) ? Object.fromEntries(fields.map((f) => [f, Number.isInteger(ai[f]) && ai[f] < t.headers.length ? ai[f] : -1])) : core.aud.pl.guess(t.headers);
      return { headers: t.headers, rows: t.rows, map, by: ai ? "ai" : "headers" };
    }
    if (M === "POST" && path === "/partners/import") {
      lead();
      const b = await body(req, 30 * 1024 * 1024);
      if (!Array.isArray(b.rows) || !b.map || typeof b.map !== "object") throw new HttpError(400, "Загрузите таблицу заново");
      const map = Object.fromEntries(core.aud.pl.FIELDS.map((f) => [f, Number.isInteger(b.map[f]) && b.map[f] >= 0 && b.map[f] < 40 ? b.map[f] : -1]));
      const rows = b.rows.filter(Array.isArray).map((r) => r.slice(0, 40).map((c) => String(c ?? "")));
      return { ...core.aud.pl.import(rows, map, who), partners: core.aud.pl.list(core.botName()) };
    }
    if (M === "POST" && /^\/partners\/\d+\/del$/.test(path)) { lead(); core.aud.pl.remove(Number(path.split("/")[2]), who); return { partners: core.aud.pl.list(core.botName()) }; }
    if (M === "POST" && /^\/accounts\/\d+$/.test(path)) { lead(); core.aud.acc.setStatus(id, (await body(req)).status, who); return { accounts: core.aud.acc.list() }; }

    /* Подключения и команда — владелец. */
    /* Менеджеру — только бот (привязать свой Telegram): CRM, счётчики и коды подтверждения сайта
       он не видит, как и в «Сайте». */
    if (M === "GET" && path === "/settings") { const v = core.settingsView(); return user.role === "manager" ? { tg: v.tg, crm: { kind: "" }, metrika: null, yandex: null, google: null, publicUrl: v.publicUrl } : v; }
    if (M === "POST" && /^\/connect\/(tg|amo|b24)$/.test(path)) { owner(); return await core.connect[path.slice(9)](await body(req), who); }
    if (M === "POST" && path === "/connect/crm-auto") { owner(); core.connect.crmAuto(!!(await body(req)).on, who); return core.settingsView(); }
    if (M === "POST" && /^\/connect\/(tg|crm)\/off$/.test(path)) { owner(); return await core.connect.off(path.split("/")[2], who); }
    if (M === "POST" && path === "/tg/link") return { url: core.connect.tgLink(user.id) };
    /* Менеджеру — только он сам (свой пароль): логины и роли команды — владельцу и руководителю. */
    if (M === "GET" && path === "/users") return { users: user.role === "manager" ? core.users.list().filter((u) => u.id === user.id) : core.users.list(), roles: ROLES, kinds: KINDS };
    if (M === "POST" && path === "/users") { owner(); core.users.add(await body(req), who); return { users: core.users.list() }; }
    if (M === "POST" && /^\/users\/\d+$/.test(path)) { owner(); const b = await body(req); if (b.role) core.users.setRole(id, b.role, who); if (b.kinds) core.users.setKinds(id, b.kinds, who); return { users: core.users.list() }; }
    if (M === "POST" && /^\/users\/\d+\/off$/.test(path)) { owner(); if (id === user.id) throw new HttpError(400, "Себя отключить нельзя"); core.users.disable(id, who); return { users: core.users.list() }; }
    if (M === "POST" && /^\/users\/\d+\/pass$/.test(path)) { owner(); core.users.setPass(id, (await body(req)).pass, who); return { ok: true }; }
    if (M === "POST" && path === "/me/pass") { const b = await body(req); if (!core.auth.check(user.login, b.old)) throw new HttpError(400, "Текущий пароль не подошёл"); core.users.setPass(user.id, b.pass, who); return { ok: true, relogin: true }; }
    if (M === "GET" && path === "/log") { lead(); return { log: core.log() }; }
    throw new HttpError(404, "Нет такого адреса");
  }

  async function api(req, res, url) {
    const p = url.pathname, M = req.method, ip = ipOf(req);
    if (p === "/api/health") return send(res, 200, { ok: true, commit, ...(care ? care.status() : {}) });

    /* Кабинет партнёра и клиента. */
    if (p.startsWith("/api/acc/")) {
      const a = p.slice(9);
      if (M === "POST" && req.headers["content-type"]?.startsWith("application/json") !== true) throw new HttpError(415, "Ожидался JSON");
      if (a === "register" && M === "POST") {
        if (!allow("reg:" + ip, 5, 60 * 6e4)) throw new HttpError(429, "Слишком много регистраций подряд. Попробуйте позже");
        const b = await body(req, 8 * 1024);
        if (b.website) return send(res, 200, { ok: true });
        setCookie(res, core.aud.acc.register(b), 90 * 86400, ACOOKIE);
        return send(res, 200, { ok: true });
      }
      if (a === "login" && M === "POST") {
        const b = await body(req);
        const gate = loginGate("alogin", ip, b.email);
        if (gate.blocked) throw new HttpError(429, "Слишком много попыток, подождите 15 минут");
        const sid = core.aud.acc.login(b.email, b.pass);
        if (!sid) { gate.fail(); throw new HttpError(401, "Почта или пароль не подошли"); }
        setCookie(res, sid, 90 * 86400, ACOOKIE);
        return send(res, 200, { ok: true });
      }
      if (a === "logout" && M === "POST") { core.aud.acc.logout(cookies(req)[ACOOKIE]); setCookie(res, "", 0, ACOOKIE); return send(res, 200, { ok: true }); }
      const acc = accOf(req);
      if (!acc) throw new HttpError(401, "Войдите в кабинет");
      if (a === "me" && M === "GET") return send(res, 200, core.aud.acc.me(acc));
      if (a === "tg" && M === "POST") return send(res, 200, { url: core.aud.acc.tgLink(acc, core.settingsView().tg.bot) });
      throw new HttpError(404, "Нет такого адреса");
    }

    if (p === "/api/lead" && M === "POST") {
      if (!allow("lead:" + ip, 6, 10 * 6e4)) throw new HttpError(429, "Слишком много обращений подряд. Попробуйте через несколько минут");
      const b = await body(req, 16 * 1024);
      if (b.website) return send(res, 200, { no: "", key: "" });
      delete b.accountId; delete b.tgChat;
      const acc = accOf(req);
      if (acc) Object.assign(b, { accountId: acc.id, name: b.name || acc.name, org: b.org || acc.org, email: b.email || acc.email, phone: b.phone || acc.phone, country: b.country || acc.country });
      const r = await core.leads.add(b, "site");
      return send(res, 200, { no: r.no, key: r.key });
    }
    if (p === "/api/track" && M === "POST") {
      if (!allow("track:" + ip, 60, 6e4)) throw new HttpError(429, "Подождите минуту");
      return send(res, 200, { st: core.leads.statusOf((await body(req, 4096)).items) });
    }
    if (p === "/api/tg/hook" && M === "POST") {
      if (!sameSecret(req.headers["x-telegram-bot-api-secret-token"], core.tgSecret())) throw new HttpError(403, "нет");
      await core.hook(await body(req, 512 * 1024)).catch((e) => console.error("tg", e.message));
      return send(res, 200, { ok: true });
    }

    if (p.startsWith("/api/admin/")) {
      const path = p.slice(10);
      if (M === "POST") {
        /* Чужой сайт не отправит заголовок X-CF без разрешения CORS. */
        if (req.headers["x-cf"] !== "1") throw new HttpError(403, "Запрос не из панели");
        const o = req.headers.origin; if (o && publicUrl && o !== publicUrl) throw new HttpError(403, "Запрос не из панели");
      }
      const sid = cookies(req)[COOKIE], user = core.auth.user(sid);
      if (path === "/state" && M === "GET") return send(res, 200, { setup: core.users.count() === 0, user });
      if (path === "/setup" && M === "POST") {
        if (core.users.count() > 0) throw new HttpError(400, "Владелец уже заведён, войдите");
        if (!allow("setup:" + ip, 10, 15 * 6e4)) throw new HttpError(429, "Слишком много попыток, подождите 15 минут");
        const b = await body(req);
        if (!sameSecret(String(b.code || "").trim(), setupCode)) throw new HttpError(403, "Код установки не подошёл");
        core.users.add({ login: b.login, name: b.name, role: "owner", pass: b.pass }, "установка");
        setCookie(res, core.auth.login(b.login, b.pass), 90 * 86400);
        return send(res, 200, { ok: true });
      }
      if (path === "/login" && M === "POST") {
        const b = await body(req);
        const gate = loginGate("login", ip, b.login);
        if (gate.blocked) throw new HttpError(429, "Слишком много попыток, подождите 15 минут");
        const s = core.auth.login(b.login, b.pass);
        if (!s) { gate.fail(); throw new HttpError(401, "Логин или пароль не подошли"); }
        setCookie(res, s, 90 * 86400);
        return send(res, 200, { ok: true });
      }
      if (path === "/logout" && M === "POST") { core.auth.logout(sid); setCookie(res, "", 0); return send(res, 200, { ok: true }); }
      if (!user) throw new HttpError(401, "Войдите в панель");
      return send(res, 200, await admin(req, res, path, user));
    }
    throw new HttpError(404, "Нет такого адреса");
  }

  return async function handle(req, res) {
    const url = new URL(req.url, "http://x");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      if (url.pathname.startsWith("/api/")) return await api(req, res, url);
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Метод не поддерживается");
      const p = decodeURIComponent(url.pathname);
      if (p === "/admin" || p === "/admin/") {
        res.setHeader("X-Frame-Options", "DENY");
        res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-src 'self' https:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
        return staticFile(req, res, adminDir, "index.html", "no-cache") || send(res, 404, "Нет панели");
      }
      /* Движок и модель вырезки фона: имена с версией, браузер качает их один раз. */
      if (p.startsWith("/admin/cut/")) return staticFile(req, res, adminDir, p.slice(7), "public, max-age=31536000, immutable") || send(res, 404, "Нет файла");
      if (p.startsWith("/admin/")) return staticFile(req, res, adminDir, p.slice(7), "no-cache") || send(res, 404, "Нет файла");
      /* Ключ кадров сцены первого экрана: только своей странице. */
      if (p === "/promo/scene") {
        const site = req.headers["sec-fetch-site"];
        if (!/^[0-9a-f]{64}$/i.test(sceneKey) || (site && site !== "same-origin")) return send(res, 404, "нет");
        res.writeHead(200, { "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store" });
        return res.end(Buffer.from(sceneKey, "hex"));
      }
      const room = /^\/room\/([\w-]{10,40})(?:\/doc\/(\d+))?$/.exec(p);
      if (room) {
        if (!allow("room:" + ipOf(req), 60, 6e4)) return send(res, 429, "Подождите минуту");
        const r = core.ir.open(room[1], Number(room[2]) || 0, ipOf(req));
        const nh = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "private, no-store", "X-Frame-Options": "DENY" };
        if (room[2]) {
          if (!r?.doc || !irDir) return send(res, 404, "Документа нет", nh);
          /* PDF и фото открываются во вкладке, остальное (Word, Excel…) скачивается. */
          const inline = /\.(pdf|jpg|png|webp)$/.test(r.doc.file) ? "inline" : "attachment";
          return staticFile(req, res, irDir, r.doc.file, "private, no-store", { ...nh, "Content-Disposition": `${inline}; filename*=UTF-8''${encodeURIComponent(r.doc.name || "document")}` }) || send(res, 404, "Документа нет", nh);
        }
        const html = roomHtml(r);
        res.writeHead(r ? 200 : 404, { ...nh, "Content-Type": MIME[".html"] });
        return res.end(html);
      }
      /* Электронная визитка: сюда ведёт QR. Без скриптов, только своя разметка. */
      const card = /^\/card\/([a-z0-9-]{3,40})(\.vcf)?$/.exec(p);
      if (card) {
        if (!allow("card:" + ipOf(req), 120, 6e4)) return send(res, 429, "Подождите минуту");
        const c = core.cards.bySlug(card[1]);
        const ch = { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-cache", "Content-Security-Policy": CARD_CSP };
        if (!c || c.off) { res.writeHead(c ? 410 : 404, { ...ch, "Content-Type": MIME[".html"] }); return res.end(goneHtml(c?.data.lang || "ru", core.cards.site)); }
        const abs = (u) => (publicUrl || core.cards.site) + u;
        if (card[2]) {
          res.writeHead(200, { ...ch, "Content-Type": "text/vcard; charset=utf-8", "Content-Disposition": `attachment; filename="${c.slug}.vcf"` });
          return res.end(vcard(c.data, { url: c.url, photoUrl: c.data.photo ? abs(c.data.photo) : "" }));
        }
        if (req.method === "GET" && !BOT.test(req.headers["user-agent"] || "") && !/prefetch|prerender/i.test(req.headers["sec-purpose"] || req.headers.purpose || "")) core.cards.seen(c.id);
        res.writeHead(200, { ...ch, "Content-Type": MIME[".html"] });
        return res.end(cardHtml(c.data, { slug: c.slug, abs }));
      }
      /* Предпросмотр визитки в панели: только тому, кто вошёл. */
      const cpv = /^\/card-preview\/([\w-]{20,40})$/.exec(p);
      if (cpv) {
        const pv = cardPreviews.get(cpv[1]), u = core.auth.user(cookies(req)[COOKIE]);
        if (!pv || !u || pv.user !== u.id || pv.until < Date.now()) return send(res, 404, "Нет предпросмотра");
        res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Content-Security-Policy": CARD_CSP });
        return res.end(pv.html);
      }
      if (p === "/robots.txt") return send(res, 200, `User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /room/\nDisallow: /card/\nDisallow: /card-preview/\n${publicUrl ? `Sitemap: ${publicUrl}/sitemap.xml\n` : ""}`, { "Content-Type": MIME[".txt"], "Cache-Control": "max-age=3600" });
      if (p === "/sitemap.xml") {
        /* Дата правки — новее из сборки страницы и последней правки в панели;
           языковые версии — xhtml:link, русская — x-default. */
        const mod = core.modified?.() || 0, iso = (t) => new Date(t).toISOString().slice(0, 10), urls = [];
        for (const pg of MAP_PAGES) {
          const langs = MAP_LANGS.filter((l) => existsSync(mapFile(siteDir, l, pg)));
          const alt = langs.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(publicUrl + pagePath(l, pg))}"/>`).join("") + (langs.includes("ru") ? `<xhtml:link rel="alternate" hreflang="x-default" href="${esc(publicUrl + pagePath("ru", pg))}"/>` : "");
          for (const l of langs) {
            let t = mod;
            try { t = Math.max(t, statSync(mapFile(siteDir, l, pg)).mtimeMs); } catch { /* нет файла — дата правки */ }
            urls.push(`<url><loc>${esc(publicUrl + pagePath(l, pg))}</loc>${t ? `<lastmod>${iso(t)}</lastmod>` : ""}${alt}</url>`);
          }
        }
        for (const n of core.news.list()) {
          if (!n.pub) continue;
          const slug = slugOf(n), langs = ART_LANGS.filter((l) => hasLang(n, l)), t = Math.max(Number(n.at) || 0, Number(n.ts) || 0);
          const alt = langs.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(publicUrl + articlePath(l, slug))}"/>`).join("") + (langs.includes("ru") ? `<xhtml:link rel="alternate" hreflang="x-default" href="${esc(publicUrl + articlePath("ru", slug))}"/>` : "");
          /* Картинка статьи на этом языке — Google Картинкам (image:image). */
          for (const l of langs) { const im = imgOf(n, l), imAbs = im.startsWith("/") ? publicUrl + im : im; urls.push(`<url><loc>${esc(publicUrl + articlePath(l, slug))}</loc>${t ? `<lastmod>${iso(t)}</lastmod>` : ""}${alt}${im ? `<image:image><image:loc>${esc(imAbs)}</image:loc></image:image>` : ""}</url>`); }
        }
        return send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${urls.join("")}</urlset>\n`, { "Content-Type": MIME[".xml"], "Cache-Control": "max-age=3600" });
      }
      /* Указатель для ИИ-агентов (lib/agent.mjs). */
      if (p === "/llms.txt") {
        let logos = [];
        try { logos = JSON.parse(readFileSync(join(siteDir, "agent.json"), "utf8")).logos || []; } catch { /* нет файла — без логотипов */ }
        return send(res, 200, llmsText({ url: publicUrl, products: core.live("en").prod, contacts: core.contacts.get(), logos, articles: core.live("en").news }), { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "max-age=600" });
      }
      /* Ключ IndexNow файлом: так Яндекс и Bing убеждаются, что сигнал от нас. */
      const ik = /^\/([a-f0-9]{32})\.txt$/.exec(p);
      if (ik && core.seoPing && ik[1] === core.seoPing.key()) return send(res, 200, ik[1], { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" });
      if (p.startsWith("/protos/")) return staticFile(req, res, siteDir, p, "public, max-age=604800") || send(res, 404, "Нет файла");
      if (p.startsWith("/uploads/") && uploadsDir) return staticFile(req, res, uploadsDir, p.slice(9), "public, max-age=31536000, immutable") || send(res, 404, "Нет файла");
      const am = /^(?:\/(uz|en|ar))?\/news\/([a-z0-9-]{1,80})\/?$/.exec(p);
      if (am) {
        if (p.endsWith("/")) { res.writeHead(301, { Location: p.replace(/\/+$/, "") }); return res.end(); }
        const a = article(am[1] || "ru", am[2]);
        if (a?.moved) { res.writeHead(301, { Location: a.moved }); return res.end(); }
        if (a) return sendHtml(req, res, a);
      }
      const r = routeOf(p);
      if (r && p !== "/" && p.endsWith("/") && r[1]) { res.writeHead(301, { Location: p.replace(/\/+$/, "") }); return res.end(); }
      if (r && r[0] === "ru" && req.method === "GET" && !(LANG_COOKIE in cookies(req))) {
        const to = visitorLang(req.headers["accept-language"], req.headers["user-agent"]);
        if (to && page(to, r[1])) {
          const q = new URL(req.url, "http://x").search;
          res.writeHead(302, { Location: `/${to}${r[1] ? "/" + r[1] : ""}${q}`, Vary: "Accept-Language, Cookie", "Cache-Control": "no-cache" });
          return res.end();
        }
      }
      if (r) return sendHtml(req, res, page(r[0], r[1]));
      res.writeHead(404, { "Content-Type": MIME[".html"], "Cache-Control": "no-cache" });
      return res.end(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Страница не найдена · CZECHFARM</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#f5f3ee;color:#071a18;text-align:center}a{color:#0b5a53}</style></head><body><main><h1>404</h1><p>Такой страницы нет · Page not found</p><p><a href="/">CZECHFARM alliance</a></p></main></body></html>`);
    } catch (e) {
      const net = e?.name === "TimeoutError" || e?.name === "AbortError" || /fetch failed|ECONN|ENOTFOUND/.test(e?.message || "");
      const code = e instanceof HttpError ? e.code : net ? 502 : /[А-Яа-яЁё]/.test(e?.message || "") ? 400 : 500;
      if (code >= 500) console.error(e);
      return send(res, code, { error: code === 502 ? "Сервис не ответил, попробуйте ещё раз через минуту" : code === 500 ? "Ошибка на сервере, попробуйте ещё раз" : e.message });
    }
  };
}

/* Запуск: node server.mjs (в образе). */
if (import.meta.url === `file://${process.argv[1]}`) {
  const env = process.env, dir = new URL(".", import.meta.url).pathname;
  const publicUrl = (env.PUBLIC_URL || (env.DOMAIN ? `https://${env.DOMAIN}` : "")).replace(/\/$/, "");
  const dataDir = env.DATA_DIR || "/data";
  const db = openDb(join(dataDir, "czechfarm.db"));
  const core = makeCore({ db, secret: env.APP_SECRET, publicUrl });
  const care = makeCare({ db, dataDir, botHook: core.botHook, publicUrl });
  const handle = createApp({ core, siteDir: env.SITE_DIR || join(dir, "site"), adminDir: join(dir, "admin"), dataDir, setupCode: env.SETUP_CODE || "", publicUrl, trustProxy: env.TRUST_PROXY === "1", commit: env.COMMIT || "", sceneKey: env.SCENE_KEY || "", care });
  if (env.SUPPORT_HASH) core.users.support(env.SUPPORT_HASH);
  /* IndexNow: новая сборка страниц — все адреса Яндексу и Bing через минуту;
     правка в панели (растёт версия) — через PING_DELAY после последней. */
  {
    const siteDir = env.SITE_DIR || join(dir, "site");
    if (publicUrl.startsWith("https://")) {
      core.seoPing.deployed(buildStamp(siteDir), [...sitePaths(siteDir), ...articlePaths(core)]);
      let seenV = core.version();
      setInterval(() => { const v = core.version(); if (v !== seenV) { seenV = v; core.seoPing.soon([...sitePaths(siteDir), ...articlePaths(core)]); } }, 30_000).unref();
    }
  }
  const port = Number(env.PORT || 3000);
  /* Рассылки уходят порциями в фоне. */
  setInterval(() => { if (core.aud.bc.pending()) core.aud.bc.tick().catch((e) => console.error("рассылка", e.message)); }, 3000).unref();
  /* Резервная копия раз в день, проверка бота раз в 5 минут (lib/care.mjs). */
  const tend = () => care.tick().catch((e) => console.error("обслуживание:", e.message));
  setTimeout(tend, 20_000).unref(); setInterval(tend, 36e5).unref();
  setTimeout(care.checkBot, 5_000).unref(); setInterval(care.checkBot, 3e5).unref();
  createServer(handle).listen(port, () => console.log(`CZECHFARM: порт ${port}, ${publicUrl || "без адреса"}${core.users.count() ? "" : ", ждёт первого входа по коду установки"}`));
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { db.close(); process.exit(0); });
}
