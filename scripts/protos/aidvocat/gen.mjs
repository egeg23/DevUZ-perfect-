import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dzIntroSolo } from "../../../lib/proto/dz-video.mjs";
import { B, FLY, PAIRS, ACTS, CH, SHOTS, TEASER, PATH, NEWS, CHANNELS, FORMAT, READY, ROLES, SYN } from "./data.mjs";
import { BASE, ADDONS, OFFER_HOURS } from "./plan.mjs";
/*
 * Макет сайта кинопроекта «AIДВОКАТ. Часы, которые спешат» (TRINADON).
 * README рядом: сцена, кто что решил (Claude и GPT), как собрать и проверить.
 */
const DIR = new URL(".", import.meta.url).pathname;
const IMG = "/protos/aidvocat", ROOT = "__PROTO_BASE__", TERMS = "https://devuz.studio/ru/mockup-terms";
const read = (f) => readFileSync(DIR + f, "utf8");
const strip = (s) => s.replace(/\/\*(?!~)[\s\S]*?\*\//g, "");
const min = (s) => strip(s).replace(/\n\s*/g, "");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const json = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const SCENE = existsSync(DIR + "scene.json") ? JSON.parse(read("scene.json")) : { n: 2, vn: 0, fps: 24 };
const FONTS = "https://fonts.googleapis.com/css2?family=Golos+Text:wght@400;700;900&family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,700;1,7..72,400&display=swap";

/** Места глав: свой фон у каждой, без людей (рисунки GPT). */
const PLACE = ["air", "city", "court", "office", "flat", "city", "home", "ward", "park", "road", "road", "dawn"];
/** Движок пролёта — срез nek/land.js как есть (CLAUDE.md: «своего не писать»). */
function nekScene() {
  const land = readFileSync(DIR + "../nek/land.js", "utf8");
  const a = land.indexOf("var hs=$('.hs');"), b = land.indexOf("/* ── Конструктор DevUz");
  if (a < 0 || b < a) throw new Error("nek/land.js изменился: не нашлась сцена пролёта");
  /* Кадров вдвое больше обычного: на компьютере распаковываем дальше вперёд, иначе быстрая прокрутка их обгоняет. */
  let cut = land.slice(a, b);
  for (const [x, y] of [["MAXB=SET==='m'?24:56", "MAXB=SET==='m'?24:96"], ["AHEAD=SET==='m'?14:18", "AHEAD=SET==='m'?14:34"], ["nb>=3)return", "nb>=(SET==='m'?3:6))return"]]) { if (!cut.includes(x)) throw new Error("nek/land.js изменился: " + x); cut = cut.replace(x, y); }
  return `(function(){var d=document,w=window,$=function(s,r){return(r||d).querySelector(s)},$$=function(s,r){return[].slice.call((r||d).querySelectorAll(s))};var D={root:K.root,img:K.img,n:K.scene.n,vn:K.scene.vn,fps:K.scene.fps,ch:K.fly};var RM=REDUCED;function cl(x){return x<0?0:x>1?1:x}function pad(n,k){n=String(n);while(n.length<(k||2))n='0'+n;return n}
${strip(cut)}})();`;
}
const LOGO = `<span class="logo"><b>AI</b><i aria-hidden="true"></i><span>ДВОКАТ</span></span>`;
const I = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg>',
  arr: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  tel: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z"/></svg>',
  tg: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M21.5 4.3 18.3 19c-.2 1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.3-5 9.1-8.2c.4-.4-.1-.6-.6-.2L5.8 12.700 1 11.200c-1-.3-1-1 .2-1.500l18.900-7.300c.9-.3 1.700.2 1.400 1.900z"/></svg>',
};
const money = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " $";

