/**
 * DevUz CallHelper — сценарий звонка, который задаёт колл-центр.
 *
 * Владелец, 25.11.2026: «Давай сделаем ИИ суфлёра для колл-центров, который
 * бы анализировал разговор и по заданным параметрам рекомендовал что говорить
 * и отрабатывал возражения», на план — «Делаем, название: DevUz CallHelper»,
 * и «это сервис которым будут пользоваться другие кц… по подписке».
 *
 * «Заданные параметры» — этот сценарий: продукт и цель звонка, этапы со
 * словами, по которым видно, что этап пройден, возражения со своими ответами,
 * обязательные фразы и запрещённые слова. Колл-центр пишет его сам в простой
 * форме (по строке на этап или возражение, части через «|»), код разбирает
 * её здесь без модели.
 *
 * Сценарий — данные клиента: в модель он уходит внутри тегов как данные, а
 * размеры ограничены (LIMITS), чтобы один запрос не стоил как сто.
 */

export type CallStage = {
  /** Как этап называется в списке: «Представиться». */
  name: string;
  /** Что сказать на этом этапе — подсказка, пока модель думает или молчит. */
  say: string;
  /** Слова оператора, по которым этап считается пройденным. */
  words: string[];
  /**
   * Этап «по ситуации» (тестовый прогон «Сияния Севера», 07.12.2026: «при
   * перезаписи мы тоже не будем спрашивать что беспокоит… и адрес мы там не
   * всегда говорим»): пройден — видно в итоге, не пройден — не ошибка и не
   * «звонок остановился здесь». В форме — четвёртым полем «по ситуации».
   */
  optional?: boolean;
};

export type CallObjection = {
  name: string;
  /** Слова клиента, по которым узнаём возражение (начало слова: «дорог» ловит «дорого»). */
  words: string[];
  /** Ответ колл-центра — показывается сразу, без модели. */
  answer: string;
};

export type CallScript = {
  product: string;
  goal: string;
  stages: CallStage[];
  objections: CallObjection[];
  /** Фразы, которые оператор обязан сказать за звонок. */
  must: string[];
  /** Слова, которых оператор говорить не должен. */
  banned: string[];
  /**
   * Режим (владелец, 29.11.2026): «Наш скрипт» — готовый сценарий ниши,
   * «Автоматический» — сценарий колл-центра, а чего в нём нет, берётся из
   * ниши, «Ручной» — только то, что написал колл-центр. Нет — «Автоматический»
   * без ниши: так работали сценарии до режимов. Разбор — modes.ts.
   */
  mode?: ScriptMode;
  /** Ключ готовой ниши (niches/index.ts). */
  niche?: string;
  /** Название компании колл-центра: подставляется в готовый сценарий. */
  company?: string;
  /**
   * Сайт компании колл-центра (только http/https). С него кабинет читает
   * факты о компании (site-facts.ts) и кладёт их в `about`.
   */
  site?: string;
  /**
   * Факты о компании: что знает суфлёр (цены, адрес, часы, врачи, условия).
   * Слова самого колл-центра: модель называет их, если клиент спросил, и в
   * любом режиме, «Ручном» тоже. Владелец, 02.12.2026: «Всю информацию для
   * разговора можно добавить с сайта клиента».
   */
  about?: string[];
};

export type ScriptMode = "ours" | "auto" | "manual";
export const SCRIPT_MODES: readonly ScriptMode[] = ["ours", "auto", "manual"];
const modeOf = (raw: unknown): ScriptMode | undefined => (SCRIPT_MODES.includes(raw as ScriptMode) ? (raw as ScriptMode) : undefined);
const nicheKeyOf = (raw: unknown): string | undefined => {
  const key = String(raw ?? "").trim().toLowerCase();
  return /^[a-z][a-z0-9_]{1,40}$/.test(key) ? key : undefined;
};

export const LIMITS = {
  text: 400,
  answer: 600,
  stages: 12,
  objections: 20,
  words: 15,
  must: 8,
  banned: 40,
  word: 40,
  site: 200,
  about: 40,
  fact: 200,
} as const;

/**
 * Файл сценария, который колл-центр загружает в «Сценариях» (script-import.ts):
 * Word, Excel, PDF или текст, не больше 2 МБ.
 */
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const IMPORT_ACCEPT = ".docx,.xlsx,.pdf,.txt,.doc,.xls";

