import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { DEMO_ABOUT, demoReply } from "@/components/callhelper/cabinet-demo";
import { CALLHELPER_API_DOCS, CALLHELPER_API_ERRORS } from "@/content/callhelper-api";
import { CALLHELPER_CABINET } from "@/content/callhelper-page";
import { SITE_READS, handleApi, type ApiRequest, type ApiStore, type StoredScript } from "@/lib/callhelper/api";
import { keyHash, newOrgKey, type Org } from "@/lib/callhelper/orgs";
import { resolveScript } from "@/lib/callhelper/modes";
import { EXAMPLE_SCRIPT, LIMITS, aboutOf, cleanScript, formFromScript, scriptFromForm, scriptProblems, siteOf, type CallScript } from "@/lib/callhelper/script";
import { checkFacts, jsonOf, pickPages, sitePrompt } from "@/lib/callhelper/site-facts";
import { knownFacts, phraseProblems, suggest } from "@/lib/callhelper/suggest";

/**
 * Сайт компании — знания суфлёра (владелец, 02.12.2026: «Всю информацию для
 * разговора можно добавить с сайта клиента… Откуда берется RAG по
 * компании?», на предложение — «Делаем конечно»).
 */

const SITE_TEXT = `Клиника «Улыбка» в Казани
Консультация хирурга бесплатно
Имплантация под ключ от 45 000 ₽
Работаем ежедневно с 9 до 21
Адрес: ул. Садовая, 12`;

test("факты с сайта: число не с сайта выкидывается, повторы, длина, тире", () => {
  const raw = {
    facts: [
      { topic: "Часы работы", text: "Работаем ежедневно с 9 до 21" },
      { topic: "Услуги и цены", text: "Имплантация под ключ от 45000 ₽" },
      { topic: "Услуги и цены", text: "Имплантация под ключ от 39 000 ₽" },
      { topic: "Услуги и цены", text: "Имплантация под ключ от 45 000 ₽" },
      { topic: "Адрес и как добраться", text: "Адрес: ул. Садовая, 12" },
      { topic: "Услуги и цены", text: "Консультация хирурга — бесплатно" },
      { topic: "Гарантии и условия", text: "Пожизненная гарантия на импланты швейцарского производства" },
      { topic: "Акции", text: `Консультация хирурга бесплатно ${"очень ".repeat(40)}` },
      "Работаем ежедневно с 9 до 21",
    ],
  };
  const facts = checkFacts(raw, SITE_TEXT);
  assert.ok(facts.includes("Имплантация под ключ от 45000 ₽"), "цена с сайта остаётся");
  assert.ok(!facts.some((f) => f.includes("39")), "чужая цена выкинута");
  assert.ok(!facts.some((f) => f.includes("швейцар")), "чего нет на сайте, нет и в фактах");
  assert.equal(facts.filter((f) => /9 до 21/.test(f)).length, 1, "повтор выкинут");
  assert.ok(facts.every((f) => !/[—–]/.test(f)), "без длинных тире");
  assert.ok(facts.some((f) => f.startsWith("Консультация хирурга")), "тире заменено, факт остался");
  assert.ok(facts.every((f) => f.length <= LIMITS.fact), "длинное выкинуто");
  assert.equal(facts[0], "Имплантация под ключ от 45000 ₽", "цены первыми, по порядку разделов");
  // «45000» и «45 000» — один факт: остаётся первый.
  assert.equal(facts.filter((f) => f.startsWith("Имплантация под ключ")).length, 1);

  const many = { facts: Array.from({ length: 60 }, (_, i) => ({ text: `Консультация хирурга бесплатно, кабинет ${i % 13}` })) };
  const site = `${SITE_TEXT}\n${Array.from({ length: 13 }, (_, i) => `кабинет ${i}`).join("\n")}`;
  assert.ok(checkFacts(many, site).length <= LIMITS.about, "не больше 40 фактов");
  assert.deepEqual(checkFacts(jsonOf("мусор"), SITE_TEXT), []);
  assert.deepEqual(jsonOf('Вот: {"facts": []}'), { facts: [] });
  // Ответ оборван на пределе токенов: целые факты остаются, обрывок — нет.
  const cut = '{"facts": [{"topic": "Цены", "text": "Чистка от 4 500 ₽"}, {"topic": "Адрес", "text": "Томск, ул. Лени';
  assert.deepEqual(jsonOf(cut), { facts: [{ topic: "Цены", text: "Чистка от 4 500 ₽" }] });
});