/* ── Циферблат глав: 1 + 4 + 4 + 3 главы и четыре паузы = 16 секторов ── */
const SECT = []; ACTS.forEach(([act, list]) => { list.forEach((n) => SECT.push({ n, act })); SECT.push({ pause: act }); });
if (SECT.length !== 16) throw new Error("секторов " + SECT.length);
const pol = (r, a) => [(r * Math.sin(a)).toFixed(2), (-r * Math.cos(a)).toFixed(2)];
function dialSvg() {
  const st = Math.PI / 8, g = 0.012; let s = "";
  SECT.forEach((x, i) => {
    const a0 = (i - 0.5) * st + g, a1 = (i + 0.5) * st - g, mid = i * st, R = 186, r = 88;
    const path = `M${pol(R, a0)}A${R} ${R} 0 0 1 ${pol(R, a1)}L${pol(r, a1)}A${r} ${r} 0 0 0 ${pol(r, a0)}Z`;
    if (x.n) { const [tx, ty] = pol(144, mid); s += `<g class="sct" data-c="${x.n}" data-a="${(mid * 180 / Math.PI).toFixed(2)}" role="button" tabindex="0" aria-label="Глава ${x.n}. ${esc(CH[x.n - 1][0])}"><path d="${path}"/><text data-x="${tx}" data-y="${ty}" transform="translate(${tx} ${ty})" dy=".34em">${x.n}</text></g>`; }
    else s += `<path class="gap" d="${path}"/>`;
  });
  for (let i = 0; i < 52; i++) { const a = i / 52 * Math.PI * 2; const [x1, y1] = pol(193, a), [x2, y2] = pol(i % 13 ? 198 : 202, a); s += `<path class="tk" d="M${x1} ${y1}L${x2} ${y2}"/>`; }
  return `<svg class="dial" id="dial" viewBox="-206 -206 412 412" aria-label="Циферблат глав"><g class="dg" id="dg">${s}</g><path class="dh" id="dh" d="M0 18V-84"/><circle r="5" class="dc"/></svg>`;
}
const frame = (n, alt, cls = "") => `<img class="fr ${cls}" src="${IMG}/f${String(n).padStart(2, "0")}.webp" width="412" height="307" loading="lazy" decoding="async" alt="${esc(alt)}">`;
const alt = (n) => `Глава ${n}. ${CH[n - 1][0]}: визуальный референс проекта`;

