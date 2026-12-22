/**
 * Демо-кабинет CallHelper для презентаций (владелец, 01.12.2026: «Сделай демо
 * аккаунт для презентаций : логин : demo Password : demo»).
 *
 * Вход demo / demo включает кабинет на вымышленных данных прямо в браузере:
 * запросы кабинета отвечает этот файл, на сервер они не уходят. Поэтому
 * открытый всем пароль не даёт ни ключа, ни звонков, ни трат на
 * распознавание и модель, а в базе и статистике владельца демо нет. Всё, что
 * меняет данные, отвечает «это демо». Флаг живёт до «Выйти» или закрытия
 * вкладки (sessionStorage).
 */

export const DEMO_LOGIN = "demo";
export const DEMO_PASSWORD = "demo";
const FLAG = "ch-demo";

let on: boolean | null = null;

export function isDemo(): boolean {
  if (on === null) {
    try {
      on = typeof window !== "undefined" && window.sessionStorage.getItem(FLAG) === "1";
    } catch {
      on = false;
    }
  }
  return on;
}

export function setDemo(value: boolean): void {
  on = value;
  try {
    if (value) window.sessionStorage.setItem(FLAG, "1");
    else window.sessionStorage.removeItem(FLAG);
  } catch {
    // Память вкладки закрыта: демо живёт до перезагрузки.
  }
}

export const isDemoLogin = (login: string, password: string): boolean =>
  login.trim().toLowerCase() === DEMO_LOGIN && password === DEMO_PASSWORD;

const DAY = 86_400_000;
const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
const isoDay = (msAgo: number) => new Date(Date.now() - msAgo).toISOString().slice(0, 10);

const sum = (o: Record<string, unknown> = {}) => ({
  seconds: 140,
  lines: 12,
  stages: [
    { name: "Приветствие", done: true },
    { name: "Выяснить задачу", done: true },
    { name: "Понять, что важно", done: true },
    { name: "Объяснить пользу консультации", done: true },
    { name: "Записать на время", done: true },
  ],
  stagesDone: 5,
  objections: ["Дорого"],
  banned: [],
  missingMust: [],
  recordNotice: true,
  ...o,
});

function byDay() {
  const out: { day: string; calls: number; seconds: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const calls = Math.max(6, Math.round(22 + 14 * Math.sin(i / 3) - (i % 7 === 0 ? 10 : 0)));
    out.push({ day: isoDay(i * DAY), calls, seconds: calls * 150 });
  }
  return out;
}

function stats(days: number) {
  const k = days / 30;
  const n = (v: number) => Math.round(v * k);
  return {
    stats: {
      days,
      calls: n(812),
      seconds: n(812 * 150),
      avgSeconds: 150,
      withSummary: n(790),
      stagesRate: 78,
      recordRate: 91,
      bannedCalls: n(23),
      mustMissedCalls: n(41),
      score: 81,
      byDay: byDay().slice(-days),
      prev: { calls: n(701), seconds: n(701 * 140), score: 77 },
      operators: [
        { name: "Анна Смирнова", calls: n(241), seconds: n(241 * 160), avgSeconds: 160, stagesRate: 86, recordRate: 99, bannedCalls: 1, objections: [{ label: "Дорого", count: n(54) }, { label: "Подумаю", count: n(31) }], errors: [{ kind: "stage", label: "Записать на время", count: n(22) }], score: 90 },
        { name: "Игорь Ветров", calls: n(198), seconds: n(198 * 130), avgSeconds: 130, stagesRate: 71, recordRate: 78, bannedCalls: n(14), objections: [{ label: "Дорого", count: n(40) }], errors: [{ kind: "record", label: "Не предупредил о записи разговора", count: n(43) }, { kind: "banned", label: "гарантируем", count: n(14) }, { kind: "stage", label: "Объяснить пользу консультации", count: n(30) }], score: 63 },
        { name: "Мария Ким", calls: n(177), seconds: n(177 * 155), avgSeconds: 155, stagesRate: 80, recordRate: 95, bannedCalls: 3, objections: [{ label: "Посоветуюсь с мужем", count: n(28) }], errors: [{ kind: "must", label: "консультац", count: n(12) }], score: 82 },
      ],
      objections: [
        { label: "Дорого", count: n(164) },
        { label: "Подумаю", count: n(98) },
        { label: "Посоветуюсь с мужем или женой", count: n(61) },
        { label: "Сравниваю клиники", count: n(44) },
        { label: "Больно, боюсь", count: n(37) },
      ],
      errors: [
        { kind: "record", label: "Не предупредил о записи разговора", count: n(71) },
        { kind: "stage", label: "Записать на время", count: n(64) },
        { kind: "banned", label: "гарантируем", count: n(18) },
        { kind: "must", label: "консультац", count: n(15) },
      ],
      stuck: [
        { label: "Записать на время", count: n(64) },
        { label: "Объяснить пользу консультации", count: n(38) },
        { label: "Понять, что важно", count: n(12) },
      ],
    },
    locked: false,
    balance: { plan: "work", operators: 5, paid_until: new Date(Date.now() + 40 * DAY).toISOString(), access: "ok", minutes_included: 12500, minutes_used: 9870, minutes_left: 2630, hours_left: null, minutes_tariff: 12500, minutes_packs: 0, price_rub: 49500, wow: { name: "WOW", after: 5000, used: 3720, left: 1280, open: false } },
  };
}

