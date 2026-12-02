import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { CAREERS_PATH, careers } from "@/content/careers";
import { agentPage } from "@/lib/agent/markdown";
import { agentPath } from "@/lib/agent/paths";
import {
  JOB_ABOUT_CAP,
  JOB_ROLES,
  botEntry,
  jobCard,
  jobKey,
  jobLink,
  jobModeOn,
  jobMoreCard,
  mergeJob,
  parseApply,
  readJob,
  wantsJob,
} from "@/lib/careers/apply";
import { locales } from "@/lib/i18n";
import { buildSystemPrompt } from "@/lib/qualify/prompt";

/**
 * «Работа у нас» (владелец, 02.12.2026): человек написал боту, что хочет
 * работать, первичка расспросила его как клиента и записала отказом, никому
 * не сказав. Отклики — отдельным путём: анкета на сайте и слова в боте уходят
 * владельцу и руководителю.
 */

const read = (path: string) => readFileSync(path, "utf8");

test("бот узнаёт того, кто хочет работать, и не путает его с клиентом", () => {
  for (const text of [
    "хочу устроится работать к вам",
    "Здравствуйте, хочу работать у вас",
    "есть ли у вас вакансии?",
    "возьмите меня на стажировку",
    "ищу работу, я дизайнер",
    "куда отправить резюме",
    "вы набираете менеджеров?",
    "Sizda ishlamoqchiman",
    "ish bormi?",
    "vakansiya bormi sizda",
    "I am looking for a job",
    "are you hiring developers?",
    "I want to work for you",
    "szukam pracy jako programista",
    "chcę u was pracować",
    "хочу працювати у вас",
    "我想在你们这里工作",
  ]) {
    assert.ok(wantsJob(text), `не узнал: ${text}`);
  }
  for (const text of [
    "нужен сайт для автосалона",
    "хотим работать с вами, нужен интернет-магазин",
    "ищу разработчика для приложения",
    "нужен сайт с вакансиями для нашей компании",
    "сколько стоит бот для записи клиентов?",
    "мне нужно, чтобы сайт начал работать быстрее",
    "sayt kerak, narxi qancha?",
    "we need a website for our store",
    "Добрый день",
    "да",
  ]) {
    assert.ok(!wantsJob(text), `принял клиента за кандидата: ${text}`);
  }
});

test("анкета: согласие, имя, настоящий контакт и пара слов о себе обязательны", () => {
  const ok = { name: "Кирилл", contact: "@some_user", about: "Python, три месяца работаю с ИИ, делаю сайты.", consent: true, role: "ai", link: "github.com/someone" };
  const parsed = parseApply(ok);
  assert.ok(parsed.ok);
  if (parsed.ok) {
    assert.equal(parsed.entry.source, "site");
    assert.equal(parsed.entry.role, "ai");
    assert.equal(parsed.entry.link, "https://github.com/someone");
    assert.equal(parsed.entry.chat, null);
  }
  const fail = (patch: Record<string, unknown>) => {
    const r = parseApply({ ...ok, ...patch });
    return r.ok ? "ok" : r.error;
  };
  assert.equal(fail({ consent: "on" }), "consent_required");
  assert.equal(fail({ consent: false }), "consent_required");
  assert.equal(fail({ name: " " }), "name_required");
  assert.equal(fail({ contact: "" }), "contact_required");
  assert.equal(fail({ contact: "позвоните мне" }), "contact_invalid");
  assert.equal(fail({ about: "привет" }), "about_short");
  assert.equal(fail({ role: "boss" }), "ok");
  const odd = parseApply({ ...ok, role: "boss" });
  assert.ok(odd.ok && odd.entry.role === "");
  assert.equal(parseApply(null).ok, false);
});

test("ссылка на работы — только адрес сайта, скрипт и мусор не проходят", () => {
  assert.equal(jobLink("https://hh.ru/resume/1"), "https://hh.ru/resume/1");
  assert.equal(jobLink("http://example.org/cv.pdf"), "https://example.org/cv.pdf");
  assert.equal(jobLink("javascript:alert(1)"), "");
  assert.equal(jobLink("нет ссылки"), "");
  assert.equal(jobLink(""), "");
});

