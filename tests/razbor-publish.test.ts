import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { EVIDENCE_RULES, evidenceFor, shootableCodes } from "@/lib/razbor/evidence";
import { shotUrl, toItem } from "@/lib/razbor/store";

const ROOT = new URL("../", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, ROOT), "utf8");

/**
 * Кнопка «Опубликовать» и то, что она обещает.
 *
 * Разбор публиковался в базу и не появлялся на сайте: маршрут знал ровно те
 * адреса, которые были известны на сборке, а известны они были из файла,
 * пустого с самого начала. Кнопка честно писала строку, страница честно
 * отвечала 404, и обе были по-своему правы.
 */

test("страница разбора не отказывает адресу, которого не было на сборке", () => {
  const page = read("app/[locale]/razbor/[slug]/page.tsx");

  assert.ok(
    !/^\s*export const dynamicParams = false/m.test(page),
    "dynamicParams = false вернулся — всё опубликованное из панели снова будет 404",
  );
  for (const path of ["razbor", "marketing/articles"]) {
    const source = read(`app/[locale]/${path}/[slug]/page.tsx`);
    assert.match(source, /export const dynamic = "force-dynamic"/, "запрос к базе с no-store на статической странице даёт 500");
    assert.doesNotMatch(source, /generateStaticParams|export const revalidate/);
  }
});

test("список раздела и карта сайта тоже обновляются без выкатки", () => {
  // Список разборов и маркетинг со статьями — на каждый запрос: сборка идёт
  // в GitHub без базы, и копия со сборки выходила пустой (10.10.2026).
  for (const file of ["app/[locale]/razbor/page.tsx", "app/[locale]/marketing/page.tsx"]) {
    assert.match(read(file), /export const dynamic = "force-dynamic"/, file);
    assert.doesNotMatch(read(file), /export const revalidate/, file);
  }
  // Карта — на каждый запрос: сборка идёт в GitHub без базы, и карта со
  // сборки выходила без разборов (10.10.2026: 2 адреса раздела из 38).
  assert.match(read("app/sitemap.ts"), /export const dynamic = "force-dynamic"/);
  assert.doesNotMatch(read("app/sitemap.ts"), /export const revalidate/);
});

