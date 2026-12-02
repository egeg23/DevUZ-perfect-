import { createHash } from "node:crypto";

import { contactLooksReal } from "@/lib/agent/lead";

/**
 * «Работа у нас»: отклик человека, который хочет работать в студии.
 *
 * Владелец, 02.12.2026: «Нам написал пользователь что хочет работать, а бот
 * никак не отреагировал. Надо на сайте добавить раздел работай у нас и эти
 * сообщения отсылать мне и Александру». Тот человек написал боту ночью,
 * первичка расспросила его как клиента, записала «не интересно» (отказ —
 * никому не рассылается) и попрощалась текстом для отказов.
 *
 * Отклик — не лид: ни `leads`, ни очереди, ни счёта отказов. Он лежит
 * строкой `stats_snapshots` с ключом `job-app:<отпечаток>` (сайт — по
 * контакту, бот — по чату: повтор дописывает ту же строку) и уходит
 * владельцу и руководителю в бот; ночью — утром (`told_at` пуст, досылает
 * свип). Список — блок «Отклики» в «Кандидатах».
 *
 * Здесь — разбор и тексты, без базы и без модели: это держит тест.
 */

export const JOB_PREFIX = "job-app:";

/** Сколько попыток с одного адреса за 10 минут (ошибка в поле — тоже попытка) и откликов на весь сайт за сутки. */
export const JOB_IP_LIMIT = 6;
export const JOB_DAY_CAP = 60;

/** Сколько часов после отклика сообщения человека в боте дописываются к нему. */
export const JOB_MODE_HOURS = 48;

export const JOB_ABOUT_MIN = 20;
export const JOB_ABOUT_MAX = 2000;
/** Дописанное в боте копится не дольше этого. */
export const JOB_ABOUT_CAP = 4000;

/** Направления в анкете. Ключ не меняется: он лежит в строках откликов. */
export const JOB_ROLES = ["sales", "dev", "design", "ai", "marketing", "intern", "other"] as const;
export type JobRole = (typeof JOB_ROLES)[number];

/** Как направление названо в карточке владельцу (бот команды — по-русски). */
export const JOB_ROLE_RU: Record<JobRole, string> = {
  sales: "Продажи",
  dev: "Разработка",
  design: "Дизайн",
  ai: "ИИ и автоматизация",
  marketing: "Маркетинг и контент",
  intern: "Стажировка",
  other: "Другое",
};

export type JobEntry = {
  source: "site" | "bot";
  name: string;
  contact: string;
  /** Пусто — человек не выбрал (в боте направления не спрашиваем). */
  role: JobRole | "";
  about: string;
  /** Резюме, портфолио, GitHub — только https. */
  link: string;
  locale: string;
  /** Чат в боте студии: по нему ответ на карточку уходит кандидату. */
  chat: number | null;
  username: string | null;
};

export type JobRow = JobEntry & {
  at: string;
  first_at: string;
  times: number;
  /** Когда карточка ушла владельцу и руководителю; null — ещё ждёт (ночь). */
  told_at: string | null;
};

export const JOB_ERRORS = ["invalid_json", "consent_required", "name_required", "contact_required", "contact_invalid", "about_short"] as const;
export type JobError = (typeof JOB_ERRORS)[number];

const line = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Текст «о себе»: абзацы остаются, лишние пробелы и пустые строки — нет. */
const prose = (value: unknown, max: number) =>
  typeof value === "string"
    ? value
        .replace(/\r/g, "")
        .split("\n")
        .map((s) => s.replace(/[ \t]+/g, " ").trim())
        .filter(Boolean)
        .join("\n")
        .slice(0, max)
    : "";

/** Ссылка на резюме или работы: только https и только адрес, без пробелов. */
export function jobLink(value: unknown): string {
  const raw = line(value, 300);
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (!url.hostname.includes(".")) return "";
    url.protocol = "https:";
    return url.toString().slice(0, 300);
  } catch {
    return "";
  }
}

/** Анкета с сайта. Согласие на обработку данных обязательно (152-ФЗ). */
export function parseApply(body: unknown): { ok: true; entry: JobEntry } | { ok: false; error: JobError } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "invalid_json" };
  const b = body as Record<string, unknown>;
  if (b.consent !== true) return { ok: false, error: "consent_required" };
  const name = line(b.name, 120);
  if (name.length < 2) return { ok: false, error: "name_required" };
  const contact = line(b.contact, 200);
  if (!contact) return { ok: false, error: "contact_required" };
  if (!contactLooksReal(contact)) return { ok: false, error: "contact_invalid" };
  const about = prose(b.about, JOB_ABOUT_MAX);
  if (about.length < JOB_ABOUT_MIN) return { ok: false, error: "about_short" };
  const role = JOB_ROLES.includes(b.role as JobRole) ? (b.role as JobRole) : "";
  return {
    ok: true,
    entry: {
      source: "site",
      name,
      contact,
      role,
      about,
      link: jobLink(b.link),
      locale: line(b.locale, 5),
      chat: null,
      username: null,
    },
  };
}