const call = (at: string, operator: string, seconds: number, score: number, goal: boolean, stoppedAt: string | null, objections: string[], flags: string[]) => ({ at, operator, seconds, score, goal, stoppedAt, objections, flags });

function dayStats(day: string) {
  const op = (name: string, calls: number, avg: number, score: number, goal: number, dropped: number, recordRate: number, extra: Record<string, unknown>) => ({
    name,
    calls,
    seconds: calls * avg,
    avgSeconds: avg,
    score,
    goal,
    dropped,
    goalRate: Math.round((goal / calls) * 100),
    recordRate,
    dropAt: [],
    errors: [],
    objections: [],
    best: call(ago(5), name, 240, 100, true, null, ["Дорого"], []),
    worst: call(ago(3), name, 60, 58, false, "Понять, что важно", [], []),
    advice: [],
    strengths: [],
    ...extra,
  });
  const hours = Array.from({ length: 24 }, (_, h) => {
    const calls = h >= 9 && h <= 19 ? Math.round(3 + 3 * Math.sin(h)) : 0;
    return { hour: h, calls, goal: Math.floor(calls / 2) };
  });
  return {
    locked: false,
    day: {
      day,
      calls: 25,
      seconds: 25 * 148,
      avgSeconds: 148,
      withSummary: 25,
      score: 78,
      goal: 10,
      dropped: 13,
      goalRate: 43,
      recordRate: 84,
      bannedCalls: 2,
      funnel: [
        { label: "Приветствие", count: 25 },
        { label: "Выяснить задачу", count: 22 },
        { label: "Понять, что важно", count: 19 },
        { label: "Объяснить пользу консультации", count: 14 },
        { label: "Записать на время", count: 10 },
      ],
      byHour: hours,
      objections: [
        { label: "Дорого", count: 9, goal: 3 },
        { label: "Подумаю", count: 6, goal: 2 },
        { label: "Посоветуюсь с мужем", count: 3, goal: 2 },
      ],
      errors: [],
      operators: [
        op("Анна Смирнова", 14, 170, 91, 8, 5, 100, {
          dropAt: [{ label: "Записать на время", count: 3 }],
          objections: [{ label: "Дорого", count: 4, goal: 3 }],
          strengths: ["Этап «Записать на время»: 85% при 61% у команды", "Каждый звонок с предупреждением о записи"],
        }),
        op("Игорь Ветров", 11, 120, 61, 2, 8, 64, {
          dropAt: [{ label: "Объяснить пользу консультации", count: 5 }],
          errors: [{ kind: "record", label: "Не предупредил о записи разговора", count: 4 }],
          objections: [{ label: "Дорого", count: 5, goal: 0 }, { label: "Подумаю", count: 3, goal: 1 }],
          worst: call(ago(2), "Игорь Ветров", 45, 25, false, "Выяснить задачу", ["Дорого"], ["не предупредил о записи", "запрещённое: гарантируем"]),
          advice: [
            "Начинайте каждый звонок с фразы «разговор записывается»: за день пропущено 4 раза.",
            "Чаще всего звонок останавливается на этапе «Объяснить пользу консультации» (5 раз): читайте подсказку этапа до конца и задавайте вопрос с выбором из двух вариантов.",
            "На возражение «Дорого» записались 0 из 5: держитесь готового ответа из суфлёра и заканчивайте его вопросом.",
          ],
        }),
      ],
      list: [
        call(ago(2), "Игорь Ветров", 45, 25, false, "Выяснить задачу", ["Дорого"], ["не предупредил о записи"]),
        call(ago(3), "Анна Смирнова", 240, 100, true, null, ["Дорого"], []),
        call(ago(4), "Мария Ким", 190, 88, true, null, ["Посоветуюсь с мужем"], []),
      ],
    },
  };
}

