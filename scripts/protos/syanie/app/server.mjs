/* Сервер сайта «Сияние Севера» на сервере клиники: сайт, админка и вебхуки
   одним процессом на node:http, без фреймворка. Образ собирает GitHub
   (.github/workflows/syanie-app.yml), сервер клиники его только запускает. */
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { createReadStream, existsSync, statSync, readFileSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { extname, join, normalize, resolve, sep } from "node:path";
import { openDb } from "./lib/db.mjs";
import { makeCore, ROLES } from "./lib/core.mjs";
import { sameSecret } from "./lib/crypt.mjs";
import { GONE_SINCE, hackedPage, oldPage } from "./lib/old-urls.mjs";
import { verifyFile } from "./lib/verify.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".mp4": "video/mp4", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".pdf": "application/pdf",
};
const COOKIE = "sy_s";

/* Простой счётчик попыток по ключу: окно и потолок. */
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

export function createApp({ core, siteDir, adminDir, uploadsDir = "", setupCode = "", publicUrl = "", trustProxy = false, commit = "" }) {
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
  /* Адрес посетителя — последний в X-Forwarded-For: его дописал наш прокси (Caddy, nginx
     выкатки или веб-сервер компании). Первые адреса присылает сам посетитель — по ним
     пределы входа и заявок обходились подменой заголовка. */
  const ipOf = (req) => (trustProxy && String(req.headers["x-forwarded-for"] || "").split(",").map((x) => x.trim()).filter(Boolean).pop()) || req.socket.remoteAddress || "?";
  const cookies = (req) => Object.fromEntries(String(req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).filter((x) => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]));
  const secure = publicUrl.startsWith("https://");
  const setCookie = (res, v, age) => res.setHeader("Set-Cookie", `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? "; Secure" : ""}`);

  function send(res, code, body, headers = {}) {
    const json = typeof body !== "string";
    res.writeHead(code, { "Content-Type": json ? MIME[".json"] : "text/plain; charset=utf-8", "Cache-Control": "no-store", ...headers });
    res.end(json ? JSON.stringify(body) : body);
  }

  async function body(req, limit = 64 * 1024) {
    let size = 0; const parts = [];
    for await (const ch of req) { size += ch.length; if (size > limit) throw new HttpError(413, "Слишком большой запрос"); parts.push(ch); }
    if (!size) return {};
    try { return JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { throw new HttpError(400, "Ожидался JSON"); }
  }

  function staticFile(req, res, root, rel, cache) {
    const base = resolve(root), file = normalize(join(base, rel));
    if (file !== base && !file.startsWith(base + sep)) return false;
    if (!existsSync(file) || !statSync(file).isFile()) return false;
    const st = statSync(file), type = MIME[extname(file).toLowerCase()] || "application/octet-stream";
    const h = { "Content-Type": type, "Cache-Control": cache, "Accept-Ranges": "bytes", "Last-Modified": st.mtime.toUTCString(), "X-Content-Type-Options": "nosniff" };
    /* Видео на iPhone идёт кусками: без Range Safari его не играет. */
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
    if (m && (m[1] || m[2])) {
      let a = m[1] ? Number(m[1]) : st.size - Number(m[2]), b = m[1] && m[2] ? Number(m[2]) : st.size - 1;
      if (a < 0) a = 0;
      if (a >= st.size || b < a) { res.writeHead(416, { "Content-Range": `bytes */${st.size}` }); res.end(); return true; }
      b = Math.min(b, st.size - 1);
      res.writeHead(206, { ...h, "Content-Range": `bytes ${a}-${b}/${st.size}`, "Content-Length": b - a + 1 });
      if (req.method === "HEAD") return res.end(), true;
      createReadStream(file, { start: a, end: b }).pipe(res); return true;
    }
    res.writeHead(200, { ...h, "Content-Length": st.size });
    if (req.method === "HEAD") return res.end(), true;
    createReadStream(file).pipe(res); return true;
  }

  /* Страницы сайта: собранные с правками клиники (core.site.pages) или, без
     сборщика, файлы из образа. Ключ страницы — её адрес без «/» (index —
     главная, notFound — 404), файл — <ключ>.html. Адрес сайта (__SITE_URL__ в
     canonical и og) ставим из PUBLIC_URL, сжатую копию держим рядом до
     следующей правки. */
  const fileOf = (key) => (key === "notFound" ? "404.html" : key + ".html");
  let pages = new Map(), seen = 0, keys = null;
  /* Какие страницы есть: из сборки или из файлов образа. */
  function pageKeys() {
    const v = core.site?.on() ? core.site.version() : 0;
    if (v !== seen) { pages = new Map(); keys = null; seen = v; }
    if (!keys) {
      const live = v ? core.site.pages() : null;
      keys = live ? Object.keys(live).filter((k) => typeof live[k] === "string")
        : existsSync(siteDir) ? readdirSync(siteDir).filter((f) => /^[a-z0-9-]+\.html$/.test(f)).map((f) => (f === "404.html" ? "notFound" : f.slice(0, -5))) : [];
    }
    return keys;
  }
  function page(key) {
    pageKeys();
    const name = fileOf(key);
    if (!pages.has(key)) {
      const live = seen ? core.site.pages() : null, f = join(siteDir, name);
      const raw = live ? live[key] || "" : existsSync(f) ? readFileSync(f, "utf8") : "";
      const html = raw.split("__SITE_URL__").join(publicUrl);
      const mod = html && core.site?.modified ? core.site.modified(name, createHash("sha256").update(html).digest("hex").slice(0, 16)) : Date.now();
      pages.set(key, html && { html, gz: gzipSync(html), mod });
    }
    return pages.get(key);
  }
  /* Адрес → страница: «/» — главная, «/ceny» — ceny. */
  const keyOf = (p) => (p === "/" || p === "/index.html" ? "index" : /^\/[a-z0-9-]+$/.test(p) && p !== "/notFound" && p !== "/index" && pageKeys().includes(p.slice(1)) ? p.slice(1) : null);

  /* Фото из админки: JPG, PNG или WebP до 3 МБ; документы клиники (лицензия,
     правила, договор) — ещё и PDF до 10 МБ. Имя — хеш содержимого. */
  function saveUpload(dataUrl) {
    if (!uploadsDir) throw new HttpError(400, "Загрузка фото работает на сервере клиники");
    const m = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
    if (!m) throw new HttpError(400, "Нужно фото JPG, PNG или WebP, документ — PDF");
    const buf = Buffer.from(m[2], "base64"), pdf = m[1] === "application/pdf";
    if (buf.length > (pdf ? 10 : 3) * 1024 * 1024) throw new HttpError(400, pdf ? "Документ больше 10 МБ: сожмите его" : "Фото больше 3 МБ: уменьшите его");
    const ext = pdf ? (buf.subarray(0, 5).toString() === "%PDF-" ? "pdf" : "") : buf[0] === 0xff && buf[1] === 0xd8 ? "jpg" : buf.subarray(0, 4).toString("hex") === "89504e47" ? "png" : buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP" ? "webp" : "";
    if (!ext) throw new HttpError(400, pdf ? "Это не PDF" : "Это не фото JPG, PNG или WebP");
    const name = createHash("sha256").update(buf).digest("hex").slice(0, 32) + "." + ext;
    mkdirSync(uploadsDir, { recursive: true });
    if (!existsSync(join(uploadsDir, name))) writeFileSync(join(uploadsDir, name), buf);
    return "/uploads/" + name;
  }
  /* Карта сайта: все страницы с датой последней правки и фото с подписями
     (Google Картинки). */
  const xml = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  function photosOf(html) {
    const out = new Set();
    for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
      const src = (/\ssrc="(\/(?:protos|uploads)\/[^"]+)"/.exec(tag) || [])[1], alt = (/\salt="([^"]*)"/.exec(tag) || [])[1];
      if (src && alt && alt.trim()) out.add(src);
    }
    return [...out].slice(0, 100);
  }
  function sitemap() {
    const order = (k) => (k === "index" ? 0 : 1);
    const urls = pageKeys().filter((k) => k !== "notFound").sort((a, b) => order(a) - order(b)).map((key) => {
      const pg = page(key), loc = key === "index" ? "/" : "/" + key;
      if (!pg) return "";
      const pics = photosOf(pg.html).map((src) => `<image:image><image:loc>${xml(publicUrl + src)}</image:loc></image:image>`).join("");
      return `<url><loc>${xml(publicUrl + loc)}</loc><lastmod>${day(pg.mod)}</lastmod>${pics}</url>`;
    });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${urls.join("")}</urlset>\n`;
  }
  /* Адреса взломанного магазина (gone-urls.txt) — отдельной картой. Её не
     видно в robots.txt: её вручную отправляют в Search Console и Вебмастер,
     чтобы роботы скорее перепроверили эти адреса и увидели 410. Через пару
     месяцев, когда они выпадут из поиска, карту можно убрать. */
  let gone = null;
  function goneMap() {
    if (gone === null) {
      const f = new URL("./lib/gone-urls.txt", import.meta.url);
      const list = existsSync(f) ? readFileSync(f, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && hackedPage(l)) : [];
      gone = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${list.map((l) => `<url><loc>${xml(publicUrl + l)}</loc><lastmod>${GONE_SINCE}</lastmod></url>`).join("")}</urlset>\n`;
    }
    return gone;
  }
  /* Метки рекламы и переходов в адресе — та же страница: Яндексу о них
     говорит Clean-param, Google хватает canonical. */
  const ROBOTS = `User-agent: *\nDisallow: /admin\nDisallow: /api/\nClean-param: utm_source&utm_medium&utm_campaign&utm_content&utm_term&yclid&ysclid&gclid&fbclid&_openstat /\n${publicUrl ? `\nSitemap: ${publicUrl}/sitemap.xml\n` : ""}`;

  function sendPage(req, res, name, code = 200) {
    const pg = page(name);
    if (!pg) return send(res, code, code >= 400 ? "Страница не найдена" : "Сайт ещё собирается");
    const h = { "Content-Type": MIME[".html"], "Cache-Control": "no-cache", Vary: "Accept-Encoding" };
    if (/\bgzip\b/.test(String(req.headers["accept-encoding"] || ""))) { res.writeHead(code, { ...h, "Content-Encoding": "gzip", "Content-Length": pg.gz.length }); return res.end(req.method === "HEAD" ? undefined : pg.gz); }
    res.writeHead(code, { ...h, "Content-Length": Buffer.byteLength(pg.html) }); res.end(req.method === "HEAD" ? undefined : pg.html);
  }

  async function admin(req, res, path, user) {
    const M = req.method, id = Number((/\/(\d+)(?:\/|$)/.exec(path) || [])[1]) || 0, who = user.name;
    const owner = () => { if (user.role !== "owner") throw new HttpError(403, "Это может только главный врач"); };
    if (M === "GET" && path === "/summary") return core.summary();
    if (M === "GET" && path === "/leads") return { leads: core.leads.list(), roles: ROLES };
    if (M === "GET" && /^\/leads\/\d+$/.test(path)) { const l = core.leads.get(id); if (!l) throw new HttpError(404, "Нет такой заявки"); return l; }
    if (M === "POST" && /^\/leads\/\d+$/.test(path)) { const b = await body(req); if (b.status) core.leads.setStatus(id, b.status, who); if (typeof b.note === "string") core.leads.setNote(id, b.note, who); return core.leads.get(id); }
    if (M === "POST" && /^\/leads\/\d+\/amo$/.test(path)) return { deal: await core.leads.toAmo(id, who) };
    if (M === "GET" && path === "/inbox") return { convs: core.inbox.list() };
    if (M === "GET" && /^\/inbox\/\d+$/.test(path)) { const c = core.inbox.get(id); if (!c) throw new HttpError(404, "Нет такого диалога"); return c; }
    if (M === "POST" && /^\/inbox\/\d+$/.test(path)) { const b = await body(req); await core.inbox.reply(id, b.text, who); return core.inbox.get(id); }
    if (M === "POST" && /^\/inbox\/\d+\/lead$/.test(path)) return { lead: await core.inbox.toLead(id, who) };
    if (M === "GET" && path === "/settings") return core.settingsView();
    if (M === "POST" && /^\/connect\/(amo|tg|wz)$/.test(path)) { owner(); const b = await body(req); return await core.connect[path.slice(9)](b, who); }
    if (M === "POST" && /^\/connect\/(amo|tg|wz)\/off$/.test(path)) { owner(); await core.connect.off(path.split("/")[2], who); return core.settingsView(); }
    if (M === "GET" && path === "/amo/pipelines") return { pipelines: await core.connect.amoPipelines() };
    if (M === "POST" && path === "/amo/options") { owner(); await core.connect.amoOptions(await body(req), who); return core.settingsView(); }
    if (M === "POST" && path === "/tg/link") return { url: core.connect.tgLink(user.id) };
    if (M === "GET" && path === "/users") return { users: core.users.list(), roles: ROLES };
    if (M === "POST" && path === "/users") { owner(); const b = await body(req); core.users.add(b, who); return { users: core.users.list() }; }
    if (M === "POST" && /^\/users\/\d+\/off$/.test(path)) { owner(); if (id === user.id) throw new HttpError(400, "Себя отключить нельзя"); core.users.disable(id, who); return { users: core.users.list() }; }
    if (M === "POST" && /^\/users\/\d+\/pass$/.test(path)) { owner(); const b = await body(req); core.users.setPass(id, b.pass, who); return { ok: true }; }
    if (M === "POST" && path === "/me/pass") { const b = await body(req); if (!core.auth.check(user.login, b.old)) throw new HttpError(400, "Текущий пароль не подошёл"); core.users.setPass(user.id, b.pass, who); return { ok: true, relogin: true }; }
    if (M === "GET" && path === "/log") return { log: core.log() };
    /* Сайт: правку содержимого ведёт любой сотрудник (п. 5 техзадания), Метрику — главный врач. */
    if (M === "GET" && path === "/site") return core.site.view();
    if (M === "POST" && path === "/upload") { const b = await body(req, 14 * 1024 * 1024); return { url: saveUpload(b.data) }; }
    if (M === "POST" && path === "/seo") { owner(); return { seo: core.site.setSeo(await body(req), who) }; }
    const sk = /^\/site\/([a-z]+)(\/reset)?$/.exec(path);
    if (M === "POST" && sk) { if (sk[2]) core.site.reset(sk[1], who); else core.site.save(sk[1], (await body(req, 256 * 1024)).value, who); return core.site.view(); }
    throw new HttpError(404, "Нет такого адреса");
  }

  async function api(req, res, url) {
    const p = url.pathname, M = req.method, ip = ipOf(req);
    if (p === "/api/health") return send(res, 200, { ok: true, commit });

    /* ── Сайт: заявки и чат ─────────────────────────────────────── */
    if (p === "/api/lead" && M === "POST") {
      if (!allow("lead:" + ip, 6, 10 * 6e4)) throw new HttpError(429, "Слишком много заявок подряд. Позвоните нам, пожалуйста");
      const b = await body(req, 8 * 1024);
      if (b.website) return send(res, 200, { id: 0, key: "" });
      /* 152-ФЗ: без согласия на обработку данных заявку не принимаем. */
      if (b.consent !== true) throw new HttpError(400, "Отметьте согласие на обработку персональных данных: без него мы не можем принять заявку");
      return send(res, 200, await core.leads.add({ src: b.src, name: b.name, phone: b.phone, what: b.what, wish: b.wish, consent: true, pdv: b.pdv }));
    }
    const ls = /^\/api\/lead\/(\d+)$/.exec(p);
    if (ls && M === "GET") { const st = core.leads.statusFor(Number(ls[1]), url.searchParams.get("k") || ""); return send(res, st ? 200 : 404, st ? { status: st } : { error: "нет" }); }
    if (p === "/api/chat" && M === "POST") {
      if (!allow("chat:" + ip, 30, 10 * 6e4)) throw new HttpError(429, "Слишком много сообщений подряд");
      const b = await body(req, 8 * 1024);
      if (b.consent !== true) throw new HttpError(400, "Отметьте согласие на обработку персональных данных, чтобы написать в чат");
      await core.siteChat.send(b.sid, b.text, b.name, true);
      return send(res, 200, { ok: true });
    }
    if (p === "/api/chat" && M === "GET") {
      if (!allow("poll:" + ip, 120, 6e4)) throw new HttpError(429, "Подождите минуту");
      return send(res, 200, { msgs: core.siteChat.poll(url.searchParams.get("sid") || "", url.searchParams.get("after")) });
    }

    /* ── Вебхуки ─────────────────────────────────────────────────── */
    if (p === "/api/tg/hook" && M === "POST") {
      if (!sameSecret(req.headers["x-telegram-bot-api-secret-token"], core.tgSecret())) throw new HttpError(403, "нет");
      await core.tgUpdate(await body(req, 512 * 1024)).catch((e) => console.error("tg", e.message));
      return send(res, 200, { ok: true });
    }
    const wh = /^\/api\/wazzup\/([\w-]+)$/.exec(p);
    if (wh && M === "POST") {
      if (!sameSecret(wh[1], core.wzSecret())) throw new HttpError(403, "нет");
      await core.wzHook(await body(req, 2 * 1024 * 1024)).catch((e) => console.error("wazzup", e.message));
      return send(res, 200, { ok: true });
    }

    /* ── Админка ─────────────────────────────────────────────────── */
    if (p.startsWith("/api/admin/")) {
      const path = p.slice(10);
      if (M === "POST") {
        /* Чужой сайт не отправит заголовок X-SY без разрешения CORS. */
        if (req.headers["x-sy"] !== "1") throw new HttpError(403, "Запрос не из админки");
        const o = req.headers.origin; if (o && publicUrl && o !== publicUrl) throw new HttpError(403, "Запрос не из админки");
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
      if (!user) throw new HttpError(401, "Войдите в админку");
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
        res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
        return staticFile(req, res, adminDir, "index.html", "no-cache") || send(res, 404, "Нет админки");
      }
      if (p.startsWith("/admin/")) return staticFile(req, res, adminDir, p.slice(7), "no-cache") || send(res, 404, "Нет файла");
      if (p === "/robots.txt") return send(res, 200, ROBOTS, { "Content-Type": MIME[".txt"], "Cache-Control": "max-age=3600" });
      if (p === "/sitemap.xml") return send(res, 200, sitemap(), { "Content-Type": MIME[".xml"], "Cache-Control": "max-age=3600" });
      if (p === "/sitemap-gone.xml") return send(res, 200, goneMap(), { "Content-Type": MIME[".xml"], "Cache-Control": "max-age=86400", "X-Robots-Tag": "noindex" });
      /* Ключ IndexNow: поисковик сверяет его, когда сайт сообщает о правке. */
      const ik = /^\/([a-f0-9]{32})\.txt$/.exec(p);
      if (ik && core.seoPing && ik[1] === core.seoPing.key()) return send(res, 200, ik[1], { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" });
      /* Подтверждение прав в Вебмастере и Search Console (lib/verify.mjs). */
      const proof = verifyFile(p);
      if (proof !== null) return send(res, 200, proof, { "Content-Type": MIME[".html"], "Cache-Control": "no-cache" });
      res.setHeader("X-Frame-Options", "SAMEORIGIN");
      const key = keyOf(p);
      if (key) return sendPage(req, res, key);
      /* Тот же адрес с «/» в конце (так их знали по прежнему сайту) — 301 без неё. */
      if (p.length > 1 && p.endsWith("/") && keyOf(p.replace(/\/+$/, ""))) return send(res, 301, "", { Location: p.replace(/\/+$/, "") + url.search, "Cache-Control": "public, max-age=86400" });
      if (p.startsWith("/protos/")) return staticFile(req, res, siteDir, p, "public, max-age=604800") || send(res, 404, "Нет файла");
      if (p.startsWith("/uploads/") && uploadsDir) return staticFile(req, res, uploadsDir, p.slice(9), "public, max-age=31536000, immutable") || send(res, 404, "Нет файла");
      /* Страницы прежнего сайта клиники — на блок этой страницы (lib/old-urls.mjs). */
      const old = oldPage(p);
      if (old) return send(res, 301, "", { Location: old, "Cache-Control": "public, max-age=86400" });
      if (hackedPage(p)) return sendPage(req, res, "notFound", 410);
      return sendPage(req, res, "notFound", 404);
    } catch (e) {
      /* Наши ошибки написаны по-русски — их показываем; чужие (сеть, код) — нет. */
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
  const db = openDb(join(env.DATA_DIR || "/data", "syanie.db"));
  /* Сборщик сайта — gen.mjs макета в render/ образа: правки из админки сайт видит сразу. */
  const siteDir = env.SITE_DIR || join(dir, "site"), renderDir = env.RENDER_DIR || join(dir, "render");
  let renderer = null;
  if (existsSync(join(renderDir, "gen.mjs"))) {
    Object.assign(process.env, { SY_RENDER: "1", SY_PUB: process.env.SY_PUB || siteDir, SY_LIVE_DIR: process.env.SY_LIVE_DIR || siteDir + "/" });
    try { renderer = await import(join(renderDir, "gen.mjs")); } catch (e) { console.error("сборщик сайта не загрузился, сайт из файлов:", e.message); }
  }
  /* Telegram через devuz.studio: с сервера клиники в России он не отвечает (15.12.2026). */
  const relayBase = (env.DEVUZ_RELAY_BASE || "https://devuz.studio").replace(/\/$/, "");
  const tgRelay = env.DEVUZ_RELAY_TOKEN ? { url: `${relayBase}/api/syanie/tg`, hook: `${relayBase}/api/syanie/tg/hook`, key: env.DEVUZ_RELAY_TOKEN } : null;
  const core = makeCore({ db, secret: env.APP_SECRET, publicUrl, renderer, tgRelay });
  if (env.SUPPORT_HASH) core.users.support(env.SUPPORT_HASH);
  core.tgRehook().then((r) => r !== "skip" && console.log("вебхук Telegram:", r), (e) => console.error("вебхук Telegram:", e.message));
  const handle = createApp({ core, siteDir, adminDir: join(dir, "admin"), uploadsDir: join(env.DATA_DIR || "/data", "uploads"), setupCode: env.SETUP_CODE || "", publicUrl, trustProxy: env.TRUST_PROXY === "1", commit: env.COMMIT || "" });
  const port = Number(env.PORT || 3000);
  createServer(handle).listen(port, () => console.log(`Сияние Севера: порт ${port}, ${publicUrl || "без адреса"}, сборщик сайта: ${renderer ? "да" : "нет"}, Telegram: ${tgRelay ? "через DevUz" : "напрямую"}${core.users.count() ? "" : ", ждёт первого входа по коду установки"}`));
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { db.close(); process.exit(0); });
}
