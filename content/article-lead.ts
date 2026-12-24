import type { Locale } from "@/lib/i18n";

/**
 * Заявка внутри статьи и кнопки внизу экрана на телефоне
 * (components/article/lead.tsx) — разборы, статьи о маркетинге, а с
 * 24.12.2026 — страницы услуг и кейсы на всех шести языках.
 *
 * Предложение то же, что на главной: бесплатный макет, {hours} — срок из
 * PROTOTYPE_HOURS. Цен здесь нет: они стоят в самой статье.
 */
export type ArticleLeadCopy = {
  title: string;
  text: string;
  contact: string;
  send: string;
  sending: string;
  sent: string;
  failed: string;
  terms: string;
  termsLink: string;
  self: string;
  barMain: string;
  barChat: string;
};

/** site — бесплатный макет сайта, task — приложение, бот, ИИ, интеграция: сайта там нет, tender — закупки. */
export type ArticleLeadKind = "site" | "task" | "tender";

export type ArticleLeadPage = "article" | "service" | "case";

const SITE_SERVICES = new Set(["web-development", "online-store", "landing-page", "corporate-website"]);

/** Что предлагает заявка на странице услуги. */
export function serviceLeadKind(slug: string): ArticleLeadKind {
  if (slug === "it-tenders") return "tender";
  return SITE_SERVICES.has(slug) ? "site" : "task";
}

const TOPIC: Record<ArticleLeadKind, string> = { site: "Бесплатный макет", task: "Обсудить задачу", tender: "Тендер" };
const WHERE: Record<ArticleLeadPage, string> = {
  article: "заявка из статьи",
  service: "заявка со страницы услуги",
  case: "хочет сайт как в кейсе",
};

/** Текст заявки для менеджера — по-русски на любом языке страницы. */
export function leadMessage(kind: ArticleLeadKind, page: ArticleLeadPage, name: string): string {
  return `${TOPIC[kind]}: ${WHERE[page]} «${name}».`;
}

const site: Record<Locale, ArticleLeadCopy> = {
  ru: {
    title: "Покажем, как будет выглядеть ваш сайт",
    text: "Бесплатный макет за {hours} часов, с вашими услугами и ценами. Без предоплаты.",
    contact: "Телефон или @ник в Telegram",
    send: "Получить макет",
    sending: "Отправляем…",
    sent: "Заявка у менеджера. Он напишет вам в течение рабочего дня.",
    failed: "Не отправилось. Напишите нам в Telegram:",
    terms: "Макет показываем на",
    termsLink: "условиях макета",
    self: "Собрать макет самому за 2 минуты",
    barMain: "Бесплатный макет",
    barChat: "Чат",
  },
  uz: {
    title: "Saytingiz qanday ko‘rinishini ko‘rsatamiz",
    text: "{hours} soatda bepul maket, sizning xizmatlaringiz va narxlaringiz bilan. Oldindan to‘lovsiz.",
    contact: "Telefon yoki Telegramdagi @nik",
    send: "Maketni olish",
    sending: "Yuborilmoqda…",
    sent: "Ariza menejerda. U ish kuni davomida sizga yozadi.",
    failed: "Yuborilmadi. Bizga Telegramda yozing:",
    terms: "Maketni",
    termsLink: "maket shartlari asosida ko‘rsatamiz",
    self: "Maketni 2 daqiqada o‘zingiz yig‘ing",
    barMain: "Bepul maket",
    barChat: "Chat",
  },
  en: {
    title: "See what your website would look like",
    text: "A free mockup in {hours} hours, with your services and prices. No prepayment.",
    contact: "Phone or Telegram @username",
    send: "Get a mockup",
    sending: "Sending…",
    sent: "Your request is with a manager. They will message you within a working day.",
    failed: "It didn't go through. Message us on Telegram:",
    terms: "We show mockups under our",
    termsLink: "mock-up terms",
    self: "Build a mockup yourself in 2 minutes",
    barMain: "Free mockup",
    barChat: "Chat",
  },
  pl: {
    title: "Pokażemy, jak będzie wyglądać Twoja strona",
    text: "Bezpłatna makieta w {hours} godzin, z Twoimi usługami i cenami. Bez przedpłaty.",
    contact: "Telefon albo @nick na Telegramie",
    send: "Odbierz makietę",
    sending: "Wysyłamy…",
    sent: "Zgłoszenie jest u menedżera. Napisze do Ciebie w ciągu dnia roboczego.",
    failed: "Nie udało się wysłać. Napisz do nas na Telegramie:",
    terms: "Makietę pokazujemy na",
    termsLink: "warunkach makiety",
    self: "Złóż makietę samodzielnie w 2 minuty",
    barMain: "Darmowa makieta",
    barChat: "Czat",
  },
  uk: {
    title: "Покажемо, як виглядатиме ваш сайт",
    text: "Безкоштовний макет за {hours} годин, з вашими послугами й цінами. Без передоплати.",
    contact: "Телефон або @нік у Telegram",
    send: "Отримати макет",
    sending: "Надсилаємо…",
    sent: "Заявка в менеджера. Він напише вам протягом робочого дня.",
    failed: "Не надіслалося. Напишіть нам у Telegram:",
    terms: "Макет показуємо на",
    termsLink: "умовах макета",
    self: "Зібрати макет самостійно за 2 хвилини",
    barMain: "Безкоштовний макет",
    barChat: "Чат",
  },
  zh: {
    title: "先看看您的网站会是什么样子",
    text: "{hours} 小时内免费提供样稿，包含您的服务和价格。无需预付款。",
    contact: "电话或 Telegram @用户名",
    send: "获取样稿",
    sending: "正在发送…",
    sent: "经理已收到您的申请，将在一个工作日内联系您。",
    failed: "发送失败，请通过 Telegram 联系我们：",
    terms: "样稿展示适用",
    termsLink: "样稿条款",
    self: "2 分钟自己生成样稿",
    barMain: "免费样稿",
    barChat: "聊天",
  },
};