function hero() {
  return `<section class="hs" id="top" aria-label="Продюсер, глаз, часы и места фильма"><div class="hs-in">
<picture><source media="(max-width:899px)" srcset="${IMG}/poster-9.webp"><img class="hs-p" src="${IMG}/poster-16.webp" alt="Игорь Ефимов, автор сценария и продюсер фильма" fetchpriority="high"></picture>
<canvas aria-hidden="true"></canvas><video muted playsinline preload="none" disablepictureinpicture aria-hidden="true" tabindex="-1"></video><div class="hs-v" aria-hidden="true"></div>
<div class="cp cp0"><p class="who0"><b>Игорь Ефимов</b>автор сценария и продюсер</p><p class="pass">${B.prod} представляет</p><h1>${LOGO}<em>${B.sub}</em></h1><p class="lead">Московский автоюрист подменяет доказательство и получает часы, в которых сутки длятся 32 часа. Времени становится больше. Дочь всё ещё ждёт.</p><div class="acts"><a class="btn r" href="#partners">Обсудить участие</a><a class="btn" href="#synopsis">Читать синопсис</a></div><p class="pass2">${FORMAT.pass}<span>. Фантастическая комедия, приключения, семейная драма</span>. Стадия: визуальная разработка</p></div>
${FLY.slice(1).map((f) => `<div class="cp cpq ${f.c || ""}"><p class="k">${f.k}</p><p class="q">${f.q}</p></div>`).join("")}
<div class="hs-load" id="hs-load" aria-hidden="true"><span>Завожу механизм</span><b><span id="hs-n">0</span>%</b><i><u id="hs-b"></u></i></div>
<a class="skip" href="#story">Сразу к истории ${I.arr}</a>
<p class="note">Кадры пролёта: концепт, не съёмка</p>
</div></section>`;
}
function story() {
  return `<section class="story" id="story"><div class="sg"><div class="pin">
<picture><source media="(max-width:899px)" srcset="${IMG}/air-9.webp"><img class="bg" src="${IMG}/air-16.webp" alt="" fetchpriority="low"></picture><div class="sv" aria-hidden="true"></div>
<p class="big"><b>У него было 32 часа в&nbsp;сутках.</b> <span>Но не хватало времени на самое главное.</span></p></div></div></section>`;
}
function family() {
  const lay = (k, t, f, x) => `<div class="lay l${k}"><h2>${t}</h2>${PAIRS.map((p, i) => `<div class="fp p${i}">${frame(p[f], alt(p[f]))}<p>${p[x]}</p></div>`).join("")}</div>`;
  return `<section class="fam" id="family"><div class="pin">
<picture><source media="(max-width:899px)" srcset="${IMG}/dawn-9.webp"><img class="bg dw0" src="${IMG}/dawn-16.webp" alt="" loading="lazy"></picture><div class="dv0" aria-hidden="true"></div>
${lay("b", "Семья", "fb", "b")}${lay("a", "Дело", "fa", "a")}<i class="sl" aria-hidden="true"></i>
<div class="one">${frame(12, alt(12))}<p>«Папа, а какое сейчас время?»<b>«Наше»</b></p><p class="cap">Кадры: визуальные референсы проекта, не съёмка. Внешность героя основана на фотографии, которую предоставил автор.</p></div>
</div></section>
<section class="sec why" id="why"><div class="w st2"><p class="rv">Чтобы заслужить право на новую жизнь, Игорю Пастухову придётся отказаться от своего главного преимущества и спасти человека, которого он однажды помог освободить от ответственности.</p>
<dl class="rv"><div><dt>Формат</dt><dd>${FORMAT.dd}</dd></div><div><dt>Жанр</dt><dd>Фантастическая комедия, приключения, семейная драма</dd></div><div><dt>Герой</dt><dd>Игорь Пастухов, 44 года, автоюрист</dd></div><div><dt>Место</dt><dd>Москва, Шереметьево</dd></div></dl></div></section>`;
}
function mode() {
  const hand = (id, d, c) => `<g id="${id}"><path d="${d}" class="${c}"/></g>`;
  return `<section class="mode" id="mode" data-addon="mode"><canvas id="rain" aria-hidden="true"></canvas><b class="n32" id="n32" aria-hidden="true">32</b><div class="w md">
<div class="wt" id="wt"><img class="d12" src="${IMG}/dial12.webp" width="1100" height="1100" loading="lazy" alt="Обычный циферблат: 12 часов, 60 минут"><img class="d16" src="${IMG}/dial16.webp" width="1100" height="1100" loading="lazy" alt="Циферблат «ЛУЧ 1652»: 16 секторов, 52 отметки">
<svg viewBox="-3.1 -3.1 6.2 6.2" aria-hidden="true">${hand("hh", "M-.035 .18L.035 .18L.06 -.6L0 -.95L-.06 -.6Z", "hn")}${hand("hm", "M-.028 .22L.028 .22L.045 -.95L0 -1.46L-.045 -.95Z", "hn")}${hand("hs", "M-.012 .42L.012 .42L.008 -1.58L-.008 -1.58Z", "hr")}<circle r=".09" class="hc"/></svg></div>
<div class="mt"><h2>Нажмите, как Игорь в&nbsp;пустой квартире</h2><p>Часы не добавляют суткам лишних часов. Они ускоряют восприятие владельца, и мир вокруг словно замедляется.</p>
<div class="sw" role="group" aria-label="Режим часов"><button type="button" id="m0" aria-pressed="true">Обычный</button><button type="button" id="m1" aria-pressed="false">Режим 32</button></div>
<div class="rd" aria-live="off"><p><span>Сейчас в Москве</span><b id="t24">00:00:00</b></p><p class="r32"><span>На «ЛУЧ 1652»</span><b id="t32">00:00:00</b></p></div>
<p class="sm">32 часа, 52 минуты, 52 секунды: 86 528 секунд «ЛУЧ» против 86 400 в земных сутках.</p></div></div></section>`;
}
function chapters() {
  return `<section class="chs" id="chapters"><div class="plc" id="plc" aria-hidden="true"><picture><source media="(max-width:899px)" srcset="${IMG}/pl-${PLACE[0]}-9.webp"><img src="${IMG}/pl-${PLACE[0]}-16.webp" alt="" loading="lazy"></picture></div>
<div class="dw" data-addon="dial">${dialSvg()}</div>
<div class="w"><div class="cc" id="cc" aria-live="polite"><h2>12 глав</h2><div class="cf">${frame(1, alt(1))}</div><p class="k" id="c-k">Пролог. ${CH[0][1]}</p><h3 id="c-t">${CH[0][0]}</h3><p id="c-d">${CH[0][2]}</p><div class="nv"><button type="button" id="c-p" aria-label="Предыдущая глава">${I.arr}</button><span id="c-n">1 / 12</span><button type="button" id="c-x" aria-label="Следующая глава">${I.arr}</button></div></div>
<ol class="cl">${CH.map((c, i) => `<li><button type="button" data-c="${i + 1}"><span>${i + 1}</span>${esc(c[0])}</button></li>`).join("")}</ol><p class="cap">Места на фоне: концепт, не съёмка.</p></div></section>`;
}
function board() {
  const sum = (a) => a.reduce((n, x) => n + x[0], 0);
  const seg = (a, k) => a.map((s, i) => `<button type="button" data-s="${i}" style="--d:${s[0]}" aria-label="${k ? "Часть" : "План"} ${i + 1}: ${esc(s[1])}, ${s[0]} секунд">${k ? "" : `<img src="${IMG}/s${i + 1}.webp" width="231" height="118" loading="lazy" alt="">`}<span>${s[0]} с</span></button>`).join("");
  return `<section class="sec brd" id="production"><div class="w"><div class="sh"><h2>Уже разложено по кадрам</h2><p>12 глав, 45 планов режиссёрской карты и подробная раскадровка сцены «Награда», в которой Игорь получает часы.</p></div>
<div class="mt0" id="mt0" data-addon="board"><div class="sw sw2" role="group" aria-label="Что на монтажном столе"><button type="button" data-b="0" aria-pressed="true">Сцена «Награда»</button><button type="button" data-b="1" aria-pressed="false">Тизер, 90 секунд</button></div>
<div class="stg"><b class="tc" id="b-t" aria-hidden="true">00:00</b><img id="a-i" src="${IMG}/s1.webp" width="231" height="118" loading="lazy" alt="План 1: концепт-борд"><div class="ax"><p class="k" id="a-k">План 1 из ${SHOTS.length}</p><h3 id="a-t">${SHOTS[0][1]}</h3><p id="a-d">${SHOTS[0][2]}</p></div></div>
<div class="rl" id="rl"><div class="tl on" data-l="0" role="group" aria-label="Планы сцены, ${sum(SHOTS)} секунды">${seg(SHOTS, 0)}</div><div class="tl" data-l="1" role="group" aria-label="Тизер, ${sum(TEASER)} секунд">${seg(TEASER, 1)}</div><i class="hd" id="hd" aria-hidden="true"></i></div>
<div class="br"><button type="button" class="btn" id="a-p">${I.play}<span>Смотреть по хронометражу</span></button><p class="cap">Ведите красную черту по линейке. Черновой аниматик, концепт-борд. Это не готовое видео.</p></div>
</div><h3 class="th">От плана к нейрокадру</h3><ol class="pa4">${PATH.map((x) => `<li class="s${x[2]}"><h4>${x[0]}</h4><p>${x[1]}</p><span>${x[2] ? "готово" : "следующий шаг"}</span></li>`).join("")}</ol></div></section>`;
}
function news() {
  const it = (n, i) => `<li${i ? "" : ' class="on"'}><button type="button" aria-expanded="${!i}" data-p="${n[3]}"><small>${n[0]}</small><b>${n[1]}</b></button><div><p>${n[2]}</p></div></li>`;
  return `<section class="sec dn" id="news" data-addon="news"><div class="w ng"><div class="nh"><h2>Дневник фильма</h2><p>Как история становится фильмом: сценарий, раскадровка, тизер, потом площадка.</p></div>
<figure class="nf"><div id="n-i"><img src="${IMG}/pl-${NEWS[0][3]}-16.webp" width="1280" height="720" loading="lazy" alt="Место действия: концепт"></div><figcaption class="cap">Концепт, не съёмка.</figcaption></figure>
<ol class="nl" id="n-l">${NEWS.map(it).join("")}</ol>
<p class="nc">На готовом сайте новость пишут один раз. Она выходит здесь и сама уходит в ${CHANNELS.map((c) => `<span>${c.t}</span>`).join(", ")}. <a class="ln" href="${ROOT}/panel?t=news">Написать новость в панели ${I.arr}</a></p></div></section>`;
}
function synopsis() {
  return `<section class="sec syn" id="synopsis"><div class="w"><div class="sh"><h2>Синопсис целиком</h2><p>Полный авторский текст, вместе с финалом.</p></div>
<div class="vc" id="vc" data-addon="voice"><button type="button" class="vb" id="v-p" aria-label="Слушать синопсис">${I.play}</button><div><b>Аудиосинопсис</b><span id="v-s">9 минут, запись с сайта проекта</span></div><input type="range" id="v-r" min="0" max="1000" value="0" aria-label="Перемотка записи"><span class="vt" id="v-t">0:00</span></div>
<div class="sy">${SYN.map((s, i) => `<details id="sy${i}"${i < 2 ? " open" : ""}><summary>${s.t}</summary><div>${s.p.map((p) => `<p>${esc(p)}</p>`).join("")}</div></details>`).join("")}</div></div></section>`;
}
function author() {
  return `<section class="sec aut" id="author"><div class="w ag"><img src="${IMG}/author.webp" width="640" height="640" loading="lazy" alt="Игорь Ефимов, автор сценария и продюсер"><div><h2>${B.prod}</h2><p class="who">Игорь Ефимов, автор сценария и продюсер</p><p>Соединяет практическое знание автомобильного права с драматургией и современными технологиями визуального повествования. TRINADON отвечает за развитие проекта и планируемое производство.</p><p>Ещё продакшен ведёт сценарный интенсив и базу «333 приёма сценарного захвата».</p><a class="ln" href="${B.site}" target="_blank" rel="noopener">trinadon.ru ${I.arr}</a></div></div></section>`;
}
function partners() {
  const st = ["по запросу", "в работе", "готово"];
  return `<section class="pt" id="partners"><div class="pbg" aria-hidden="true"><img src="${IMG}/dawn-16.webp" alt="" loading="lazy"><video id="dawn" muted playsinline preload="none" disablepictureinpicture tabindex="-1"></video></div>
<div class="w pg"><div class="pl"><h2>Ещё можно успеть войти в&nbsp;проект</h2><p>${FORMAT.it} на стадии визуальной разработки. Автор открыт к разговору о продюсировании, инвестициях, совместном производстве, постановке и дистрибуции.</p>
<ul class="rdy">${READY.map((r) => `<li class="s${r[2]}"><b>${r[0]}</b><span>${r[1]}</span><em>${st[r[2]]}</em></li>`).join("")}</ul>
<a class="ln rm" href="${ROOT}/room" data-addon="room">Как выглядит закрытая комната партнёра ${I.arr}</a></div>
<form class="fm" id="fm" novalidate><i class="gb" aria-hidden="true"></i><i class="gr" aria-hidden="true"></i><i class="gs" aria-hidden="true"></i><h3>Предложить участие</h3><fieldset><legend>Формат</legend><div class="chp"><i class="thb" id="thb" aria-hidden="true"></i>${ROLES.map((r, i) => `<label><input type="radio" name="role" value="${r}"${i ? "" : " checked"}><span>${r}</span></label>`).join("")}</div></fieldset>
<label class="fl"><span>Организация и имя</span><input name="org" autocomplete="organization" maxlength="120" required></label><label class="fl"><span>Как с вами связаться</span><input name="contact" autocomplete="tel" maxlength="120" required></label><label class="fl"><span>Коротко о предложении</span><textarea name="msg" rows="3" maxlength="600"></textarea></label><p class="er" id="fe" role="alert"></p>
<button class="btn r wd" type="submit">${I.tg}<span>Написать в Telegram</span></button><p class="sm">Письмо уйдёт, только когда вы сами нажмёте «Отправить» в чате с автором.</p><p class="sm" data-addon="notify">На готовом сайте письмо сразу приходит продюсеру и ассистенту в Telegram-бот проекта.</p><a class="ln" href="tel:${B.tel}">${I.tel}${B.phone}</a></form></div></section>`;
}
function credits() {
  const row = [["Автор сценария и продюсер", "Игорь Ефимов"], ["Производство", B.prod], ["Герой", "Игорь Пастухов, автоюрист"], ["Семья", "Яна и Валерия"], ["Часы", "«ЛУЧ 1652»"], ["Стадия", "Визуальная разработка"]];
  return `<section class="cr" id="titles"><div class="w"><dl class="crl">${row.map((x) => `<div class="rv"><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join("")}</dl>