test("отклик из бота: одна строка на чат, новые сообщения дописываются и карточка уходит заново", () => {
  const now = new Date("2026-12-02T17:00:00Z");
  const first = botEntry({ chat: 111, username: "@some_user", name: "Кирилл", text: "хочу устроиться к вам", locale: "ru" });
  assert.equal(first.contact, "@some_user");
  assert.equal(first.username, "some_user");
  assert.equal(botEntry({ chat: 111, username: null, name: "", text: "x", locale: "ru" }).contact, "Telegram, чат 111");

  const second = botEntry({ chat: 111, username: "some_user", name: "Кирилл", text: "Python, ИИ три месяца", locale: "ru" });
  assert.equal(jobKey(first), jobKey(second));
  assert.notEqual(jobKey(first), jobKey(botEntry({ chat: 112, username: "some_user", name: "", text: "x", locale: "ru" })));

  const row = mergeJob(null, first, now);
  assert.equal(row.told_at, null);
  assert.equal(row.times, 1);
  const told = { ...row, told_at: now.toISOString() };
  const more = mergeJob(told, second, new Date(now.getTime() + 60_000));
  assert.equal(more.about, "хочу устроиться к вам\nPython, ИИ три месяца");
  assert.equal(more.times, 2);
  assert.equal(more.told_at, null, "после дописанного карточка уходит заново");
  assert.equal(more.first_at, row.first_at);

  const long = mergeJob({ ...row, about: "а".repeat(JOB_ABOUT_CAP) }, second, now);
  assert.ok(long.about.length <= JOB_ABOUT_CAP);
  assert.ok(long.about.endsWith("Python, ИИ три месяца"));

  assert.deepEqual(readJob(JSON.parse(JSON.stringify(more))), more);
  assert.equal(readJob({ name: "без контакта" }), null);

  assert.ok(jobModeOn(row, new Date(now.getTime() + 47 * 3600_000)));
  assert.ok(!jobModeOn(row, new Date(now.getTime() + 49 * 3600_000)));
  assert.ok(!jobModeOn(null, now));
});

test("анкета с сайта: повтор того же контакта заменяет прежнюю", () => {
  const now = new Date("2026-12-02T10:00:00Z");
  const a = parseApply({ name: "Анна", contact: "+998 90 123-45-67", about: "Дизайнер интерфейсов, пять лет в студии.", consent: true });
  const b = parseApply({ name: "Анна", contact: "+998901234567", about: "Дизайнер, теперь с портфолио по ссылке.", consent: true, link: "https://example.org/p" });
  assert.ok(a.ok && b.ok);
  if (!a.ok || !b.ok) return;
  assert.equal(jobKey(a.entry), jobKey(b.entry));
  const row = mergeJob(mergeJob(null, a.entry, now), b.entry, now);
  assert.equal(row.about, "Дизайнер, теперь с портфолио по ссылке.");
  assert.equal(row.link, "https://example.org/p");
  assert.equal(row.times, 2);
});