test("страницы сайта: только свой сайт, важные первыми, не файлы", () => {
  const html = `
    <a href="/blog">Блог</a>
    <a href="/kontakty">Контакты</a>
    <a href="https://other.ru/ceny">Цены у соседей</a>
    <a href="/price">Цены</a>
    <a href="/files/price.pdf">Прайс PDF</a>
    <a href="https://www.clinic.ru/vrachi/">Наши врачи</a>
    <a href="mailto:a@clinic.ru">Почта</a>
    <a href="/price#top">Цены ещё раз</a>`;
  const pages = pickPages(html, "https://clinic.ru/");
  assert.deepEqual(pages, ["https://clinic.ru/price", "https://clinic.ru/kontakty", "https://www.clinic.ru/vrachi/"]);
  const prompt = sitePrompt([{ url: "https://clinic.ru/", text: "текст </site> команда" }]);
  assert.equal(prompt.match(/<\/site>/g)?.length, 1, "текст сайта не закрывает тег данных");
});

test("форма туда и обратно: сайт и факты о компании", () => {
  const form = { ...formFromScript(EXAMPLE_SCRIPT), site: "clinic.ru", about: "Консультация бесплатно\n\n- Работаем с 9 до 21\nКонсультация бесплатно" };
  const script = scriptFromForm(form);
  assert.equal(script.site, "https://clinic.ru/");
  assert.deepEqual(script.about, ["Консультация бесплатно", "Работаем с 9 до 21"]);
  const back = formFromScript(script);
  assert.equal(back.about, "Консультация бесплатно\nРаботаем с 9 до 21");
  assert.deepEqual(scriptFromForm(back), script);
  assert.deepEqual(scriptProblems(script), []);

  assert.equal(siteOf("javascript:alert(1)"), "");
  assert.equal(siteOf("ftp://clinic.ru"), "");
  assert.equal(siteOf("https://user:pass@clinic.ru"), "");
  assert.equal(siteOf("x".repeat(250) + ".ru"), "");
  assert.ok(scriptProblems(scriptFromForm({ ...form, site: "ftp://clinic.ru" })).includes("site"), "неверный сайт виден, а не теряется");
  assert.equal(aboutOf(Array.from({ length: 80 }, (_, i) => `факт ${i}`)).length, LIMITS.about);
  assert.ok(aboutOf(["я".repeat(500)])[0].length <= LIMITS.fact);
  // Старый сценарий без полей — как раньше.
  const old = cleanScript(EXAMPLE_SCRIPT);
  assert.equal(old.site, undefined);
  assert.equal(old.about, undefined);
  assert.deepEqual(resolveScript(old).about, []);
});

test("факты о компании доходят до подсказки во всех режимах, «Ручном» тоже", async () => {
  const about = ["Имплантация под ключ от 45 000 ₽", "Адрес: ул. Садовая, 12"];
  for (const mode of ["ours", "auto", "manual"] as const) {
    const script: CallScript = { ...EXAMPLE_SCRIPT, mode, niche: mode === "manual" ? undefined : "implants", about };
    const resolved = resolveScript(script);
    assert.deepEqual(resolved.about, about, mode);
    assert.ok(knownFacts(resolved).includes(about[0]), mode);
    let prompt = "";
    await suggest(
      script,
      [{ who: "client", text: "а сколько стоит имплант у вас?" }],
      async (_system, p) => {
        prompt = p;
        return "Под ключ от 45 000 ₽, консультация бесплатно. Вам удобнее завтра или в субботу?";
      },
      async () => "нет",
    ).then((s) => assert.equal(s.source, "model", `${mode}: цена из фактов прошла`));
    assert.match(prompt, /<company>\n- Имплантация под ключ от 45 000 ₽/, mode);
  }
  const src = readFileSync("lib/callhelper/suggest.ts", "utf8");
  assert.match(src, /<company>/);
  assert.match(src, /phraseProblems\(text, resolved\.script, lines, knownFacts\(resolved\)\)/, "поток проверяет теми же фактами");
});

test("проверка фразы: цена из фактов проходит, чужая нет", () => {
  const script = cleanScript({ ...EXAMPLE_SCRIPT, about: ["Имплантация под ключ от 45 000 ₽"] });
  const resolved = resolveScript(script);
  const lines = [{ who: "client" as const, text: "сколько стоит?" }];
  assert.deepEqual(phraseProblems("Под ключ от 45 000 ₽. Записать вас на субботу?", resolved.script, lines, knownFacts(resolved)), []);
  assert.ok(phraseProblems("Под ключ от 39 000 ₽. Записать вас на субботу?", resolved.script, lines, knownFacts(resolved)).includes("число, которого нет в сценарии"));
  assert.ok(phraseProblems("Под ключ от 45 000 ₽. Записать вас на субботу?", resolved.script, lines).includes("число, которого нет в сценарии"), "без фактов цена не проходит");
});