<nav class="crn" aria-label="Контакты"><a href="tel:${B.tel}">${B.phone}</a><a href="https://t.me/${B.tg}" target="_blank" rel="noopener">Telegram @${B.tg}</a><a href="${B.site}" target="_blank" rel="noopener">trinadon.ru</a></nav>
<details class="ens" data-addon="en" lang="en"><summary>English summary</summary><p>A Moscow car-accident lawyer tampers with evidence and receives a watch that lets him live 32 hours a day. Success returns. His family does not. To earn a new life he has to give up his only advantage and save the man he once helped walk free.</p><p class="sm">${FORMAT.en} in visual development. Synopsis, chapter structure and storyboards are available in Russian, the English set comes with this option.</p></details>
<div class="crg" aria-hidden="true">${LOGO}</div><p class="crc">© 2026 ${B.prod}. Автор сценария: ${B.author}. Проект на стадии разработки, материалы концептуальные.</p></div></section>`;
}
function offer() {
  const sum = ADDONS.reduce((s, a) => s + a.price, 0);
  return `<section class="of" id="offer"><div class="w"><div class="oh"><div><p class="dv">Коммерческое предложение DevUz Studio</p><h2>Сколько стоит такой сайт</h2><p>Отключите лишнее: блок исчезнет со страницы, цена пересчитается.</p></div><div class="cd"><span>Цена макета держится</span><b id="cd">48:00:00</b></div></div>
