#!/usr/bin/env node
import { readFileSync } from "node:fs";
/* Статьи «Новостей» czechfarm.org: проверка текста, сверка Google Trends и
   публикация через панель сайта (вход техподдержки DevUz).

   Владелец DevUz, 30.11.2026: «В день выкладываем 1 статью, перед размещением
   обязательно свериться по ключевым и популярным запросам гугл трендс по этой
   нише. Делаем на всех языках, к которым у нас есть сайт».

     node scripts/czechfarm-news.mjs check   docs/czechfarm-news/01-….mjs
     node scripts/czechfarm-news.mjs trends  docs/czechfarm-news/01-….mjs
     CF_PASS=… node scripts/czechfarm-news.mjs publish docs/czechfarm-news/01-….mjs

   publish: CF_URL (по умолчанию https://czechfarm.org), CF_LOGIN (devuz-support),
   CF_PASS — пароль техподдержки из хранилища (app.CZECHFARM_SUPPORT_PASS).
   Пароль, куки и ответы панели в вывод не печатаются: журнал задачи открытый. */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const LANGS = ["ru", "uz", "en", "ar"];
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+){0,12}$/;
const DASH = /[—–]| - /;
const STAMPS = /не просто|погрузитесь|уникальн|инновационн|индивидуальный подход|на новый уровень|идеальное решение|в самом сердце|seamless|cutting-edge|game-chang|noyob|kashf eting/i;

export function problems(a) {
  const out = [];
  if (!SLUG.test(a.slug || "")) out.push("адрес статьи");
  for (const l of LANGS) {
    const x = a[l];
    if (!x?.title || !x?.body) { out.push(`${l}: нет заголовка или текста`); continue; }
    const all = `${x.title}\n${x.desc || ""}\n${x.body}`;
    if (DASH.test(all)) out.push(`${l}: длинное тире или « - »`);
    if (STAMPS.test(all)) out.push(`${l}: штамп ИИ`);
    if (l !== "ru" && /[А-Яа-яЁё]/.test(all)) out.push(`${l}: кириллица в тексте`);
    if (l === "ar" && (all.match(/[؀-ۿ]/g) || []).length < all.length / 3) out.push("ar: мало арабского текста");
    if ((x.desc || "").length > 170) out.push(`${l}: описание длиннее 170 знаков (${x.desc.length})`);
    if (x.title.length > 110) out.push(`${l}: заголовок длиннее 110 знаков`);
    for (const m of x.body.matchAll(/\]\(([^)]+)\)/g)) {
      const u = m[1];
      if (!/^https:\/\//.test(u) && !/^\/[\w\-/#]*$/.test(u)) out.push(`${l}: ссылка ${u}`);
      if (u.startsWith("/") && l !== "ru" && !u.startsWith(`/${l}/`)) out.push(`${l}: внутренняя ссылка не на свой язык: ${u}`);
    }
    if (!/\n## /.test("\n" + x.body)) out.push(`${l}: нет подзаголовков`);
  }
  return out;
}

async function load(file) {
  return (await import(pathToFileURL(resolve(file)).href)).default;
}

