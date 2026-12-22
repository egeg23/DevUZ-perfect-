import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_ARTICLES, CALLHELPER_ARTICLES_COPY, CALLHELPER_ARTICLES_PATH, articlePath, articleValues, fillArticle, type ArticleBlock, type CallHelperArticle } from "@/content/callhelper-articles";
import { CALLHELPER_TARIFFS, CALLHELPER_TRIAL } from "@/lib/callhelper/tariffs";
import { plainTextProblems } from "@/lib/proto/plain-text";
import { siteUrls } from "@/lib/seo/site-urls";

const read = (path: string) => readFileSync(path, "utf8");

// Владелец, 03.12.2026: «написание 1-2 статей только на русском языке для
// callhelper, используем только запросы Яндекс / Гугл. Делаем через хигсфилд
// было - стало, зачем надо».

/** Весь текст статьи одной строкой: то, что читает человек. */
function textOf(a: CallHelperArticle): string {
  const parts: string[] = [a.title, a.description, a.h1, a.lead, a.cover.alt];
  const add = (b: ArticleBlock) => {
    if (b.kind === "h2" || b.kind === "p") parts.push(b.text);
    if (b.kind === "list") parts.push(...b.items);
    if (b.kind === "steps") for (const s of b.items) parts.push(s.t, s.d);
    if (b.kind === "compare") {
      for (const side of [b.before, b.after]) parts.push(side.alt, side.title, ...side.points);
      if (b.note) parts.push(b.note);
    }
    if (b.kind === "shot") parts.push(b.alt, b.caption);
    if (b.kind === "table") parts.push(...b.head, ...b.rows.flat());
    if (b.kind === "say") parts.push(b.client, b.operator, ...b.lines.map((l) => l.text));
  };
  a.blocks.forEach(add);
  for (const f of a.faq) parts.push(f.q, f.a);
  return parts.join("\n");
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[‑-]/g, " ").replace(/\*\*/g, "").replace(/\s+/g, " ");

