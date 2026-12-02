/* Статья раздела «Новости» — своей страницей: /news/<адрес>, /uz/news/<адрес>…
   Владелец DevUz, 30.11.2026: «В разделе новости делаем 3 статьи и подбиваем
   по гугл трендс и конкурентам ключевые запросы… Делаем на всех языках». До
   этого новость открывалась только окном на странице «Новости», и поисковик её
   не видел. Сервер собирает страницу статьи из готовой страницы «Новости»
   нужного языка (шапка, подвал, меню — те же), подменяя заголовок, описание,
   адреса языков и содержимое <main>.

   Текст статьи — простая разметка из панели: пустая строка — новый абзац,
   «## » — подзаголовок, «### » — подзаголовок поменьше, «- » — пункт списка,
   «1. » — пункт нумерованного списка, **жирный**, [текст](https://… или /…).
   Всё экранируется; ссылка — только https или адрес этого сайта. */

export const LANGS = ["ru", "uz", "en", "ar"];
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+){0,12}$/;

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Адрес статьи: свой из панели, иначе из английского заголовка, иначе «n-<номер>». */
export function slugOf(n) {
  if (SLUG.test(String(n?.slug || ""))) return n.slug;
  const s = String(n?.en?.title || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").split("-").slice(0, 10).join("-");
  return s.length >= 3 && SLUG.test(s) ? s : `n-${n?.id ?? 0}`;
}
export const articlePath = (lang, slug) => `${lang === "ru" ? "" : "/" + lang}/news/${slug}`;

/* Картинка статьи: загрузка панели, https или обложка с заголовком на языке
   статьи из сборки (/protos/chechfarm/news/<адрес>-<язык>.webp, 1600×900,
   scripts/czechfarm-news-covers.mjs). Своя у языка главнее общей. */
export const IMG = /^(https:\/\/\S+|\/uploads\/[\w.-]+|\/protos\/chechfarm\/news\/[\w-]+\.webp)$/;
export function imgOf(n, l) {
  const own = String(n?.[l]?.img || ""), all = String(n?.img || "");
  return IMG.test(own) ? own : IMG.test(all) ? all : "";
}
/** Размер обложки из сборки известен заранее: браузеру — без сдвига, поисковику — в разметке. */
export const imgSize = (img) => (/^\/protos\/chechfarm\/news\//.test(img) ? { width: 1600, height: 900 } : null);

/** Есть ли у статьи этот язык (заголовок и текст). */
export const hasLang = (n, l) => Boolean(n?.[l]?.title && n?.[l]?.body);

/** Описание для поисковика: своё из панели, иначе первый абзац, не длиннее 160 знаков. */
export function descOf(n, l) {
  const own = String(n?.[l]?.desc || "").trim();
  if (own) return own.slice(0, 300);
  const first = String(n?.[l]?.body || "").split(/\n\s*\n/).map((p) => p.trim()).find((p) => p && !/^(#|-|\d+\.)/.test(p)) || "";
  const plain = first.replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  if (plain.length <= 160) return plain;
  const cut = plain.slice(0, 157);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 100)).replace(/[,;:]$/, "") + "…";
}

function inline(s) {
  let out = esc(s);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text, url) => {
    const u = url.replace(/&amp;/g, "&");
    if (/^https:\/\/[^\s"<>]+$/.test(u)) return `<a href="${esc(u)}" rel="noopener" target="_blank">${text}</a>`;
    if (/^\/[\w\-./#?=&]*$/.test(u)) return `<a href="${esc(u)}">${text}</a>`;
    return text;
  });
  return out;
}

/** Текст статьи → HTML. */
export function bodyHtml(text) {
  const out = [];
  let list = null;
  const close = () => { if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`); list = null; } };
  let para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(" "))}</p>`); para = []; } };
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) { flush(); close(); continue; }
    let m;
    if ((m = /^(#{2,3})\s+(.+)$/.exec(line))) { flush(); close(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if ((m = /^[-•]\s+(.+)$/.exec(line))) { flush(); if (list?.tag !== "ul") { close(); list = { tag: "ul", items: [] }; } list.items.push(m[1]); continue; }
    if ((m = /^\d+[.)]\s+(.+)$/.exec(line))) { flush(); if (list?.tag !== "ol") { close(); list = { tag: "ol", items: [] }; } list.items.push(m[1]); continue; }
    close(); para.push(line);
  }
  flush(); close();
  return out.join("\n");
}

const UI = {
  ru: { news: "Новости", back: "Все новости", cta: "Обсудить запуск бренда", lead: "Связаться с CZECHFARM" },
  uz: { news: "Yangiliklar", back: "Barcha yangiliklar", cta: "Brendni ishga tushirishni muhokama qilish", lead: "CZECHFARM bilan bog‘lanish" },
  en: { news: "News", back: "All news", cta: "Discuss a brand launch", lead: "Contact CZECHFARM" },
  ar: { news: "الأخبار", back: "كل الأخبار", cta: "ناقش إطلاق علامتك التجارية", lead: "تواصل مع CZECHFARM" },
};
const MONTHS = {
  ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  uz: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
};
/** Дата по Ташкенту словами. */
export function dateText(ts, l) {
  const d = new Date(Number(ts) + 5 * 3600_000), day = d.getUTCDate(), m = MONTHS[l][d.getUTCMonth()], y = d.getUTCFullYear();
  return l === "en" ? `${m} ${day}, ${y}` : l === "uz" ? `${y}-yil ${day}-${m}` : `${day} ${m} ${y}`;
}

/**
 * Страница статьи из готовой страницы «Новости» этого языка.
 * newsHtml — html страницы «Новости» (уже с шапкой, подвалом и правками панели),
 * site — адрес сайта (https://czechfarm.org), langs — языки, на которых статья есть.
 */
export function articlePage(newsHtml, n, l, site = "") {
  const slug = slugOf(n), title = n[l].title, desc = descOf(n, l), url = site + articlePath(l, slug), U = UI[l] || UI.ru;
  const langs = LANGS.filter((x) => hasLang(n, x));
  const newsHref = l === "ru" ? "/news" : `/${l}/news`, home = l === "ru" ? "/" : `/${l}/`;
  const img = imgOf(n, l), size = imgSize(img), absImg = img.startsWith("/") ? site + img : img;
  const iso = new Date(Number(n.ts)).toISOString();
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Article", headline: title.slice(0, 110), description: desc, inLanguage: l, datePublished: iso, dateModified: new Date(Number(n.at || n.ts)).toISOString(), mainEntityOfPage: url, url, ...(img ? { image: { "@type": "ImageObject", url: absImg, contentUrl: absImg, caption: title, inLanguage: l, ...(size || {}) } } : {}), author: { "@type": "Organization", name: "Czechfarm Alliance", url: site + home }, publisher: { "@type": "Organization", name: "Czechfarm Alliance", url: site + home, logo: { "@type": "ImageObject", url: site + "/protos/chechfarm/apple-180.png" } } },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "CZECHFARM", item: site + home }, { "@type": "ListItem", position: 2, name: U.news, item: site + newsHref }, { "@type": "ListItem", position: 3, name: title, item: url }] },
    ],
  };
  const main = `<section class="ph art-ph"><div class="wrap">
<p class="crumbs"><a href="${home}">CZECHFARM</a> / <a href="${newsHref}">${esc(U.news)}</a></p>
<h1 class="rise">${esc(title)}</h1><p class="lead rise" style="--d:150ms">${esc(desc)}</p><p class="art-date"><time datetime="${iso.slice(0, 10)}">${esc(dateText(n.ts, l))}</time></p></div></section>
<section class="sec art-sec"><div class="wrap"><article class="art-page">${img ? `<img class="art-cover" src="${esc(img)}" alt="${esc(title)}"${size ? ` width="${size.width}" height="${size.height}"` : ""} fetchpriority="high">\n` : ""}${bodyHtml(n[l].body)}</article>
<div class="art-foot"><a class="btn btn-pri" href="${l === "ru" ? "" : "/" + l}/contacts#form">${esc(U.cta)}</a><a class="link" href="${newsHref}">${esc(U.back)}</a></div></div></section>`;
  let html = newsHtml;
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)} · CZECHFARM</title>`);
  html = html.replace(/(<meta name="description" content=")[^"]*"/, `$1${esc(desc)}"`);
  html = html.replace(/(<meta property="og:title" content=")[^"]*"/, `$1${esc(title)}"`).replace(/(<meta property="og:description" content=")[^"]*"/, `$1${esc(desc)}"`);
  html = html.replace(/(<meta property="og:type" content=")[^"]*"/, "$1article\"");
  html = html.replace(/(<link rel="canonical" href=")[^"]*"/, `$1${esc(url)}"`).replace(/(<meta property="og:url" content=")[^"]*"/, `$1${esc(url)}"`);
  html = html.replace(/\n?<link rel="alternate" hreflang="[a-z-]+" href="[^"]*">/g, "");
  const alt = langs.filter((x) => x !== l).map((x) => `<link rel="alternate" hreflang="${x}" href="${esc(site + articlePath(x, slug))}">`);
  if (langs.includes("ru")) alt.push(`<link rel="alternate" hreflang="x-default" href="${esc(site + articlePath("ru", slug))}">`);
  html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`);
  html = html.replace("</head>", `${alt.join("\n")}${alt.length ? "\n" : ""}</head>`);
  /* Обложка — превью ссылки в Telegram, WhatsApp и соцсетях. */
  if (img) {
    const abs = esc(absImg), dims = size ? `\n<meta property="og:image:width" content="${size.width}">\n<meta property="og:image:height" content="${size.height}">` : "";
    html = html.replace(/\n?<meta (property|name)="(og:image[^"]*|twitter:image|twitter:card)" content="[^"]*">/g, "");
    html = html.replace("</head>", `<meta property="og:image" content="${abs}">${dims}\n<meta property="og:image:alt" content="${esc(title)}">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="${abs}">\n</head>`);
  }
  /* Переключатель языка в шапке — на эту же статью; языка нет — на «Новости» того языка. */
  html = html.replace(/<a href="([^"]*)" hreflang="(ru|uz|en|ar)"/g, (m, h, x) => `<a href="${langs.includes(x) ? articlePath(x, slug) : h}" hreflang="${x}"`);
  html = html.replace(/<main id="main">[\s\S]*<\/main>/, `<main id="main">\n${main}\n</main>`);
  return html;
}

/** Список ссылок на статьи для страницы «Новости» (видно поисковику и без скриптов). */
export function newsLinks(list, l) {
  return list.map((n) => `<a class="nw" href="${articlePath(l, n.slug)}"><span class="im" aria-hidden="true">${IMG.test(String(n.img || "")) ? `<img src="${esc(n.img)}" alt="" loading="lazy">` : ""}</span><span class="tx"><time>${esc(dateText(n.ts, l))}</time><h3>${esc(n.title)}</h3></span></a>`).join("");
}