/* Google Trends, Узбекистан: популярные и растущие запросы вместе с ключом. */
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const tj = (t) => JSON.parse(t.slice(t.search(/[[{]/)));
async function related(keyword, geo = "UZ", time = "today 12-m") {
  const home = await fetch(`https://trends.google.com/trends/?geo=${geo}&hl=ru`, { headers: { "user-agent": UA } });
  const cookie = home.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const H = { "user-agent": UA, cookie, "accept-language": "ru-RU,ru;q=0.9" };
  const req = { comparisonItem: [{ keyword, geo, time }], category: 0, property: "" };
  const ex = await fetch(`https://trends.google.com/trends/api/explore?hl=ru&tz=-300&req=${encodeURIComponent(JSON.stringify(req))}`, { headers: H });
  if (!ex.ok) return { error: `Trends ответил ${ex.status}` };
  const w = (tj(await ex.text()).widgets || []).find((x) => x.id === "RELATED_QUERIES");
  if (!w) return { error: "нет данных" };
  const r = await fetch(`https://trends.google.com/trends/api/widgetdata/relatedsearches?hl=ru&tz=-300&req=${encodeURIComponent(JSON.stringify(w.request))}&token=${w.token}`, { headers: H });
  if (!r.ok) return { error: `Trends ответил ${r.status}` };
  const L = tj(await r.text()).default?.rankedList || [];
  return { top: (L[0]?.rankedKeyword || []).map((k) => `${k.query} (${k.value})`), rising: (L[1]?.rankedKeyword || []).map((k) => `${k.query} (${k.formattedValue})`) };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function trends(a) {
  for (const k of a.keywords || []) {
    let res = null;
    for (let i = 0; i < 3; i++) { res = await related(k).catch((e) => ({ error: e.message })); if (!/429/.test(res.error || "")) break; await wait(15_000); }
    console.log(`\n== ${k}`);
    if (res.error) console.log(`  ${res.error}`);
    else { console.log(`  популярные: ${res.top.slice(0, 12).join(", ") || "нет"}`); console.log(`  растущие:   ${res.rising.slice(0, 10).join(", ") || "нет"}`); }
    await wait(10_000);
  }
}

async function publish(a) {
  const base = (process.env.CF_URL || "https://czechfarm.org").replace(/\/$/, "");
  const login = process.env.CF_LOGIN || "devuz-support", pass = process.env.CF_PASS || "";
  if (!pass) throw new Error("нет CF_PASS");
  let cookie = "";
  const api = async (path, body) => {
    const r = await fetch(base + "/api/admin" + path, { method: body ? "POST" : "GET", headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { "Content-Type": "application/json", "X-CF": "1", Origin: base } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${path}: ${r.status} ${j.error || ""}`.trim());
    return j;
  };
  await api("/login", { login, pass });
  const list = (await api("/news")).news || [];
  const prev = list.find((n) => n.slug === a.slug);
  /* CF_COVER — файл обложки (webp, png, jpg): грузится в /uploads и становится картинкой статьи и превью ссылки. */
  let img = prev?.img || a.img || "";
  if (process.env.CF_COVER) {
    const buf = readFileSync(process.env.CF_COVER), ext = process.env.CF_COVER.split(".").pop().toLowerCase();
    img = (await api("/upload", { data: `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${buf.toString("base64")}` })).url;
    console.log(`обложка: ${img}`);
  }
  const body = { slug: a.slug, img, ts: prev?.ts || Date.now() };
  for (const l of LANGS) body[l] = { title: a[l].title, body: a[l].body, desc: a[l].desc || "" };
  /* CF_COVERS=1 — обложки с заголовком на языке статьи (scripts/czechfarm-news-covers.mjs);
     сайт отдаёт их из сборки, поэтому сначала выкатка с файлами, потом publish. */
  if (process.env.CF_COVERS) for (const l of LANGS) {
    const p = `/protos/chechfarm/news/${a.slug}-${l}.webp`, r = await fetch(base + p, { method: "HEAD" });
    if (!r.ok) throw new Error(`обложки ${p} нет на сайте (${r.status}): сначала выкатка`);
    body[l].img = p;
  }
  const saved = await api("/news" + (prev ? "/" + prev.id : ""), body);
  const id = saved.id || prev?.id;
  if (!prev?.pub) await api(`/news/${id}/pub`, {});
  await api("/logout", {}).catch(() => {});
  console.log(`${prev ? "обновлена" : "опубликована"} статья № ${id}`);
  for (const l of LANGS) {
    const path = `${l === "ru" ? "" : "/" + l}/news/${a.slug}`;
    const r = await fetch(base + path, { redirect: "manual" });
    console.log(`  ${path}: ${r.status}`);
  }
  const map = await (await fetch(base + "/sitemap.xml")).text();
  console.log(`  в карте сайта: ${map.includes(`/news/${a.slug}<`) ? "да" : "нет"}`);
}

const [cmd, file] = process.argv.slice(2);
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!cmd || !file) { console.log("node scripts/czechfarm-news.mjs check|trends|publish <файл статьи>"); process.exit(1); }
  const a = await load(file);
  const p = problems(a);
  if (cmd === "check" || p.length) { console.log(p.length ? "Проблемы:\n- " + p.join("\n- ") : "Чисто"); if (p.length) process.exit(1); }
  if (cmd === "trends") await trends(a);
  if (cmd === "publish") await publish(a);
}
