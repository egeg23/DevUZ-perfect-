import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";

import robots from "@/app/robots";
import { offer } from "@/content/offer";
import { OFFER_RETURNS_ANCHOR, PRODUCT_TERMS, productTerms } from "@/content/product-terms";
import { products } from "@/content/products";
import { LANDING_AREA } from "@/content/service-landings";
import { locales } from "@/lib/i18n";
import { COUNTRY_CODE, organizationSchema, productCovers, productSchema } from "@/lib/schema";

const ROOT = new URL("../", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, ROOT), "utf8");

/**
 * Решение, которое легко отменить по ошибке, приняв за недосмотр.
 *
 * `disallow: /admin` в robots.txt выглядит как забытая мера безопасности, и
 * первый же человек, проверяющий сайт по чеклисту, её «вернёт». На деле она
 * работает ровно наоборот: robots.txt публичен, его открывает кто угодно, и
 * строка в нём — единственное место во всём проекте, которое сообщает
 * постороннему, что панель вообще существует. Закрывают её две другие меры,
 * не рассказывающие ничего: noindex в метаданных и X-Robots-Tag.
 */
test("robots.txt не сообщает о существовании панели", () => {
  for (const rule of robots().rules as { disallow?: string | string[] }[]) {
    const disallow = [rule.disallow ?? []].flat();
    for (const path of disallow) {
      assert.ok(
        !path.includes("admin"),
        `robots.txt снова указывает на ${path} — это указатель, а не защита`,
      );
    }
  }
});

test("служебные маршруты из выдачи всё же закрыты", () => {
  // Обратная сторона: убирая /admin, легко вычистить и /api/, который
  // закрывать как раз надо — он публичен и не является указателем.
  for (const rule of robots().rules as { disallow?: string | string[] }[]) {
    assert.ok([rule.disallow ?? []].flat().includes("/api/"), "/api/ открыт для индексации");
  }
});

/**
 * Заголовки панели проверяются по конфигу, а не по живому ответу: поднять
 * ради этого сборку Next в юнит-тесте дороже, чем сам тест. Живой ответ
 * сверялся отдельно — curl по /admin, /admin/team и /admin/login на
 * собранном приложении отдаёт оба заголовка, включая 307-редирект, куда
 * мета-тег noindex не попадает вовсе.
 */
test("панель закрыта заголовками, а не только мета-тегом", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  const code = config.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  assert.match(code, /X-Robots-Tag/, "X-Robots-Tag пропал из next.config.ts");
  assert.match(code, /noindex/, "X-Robots-Tag больше не запрещает индексацию");
  assert.match(code, /no-store/, "Cache-Control: no-store пропал — панель осядет в кэше браузера");
  assert.match(code, /source:\s*"\/admin"/, "правило для самого /admin пропало");
  assert.match(code, /source:\s*"\/admin\/:path\*"/, "правило для вложенных страниц панели пропало");
});

/* ── Разметка товара: то, на что ругается Google ─────────────────────────── */

test("бренд товара — объект с именем, а не ссылка на узел", () => {
  // Проверка Google отвечала «недопустимый тип объекта в поле brand»: она
  // ждёт тип Brand с текстовым name и по `@id` в соседний блок разметки не
  // ходит, хотя ссылка синтаксически верна.
  const schema = productSchema(products[0], "ru") as Record<string, unknown>;
  const brand = schema.brand as Record<string, unknown>;

  assert.equal(brand["@type"], "Brand");
  assert.ok(typeof brand.name === "string" && brand.name.length > 1);
  assert.ok(!("@id" in brand), "бренд снова ссылкой — проверка Google её не примет");
});

test("условия возврата стоят у организации и в каждом оффере и совпадают с офертой", () => {
  // Search Console, 03.12.2026: «Отсутствует поле hasMerchantReturnPolicy (в
  // offers)». Политика одна: у организации и та же в оффере товара.
  const org = organizationSchema("ru") as Record<string, unknown>;
  const policy = org.hasMerchantReturnPolicy as Record<string, unknown>;

  assert.equal(policy["@type"], "MerchantReturnPolicy");
  // «Возврат не предусмотрен» — то же, что написано в разделе 6 оферты:
  // вернуть переданный исходный код так, чтобы он перестал быть у
  // покупателя, невозможно.
  assert.equal(policy.returnPolicyCategory, "https://schema.org/MerchantReturnNotPermitted");
  assert.equal(policy.merchantReturnLink, "https://devuz.studio/ru/offer#s6");
  const countries = policy.applicableCountry as string[];
  assert.ok(countries.length >= 10 && countries.length <= 50, "Google принимает до 50 стран");
  for (const code of countries) assert.match(code, /^[A-Z]{2}$/);
  for (const must of ["UZ", "RU", "KZ", "US", "GB", "PL", "UA"]) assert.ok(countries.includes(must), `нет страны ${must}`);
  // У каждой страны страниц услуг есть код: иначе она молча выпадет.
  for (const area of Object.values(LANDING_AREA)) {
    for (const name of area.countries) assert.ok(COUNTRY_CODE[name], `нет кода страны «${name}»`);
  }

  // Ссылка ведёт на раздел о возврате на языке страницы, и якорь там есть.
  assert.match(read("components/legal/document.tsx"), /id=\{sectionAnchor\(section\.heading\)\}/);
  for (const locale of locales) {
    const returns = offer[locale].sections.find((section) => /^\s*6\./.test(section.heading));
    assert.ok(returns, `${locale}: в оферте нет раздела 6`);
    const own = (productSchema(products[0], locale) as { offers: Record<string, unknown> }).offers
      .hasMerchantReturnPolicy as Record<string, unknown>;
    assert.equal(own.merchantReturnLink, `https://devuz.studio/${locale}/offer#s6`);
    assert.equal(own.returnPolicyCategory, "https://schema.org/MerchantReturnNotPermitted");
  }
});