<div class="og"><div class="ad"><div class="ab"><b>${BASE.ru.t}</b><span>${BASE.ru.d}</span><em><s>${money(BASE.price)}</s>${money(BASE.promo)}</em></div>${ADDONS.map((a) => `<label class="ai"><input type="checkbox" data-add="${a.id}" checked><i aria-hidden="true"></i><span><b>${a.ru.t}</b><small>${a.ru.e}</small><small class="wh">${a.ru.who}</small>${a.tab ? `<a class="see" href="${ROOT}/panel?t=${a.tab}">Попробовать в панели</a>` : ""}</span><em>${money(a.price)}</em></label>`).join("")}</div>
<aside class="tt"><p><span>Сайт</span><b>${money(BASE.promo)}</b></p><p><span>Допы <i id="addn">(${ADDONS.length})</i></span><b id="adds">${money(sum)}</b></p><p class="tx"><span>Итого</span><b id="total">${money(BASE.promo + sum)}</b></p><p class="sm">Срок ${BASE.weeks[0]}-${BASE.weeks[1]} недель. Половина при старте, половина после запуска.</p><button type="button" class="btn r wd" id="copy">Скопировать выбор</button><a class="btn wd" href="https://t.me/Devuz_studio_bot?start=aidvocat" target="_blank" rel="noopener">Написать DevUz</a><button type="button" class="tb" id="allon">Включить всё</button></aside></div></div></section>`;
}
function foot() {
  return `<footer class="ft"><div class="w"><p class="tm">Макет DevUz Studio: сайт «AIДВОКАТ» может выглядеть так. Пользуясь макетом, вы принимаете <a href="${TERMS}" target="_blank" rel="noopener">условия макета</a>.</p></div></footer>`;
}
const HEAD = (title, desc, css, page) => `<!DOCTYPE html>
<html lang="ru" class="on-dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#080C11"><title>${title}</title><meta name="description" content="${desc}"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${FONTS}"><style>${css}</style>${page === "site" ? `<script>try{var c=JSON.parse(localStorage.getItem('av-cfg-1')||'{}');for(var k in c)if(c[k]===false)document.documentElement.classList.add('off-'+k)}catch(e){}</script>` : ""}</head>`;
const offCss = ADDONS.map((a) => `.off-${a.id} [data-addon="${a.id}"]`).join(",") + "{display:none!important}";
/* Разделы конструктора: где заголовок и где первый абзац. fix: с места не двигается. */
const SECS = [
  { id: "top", t: "Первый экран", fix: 1, h: ".cp0 h1 em", p: ".lead" }, { id: "story", t: "32 часа в сутках", fix: 1, h: ".big b", p: ".big span" },
  { id: "family", t: "Дело и семья" }, { id: "why", t: "О чём фильм", p: ".st2>p" }, { id: "mode", t: "Часы «Режим 32»", h: ".mt h2", p: ".mt>p" }, { id: "chapters", t: "Главы на циферблате", h: ".cc h2" },
  { id: "production", t: "Производство", h: ".sh h2", p: ".sh p" }, { id: "news", t: "Дневник фильма", h: ".nh h2", p: ".nh p" }, { id: "synopsis", t: "Синопсис", h: ".sh h2", p: ".sh p" }, { id: "author", t: "Автор", h: "h2", p: ".who+p" }, { id: "partners", t: "Партнёрам", h: ".pl h2", p: ".pl>p" }, { id: "titles", t: "Титры", fix: 1 },
];
const K = { secs: SECS, root: ROOT, img: IMG, scene: SCENE, fly: FLY.map((f) => ({ at: f.at })), ch: CH.map((c, i) => [c[0], ACTS.find((a) => a[1].includes(i + 1))[0] + ". " + c[1], c[2]]), sh: SHOTS, tz: TEASER, pl: PLACE, tg: B.tg, add: ADDONS.map((a) => ({ id: a.id, p: a.price, t: a.ru.t })), base: BASE.promo, baseT: BASE.ru.t, hours: OFFER_HOURS, syn: existsSync(DIR + "voice.json") ? JSON.parse(read("voice.json")) : [] };
const site = `${HEAD("AIДВОКАТ. Часы, которые спешат · TRINADON PRODUCTION", FORMAT.desc + " о московском автоюристе, который получил часы с 32-часовыми сутками. Проект TRINADON PRODUCTION на стадии визуальной разработки.", min(read("site.css")) + offCss, "site")}
<body>${dzIntroSolo("ru")}
<header class="top"><a class="tl0" href="#top" aria-label="AIДВОКАТ, в начало">${LOGO}</a><nav aria-label="Разделы"><a href="#family">Герои</a><a href="#chapters">Главы</a><a href="#production">Производство</a><a href="#news" data-addon="news">Дневник</a><a href="#synopsis">Синопсис</a><a href="#author">TRINADON</a></nav><a class="btn r s" href="#partners">Обсудить участие</a></header>
<main>${hero()}${story()}${family()}${mode()}${chapters()}${board()}${news()}${synopsis()}${author()}${partners()}${credits()}</main>${offer()}${foot()}
<div class="dock" id="dock"><a class="btn r wd" href="#partners">Обсудить участие</a></div><div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="av-k">${json(K)}</script><script>${strip(read("site.js").replace("__MEDIA__;", () => read("media.js")).replace("__BUILD__;", () => read("build.js"))).replace("__NEK_SCENE__;", nekScene).replace(/\n\s*\n/g, "\n")}</script></body></html>`;

