import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dzIntroSolo } from "../../../lib/proto/dz-video.mjs";
import { C, AT, T, ROLE_KEYS } from "./data.mjs";
import { BASE, ADDONS, OFFER_HOURS, APP as PROG, AI, AI_ROWS, AI_SUPPORT } from "./plan.mjs";
/* Макет K-TUNGSTEN: сайт (ru, en), пульт рудника, комната инвестора. README рядом. */
const DIR = new URL(".", import.meta.url).pathname, IMG = "/protos/ktungsten", ROOT = "__PROTO_BASE__";
const read = (f) => readFileSync(DIR + f, "utf8");
const strip = (s) => s.replace(/\/\*(?!~)[\s\S]*?\*\//g, "");
const min = (s) => strip(s).replace(/\n\s*/g, "");
const json = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const mark = JSON.parse(read("mark.json"));
const SCENE = existsSync(DIR + "scene.json") ? JSON.parse(read("scene.json")) : { n: 2, vn: 0, fps: 24 };
const FONTS = "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Manrope:wght@400;500;600&display=swap";
const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " $";
const SIGN = `<svg class="sg0" viewBox="0 0 36.6 32" aria-hidden="true"><path d="${mark.sign}" fill="currentColor"/></svg>`;
const LOGO = `<svg class="lg0" viewBox="0 0 184.544 32" role="img" aria-label="K-TUNGSTEN"><path d="${mark.sign}" class="lgs"/><path d="${mark.word}" fill="currentColor"/></svg>`;
const ARR = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const btn = (href, t, c = "", x = "") => `<a class="btn ${c}" href="${href}"${x}><span>${t}</span><i>${ARR}</i></a>`;
/** Движок пролёта — срез nek/land.js как есть (CLAUDE.md: «своего не писать»). */
function nekScene() {
  const land = readFileSync(DIR + "../nek/land.js", "utf8"), a = land.indexOf("var hs=$('.hs');"), b = land.indexOf("/* ── Конструктор DevUz");
  if (a < 0 || b < a) throw new Error("nek/land.js изменился: не нашлась сцена пролёта");
  return `(function(){var d=document,w=window,$=function(s,r){return(r||d).querySelector(s)},$$=function(s,r){return[].slice.call((r||d).querySelectorAll(s))};var D={root:K.root,img:K.img,n:K.scene.n,vn:K.scene.vn,fps:K.scene.fps,ch:K.fly};var RM=REDUCED;function cl(x){return x<0?0:x>1?1:x}function pad(n,k){n=String(n);while(n.length<(k||2))n='0'+n;return n}
${strip(land.slice(a, b))}})();`;
}
const HEAD = (lang, title, desc, css, cls, extra = "") => `<!DOCTYPE html>
<html lang="${lang}" class="${cls}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#101318"><title>${title}</title><meta name="description" content="${desc}"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${FONTS}"><style>${css}</style>${extra}</head>`;
const TOF = `<script>try{var c=JSON.parse(localStorage.getItem('kt-cfg-1')||'{}');for(var k in c)if(c[k]===false)document.documentElement.classList.add('off-'+k)}catch(e){}</script>`;
/* Спуск уже видели на первой странице: сайт открывается сразу, спуск по кнопке. */
const SEEN = `<script>try{if(sessionStorage.getItem('kt-fly'))document.documentElement.classList.add('off-fly','seen')}catch(e){}</script>`;
const offCss = ADDONS.map((a) => `.off-${a.id} [data-addon="${a.id}"]`).join(",") + "{display:none!important}";

/** Первой странице не нужны блоки сайта, сайту не нужен конструктор цены. */
function script(hub) {
  const s = read("site.js"), a = s.indexOf("/* ── Лампа"), b = s.indexOf("/* ── Конструктор DevUz");
  if (a < 0 || b < a) throw new Error("site.js изменился");
  return hub ? s.slice(0, a) + s.slice(b) : s.slice(0, b) + "})();";
}
function site(l, hub = false) {
  const t = T[l], TERMS = `https://devuz.studio/${l}/mockup-terms`, other = l === "ru" ? "en" : "ru";
  const fl = hub ? { h1: "Сайт и&nbsp;приложение для K-TUNGSTEN", lead: "Сайт, пульт рудника, приложение «Горизонт» и комната инвестора собраны здесь. Листайте вниз: спуск по скважине приведёт к ним.", skip: "Сразу к проекту", to: "#project", acts: `${btn("#project", "Что внутри", "u")}<a class="ln" href="#offer">Сколько стоит</a>` }
    : { h1: t.h1, lead: t.lead, skip: t.skip, to: "#core", acts: `${btn("#contact", t.ask, "u")}<a class="ln" href="tel:${C.tel}">${C.phone}</a><button type="button" class="ln rep" id="rep">${l === "ru" ? "Показать спуск" : "Play the descent"}</button>` };
  const hero = `<section class="hs" id="top" aria-label="${fl.h1.replace(/&nbsp;/g, " ")}"><div class="hs-in">
<picture><source media="(max-width:899px)" srcset="${IMG}/poster-9.webp"><img class="hs-p" src="${IMG}/poster-16.webp" alt="${t.alt}" fetchpriority="high"></picture>
<canvas aria-hidden="true"></canvas><video muted playsinline preload="none" disablepictureinpicture aria-hidden="true" tabindex="-1"></video><div class="hs-v" aria-hidden="true"></div>
<div class="cp cp0"><h1>${fl.h1}</h1><div class="cb"><p class="lead">${fl.lead}</p><div class="acts">${fl.acts}</div></div></div>
${t.fly.slice(1).map((q, i) => `<div class="cp cpq c${i + 1}"><p>${q}</p></div>`).join("")}
<div class="dp" aria-hidden="true"><i></i></div>
<div class="hs-load" id="hs-load" aria-hidden="true"><span>${t.load}</span><b><span id="hs-n">0</span>%</b><i><u id="hs-b"></u></i></div>
<a class="skip" href="${fl.to}">${fl.skip}${ARR}</a><p class="note">${t.note}</p></div></section>`;
  const core = `<section class="core" id="core" data-addon="lamp"><div class="box" id="box"><img class="day" src="${IMG}/core-day.webp" width="1664" height="936" loading="lazy" alt="${t.core[4]}"><i class="drk" aria-hidden="true"></i><div class="beam" id="beam" aria-hidden="true"><img src="${IMG}/core-uv.webp" width="1664" height="936" loading="lazy" alt=""></div></div>
<div class="w cg"><h2>${t.core[0]}</h2><div><p>${t.core[1]}</p><div class="sw" role="group"><button type="button" id="l1" aria-pressed="true">${t.core[2]}</button><button type="button" id="l0" aria-pressed="false">${t.core[3]}</button></div><p class="sm">${t.core[6]}</p></div></div></section>`;
  const strip5 = (k) => `<img src="${IMG}/line-${k}.webp" width="6200" height="168" loading="lazy" alt="">`;
  const sau = `<section class="sau" id="sautbay"><div class="met" id="met" data-addon="meters"><div class="pin"><div class="mh w"><p class="mn"><b id="mn">${t.met[0]}</b><span>${t.met[1]}</span></p></div>
<div class="rod" aria-hidden="true"><div class="rl" id="rl">${strip5("day")}</div><div class="slot"><div class="rl" id="rl2">${strip5("uv")}</div></div></div>
<div class="w mf"><span>${t.met[4]}</span><i><u id="mb"></u></i><span>${t.met[5]}</span><p>${t.met[2]}</p></div></div></div>
<div class="w sgx"><div class="sx"><h2>${t.sau[0]}</h2><p class="big">${t.sau[1]}</p></div>
<ol class="tm0">${t.time.map((x) => `<li class="rv"><b>${x[0]}</b><span>${x[1]}</span></li>`).join("")}</ol></div>
<figure class="camp"><img src="${IMG}/camp.webp" width="1280" height="551" loading="lazy" alt="${t.sau[3]}"><figcaption class="w"><p>${t.sau[2]}</p><div><h3>${t.worksT}</h3><p>${t.works.join(", ").replace(/, (.)/g, (m, c) => ", " + (l === "ru" ? c.toLowerCase() : c.toLowerCase()))}.</p></div></figcaption></figure></section>`;
  const dep = `<section class="dep" id="sites"><div class="w dg"><div class="dl"><h2>${t.dep[0]}</h2><p class="big">${t.dep[1]}</p><ul>${t.dep[2].map((x, i) => `<li class="rv${i ? "" : " f"}"><b>${x[0]}</b><span>${x[1]}</span></li>`).join("")}</ul><p class="nb">${t.dep[3]}</p></div><figure class="rv"><img src="${IMG}/skarn.webp" width="1536" height="1024" loading="lazy" alt="${t.dep[5]}"><figcaption class="sm">${t.dep[4]}</figcaption></figure></div></section>`;
  const mt = `<section class="mtl" id="metal" data-addon="metal"><div class="mg" id="mg"><div class="pin"><h2 class="w">${t.metal[0]}</h2><div class="it">${t.metal[1].map((x, i) => `<article class="i${i}${i ? "" : " on"}"><b class="hg" aria-hidden="true">${x[1]}</b><img src="${IMG}/${x[0]}.webp" width="1120" height="1400" loading="lazy" alt="${x[2]}"><div><h3>${x[2]}</h3><p><strong>${x[1]}</strong> ${x[3]}</p></div></article>`).join("")}</div>
<div class="nv" role="group" aria-label="${t.metal[0]}">${t.metal[1].map((x, i) => `<button type="button" data-i="${i}"${i ? "" : ' aria-current="true"'}>${x[2]}</button>`).join("")}</div></div></div><p class="w sm mz">${t.metal[2]}</p></section>`;
  const inv = `<section class="inv" id="invest"><div class="w ig"><div><h2>${t.inv[0]}</h2><p class="big">${t.inv[1]}</p><div class="acts">${btn("#contact", t.ask, "d")}<a class="ln" href="${ROOT}/room" data-addon="room">${t.inv[8]}${ARR}</a></div></div>
<dl>${t.inv[2].map((x) => `<div class="rv"><dt>${x[0]}</dt><dd>${x[1].replace(/K-Tungsten/g, '<span class="kw">$&</span>')}</dd></div>`).join("")}</dl></div>
<div class="w wr"><h3>${t.inv[3]}</h3><div class="br" id="br"><p class="a"><b>67${l === "ru" ? "&nbsp;" : ","}000</b><span>${t.inv[4]}, ${t.inv[6]}</span></p><p class="b"><b>18${l === "ru" ? "&nbsp;" : ","}000</b><span>${t.inv[5]}</span></p></div><p class="sm">${t.inv[7]}</p></div></section>`;
  const con = `<section class="con" id="contact"><div class="w kg"><div><h2>${t.con[0]}</h2><address><a href="mailto:${C.mail}">${C.mail}</a><a href="tel:${C.tel}">${C.phone}</a><span>${t.con[9]}</span></address><a class="ln pn" href="${ROOT}/panel" data-addon="panel">${t.panel}${ARR}</a></div>
<form id="fm" novalidate><fieldset><legend class="vh">${t.con[0]}</legend>${t.con[1].map((r, i) => `<label class="rd"><input type="radio" name="role" value="${ROLE_KEYS[i]}" data-h="${r[1]}"${i ? "" : " checked"}><span>${r[0]}</span></label>`).join("")}</fieldset>
<label class="fl"><span>${t.con[2]}</span><input name="org" autocomplete="organization" maxlength="120"></label><label class="fl"><span>${t.con[3]}</span><input name="contact" autocomplete="email" maxlength="120"></label><label class="fl"><span id="ml">${t.con[1][0][1]}</span><textarea name="msg" rows="3" maxlength="600"></textarea></label><p class="er" id="fe" role="alert"></p>
<button class="btn u" type="submit"><span>${t.con[4]}</span><i>${ARR}</i></button><p class="sm">${t.con[5]}</p><p class="sm" data-addon="notify">${t.con[10]}</p></form></div></section>`;
  const sum = ADDONS.reduce((s, a) => s + a.price, 0);
  const offer = !hub ? "" : `<section class="of" id="offer"><div class="w"><div class="oh"><div><p class="dv">Коммерческое предложение DevUz Studio</p><h2>Сколько стоит такой сайт</h2><p>Отключите лишнее: блок исчезнет с сайта, цена пересчитается.</p></div><div class="cd"><span>Цена макета держится</span><b id="cd">48:00:00</b></div></div>
<div class="og"><div class="ad"><div class="ab"><b>${BASE.ru.t}</b><span>${BASE.ru.d}</span><em><s>${money(BASE.price)}</s>${money(BASE.promo)}</em></div>${ADDONS.map((a) => `<label class="ai"><input type="checkbox" data-add="${a.id}" checked><i aria-hidden="true"></i><span><b>${a.ru.t}</b><small>${a.ru.e}</small><small class="wh">${a.ru.who}</small></span><em>${money(a.price)}</em></label>`).join("")}</div>
<aside class="tt"><p><span>Сайт</span><b>${money(BASE.promo)}</b></p><p><span>Допы <i id="addn">(${ADDONS.length})</i></span><b id="adds">${money(sum)}</b></p><p class="tx"><span>Итого</span><b id="total">${money(BASE.promo + sum)}</b></p><p class="sm">Срок ${BASE.weeks[0]}-${BASE.weeks[1]} недель. Половина при старте, половина после запуска.</p><button type="button" class="btn d wd" id="copy"><span>Скопировать выбор</span></button><a class="btn o wd" href="https://t.me/Devuz_studio_bot?start=ktungsten" target="_blank" rel="noopener"><span>Написать DevUz</span></a><button type="button" class="tb" id="allon">Включить всё</button></aside></div><p class="sm apx">Приложение «Горизонт» заказывается отдельно: ${money(PROG.price)}, в сумму выше не входит.</p></div></section>`;
  const shot = (k, href, alt) => `<a class="shot" href="${href}"><img src="${IMG}/${k}-shot.webp" width="1440" height="900" loading="lazy" alt="${alt}"></a>`;
  const project = !hub ? "" : `<section class="prj" id="project"><div class="w"><h2>Весь проект</h2>
<article class="p1"><div><h3>1. Сайт</h3><p>Для инвесторов, покупателей и подрядчиков: Саутбай, сроки работ, керн под лампой, путь металла и форма обращения.</p><p class="pr">${money(BASE.promo)}<small>со всеми допами ${money(BASE.promo + sum)}</small></p><div class="acts">${btn(ROOT + "/site", "Открыть сайт", "u")}<a class="ln" href="${ROOT}/en">На английском${ARR}</a></div></div>${shot("site", ROOT + "/site", "Сайт K-TUNGSTEN: ящик керна под ультрафиолетовой лампой")}</article>
<article class="p2">${shot("panel", ROOT + "/panel", "Пульт рудника: сводка руководителя")}<div><h3>2. Пульт рудника</h3><p>Админка сайта и короткая сводка руководителя: скважины, пробы, техника, обращения. Код входа любой, например 742026.</p><p class="pr">${money(ADDONS.find((a) => a.id === "panel").price)}<small>доп к сайту, входит в ${money(BASE.promo + sum)}</small></p><div class="acts">${btn(ROOT + "/panel", "Открыть пульт", "u")}</div></div></article>
<article class="p3" id="app"><div><h3>3. ${PROG.t}</h3><p>${PROG.d}</p><p class="pr">${money(PROG.price)}<small>отдельный заказ</small></p><p>8 разделов, 40 экранов, 6 сквозных сценариев. Рабочий прототип, вход без пароля.</p>${btn(ROOT + "/app", "Открыть приложение", "u")}</div>${shot("app", ROOT + "/app", "Приложение «Горизонт»: схема рудника и список решений")}<ul>${PROG.in.map((x) => `<li>${x}</li>`).join("")}</ul>
<div class="aib"><h4>ИИ сам оценивает и прогнозирует</h4><p>Поломки, извлечение и топливо считают модели на вашей площадке, без токенов. Языковая модель пишет по ним сводку и отвечает на вопросы. Её можно подключить двумя способами.</p><div class="ai2">${AI.map((a) => `<div><h5>${a.t}</h5><p class="pr">${a.from ? "от " : "+ "}${money(a.price)}<small>с приложением ${a.from ? "от " : ""}${money(PROG.price + a.price)}</small></p><p>${a.d}</p><p class="sm">Отдельно: ${a.id === "cloud" ? "токены по расходу, с лимитом в месяц" : `сервер с видеокартой, выезд на площадку и поддержка от ${money(AI_SUPPORT)} в месяц после первого`}.</p></div>`).join("")}</div><a class="ln" href="${ROOT}/app#ai/tips">Посмотреть раздел «ИИ» в приложении${ARR}</a></div>
<p class="sm">${PROG.out}</p></article>
<article class="p4"><div><h3>4. Комната инвестора</h3><p>Закрытая страница с документами по личной ссылке. В пульте видно, кто что открыл.</p><p class="pr">${money(ADDONS.find((a) => a.id === "room").price)}<small>доп к сайту, входит в ${money(BASE.promo + sum)}</small></p><div class="acts">${btn(ROOT + "/room", "Открыть комнату", "u")}</div></div>${shot("room", ROOT + "/room", "Комната инвестора: список документов")}</article></div></section>`;
  const K = { hub, l, root: ROOT, img: IMG, scene: SCENE, fly: AT.map((at) => ({ at })), mail: C.mail, roles: ROLE_KEYS, rn: t.con[1].map((r) => r[0]), tx: { e1: t.con[6], e2: t.con[7], ok: t.con[8] }, add: hub ? ADDONS.map((a) => ({ id: a.id, p: a.price, t: a.ru.t })) : [], base: BASE.promo, baseT: l === "ru" ? BASE.ru.t : "", hours: OFFER_HOURS };
  const lng = `<span class="lng"${l === "ru" ? ' data-addon="en"' : ""}><a href="${ROOT}/${other === "ru" ? "site" : "en"}" lang="${other}" hreflang="${other}">${other.toUpperCase()}</a></span>`;
  return `${HEAD(l, hub ? "K-TUNGSTEN · сайт, пульт рудника и приложение" : t.title, hub ? "Все части проекта K-TUNGSTEN: сайт, пульт, приложение «Горизонт», комната инвестора и стоимость." : t.desc, min(read("site.css")) + offCss, "on-dark", TOF + (hub ? "" : SEEN))}
<body>${dzIntroSolo(l)}
${hub ? `<header class="top"><a class="tl0" href="#top" aria-label="${t.home}">${LOGO}</a><nav aria-label="${t.navL}"><a href="#project">Что внутри</a><a href="#app">Приложение</a><a href="#offer">Стоимость</a></nav>${btn(ROOT + "/site", "Открыть сайт", "u s")}</header>` : `<header class="top"><a class="tl0" href="#top" aria-label="${t.home}">${LOGO}</a><nav aria-label="${t.navL}">${t.nav.map((n) => `<a href="#${n[0]}"${{ core: ' data-addon="lamp"', metal: ' data-addon="metal"' }[n[0]] || ""}>${n[1]}</a>`).join("")}</nav>${lng}${btn("#contact", t.ask, "u s")}</header>`}
<main>${hero}${hub ? project : core + sau + dep + mt + inv + con}</main>${offer}
<footer class="ft${hub ? " lt" : ""}"><div class="w"><p>${t.terms} <a href="${TERMS}" target="_blank" rel="noopener">${t.termsL}</a>.${hub ? "" : ` <a href="${ROOT}/">${l === "ru" ? "Весь проект" : "Project overview"}</a>`}</p></div></footer>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="kt-k">${json(K)}</script><script>${strip(script(hub)).replace("__NEK_SCENE__;", nekScene).replace(/\n\s*\n/g, "\n")}</script></body></html>`;
}
const app = (page, title) => `${HEAD("ru", title, "Демо закрытой части макета.", min(read("panel.css")), "on-dark")}
<body data-page="${page}"><div class="bgp" aria-hidden="true"></div><div id="app"></div><footer class="pf">Демонстрационные данные макета DevUz Studio, ничего не отправляется. <a href="https://devuz.studio/ru/mockup-terms" target="_blank" rel="noopener">Условия макета</a>. <a href="${ROOT}/site">На сайт</a>. <a href="${ROOT}/">Весь проект</a></footer><div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="kt-k">${json({ root: ROOT, img: IMG, logo: LOGO, sign: SIGN, mail: C.mail, tel: C.tel })}</script><script>${strip(read("panel.js")).replace(/\n\s*\n/g, "\n")}</script></body></html>`;
const APP = `${HEAD("ru", "Горизонт · цифровая система рудника K-TUNGSTEN", "Прототип приложения, учебные данные.", min(read("app.css")), "")}
<body data-page="app"><div id="app"></div><footer class="pf">Прототип DevUz Studio, данные учебные, ничего не отправляется. <a href="https://devuz.studio/ru/mockup-terms" target="_blank" rel="noopener">Условия макета</a>. <a href="${ROOT}/site">На сайт</a>. <a href="${ROOT}/">Весь проект</a>. <a href="${ROOT}/panel">Пульт рудника</a></footer><div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="kt-k">${json({ root: ROOT, img: IMG, logo: LOGO, ai: AI.map((a) => ({ t: a.t, p: a.price, f: !!a.from, r: a.rows })), air: AI_ROWS })}</script><script>(function(){${strip(read("app-core.js").replace("/*AI*/", () => read("app-ai.js").split("/* ── Показатели и вклад")[0]) + "/* ── Показатели и вклад" + read("app-ai.js").split("/* ── Показатели и вклад").slice(1).join("") + read("app-ui.js")).replace(/\n\s*\n/g, "\n")}})();</script></body></html>`;
const all = { "": site("ru", true), site: site("ru"), en: site("en"), panel: app("panel", "Пульт рудника · K-TUNGSTEN"), room: app("room", "Комната инвестора · K-TUNGSTEN"), app: APP };
for (const [k, v] of Object.entries(all)) if (/undefined|\[object/.test(v.replace(/<script[\s\S]*?<\/script>/g, ""))) throw new Error("пустое место на странице " + k);
if (/[А-Яа-яЁё]/.test(all.en.replace(/<script(?! type)[\s\S]*?<\/script>|<style>[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ""))) throw new Error("кириллица на английской странице");
mkdirSync(DIR + "out", { recursive: true });
writeFileSync(DIR + "out/pages.json", JSON.stringify(all));
writeFileSync(DIR + "../../../content/proto-bundles/ktungsten.json", JSON.stringify({ parts: {}, pages: all }));
console.log("собрано:", Object.entries(all).map(([k, v]) => `${k || "главная"} ${Math.round(v.length / 1024)} КБ`).join(", "));
