import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { PROTO_INDEXED, forSearch, protoIndexable } from "@/lib/proto/indexing";

const read = (path: string) => readFileSync(path, "utf8");

// Владелец, 03.12.2026: «Открой макеты и весь сайт поисковикам», «кроме админ
// панели конечно… Но клиентскую часть - всю, целиком».

test("макет без пароля открыт поисковику, закрытый, личные страницы и служебные файлы — нет", () => {
  assert.equal(PROTO_INDEXED, true);
  const open = { locked: false, html: true };
  assert.equal(protoIndexable({ ...open, path: "" }), true);
  assert.equal(protoIndexable({ ...open, path: "uslugi/implantaciya" }), true);
  assert.equal(protoIndexable({ ...open, path: "", locked: true }), false, "под паролем поисковик видит форму");
  for (const path of ["kp", "admin", "panel", "admin/orders"]) {
    assert.equal(protoIndexable({ ...open, path }), false, `${path}: КП клиенту и демо-админка в поиск не идут`);
  }
  assert.equal(protoIndexable({ ...open, path: "sw", html: false }), false);
  assert.equal(protoIndexable({ ...open, path: "", search: false }), false, "у клиента работает настоящий сайт");
  assert.equal(protoIndexable({ ...open, path: "", search: true }), true);
});

test("страница для поисковика: index вместо noindex и свой канонический адрес", () => {
  const stored = '<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow,noarchive"><title>Клиника</title></head><body></body></html>';
  const out = forSearch(stored, "https://devuz.studio/proto/abc");
  assert.doesNotMatch(out, /noindex/);
  assert.match(out, /<meta name="robots" content="index, follow">/);
  assert.match(out, /<link rel="canonical" href="https:\/\/devuz\.studio\/proto\/abc">/);
  assert.equal(out.match(/name="robots"/g)?.length, 1);
  // Свой канонический адрес страницы не подменяется.
  const own = forSearch(stored.replace("<title>", '<link rel="canonical" href="https://example.com/"><title>'), "https://devuz.studio/proto/abc");
  assert.equal(own.match(/rel="canonical"/g)?.length, 1);
  assert.match(own, /example\.com/);
  // Страница без мета-тега тоже получает index.
  assert.match(forSearch("<html><head><title>x</title></head></html>", "https://devuz.studio/proto/x"), /index, follow/);
});

test("показ макета: заголовок noindex только у закрытой страницы, форма пароля закрыта всегда", () => {
  const serve = read("lib/proto/serve.ts");
  assert.match(serve, /protoIndexable\(\{ path, locked: Boolean\(page\.lock \|\| page\.closed\)/);
  assert.match(serve, /\.\.\.\(indexed \? \{\} : \{ "X-Robots-Tag": "noindex, nofollow, noarchive" \}\)/);
  assert.match(serve, /const PIN_HEADERS = \{[^}]*"X-Robots-Tag": "noindex, nofollow, noarchive"/s);
  assert.match(read("lib/proto/lock.ts"), /<meta name="robots" content="noindex, nofollow, noarchive">/);
  // В базе макет по-прежнему лежит закрытым: открывает его только показ.
  assert.match(read("lib/proto/check.ts"), /noindex/);
  assert.match(read("lib/proto/store.ts"), /search: \(data\.facts as \{ search\?: unknown \} \| null\)\?\.search !== false/);
});

test("панель, заказы и договоры закрыты; витрина Claudery и презентации партнёрам открыты", () => {
  const config = read("next.config.ts");
  assert.match(config, /\{ source: "\/admin", headers: admin \}/);
  assert.match(config, /\{ source: "\/admin\/:path\*", headers: admin \}/);
  assert.match(config, /source: "\/:locale\/order\/:path\*"/);
  assert.match(read("app/admin/layout.tsx"), /index: false/);
  for (const page of ["app/[locale]/order/[token]/page.tsx", "app/[locale]/contract/[token]/page.tsx", "app/claudery/z/[token]/page.tsx"]) {
    assert.match(read(page), /index: false|noIndex: true/, `${page}: личная страница по ссылке`);
  }
  assert.doesNotMatch(read("app/claudery/layout.tsx"), /index: false/);
  for (const deck of ["program", "agency", "studio"]) {
    assert.doesNotMatch(read(`app/[locale]/partners/deck/${deck}/page.tsx`), /noIndex/, deck);
  }
  const sitemap = read("app/sitemap.ts");
  for (const path of ["claudery", "claudery/callhelper", "claudery/offer", "claudery/terms", "claudery/privacy"]) {
    assert.ok(sitemap.includes(`absoluteUrl("${path}")`), `${path} в карте сайта`);
  }
  for (const deck of ["program", "agency", "studio"]) assert.ok(sitemap.includes(`partners/deck/${deck}`), deck);
  assert.doesNotMatch(sitemap, /claudery\/z|\/proto\//);
});