/* Исходный текст раздела для панели: берём из собранной страницы, чтобы не разошлись. */
const TEXT = { ".cp0 h1 em": /<h1>[\s\S]*?<em>([\s\S]*?)<\/em>/, ".lead": /<p class="lead">([\s\S]*?)<\/p>/, ".big b": /<b>([\s\S]*?)<\/b>/, ".big span": /<span>([\s\S]*?)<\/span>/, ".st2>p": /<p class="rv">([\s\S]*?)<\/p>/, ".who+p": /<p class="who">[\s\S]*?<\/p><p>([\s\S]*?)<\/p>/ };
function orig(id, sel) {
  const at = site.indexOf(` id="${id}"`), part = site.slice(at, site.indexOf("</section>", at)), re = TEXT[sel] ?? (sel.endsWith("h2") ? /<h2>([\s\S]*?)<\/h2>/ : /<\/h2><p>([\s\S]*?)<\/p>/), m = part.match(re);
  if (at < 0 || !m) throw new Error(`конструктор: нет текста ${id} ${sel}`);
  return m[1].replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();
}
const PNAME = { air: "Аэропорт, ночь", city: "Москва", court: "Суд", office: "Кабинет", flat: "Квартира", home: "Дом", ward: "Больница", park: "Парк", road: "Трасса", dawn: "Аэропорт, рассвет" };

