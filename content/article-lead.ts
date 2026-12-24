import type { RazborReadLocale } from "@/lib/razbor/model";

/**
 * Заявка внутри статьи и кнопки внизу экрана на телефоне
 * (components/article/lead.tsx) — разборы и статьи о маркетинге.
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
  /** Первая строка заявки для менеджера, {article} — заголовок статьи. */
  message: string;
  barMain: string;
  barChat: string;
};

export type ArticleLeadKind = "site" | "tender";

const site: Record<RazborReadLocale, ArticleLeadCopy> = {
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
    message: "Бесплатный макет: заявка из статьи «{article}».",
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
    message: "Бесплатный макет: заявка из статьи «{article}».",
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
    message: "Бесплатный макет: заявка из статьи «{article}».",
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
    message: "Бесплатный макет: заявка из статьи «{article}».",
    barMain: "Darmowa makieta",
    barChat: "Czat",
  },
};

const tender: Record<RazborReadLocale, Partial<ArticleLeadCopy>> = {
  ru: {
    title: "Готовите закупку или уже выиграли тендер?",
    text: "Оставьте контакт: посмотрим задачу и скажем, что нужно в ТЗ и сколько стоит работа.",
    send: "Обсудить тендер",
    message: "Тендер: заявка из статьи «{article}».",
    barMain: "Обсудить тендер",
  },
  uz: {
    title: "Xaridga tayyorlanyapsizmi yoki tenderni yutdingizmi?",
    text: "Kontaktingizni qoldiring: vazifani ko‘rib chiqamiz, texnik topshiriqda nima kerakligini va ish narxini aytamiz.",
    send: "Tenderni muhokama qilish",
    message: "Тендер: заявка из статьи «{article}».",
    barMain: "Tender haqida",
  },
  en: {
    title: "Preparing a procurement or already won a tender?",
    text: "Leave a contact: we will look at the task and tell you what the spec needs and what the work costs.",
    send: "Discuss a tender",
    message: "Тендер: заявка из статьи «{article}».",
    barMain: "Discuss a tender",
  },
  pl: {
    title: "Przygotowujesz zamówienie albo już wygrałeś przetarg?",
    text: "Zostaw kontakt: przejrzymy zadanie i powiemy, czego potrzebuje specyfikacja i ile kosztuje praca.",
    send: "Omów przetarg",
    message: "Тендер: заявка из статьи «{article}».",
    barMain: "Omów przetarg",
  },
};

export function articleLeadCopy(locale: RazborReadLocale, kind: ArticleLeadKind): ArticleLeadCopy {
  return kind === "tender" ? { ...site[locale], ...tender[locale] } : site[locale];
}