/** Отклик из бота: первое сообщение человека — как есть, имя и ник из Telegram. */
export function botEntry(input: { chat: number; username: string | null; name: string; text: string; locale: string }): JobEntry {
  const username = input.username ? input.username.replace(/^@/, "") : null;
  return {
    source: "bot",
    name: line(input.name, 120),
    contact: username ? `@${username}` : `Telegram, чат ${input.chat}`,
    role: "",
    about: prose(input.text, JOB_ABOUT_MAX),
    link: "",
    locale: line(input.locale, 5),
    chat: input.chat,
    username,
  };
}

/** Ключ строки: бот — по чату, сайт — по контакту без пробелов и регистра. */
export function jobKey(entry: Pick<JobEntry, "source" | "contact" | "chat">): string {
  const norm =
    entry.source === "bot" && entry.chat
      ? `tg:${entry.chat}`
      : entry.contact.toLowerCase().replace(/[\s()\-+]/g, "").replace(/^https?:\/\/t\.me\//, "@");
  return JOB_PREFIX + createHash("sha256").update(norm).digest("hex").slice(0, 20);
}

/**
 * Повтор — та же строка. В боте новое сообщение дописывается к «о себе», с
 * сайта новая анкета заменяет прежнюю. Карточка после этого уходит заново.
 */
export function mergeJob(prev: JobRow | null, entry: JobEntry, now: Date): JobRow {
  const at = now.toISOString();
  if (!prev) return { ...entry, at, first_at: at, times: 1, told_at: null };
  const about =
    entry.source === "bot" && prev.about && entry.about
      ? `${prev.about}\n${entry.about}`.slice(-JOB_ABOUT_CAP)
      : entry.about || prev.about;
  return {
    source: entry.source,
    name: entry.name || prev.name,
    contact: entry.contact || prev.contact,
    role: entry.role || prev.role,
    about,
    link: entry.link || prev.link,
    locale: entry.locale || prev.locale,
    chat: entry.chat ?? prev.chat,
    username: entry.username ?? prev.username,
    at,
    first_at: prev.first_at || at,
    times: (prev.times || 1) + 1,
    told_at: null,
  };
}

/** Разбор строки из базы: чужое и битое отбрасывается. */
export function readJob(payload: unknown): JobRow | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.contact !== "string" || !p.contact) return null;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  const chat = Number(p.chat);
  return {
    source: p.source === "bot" ? "bot" : "site",
    name: s(p.name),
    contact: p.contact,
    role: JOB_ROLES.includes(p.role as JobRole) ? (p.role as JobRole) : "",
    about: s(p.about),
    link: jobLink(p.link),
    locale: s(p.locale),
    chat: Number.isFinite(chat) && chat !== 0 ? chat : null,
    username: s(p.username) || null,
    at: s(p.at),
    first_at: s(p.first_at) || s(p.at),
    times: Number(p.times) || 1,
    told_at: s(p.told_at) || null,
  };
}

/** Новые сверху. */
export function sortJobs<T extends { at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.at.localeCompare(a.at));
}

/** Идёт ли ещё «режим отклика» в боте: человек дописывает к своей анкете. */
export function jobModeOn(row: Pick<JobRow, "at"> | null, now: Date): boolean {
  if (!row?.at) return false;
  const at = Date.parse(row.at);
  return Number.isFinite(at) && now.getTime() - at < JOB_MODE_HOURS * 3600_000;
}

/**
 * Человек пишет, что хочет работать в студии, а не заказывает работу.
 *
 * Только явные слова. «Хотим работать с вами» говорит клиент, «ищу
 * разработчика» — тоже клиент, «нужен сайт с вакансиями» — заказ: такие
 * фразы сюда не попадают и идут первичке, как раньше.
 */
const THING =
  "(?<![а-яёa-z])(сайт|бот|приложени|лендинг|магазин|портал|crm|платформ|sayt|ilova|do.?kon|website|web site|app(?![a-z])|store|shop|landing|stron[aęy]|aplikacj|sklep|застосун|додаток)";
const VERB =
  "(нуж[енноы]{1,3}|сдела[йт]|разработа|заказа|созда[тй]|сколько стоит|стоимость|цена|kerak|qancha|need|build|develop|cost|price|potrzebuj|zrobi|ile kosztuje|потрібен|потрібн|зробіть|скільки коштує)";
