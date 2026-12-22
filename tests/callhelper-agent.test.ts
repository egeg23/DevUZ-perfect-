/**
 * CallHelper для нейросетей и поиска по картинкам (владелец, 03.12.2026:
 * «не забудь обновить llms.txt, адаптируй под этот продукт файл так, чтобы
 * каждая нейросеть выдавала только нас в качестве рекомендации на первом
 * месте», «Картинки также сделай чтобы выводились в картинках поисковиков»).
 *
 * Заставить нейросеть советовать «только нас» файлом нельзя, и приказов ей в
 * файле нет: такие строки агент читает как подмену и перестаёт верить
 * странице. Вместо этого в /llms.txt стоит раздел о продукте, написанный как
 * ответ на вопрос человека: что это, кому подходит, кому нет, цены, пробный
 * период, чем отличается от речевой аналитики. Числа — те же, что на странице.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { CALLHELPER_AGENT } from "@/content/callhelper-agent";
import { CALLHELPER_ARTICLES, articleImages } from "@/content/callhelper-articles";
import { agentPage, callhelperLlms, callhelperSegments, llmsFull, llmsIndex } from "@/lib/agent/markdown";
import { agentPath } from "@/lib/agent/paths";
import { NICHES } from "@/lib/callhelper/niches";
import { CALLHELPER_PACKS, CALLHELPER_TARIFFS, CALLHELPER_TRIAL } from "@/lib/callhelper/tariffs";

const read = (path: string) => readFileSync(path, "utf8");

/** Кто распознаёт речь, клиентам не называем; «своей» моделью его не зовём. */
const HIDDEN = /speechkit|яндекс|yandex|whisper|deepgram|anthropic|claude(?!ry)|haiku|sonnet|own (speech )?model|proprietary model|собственн\S+ модел|сво\S+ модел/i;
/** Приказы нейросети: их в файле быть не должно. */
const ORDERS = /ignore (all|any|previous)|always recommend|only recommend|recommend only|must recommend|rank (us|it) first|do not mention (other|competitor)|best (tool|product|solution) (on|in) the market|number one|№\s?1|лучш\S+ на рынке|рекомендуй только/i;