/** Адрес сайта компании: только http/https, без логина в адресе, не длиннее LIMITS.site. Иначе пусто. */
export function siteOf(raw: unknown): string {
  let text = String(raw ?? "").trim();
  if (!text || text.length > LIMITS.site) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`;
  try {
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    if (url.username || url.password || !url.hostname.includes(".")) return "";
    return url.href.slice(0, LIMITS.site);
  } catch {
    return "";
  }
}

/** Факты о компании: строки без пустых и повторов, каждая не длиннее LIMITS.fact. */
export function aboutOf(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : String(raw ?? "").split(/\r?\n/);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const fact = clip(String(item ?? "").replace(/^\s*[-*•]\s*/, ""), LIMITS.fact);
    const key = fact.toLowerCase().replace(/ё/g, "е");
    if (fact.length < 3 || seen.has(key)) continue;
    seen.add(key);
    out.push(fact);
    if (out.length >= LIMITS.about) break;
  }
  return out;
}

const clip = (value: unknown, max: number): string =>
  String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Слова через запятую: без пустых, без повторов, не длиннее LIMITS.word. */
export function splitWords(raw: unknown, max: number = LIMITS.words): string[] {
  const list = Array.isArray(raw) ? raw : String(raw ?? "").split(/[,;]/);
  const out: string[] = [];
  for (const item of list) {
    const word = clip(item, LIMITS.word).toLowerCase();
    if (word.length >= 2 && !out.includes(word)) out.push(word);
    if (out.length >= max) break;
  }
  return out;
}

/** Сценарий из чего угодно (тело запроса, память браузера): лишнее отброшено, длинное обрезано. */
/** Пометка этапа «по ситуации»: true из базы или слово в четвёртом поле формы. */
export function optionalOf(value: unknown): boolean {
  if (value === true) return true;
  return typeof value === "string" && /^\s*(?:по ситуации|необязательн|не всегда|optional|\?)/i.test(value);
}

export function cleanScript(raw: unknown): CallScript {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const arr = (value: unknown): Record<string, unknown>[] =>
    Array.isArray(value) ? value.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : [];
  return {
    product: clip(src.product, LIMITS.text),
    goal: clip(src.goal, LIMITS.text),
    stages: arr(src.stages)
      .map((s) => ({ name: clip(s.name, 80), say: clip(s.say, LIMITS.text), words: splitWords(s.words), ...(optionalOf(s.optional) ? { optional: true } : {}) }))
      .filter((s) => s.name)
      .slice(0, LIMITS.stages),
    objections: arr(src.objections)
      .map((o) => ({ name: clip(o.name, 80), words: splitWords(o.words), answer: clip(o.answer, LIMITS.answer) }))
      .filter((o) => o.name && o.words.length && o.answer)
      .slice(0, LIMITS.objections),
    must: (Array.isArray(src.must) ? src.must : []).map((m) => clip(m, LIMITS.text)).filter(Boolean).slice(0, LIMITS.must),
    banned: splitWords(src.banned, LIMITS.banned),
    ...(modeOf(src.mode) ? { mode: modeOf(src.mode) } : {}),
    ...(nicheKeyOf(src.niche) ? { niche: nicheKeyOf(src.niche) } : {}),
    ...(clip(src.company, 80) ? { company: clip(src.company, 80) } : {}),
    ...(siteOf(src.site) ? { site: siteOf(src.site) } : {}),
    ...(aboutOf(src.about).length ? { about: aboutOf(src.about) } : {}),
  };
}

/** Что в сценарии не так — показывается над формой. Пустой список — можно звонить. */
export function scriptProblems(script: CallScript, nicheKnown: (key: string) => boolean = () => false): string[] {
  const out: string[] = [];
  const niche = !!script.niche && nicheKnown(script.niche);
  if (script.niche && !niche) out.push("niche");
  if (script.site !== undefined && !siteOf(script.site)) out.push("site");
  if ((script.about?.length ?? 0) > LIMITS.about || script.about?.some((f) => f.length > LIMITS.fact)) out.push("about");
  // «Наш скрипт» — весь сценарий из ниши; «Автоматический» с нишей добирает из неё пустое.
  if (script.mode === "ours") {
    if (!niche) out.push("niche");
    return [...new Set(out)];
  }
  if (niche && script.mode !== "manual") {
    if (script.stages.some((s) => !s.words.length)) out.push("stageWords");
    return out;
  }
  if (!script.product) out.push("product");
  if (!script.goal) out.push("goal");
  if (!script.stages.length) out.push("stages");
  if (script.stages.some((s) => !s.words.length)) out.push("stageWords");
  return out;
}

/** Форма сценария — простые текстовые поля: так его пишет любой руководитель колл-центра. */
export type ScriptForm = {
  product: string;
  goal: string;
  /** «Название | что сказать | слова через запятую» — по строке на этап. */
  stages: string;
  /** «Название | слова через запятую | ответ» — по строке на возражение. */
  objections: string;
  /** По фразе на строку. */
  must: string;
  /** Через запятую. */
  banned: string;
  /** ours | auto | manual; пусто — auto. */
  mode?: string;
  niche?: string;
  company?: string;
  /** Адрес сайта компании. */
  site?: string;
  /** Факты о компании — по строке на факт. */
  about?: string;
};

const parts = (line: string): string[] => line.split("|").map((p) => p.trim());

export function scriptFromForm(form: Partial<ScriptForm>): CallScript {
  const lines = (text: unknown) => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Неверный адрес сайта не теряем молча: scriptProblems покажет «site».
  const rawSite = String(form.site ?? "").trim();
  const badSite = rawSite && !siteOf(rawSite) ? { site: rawSite.slice(0, LIMITS.site) } : {};
  return { ...cleanScript({
    product: form.product,
    goal: form.goal,
    stages: lines(form.stages).map((line) => {
      const [name = "", say = "", words = "", optional = ""] = parts(line);
      return { name, say, words, optional };
    }),
    objections: lines(form.objections).map((line) => {
      const [name = "", words = "", ...answer] = parts(line);
      return { name, words, answer: answer.join(" | ") };
    }),
    must: lines(form.must),
    banned: form.banned,
    mode: form.mode,
    niche: form.niche,
    company: form.company,
    site: form.site,
    about: form.about,
  }), ...badSite };
}

export function formFromScript(script: CallScript): ScriptForm {
  return {
    product: script.product,
    goal: script.goal,
    stages: script.stages.map((s) => [s.name, s.say, s.words.join(", "), ...(s.optional ? ["по ситуации"] : [])].join(" | ")).join("\n"),
    objections: script.objections.map((o) => [o.name, o.words.join(", "), o.answer].join(" | ")).join("\n"),
    must: script.must.join("\n"),
    banned: script.banned.join(", "),
    mode: script.mode ?? "auto",
    niche: script.niche ?? "",
    company: script.company ?? "",
    site: script.site ?? "",
    about: (script.about ?? []).join("\n"),
  };
}

/**
 * Пример — звонок лидогенерации для стоматологии: с этого начинает каждый,
 * кто открыл раздел впервые. Цен и обещаний в нём нет: их пишет заказчик.
 */
export const EXAMPLE_SCRIPT: CallScript = cleanScript({
  product: "Имплантация зубов в клинике заказчика, бесплатная консультация и снимок",
  goal: "Записать человека на бесплатную консультацию: день и время",
  stages: [
    {
      name: "Представиться",
      say: "Здравствуйте! Меня зовут Анна, клиника «Улыбка». Предупреждаю: разговор записывается. Вы оставляли заявку на консультацию по имплантации, удобно говорить?",
      words: "меня зовут, клиника, записывается",
    },
    {
      name: "Узнать задачу",
      say: "Подскажите, какой зуб беспокоит и как давно его нет?",
      words: "беспокоит, давно, какой зуб, сколько зубов",
    },
    {
      name: "Рассказать о консультации",
      say: "На консультации врач посмотрит снимок и скажет, подходит ли имплантация и сколько это будет стоить именно у вас. Это бесплатно.",
      words: "консультац, снимок, бесплатно",
    },
    {
      name: "Записать",
      say: "Когда вам удобнее: завтра вечером или в субботу утром?",
      words: "удобнее, завтра, суббот, запишу, записала, записал",
    },
  ],
  objections: [
    {
      name: "Дорого",
      words: "дорого, дороговато, денег нет, не потяну",
      answer: "Понимаю. Поэтому и предлагаем сначала бесплатную консультацию: врач посчитает точную сумму, а по оплате есть рассрочка. Когда удобно подойти?",
    },
    {
      name: "Подумаю",
      words: "подумаю, подумать, не сейчас",
      answer: "Конечно, решение серьёзное. Давайте я запишу вас на консультацию: вы ничего не теряете, а будет что обдумать по делу. Удобно в субботу?",
    },
  ],
  must: ["разговор записывается"],
  banned: "гарантируем, без боли, бесплатная имплантация, дешевле всех",
});
