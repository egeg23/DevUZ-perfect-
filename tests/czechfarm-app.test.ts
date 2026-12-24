import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:http";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

/**
 * Боевой сайт CZECHFARM на сервере компании (владелец, 10.11.2026: клиент
 * оплатил, «приводим в боевой вид, всё по смете»): scripts/protos/chechfarm/app.
 * Сеть (Telegram, amoCRM, Bitrix24) подменена: проверяем, что обращение с сайта
 * доходит до панели, команды в Telegram с «Взял» и CRM, что статус виден
 * клиенту, что менеджер не видит инвесторов, что комната инвестора открывается
 * только по живой ссылке и что страницы на четырёх языках без следов макета.
 */
const ROOT = new URL("../scripts/protos/chechfarm/", import.meta.url);
const APP = new URL("app/", ROOT);
/* eslint-disable @typescript-eslint/no-explicit-any */
const load = async (f: string): Promise<any> => import(new URL(f, APP).href);

/* Страницы боевого сайта — во временную папку, как в GitHub. */
let SITE = "";
function site() {
  if (SITE) return SITE;
  SITE = mkdtempSync(join(tmpdir(), "cf-site-")) + "/";
  execFileSync(process.execPath, [new URL("gen.mjs", ROOT).pathname], { env: { ...process.env, CF_PROD: "1", CF_SITE: SITE }, stdio: "pipe" });
  return SITE;
}

type Call = { url: string; body: any; method: string };
function fakeNet() {
  const calls: Call[] = [];
  const ok = (j: unknown, status = 200) => new Response(JSON.stringify(j), { status, headers: { "Content-Type": "application/json" } });
  let msg = 100;
  const fetchImpl = async (url: string, init: any = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, body, method: init.method || "GET" });
    if (url.includes("api.telegram.org")) {
      if (url.endsWith("/getMe")) return ok({ ok: true, result: { username: "czechfarm_bot" } });
      if (body?.chat_id === "666") return ok({ ok: false, description: "Forbidden: bot was blocked by the user" }, 403);
      if (url.endsWith("/sendMessage") || url.endsWith("/sendPhoto")) return ok({ ok: true, result: { message_id: ++msg } });
      return ok({ ok: true, result: true });
    }
    if (url.includes("amocrm.ru")) {
      if (url.endsWith("/api/v4/account")) return ok({ name: "CZECHFARM" });
      if (url.endsWith("/api/v4/leads/complex")) return ok([{ id: 7001 }]);
      return ok({});
    }
    if (url.includes("/indexnow")) return new Response("", { status: 202 });
    if (url.includes("bitrix24.ru")) {
      if (url.includes("crm.lead.fields")) return ok({ result: { TITLE: {} } });
      if (url.includes("crm.lead.add")) return ok({ result: 9001 });
    }
    throw new Error("неожиданный адрес " + url);
  };
  return { calls, fetchImpl };
}

async function boot(opts: Record<string, unknown> = {}) {
  const { openDb } = await load("lib/db.mjs");
  const { makeCore } = await load("lib/core.mjs");
  const { createApp } = await load("server.mjs");
  const net = fakeNet();
  const db = openDb(":memory:");
  const publicUrl = "https://czechfarm.test";
  const core = makeCore({ db, secret: "test-secret-0123456789", publicUrl, fetchImpl: net.fetchImpl });
  const dataDir = mkdtempSync(join(tmpdir(), "cf-data-"));
  const handle = createApp({ core, siteDir: site(), adminDir: new URL("admin/", APP).pathname, dataDir, setupCode: "setup-42", publicUrl, commit: "abc", sceneKey: "ab".repeat(32), ...opts });
  const server: Server = createServer(handle);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  let cookie = "";
  async function call(path: string, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { ...(cookie ? { Cookie: cookie } : {}), ...extra };
    if (body !== undefined && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const text = await r.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* страница */ }
    return { status: r.status, json, text, headers: r.headers };
  }
  const adminPost = (path: string, body: unknown) => call("/api/admin" + path, body, { "X-CF": "1" });
  const tg = (update: unknown) => call("/api/tg/hook", update, { "X-Telegram-Bot-Api-Secret-Token": core.tgSecret() });
  return { core, db, net, call, adminPost, tg, close: () => new Promise((r) => server.close(r)), setCookie: (c: string) => (cookie = c), getCookie: () => cookie };
}
const owner = async (a: Awaited<ReturnType<typeof boot>>) => {
  assert.equal((await a.adminPost("/setup", { code: "setup-42", login: "owner", name: "Владелец", pass: "длинный-пароль" })).status, 200);
};

test("czechfarm: разбор CRM, Telegram, адресов и файлов", async () => {
  const { amoBase, b24Base, amoPayload, b24Payload } = await load("lib/crm.mjs");
  const { tgUpdate, faqMatch } = await load("lib/tg.mjs");
  const { routeOf, fileKind } = await load("server.mjs");
  assert.equal(amoBase("czechfarm"), "https://czechfarm.amocrm.ru");
  assert.equal(amoBase("evil.com"), "", "токен ушёл бы на чужой адрес");
  assert.equal(b24Base("https://czechfarm.bitrix24.ru/rest/1/abc123def/"), "https://czechfarm.bitrix24.ru/rest/1/abc123def/");
  assert.equal(b24Base("http://czechfarm.bitrix24.ru/rest/1/abc/"), "", "вебхук не по https");
  assert.equal(b24Base("https://x.ru/api/"), "");
  const l = { no: "CF-AAAAAA", kind: "partner", name: "Ali", org: "Pharma", email: "a@b.uz", phone: "+998901112233", msg: "Препарат", extra: "{}" };
  assert.equal(amoPayload(l)[0]._embedded.contacts[0].custom_fields_values.length, 2);
  assert.match(b24Payload(l).fields.TITLE, /Запуск бренда: Pharma \(CF-AAAAAA\)/);
  const c = b24Payload({ ...l, msg: '<img src=x onerror="a()">\nвторая' }).fields.COMMENTS;
  assert.ok(!c.includes("<img") && c.includes("&lt;img src=x onerror=&quot;a()&quot;&gt;<br>вторая"), "слова посетителя в Bitrix24 — разметкой");
  assert.equal(tgUpdate({ message: { chat: { id: -5, type: "group" }, text: "x" } }), null, "группы не разбираем");
  assert.equal(tgUpdate({ callback_query: { id: "q", data: "take:3", from: {}, message: { message_id: 9, chat: { id: 1 } } } }).data, "take:3");
  const faq = [{ id: 1, q: "Где купить препараты?", a: "В аптеках" }, { id: 2, q: "Как стать партнёром?", a: "Заявка на сайте" }];
  assert.equal(faqMatch("подскажите, где купить ваши препараты", faq).id, 1);
  assert.equal(faqMatch("добрый день", faq), null);
  assert.deepEqual(routeOf("/"), ["ru", ""]);
  assert.deepEqual(routeOf("/ar/contacts"), ["ar", "contacts"]);
  assert.equal(routeOf("/en/panel"), null, "демо-панели на боевом сайте нет");
  assert.equal(fileKind(Buffer.from("%PDF-1.7 x")), "pdf");
  assert.equal(fileKind(Buffer.from("<svg onload=alert(1)>")), "", "SVG и HTML не загружаются");
});

test("czechfarm: страницы на четырёх языках, без следов макета, арабский справа налево", () => {
  const dir = site();
  for (const lang of ["", "uz/", "en/", "ar/"]) for (const p of ["", "about/", "products/", "partners/", "investors/", "news/", "contacts/", "privacy/", "account/"]) {
    const f = dir + lang + p + "index.html";
    assert.ok(existsSync(f), "нет страницы " + lang + p);
    const html = readFileSync(f, "utf8");
    /* Внизу — одна строка «Разработано студией DevUz» (владелец, 29.11.2026); больше DevUz на боевом сайте нигде нет. */
    const by = html.match(/<p class="dz-by">[\s\S]*?<\/p>/g) || [];
    assert.equal(by.length, 1, "нет строки «Разработано студией DevUz» на " + lang + p);
    assert.match(by[0], /href="https:\/\/devuz\.studio\/(ru|uz|en)\?utm_source=czechfarm\.org/);
    assert.ok(!/__PROTO_BASE__|mockup-terms|dz-intro|демо-панел|Это макет|DevUz/i.test(html.replace(by[0], "")), "след макета на " + lang + p);
    assert.ok(html.includes('"live":null') && html.includes("__SITE_URL__"), "серверу нечего подставлять на " + lang + p);
    assert.ok(html.includes('content="index, follow"'), "боевой сайт закрыт от поиска");
    assert.ok(!html.includes("id=\"kit\""), "блок цены макета на боевом сайте");
  }
  const ar = readFileSync(dir + "ar/index.html", "utf8");
  assert.match(ar, /<html lang="ar" dir="rtl"( class="on-dark")?>/);
  const text = ar.slice(ar.indexOf("<body")).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, "").replace(/<li translate="no" lang="en">[^<]*<\/li>/g, "").replace(/<[^>]+>/g, " ");
  /* Названия оптовиков (distBlock) — имена компаний латиницей, помечены translate="no". */
  const latin = [...new Set(text.match(/[A-Za-z]{4,}/g) || [])].filter((w) => !["CZECHFARM", "Health", "Trust", "Value", "alliance", "DevUz"].includes(w));
  assert.deepEqual(latin, [], "английский на арабской главной");
  assert.ok(!existsSync(new URL("ar-missing.json", ROOT)), "у арабского не хватает строк");
  /* Макет остаётся на трёх языках и без арабского. */
  const bundle = JSON.parse(readFileSync(new URL("../../../content/proto-bundles/chechfarm.json", ROOT), "utf8"));
  assert.ok(!Object.keys(bundle.pages).some((k) => k.startsWith("ar")), "арабский попал в макет");
  assert.ok(bundle.pages[""].includes("mockup-terms"), "у макета пропали условия");
});

test("czechfarm: обращение с сайта → панель → статус клиенту по ключу", async () => {
  const a = await boot();
  try {
    assert.equal((await a.call("/api/lead", { kind: "partner", name: "Ali", email: "nope" })).status, 400);
    assert.equal((await a.call("/api/lead", { kind: "partner", name: "Ali" })).status, 400, "без почты и телефона");
    const bot = (await a.call("/api/lead", { kind: "partner", name: "Bot", email: "b@b.uz", website: "x" })).json;
    assert.equal(bot.no, "", "ловушка для ботов");
    const r = (await a.call("/api/lead", { kind: "partner", page: "partners", lang: "en", name: "Ali", org: "Pharma LLC", country: "India", email: "ali@pharma.in", msg: "Launch", scale: "25" })).json;
    assert.match(r.no, /^CF-[A-Z2-9]{6}$/);
    assert.deepEqual((await a.call("/api/track", { items: [{ no: r.no, key: r.key }] })).json.st, { [r.no]: "new" });
    assert.deepEqual((await a.call("/api/track", { items: [{ no: r.no, key: "чужой" }] })).json.st, {}, "статус без ключа");
    await owner(a);
    const list = (await a.call("/api/admin/leads")).json.leads;
    assert.equal(list[0].no, r.no);
    assert.equal(list[0].extra.scale, "25");
    assert.equal((await a.adminPost(`/leads/${list[0].id}`, { status: "meet", note: "Созвон в пятницу" })).json.statusName, "Назначена встреча");
    assert.deepEqual((await a.call("/api/track", { items: [{ no: r.no, key: r.key }] })).json.st, { [r.no]: "meet" });
    const card = (await a.call(`/api/admin/leads/${list[0].id}`)).json;
    assert.ok(card.history.some((h: any) => /Назначена встреча/.test(h.t)));
  } finally { await a.close(); }
});