const tender: Record<Locale, Partial<ArticleLeadCopy>> = {
  ru: {
    title: "Готовите закупку или уже выиграли тендер?",
    text: "Оставьте контакт: посмотрим задачу и скажем, что нужно в ТЗ и сколько стоит работа.",
    send: "Обсудить тендер",
    barMain: "Обсудить тендер",
  },
  uz: {
    title: "Xaridga tayyorlanyapsizmi yoki tenderni yutdingizmi?",
    text: "Kontaktingizni qoldiring: vazifani ko‘rib chiqamiz, texnik topshiriqda nima kerakligini va ish narxini aytamiz.",
    send: "Tenderni muhokama qilish",
    barMain: "Tender haqida",
  },
  en: {
    title: "Preparing a procurement or already won a tender?",
    text: "Leave a contact: we will look at the task and tell you what the spec needs and what the work costs.",
    send: "Discuss a tender",
    barMain: "Discuss a tender",
  },
  pl: {
    title: "Przygotowujesz zamówienie albo już wygrałeś przetarg?",
    text: "Zostaw kontakt: przejrzymy zadanie i powiemy, czego potrzebuje specyfikacja i ile kosztuje praca.",
    send: "Omów przetarg",
    barMain: "Omów przetarg",
  },
  uk: {
    title: "Готуєте закупівлю чи вже виграли тендер?",
    text: "Залиште контакт: подивимося задачу й скажемо, що потрібно в ТЗ і скільки коштує робота.",
    send: "Обговорити тендер",
    barMain: "Обговорити тендер",
  },
  zh: {
    title: "正在准备采购，或已经中标？",
    text: "留下联系方式：我们会看您的任务，告诉您技术规格书需要什么以及费用。",
    send: "咨询招标",
    barMain: "咨询招标",
  },
};

const task: Record<Locale, Partial<ArticleLeadCopy>> = {
  ru: {
    title: "Расскажите, что нужно сделать",
    text: "Оставьте контакт: разберём задачу, назовём цену и срок.",
    send: "Обсудить задачу",
    barMain: "Обсудить задачу",
  },
  uz: {
    title: "Nima qilish kerakligini ayting",
    text: "Kontaktingizni qoldiring: vazifani ko‘rib chiqamiz, narxi va muddatini aytamiz.",
    send: "Vazifani muhokama qilish",
    barMain: "Vazifa haqida",
  },
  en: {
    title: "Tell us what you need built",
    text: "Leave a contact: we will look at the task and name the price and the timeline.",
    send: "Discuss the task",
    barMain: "Discuss the task",
  },
  pl: {
    title: "Powiedz, co trzeba zrobić",
    text: "Zostaw kontakt: przejrzymy zadanie, podamy cenę i termin.",
    send: "Omów zadanie",
    barMain: "Omów zadanie",
  },
  uk: {
    title: "Розкажіть, що потрібно зробити",
    text: "Залиште контакт: розберемо задачу, назвемо ціну й термін.",
    send: "Обговорити задачу",
    barMain: "Обговорити задачу",
  },
  zh: {
    title: "告诉我们您需要做什么",
    text: "留下联系方式：我们会分析任务，并告知价格和周期。",
    send: "讨论任务",
    barMain: "讨论任务",
  },
};

export function articleLeadCopy(locale: Locale, kind: ArticleLeadKind): ArticleLeadCopy {
  return { ...site[locale], ...(kind === "tender" ? tender[locale] : kind === "task" ? task[locale] : {}) };
}