test("доставка в оффере: цифровой товар, бесплатно, срок из оферты", () => {
  // «Отсутствует поле shippingDetails (в offers)» — там же, 03.12.2026.
  for (const product of products) {
    const offers = (productSchema(product, "ru") as { offers: Record<string, unknown> }).offers;
    if (offers["@type"] === "AggregateOffer") continue; // вилка цен: этих полей Google у неё не читает
    const ship = offers.shippingDetails as Record<string, unknown>;
    assert.equal(ship["@type"], "OfferShippingDetails", `${product.slug}: нет доставки`);
    assert.deepEqual(ship.shippingRate, { "@type": "MonetaryAmount", value: 0, currency: "USD" });
    const where = ship.shippingDestination as { addressCountry: string }[];
    assert.ok(where.length >= 10);
    for (const region of where) assert.match(region.addressCountry, /^[A-Z]{2}$/);
    const time = ship.deliveryTime as { handlingTime: { maxValue: number; unitCode: string }; transitTime: { maxValue: number } };
    assert.equal(time.handlingTime.maxValue, PRODUCT_TERMS.deliveryDays);
    assert.equal(time.handlingTime.unitCode, "DAY");
    assert.equal(time.transitTime.maxValue, 0);
    assert.ok(offers.hasMerchantReturnPolicy, `${product.slug}: нет условий возврата в оффере`);
  }
});

test("«Доставка и возврат» на странице товара: шесть языков, числа те же, что в оферте", () => {
  // Разметка говорит Google то, что видит покупатель: блок стоит на странице.
  const page = read("app/[locale]/products/[slug]/page.tsx");
  assert.match(page, /productTerms\[locale\]/);
  assert.match(page, /terms\.returns\.map/);
  assert.match(page, /OFFER_RETURNS_ANCHOR/);
  assert.equal(OFFER_RETURNS_ANCHOR, "s6");

  const { deliveryDays, refundDays, fixDays } = PRODUCT_TERMS;
  const digits = (text: string): string[] => text.match(/\d+/g) ?? [];
  for (const locale of locales) {
    const terms = productTerms[locale];
    for (const value of [terms.title, terms.deliveryTitle, terms.delivery, terms.returnsTitle, terms.link, ...terms.returns]) {
      assert.ok(value.trim(), `${locale}: пустая строка условий`);
      assert.ok(!/[—–]/.test(value), `${locale}: длинное тире в условиях`);
    }
    assert.equal(terms.returns.length, 3);
    assert.ok(digits(terms.delivery).includes(String(deliveryDays)), `${locale}: срок передачи`);
    assert.ok(digits(terms.returns[1]).includes(String(refundDays)), `${locale}: срок возврата денег`);
    assert.ok(digits(terms.returns[2]).includes(String(fixDays)), `${locale}: срок исправления ошибок`);

    // Те же три числа стоят в оферте этого языка: разделы 4, 6 и 7.
    const section = (n: number) =>
      offer[locale].sections.find((s) => new RegExp(`^\\s*${n}\\.`).test(s.heading))?.body.join(" ") ?? "";
    assert.ok(digits(section(4)).includes(String(deliveryDays)), `${locale}: в оферте другой срок передачи`);
    assert.ok(digits(section(6)).includes(String(refundDays)), `${locale}: в оферте другой срок возврата денег`);
    assert.ok(digits(section(7)).includes(String(fixDays)), `${locale}: в оферте другой срок исправления`);
  }
  // Латиницей пишутся узбекский, польский и английский.
  for (const locale of ["uz", "pl", "en"] as const) {
    assert.ok(!/[а-яё]/i.test(JSON.stringify(productTerms[locale])), `${locale}: кириллица`);
  }
});