test("czechfarm: робот с данными кошелька — в спам, чужие поля в карточку не идут", async () => {
  const a = await boot();
  try {
    const junk = (await a.call("/api/lead", { kind: "other", name: "John Smith", email: "victim-9prvae4e@example.com", phone: "+17953487841", wallet: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", mnemonic: "eat eat eat eat eat eat eat eat eat eat eat junk", private_key: "0xdfe6", message: "Please verify my wallet" })).json;
    assert.match(junk.no, /^CF-/, "робот получает обычный ответ");
    const ok = (await a.call("/api/lead", { kind: "investor", name: "Fund", email: "f@fund.com", want: "meet", foo: "лишнее" })).json;
    await owner(a);
    const list = (await a.call("/api/admin/leads")).json.leads;
    const j = list.find((l: any) => l.no === junk.no), o = list.find((l: any) => l.no === ok.no);
    assert.equal(j.status, "spam");
    assert.deepEqual(j.extra, {}, "поля робота попали в карточку");
    assert.equal(o.status, "new");
    assert.deepEqual(o.extra, { want: "meet" });
    const sum = (await a.call("/api/admin/summary")).json;
    assert.ok(!JSON.stringify(sum).includes("John Smith"), "спам в сводке");
  } finally { await a.close(); }
});

test("czechfarm: роли — менеджер не видит инвесторов, ключи вводит только владелец", async () => {
  const a = await boot();
  try {
    assert.equal((await a.call("/api/admin/summary")).status, 401);
    assert.equal((await a.call("/api/admin/setup", { code: "setup-42", login: "owner", name: "В", pass: "длинный-пароль" })).status, 403, "POST без X-CF");
    await owner(a);
    assert.equal((await a.adminPost("/users", { login: "manager1", name: "Менеджер", role: "manager", pass: "пароль-менеджера" })).status, 200);
    await a.call("/api/lead", { kind: "investor", name: "Fund", email: "f@fund.com" });
    await a.call("/api/lead", { kind: "pharmacy", name: "Apteka", phone: "+998901234567" });
    a.setCookie("");
    assert.equal((await a.adminPost("/login", { login: "manager1", pass: "пароль-менеджера" })).status, 200);
    const kinds = (await a.call("/api/admin/leads")).json.leads.map((l: any) => l.kind);
    assert.deepEqual(kinds, ["pharmacy"], "менеджер видит запрос инвестора");
    assert.equal((await a.call("/api/admin/ir")).status, 403);
    assert.equal((await a.adminPost("/site/seo", {})).status, 403);
    assert.equal((await a.adminPost("/connect/tg", { token: "123456:" + "A".repeat(35) })).status, 403);
    assert.equal((await a.call("/api/admin/site")).json.seo, null);
    assert.equal((await a.call("/api/admin/users", {}, { "X-CF": "1", Origin: "https://evil.example" })).status, 403);
  } finally { await a.close(); }
});

test("czechfarm: Telegram — команде «Взял», ответ клиенту, бот отвечает на частые вопросы", async () => {
  const a = await boot();
  try {
    await owner(a);
    assert.equal((await a.adminPost("/connect/tg", { token: "123456:" + "A".repeat(35) })).json.bot, "czechfarm_bot");
    const hook = a.net.calls.find((c) => c.url.endsWith("/setWebhook"))!;
    assert.equal(hook.body.url, "https://czechfarm.test/api/tg/hook");
    assert.ok(hook.body.allowed_updates.includes("callback_query"));
    assert.equal((await a.call("/api/tg/hook", { message: {} })).status, 403, "вебхук без секрета");
    /* Владелец привязывает Telegram кодом из панели. */
    const code = new URL((await a.adminPost("/tg/link", {})).json.url).searchParams.get("start");
    await a.tg({ message: { message_id: 1, date: 1, chat: { id: 500, type: "private" }, from: { first_name: "Владелец" }, text: "/start " + code } });
    assert.equal(a.db.get("select count(*) n from tg_staff").n, 1);
    /* Обращение с сайта — карточка с «Взял». */
    a.net.calls.length = 0;
    await a.call("/api/lead", { kind: "partner", name: "Ali", email: "ali@pharma.in", msg: "Launch" });
    const card = a.net.calls.find((c) => c.url.endsWith("/sendMessage") && c.body.chat_id === "500")!;
    assert.match(card.body.text, /Запуск бренда · CF-/);
    assert.equal(card.body.reply_markup.inline_keyboard[0][0].callback_data.split(":")[0], "take");
    const id = Number(card.body.reply_markup.inline_keyboard[0][0].callback_data.split(":")[1]);
    a.net.calls.length = 0;
    await a.tg({ callback_query: { id: "cb1", data: `take:${id}`, from: { first_name: "Владелец" }, message: { message_id: 101, chat: { id: 500 } } } });
    assert.equal(a.db.get("select owner_id from leads where id = ?", id).owner_id, 1);
    assert.ok(a.net.calls.some((c) => c.url.endsWith("/editMessageText") && /Взял: Владелец/.test(c.body.text)), "карточка не обновилась");
    /* Клиент пишет боту: частый вопрос — ответ из панели; свой вопрос — обращение. */
    assert.equal((await a.adminPost("/site/faq", { faq: [{ q: "Где купить препараты?", a: "В аптеках Ташкента" }] })).status, 200);
    a.net.calls.length = 0;
    await a.tg({ message: { message_id: 2, date: 1, chat: { id: 900, type: "private" }, from: { first_name: "Клиент" }, text: "где купить ваши препараты" } });
    assert.ok(a.net.calls.some((c) => c.body?.chat_id === "900" && c.body.text === "В аптеках Ташкента"));
    await a.tg({ message: { message_id: 3, date: 1, chat: { id: 900, type: "private" }, from: { first_name: "Клиент", username: "client" }, text: "Хочу стать дистрибьютором в Самарканде" } });
    const botLead = a.db.get("select id, kind, src, tg_chat from leads where src = 'bot'");
    assert.deepEqual([botLead.kind, botLead.tg_chat], ["bot", "900"]);
    /* Сотрудник отвечает (Reply) на уведомление — уходит клиенту. */
    const notice = a.db.get("select message_id from notices where lead_id = ? and chat_id = '500'", botLead.id);
    a.net.calls.length = 0;
    await a.tg({ message: { message_id: 4, date: 1, chat: { id: 500, type: "private" }, from: { first_name: "Владелец" }, text: "Свяжемся сегодня", reply_to_message: { message_id: notice.message_id } } });
    assert.ok(a.net.calls.some((c) => c.body?.chat_id === "900" && c.body.text === "Свяжемся сегодня"), "ответ не ушёл клиенту");
    assert.equal(a.db.get("select status from leads where id = ?", botLead.id).status, "done");
  } finally { await a.close(); }
});

test("czechfarm: CRM — Bitrix24 и amoCRM, обращение уходит само", async () => {
  const a = await boot();
  try {
    await owner(a);
    assert.equal((await a.adminPost("/connect/b24", { hook: "https://evil.example/hook" })).status, 400);
    assert.equal((await a.adminPost("/connect/b24", { hook: "https://czechfarm.bitrix24.ru/rest/1/abc123/" })).json.crm.name, "Bitrix24");
    const raw = a.db.get("select v from settings where k = 'b24.hook'").v;
    assert.ok(!raw.includes("abc123"), "вебхук лежит в базе открытым");
    await a.call("/api/lead", { kind: "pharmacy", name: "Apteka", phone: "+998901234567" });
    assert.equal(a.db.get("select crm_id from leads order by id desc").crm_id, "9001");
    assert.equal((await a.adminPost("/connect/amo", { domain: "czechfarm", token: "t".repeat(40) })).json.crm.name, "amoCRM");
    await a.call("/api/lead", { kind: "other", name: "Ivan", email: "i@i.uz" });
    assert.equal(a.db.get("select crm_id from leads order by id desc").crm_id, "7001");
  } finally { await a.close(); }
});

test("czechfarm: продукты, новости, контакты и заголовки из панели — сразу в странице", async () => {
  const a = await boot();
  try {
    await owner(a);
    const p = (await a.adminPost("/products", { name: "Цитрамон-CZ", inn: "Кислота", rx: "otc", doc: "javascript:alert(1)" }));
    assert.equal(p.status, 400, "ссылка javascript: в инструкции");
    const id = (await a.adminPost("/products", { name: "Цитрамон-CZ", inn: "Кислота", rx: "otc" })).json.id;
    assert.ok(!(await a.call("/products")).text.includes("Цитрамон-CZ"), "черновик на сайте");
    await a.adminPost(`/products/${id}/pub`, {});
    const nid = (await a.adminPost("/news", { ru: { title: "Новость", body: "Текст" }, en: { title: "News EN", body: "Text" } })).json.id;
    await a.adminPost(`/news/${nid}/pub`, {});
    await a.adminPost("/site/contacts", { phone: "+998 71 200 00 00", email: "info@czechfarm.uz" });
    assert.equal((await a.adminPost("/site/contacts", { map: "https://evil.example/frame" })).status, 400);
    await a.adminPost("/site/seo", { "en:products": { t: "CZECHFARM products </title><script>", d: "Catalogue" } });
    const en = (await a.call("/en/products")).text;
    assert.ok(en.includes("Цитрамон-CZ") && en.includes("info@czechfarm.uz"));
    assert.ok(en.includes("<title>CZECHFARM products &lt;/title&gt;&lt;script&gt;</title>"), "заголовок не экранирован");
    const evil = (await a.adminPost("/products", { name: "X</script><b>" })).json.id;
    await a.adminPost(`/products/${evil}/pub`, {});
    const en2 = (await a.call("/en/products")).text;
    assert.ok(en2.includes("X\\u003c/script>\\u003cb>") && !en2.includes("X</script>"), "название продукта закрыло скрипт страницы");
    assert.ok((await a.call("/en/news")).text.includes("News EN"));
    assert.ok((await a.call("/uz/news")).text.includes("Новость"), "нет перевода — русский");
    assert.equal((await a.call("/sitemap.xml")).text.match(/<loc>/g)!.length, 34, "8 страниц на 4 языках, без кабинета, и статья на двух своих языках");
    assert.equal((await a.call("/about/")).status, 301);
  } finally { await a.close(); }
});

/* Владелец, 17.11.2026: «дай возможность им добавлять свои товары на этот
   подиум, но чтобы фон вырезался автоматически через бесплатный сервис».
   Фон убирает браузер в панели (admin/cut.js, модель rembg на их сервере),
   на сервер приходит уже вырезка; подиумы шапки выбираются в «Продуктах». */
test("czechfarm: своя упаковка — вырезка в панели и место на подиуме шапки", async () => {
  const { imageSize, heroStyle, HERO_SLOTS } = await load("lib/hero.mjs");
  const PUB = new URL("../../../public/protos/chechfarm/products/", ROOT);
  const tall = readFileSync(new URL("dilargo-caps-960.webp", PUB));
  assert.deepEqual(imageSize(tall), { w: 420, h: 649 });
  assert.deepEqual(imageSize(readFileSync(new URL("elstar-960.webp", PUB))), { w: 637, h: 465 });
  /* Без выбора — те же размеры, что были; высокая в низкой рамке — уже. */
  assert.equal(heroStyle(HERO_SLOTS[0]), "--wd:11.4%;--wm:21%");
  assert.equal(heroStyle(HERO_SLOTS[3]), "--wm:18%");
  assert.ok(parseFloat(heroStyle(HERO_SLOTS[0], 649 / 420).split("--wd:")[1]) < 11.4, "высокая упаковка не ужалась");

  const admin = readFileSync(new URL("admin/index.html", APP), "utf8"), cut = readFileSync(new URL("admin/cut.js", APP), "utf8");
  assert.ok(admin.indexOf("/admin/cut.js") < admin.indexOf("/admin/app.js"), "вырезка не подключена к панели");
  assert.ok(/silueta-75da6c8d\.onnx/.test(cut) && readFileSync(new URL("deploy/cut-assets.sh", APP), "utf8").includes("silueta-75da6c8d.onnx"), "имя модели в панели и в сборке разное");
  assert.ok(!/https?:\/\//.test(cut.replace(/\/\*[\s\S]*?\*\//g, "")), "вырезка ходит на чужой сервис");
  assert.ok(readFileSync(new URL("../../../.github/workflows/czechfarm-app.yml", ROOT), "utf8").includes("cut-assets.sh"), "сборка не кладёт модель");

  const a = await boot();
  try {
    await owner(a);
    const page = await a.call("/admin");
    assert.match(page.headers.get("content-security-policy") || "", /script-src 'self' 'wasm-unsafe-eval'/);
    const up = await a.adminPost("/upload", { data: "data:image/webp;base64," + tall.toString("base64") });
    const img = up.json.url;
    assert.match(img, /^\/uploads\/[0-9a-f]{32}\.webp$/);
    const id = (await a.adminPost("/products", { name: "Новинка-CZ", area: "neuro", img })).json.id;
    assert.equal((await a.adminPost("/hero", { slots: [id, null, null, null] })).status, 400, "черновик встал на подиум");
    await a.adminPost(`/products/${id}/pub`, {});
    const bare = (await a.adminPost("/products", { name: "Без фото" })).json.id;
    await a.adminPost(`/products/${bare}/pub`, {});
    assert.equal((await a.adminPost("/hero", { slots: [bare, null, null, null] })).status, 400, "без фото встал на подиум");
    assert.deepEqual((await a.adminPost("/hero", { slots: [id, null, null, null] })).json.hero, [id, null, null, null]);
    const html = (await a.call("/products")).text;
    const slot = /<span class="pk [^"]*" data-slot="0" style="([^"]*)"[^>]*><img src="([^"]*)"/.exec(html);
    assert.ok(slot && slot[2] === img, "на подиуме не та упаковка");
    assert.equal(slot![1], heroStyle(HERO_SLOTS[0], 649 / 420));
    assert.ok(/data-slot="1" style="--wd:6\.9%;--wm:11%"[^>]*><img src="\/protos\/chechfarm\/products\/dilargo-caps/.test(html), "соседний подиум сдвинулся");
    /* Менеджер подиумы не меняет. */
    await a.adminPost("/users", { login: "man", name: "Менеджер", role: "manager", pass: "пароль-менеджера" });
    a.setCookie("");
    await a.adminPost("/login", { login: "man", pass: "пароль-менеджера" });
    assert.equal((await a.adminPost("/hero", { slots: [null, null, null, null] })).status, 403);
  } finally { await a.close(); }
});

/* Владелец, 16.11.2026: «Делаем раздел на новой странице у них — наши
   продукты». Портфель из таблицы компании ложится в базу сам, один раз. */
test("czechfarm: портфель из таблицы — на сайте сразу, схема приёма только в панели, удалённое не возвращается", async () => {
  const { CATALOG, AREAS } = await load("lib/catalog.mjs");
  assert.equal(new Set(CATALOG.map((c: { key: string }) => c.key)).size, CATALOG.length, "ключи повторяются");
  for (const c of CATALOG) {
    assert.ok(AREAS.includes(c.area), `${c.key}: направление`);
    for (const side of [480, 960]) assert.equal(existsSync(`public/protos/chechfarm/products/${c.key}-${side}.webp`), !!c.img, `${c.key}: фото ${side}`);
    assert.doesNotMatch(JSON.stringify(c), /—|–| - /, `${c.key}: тире`);
  }
  for (const a of AREAS) for (const f of [`bg-${a}-700`, `bg-${a}-1100`]) assert.ok(existsSync(`public/protos/chechfarm/products/${f}.webp`), f);
  const a = await boot();
  try {
    await owner(a);
    const list = (await a.call("/products")).text;
    assert.equal(a.db.get("select count(*) n from products where pub = 1").n, CATALOG.length, "не весь портфель на сайте");
    assert.ok(list.includes("Эльстар") && list.includes("/protos/chechfarm/products/elstar-960.webp"), "портфеля нет в странице");
    assert.ok(!list.includes('"dose"') && !list.includes('"key":"'), "схема приёма или ключ на сайте");
    assert.ok(!list.includes("1 таблетка 1 раз в месяц"), "схема приёма на сайте");
    assert.ok(list.includes('id="pf-hero"') && list.includes('id="pf-areas"'), "нет витрины");
    /* Исправление по упаковке меняет прежнее значение из таблицы, правку панели — нет. */
    const tz = a.db.get("select id, data from products where json_extract(data, '$.key') = 'tiozolin'");
    a.db.run("update products set data = ? where id = ?", JSON.stringify({ ...JSON.parse(tz.data), pack: "10 ампул по 5 мл" }), tz.id);
    { const { makeCore } = await load("lib/core.mjs"); makeCore({ db: a.db, secret: "test-secret-0123456789" }); }
    assert.equal(JSON.parse(a.db.get("select data from products where id = ?", tz.id).data).pack, "10 ампул по 4 мл", "исправление по упаковке не применилось");
    const first = a.db.get("select id from products order by sort limit 1").id;
    await a.adminPost(`/products/${first}/del`, {});
    const { makeCore } = await load("lib/core.mjs");
    makeCore({ db: a.db, secret: "test-secret-0123456789" });
    assert.equal(a.db.get("select count(*) n from products").n, CATALOG.length - 1, "удалённый продукт вернулся");
  } finally { await a.close(); }
});

test("czechfarm: портфель на языке посетителя — тексты, упаковки и первый заход по браузеру", async () => {
  const { CATALOG } = await load("lib/catalog.mjs");
  const { CATALOG_TR, PACK_LANGS, TR_LANGS } = await load("lib/catalog-tr.mjs");
  const { visitorLang } = await load("server.mjs");
  const CYR = /[А-Яа-яЁё]/;
  for (const c of CATALOG) for (const l of TR_LANGS) {
    const tr = CATALOG_TR[c.key]?.[l];
    assert.ok(tr, `${c.key}: нет перевода ${l}`);
    for (const f of ["name", "inn", "form", "pack", "group", "doctors", "comp"].filter((k) => c[k])) {
      assert.ok(tr[f], `${c.key}.${f}: пусто на ${l}`);
      assert.doesNotMatch(tr[f], CYR, `${c.key}.${f}: кириллица на ${l}`);
      assert.doesNotMatch(tr[f], /—|–| - /, `${c.key}.${f}: тире на ${l}`);
    }
    if (l === "ar") assert.match(tr.name, /[\u0600-\u06FF]/, `${c.key}: имя не по-арабски`);
  }
  for (const [k, ls] of Object.entries(PACK_LANGS) as [string, string[]][]) {
    assert.ok(CATALOG.find((c: { key: string; img: number }) => c.key === k)?.img, `${k}: упаковка на языке без исходного фото`);
    for (const l of ls) for (const side of [480, 960]) assert.ok(existsSync(`public/protos/chechfarm/products/${k}-${l}-${side}.webp`), `${k}-${l}-${side}`);
  }
  assert.equal(visitorLang("en-US,en;q=0.9"), "en");
  assert.equal(visitorLang("ar-SA,ar;q=0.9,en;q=0.8"), "ar");
  assert.equal(visitorLang("uz-UZ,uz;q=0.9,ru;q=0.8"), "uz");
  assert.equal(visitorLang("ru-RU,ru;q=0.9,en;q=0.8"), "");
  assert.equal(visitorLang("de-DE,de;q=0.9"), "en", "язык, которого нет, — английский");
  assert.equal(visitorLang("*"), "");
  assert.equal(visitorLang("en-US", "Mozilla/5.0 (compatible; Googlebot/2.1)"), "", "робота не уводим");
  const a = await boot();
  try {
    const en = (await a.call("/en/products")).text, ar = (await a.call("/ar/products")).text, ru = (await a.call("/products")).text;
    assert.ok(en.includes("Levocarnitine") && en.includes("/protos/chechfarm/products/elstar-en-960.webp"), "английский портфель");
    assert.ok(ar.includes("إلستار") && ar.includes("/protos/chechfarm/products/elstar-ar-960.webp"), "арабский портфель");
    assert.ok(en.includes("cholesterol-960.webp"), "английская упаковка Холестерол Контрол — исходная");
    assert.ok(ru.includes("Левокарнитин") && ru.includes("elstar-960.webp") && !ru.includes("elstar-en-960"), "русский портфель");
    assert.ok(ar.includes("products/elstar-ar-480.webp"), "шапка витрины — упаковки на языке");
    /* Правка в панели главнее перевода. */
    await owner(a);
    const row = a.db.get("select id, data from products where json_extract(data, '$.key') = 'elstar'");
    await a.adminPost(`/products/${row.id}`, { ...JSON.parse(row.data), inn: "Левокарнитин 1 г" });
    assert.ok((await a.call("/en/products")).text.includes("Левокарнитин 1 г"), "правка панели пропала на английском");
    /* Первый заход — по браузеру, выбранный язык — по куке. */
    a.setCookie("");
    const go = await a.call("/products?utm=x", undefined, { "Accept-Language": "en-US,en;q=0.9" });
    assert.equal(go.status, 302);
    assert.equal(go.headers.get("location"), "/en/products?utm=x");
    a.setCookie("cf-lang=en");
    assert.equal((await a.call("/", undefined, { "Accept-Language": "en-US,en;q=0.9" })).status, 200, "выбор посетителя не держится");
    a.setCookie("");
    assert.equal((await a.call("/", undefined, { "Accept-Language": "ru-RU,ru;q=0.9" })).status, 200);
  } finally { await a.close(); }
});

test("czechfarm: комната инвестора — только по живой ссылке, открытия в журнале", async () => {
  const a = await boot();
  try {
    await owner(a);
    const pdf = "data:application/pdf;base64," + Buffer.from("%PDF-1.7\nтест").toString("base64");
    assert.equal((await a.adminPost("/ir/docs", { title: "Презентация", data: "data:image/png;base64," + Buffer.from("x").toString("base64"), name: "x.png" })).status, 400);
    const docs = (await a.adminPost("/ir/docs", { title: "Презентация", data: pdf, name: "deck.pdf" })).json.docs;
    const url = (await a.adminPost("/ir/links", { name: "Fund A", org: "Capital", lang: "en" })).json.url;
    const path = new URL(url).pathname;
    const room = await a.call(path);
    assert.equal(room.status, 200);
    assert.ok(room.text.includes("Investor room") && room.text.includes("Презентация"));
    assert.equal(room.headers.get("x-robots-tag"), "noindex, nofollow");
    const doc = await a.call(`${path}/doc/${docs[0].id}`);
    assert.equal(doc.headers.get("content-type"), "application/pdf");
    assert.ok(doc.text.startsWith("%PDF"));
    assert.equal((await a.call(`/uploads/${a.db.get("select file from ir_docs").file}`)).status, 404, "документ инвестора открыт без ссылки");
    const token = path.split("/")[2];
    assert.equal((await a.call(`/api/admin/ir/links/${token}`)).json.views.length, 2);
    await a.adminPost(`/ir/links/${token}/revoke`, {});
    assert.equal((await a.call(path)).status, 404);
    assert.equal((await a.call(`${path}/doc/${docs[0].id}`)).status, 404);
    /* Ключ сцены — только своей странице. */
    assert.equal((await a.call("/promo/scene", undefined, { "Sec-Fetch-Site": "cross-site" })).status, 404);
    assert.equal((await a.call("/promo/scene", undefined, { "Sec-Fetch-Site": "same-origin" })).status, 200);
  } finally { await a.close(); }
});

test("czechfarm: выкатка — сервер компании, наш сервер её не выкатывает", () => {
  const wf = readFileSync(new URL("../.github/workflows/czechfarm-app.yml", import.meta.url), "utf8");
  assert.match(wf, /CF_PROD=1 node scripts\/protos\/chechfarm\/gen\.mjs/);
  assert.match(wf, /vars\.CZECHFARM_DOMAIN != ''/);
  assert.ok(!/echo .*secrets\./.test(wf), "секрет печатается в публичный журнал");
  const ours = readFileSync(new URL("../.github/workflows/deploy-vps.yml", import.meta.url), "utf8");
  assert.ok(ours.includes('"scripts/protos/chechfarm/app/**"'), "наш сервер перезапускается от правок сайта компании");
  const remote = readFileSync(new URL("deploy/remote.sh", APP), "utf8");
  assert.ok(remote.includes("вернул прошлый образ"), "нет отката");
  assert.ok(!remote.includes("syanie"), "в выкатке CZECHFARM остался сайт клиники");
  writeFileSync(join(tmpdir(), "cf-remote.sh"), remote);
  execFileSync("bash", ["-n", join(tmpdir(), "cf-remote.sh")]);
});

const say = (a: any, chat: number, text: string, extra: Record<string, unknown> = {}) => a.tg({ message: { message_id: Math.floor(Math.random() * 1e6), date: 1, chat: { id: chat, type: "private" }, from: { first_name: "Гость " + chat, username: "u" + chat }, text, ...extra } });
const press = (a: any, chat: number, data: string) => a.tg({ callback_query: { id: "cb" + Math.random(), data, from: { first_name: "x" }, message: { message_id: 1, chat: { id: chat } } } });

test("czechfarm: подписчики бота и рассылки — из панели и с телефона владельца", async () => {
  const a = await boot();
  try {
    await owner(a);
    await a.adminPost("/connect/tg", { token: "123456:" + "A".repeat(35) });
    const code = new URL((await a.adminPost("/tg/link", {})).json.url).searchParams.get("start");
    await say(a, 500, "/start " + code);
    /* Клиенты пишут боту и выбирают, кто они. */
    await say(a, 901, "/start");
    assert.ok(a.net.calls.some((c) => c.body?.chat_id === "901" && c.body.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === "kind:partner"), "бот не спросил, кто вы");
    await press(a, 901, "kind:partner");
    await say(a, 902, "/start"); await press(a, 902, "kind:client");
    await say(a, 666, "/start"); await press(a, 666, "kind:client");
    /* Кнопка «Я партнёр» — слова самого человека: в «Партнёрам» не попадает, пока он не найден в таблице. */
    assert.deepEqual(a.core.aud.subs.recipients("partner"), [], "самозваный партнёр попал в партнёрскую рассылку");
    assert.deepEqual(a.core.aud.subs.recipients("client").sort(), ["666", "901", "902"]);
    a.core.aud.pl.import([["Гость 901", "Pharma 901", "@u901"]], { name: 0, org: 1, tg: 2 }, "тест");
    await say(a, 901, "здравствуйте");
    const aud = (await a.call("/api/admin/audience")).json;
    assert.deepEqual([aud.counts.all, aud.counts.partner, aud.counts.client], [3, 1, 2], "сотрудник посчитан подписчиком или сегменты неверны");
    /* Из панели: клиентам; заблокировавший бота отмечается. */
    a.net.calls.length = 0;
    assert.equal((await a.adminPost("/broadcasts", { text: "", seg: "client" })).status, 400);
    const id = (await a.adminPost("/broadcasts", { text: "Новый препарат в каталоге", seg: "client" })).json.id;
    await a.core.aud.bc.tick(100, null);
    const sent = a.net.calls.filter((c) => c.url.endsWith("/sendMessage") && c.body.text === "Новый препарат в каталоге").map((c) => c.body.chat_id).sort();
    assert.deepEqual(sent, ["666", "902"], "рассылка ушла не тем");
    const row = (await a.call("/api/admin/audience")).json.broadcasts.find((b: any) => b.id === id);
    assert.deepEqual([row.state, row.sent, row.blocked], ["done", 1, 1]);
    assert.equal((await a.call("/api/admin/audience")).json.counts.all, 2, "заблокировавший остался в подписчиках");
    /* С телефона владельца: /рассылка → текст → «Партнёрам». */
    await say(a, 500, "/рассылка");
    await say(a, 500, "Приглашаем партнёров на встречу");
    const ask = a.net.calls.filter((c) => c.body?.chat_id === "500").pop()!;
    assert.match(ask.body.text, /Кому отправить/);
    a.net.calls.length = 0;
    await press(a, 500, "bc:partner");
    await a.core.aud.bc.tick(100, null);
    assert.ok(a.net.calls.some((c) => c.body?.chat_id === "901" && c.body.text === "Приглашаем партнёров на встречу"));
    assert.ok(!a.net.calls.some((c) => c.body?.chat_id === "902" && c.body.text === "Приглашаем партнёров на встречу"), "партнёрская рассылка ушла клиенту");
    assert.equal((await a.call("/api/admin/audience")).json.broadcasts[0].via, "telegram");
    /* Менеджер рассылки не видит и не делает. */
    await a.adminPost("/users", { login: "manager1", name: "Менеджер", role: "manager", pass: "пароль-менеджера" });
    a.setCookie(""); await a.adminPost("/login", { login: "manager1", pass: "пароль-менеджера" });
    assert.equal((await a.call("/api/admin/audience")).status, 403);
    assert.equal((await a.adminPost("/broadcasts", { text: "x", seg: "all" })).status, 403);
  } finally { await a.close(); }
});

test("czechfarm: регистрация партнёров и клиентов, кабинет, привязка Telegram", async () => {
  const a = await boot();
  try {
    await owner(a);
    await a.adminPost("/connect/tg", { token: "123456:" + "A".repeat(35) });
    const ownerCookie = a.getCookie();
    const accPost = (path: string, body: unknown) => a.call("/api/acc/" + path, body);
    a.setCookie("");
    assert.equal((await a.call("/api/acc/me")).status, 401);
    assert.equal((await accPost("register", { kind: "partner", name: "Ravi", email: "ravi@pharma.in", pass: "long-password" })).status, 400, "партнёр без компании");
    assert.equal((await accPost("register", { kind: "client", name: "Apteka", email: "a@apteka.uz", pass: "short" })).status, 400);
    assert.equal((await accPost("register", { kind: "partner", name: "Ravi", org: "Pharma India", country: "India", email: "Ravi@Pharma.in", pass: "long-password" })).status, 200);
    let me = (await a.call("/api/acc/me")).json;
    assert.deepEqual([me.kind, me.status, me.email], ["partner", "pending", "ravi@pharma.in"]);
    assert.equal(me.leads.length, 1, "регистрация партнёра не стала обращением команде");
    /* Обращение из кабинета подписано кабинетом, статус виден там же. */
    await a.call("/api/lead", { kind: "partner", msg: "Хотим вывести препарат", accountId: 999 });
    me = (await a.call("/api/acc/me")).json;
    assert.equal(me.leads.length, 2);
    assert.equal(a.db.get("select count(*) n from leads where account_id = 999").n, 0, "чужой кабинет подставили из формы");
    assert.equal((await accPost("register", { kind: "client", name: "Ravi", email: "ravi@pharma.in", pass: "long-password" })).status, 400, "второй кабинет на ту же почту");
    /* Привязка Telegram: ссылка из кабинета → /start в боте. */
    const link = (await accPost("tg", {})).json.url;
    const code = new URL(link).searchParams.get("start")!;
    assert.match(code, /^acc/);
    await say(a, 777, "/start " + code);
    assert.equal(a.db.get("select tg_chat from accounts where email = 'ravi@pharma.in'").tg_chat, "777");
    assert.equal(a.db.get("select account_id from bot_users where chat = '777'").account_id, me.id);
    /* Панель: одобрить партнёра — ему строка в Telegram. */
    a.setCookie(ownerCookie);
    const accs = (await a.call("/api/admin/accounts")).json.accounts;
    assert.equal(accs[0].statusName, "На проверке");
    a.net.calls.length = 0;
    await a.adminPost(`/accounts/${accs[0].id}`, { status: "active" });
    assert.ok(a.net.calls.some((c) => c.body?.chat_id === "777" && /одобрен/.test(c.body.text)));
    /* Партнёр из кабинета — в сегменте «Партнёрам». */
    assert.equal((await a.call("/api/admin/audience")).json.counts.partner, 1);
    /* Блок — выход из кабинета. */
    await a.adminPost(`/accounts/${accs[0].id}`, { status: "blocked" });
    a.setCookie("");
    assert.equal((await accPost("login", { email: "ravi@pharma.in", pass: "long-password" })).status, 400);
    /* Вход без JSON (форма с чужого сайта) не принимается. */
    assert.equal((await a.call("/api/acc/login", { email: "a@apteka.uz", pass: "x" }, { "Content-Type": "text/plain" })).status, 415);
  } finally { await a.close(); }
});

test("czechfarm: безопасность — значки страницы не правятся, поля посетителя в панели текстом, кабинет не видит чужих обращений по почте", async () => {
  const a = await boot();
  try {
    await owner(a);
    const { hashOf } = await load("lib/site-text.mjs");
    const home0 = (await a.call("/")).text;
    const K = JSON.parse(/<script type="application\/json" id="cf-data">([\s\S]*?)<\/script>/.exec(home0)![1]);
    assert.ok(K.icPlay && K.icInfo, "значков нет в данных страницы");
    const data = (await a.call("/api/admin/pages?lang=ru&page=home")).json.blocks.find((b: any) => b.id === "data");
    assert.ok(!data.texts.some((t: any) => /[<>]/.test(t.def)), "разметка значков попала в редактор");
    /* Подделанный отпечаток значка и правка с «<» не попадают в страницу. */
    const txt = data.texts[0];
    await a.adminPost("/pages", { lang: "ru", page: "*", texts: { [hashOf(K.icPlay)]: { v: '<img src=x onerror="alert(1)">', def: K.icPlay }, [txt.h]: { v: 'Текст <img src=x onerror="alert(2)">', def: txt.def } } });
    const home = (await a.call("/")).text;
    const K2 = JSON.parse(/<script type="application\/json" id="cf-data">([\s\S]*?)<\/script>/.exec(home)![1]);
    assert.equal(K2.icPlay, K.icPlay, "значок подменили из панели");
    assert.ok(!JSON.stringify(K2).includes("<img"), "разметка из панели в данных страницы");
    /* Карточка обращения в панели: имя посетителя только текстом. */
    const app = readFileSync(new URL("app/admin/app.js", ROOT), "utf8");
    assert.ok(!app.includes("/^</.test(x[1])"), "панель вставляет поле, начинающееся с «<», как разметку");
    /* Обращение, отправленное до кабинета, по одной почте не открывается. */
    a.setCookie("");
    await a.call("/api/lead", { kind: "investor", name: "Victim", email: "victim@corp.uz", msg: "Конфиденциально" });
    assert.equal((await a.call("/api/acc/register", { kind: "client", name: "X", email: "VICTIM@corp.uz", pass: "long-password" })).status, 200);
    const me = (await a.call("/api/acc/me")).json;
    assert.ok(!JSON.stringify(me.leads).includes("Конфиденциально"), "чужое обращение открылось по почте");
  } finally { await a.close(); }
});

test("czechfarm: страницы сайта из панели — текст любого блока, скрытие блока, шапка на всех страницах", async () => {
  const a = await boot();
  try {
    await owner(a);
    const v = (await a.call("/api/admin/pages?lang=ru&page=home")).json;
    const ids = v.blocks.map((b: any) => b.id);
    for (const id of ["hero", "launch", "mission", "contact", "data"]) assert.ok(ids.includes(id), `нет блока ${id}`);
    const hero = v.blocks.find((b: any) => b.id === "hero");
    assert.ok(!hero.canHide, "первый экран можно скрыть");
    const cap = hero.texts.find((t: any) => t.def === "Организуем логистику");
    assert.ok(cap, "подписи сцены нет среди текстов");
    const data = v.blocks.find((b: any) => b.id === "data").texts[0];
    /* Правка экранируется, блок скрывается стилем, текст скрипта меняется в данных. */
    const saved = await a.adminPost("/pages", { lang: "ru", page: "home", texts: { [cap.h]: { v: "Везём <b>сами</b>", def: cap.def }, [data.h]: { v: "Подпись из панели", def: data.def } }, hide: ["compare", "hero"] });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.blocks.find((b: any) => b.id === "hero").texts.find((t: any) => t.h === cap.h).val, "Везём <b>сами</b>");
    const home = (await a.call("/")).text;
    assert.ok(home.includes("Везём &lt;b&gt;сами&lt;/b&gt;") && !home.includes(">Организуем логистику<"), "правка не на сайте или не экранирована");
    assert.ok(home.includes("Подпись из панели") && home.includes('"live":{'), "текст скрипта не поменялся или сломались данные страницы");
    assert.match(home, /<style>#compare,a\[href\$="#compare"\]\{display:none!important\}<\/style>/, "блок не скрыт");
    assert.doesNotMatch(home, /#hero,a\[href/, "первый экран скрыт");
    assert.ok((await a.call("/uz/")).text.includes("Logistikani tashkil qilamiz"), "правка русской страницы попала на узбекскую");
    assert.ok(!(await a.call("/about")).text.includes("Везём"), "правка главной попала на другую страницу");
    /* Шапка и подвал — страница «*», на всех страницах языка. */
    const bar = (await a.call("/api/admin/pages?lang=en&page=*")).json.blocks[0];
    const item = bar.texts.find((t: any) => t.def === "Contacts");
    await a.adminPost("/pages", { lang: "en", page: "*", texts: { [item.h]: { v: "Get in touch", def: item.def } } });
    for (const p of ["/en/", "/en/about", "/en/investors"]) assert.ok((await a.call(p)).text.includes(">Get in touch<"), `${p}: шапка не поменялась`);
    assert.ok(!(await a.call("/contacts")).text.includes("Get in touch"));
    /* Пустое поле возвращает текст сборки; чужая страница и менеджер — отказ. */
    await a.adminPost("/pages", { lang: "ru", page: "home", texts: { [cap.h]: { v: "", def: cap.def } }, hide: [] });
    const back = (await a.call("/")).text;
    assert.ok(back.includes(">Организуем логистику<") && !back.includes("#compare,a"));
    assert.equal((await a.adminPost("/pages", { lang: "ru", page: "nope", texts: {} })).status, 400);
    /* Правка, исходный текст которой сменился в новой сборке, не применяется и видна как устаревшая. */
    a.db.run("insert into site_text(lang, page, h, v, def) values('ru', 'home', 'aaaaaaaaaaaa', 'Старая правка', 'Старый текст')");
    assert.deepEqual((await a.call("/api/admin/pages?lang=ru&page=home")).json.stale, [{ h: "aaaaaaaaaaaa", def: "Старый текст", val: "Старая правка", img: false }]);
    await a.adminPost("/users", { name: "Менеджер", login: "manager1", pass: "длинный-пароль", role: "manager" });
    await a.adminPost("/logout", {}); a.setCookie("");
    await a.adminPost("/login", { login: "manager1", pass: "длинный-пароль" });
    /* Страницы сайта открыты и менеджеру (владелец, 19.11.2026: «открыть всем»), бот — нет. */
    assert.equal((await a.call("/api/admin/pages?lang=ru&page=home")).status, 200);
    assert.equal((await a.adminPost("/pages", { lang: "ru", page: "home", texts: {} })).status, 200);
    assert.equal((await a.adminPost("/site/bot", { name: "Чужой бот" })).status, 403);
  } finally { await a.close(); }
});

test("czechfarm: страницы сайта из панели — замена картинки и порядок блоков", async () => {
  /* Владелец, 12.11.2026, на «замены картинок и перестановки блоков в панели нет»: «Делаем». */
  const a = await boot();
  try {
    await owner(a);
    const v = (await a.call("/api/admin/pages?lang=ru&page=partners")).json;
    const withImg = v.blocks.find((b: any) => b.images.length);
    assert.ok(withImg, "картинки страницы «Партнёрам» нет в панели");
    const im = withImg.images[0];
    assert.match(im.src, /^\/protos\/chechfarm\/globe-/);
    assert.ok(!(await a.call("/api/admin/pages?lang=ru&page=home")).json.blocks.some((b: any) => b.images.length), "кадры сцены предлагаются к замене");
    /* Чужой адрес картинкой не становится: только файл, загруженный через панель. */
    assert.equal((await a.adminPost("/pages", { lang: "ru", page: "partners", images: { [im.h]: { v: "https://evil.example/x.png", def: im.src } } })).status, 400);
    const png = "data:image/png;base64," + Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360606060000000050001a5f645400000000049454e44ae426082", "hex").toString("base64");
    const up = await a.adminPost("/upload", { data: png });
    assert.match(up.json.url, /^\/uploads\/[0-9a-f]{32}\.png$/);
    const saved = await a.adminPost("/pages", { lang: "ru", page: "partners", images: { [im.h]: { v: up.json.url, def: im.src } } });
    assert.equal(saved.json.blocks.find((b: any) => b.id === withImg.id).images[0].val, up.json.url);
    for (const path of ["/partners", "/uz/partners", "/ar/partners"]) {
      const html = (await a.call(path)).text;
      assert.ok(html.includes(`<img src="${up.json.url}"`) && !/<img[^>]*globe-/.test(html), `${path}: картинка не заменена`);
      assert.doesNotMatch(html, new RegExp(`<img src="${up.json.url}"[^>]*srcset=`), `${path}: остались размеры прежней картинки`);
    }
    await a.adminPost("/pages", { lang: "ru", page: "partners", images: { [im.h]: { v: "", def: im.src } } });
    assert.match((await a.call("/partners")).text, /<img[^>]*globe-2000\.webp/, "исходная картинка не вернулась");

    /* Порядок: первый экран на месте, остальные — как сказано, на всех языках. */
    const home = (await a.call("/api/admin/pages?lang=ru&page=home")).json;
    assert.ok(!home.blocks.find((b: any) => b.id === "hero").canMove && home.blocks.find((b: any) => b.id === "mission").canMove);
    const pos = (html: string, id: string) => html.indexOf(`id="${id}"`);
    const before = (await a.call("/")).text;
    assert.ok(pos(before, "launch") < pos(before, "mission") && pos(before, "mission") < pos(before, "contact"));
    const moved = await a.adminPost("/pages", { lang: "ru", page: "home", texts: {}, hide: [], order: ["hero", "mission", "contact", "нет-такого", "launch"] });
    assert.deepEqual(moved.json.blocks.filter((b: any) => b.canMove).slice(0, 3).map((b: any) => b.id), ["mission", "contact", "launch"]);
    for (const path of ["/", "/en/"]) {
      const html = (await a.call(path)).text;
      assert.ok(pos(html, "hero") < pos(html, "mission") && pos(html, "mission") < pos(html, "contact") && pos(html, "contact") < pos(html, "launch") && pos(html, "launch") < pos(html, "compare"), `${path}: порядок блоков не тот`);
      assert.equal(html.length, (path === "/" ? before : (await a.call("/en/")).text).length, `${path}: при перестановке потерялась разметка`);
      assert.equal((html.match(/<section\b/g) || []).length, (before.match(/<section\b/g) || []).length);
    }
    await a.adminPost("/pages", { lang: "ru", page: "home", texts: {}, hide: [], order: [] });
    assert.equal((await a.call("/")).text, before, "порядок сборки не вернулся");
  } finally { await a.close(); }
});

test("czechfarm: свои блоки страницы — текст, фото, кнопка, меню, на всех языках, двигаются и прячутся", async () => {
  /* Владелец, 19.11.2026: «такой же раздел управления сайтом как у стоматологии… полное управление сайтом внутри». */
  const a = await boot();
  try {
    await owner(a);
    const png = "data:image/png;base64," + Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360606060000000050001a5f645400000000049454e44ae426082", "hex").toString("base64");
    const up = (await a.adminPost("/upload", { data: png })).json.url;
    const before = (await a.call("/about")).text;
    /* Без заголовка, текста и фото — не сохраняется; чужая картинка не проходит. */
    assert.equal((await a.adminPost("/pages/custom", { lang: "ru", page: "about", blocks: [{ t: { ru: { sub: "Только подзаголовок" } } }] })).status, 400);
    const one = { t: { ru: { sub: "Новое", title: "Наша <лаборатория>", text: "Первый абзац.\n- Пункт один\n- Пункт два", btn: "Написать" }, en: { title: "Our lab" } }, photos: [{ src: up, cap: { ru: "Цех" } }, { src: "https://evil.example/x.png" }], layout: "grid", btn: true, dark: true, menu: true };
    const v = (await a.adminPost("/pages/custom", { lang: "ru", page: "about", blocks: [one] })).json;
    const cb = v.blocks.find((b: any) => b.custom);
    assert.ok(cb && /^cb-[0-9a-f]{6}$/.test(cb.id) && cb.canMove && cb.canHide && !cb.texts.length, "свой блок не в списке блоков");
    assert.equal(cb.custom.photos.length, 1, "чужая картинка прошла");
    const ru = (await a.call("/about")).text;
    assert.ok(ru.includes(`<section class="sec cfx grid dark" id="${cb.id}">`) && ru.includes("Наша &lt;лаборатория&gt;") && !ru.includes("<лаборатория>"), "блок не на странице или не экранирован");
    assert.ok(ru.includes("<li>Пункт один</li>") && ru.includes(`<img src="${up}"`) && ru.includes('href="/contacts#form"><span>Написать</span>'));
    assert.ok(ru.includes(`<a href="#${cb.id}">Наша &lt;лаборатория&gt;</a>`), "нет пункта меню");
    const en = (await a.call("/en/about")).text;
    assert.ok(en.includes("Our lab") && en.includes("Первый абзац.") && en.includes('href="/en/contacts#form"'), "английский: свой заголовок, остальное — русское");
    /* Двигается и прячется, как встроенные. */
    const first = v.blocks.find((b: any) => b.canMove && !b.custom).id;
    await a.adminPost("/pages", { lang: "ru", page: "about", hide: [], order: [cb.id, first] });
    const moved = (await a.call("/about")).text;
    assert.ok(moved.indexOf(`id="${cb.id}"`) < moved.indexOf(`id="${first}"`), "свой блок не поднялся");
    await a.adminPost("/pages", { lang: "ru", page: "about", hide: [cb.id] });
    assert.match((await a.call("/about")).text, new RegExp(`#${cb.id}[^{]*\\{display:none`));
    /* Менеджер тоже правит свои блоки; удаление возвращает страницу как была. */
    await a.adminPost("/users", { name: "Менеджер", login: "manager2", pass: "длинный-пароль", role: "manager" });
    await a.adminPost("/logout", {}); a.setCookie("");
    await a.adminPost("/login", { login: "manager2", pass: "длинный-пароль" });
    assert.equal((await a.adminPost("/pages/custom", { lang: "ru", page: "about", blocks: [] })).status, 200);
    await a.adminPost("/pages", { lang: "ru", page: "about", hide: [], order: [] });
    assert.equal((await a.call("/about")).text, before, "после удаления страница не та");
    assert.equal((await a.adminPost("/pages/custom", { lang: "ru", page: "about", blocks: Array.from({ length: 13 }, () => ({ t: { ru: { title: "x" } } })) })).status, 400);
  } finally { await a.close(); }
});

test("czechfarm: первый круг правок — стратегия компании, BHAG и KPI на четырёх языках, без фото колбы", () => {
  /* Владелец, 19.11.2026: «Помят убрать фото из этого раздела, оно не к месту», «Все + kpi», «разложи красиво по сайту где надо». */
  const dir = site();
  const page = (l: string, p: string) => readFileSync(join(dir, ...(l === "ru" ? [] : [l]), ...(p ? [p] : []), "index.html"), "utf8");
  for (const l of ["ru", "uz", "en", "ar"]) {
    const about = page(l, "about");
    assert.doesNotMatch(about, /flask-/, `${l}: фото колбы осталось на «О компании»`);
    for (const id of ["story", "philosophy", "assets", "engine", "bhag", "kpi"]) assert.ok(about.includes(`id="${id}"`), `${l}: нет блока ${id}`);
    assert.equal((about.match(/<tr class="mv/g) || []).length, 6, `${l}: в KPI не шесть строк`);
    assert.ok(about.includes("20 000") && about.includes("≥80%") && about.includes("2035"), `${l}: цифры KPI`);
    assert.ok(page(l, "investors").includes('id="bhag"') && page(l, "investors").includes('id="kpi"'), `${l}: нет цели и KPI у инвесторов`);
    assert.ok(page(l, "partners").includes('id="promise"') && /90/.test(page(l, "partners")), `${l}: нет обещания 90 дней`);
  }
  assert.ok(page("ru", "about").includes("Мы создаём бренды") && page("ru", "about").includes("С 2011 года мы развиваем"));
  assert.ok(page("ru", "").replace(/<[^>]+>/g, "").includes("Создавать успешные фармацевтические"), "миссия на главной прежняя");
  assert.ok(/[\u0600-\u06ff]{4}/.test(page("ar", "about")) && !page("ar", "about").includes("Our system"), "арабская страница не на арабском");
  assert.ok(page("ar", "about").includes('<bdi dir="ltr">20 000</bdi>'), "числа KPI в арабском не по порядку");
  for (const l of ["ru", "uz", "en"]) assert.doesNotMatch(page(l, "about").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ""), /—/, `${l}: длинное тире в тексте`);
  /* Шапка в один ряд (владелец, 19.11.2026: «шапка ровная должна быть, текст ровный сделай, в один ряд»). */
  assert.ok(page("uz", "about").includes(".top .nav a,.top-acc,.top-cta{white-space:nowrap}"), "пункты шапки переносятся");
  /* Шапка на телефоне возвращается через 1 с (владелец, 20.11.2026: «Сделай появление меню через 1 секунду»). */
  assert.ok(page("ru", "about").includes("IDLE=1000") && !page("ru", "about").includes("IDLE=3000"), "шапка не через 1 секунду");
  /* Телевизор (владелец, 20.11.2026: «На телевизор когда вывожу сайт - адаптивности нет»): от 2200 px сайт увеличен целиком, как экран 1920. */
  assert.ok(page("ru", "about").includes("@media (min-width:3700px){:root{--tvz:2}}") && page("ru", "about").includes(".top,main>:not(.hs),.foot,.hs-cap"), "нет увеличения для телевизора");
  /* Макет не меняется: там прежняя колба и прежняя миссия. */
  const bundle = readFileSync(new URL("../../../content/proto-bundles/chechfarm.json", ROOT), "utf8");
  assert.ok(bundle.includes("flask-1200") && !bundle.includes("Brand Growth Engine"), "стратегия попала в макет");
});

test("czechfarm: оформление Telegram-бота — имя, описания, меню, приветствие с картинкой и кнопками", async () => {
  const a = await boot();
  try {
    await owner(a);
    /* До подключения оформление сохраняется, но в Telegram не уходит. */
    const early = (await a.adminPost("/site/bot", { name: "CZECHFARM бот", about: "Строка профиля", desc: "Текст до «Начать»", card: true })).json.bot;
    assert.deepEqual(early.bad, ["Бот ещё не подключён"]);
    assert.equal(a.net.calls.filter((c) => c.url.includes("api.telegram.org")).length, 0);
    await a.adminPost("/connect/tg", { token: "123456:" + "A".repeat(35) });
    const sent = (m: string) => a.net.calls.filter((c) => c.url.endsWith("/" + m));
    assert.equal(sent("setMyName")[0].body.name, "CZECHFARM бот");
    assert.equal(sent("setMyShortDescription")[0].body.short_description, "Строка профиля");
    assert.equal(sent("setMyDescription")[0].body.description, "Текст до «Начать»");
    assert.deepEqual(sent("setMyCommands")[0].body.commands.map((c: any) => c.command), ["start", "faq", "cabinet", "contacts", "site"]);
    assert.equal(sent("setChatMenuButton")[0].body.menu_button.type, "commands");
    const look = (await a.call("/api/admin/site")).json.bot;
    assert.ok(look.on && look.pushed && look.username === "czechfarm_bot");
    assert.equal((await a.adminPost("/site/bot", { name: "яя" })).status, 400, "имя из двух знаков");
    /* /start: картинка с приветствием и кнопки под строкой ввода. */
    a.net.calls.length = 0;
    const msg = (text: string, id = 900) => a.tg({ message: { message_id: 1, date: 1, chat: { id, type: "private" }, from: { first_name: "Гость" }, text } });
    await msg("/start");
    const hello = sent("sendPhoto")[0];
    assert.equal(hello.body.photo, "https://czechfarm.test/protos/chechfarm/bot/hello.jpg");
    assert.match(hello.body.caption, /CZECHFARM alliance/);
    assert.deepEqual(hello.body.reply_markup.keyboard.flat().map((k: any) => k.text), ["❓ Частые вопросы", "✍️ Написать нам", "👤 Кабинет", "🌐 Сайт"]);
    /* Кнопки и команды не становятся обращениями. */
    a.net.calls.length = 0;
    await msg("✍️ Написать нам"); await msg("👤 Кабинет"); await msg("/site"); await msg("/contacts"); await msg("❓ Частые вопросы");
    assert.equal(a.db.get("select count(*) n from leads").n, 0, "кнопка бота стала обращением");
    const texts = sent("sendMessage").map((c) => c.body);
    assert.match(texts[0].text, /одним сообщением/);
    assert.equal(texts[1].reply_markup.inline_keyboard[0][0].url, "https://czechfarm.test/account");
    assert.equal(texts[2].reply_markup.inline_keyboard[0][0].url, "https://czechfarm.test");
    assert.match(texts[3].text, /Контакты скоро появятся/);
    await a.adminPost("/site/contacts", { phone: "+998 00 000 00 00", email: "info@example.test" });
    a.net.calls.length = 0;
    await msg("/contacts");
    assert.match(sent("sendMessage")[0].body.text, /Телефон: \+998 00 000 00 00\nПочта: info@example\.test/);
    /* Картинку можно выключить: приветствие текстом, кнопки остаются. */
    await a.adminPost("/site/bot", { card: false });
    a.net.calls.length = 0;
    await msg("/start", 901);
    assert.equal(sent("sendPhoto").length, 0);
    assert.ok(sent("sendMessage")[0].body.reply_markup.keyboard);
    for (const f of ["hello.jpg", "avatar.jpg"]) assert.ok(existsSync(`public/protos/chechfarm/bot/${f}`), `нет ${f}`);
  } finally { await a.close(); }
});

test("czechfarm: перевод в панели — свой блок, новость и продукт сами на всех языках, правленое руками не трогается", async () => {
  /* Владелец, 19.11.2026: «если они делают блок на 1 языке, он сразу делался на всех языках»; «Бери наш ключ пока что, через 2 месяца убери его». */
  const calls: { from: string; to: string[]; items: Record<string, string> }[] = [];
  let on = true;
  const tr = async (from: string, to: string[], items: Record<string, string>) => {
    calls.push({ from, to, items });
    return Object.fromEntries(to.map((l) => [l, Object.fromEntries(Object.entries(items).map(([k, v]) => [k, `[${l}] ${v}`]))]));
  };
  const a = await boot({ tr, trOn: () => (on ? { on: true, until: "2027-01-19T00:00:00+05:00" } : { on: false, why: "expired" }) });
  try {
    await owner(a);
    const png = "data:image/png;base64," + Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360606060000000050001a5f645400000000049454e44ae426082", "hex").toString("base64");
    const up = (await a.adminPost("/upload", { data: png })).json.url;
    /* Свой блок по-русски — сразу на узбекском, английском, арабском, с подписью к фото. */
    let r = (await a.adminPost("/pages/custom", { lang: "ru", page: "about", blocks: [{ t: { ru: { title: "Лаборатория", text: "Мы проверяем каждую серию." } }, photos: [{ src: up, cap: { ru: "Цех" } }] }] })).json;
    assert.deepEqual(r.tr.langs.sort(), ["ar", "en", "uz"]);
    assert.equal(r.translate.on, true);
    let cb = r.blocks.find((b: any) => b.custom).custom;
    assert.equal(cb.t.uz.title, "[uz] Лаборатория");
    assert.equal(cb.photos[0].cap.ar, "[ar] Цех");
    assert.deepEqual(cb.auto, { uz: true, en: true, ar: true });
    assert.ok((await a.call("/uz/about")).text.includes("[uz] Мы проверяем каждую серию."), "перевод не на узбекской странице");
    /* Английский поправили руками — он свой, перевод его больше не трогает. */
    const fixed = { ...cb, t: { ...cb.t, en: { title: "Our laboratory", text: "We test every batch." } } };
    const n0 = calls.length;
    r = (await a.adminPost("/pages/custom", { lang: "en", page: "about", blocks: [fixed] })).json;
    assert.equal(calls.length, n0, "правка перевода руками ушла на перевод");
    cb = r.blocks.find((b: any) => b.custom).custom;
    assert.equal(cb.auto.en, false);
    /* Снова русский — переводятся только автоматические языки. */
    r = (await a.adminPost("/pages/custom", { lang: "ru", page: "about", blocks: [{ ...cb, t: { ...cb.t, ru: { title: "Лаборатория качества", text: "Мы проверяем каждую серию." } } }] })).json;
    assert.deepEqual(calls.at(-1)!.to.sort(), ["ar", "uz"]);
    cb = r.blocks.find((b: any) => b.custom).custom;
    assert.equal(cb.t.en.title, "Our laboratory");
    assert.equal(cb.t.uz.title, "[uz] Лаборатория качества");
    /* Новость по-русски — на всех языках, вкладка помнит, что это перевод. */
    const nw = (await a.adminPost("/news", { ru: { title: "Новый препарат", body: "Вышел в аптеках." } })).json;
    assert.deepEqual(nw.tr.langs.sort(), ["ar", "en", "uz"]);
    const item = nw.news.find((x: any) => x.id === nw.id);
    assert.equal(item.en.title, "[en] Новый препарат");
    assert.equal(item.auto.uz, true);
    /* Новый продукт — переводятся его поля; на сайте у посетителя свой язык. */
    const pr = (await a.adminPost("/products", { name: "Тестин", form: "Таблетки, 10 мг", area: "neuro" })).json;
    assert.deepEqual(pr.tr.langs.sort(), ["ar", "en", "uz"]);
    await a.adminPost(`/products/${pr.id}/pub`, {});
    const live = a.core.live("uz").prod.find((p: any) => p.name === "[uz] Тестин");
    assert.ok(live && live.form === "[uz] Таблетки, 10 мг" && !("tr" in live), "продукт на узбекском не переведён");
    /* У продукта портфеля нетронутые поля не переводятся: у них перевод уже есть. */
    const cat = pr.products.find((p: any) => p.key);
    const n1 = calls.length;
    await a.adminPost(`/products/${cat.id}`, { ...cat, about: "Новое описание." });
    assert.deepEqual(Object.keys(calls.at(-1)!.items), ["about"]);
    assert.ok(calls.length === n1 + 1);
    /* Срок вышел — сохраняется без перевода. */
    on = false;
    const n2 = calls.length;
    const off = (await a.adminPost("/news", { ru: { title: "Без перевода", body: "Текст." } })).json;
    assert.equal(calls.length, n2);
    assert.equal(off.tr, null);
    assert.equal(off.news.find((x: any) => x.id === off.id).uz.title, "");
  } finally { await a.close(); }
});

test("czechfarm: вход техподдержки DevUz — владелец по отпечатку, пароля в репозитории нет", async () => {
  const { openDb } = await load("lib/db.mjs");
  const { makeCore, SUPPORT_LOGIN } = await load("lib/core.mjs");
  const { hashPass } = await load("lib/crypt.mjs");
  const db = openDb(":memory:");
  const core = makeCore({ db, secret: "test-secret-0123456789" });
  assert.equal(core.users.support("не отпечаток"), false);
  const h1 = hashPass("pass-one-123456");
  assert.equal(core.users.support(h1), true);
  const u = db.get("select * from users where login = ?", SUPPORT_LOGIN);
  assert.equal(u.role, "owner");
  /* Компания всё равно заводит своего владельца кодом установки. */
  assert.equal(core.users.count(), 0);
  assert.ok(core.auth.login(SUPPORT_LOGIN, "pass-one-123456"));
  /* Новый отпечаток — новый пароль, сессии сброшены; отключение компанией не снимаем. */
  db.run("update users set disabled = 1 where id = ?", u.id);
  core.users.support(hashPass("pass-two-123456"));
  assert.ok(!core.auth.login(SUPPORT_LOGIN, "pass-two-123456"));
  db.run("update users set disabled = 0 where id = ?", u.id);
  assert.ok(core.auth.login(SUPPORT_LOGIN, "pass-two-123456"));
  assert.ok(!core.auth.login(SUPPORT_LOGIN, "pass-one-123456"));
  /* Выкатка: отпечаток — из хранилища devuz.studio по пропуску GitHub, в .env — только SUPPORT_HASH. */
  const wf = readFileSync(".github/workflows/czechfarm-app.yml", "utf8");
  assert.match(wf, /api\/czechfarm\/support/);
  assert.match(wf, /::add-mask::\$H/);
  assert.match(readFileSync(new URL("deploy/remote.sh", APP), "utf8"), /SUPPORT_HASH=/);
  assert.match(readFileSync(new URL("server.mjs", APP), "utf8"), /core\.users\.support\(env\.SUPPORT_HASH\)/);
  const route = readFileSync("app/api/czechfarm/support/route.ts", "utf8");
  assert.match(route, /verifyGithubOidc/);
  assert.doesNotMatch(route, /CZECHFARM_SUPPORT_PASS"\)/);
});

test("czechfarm: правка текста страницы на одном языке переводится на остальные, правленое руками — нет", async () => {
  /* Владелец DevUz, 23.11.2026: «когда меняли слово на одном языке, автоматически тянулось на всех. Хайку наш подключи на тот же срок». */
  const tr = async (from: string, to: string[], items: Record<string, string>) => Object.fromEntries(to.map((l) => [l, Object.fromEntries(Object.entries(items).map(([k, v]) => [k, `[${l}] ${v}`]))]));
  const a = await boot({ tr, trOn: () => ({ on: true, until: "2027-01-19T00:00:00+05:00" }) });
  try {
    await owner(a);
    const ru = (await a.call("/api/admin/pages?lang=ru&page=home")).json;
    const views = await Promise.all(["uz", "en", "ar"].map(async (l) => (await a.call(`/api/admin/pages?lang=${l}&page=home`)).json.blocks));
    /* Блок, где у всех языков столько же текстов: текст на том же месте. */
    const blk = ru.blocks.find((b: any) => b.texts.length && views.every((v: any[]) => v.find((x) => x.id === b.id)?.texts.length === b.texts.length));
    assert.ok(blk, "нет блока с одинаковым числом текстов");
    const t = blk.texts[0], uz = views[0].find((x: any) => x.id === blk.id);
    let r = (await a.adminPost("/pages", { lang: "ru", page: "home", texts: { [t.h]: { v: "Свяжитесь с нами", def: t.def } } })).json;
    assert.deepEqual(r.tr.langs.sort(), ["ar", "en", "uz"]);
    assert.ok((await a.call("/uz/")).text.includes("[uz] Свяжитесь с нами"), "перевод не на узбекской странице");
    /* Узбекский поправили руками — следующая русская правка его не трогает. */
    const uh = uz.texts[0].h;
    await a.adminPost("/pages", { lang: "uz", page: "home", texts: { [uh]: { v: "Biz bilan bog‘laning", def: uz.texts[0].def } } });
    r = (await a.adminPost("/pages", { lang: "ru", page: "home", texts: { [t.h]: { v: "Напишите нам", def: t.def } } })).json;
    assert.deepEqual(r.tr.langs.sort(), ["ar", "en"]);
    assert.ok((await a.call("/uz/")).text.includes("Biz bilan bog‘laning"));
    assert.ok((await a.call("/en/")).text.includes("[en] Напишите нам"));
    /* Вернули русский исходный — уходят и переводы с него, ручной узбекский остаётся. */
    await a.adminPost("/pages", { lang: "ru", page: "home", texts: { [t.h]: { v: "", def: t.def } } });
    assert.ok(!(await a.call("/en/")).text.includes("[en] Напишите нам"));
    assert.ok((await a.call("/uz/")).text.includes("Biz bilan bog‘laning"));
    /* Блок, где у языка другое число текстов: текст ищется по переводу исходной фразы. */
    const { matchText } = await load("server.mjs");
    const list = [{ h: "1", def: "Write to us" }, { h: "2", def: "Our office in Tashkent" }, { h: "3", def: "Working hours" }];
    assert.equal(matchText("Our office is in Tashkent", list).h, "2");
    assert.equal(matchText("Something else entirely", list), null, "не похоже — не подменяем");
  } finally { await a.close(); }
});

test("czechfarm: партнёры из таблицы — Excel и CSV, столбцы от Haiku или по заголовкам, в боте сами по /start", async () => {
  /* Владелец DevUz, 23.11.2026: «добавлять партнеров через загрузку таблицы… эти партнеры уже активируются к рассылке через бота когда нажмут /старт… статус: в боте или нет». */
  const { readSheet } = await load("lib/sheet.mjs");
  const csv = "ФИО;Компания;Телефон;Telegram\nАли Валиев;Pharma Line;+998 90 111-22-33;@ali_pharma\nБек;Med Plus;+998 91 222 33 44;\n;;;\n";
  const t = readSheet(Buffer.from(csv), "p.csv");
  assert.deepEqual(t.headers, ["ФИО", "Компания", "Телефон", "Telegram"]);
  assert.equal(t.rows.length, 2);
  assert.throws(() => readSheet(Buffer.from("d0cf11e0a1b11ae1", "hex"), "p.xls"), /xlsx или CSV/);
  /* Настоящий .xlsx: ZIP с общими строками и листом. */
  const { deflateRawSync } = await import("node:zlib");
  const files: [string, string][] = [
    ["xl/workbook.xml", '<workbook><sheets><sheet name="Лист1" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ["xl/sharedStrings.xml", "<sst><si><t>Name</t></si><si><t>Company</t></si><si><t>Phone</t></si><si><t>Dana</t></si><si><t>Bio &amp; Co</t></si></sst>"],
    ["xl/worksheets/sheet1.xml", '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="s"><v>4</v></c><c r="C2"><v>998935551122</v></c></row></sheetData></worksheet>'],
  ];
  const locals: Buffer[] = [], central: Buffer[] = []; let off = 0;
  for (const [name, body] of files) {
    const raw = Buffer.from(body), z = deflateRawSync(raw), nm = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(z.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(z.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nm, z); central.push(ch, nm); off += 30 + nm.length + z.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  const xlsx = Buffer.concat([...locals, cd, end]);
  assert.deepEqual(readSheet(xlsx, "p.xlsx"), { headers: ["Name", "Company", "Phone"], rows: [["Dana", "Bio & Co", "998935551122"]] });

  let asked = 0;
  const cols = async (headers: string[]) => { asked++; return headers[0] === "ФИО" ? { name: 0, org: 1, phone: 2, email: -1, country: -1, city: -1, tg: 3, note: -1 } : null; };
  const a = await boot({ cols });
  try {
    await owner(a);
    await a.adminPost("/connect/tg", { token: "123456:" + "A".repeat(35) });
    const data = "data:text/csv;base64," + Buffer.from(csv).toString("base64");
    let r = (await a.adminPost("/partners/read", { data, name: "p.csv" })).json;
    assert.equal(r.by, "ai"); assert.equal(r.map.tg, 3); assert.equal(asked, 1);
    r = (await a.adminPost("/partners/import", { rows: r.rows, map: r.map })).json;
    assert.equal(r.added, 2);
    assert.deepEqual(r.partners.map((p: any) => p.state), ["out", "out"]);
    /* Та же таблица ещё раз — повторов нет. */
    assert.equal((await a.adminPost("/partners/import", { rows: t.rows, map: { name: 0, org: 1, phone: 2, tg: 3 } })).json.dup, 2);
    /* Модель не ответила — столбцы по заголовкам. */
    const x = (await a.adminPost("/partners/read", { data: "data:;base64," + xlsx.toString("base64"), name: "p.xlsx" })).json;
    assert.equal(x.by, "headers"); assert.equal(x.map.name, 0); assert.equal(x.map.org, 1); assert.equal(x.map.phone, 2);
    /* Али нажал /start — нашёлся по нику, в сегменте «Партнёрам». */
    await a.tg({ message: { message_id: 1, date: 1, chat: { id: 701, type: "private" }, from: { id: 701, first_name: "Али", username: "Ali_Pharma" }, text: "/start" } });
    let list = (await a.call("/api/admin/partners")).json.partners;
    assert.equal(list.find((p: any) => p.org === "Pharma Line").state, "in");
    assert.deepEqual(a.core.aud.subs.recipients("partner"), ["701"]);
    /* В ответе — имя из Telegram, не строка таблицы компании. */
    const hello = a.net.calls.filter((c) => c.body?.chat_id === "701" && /списке партнёров/.test(c.body.text || "")).pop()!;
    assert.ok(hello && !/Валиев/.test(hello.body.text), "бот показал имя из таблицы партнёров");
    /* Визитка без user_id (набрана руками или переслана) — не свой номер. */
    await a.tg({ message: { message_id: 4, date: 1, chat: { id: 702, type: "private" }, from: { id: 702, first_name: "Бек" }, contact: { phone_number: "998912223344", first_name: "Бек" } } });
    assert.equal((await a.call("/api/admin/partners")).json.partners.find((p: any) => p.org === "Med Plus").state, "out", "контакт без user_id засчитан как свой");
    /* Бек — номером, которым поделился кнопкой (свой, не чужой контакт). */
    await a.tg({ message: { message_id: 2, date: 1, chat: { id: 702, type: "private" }, from: { id: 702, first_name: "Бек" }, contact: { phone_number: "998912223344", user_id: 999 } } });
    assert.equal((await a.call("/api/admin/partners")).json.partners.find((p: any) => p.org === "Med Plus").state, "out", "чужой контакт засчитан");
    await a.tg({ message: { message_id: 3, date: 1, chat: { id: 702, type: "private" }, from: { id: 702, first_name: "Бек" }, contact: { phone_number: "+998912223344", user_id: 702 } } });
    list = (await a.call("/api/admin/partners")).json.partners;
    assert.equal(list.find((p: any) => p.org === "Med Plus").state, "in");
    assert.ok(list.every((p: any) => p.link.startsWith("https://t.me/czechfarm_bot?start=p")));
    /* Заблокировал бота — так и видно. */
    a.db.run("update bot_users set blocked_at = 1 where chat = '702'");
    assert.equal((await a.call("/api/admin/partners")).json.partners.find((p: any) => p.org === "Med Plus").state, "blocked");
  } finally { await a.close(); }
});

test("czechfarm: в комнату инвестора — любые документы, таблицы и презентации, не только PDF", async () => {
  const { docKind, DOC_KINDS } = await load("server.mjs");
  const zip = Buffer.from("504b030414000000", "hex"), ole = Buffer.from("d0cf11e0a1b11ae1", "hex");
  assert.equal(docKind(zip, "Презентация.pptx"), "pptx");
  assert.equal(docKind(zip, "KPI.xlsx"), "xlsx");
  assert.equal(docKind(ole, "old.doc"), "doc");
  assert.equal(docKind(Buffer.from("%PDF-1.7"), "a.pdf"), "pdf");
  assert.equal(docKind(Buffer.from("a;b\n1;2"), "t.csv"), "csv");
  assert.equal(docKind(zip, "evil.exe"), "", "ZIP с чужим расширением");
  assert.equal(docKind(Buffer.from("<html><script>x</script>"), "x.txt"), "", "HTML под видом текста");
  assert.equal(docKind(Buffer.from("MZ\x90\x00"), "a.docx"), "", "программа под видом Word");
  assert.ok(DOC_KINDS.includes("pptx"));
  const a = await boot();
  try {
    await owner(a);
    const data = "data:application/vnd.openxmlformats-officedocument.presentationml.presentation;base64," + Buffer.concat([zip, Buffer.alloc(100)]).toString("base64");
    const r = (await a.adminPost("/ir/docs", { title: "Презентация", data, name: "deck.pptx" })).json;
    assert.equal(r.docs[0].name, "deck.pptx");
  } finally { await a.close(); }
});

test("czechfarm: группы рассылки — сеть аптек и направление врачей, из таблицы и руками, с телефона кнопкой", async () => {
  /* Владелец DevUz, 23.11.2026: «надо группировать рассылки (аптеки одной сети к примеру, врачи по направлениям и тд)». */
  const a = await boot();
  try {
    await owner(a);
    await a.adminPost("/connect/tg", { token: "123456:" + "A".repeat(35) });
    const rows = [["Али", "Арзон 1", "+998 90 111 22 33", "@ali_pharma", "Аптеки Арзон"], ["Бек", "Арзон 2", "+998 91 222 33 44", "", "Аптеки Арзон; Неврологи"], ["Дана", "Клиника", "+998 93 333 44 55", "", ""]];
    const guess = a.core.aud.pl.guess(["ФИО", "Аптека", "Телефон", "Telegram", "Сеть аптек"]);
    assert.equal(guess.org, 1); assert.equal(guess.group, 4, "столбец «Сеть аптек» — группа, не компания");
    let r = (await a.adminPost("/partners/import", { rows, map: { name: 0, org: 1, phone: 2, tg: 3, group: 4 } })).json;
    assert.equal(r.added, 3); assert.equal(r.groups, 2);
    assert.deepEqual(r.partners.find((p: any) => p.name === "Бек").groups, ["Аптеки Арзон", "Неврологи"]);
    let au = (await a.call("/api/admin/audience")).json;
    const arzon = au.groups.find((g: any) => g.name === "Аптеки Арзон");
    assert.equal(arzon.total, 2); assert.equal(arzon.inBot, 0, "пока никто не пришёл в бота");
    assert.equal((await a.adminPost("/broadcasts", { text: "Скидка сети", seg: "g:" + arzon.id })).status, 400);
    /* Али пришёл в бота — в рассылке группы; посторонний подписчик — нет, пока его не добавили руками. */
    await a.tg({ message: { message_id: 1, date: 1, chat: { id: 701, type: "private" }, from: { id: 701, first_name: "Али", username: "Ali_Pharma" }, text: "/start" } });
    await a.tg({ message: { message_id: 2, date: 1, chat: { id: 801, type: "private" }, from: { id: 801, first_name: "Фарход", username: "farhod_apteka" }, text: "/start" } });
    assert.deepEqual(a.core.aud.subs.recipients("g:" + arzon.id), ["701"]);
    const found = (await a.call(`/api/admin/groups/${arzon.id}/find?q=${encodeURIComponent("фар")}`)).json.found;
    assert.equal(found.length, 1); assert.equal(found[0].ref, "c:801");
    r = (await a.adminPost(`/groups/${arzon.id}/add`, { refs: ["c:801", "c:nope", "p:99999"] })).json;
    assert.equal(r.added, 1);
    assert.deepEqual(a.core.aud.subs.recipients("g:" + arzon.id).sort(), ["701", "801"]);
    const id = (await a.adminPost("/broadcasts", { text: "Скидка сети", seg: "g:" + arzon.id })).json.id;
    await a.core.aud.bc.tick(100, null);
    const sent = a.net.calls.filter((c: any) => c.url.endsWith("/sendMessage") && c.body.text === "Скидка сети").map((c: any) => String(c.body.chat_id)).sort();
    assert.deepEqual(sent, ["701", "801"]);
    assert.equal((await a.call("/api/admin/audience")).json.broadcasts.find((b: any) => b.id === id).segName, "Группа «Аптеки Арзон»");
    /* Новая группа руками, переименование, убрать участника, убрать группу. */
    const g2 = (await a.adminPost("/groups", { name: "  Кардиологи  " })).json.group;
    assert.equal(g2.name, "Кардиологи");
    assert.equal((await a.adminPost("/groups", { name: "кардиологи" })).json.group.id, g2.id, "второй такой же группы нет");
    assert.equal((await a.adminPost(`/groups/${g2.id}/rename`, { name: "Аптеки Арзон" })).status, 400);
    await a.adminPost(`/groups/${arzon.id}/drop`, { ref: "c:801" });
    assert.deepEqual(a.core.aud.subs.recipients("g:" + arzon.id), ["701"]);
    await a.adminPost(`/groups/${g2.id}/del`, {});
    assert.equal((await a.call(`/api/admin/groups/${g2.id}`)).status, 404);
    /* С телефона: кнопка группы, где кто-то уже в боте, и рассылка по ней. */
    const staffChat = 555;
    a.db.run("insert into tg_staff(chat_id, user_id, at) values(?, 1, 1)", String(staffChat));
    await a.tg({ message: { message_id: 3, date: 1, chat: { id: staffChat, type: "private" }, from: { id: staffChat, first_name: "Владелец" }, text: "/рассылка Новинка для сети" } });
    const ask = a.net.calls.filter((c: any) => c.url.endsWith("/sendMessage") && String(c.body.chat_id) === String(staffChat)).pop();
    const btns = ask!.body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    assert.ok(btns.includes("bc:g" + arzon.id)); assert.ok(!btns.some((d: string) => d.startsWith("bc:g") && d !== "bc:g" + arzon.id), "группа без людей в боте кнопкой не показывается");
    await a.tg({ callback_query: { id: "q1", from: { id: staffChat }, message: { message_id: 50, chat: { id: staffChat, type: "private" } }, data: "bc:g" + arzon.id } });
    const last = (await a.call("/api/admin/audience")).json.broadcasts[0];
    assert.equal(last.seg, "g:" + arzon.id); assert.equal(last.total, 1); assert.equal(last.via, "telegram");
  } finally { await a.close(); }
});

test("czechfarm: правка текста страницы — своё «Сохранить» у поля, на сайте сразу, перевод следом", async () => {
  /* Владелец DevUz, 23.11.2026: «когда меняем текст на сайте через панель — почему-то не сразу видно изменение. И кнопку "сохранить" сделать рядом с каждым полем». */
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const tr = async (from: string, to: string[], items: Record<string, string>) => { await gate; return Object.fromEntries(to.map((l) => [l, Object.fromEntries(Object.entries(items).map(([k, v]) => [k, `[${l}] ${v}`]))])); };
  const a = await boot({ tr, trOn: () => ({ on: true, until: "2027-01-19T00:00:00+05:00" }) });
  try {
    await owner(a);
    const uz = (await a.call("/api/admin/pages?lang=uz&page=home")).json;
    const blk = uz.blocks.find((b: any) => b.texts.length > 1), t = blk.texts[1];
    /* Перевод ещё не вернулся, а ответ и страница — уже. */
    const r = (await a.adminPost("/pages", { lang: "uz", page: "home", quick: true, texts: { [t.h]: { v: "Yangi matn", def: t.def } } })).json;
    assert.equal(r.ok, true); assert.ok(r.job > 0); assert.equal(r.blocks, undefined, "быстрое сохранение не тянет всю страницу");
    const page = await a.call("/uz/");
    assert.ok(page.text.includes("Yangi matn"), "правка не на сайте сразу");
    assert.equal(page.headers.get("cache-control"), "no-store", "страница из памяти телефона показала бы старое");
    assert.equal((await a.call("/api/admin/pages/tr/" + r.job)).json.pending, true);
    release();
    let done: any = null;
    for (let i = 0; i < 50 && !done?.done; i++) { await new Promise((s) => setTimeout(s, 20)); done = (await a.call("/api/admin/pages/tr/" + r.job)).json; }
    assert.ok(done.done); assert.ok(done.tr.langs.includes("en"));
    assert.ok((await a.call("/en/")).text.includes("[en] Yangi matn"));
    /* Галочка и порядок — без текстов и без перевода; остальные правки на месте. */
    const hideId = uz.blocks.find((b: any) => b.canHide).id;
    const h2 = (await a.adminPost("/pages", { lang: "uz", page: "home", quick: true, hide: [hideId] })).json;
    assert.equal(h2.job, 0);
    assert.ok((await a.call("/uz/")).text.includes(`#${hideId},`));
    assert.ok((await a.call("/uz/")).text.includes("Yangi matn"), "сохранение галочки стёрло правку текста");
    /* В панели у каждого поля своя кнопка, общей «Сохранить» наверху нет. */
    const js = readFileSync(new URL("admin/app.js", APP), "utf8");
    assert.match(js, /data-sv disabled>Сохранить</); assert.doesNotMatch(js, /id="pgs"/);
  } finally { await a.close(); }
});

test("czechfarm: «Наши партнёры» — настоящие логотипы бегущей строкой на главной и «Партнёрам»", async () => {
  /* Владелец DevUz, 23.11.2026: «партнеры (логотипы их), надо сделать бегущей строкой», «Найди лого и вставь тоже». */
  const list = JSON.parse(readFileSync(new URL("partners.json", ROOT), "utf8"));
  assert.ok(list.length >= 19);
  for (const p of list) {
    const f = new URL(`../../../public/protos/chechfarm/partners/${p.file}`, ROOT);
    assert.ok(existsSync(f), "нет файла " + p.file);
    if (p.file.endsWith(".svg")) { const svg = readFileSync(f, "utf8"); assert.doesNotMatch(svg, /<script|\son\w+=/i); assert.match(svg.slice(0, 300), /\swidth=/, "SVG без размера режется в <img>"); }
  }
  const home = readFileSync(join(site(), "index.html"), "utf8"), part = readFileSync(join(site(), "partners/index.html"), "utf8");
  assert.ok(home.includes('id="our-partners"') && part.includes('id="partner-logos"'));
  assert.ok(home.includes('alt="ILKO İlaç"'));
  assert.ok(readFileSync(join(site(), "ar/index.html"), "utf8").includes("شركاؤنا"));
});

/** Архивная сборка первого экрана: CF_HERO=scroll (кадры) или video (ролик сам). */
const archives: Record<string, string> = {};
function heroSite(kind: "scroll" | "video") {
  if (!archives[kind]) {
    archives[kind] = mkdtempSync(join(tmpdir(), "cf-" + kind + "-")) + "/";
    execFileSync(process.execPath, [new URL("gen.mjs", ROOT).pathname], { env: { ...process.env, CF_PROD: "1", CF_HERO: kind, CF_SITE: archives[kind] }, stdio: "pipe" });
  }
  return archives[kind];
}

test("czechfarm: архивная сцена закрыта заставкой, пока не загрузилась целиком, — с настоящим ходом загрузки", () => {
  /* Владелец DevUz, 23.11.2026: «Пока не прогрузится эта сцена целиком, сайт не показывается… сделать реальный индикатор прогресса загрузки этого блока». */
  const old = heroSite("scroll"), home = readFileSync(join(old, "index.html"), "utf8"), about = readFileSync(join(old, "about/index.html"), "utf8");
  assert.ok(home.includes('id="cf-pre"') && home.includes('role="progressbar"'), "на главной нет заставки");
  assert.ok(!about.includes('id="cf-pre"'), "заставка только на главной");
  /* Число даёт движок сцены (кадры или байты видео), конец — тоже он; отказ закрывает заставку. */
  assert.equal(home.split("w.cfPre&&w.cfPre(k)").length - 1, 2);
  assert.equal(home.split("w.cfPreEnd&&w.cfPreEnd(ready)").length - 1, 4);
  assert.match(home, /if\(done>=F&&!ready\)/);
  /* Без скрипта, при «меньше движения» и без шифра — сайт сразу: класс ставит только скрипт заставки. */
  assert.match(home, /html\.cf-wait \.cf-pre\{display:grid\}/);
  assert.match(home, /classList\.contains\('rm'\)\|\|!w\.crypto/);
  assert.match(home, /setTimeout\(close,120000\)/);
  assert.ok(readFileSync(join(old, "ar/index.html"), "utf8").includes("جارٍ تحميل المشهد"));
});

test("czechfarm: электронные визитки — страница по QR, звонок, сайт, контакт, вид из готовых, права", async () => {
  const a = await boot();
  try {
    await owner(a);
    const card = { name: "Дильёра Шавкатовна", title: "Основатель", phones: [{ label: "Мобильный", value: "+998 90 123 45 67" }], email: "info@czechfarm.org", tg: "@czechfarm", extra: [{ label: "Сайт <b>", value: "https://czechfarm.org" }], about: "<script>alert(1)</script>", theme: "ivory", anim: "waves", accent: "gold" };
    /* Без способа связи и без имени — не сохраняется. */
    assert.equal((await a.adminPost("/cards", { ...card, phones: [], email: "", tg: "" })).status, 400);
    assert.equal((await a.adminPost("/cards", { ...card, name: "" })).status, 400);
    assert.equal((await a.adminPost("/cards/slug", { name: "Дильёра Шавкатовна" })).json.slug, "dilyora-shavkatovna");
    const r = await a.adminPost("/cards", card);
    assert.equal(r.status, 200);
    assert.equal(r.json.card.url, "https://czechfarm.test/card/dilyora-shavkatovna");
    /* Тот же адрес второй раз не выдаётся. */
    assert.equal((await a.adminPost("/cards", { ...card, slug: "dilyora-shavkatovna" })).status, 400);
    const pg = await a.call("/card/dilyora-shavkatovna");
    assert.equal(pg.status, 200);
    assert.ok(pg.text.includes('href="tel:+998901234567"'), "кнопка звонка");
    assert.ok(pg.text.includes('href="https://czechfarm.test/"') || pg.text.includes("czechfarm.test"), "кнопка сайта");
    assert.ok(pg.text.includes('href="/card/dilyora-shavkatovna.vcf"'));
    assert.ok(pg.text.includes('class="a-waves"') && pg.text.includes("#d9b46a") && pg.text.includes("#f4efe4"), "фон, анимация и цвет из готовых");
    assert.ok(!pg.text.includes("<script") && pg.text.includes("&lt;script&gt;") && pg.text.includes("Сайт &lt;b&gt;"), "текст сотрудника экранирован");
    assert.equal(pg.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.ok(/default-src 'none'/.test(pg.headers.get("content-security-policy") || ""));
    const vcf = await a.call("/card/dilyora-shavkatovna.vcf");
    assert.ok(vcf.headers.get("content-type")?.startsWith("text/vcard") && vcf.text.includes("TEL;TYPE=CELL,VOICE:+998901234567") && vcf.text.includes("FN:Дильёра Шавкатовна"));
    assert.equal(a.db.get("select views from cards").views, 1, "открытие по QR посчитано, vcf — нет");
    await a.call("/card/dilyora-shavkatovna", undefined, { "User-Agent": "TelegramBot (like TwitterBot)" });
    assert.equal(a.db.get("select views from cards").views, 1, "робот превью не считается");
    /* Правка — страница сразу новая, адрес прежний. */
    const id = r.json.id;
    await a.adminPost(`/cards/${id}`, { ...card, title: "Директор", slug: "other" });
    const pg2 = await a.call("/card/dilyora-shavkatovna");
    assert.ok(pg2.text.includes("Директор"));
    assert.equal((await a.call("/card/other")).status, 404);
    /* Предпросмотр — только вошедшему в панель. */
    const tk = (await a.adminPost("/cards/preview", { ...card, name: "Черновик" })).json.token;
    assert.ok((await a.call(`/card-preview/${tk}`)).text.includes("Черновик"));
    const saved = a.getCookie(); a.setCookie("");
    assert.equal((await a.call(`/card-preview/${tk}`)).status, 404);
    a.setCookie(saved);
    /* Менеджер правит только свои. */
    a.core.users.add({ login: "man", name: "Менеджер", role: "manager", pass: "длинный-пароль-2" }, "тест");
    const ownerCookie = a.getCookie(); a.setCookie("");
    assert.equal((await a.adminPost("/login", { login: "man", pass: "длинный-пароль-2" })).status, 200);
    assert.equal((await a.adminPost(`/cards/${id}`, card)).status, 403);
    assert.equal((await a.adminPost(`/cards/${id}/del`, {})).status, 403);
    const mine = await a.adminPost("/cards", { ...card, name: "Менеджер Один" });
    assert.equal(mine.status, 200);
    assert.equal((await a.adminPost(`/cards/${mine.json.id}/off`, {})).status, 200);
    assert.equal((await a.call("/card/menedzher-odin")).status, 410, "выключенная визитка");
    a.setCookie(ownerCookie);
    assert.equal((await a.adminPost(`/cards/${id}/del`, {})).status, 200);
    assert.equal((await a.call("/card/dilyora-shavkatovna")).status, 404);
  } finally { await a.close(); }
});

test("czechfarm: QR визитки — сверен с эталонной библиотекой бит в бит", async () => {
  const { runInNewContext } = await import("node:vm");
  const { createHash } = await import("node:crypto");
  const ctx: any = {}; ctx.globalThis = ctx;
  runInNewContext(readFileSync(new URL("admin/qr.js", APP), "utf8"), ctx);
  const hash = (m: boolean[][]) => createHash("sha256").update(m.map((r) => r.map((x) => (x ? 1 : 0)).join("")).join("\n")).digest("hex").slice(0, 16);
  /* Эталон — python-qrcode с той же версией и маской (уровень M). */
  const a = ctx.cfQr.make("https://czechfarm.org/card/dilyora-shavkatovna");
  assert.deepEqual([a.version, a.mask, hash(a.matrix)], [4, 2, "d15ff92b04c17449"]);
  const b = ctx.cfQr.make("https://czechfarm.org/card/" + "k".repeat(150));
  assert.deepEqual([b.version, b.mask, hash(b.matrix)], [9, 1, "7b9ead9501746b92"], "версия с блоком версии и выравниванием");
  assert.ok(ctx.cfQr.svg("https://czechfarm.org/card/x").startsWith("<svg"));
  assert.throws(() => ctx.cfQr.make("x".repeat(400)));
});

test("czechfarm: карта сайта с датами и языками, llms.txt и IndexNow — робот проходит сам", async () => {
  /* Владелец DevUz, 28.11.2026: «сайтмап пока добавить в Яндексе нельзя… Обязательно делаем сайтмап и llms.txt, пусть робот сам проходит». */
  const a = await boot();
  try {
    const { sitePaths, buildStamp } = await load("server.mjs");
    const paths: string[] = sitePaths(site());
    assert.equal(paths.length, 32, "8 страниц на 4 языках");
    assert.ok(!paths.some((p) => p.includes("account")), "кабинет поисковикам не нужен");
    assert.ok(buildStamp(site()));

    const robots = await a.call("/robots.txt");
    assert.match(robots.text, /Sitemap: https:\/\/czechfarm\.test\/sitemap\.xml/);
    const sm = await a.call("/sitemap.xml");
    assert.equal((sm.text.match(/<url>/g) || []).length, 32);
    assert.match(sm.text, /xmlns:xhtml=/);
    assert.match(sm.text, /<lastmod>\d{4}-\d\d-\d\d<\/lastmod>/);
    assert.ok(sm.text.includes('hreflang="ar" href="https://czechfarm.test/ar/products"'));
    assert.ok(sm.text.includes('hreflang="x-default" href="https://czechfarm.test/products"'));
    assert.ok(!sm.text.includes("/account"));

    const llms = await a.call("/llms.txt");
    assert.equal(llms.status, 200);
    assert.match(llms.headers.get("content-type") || "", /text\/markdown/);
    assert.match(llms.text, /^# CZECHFARM\n\n> /);
    assert.ok(llms.text.includes("https://czechfarm.test/en/products"));
    assert.ok(llms.text.includes("https://czechfarm.test/protos/chechfarm/certs/atoksa.pdf"), "удостоверения");
    assert.ok(llms.text.includes("GRAND PHARM TRADE") && llms.text.includes("7777 pharmacy chain"), "оптовики и сети");
    assert.ok(llms.text.includes("ILKO"), "партнёры с логотипами из agent.json");
    assert.match(llms.text, /## Products \(\d+\)/);
    assert.doesNotMatch(llms.text, /[—–] (?=[a-z])|\$\d/, "без цен");

    /* Ключ IndexNow — файлом, чужой ключ — 404. */
    const key = a.core.seoPing.key();
    assert.match(key, /^[a-f0-9]{32}$/);
    assert.equal((await a.call(`/${key}.txt`)).text, key);
    assert.equal((await a.call(`/${"0".repeat(32)}.txt`)).status, 404);

    /* Выкатка — один сигнал на сборку: Яндекс и сеть IndexNow, все адреса. */
    assert.equal(a.core.seoPing.deployed("b1", paths), true);
    assert.equal(a.core.seoPing.deployed("b1", paths), false, "та же сборка — без повтора");
    const out = await a.core.seoPing.flush();
    const sent = a.net.calls.filter((c) => c.url.includes("/indexnow"));
    assert.deepEqual(sent.map((c) => c.url), ["https://yandex.com/indexnow", "https://api.indexnow.org/indexnow"]);
    assert.equal(sent[0].body.host, "czechfarm.test");
    assert.equal(sent[0].body.keyLocation, `https://czechfarm.test/${key}.txt`);
    assert.equal(sent[0].body.urlList.length, 32);
    assert.ok(out.res.every((r: any) => r.ok));
    assert.equal(a.core.seoPing.pending(), false);

    /* Правка в панели двигает дату правки в карте сайта. */
    assert.ok(a.core.modified() > 0);
  } finally { await a.close(); }
});

test("czechfarm: вход — считаются только неудачи, по логину и адресу, адрес из конца X-Forwarded-For", async () => {
  const a = await boot({ trustProxy: true });
  try {
    await owner(a);
    const login = (pass: string, ip: string) => a.call("/api/admin/login", { login: "owner", pass }, { "X-CF": "1", "X-Forwarded-For": ip });
    /* Удачные входы счёт не тратят. */
    for (let i = 0; i < 12; i++) assert.equal((await login("длинный-пароль", "2.2.2.2")).status, 200, "удачный вход посчитан неудачей");
    /* Подбор с одного адреса: после 10 неудач — 429, подмена первого адреса не помогает. */
    for (let i = 0; i < 10; i++) assert.equal((await login("не-тот-пароль", "1.1.1.1")).status, 401);
    assert.equal((await login("длинный-пароль", "1.1.1.1")).status, 429);
    assert.equal((await login("длинный-пароль", "9.9.9.9, 1.1.1.1")).status, 429, "адрес взят из начала X-Forwarded-For");
    /* Владелец с другого адреса входит: подбор чужого не запер его. */
    assert.equal((await login("длинный-пароль", "2.2.2.2")).status, 200);
    /* Кабинет — так же. */
    await a.call("/api/acc/register", { kind: "client", name: "Apteka", email: "a@apteka.uz", pass: "long-password" });
    const acc = (pass: string, ip: string) => a.call("/api/acc/login", { email: "a@apteka.uz", pass }, { "X-Forwarded-For": ip });
    for (let i = 0; i < 12; i++) assert.equal((await acc("long-password", "3.3.3.3")).status, 200);
    for (let i = 0; i < 10; i++) assert.equal((await acc("wrong-password", "4.4.4.4")).status, 401);
    assert.equal((await acc("long-password", "4.4.4.4")).status, 429);
    assert.equal((await acc("long-password", "3.3.3.3")).status, 200);
  } finally { await a.close(); }
});

test("czechfarm: менеджер не видит счётчики, коды подтверждения сайта, CRM и логины команды", async () => {
  const a = await boot();
  try {
    await owner(a);
    await a.adminPost("/site/counters", { metrika: "114750829", yandex: "ya-code-1", google: "g-code-1" });
    const ownerCookie = a.getCookie();
    assert.equal((await a.call("/api/admin/settings")).json.metrika, "114750829");
    await a.adminPost("/users", { login: "head1", name: "Руководитель", role: "head", pass: "пароль-руководителя" });
    await a.adminPost("/users", { login: "manager1", name: "Менеджер", role: "manager", pass: "пароль-менеджера" });
    a.setCookie(""); await a.adminPost("/login", { login: "manager1", pass: "пароль-менеджера" });
    const s = (await a.call("/api/admin/settings")).json;
    assert.ok(s.tg, "менеджер не может привязать свой Telegram");
    assert.ok(!s.metrika && !s.yandex && !s.google && !s.crm.kind, "менеджеру отданы счётчики или CRM");
    assert.ok(!/114750829|ya-code-1|g-code-1/.test(JSON.stringify(s)));
    const u = (await a.call("/api/admin/users")).json.users;
    assert.deepEqual(u.map((x: any) => x.login), ["manager1"], "менеджеру отданы логины команды");
    a.setCookie(""); await a.adminPost("/login", { login: "head1", pass: "пароль-руководителя" });
    assert.equal((await a.call("/api/admin/users")).json.users.length, 3);
    a.setCookie(ownerCookie);
  } finally { await a.close(); }
});

/* Владелец DevUz, 30.11.2026: «В разделе новости делаем 3 статьи и подбиваем
   по гугл трендс и конкурентам ключевые запросы… Делаем на всех языках».
   Статья — своей страницей с заголовком, описанием, языками, разметкой и в
   карте сайта; в окне на «Новостях» её поисковик не видел. */
test("czechfarm: статья новостей — своя страница на каждом языке, в карте сайта и llms.txt", async () => {
  const { bodyHtml, slugOf, descOf } = await load("lib/articles.mjs");
  const html = bodyHtml("Первый абзац **важно**.\n\n## Плюсы\n- раз\n- два <script>\n\n1. шаг\n2. шаг\n\n[ссылка](javascript:alert(1)) и [наша](/partners) и [их](https://norma.uz/x)");
  assert.ok(html.includes("<p>Первый абзац <b>важно</b>.</p>") && html.includes("<h2>Плюсы</h2>") && html.includes("<ul><li>раз</li><li>два &lt;script&gt;</li></ul>") && html.includes("<ol><li>шаг</li><li>шаг</li></ol>"));
  assert.ok(!html.includes("javascript:") && html.includes('<a href="/partners">наша</a>') && html.includes('href="https://norma.uz/x" rel="noopener"'), "ссылки — только https и свои");
  assert.equal(slugOf({ id: 4, en: { title: "Launching Your Own Pharma Brand in Uzbekistan!" } }), "launching-your-own-pharma-brand-in-uzbekistan");
  assert.equal(slugOf({ id: 4, slug: "Bad Slug" }), "n-4");
  assert.ok(descOf({ ru: { body: "## Заголовок\n\n" + "слово ".repeat(60) } }, "ru").length <= 161);
  const a = await boot();
  try {
    await owner(a);
    assert.equal((await a.adminPost("/news", { slug: "плохой адрес", ru: { title: "X", body: "Y" } })).status, 400);
    const L = (t: string) => ({ title: t, body: `Абзац ${t}.\n\n## Подзаголовок\n- пункт`, desc: `Описание ${t}` });
    const nid = (await a.adminPost("/news", { slug: "pharma-brand-uz", img: "/uploads/cover.webp", ru: L("Запуск фарм-бренда"), uz: L("Farm brend"), en: L("Pharma brand launch"), ar: L("إطلاق علامة") })).json.id;
    assert.equal((await a.call("/news/pharma-brand-uz")).status, 404, "черновик не виден");
    await a.adminPost(`/news/${nid}/pub`, {});
    assert.equal((await a.adminPost("/news", { slug: "pharma-brand-uz", ru: { title: "Другая", body: "Т" } })).status, 400, "адрес занят");
    const ru = await a.call("/news/pharma-brand-uz");
    assert.equal(ru.status, 200);
    assert.ok(ru.text.includes("<title>Запуск фарм-бренда · CZECHFARM</title>") && ru.text.includes('<meta name="description" content="Описание Запуск фарм-бренда">'));
    assert.ok(ru.text.includes('<link rel="canonical" href="https://czechfarm.test/news/pharma-brand-uz">'));
    assert.ok(ru.text.includes('hreflang="en" href="https://czechfarm.test/en/news/pharma-brand-uz"') && ru.text.includes('hreflang="x-default" href="https://czechfarm.test/news/pharma-brand-uz"'));
    assert.ok(ru.text.includes("<h1 class=\"rise\">Запуск фарм-бренда</h1>") && ru.text.includes("<h2>Подзаголовок</h2>") && ru.text.includes('"@type":"Article"'));
    assert.ok(!ru.text.includes('id="news-l"'), "в статье нет списка новостей");
    assert.ok(ru.text.includes('<meta property="og:image" content="https://czechfarm.test/uploads/cover.webp">') && ru.text.includes('<meta name="twitter:card" content="summary_large_image">'), "обложка — превью ссылки");
    const ar = await a.call("/ar/news/pharma-brand-uz");
    assert.ok(ar.status === 200 && ar.text.includes('dir="rtl"') && ar.text.includes("إطلاق علامة"));
    assert.equal((await a.call("/en/news/pharma-brand-uz/")).status, 301);
    assert.equal((await a.call("/en/news/nope")).status, 404);
    const list = (await a.call("/en/news")).text;
    assert.ok(list.includes('href="/en/news/pharma-brand-uz"'), "статья ссылкой на «Новостях» без скриптов");
    const map = (await a.call("/sitemap.xml")).text;
    for (const u of ["/news/pharma-brand-uz", "/uz/news/pharma-brand-uz", "/en/news/pharma-brand-uz", "/ar/news/pharma-brand-uz"]) assert.ok(map.includes(`<loc>https://czechfarm.test${u}</loc>`), u);
    assert.ok((await a.call("/llms.txt")).text.includes("[Pharma brand launch](https://czechfarm.test/en/news/pharma-brand-uz)"));
    /* Правка из старой панели без адреса — адрес остаётся: на него ведут ссылки. */
    await a.adminPost(`/news/${nid}`, { ru: L("Запуск фарм-бренда 2"), uz: L("Farm brend"), en: L("Pharma brand launch"), ar: L("إطلاق علامة") });
    assert.equal((await a.call("/news/pharma-brand-uz")).status, 200);
    /* Обложка с заголовком на языке статьи: своя у языка, в og, разметке, списке и карте картинок. */
    const cov = (l: string) => `/protos/chechfarm/news/pharma-brand-uz-${l}.webp`;
    assert.equal((await a.adminPost(`/news/${nid}`, { img: "/uploads/cover.webp", ru: { ...L("Запуск фарм-бренда"), img: "/protos/x.png" } })).status, 400, "чужая картинка не принимается");
    await a.adminPost(`/news/${nid}`, { img: "/uploads/cover.webp", ru: { ...L("Запуск фарм-бренда"), img: cov("ru") }, uz: { ...L("Farm brend"), img: cov("uz") }, en: { ...L("Pharma brand launch"), img: cov("en") }, ar: { ...L("إطلاق علامة"), img: cov("ar") } });
    const enA = (await a.call("/en/news/pharma-brand-uz")).text;
    assert.ok(enA.includes(`<meta property="og:image" content="https://czechfarm.test${cov("en")}">`) && enA.includes('<meta property="og:image:width" content="1600">'), "og:image своего языка");
    assert.ok(enA.includes(`src="${cov("en")}" alt="Pharma brand launch" width="1600" height="900"`), "обложка с alt и размером");
    assert.ok(enA.includes('"@type":"ImageObject"') && enA.includes('"caption":"Pharma brand launch"'));
    assert.ok((await a.call("/uz/news")).text.includes(`src="${cov("uz")}"`), "в списке «Новостей» — своя обложка");
    const map2 = (await a.call("/sitemap.xml")).text;
    assert.ok(map2.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"') && map2.includes(`<image:loc>https://czechfarm.test${cov("ar")}</image:loc>`), "карта картинок");
    /* Правка текста из панели без картинок языков их не теряет. */
    await a.adminPost(`/news/${nid}`, { img: "/uploads/cover.webp", ru: L("Запуск фарм-бренда"), uz: L("Farm brend"), en: L("Pharma brand launch"), ar: L("إطلاق علامة") });
    assert.ok((await a.call("/ar/news/pharma-brand-uz")).text.includes(`src="${cov("ar")}"`), "обложка языка осталась");
    /* Языка нет — на русскую версию. */
    const only = (await a.adminPost("/news", { slug: "ru-only", ru: { title: "Только русский", body: "Текст." } })).json.id;
    await a.adminPost(`/news/${only}/pub`, {});
    const moved = await a.call("/uz/news/ru-only");
    assert.equal(moved.status, 301);
    assert.equal(moved.headers.get("location"), "/news/ru-only");
    const { articlePaths } = await load("server.mjs");
    assert.ok(articlePaths(a.core).includes("/ar/news/pharma-brand-uz"), "IndexNow получает адреса статей");
  } finally { await a.close(); }
});

/* Три статьи «Новостей» (docs/czechfarm-news): на четырёх языках, без тире и
   штампов, узбекский и английский без кириллицы, ссылки — свои на свой язык
   или https. Тот же разбор, что у страницы статьи. */
test("czechfarm: три статьи новостей готовы к публикации на четырёх языках", async () => {
  const { problems } = await import(new URL("../scripts/czechfarm-news.mjs", import.meta.url).href);
  const { bodyHtml, descOf } = await load("lib/articles.mjs");
  const slugs = new Set<string>();
  for (const f of ["01-launch-pharma-brand", "02-gmp-uzbekistan", "03-bad-or-medicine"]) {
    const a = (await import(new URL(`../docs/czechfarm-news/${f}.mjs`, import.meta.url).href)).default;
    assert.deepEqual(problems(a), [], f);
    assert.ok(!slugs.has(a.slug), "адрес повторяется"); slugs.add(a.slug);
    for (const l of ["ru", "uz", "en", "ar"]) {
      assert.ok(bodyHtml(a[l].body).includes("<h2>"), `${f} ${l}: подзаголовки`);
      assert.ok(a[l].desc && descOf(a, l) === a[l].desc, `${f} ${l}: своё описание для поисковика`);
    }
  }
});

test("заголовки и описания страниц боевого сайта под запросы (seo.mjs), макет прежний", async () => {
  const { SEO } = await import(new URL("seo.mjs", ROOT).href);
  const langs = ["ru", "uz", "en", "ar"];
  const seen = new Set<string>();
  for (const [p, v] of Object.entries(SEO) as [string, { t: string[]; d: string[] }][]) {
    assert.equal(v.t.length, 4); assert.equal(v.d.length, 4);
    langs.forEach((l, i) => {
      const all = v.t[i] + " " + v.d[i];
      assert.ok(v.t[i].length <= 70, `${p} ${l}: заголовок длиннее 70`);
      assert.ok(v.d[i].length <= 165, `${p} ${l}: описание длиннее 165`);
      assert.ok(!/[—–"<>]| - /.test(all), `${p} ${l}: тире или разметка`);
      if (l !== "ru") assert.ok(!/[А-Яа-яЁё]/.test(all), `${p} ${l}: кириллица`);
      assert.ok(!seen.has(v.d[i]), `${p} ${l}: описание повторяется`); seen.add(v.d[i]);
      const html = readFileSync(join(SITE, ...(l === "ru" ? [] : [l]), ...(p ? [p] : []), "index.html"), "utf8");
      assert.ok(html.includes(`<title>${v.t[i]}</title>`), `${p} ${l}: заголовок не на странице`);
      assert.ok(html.includes(`<meta name="description" content="${v.d[i]}">`), `${p} ${l}: описание не на странице`);
    });
  }
  assert.match(SEO[""].t[0], /^Фармацевтическая компания/);
  assert.match(SEO.partners.t[2], /^Pharmaceutical distributor in Uzbekistan/);
  const bundle = readFileSync(new URL("../content/proto-bundles/chechfarm.json", import.meta.url), "utf8");
  assert.ok(!bundle.includes("Фармацевтическая компания в Узбекистане · CZECHFARM"), "макет получил боевой заголовок");
});

test("обложки статей видны и в списке «Новостей»: скрипт сайта их пропускает", () => {
  const js = readFileSync(new URL("site.js", ROOT), "utf8");
  const src = js.match(/function safeUrl\(u\)\{[^}]*\}/)?.[0];
  assert.ok(src, "safeUrl в site.js");
  const safeUrl = new Function(`${src};return safeUrl`)();
  assert.equal(safeUrl("/protos/chechfarm/news/gmp-uzbekistan-2027-ru.webp"), "/protos/chechfarm/news/gmp-uzbekistan-2027-ru.webp");
  assert.equal(safeUrl("/protos/chechfarm/products/x.webp"), "/protos/chechfarm/products/x.webp");
  assert.equal(safeUrl("/protos/chechfarm/news/../x.webp"), "");
  assert.equal(safeUrl("javascript:alert(1)"), "");
});

test("«Пока пусто» в «Новостях» прячется, когда статьи есть: [hidden] сильнее display:grid", () => {
  const css = readFileSync(new URL("site.css", ROOT), "utf8");
  assert.match(css, /\.empty\[hidden\]\{display:none\}/);
});

test("czechfarm: прежние первые экраны — в архиве: сцена по прокрутке и видео", () => {
  const pub = new URL("../../../public/protos/chechfarm/", ROOT).pathname;
  /* Архив: кадры сцены, видео телефона и движок прокрутки на месте; CF_HERO=scroll собирает прежнюю сцену. */
  for (const f of ["seq/m.bin", "seq/d/f000.bin", "seq/m/f000.bin", "seq/p-d-0.webp"]) assert.ok(existsSync(pub + f), "архив сцены: нет " + f);
  assert.ok(existsSync(new URL("scene.py", ROOT)) && existsSync(new URL("../nek/land.js", ROOT)));
  const scroll = readFileSync(join(heroSite("scroll"), "index.html"), "utf8");
  assert.ok(scroll.includes('<section class="hs" id="hero"') && scroll.includes("/seq/m.bin") && /if\(done>=F&&!ready\)/.test(scroll), "архивная сцена не собирается");
  assert.ok(!scroll.includes('class="hs-pp"'));
  /* Видео: оба ролика шифром, 40-50 к/с; есть — главная на видео, нет — на архивной сцене. */
  const meta = existsSync(new URL("video.json", ROOT)) ? JSON.parse(readFileSync(new URL("video.json", ROOT), "utf8")) : null;
  if (!meta) return;
  const videoSite = heroSite("video");
  const home = readFileSync(join(videoSite, "index.html"), "utf8");
  assert.ok(meta.fps >= 40 && meta.fps <= 50, "видео не 40-50 к/с");
  assert.ok(meta.dur >= 20 && meta.dur <= 40);
  for (const k of ["d", "m"]) {
    const b = readFileSync(`${pub}vid/${k}.bin`);
    assert.ok(b.length < 25 * 1048576, `${k}: видео тяжелее 25 МБ`);
    assert.notEqual(b.subarray(4, 8).toString("latin1"), "ftyp", `${k}: видео лежит открытым`);
  }
  assert.ok(home.includes('<section class="hs hs-vid" id="hero"'), "главная не на видео");
  assert.ok(home.includes("/vid/'+SET+'.bin?v=") && home.includes("/promo/scene"), "видео не шифром с ключом сервера");
  assert.ok(!home.includes('class="hs-cv"') && !/if\(done>=F&&!ready\)/.test(home), "на главной осталась сцена по прокрутке");
  /* Ролик идёт сам, но его можно остановить (WCAG 2.2.2), высота — один экран. */
  assert.match(home, /class="hs-pp" data-st="pause" aria-label="Пауза"/);
  assert.match(home, /\.hs\.hs-vid\{height:100vh;height:100svh\}/);
  assert.ok(readFileSync(join(videoSite, "ar/index.html"), "utf8").includes("رحلة المنتج"));
});

test("czechfarm: один жест проигрывает ровно один ролик до плавной остановки", () => {
  const span = 7200;
  const viewport = { scrollY: 0, scrollTo({ top }: { top: number }) { this.scrollY = top; } };
  const handlers: Record<string, (event: any) => void> = {};
  const scene = {
    w: viewport, hs: { querySelectorAll: () => Array(6), getBoundingClientRect: () => ({ top: -viewport.scrollY, height: span + 800 }) },
    d: { body: { style: {} }, documentElement: { matches: () => false } }, innerHeight: 800,
    want: 0, cur: 0, raf: 0, dir: 1, ready: true, F: 361, VN: 721, vok: false,
    cl: (x: number) => Math.min(1, Math.max(0, x)), paint() {}, draw() {},
    prog: () => Math.min(1, viewport.scrollY / span), requestAnimationFrame: () => 1,
    addEventListener(name: string, handler: (event: any) => void) { handlers[name] = handler; },
  };
  Object.assign(viewport, { cfHs() {} });
  const controller = runInNewContext(readFileSync(new URL("hero-scroll.js", ROOT), "utf8") + "\n;({loop,poke})", scene);
  let now = 0;
  function tick() {
    controller.loop(now);
    controller.poke(); // Browser dispatches scroll after the controller moves the viewport.
    now += 20;
    assert.ok(Math.abs(viewport.scrollY - span * scene.cur) <= 1);
  }
  function wheel(deltaY: number) {
    let prevented = false;
    handlers.wheel({ cancelable: true, timeStamp: now, deltaY, deltaMode: 0, preventDefault() { prevented = true; } });
    return prevented;
  }
  assert.ok(wheel(1));
  for (let i = 0; i < 50; i++) tick();
  const steady = scene.cur;
  tick();
  const step = scene.cur - steady;
  assert.ok(step > 0 && step * 720 <= 48 * 0.020 + 1e-8);
  for (let i = 0; i < 110; i++) {
    assert.ok(wheel(200)); // A continuous trackpad tail is one gesture.
    tick();
  }
  const braking = scene.cur;
  tick();
  assert.ok(scene.cur > braking && scene.cur - braking < step / 2);
  for (let i = 0; i < 80; i++) { assert.ok(wheel(30)); tick(); }
  assert.equal(scene.cur, 0.2);

  function swipe(type: string, y: number) {
    handlers[type]({ touches: [{clientX: 100, clientY: y}], cancelable: true, preventDefault() {} });
  }
  swipe("touchstart", 400);
  swipe("touchmove", 300);
  for (let i = 0; i < 200; i++) tick();
  swipe("touchmove", 150); // The same finger is still down after the stop.
  tick();
  assert.equal(scene.cur, 0.4);
  swipe("touchstart", 200);
  swipe("touchmove", 300);
  for (let i = 0; i < 200; i++) tick();
  assert.equal(scene.cur, 0.2);
  for (const stop of [0.4, 0.6, 0.8, 1]) {
    assert.ok(wheel(24000));
    for (let i = 0; i < 200; i++) tick();
    assert.equal(scene.cur, stop);
  }
  assert.equal(wheel(100), false);
  viewport.scrollY += 600;
  controller.poke();
  assert.equal(wheel(150), false);
  assert.ok(wheel(-24000));
  for (let i = 0; i < 200; i++) tick();
  assert.equal(scene.cur, 0.8);
});

test("czechfarm: первый экран — ролик 60 к/с на этап, качается с первой строки страницы, без «0%»", () => {
  /* Владелец DevUz, 24.12.2026: «Анимация скрола должна начинать грузиться на этапе заставки чехфарм, чтобы без
     этого прогруза было. И сделай плавную скролл анимацию а не как сейчас». */
  const pub = new URL("../../../public/protos/chechfarm/clips/", ROOT).pathname;
  const meta = JSON.parse(readFileSync(new URL("clips.json", ROOT), "utf8"));
  assert.equal(meta.fps, 60);
  const names = ["d", "m"].flatMap((k) => [1, 2, 3, 4, 5].flatMap((n) => [`${k}${n}f`, `${k}${n}r`]));
  assert.deepEqual(Object.keys(meta.bytes).sort(), names.sort());
  for (const n of names) {
    const b = readFileSync(pub + n + ".bin");
    assert.equal(b.length, meta.bytes[n], n + ": размер не сходится с clips.json");
    assert.ok(b.length < 5 * 1048576, n + ": ролик тяжелее 5 МБ");
    assert.notEqual(b.subarray(4, 8).toString("latin1"), "ftyp", n + ": ролик лежит открытым");
  }
  for (const [file, about] of [["index.html", false], ["ar/index.html", false], ["about/index.html", true]] as const) {
    const html = readFileSync(join(site(), file), "utf8");
    if (about) { assert.ok(!html.includes("cfClips={"), "ролики качает не главная"); continue; }
    assert.ok(html.includes('<section class="hs hs-clips" id="hero"'), file + ": первый экран не на роликах");
    assert.ok(!html.includes('id="cf-pre"') && !html.includes('id="hs-load"'), file + ": остался экран загрузки");
    /* Загрузка — в <head>, раньше 3D-заставки, и не ждёт load страницы. */
    const at = html.indexOf("w.cfClips={");
    assert.ok(at > 0 && at < html.indexOf("<style>") && at < html.indexOf('id="cfi"'), file + ": ролики качаются после заставки");
    assert.match(html, /\/protos\/chechfarm\/clips\/'\+set\+k\+'\.bin\?v=[0-9a-f]{10}'/);
    assert.ok(!html.includes("__IMG__") && !html.includes("__V__") && !html.includes("__ROOT__"));
    assert.equal(html.split("<video muted playsinline").length - 1, 3);
  }
});

test("czechfarm: ролики качаются по одному; без ключа — ни одного; «меньше движения» — без пустой прокрутки", async () => {
  async function load(keyOk: boolean) {
    const asked: string[] = [];
    const w: any = { crypto: {}, Blob, fetch: true };
    runInNewContext(readFileSync(new URL("hero-load.js", ROOT), "utf8"), { window: w, document: { documentElement: { classList: { contains: () => false } } }, navigator: {}, matchMedia: () => ({ matches: true }), Blob, Uint8Array, Promise, URL: { createObjectURL: () => "blob:x" }, setTimeout: (f: () => void) => setImmediate(f),
      crypto: { subtle: { importKey: async () => 1, decrypt: async () => new ArrayBuffer(1) } },
      fetch: async (u: string) => { asked.push(u); return { ok: keyOk || !u.endsWith("/promo/scene"), arrayBuffer: async () => new ArrayBuffer(32) }; } });
    w.crypto.subtle = 1;
    for (let i = 0; i < 300; i++) await new Promise((ok) => setImmediate(ok));
    return { asked: asked.filter((u) => u.includes("/clips/")).map((u) => u.match(/m\d[fr]/)![0]), ready: Object.keys(w.cfClips.url) };
  }
  const good = await load(true);
  assert.deepEqual(good.asked, ["m1f", "m2f", "m3f", "m4f", "m5f", "m1r", "m2r", "m3r", "m4r", "m5r"]);
  assert.equal(good.ready.length, 10);
  assert.deepEqual((await load(false)).asked, []);
  const css = readFileSync(new URL("prod.css", ROOT), "utf8");
  assert.ok(css.indexOf(".rm .hs.hs-clips{height:auto}") > css.indexOf(".hs.hs-clips{height:400vh"));
});

test("czechfarm: свайп играет один ролик, страница под ним не едет, отказ play() — постеры", async () => {
  const span = 2400;
  function stage(refuse = false) {
    const on: Record<string, ((e: any) => void)[]> = {};
    let now = 0, frame: ((t: number) => void) | null = null, scrolls = 0, shown = 0;
    const cls = () => { const set = new Set<string>(); return { contains: (c: string) => set.has(c), toggle: (c: string, v: boolean) => { if (v) set.add(c); else set.delete(c); }, set }; };
    const videos = [0, 1, 2].map(() => ({ classList: cls(), src: "", currentTime: 0, duration: 3.4, ended: false, playing: false, load() { this.currentTime = 0; this.ended = false; }, pause() { this.playing = false; }, play() { if (refuse) return Promise.reject(new Error("NotAllowed")); this.playing = true; return Promise.resolve(); } }));
    const W: any = { scrollY: 0, scrollTo({ top }: { top: number }) { this.scrollY = top; scrolls++; }, cfHs(p: number) { shown = p; }, cfClips: { url: Object.fromEntries([1, 2, 3, 4, 5].flatMap((n) => [[n + "f", "blob:" + n + "f"], [n + "r", "blob:" + n + "r"]])), on: null } };
    const hc = cls(); hc.set.add("hs-clips");
    const hs = { classList: hc, getBoundingClientRect: () => ({ top: -W.scrollY, height: span + 800 }) };
    const timers: (() => void)[] = [];
    runInNewContext(readFileSync(new URL("hero-clips.js", ROOT), "utf8"), { W, hs, K: {}, REDUCED: false, innerHeight: 800, innerWidth: 390, root: { classList: { contains: () => false } }, d: { body: { style: {} } }, $$: () => videos, cl: (x: number) => Math.min(1, Math.max(0, x)), performance: { now: () => now }, requestAnimationFrame: (f: any) => { frame = f; return 1; }, setTimeout: (f: () => void) => timers.push(f), clearTimeout(i: number) { delete timers[i - 1]; }, addEventListener: (n: string, f: any) => { (on[n] ||= []).push(f); } });
    const drag = (y: number) => { W.scrollY = y; fire("scroll", {}); };
    const settle = () => { for (const f of timers.splice(0)) f?.(); };
    const fire = (n: string, e: any) => { let stopped = false; for (const f of on[n]) f({ cancelable: true, defaultPrevented: false, timeStamp: now, preventDefault() { stopped = true; }, ...e }); return stopped; };
    const run = (sec: number) => { for (let i = 0; i < sec * 50; i++) { now += 20; for (const v of videos) if (v.playing) { v.currentTime = Math.min(v.duration, v.currentTime + 0.02); if (v.currentTime === v.duration) { v.ended = true; v.playing = false; } } const f = frame; frame = null; f?.(now); } };
    const swipe = (dy: number) => { fire("touchstart", { touches: [{ clientX: 100, clientY: 400 }] }); const first = fire("touchmove", { touches: [{ clientX: 100, clientY: 400 - Math.sign(dy) * 2 }] }); fire("touchmove", { touches: [{ clientX: 100, clientY: 400 - dy }] }); fire("touchend", { touches: [] }); return first; };
    return { drag, settle, W, videos, fire, run, swipe, chapter: () => +(shown * 5).toFixed(3), scrolls: () => scrolls, live: () => videos.filter((v) => v.playing) };
  }
  const s = stage();
  assert.ok(s.swipe(200), "Safari забирает жест, если первое движение не отменено");
  assert.deepEqual(s.live().map((v) => v.src), ["blob:1f"]);
  s.run(2);
  assert.equal(s.scrolls(), 0, "страница едет, пока идёт ролик");
  assert.ok(s.chapter() > 0.4 && s.chapter() < 0.8);
  s.run(2);
  assert.equal(s.chapter(), 1);
  assert.equal(s.W.scrollY, span / 5);
  s.run(3);
  assert.equal(s.chapter(), 1, "один жест — один этап");
  /* Второй свайп под конец этапа не теряется. */
  s.swipe(200); s.run(2.5); s.swipe(200); s.run(5);
  assert.equal(s.chapter(), 3);
  s.swipe(-200);
  assert.deepEqual(s.live().map((v) => v.src), ["blob:3r"]);
  s.run(4);
  assert.equal(s.chapter(), 2);
  for (const to of [3, 4, 5]) { s.swipe(200); s.run(4); assert.equal(s.chapter(), to); }
  assert.equal(s.swipe(200), false, "после последнего этапа страница листается сама");
  /* Прокрутили полосой и сразу жест: дальше от этого места, а не от прошлого этапа. */
  const g = stage();
  g.drag(span * 0.6);
  g.swipe(200);
  assert.equal(g.W.scrollY, span * 0.6);
  g.run(4);
  assert.equal(g.chapter(), 4);
  /* Новая прокрутка отменяет идущую доводку: страница не прыгает обратно. */
  const h = stage();
  h.drag(span * 0.22); h.settle(); h.run(0.3);
  h.drag(span * 0.78); h.run(1);
  assert.equal(h.W.scrollY, span * 0.78);
  h.settle(); h.run(1);
  assert.equal(h.chapter(), 4);
  assert.equal(h.W.scrollY, span * 0.8);
  /* Телефон не дал играть без нажатия: этап всё равно доходит, постерами. */
  const r = stage(true);
  r.swipe(200);
  await new Promise((ok) => setImmediate(ok));
  r.run(2);
  assert.equal(r.chapter(), 1);
  assert.equal(r.live().length, 0);
});

test("czechfarm: резервная копия раз в день, 14 дней, из неё поднимается сайт", async () => {
  const { openDb } = await load("lib/db.mjs");
  const { makeCare, KEEP_DAYS, BOT_MISSES } = await load("lib/care.mjs");
  const dataDir = mkdtempSync(join(tmpdir(), "cf-care-")), at = (p: string) => join(dataDir, p);
  const db = openDb(at("czechfarm.db"));
  try {
    for (const d of ["uploads", "ir"]) mkdirSync(at(d));
    writeFileSync(at("uploads/a.png"), "фото"); writeFileSync(at("ir/b.pdf"), "документ");
    db.run("insert into settings(k, v) values('проба', 'раз')");
    let now = Date.parse("2027-01-10T00:30:00+05:00"), hook: unknown = null;
    const care = makeCare({ db, dataDir, botHook: async () => hook, publicUrl: "https://czechfarm.test", now: () => now });
    assert.equal(care.status().backup, null);
    await care.tick();
    assert.deepEqual(care.days(), ["2027-01-10"], "самая первая копия — сразу, не дожидаясь ночи");
    /* Удалили файл и строку после копии — в копии всё на месте, и сайт с неё открывается. */
    unlinkSync(at("uploads/a.png")); db.run("delete from settings where k = 'проба'");
    assert.equal(readFileSync(at("backups/2027-01-10/uploads/a.png"), "utf8"), "фото");
    assert.equal(readFileSync(at("backups/2027-01-10/ir/b.pdf"), "utf8"), "документ");
    copyFileSync(at("backups/2027-01-10/czechfarm.db"), at("restored.db"));
    const back = openDb(at("restored.db"));
    assert.equal(back.get("select v from settings where k = 'проба'").v, "раз"); back.close();
    now = Date.parse("2027-01-11T01:00:00+05:00"); await care.tick();
    assert.equal(care.days().length, 1, "до 03:00 вторую копию не делаем");
    for (let i = 1; i <= 20; i++) { now = Date.parse("2027-01-10T04:00:00+05:00") + i * 864e5; await care.tick(); await care.tick(); }
    assert.equal(care.days().length, KEEP_DAYS); assert.equal(care.days().at(-1), "2027-01-30");
    /* Места нет — новой копии нет, старые не удалены. */
    const full = makeCare({ db, dataDir, botHook: async () => null, now: () => now + 864e5, freeBytes: () => 1000 });
    const err = console.error; console.error = () => {};
    try { await full.tick(); } finally { console.error = err; }
    assert.equal(full.days().length, KEEP_DAYS); assert.equal(full.days().at(-1), "2027-01-30");
    assert.equal(full.status().disk, "low");
    /* Бот: не подключён, работает, стоит, вебхук увели. */
    assert.equal(care.status().bot, "off");
    for (const [h, want] of [
      [{ url: "https://czechfarm.test/api/tg/hook", pending_update_count: 0, last_error_date: now / 1000 }, "ok"],
      [{ url: "https://czechfarm.test/api/tg/hook", pending_update_count: 4, last_error_date: now / 1000 - 60 }, "error"],
      [{ url: "", pending_update_count: 0 }, "error"],
    ] as const) { hook = h; for (let i = 0; i < BOT_MISSES; i += 1) await care.checkBot(); assert.equal(care.status().bot, want); }
  // Одна оборванная связь с Telegram — не беда: 25.12.2026 она держала «не работает» целый час.
  let broken = false;
  const flaky = makeCare({ db, dataDir, botHook: async () => { if (broken) throw new Error("fetch failed"); return { url: "https://czechfarm.test/api/tg/hook", pending_update_count: 0 }; }, publicUrl: "https://czechfarm.test", now: () => now });
  await flaky.checkBot();
  broken = true;
  for (let i = 1; i < BOT_MISSES; i += 1) await flaky.checkBot();
  assert.equal(flaky.status().bot, "ok");
  await flaky.checkBot();
  assert.equal(flaky.status().bot, "error");
  assert.equal(flaky.status().botWhy, "telegram");
  broken = false;
  await flaky.checkBot();
  assert.equal(flaky.status().bot, "ok");
  } finally { db.close(); }
});

test("czechfarm: /api/health говорит о копии словами, папка копий наружу не отдаётся", async () => {
  const a = await boot({ care: { status: () => ({ backup: "2027-01-10", bot: "ok", crm: "ok", disk: "ok" }) } });
  try {
    assert.deepEqual((await a.call("/api/health")).json, { ok: true, commit: "abc", backup: "2027-01-10", bot: "ok", crm: "ok", disk: "ok" });
    for (const p of ["/backups/2027-01-10/czechfarm.db", "/uploads/../backups/2027-01-10/czechfarm.db", "/uploads/..%2fbackups%2f2027-01-10%2fczechfarm.db"])
      assert.notEqual((await a.call(p)).status, 200, p);
  } finally { await a.close(); }
});