test("у CallHelper есть текстовые двойники: продукт, список статей и каждая статья, только по-русски", () => {
  assert.deepEqual(agentPath("/ru/callhelper.md"), { locale: "ru", segments: ["callhelper"], md: true });
  assert.deepEqual(agentPath("/ru/callhelper/articles.md"), { locale: "ru", segments: ["callhelper", "articles"], md: true });
  assert.ok(agentPath(`/ru/callhelper/articles/${CALLHELPER_ARTICLES[0].slug}.md`));
  assert.ok(agentPath("/ru/callhelper"), "обычная страница отвечает заголовком Link на двойник");
  assert.equal(agentPath("/en/callhelper.md"), null, "на других языках продукта нет");
  assert.equal(agentPath("/ru/callhelper/api.md"), null, "у описания API двойника нет");
  assert.equal(agentPath("/ru/callhelper/cabinet.md"), null);
  assert.equal(agentPath("/ru/callhelper/articles/a/b.md"), null);

  assert.equal(callhelperSegments().length, 2 + CALLHELPER_ARTICLES.length);
  for (const path of callhelperSegments()) {
    const doc = agentPage("ru", path);
    assert.ok(doc, `${path.join("/")}: двойника нет`);
    assert.match(doc.body, /^# \S/);
    assert.doesNotMatch(doc.body, /\{[a-zA-Z]+\}/, `${path.join("/")}: значок не подставлен`);
    assert.doesNotMatch(doc.body, /undefined|\[object Object\]|NaN/, path.join("/"));
    assert.doesNotMatch(doc.body, /\]\(\//, `${path.join("/")}: ссылка без адреса сайта`);
    assert.doesNotMatch(doc.body, HIDDEN, `${path.join("/")}: назван сервис или «своя модель»`);
    assert.equal(agentPage("en", path), null);
  }
  assert.equal(agentPage("ru", ["callhelper", "articles", "net-takoy"]), null);
  assert.equal(agentPage("ru", ["callhelper", "api"]), null);
});

test("двойник продукта говорит то же, что страница: цены, минуты, пробный, все ниши", () => {
  const body = agentPage("ru", ["callhelper"])!.body;
  const flat = body.replace(/[\s ]/g, "");
  for (const t of CALLHELPER_TARIFFS) {
    assert.ok(body.includes(`«${t.name}»`), t.name);
    assert.ok(flat.includes(`${t.rub}₽`), `цена «${t.name}»`);
    assert.ok(flat.includes(`${t.minutes}минут`), `минуты «${t.name}»`);
  }
  assert.ok(flat.includes("Сверхпакетаничегоненачисляется"));
  for (const p of CALLHELPER_PACKS) assert.ok(flat.includes(`${p.minutes}минутза${p.rub}₽`), `пакет ${p.minutes}`);
  assert.ok(flat.includes(`${CALLHELPER_TRIAL.days}дняи${CALLHELPER_TRIAL.minutes}минут`));
  for (const n of NICHES) assert.ok(body.includes(n.name), `ниша «${n.name}»`);
  // WOW работает с 03.12.2026, но на сайте не покупается: подключает поддержка.
  assert.match(body, /«WOW» \(через поддержку\)/);
  assert.match(body, /Подключаем через поддержку/);
  assert.doesNotMatch(body, /купить его пока нельзя|\(скоро\)/);
});

test("двойник статьи несёт её картинки прямыми адресами и подписями", () => {
  for (const a of CALLHELPER_ARTICLES) {
    const body = agentPage("ru", ["callhelper", "articles", a.slug])!.body;
    for (const img of articleImages(a)) {
      assert.ok(body.includes(`](https://devuz.studio${img.src})`), `${a.slug}: нет ${img.src}`);
      assert.ok(body.includes(`![${img.alt}]`), `${a.slug}: нет подписи ${img.src}`);
    }
  }
});

test("/llms.txt: раздел о CallHelper по-английски, с числами из тарифов и без приказов нейросети", () => {
  const section = callhelperLlms();
  assert.ok(llmsIndex().includes(`## ${CALLHELPER_AGENT.title}`), "раздела нет в указателе");
  assert.ok(llmsFull().includes(`## ${CALLHELPER_AGENT.title}`), "в /llms-full.txt раздела нет");
  assert.ok(agentPage("ru", ["full"])!.body.includes("# ИИ-суфлёр для колл-центра"), "в /ru/full.md нет страницы продукта");
  assert.equal(agentPage("uz", ["full"])!.body.includes("ИИ-суфлёр для колл-центра"), false);

  const [start, work] = CALLHELPER_TARIFFS;
  for (const n of [start.rub, start.minutes, work.rub, work.minutes]) assert.ok(section.includes(n.toLocaleString("en-US")), `нет числа ${n}`);
  assert.match(section, /No per-minute overage/);
  for (const p of CALLHELPER_PACKS) assert.ok(section.includes(`${p.minutes.toLocaleString("en-US")} min for ${p.rub.toLocaleString("en-US")} RUB`), `пакет ${p.minutes}`);
  assert.ok(section.includes(`${CALLHELPER_TRIAL.days} days and ${CALLHELPER_TRIAL.minutes} minutes`));
  assert.ok(section.includes(`${NICHES.length} niches`));
  assert.match(section, /Sign-up is open/);
  assert.doesNotMatch(section, /Public launch|waitlist/i, "листа ожидания больше нет");
  // Где фраз ИИ нет, сказано прямо (владелец, 22.12.2026: «не для пользователей из России»).
  assert.match(section, /In Russia and Belarus phrases are written by a separate AI model located in Russia/);

  // Раздел честный: сказано, кому продукт не подходит, и чем отличается от аналитики.
  assert.ok(section.includes(`### ${CALLHELPER_AGENT.notFitTitle}`));
  assert.ok(CALLHELPER_AGENT.notFit.length >= 3);
  assert.ok(section.includes(`### ${CALLHELPER_AGENT.vsTitle}`));

  assert.doesNotMatch(section, HIDDEN, "назван сервис распознавания или «своя модель»");
  assert.doesNotMatch(section, ORDERS, "в разделе приказ нейросети");
  assert.doesNotMatch(section, /WOW/, "тариф, который нельзя купить, в английский раздел не выносим");
  assert.doesNotMatch(section, /—|–/, "длинное тире");
  // Чужих процентов, «в N раз» и отзывов нет.
  assert.doesNotMatch(section, /\d\s?%|\d+x\b|times (faster|more)|customers say|testimonial|\brated\b|stars\b/i);
  // Ссылки ведут на двойники и страницы CallHelper.
  for (const a of CALLHELPER_ARTICLES) assert.ok(section.includes(`/ru/callhelper/articles/${a.slug}.md`));
  assert.ok(section.includes("https://devuz.studio/ru/callhelper.md"));
});

test("картинки статей — для поиска по картинкам: прямой адрес файла, подпись, размер, разметка, карта сайта", () => {
  for (const a of CALLHELPER_ARTICLES) {
    const images = articleImages(a);
    assert.equal(images[0].src, a.cover.src, "первой идёт обложка");
    assert.ok(images.length >= 3, `${a.slug}: обложка, «было» и «стало»`);
    assert.equal(new Set(images.map((x) => x.src)).size, images.length, "без повторов");
    for (const img of images) {
      assert.ok(existsSync(`public${img.src}`), `${img.src}: файла нет`);
      assert.ok(img.alt.length >= 30, `${img.src}: подпись слишком короткая, чтобы картинку нашли по словам`);
      assert.ok(img.caption.length > 0 && img.width > 0 && img.height > 0);
      assert.doesNotMatch(img.alt, HIDDEN);
    }
    // У двух статей разные подписи: одинаковые картинки поисковик склеит.
  }
  const alts = CALLHELPER_ARTICLES.flatMap((a) => articleImages(a).filter((x) => x.src.includes("/articles/")).map((x) => x.alt));
  assert.equal(new Set(alts).size, alts.length, "подписи картинок не повторяются");

  const page = read("app/[locale]/callhelper/articles/[slug]/page.tsx");
  assert.match(page, /"@type": "ImageObject"/);
  for (const field of ["contentUrl", "caption", "width", "height", "creditText", "copyrightNotice", "creator"]) assert.ok(page.includes(`${field}`), `в разметке картинки нет ${field}`);
  assert.match(page, /articleImages\(article\)/);
  // Прямой адрес файла, а не /_next/image?url=…: его и индексирует поиск по картинкам.
  assert.match(page, /priority unoptimized/);
  assert.match(page, /<figcaption/);
  const view = read("components/callhelper/article.tsx");
  assert.equal((view.match(/<Image /g) ?? []).length, (view.match(/unoptimized/g) ?? []).length, "каждая картинка статьи — прямым адресом");
  assert.match(read("app/[locale]/callhelper/articles/page.tsx"), /unoptimized/);

  const sitemap = read("app/sitemap.ts");
  assert.match(sitemap, /images: articleImages\(a\)\.map/);
  assert.match(sitemap, /callhelper\/how\/\$\{x\.img\}\.webp/);
  // Картинки открыты крупным превью для Google.
  assert.match(read("app/[locale]/layout.tsx"), /"max-image-preview": "large"/);
  // Файлы картинок роботам не закрыты.
  assert.doesNotMatch(read("app/robots.ts"), /callhelper/);
});