/** Заказ работы: «нужен сайт…», «sayt kerak» — в любом порядке слов. */
const ORDER = new RegExp(`${VERB}[^.!?\\n]{0,40}${THING}|${THING}[^.!?\\n]{0,30}${VERB}`, "i");

const JOB_PATTERNS: RegExp[] = [
  // русский
  /устро(ить|ю)ся|трудоустро/i,
  /(хочу|хотел[аи]? бы|хочется|готов[а]?|могу ли|можно ли|мечтаю)[^.!?\n]{0,30}работать (у вас|к вам|в ваш|в devuz|на вас)/i,
  /работать (у вас|в вашей (команде|студии|компании))/i,
  /(ищу|нужна|нужно|хочу найти) (работу|подработку|стажировку)/i,
  /(есть|имеются|открыты)( ли)?( у вас)?( сейчас)? (ваканси|работа для|места для)/i,
  /ваканси[яйию]/i,
  /(вы|вам)?[^.!?\n]{0,12}(набираете|нанимаете)|(вам|в команду) (нужны|нужен|требу[ею]тся)[^.!?\n]{0,20}(сотрудник|разработчик|программист|менеджер|дизайнер|стаж[её]р|верстальщик|тестировщик|маркетолог)/i,
  /возьм[иё]те[^.!?\n]{0,20}(на работу|в команду|на стажировку|стаж[её]ром)/i,
  /(хочу|можно|возьмите|прохожу|пройти)[^.!?\n]{0,20}стажировк/i,
  /(мо[её]|сво[её]|отправить|прислать|скинуть|выслать|рассмотрите)[^.!?\n]{0,20}резюме/i,
  // украинский
  /влаштуватися|шукаю роботу|працювати (у вас|у вашій)|вакансі[яїю]|стажуванн/i,
  // узбекский
  /ishga (kir|ol|joylash)|ish (kerak|bormi|qidir)|ishlamoqchiman|ishlashni xohlayman|vakansiya|bo.?sh ish o.?rin|rezyume|stajirovka|amaliyot o.?ta/i,
  /ишга (кир|ол)|иш (керак|борми)|вакансия/i,
  // английский
  /looking for (a )?(job|work|internship)|job (opening|offer|vacanc)|vacanc(y|ies)|are you hiring|(do you|you guys) hire|work (for|at) (you|your|devuz)|join your team|internship|apply for (a )?(job|position|role)|my (resume|cv)\b|open positions?/i,
  // польский
  /szukam pracy|praca u was|pracować (u|dla) was|u was pracować|rekrutujecie|zatrudniacie|oferty pracy|staż u was|moje cv/i,
  // китайский
  /想[^。！？\n]{0,10}(工作|应聘|求职|实习)|招聘|招人|职位/,
];

export function wantsJob(text: string): boolean {
  const value = text.replace(/\s+/g, " ").trim();
  if (value.length < 4 || value.length > 1500) return false;
  if (ORDER.test(value)) return false;
  return JOB_PATTERNS.some((re) => re.test(value));
}

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export const JOB_REPLY_HINT = "↩️ Ответьте на это сообщение — ответ уйдёт кандидату от бота студии.";

/** Карточка владельцу и руководителю. `listUrl` — блок откликов в панели. */
export function jobCard(row: JobRow, listUrl: string): string {
  const where = row.source === "bot" ? "написал боту" : "анкета с сайта";
  const again = row.times > 1 ? (row.source === "bot" ? " · дописал" : " · прислал снова") : "";
  return [
    `💼 <b>Хочет работать у нас</b> · ${where}${again}`,
    esc(row.name || "без имени"),
    `Контакт: ${esc(row.contact)}`,
    row.role ? `Направление: ${JOB_ROLE_RU[row.role]}` : null,
    row.about ? `«${esc(row.about.slice(0, 1800))}»` : null,
    row.link ? `Работы или резюме: ${esc(row.link)}` : null,
    `Все отклики: ${listUrl}`,
    row.chat ? "" : null,
    row.chat ? JOB_REPLY_HINT : null,
  ]
    .filter((s) => s !== null)
    .join("\n");
}

/** Короткая строка днём: человек дописал в боте к своему отклику. */
export function jobMoreCard(row: JobRow, text: string): string {
  return [
    `💼 <b>Кандидат дописал</b> · ${esc(row.name || "без имени")}${row.username ? ` (@${esc(row.username)})` : ""}`,
    `«${esc(text.replace(/\s+/g, " ").trim().slice(0, 900))}»`,
    "",
    JOB_REPLY_HINT,
  ].join("\n");
}