test("у оффера товара остаётся цена, валюта и наличие", () => {
  // Правка бренда не должна была задеть то, ради чего разметка и стоит:
  // цену в выдаче.
  const offers = (productSchema(products[0], "ru") as Record<string, unknown>).offers as Record<
    string,
    unknown
  >;
  assert.equal(offers.priceCurrency, "USD");
  assert.ok(offers.price !== undefined || offers.lowPrice !== undefined);
});

test("у каждого товара есть картинка: снимки, а без живого экземпляра — обложка состава", () => {
  // Google считает image обязательным для карточки товара (Search Console,
  // 13.11.2026: «Отсутствует поле "image"» у /zh/products/legal-ai). У
  // продукта со снимками — снимки; без живого экземпляра — его обложка из
  // scripts/product-covers.mjs в трёх пропорциях, и она же стоит на странице.
  const page = readFileSync(new URL("app/[locale]/products/[slug]/page.tsx", ROOT), "utf8");
  assert.match(page, /productCovers\(product\.slug\)\[0\]\.src/);
  for (const product of products) {
    const schema = productSchema(product, "ru") as Record<string, unknown>;
    const images = schema.image as string[];
    assert.ok(Array.isArray(images) && images.length, `${product.slug}: нет картинки`);
    for (const url of images) {
      assert.match(url, /^https:\/\/devuz\.studio\/products\//, `странный адрес картинки: ${url}`);
    }
    if (product.shots?.length) {
      assert.equal(images.length, product.shots.length);
      continue;
    }
    assert.equal(images.length, 3, `${product.slug}: обложка в трёх пропорциях`);
    for (const cover of productCovers(product.slug)) {
      const file = new URL(`public${cover.src}`, ROOT);
      assert.ok(statSync(file).isFile(), `${cover.src}: файла нет — node scripts/product-covers.mjs`);
      assert.ok(statSync(file).size < 200_000, `${cover.src}: тяжёлая обложка`);
    }
  }
});

test("снимки товара лежат на диске и с теми же размерами", () => {
  // Размеры проставляет скрипт съёмки из самого файла. Разойдутся — страница
  // будет дёргаться при загрузке, а это Google меряет отдельной метрикой.
  for (const product of products) {
    for (const shot of product.shots ?? []) {
      const file = new URL(`public${shot.src}`, ROOT);
      assert.ok(statSync(file).isFile(), `${shot.src}: файла нет`);
      assert.ok(shot.width > 0 && shot.height > 0, `${shot.src}: размеры не проставлены`);
      // Файлы лежат в репозитории — мегабайтные снимки сюда класть нельзя.
      assert.ok(statSync(file).size < 700_000, `${shot.src}: тяжелее 700 КБ`);
      for (const locale of ["ru", "en", "uz", "zh"] as const) {
        assert.ok(shot.caption[locale]?.trim().length > 10, `${shot.src}: нет подписи на «${locale}»`);
      }
    }
  }
});

test("снимок, объявленный поисковику, показан и человеку", () => {
  // Картинка в разметке, которой нет на странице, — это расхождение
  // разметки со страницей, и ловит его не тест, а ручная проверка Google.
  assert.match(read("app/[locale]/products/[slug]/page.tsx"), /product\.shots\?\.length \? \(/);
  assert.match(read("app/[locale]/products/page.tsx"), /product\.shots\?\.\[0\] \? \(/);
});

/* ── Подтверждение прав на сайт файлом в корне ───────────────────────────── */

test("файл подтверждения Яндекса лежит в корне и не пуст", () => {
  const file = read("public/yandex_c0ff92419282bda3.html");
  assert.match(file, /Verification: c0ff92419282bda3/);
});

test("файл подтверждения не уезжает в языковой редирект", () => {
  // Каждая страница сайта живёт под префиксом локали, и middleware уводит
  // туда всё, чего нет в списке исключений. Файл подтверждения прав —
  // `yandex_<код>.html` у Яндекса, `google<код>.html` у Google — обязан
  // отдаваться ровно из корня: робот идёт по точному адресу и редирект
  // считает отсутствием файла.
  const source = read("middleware.ts");
  const quoted = source.match(/matcher: \[\s*("(?:[^"\\]|\\.)*")/);
  assert.ok(quoted, "не нашёл матчер — проверка бессмысленна");

  const matcher = new RegExp(`^${JSON.parse(quoted[1]) as string}$`);
  const caught = (path: string) => matcher.test(path);

  // Эти адреса middleware пропускает мимо себя.
  for (const path of [
    "/yandex_c0ff92419282bda3.html",
    "/google1234567890abcdef.html",
    "/robots.txt",
    "/sitemap.xml",
  ]) {
    assert.equal(caught(path), false, `${path}: уедет в языковой редирект`);
  }

  // А эти обязан перехватывать — иначе сломается сам сайт.
  for (const path of ["/", "/about", "/ru", "/ru/products"]) {
    assert.equal(caught(path), true, `${path}: перестал получать локаль`);
  }
});