// Владелец, 22.12.2026: «накидывай статьи по этому сервису и кому он полезен будет со ссылками».
test("статьи только по-русски, у каждой свой адрес, запрос, обложка и дата", () => {
  assert.ok(CALLHELPER_ARTICLES.length >= 5);
  assert.equal(new Set(CALLHELPER_ARTICLES.map((a) => a.query)).size, CALLHELPER_ARTICLES.length);
  assert.equal(new Set(CALLHELPER_ARTICLES.map((a) => a.cover.src)).size, CALLHELPER_ARTICLES.length);
  const slugs = CALLHELPER_ARTICLES.map((a) => a.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const a of CALLHELPER_ARTICLES) {
    assert.match(a.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.match(a.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(a.updated >= a.date);
    assert.ok(/[а-яё]/i.test(a.h1), `${a.slug}: статья по-русски`);
  }
});

test("запрос статьи стоит в заголовке вкладки, описании, H1 и первом абзаце; цифры спроса записаны", () => {
  for (const a of CALLHELPER_ARTICLES) {
    const q = norm(a.query);
    for (const [where, text] of [["title", a.title], ["description", a.description], ["h1", a.h1], ["lead", a.lead]] as const) {
      assert.ok(norm(text).includes(q), `${a.slug}: в ${where} нет запроса «${a.query}»`);
    }
    assert.ok(norm(a.title).indexOf(q) < 25, `${a.slug}: запрос не в начале заголовка`);
    assert.ok(a.title.length <= 100, `${a.slug}: заголовок ${a.title.length} знаков`);
    assert.ok(a.description.length >= 110 && a.description.length <= 190, `${a.slug}: описание ${a.description.length} знаков`);
    // Запросы — из Вордстата и планировщика Google, а не из головы.
    assert.ok(a.queries.length >= 3, `${a.slug}: нет цифр спроса`);
    assert.ok(a.queries.some((x) => norm(x.phrase) === q), `${a.slug}: главный запрос без цифры`);
    for (const x of a.queries) {
      assert.ok(x.yandex !== null || x.google !== null, `${a.slug}: «${x.phrase}» без цифры`);
      for (const n of [x.yandex, x.google]) if (n !== null) assert.ok(Number.isInteger(n) && n > 0, `${a.slug}: «${x.phrase}» ${n}`);
    }
  }
});

test("текст: без длинных тире и штампов, без имени сервиса распознавания и «своей модели», без чужих процентов", () => {
  for (const a of CALLHELPER_ARTICLES) {
    const text = textOf(a);
    assert.deepEqual(plainTextProblems({ text }), [], `${a.slug}: тире или штамп`);
    assert.doesNotMatch(text, /speechkit|яндекс|yandex|whisper|anthropic|claude|gpt/i, `${a.slug}: назван сервис или модель`);
    assert.doesNotMatch(text, /(?:сво[яюей]{1,2}|собственн\S+)\s+(?:модел|нейросет|распознаван)/i, `${a.slug}: «своя модель»`);
    assert.doesNotMatch(text, /\d\s?%|в\s+\d+\s+раз|гарантир/i, `${a.slug}: процент, «в N раз» или гарантия результата`);
    assert.doesNotMatch(text, /WOW/, `${a.slug}: тариф WOW в статьи не выносим`);
  }
});

test("числа: цены и минуты только значками из тарифов, остальные — наши замеры", () => {
  // Наши замеры и разборы (CLAUDE.md, CallHelper): 42 формулировки, из них 3
  // узнаёт список слов, 39 — нет; 41 запись звонков, 16 из 20 кончились
  // «сам перезвоню»; замер скорости 2 декабря 2026 года.
  const OWN_NUMBERS = new Set(["42", "39", "41", "20", "16", "2", "2026"]);
  const tariffNumbers = [...CALLHELPER_TARIFFS.flatMap((t) => [t.rub, t.minutes]), CALLHELPER_TRIAL.minutes].map(String);
  for (const a of CALLHELPER_ARTICLES) {
    const raw = textOf(a).replace(/\{\w+\}/g, "");
    for (const n of raw.match(/\d[\d\s]*\d|\d/g) ?? []) {
      const digits = n.replace(/\s/g, "");
      assert.ok(OWN_NUMBERS.has(digits), `${a.slug}: число ${n} не из тарифов и не из наших замеров`);
      assert.ok(!tariffNumbers.includes(digits), `${a.slug}: цена ${n} вписана руками`);
    }
    const filled = fillArticle(a);
    assert.doesNotMatch(textOf(filled) + filled.ctaLead, /\{\w+\}/, `${a.slug}: значок не подставлен`);
  }
  const values = articleValues();
  assert.equal(values.start, CALLHELPER_TARIFFS[0].rub.toLocaleString("ru-RU").replace(/\s/g, " "));
  assert.equal(values.trialDays, String(CALLHELPER_TRIAL.days));
  assert.match(fillArticle(CALLHELPER_ARTICLES[0]).ctaLead, /Пробный период: \d+ дня/);
});

test("«было» и «стало»: пара картинок в каждой статье, файлы на месте, подписаны иллюстрацией", () => {
  for (const a of CALLHELPER_ARTICLES) {
    const pairs = a.blocks.filter((b) => b.kind === "compare");
    assert.ok(pairs.length >= 1, `${a.slug}: нет «было — стало»`);
    for (const b of pairs) {
      if (b.kind !== "compare") continue;
      assert.equal(b.note, CALLHELPER_ARTICLES_COPY.illustration, `${a.slug}: картинка не подписана иллюстрацией`);
      for (const side of [b.before, b.after]) {
        assert.ok(existsSync(`public${side.img}`), `${side.img}: файла нет`);
        assert.ok(side.alt.length >= 30 && side.points.length >= 3, `${a.slug}: ${side.img}`);
      }
      assert.match(b.before.alt, /^Было:/);
      assert.match(b.after.alt, /^Стало:/);
    }
    assert.ok(existsSync(`public${a.cover.src}`), `${a.cover.src}: обложки нет`);
    for (const b of a.blocks) if (b.kind === "shot") {
      assert.ok(existsSync(`public${b.img}`), b.img);
      assert.match(b.caption, /демо-данных/, `${a.slug}: снимок экрана без пометки о демо-данных`);
    }
  }
});

test("устройство статьи: оглавление, вопросы, ссылки только на свои страницы", () => {
  const own = new Set(["/ru/callhelper", "/ru/callhelper/privacy", "/ru/callhelper/offer", "/ru/callhelper/extension", ...CALLHELPER_ARTICLES.map((a) => `/ru/${articlePath(a.slug)}`)]);
  for (const a of CALLHELPER_ARTICLES) {
    const ids = a.blocks.flatMap((b) => (b.kind === "h2" && b.id ? [b.id] : []));
    assert.ok(ids.length >= 5, `${a.slug}: мало разделов`);
    assert.equal(new Set(ids).size, ids.length, `${a.slug}: якоря повторяются`);
    assert.ok(a.faq.length >= 4, `${a.slug}: мало вопросов`);
    const links = [...textOf(a).matchAll(/\]\((\/[^)\s]*)\)/g)].map((m) => m[1]);
    assert.ok(links.includes("/ru/callhelper"), `${a.slug}: нет ссылки на продукт`);
    for (const href of links) assert.ok(own.has(href), `${a.slug}: ссылка ${href} никуда не ведёт`);
    assert.ok(textOf(a).split(/\s+/).length >= 700, `${a.slug}: короткая статья`);
  }
});

test("статьи в карте сайта, IndexNow, версии для агентов и на странице продукта", () => {
  const sitemap = read("app/sitemap.ts");
  assert.match(sitemap, /CALLHELPER_ARTICLES\.map\(/);
  assert.match(sitemap, /CALLHELPER_ARTICLES_PATH/);
  const urls = siteUrls("https://devuz.studio");
  assert.ok(urls.includes(`https://devuz.studio/ru/${CALLHELPER_ARTICLES_PATH}`));
  for (const a of CALLHELPER_ARTICLES) assert.ok(urls.includes(`https://devuz.studio/ru/${articlePath(a.slug)}`), a.slug);
  assert.match(read("lib/agent/markdown.ts"), /Статьи: \$\{CALLHELPER_ARTICLES\.map/);
  assert.match(read("app/[locale]/callhelper/page.tsx"), /id="articles"/);
  const page = read("app/[locale]/callhelper/articles/[slug]/page.tsx");
  assert.match(page, /"@type": "Article"/);
  assert.match(page, /faqSchema\(/);
  assert.match(page, /breadcrumbSchema\(/);
  assert.match(page, /if \(locale !== "ru"\) redirect/);
});