test("каждое действие над разбором сбрасывает кэш страниц", () => {
  const actions = read("app/admin/razbor/actions.ts");

  // Сброс собран в одну функцию нарочно: четыре действия меняют одно и то
  // же, и четыре списка путей разъехались бы на первом же новом действии.
  assert.match(actions, /function refresh\(/);
  for (const path of ["paths.ru", "paths.uz", '"/ru/razbor"', '"/uz/razbor"', '"/sitemap.xml"']) {
    assert.ok(actions.includes(`revalidatePath(${path})`), `не сбрасывается ${path}`);
  }
  for (const action of ["publishAction", "unpublishAction", "deleteAction", "rejectAction", "saveAction"]) {
    assert.match(actions, new RegExp(`export async function ${action}`), `нет действия ${action}`);
    }
});

test("публикация зовёт поисковиков, а не ждёт следующей выкатки", () => {
  const actions = read("app/admin/razbor/actions.ts");

  // Карту сайта сбрасывает `refresh` — Google дальше приходит сам. Bing и
  // Яндекс ждут пинга, и пинг уходил только на выкатке: разбор,
  // опубликованный кнопкой, доходил до них через неделю, а не в тот же день.
  assert.match(actions, /announceRazbors/, "публикация больше не пингует IndexNow");
  assert.match(
    actions,
    /after\(async \(\) => \{/,
    "пинг перестал быть фоновым — редирект в панель ждёт три попытки с повторами",
  );
  assert.ok(
    /if \(result\.ok\) announce\(\);/.test(actions),
    "пинг уходит и когда публикация не прошла — поисковик позовут к странице, которой нет",
  );

  // Один список адресов на выкатку и на кнопку. Разойдясь, они стали бы
  // пинговать разные наборы, и «дошло или нет» выяснять было бы нечем.
  const route = read("app/api/indexnow/route.ts");
  // С 26.11.2026 выкатка зовёт announceDeploy: те же свежие разборы, а раз в
  // сутки ещё главные страницы и проекты (tests/indexnow-site.test.ts).
  assert.match(route, /announceDeploy/, "выкатка собирает пинг сама");
  const announce = read("lib/razbor/announce.ts");
  const deploy = announce.slice(announce.indexOf("export async function announceDeploy"));
  assert.match(deploy, /freshRazborUrls\(siteUrl, \{ locales: RAZBOR_LOCALES, items: razbors \}\)/, "выкатка и кнопка пингуют разные разборы");
  for (const gone of ["buildPayload", "freshRazborUrls", "sendPing"]) {
    assert.ok(!route.includes(gone), `сборка пинга вернулась в маршрут: ${gone}`);
  }
});

test("правка не трогает адрес, запрос и цену", () => {
  const actions = read("app/admin/razbor/actions.ts");

  // Адрес опубликованного разбора уже стоит в поиске и в карте сайта.
  // Переименовать его тихо — значит потерять позицию и оставить битую
  // ссылку у всех, кто успел сослаться.
  assert.match(actions, /label: previous\.label/);
  assert.match(actions, /query: previous\.query/);
  assert.match(actions, /price: previous\.price/);
  assert.ok(!/slug_ru:/.test(actions), "правка меняет адрес страницы");
});

test("удаление требует слова, а не одной кнопки", async () => {
  const actions = read("app/admin/razbor/actions.ts");
  assert.match(actions, /if \(!isDeleteWord\(confirm\)\) redirect\("\/admin\/razbor\?r=confirm"\)/);
  // Слово — на языке панели; засчитывается только оно, а не что угодно.
  const { isDeleteWord } = await import("@/content/admin-panel/razbor");
  for (const word of ["удалить", " Удалить ", "o‘chirish", "o'chirish", "usuń"]) assert.ok(isDeleteWord(word), word);
  for (const word of ["", "да", "delete", "удали"]) assert.equal(isDeleteWord(word), false, word);
  // Удаление сносит и отпечаток адреса, то есть возвращает сайт в очередь
  // ночной смены. Такое не должно случаться от промаха мимо кнопки.
  assert.match(read("app/admin/razbor/page.tsx"), /name="confirm"/);
});

test("панель показывает историю, а не только очередь на проверку", () => {
  const page = read("app/admin/razbor/page.tsx");
  assert.match(page, /history\(\)/);
  // Подписи — в словаре панели (content/admin-panel/razbor.ts).
  assert.match(page, /t\.published\(published\.length\)/);
  assert.match(page, /\{t\.unpublish\}/);
  const dict = read("content/admin-panel/razbor.ts");
  assert.match(dict, /Опубликованы · /);
  assert.match(dict, /Снять с публикации/);
  assert.match(page, /admin\/razbor\/\$\{row\.id\}/, "нет ссылки на правку");
});

/* ── Снимки находок ─────────────────────────────────────────────────────── */

test("правило снимка знает, чем искать место", () => {
  for (const [code, rule] of Object.entries(EVIDENCE_RULES)) {
    if (rule.mode === "element") {
      assert.ok(rule.hunt, `${code}: обводить нечем — нет приёма поиска`);
    } else {
      assert.equal(rule.hunt, undefined, `${code}: снимок всего экрана не обводит элемент`);
    }
    for (const locale of ["ru", "uz"] as const) {
      assert.ok(rule.caption[locale]?.trim().length > 3, `${code}: пустая подпись на «${locale}»`);
    }
  }
});

test("подписи по-узбекски не переписаны с русских", () => {
  const same = Object.entries(EVIDENCE_RULES).filter(([, rule]) => rule.caption.ru === rule.caption.uz);
  assert.deepEqual(same.map(([code]) => code), [], "узбекская подпись совпадает с русской");
});

test("снимки обещаются только тем находкам, которые аудит действительно находит", () => {
  const sources = ["lib/audit/checks.ts", "lib/audit/design.ts", "lib/audit/deep.ts"].map(read).join("\n");
  const known = new Set(Array.from(sources.matchAll(/code: "([a-z0-9_]+)"/g)).map((m) => m[1]));

  for (const code of shootableCodes()) {
    assert.ok(known.has(code), `${code}: правило снимка есть, а такой находки не бывает`);
  }
});

test("приёмы поиска из правил реализованы в браузерном коде", () => {
  const inPage = read("lib/razbor/in-page.ts");
  for (const rule of Object.values(EVIDENCE_RULES)) {
    if (!rule.hunt) continue;
    assert.ok(inPage.includes(`"${rule.hunt}"`), `приём «${rule.hunt}» не реализован`);
  }
});

test("незнакомый код остаётся без снимка, а не получает чужой", () => {
  assert.equal(evidenceFor("no_sitemap"), null, "карту сайта нечем показать");
  assert.equal(evidenceFor(""), null);
  assert.equal(evidenceFor(undefined), null);
});

/* ── Как снимки доезжают до страницы ────────────────────────────────────── */

test("путь в бакете превращается в адрес, а готовый адрес не ломается", () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  assert.equal(
    shotUrl("abc/before-desktop.png"),
    "https://example.supabase.co/storage/v1/object/public/razbor/abc/before-desktop.png",
  );
  // Снимки старых разборов лежат в репозитории. Переписать их путь значило
  // бы сломать страницы, которые уже в поиске.
  assert.equal(shotUrl("/razbor/foo/before.png"), "/razbor/foo/before.png");
  assert.equal(shotUrl("https://cdn.example/x.png"), "https://cdn.example/x.png");
  assert.equal(shotUrl(null), "");
});

test("испорченная запись снимка отбрасывается целиком", () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  const item = toItem(
    {
      slug_ru: "a",
      slug_uz: "b",
      article_ru: { title: "t", findings: [{ code: "tiny_text", title: "x", impact: "y", fix: "z" }] },
      shot_findings: {
        tiny_text: { path: "a32bbf21-1fc6-43e2-bb0e-1e5dde7899d7/before-desktop.png", width: 2880, height: 640 },
        // Без размеров рисовать нечем: высота выреза у каждого своя, и
        // подставленные наугад числа растянули бы доказательство.
        no_phone: { path: "id/f-no_phone.png" },
        marquee: { width: 10, height: 10 },
        font_zoo: "просто строка",
      },
    },
    "ru",
  );

  assert.ok(item);
  assert.deepEqual(Object.keys(item.shots.findings), ["tiny_text"]);
  assert.equal(item.findings[0].code, "tiny_text", "код находки не доехал до страницы");
});

test("страница переживает разбор без единого снимка", () => {
  const page = read("app/[locale]/razbor/[slug]/page.tsx");
  // Пустая строка в src у next/image — исключение при отрисовке, то есть
  // пятисотая на странице, которая пришла из поиска.
  assert.match(page, /if \(!desktop && !mobile\) return null;/);
  assert.match(page, /const hasBefore = Boolean\(item\.shots\.beforeDesktop \|\| item\.shots\.beforeMobile\)/);
  // Макет без снимка живого сайта — картинка нашей работы под заголовком
  // «как сделали бы мы» и без того, с чем её сравнивать: реклама на месте
  // доказательства.
  assert.match(page, /hasBefore && \(item\.shots\.afterDesktop \|\| item\.shots\.afterMobile\)/);
  assert.ok(!/image: \[`\$\{siteUrl\}/.test(page), "разметка обещает картинки, которых может не быть");
});

/* ── Смена приносит коды ────────────────────────────────────────────────── */

test("смена просит у модели код находки и не верит выдуманному", () => {
  const shift = read("lib/razbor/shift-run.ts");
  assert.match(shift, /required: \["code", "title", "impact", "fix"\]/);
  assert.match(shift, /\[\$\{f\.code\}\]/, "коды не показаны модели в списке находок");
  assert.match(
    shift,
    /codes\.has\(String\(f\.code\)\)/,
    "код принимается как есть — находка получит чужой снимок или никакой",
  );
});

test("съёмка идёт отдельным проходом и не тащит браузер в боевой образ", () => {
  const workflow = read(".github/workflows/razbor-shots.yml");
  // Браузер ставится один раз и живёт в кэше: скачивать сто семьдесят
  // мегабайт каждую ночь — это оплаченный трафик за ту же самую работу.
  assert.match(workflow, /ls -d "\$HOME"\/\.cache\/ms-playwright\/chromium-\*/);
  assert.match(workflow, /scripts\/razbor-shots\.mjs/);

  const dockerfile = read("Dockerfile");
  assert.ok(!/playwright/i.test(dockerfile), "браузер уехал в боевой образ");
});

test("код находки из формы сверяется со списком, а не берётся как есть", () => {
  const actions = read("app/admin/razbor/actions.ts");
  // Форма приходит из браузера, то есть из рук кого угодно. Чужой код
  // поставил бы под находкой снимок другого места — с уверенной подписью,
  // которую страница возьмёт из правил.
  assert.match(actions, /const known = new Set\(shootableCodes\(\)\);/);
  assert.match(actions, /known\.has\(code\)/);
});

test("в правке выбирают только из находок этого сайта", () => {
  const page = read("app/admin/razbor/[id]/page.tsx");
  assert.match(page, /row\.auditCodes\.filter/);
  assert.match(page, /shootable\.has\(code\)/);
  // Прежний код остаётся в списке, даже если аудит его больше не выносит:
  // иначе открытие страницы правки молча отвязало бы снятую картинку.
  assert.match(page, /finding\.code \? \[finding\.code\] : \[\]/);
});

test("отчёт аудита не тащится в списки", () => {
  const store = read("lib/razbor/store.ts");
  // Он весит больше всего остального вместе взятого, а списку на сто
  // разборов не нужен ни разу.
  const columns = store.slice(store.indexOf("const ROW_COLUMNS =")).split(";")[0];
  assert.ok(columns.includes("article_ru"), "не нашёл набор колонок — проверка бессмысленна");
  assert.ok(!columns.includes("report"), "отчёт попал в общий набор колонок");
  assert.match(store, /\$\{ROW_COLUMNS\}, report/);
});

test("браузер для съёмки доступен там, где съёмка идёт", () => {
  // Первый живой прогон упал здесь: playwright-core числился
  // dev-зависимостью, а сервер ставит `npm ci --omit=dev`. Образу это не
  // вредит — в рантайм уезжает только .next/standalone, куда попадает
  // лишь то, что приложение действительно импортирует.
  const pkg = JSON.parse(read("package.json"));
  assert.ok(pkg.dependencies["playwright-core"], "playwright-core снова вне рабочих зависимостей");
  assert.ok(!(pkg.devDependencies ?? {})["playwright-core"]);

  const workflow = read(".github/workflows/razbor-shots.yml");
  assert.match(workflow, /require\.resolve\('playwright-core'\)/);
});

test("путь к браузеру спрашивается у playwright, а не угадывается", () => {
  const shots = read("scripts/razbor-shots.mjs");

  // Догадка о раскладке стоила одного прогона: скрипт искал
  // `chrome-linux/chrome`, а playwright 1.63 кладёт Chrome for Testing в
  // `chrome-linux64/chrome`.
  assert.match(shots, /chromium\.executablePath\(\)/);
  assert.match(shots, /\["chrome-linux64", "chrome"\]/);

  // Системный браузер не подставляется вовсе: на Ubuntu
  // `/usr/bin/chromium-browser` — заглушка snap-пакета, которая
  // запускается и тут же просит его установить. В отчёте это выглядело как
  // «браузер нашёлся, но съёмка сломалась».
  // Строкой в коде, а не упоминанием в комментарии: почему так сделано,
  // объяснено рядом, и объяснение проверку ронять не должно.
  assert.ok(!/"\/usr\/bin\/chromium-browser"/.test(shots), "системная заглушка снова в списке путей");
});

test("съёмка берёт полный браузер, а не лёгкую оболочку", () => {
  // Рядом с `chromium-1243` playwright кладёт
  // `chromium_headless_shell-1243`, и простая сортировка ставит оболочку
  // первой: подчёркивание больше дефиса.
  const shots = read("scripts/razbor-shots.mjs");
  assert.match(shots, /name\.startsWith\("chromium-"\)/);
});

test("белый экран не уезжает в базу как снимок «как есть»", () => {
  const shots = read("scripts/razbor-shots.mjs");

  // Первый живой прогон положил два белых прямоугольника: загрузка
  // падала, а скрипт снимал что есть — «пустой экран и есть ответ на
  // вопрос, что видит посетитель». Для лежащего сайта это верно, но
  // отличить лежащий сайт от браузера без сети так нельзя.
  assert.match(shots, /async function opened\(page, target\)/);
  assert.match(shots, /document\.body\?\.innerText\?\.trim\(\)\.length/);
  assert.ok(!/await page\.goto\(target[\s\S]{0,200}\} catch \{\s*\/\//.test(shots), "сбой загрузки снова проглатывается");

  // Пустая очередь и ни одного снимка — это не «сайты не открылись», а
  // почти наверняка браузер без сети. Action обязан покраснеть.
  assert.match(shots, /process\.exit\(4\)/);
});

test("сайты снимаются напрямую, прокси — только если иначе никак", () => {
  const shots = read("scripts/razbor-shots.mjs");

  // Прокси на сервере стоит ради Anthropic: страна не обслуживается. Гнать
  // через него чужие сайты нельзя по существу — сайт в Ташкенте отдаст
  // запросу из другой страны другую страницу, и снимок перестанет быть
  // доказательством.
  assert.match(shots, /"--no-proxy-server"/);
  assert.match(shots, /function envProxy\(\)/);
  // Логин с паролем Chromium из переменной окружения не берёт: он получает
  // 407 и, без окна для ввода, просто не открывает страницу.
  assert.match(shots, /username: decodeURIComponent\(url\.username\)/);
  assert.match(shots, /fallbackTried/);
});