/** Факты о вымышленной клинике: «Прочитать с сайта» в демо отдаёт их, на сервер не ходит. */
export const DEMO_ABOUT = [
  "Консультация хирурга и снимок бесплатно",
  "Имплант под ключ от 45 000 ₽, рассрочка без переплаты",
  "Адрес: ул. Садовая, 12, вход со двора",
  "Работаем ежедневно с 9 до 21",
  "Хирург-имплантолог Ольга Петрова, стаж 15 лет",
];

const FORM = {
  product: "Имплантация зубов",
  goal: "Записать на консультацию хирурга",
  stages: "",
  objections: "",
  must: "",
  banned: "",
  mode: "ours",
  niche: "implants",
  company: "Клиника «Улыбка»",
  site: "https://ulybka-demo.example",
  about: DEMO_ABOUT.join("\n"),
};

const findings = {
  locked: false,
  days: 90,
  findings: [
    {
      objection: "Дорого",
      calls: 164,
      booked: 61,
      scriptAnswer: "Понимаю, сумма важная. Точную стоимость назовёт врач после осмотра, консультация бесплатная. Вам удобнее завтра или в субботу?",
      operators: [
        { name: "Анна Смирнова", calls: 54, booked: 31 },
        { name: "Мария Ким", calls: 40, booked: 17 },
        { name: "Игорь Ветров", calls: 40, booked: 6 },
      ],
      replies: [
        { id: "d1", text: "Согласна, имплантация недешёвая, поэтому сначала бесплатно посмотрим снимок и посчитаем ровно ваш случай, без лишнего. Удобнее во вторник утром или в четверг вечером?", operator: "Анна Смирнова", booked: true, stage: "Записать на время", at: ago(20) },
        { id: "d2", text: "Многие так говорят, пока не узнают, что платить можно частями. Врач на консультации распишет оба варианта. Записать вас на субботу?", operator: "Мария Ким", booked: true, stage: "Объяснить пользу консультации", at: ago(30) },
      ],
    },
    {
      objection: "Подумаю",
      calls: 98,
      booked: 29,
      scriptAnswer: "Конечно, решение серьёзное. Давайте я придержу для вас время у хирурга, а если передумаете, просто отмените. На какой день поставить?",
      operators: [
        { name: "Анна Смирнова", calls: 31, booked: 14 },
        { name: "Игорь Ветров", calls: 30, booked: 4 },
      ],
      replies: [
        { id: "d3", text: "Правильно, без спешки. Что для вас сейчас главное: цена, сроки или сама процедура? Отвечу, а время у врача придержу до завтра.", operator: "Анна Смирнова", booked: true, stage: "Понять, что важно", at: ago(50) },
      ],
    },
  ],
};

/** «Загрузить из файла» в демо: как будто разобрали скрипт клиники из Word. */
export const DEMO_IMPORT = {
  form: {
    product: "Имплантация зубов в клинике «Улыбка», консультация и снимок бесплатно",
    goal: "Записать на бесплатную консультацию к хирургу",
    stages: [
      "Приветствие | Здравствуйте! Клиника «Улыбка», меня зовут Анна. Разговор записывается. Вы оставляли заявку на консультацию? | клиника, меня зовут, записывается",
      "Узнать задачу | Подскажите, какие зубы беспокоят и как давно? | беспокоят, как давно",
      "Записать | Когда удобнее подойти: в будни вечером или в субботу? | удобнее, суббот",
    ].join("\n"),
    objections: [
      "Дорого | дорого, денег нет | Понимаю. Точную сумму врач скажет на бесплатной консультации, по оплате есть рассрочка. Записать вас на субботу?",
      "Подумаю | подумаю, посоветуюсь | Конечно. Давайте я придержу время у хирурга, если передумаете, просто отмените. Какой день удобен?",
    ].join("\n"),
    must: "Разговор записывается",
    banned: "гарантируем, без боли",
  },
  found: { stages: 3, objections: 2, must: 1, banned: 2 },
  dropped: ["Возражение «Боюсь боли»: ответа в файле не нашли"],
};