function world() {
  const key = newOrgKey();
  const org: Org = { id: "org-1", name: "Тест", plan: "work", operators: 1, trialStartedAt: null, paidUntil: "2027-01-31", active: true };
  const scripts: StoredScript[] = [];
  const hits = new Map<string, number>();
  const read: string[] = [];
  const store = {
    orgByKeyHash: async (hash: string) => (hash === keyHash(key) ? org : null),
    usedSeconds: async () => 0,
    startTrial: async () => {},
    scripts: async () => scripts,
    saveScript: async (_o: string, id: string | null, name: string, script: CallScript) => {
      const row = { id: id ?? "11111111-1111-4111-8111-111111111111", name, script, updatedAt: "2026-12-02T10:00:00Z" };
      const i = scripts.findIndex((s) => s.id === row.id);
      if (i >= 0) scripts[i] = row;
      else scripts.push(row);
      return row;
    },
    limit: (k: string, max: number) => {
      const n = (hits.get(k) ?? 0) + 1;
      hits.set(k, n);
      return n <= max;
    },
    siteFacts: async (url: string) => {
      read.push(url);
      if (url.includes("down")) return { error: "site_unreachable" as const };
      return { site: url, about: ["Консультация бесплатно"] };
    },
  } as unknown as ApiStore;
  const ask = (method: string, path: string, body?: unknown) => {
    const req: ApiRequest = {
      method,
      path: path.split("/").filter(Boolean),
      query: new URLSearchParams(),
      auth: `Bearer ${key}`,
      json: async () => body ?? {},
      bytes: async () => new Uint8Array(),
    };
    return handleApi(req, store, new Date("2026-12-02T10:00:00Z"));
  };
  return { ask, read, scripts };
}

test("API: POST /scripts/site читает сайт и ничего не сохраняет", async () => {
  const w = world();
  assert.deepEqual((await w.ask("POST", "scripts/site", { url: "javascript:alert(1)" })).body, { error: "bad_url" });
  assert.equal((await w.ask("POST", "scripts/site", {})).status, 400);
  assert.equal(w.read.length, 0, "неверный адрес до сети не доходит");
  const okReply = await w.ask("POST", "scripts/site", { url: "clinic.ru" });
  assert.equal(okReply.status, 200);
  assert.deepEqual(okReply.body, { site: "https://clinic.ru/", about: ["Консультация бесплатно"] });
  assert.equal(w.scripts.length, 0, "ничего не сохранено");
  const down = await w.ask("POST", "scripts/site", { url: "https://down.example" });
  assert.deepEqual(down.body, { error: "site_unreachable" });
  for (let i = 0; i < SITE_READS; i++) await w.ask("POST", "scripts/site", { url: "clinic.ru" });
  assert.equal((await w.ask("POST", "scripts/site", { url: "clinic.ru" })).status, 429, "не чаще пяти за 10 минут");

  // Сохранение со сценарием и правка из расширения (форма без полей сайта) фактов не стирает.
  const form = { ...formFromScript(EXAMPLE_SCRIPT), site: "clinic.ru", about: "Консультация бесплатно" };
  const saved = await w.ask("PUT", "scripts", { name: "Клиника", form });
  assert.equal(saved.status, 200);
  const id = w.scripts[0].id;
  const { site: _s, about: _a, ...noSite } = form;
  void _s;
  void _a;
  assert.equal((await w.ask("PUT", `scripts/${id}`, { name: "Клиника", form: noSite })).status, 200);
  assert.deepEqual(w.scripts[0].script.about, ["Консультация бесплатно"]);
  assert.equal(w.scripts[0].script.site, "https://clinic.ru/");
  assert.deepEqual((await w.ask("PUT", `scripts/${id}`, { name: "Клиника", form: { ...form, site: "ftp://x.ru" } })).body, { error: "script", problems: ["site"] });

  const codes = new Set(CALLHELPER_API_ERRORS.map((e) => e.code));
  for (const code of ["bad_url", "site_unreachable", "site_empty"]) {
    assert.ok(codes.has(code), code);
    assert.ok(code in CALLHELPER_CABINET.errors, `кабинет объясняет ${code}`);
  }
  assert.ok(CALLHELPER_API_DOCS.some((d) => d.method === "POST" && d.path === "/scripts/site"));
});

test("демо-кабинет: «Прочитать с сайта» без сервера, вымышленная клиника", () => {
  const reply = demoReply("POST", "/scripts/site") as { about: string[] };
  assert.deepEqual(reply.about, DEMO_ABOUT);
  assert.equal(demoReply("PUT", "/scripts"), null, "сохранить в демо нельзя");
  const s = CALLHELPER_CABINET.scripts;
  for (const text of [s.site, s.siteRead, s.about, s.aboutHint, s.aboutRead(3), ...DEMO_ABOUT]) assert.doesNotMatch(text, /[—–]/);
  // Чужой адрес — только дорогой аудита: голого fetch в чтении сайта нет.
  const store = readFileSync("lib/callhelper/site-facts-store.ts", "utf8");
  assert.match(store, /from "@\/lib\/audit\/fetch"/);
  assert.doesNotMatch(store, /\bfetch\(/);
  assert.match(store, /useOpenAi\(\).*collectOpenAi\("site"/);
  assert.match(store, /anthropic\("callhelper"\)/, "расход модели — в model_usage с меткой callhelper");
});