test("карточка владельцу и руководителю: кто, контакт, слова человека без разметки", () => {
  const now = new Date("2026-12-02T10:00:00Z");
  const row = mergeJob(null, botEntry({ chat: 111, username: "some_user", name: "<b>Кирилл</b>", text: "умею <script> и Python", locale: "ru" }), now);
  const card = jobCard(row, "https://devuz.studio/admin/candidates#jobs");
  assert.match(card, /Хочет работать у нас/);
  assert.match(card, /написал боту/);
  assert.match(card, /@some_user/);
  assert.match(card, /&lt;b&gt;Кирилл&lt;\/b&gt;/);
  assert.ok(!card.includes("<script>"));
  assert.match(card, /Ответьте на это сообщение/);
  assert.match(card, /admin\/candidates#jobs/);

  const site = parseApply({ name: "Анна", contact: "anna@devuz-test.uz", about: "Менеджер по продажам, три года в IT.", consent: true, role: "sales" });
  assert.ok(site.ok);
  if (!site.ok) return;
  const siteCard = jobCard(mergeJob(null, site.entry, now), "x");
  assert.match(siteCard, /анкета с сайта/);
  assert.match(siteCard, /Направление: Продажи/);
  assert.ok(!siteCard.includes("Ответьте на это сообщение"), "ответить через бота можно только тому, кто писал боту");

  assert.match(jobMoreCard(row, "ещё <i>слово</i>"), /Кандидат дописал[\s\S]*&lt;i&gt;/);
});

test("страница на шести языках: все направления, ошибки формы, ответы бота со ссылкой", () => {
  const areaKeys = JOB_ROLES.filter((r) => r !== "other");
  for (const locale of locales) {
    const t = careers[locale];
    assert.deepEqual(t.areas.map((a) => a.key), areaKeys, `${locale}: направления`);
    for (const value of [t.footer, t.seoTitle, t.description, t.title, t.lead, t.note, t.other, t.form.sent, t.form.consent, t.bot.more]) {
      assert.ok(value.trim(), `${locale}: пустой текст`);
    }
    assert.ok(t.steps.length >= 2);
    for (const key of ["consent_required", "name_required", "contact_required", "contact_invalid", "about_short"] as const) {
      assert.ok(t.form.errors[key].trim(), `${locale}: нет текста ошибки ${key}`);
    }
    assert.ok(t.bot.first("https://devuz.studio/x").includes("https://devuz.studio/x"), `${locale}: бот не даёт ссылку на анкету`);
    const all = JSON.stringify(t) + t.bot.first("u");
    assert.ok(!/[—–]/.test(all), `${locale}: длинное тире`);
    // Вакансий, зарплат и условий владелец не называл: чисел на странице нет.
    assert.ok(!/\d/.test(JSON.stringify({ ...t, form: { ...t.form, rate: "" } })), `${locale}: число на странице`);
  }
  // Латиницей пишут узбекский и польский: кириллицы в них нет.
  for (const locale of ["uz", "pl", "en"] as const) {
    assert.ok(!/[а-яё]/i.test(JSON.stringify(careers[locale]) + careers[locale].bot.first("u")), `${locale}: кириллица`);
  }
});

test("страница стоит в подвале, карте сайта и версии для ИИ-агентов", () => {
  assert.match(read("components/layout/footer.tsx"), /localeHref\(locale, CAREERS_PATH\)/);
  assert.match(read("app/sitemap.ts"), /path: CAREERS_PATH/);
  assert.ok(agentPath(`/ru/${CAREERS_PATH}.md`));
  for (const locale of locales) {
    const doc = agentPage(locale, [CAREERS_PATH]);
    assert.ok(doc, `${locale}: двойника нет`);
    assert.ok(doc?.body.includes(careers[locale].lead));
    assert.ok(doc?.body.includes(`/${locale}/${CAREERS_PATH}`));
  }
});

test("сервер: ловушка, лимит, согласие; отклик не лид и уходит владельцу и руководителю", () => {
  const route = read("app/api/careers/route.ts");
  assert.match(route, /rateLimit\(`careers:/);
  assert.match(route, /website/);
  assert.match(route, /parseApply\(body\)/);
  assert.match(route, /tellJob\(row\.key\)/);
  assert.ok(!/saveLead|routeNewLead/.test(route), "отклик на работу не должен заводить лид");

  const store = read("lib/careers/store.ts");
  assert.ok(!/saveLead|routeNewLead|from\("leads"\)/.test(store));
  assert.match(store, /\.in\("role", \["admin", "head"\]\)/);
  assert.match(store, /messageWindow\(now\)/, "ночью карточки не уходят");
  assert.match(store, /bot_inbox_notices/, "ответ на карточку уходит кандидату от бота");
  assert.ok(!/anthropic|model-road/i.test(store + read("lib/careers/apply.ts")), "модели здесь нет");

  // Свип досылает ночные отклики, бот разбирает кандидата раньше первички.
  assert.match(read("app/api/reminders/sweep/route.ts"), /sendPendingJobs\(new Date\(\)\)/);
  const hook = read("app/api/telegram/webhook/route.ts");
  const job = hook.indexOf("await handleJobText(");
  assert.ok(job > 0);
  assert.ok(job > hook.indexOf("if (await handleStaffText(message, text)) return;"), "сотрудник — помощнику, не в отклики");
  assert.ok(job < hook.indexOf("await respond(chat.id, session, message.from, clipClientText(text), { scoutNote });"), "кандидат не доходит до первички");
});

test("первичка знает, что ищущий работу не клиент, и даёт ссылку на анкету", () => {
  const prompt = buildSystemPrompt("ru");
  assert.match(prompt, /Человек ищет работу, а не заказывает/);
  assert.match(prompt, /\/ru\/careers/);
  assert.match(prompt, /не вызывай qualify_lead/);
});

test("панель: отклики в «Кандидатах», убрать может только нанимающий", () => {
  const page = read("app/admin/candidates/page.tsx");
  assert.match(page, /id="jobs"/);
  assert.match(page, /listJobs\(\)/);
  const actions = read("app/admin/candidates/actions.ts");
  assert.match(actions, /export async function dropJobAction[\s\S]*requireHiring\(\)[\s\S]*dropJob\(/);
  assert.match(read("lib/careers/store.ts"), /"candidate\.application_dropped"/);
});