/** Ответ на GET кабинета в демо; `null` — запрос меняет данные, в демо нельзя. */
export function demoReply(method: string, rawPath: string): Record<string, unknown> | null {
  const url = new URL(rawPath, "https://demo.local");
  const path = url.pathname.replace(/^\/api\/callhelper\/v1/, "");
  if (method === "DELETE" && path === "/api/callhelper/login") {
    setDemo(false);
    return {};
  }
  // Чтение сайта ничего не сохраняет: в демо — факты вымышленной клиники, без сервера.
  if (method === "POST" && path === "/scripts/site") return { site: "https://ulybka-demo.example/", about: [...DEMO_ABOUT] };
  // Сценарий из файла тоже ничего не сохраняет: в демо — разобранный скрипт вымышленной клиники.
  if (method === "POST" && path === "/scripts/import") return { ...DEMO_IMPORT, form: { ...DEMO_IMPORT.form }, dropped: [...DEMO_IMPORT.dropped] };
  if (method !== "GET") return null;
  const paidUntil = new Date(Date.now() + 40 * DAY).toISOString();
  switch (path) {
    case "/me":
      return { org: { name: "Клиника «Улыбка»", plan: "work", operators: 5, paid_until: paidUntil }, login: DEMO_LOGIN, via: "session", role: "owner", limits: { scripts: 20 }, access: { ok: true } };
    case "/scripts":
      return { scripts: [{ id: "s1", name: "Имплантация: запись на консультацию", form: FORM }] };
    case "/calls":
      return {
        calls: [
          { id: "c1", operator: "Игорь Ветров", external_id: "deal:1842", started_at: ago(1), ended_at: ago(0.95), seconds: 182, summary: sum({ recordNotice: false, banned: ["гарантируем"], stagesDone: 2, stages: sum().stages.map((x, i) => ({ ...x, done: i < 2 })) }) },
          { id: "c2", operator: "Анна Смирнова", external_id: "1701853.4471", started_at: ago(2), ended_at: ago(1.93), seconds: 240, summary: sum() },
          { id: "c3", operator: "Мария Ким", started_at: ago(3), ended_at: ago(2.95), seconds: 190, summary: sum({ objections: ["Посоветуюсь с мужем"] }) },
        ],
      };
    case "/crm":
      return { crm: { url: "https://ulybka-demo.bitrix24.ru/rest/1/demo/", mode: "bitrix24", last: { at: ago(0.95), status: 200, ok: true } } };
    case "/recording":
      return { on: true, target: "devuz", days: 90, devuz_accepted: true, devuz_ready: true, cloud: true, link: null };
    case "/recordings":
      return { recordings: [] };
    case "/account":
      return { account: { login: DEMO_LOGIN, company: "Клиника «Улыбка»", inn: null, phone: null, owner_name: "Ольга", key_hint: "demo", via: "session" } };
    case "/templates":
      return { groups: { med: "Медицина и красота" }, templates: [{ key: "implants", name: "Стоматология: имплантация", group: "med", why: "" }] };
    case "/templates/implants":
      return { form: FORM, template: { name: "Стоматология: имплантация" } };
    case "/scripts/example":
      return { form: FORM };
    case "/billing":
      return { on: true, plan: "work", operators: 5, paid_until: paidUntil, tariffs: [{ key: "start", name: "Старт", rub: 4900, minutes: 1000 }, { key: "work", name: "Рабочий", rub: 9900, minutes: 2500 }], months: [1, 3, 6, 12], packs: [{ key: "p500", minutes: 500, rub: 1490 }, { key: "p1000", minutes: 1000, rub: 2950 }, { key: "p3000", minutes: 3000, rub: 8790 }], packs_allowed: true, party: "person", methods: ["sbp", "crypto"] };
    case "/payments":
      return { payments: [{ id: "p1", created_at: ago(24 * 20), plan: "work", operators: 5, months: 1, amount_rub: 49500, status: "paid", paid_until: paidUntil }] };
    case "/stats":
      return stats(Math.min(90, Math.max(7, Number(url.searchParams.get("days")) || 30)));
    case "/stats/day":
      return dayStats(url.searchParams.get("date") || isoDay(0));
    case "/findings":
      return findings;
    case "/users":
      return {
        owner: { email: DEMO_LOGIN },
        max: 50,
        users: [
          { id: "u1", name: "Светлана Орлова", email: "smena@ulybka-demo.example", role: "supervisor", active: true, temp_password: false, created_at: ago(24 * 30), last_login_at: ago(2) },
          { id: "u2", name: "Дмитрий Лебедев", email: "kachestvo@ulybka-demo.example", role: "qa", active: true, temp_password: true, created_at: ago(24 * 3), last_login_at: null },
        ],
      };
    case "/operators":
      return {
        operators: [
          { id: "o1", name: "Анна Смирнова", key_hint: "a1Fq", active: true, on_call: true, last_call_at: ago(0.1) },
          { id: "o2", name: "Игорь Ветров", key_hint: "k9Pz", active: true, on_call: false, last_call_at: ago(1) },
          { id: "o3", name: "Мария Ким", key_hint: "m3Xd", active: true, on_call: true, last_call_at: ago(0.05) },
        ],
      };
    default:
      return {};
  }
}