/* ── Панель продюсера и комната партнёра ─────────────────────────────── */
const PK = { root: ROOT, img: IMG, roles: ROLES, tg: B.tg, ready: READY.map((r) => r[0]), sh: SHOTS, ch: CH.map((c) => [c[0], c[2]]), syn: SYN, teaser: TEASER, news: NEWS, chs: CHANNELS, places: [...new Set(PLACE)], film: B.film,
  secs: SECS.map((s) => ({ id: s.id, t: s.t, fix: s.fix, h: s.h ? orig(s.id, s.h) : undefined, p: s.p ? orig(s.id, s.p) : undefined })),
  lib: [...[...new Set(PLACE)].map((p) => ["pl-" + p, "Места", PNAME[p]]), ...CH.map((c, i) => ["f" + String(i + 1).padStart(2, "0"), "Главы", i + 1 + ". " + c[0]]), ...SHOTS.map((s, i) => ["s" + (i + 1), "Раскадровка", i + 1 + ". " + s[1]]), ["author", "Автор", "Игорь Ефимов"]] };
const app = (page, title) => `${HEAD(title, "Демо закрытой части макета.", min(read("panel.css").replaceAll("__IMG__", IMG)), page)}
<body data-page="${page}"><div id="app"></div><footer class="pf">Демо-данные макета DevUz Studio, ничего не отправляется. <a href="${TERMS}" target="_blank" rel="noopener">Условия макета</a>. <a href="${ROOT}/">На сайт</a></footer><div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="av-k">${json(PK)}</script><script>${strip(read("panel.js").replace("__MEDIA__;", () => read("media.js")).replace("__CMS__;", () => read("cms.js"))).replace(/\n\s*\n/g, "\n")}</script></body></html>`;
const pages = { panel: app("panel", "Панель продюсера · AIДВОКАТ"), room: app("room", "Комната партнёра · AIДВОКАТ") };
const all = { "": site, ...pages };
for (const [k, v] of Object.entries(all)) if (/@@|undefined/.test(v.replace(/<script[\s\S]*?<\/script>/g, ""))) throw new Error("пустое место на странице " + k);
mkdirSync(DIR + "out", { recursive: true });
writeFileSync(DIR + "out/pages.json", JSON.stringify(all));
writeFileSync(DIR + "../../../content/proto-bundles/aidvocat.json", JSON.stringify({ parts: {}, pages: all }));
console.log("собрано:", Object.entries(all).map(([k, v]) => `${k || "главная"} ${Math.round(v.length / 1024)} КБ`).join(", "));
