import { defineDict } from "@/lib/admin/i18n";

/**
 * Раздел «Тендеры» (/admin/tenders): лоты с площадок закупок, которые скаут
 * отобрал как наши. Название лота, заказчик и регион — данные площадки и не
 * переводятся.
 */
export const tendersDict = defineDict({
  title: { ru: "Тендеры", uz: "Tenderlar", pl: "Przetargi" },
  lead: {
    ru: "Скаут раз в 30 минут читает площадки закупок и оставляет только то, что делает студия: сайт, приложение, бот, ИИ, CRM, платформа, информационная система. Статус лота и этап лида в CRM ведутся отдельно.",
    uz: "Skaut har 30 daqiqada xarid maydonchalarini o‘qiydi va faqat studiya qiladigan ishlarni qoldiradi: sayt, ilova, bot, sun’iy intellekt, CRM, platforma, axborot tizimi. Lot holati va CRMdagi lid bosqichi alohida yuritiladi.",
    pl: "Skaut co 30 minut czyta platformy zamówień i zostawia tylko to, co robi studio: strona, aplikacja, bot, AI, CRM, platforma, system informacyjny. Status przetargu i etap leada w CRM są oddzielne.",
  },
  priceRule: {
    ru: "Перед подачей заявки — связаться с Егором или Александром и запросить цену. Без согласованной цены не подаём.",
    uz: "Ariza topshirishdan oldin — Yegor yoki Aleksandr bilan bog‘lanib, narxni so‘rang. Kelishilgan narxsiz topshirmaymiz.",
    pl: "Przed złożeniem oferty — skontaktuj się z Jegorem lub Aleksandrem i zapytaj o cenę. Bez uzgodnionej ceny nie składamy.",
  },
  contact: { ru: "Контакт", uz: "Aloqa", pl: "Kontakt" },
  inRussian: { ru: "По-русски", uz: "Ruschada", pl: "Po rosyjsku" },
  inn: { ru: "ИНН", uz: "STIR", pl: "NIP" },
  leadCard: { ru: "Карточка лида", uz: "Lid kartasi", pl: "Karta leada" },
  done: { ru: "Готово.", uz: "Tayyor.", pl: "Gotowe." },
  failed: {
    ru: "Не удалось изменить решение. Обновите страницу и проверьте текущий статус.",
    uz: "Qarorni o‘zgartirib bo‘lmadi. Sahifani yangilang va joriy holatni tekshiring.",
    pl: "Nie udało się zmienić decyzji. Odśwież stronę i sprawdź obecny status.",
  },
  notReady: {
    ru: "Не удалось загрузить тендеры. Обновите страницу.",
    uz: "Tenderlarni yuklab bo‘lmadi. Sahifani yangilang.",
    pl: "Nie udało się wczytać przetargów. Odśwież stronę.",
  },
  running: { ru: "Идёт проверка. Ниже предыдущий результат.", uz: "Tekshiruv davom etmoqda. Quyida oldingi natija.", pl: "Trwa kontrola. Poniżej poprzedni wynik." },
  stale: { ru: "Проверка задерживается. Данные могут устареть.", uz: "Tekshiruv kechikmoqda. Ma’lumotlar eskirgan bo‘lishi mumkin.", pl: "Kontrola jest opóźniona. Dane mogą być nieaktualne." },
  lastOk: { ru: "Последнее успешное чтение", uz: "Oxirgi muvaffaqiyatli o‘qish", pl: "Ostatni udany odczyt" },
  lastSent: { ru: "Последнее подтверждение доставки лота в канал", uz: "Lotning kanalga yetkazilgani oxirgi marta tasdiqlandi", pl: "Ostatnie potwierdzenie dostarczenia przetargu na kanał" },
  pending: { ru: "Уведомления без подтверждения", uz: "Tasdiqlanmagan xabarlar", pl: "Powiadomienia bez potwierdzenia" },
  processingErrors: { ru: "Ошибки обработки", uz: "Qayta ishlash xatolari", pl: "Błędy przetwarzania" },
  firstRows: { ru: "Показаны первые", uz: "Birinchi yozuvlar", pl: "Pokazano pierwsze" },
  leadUnavailable: { ru: "Статус лида недоступен", uz: "Lid holati mavjud emas", pl: "Status leada niedostępny" },
  lastScan: { ru: "Последний проход", uz: "Oxirgi o‘tish", pl: "Ostatnie przejście" },
  never: { ru: "ещё не было", uz: "hali bo‘lmagan", pl: "jeszcze nie było" },
  seen: { ru: "лотов на площадке", uz: "maydonchadagi lotlar", pl: "lotów na platformie" },
  ours: { ru: "наших", uz: "bizniki", pl: "naszych" },
  sourceError: { ru: "ошибка чтения", uz: "o‘qish xatosi", pl: "błąd odczytu" },
  all: { ru: "Все", uz: "Hammasi", pl: "Wszystkie" },
  empty: {
    ru: "Здесь пока пусто. Новые наши лоты появятся после следующего прохода скаута.",
    uz: "Hozircha bo‘sh. Yangi lotlar skautning keyingi o‘tishidan keyin paydo bo‘ladi.",
    pl: "Na razie pusto. Nowe loty pojawią się po następnym przejściu skauta.",
  },
  customer: { ru: "Заказчик", uz: "Buyurtmachi", pl: "Zamawiający" },
  price: { ru: "Стартовая цена", uz: "Boshlang‘ich narx", pl: "Cena wywoławcza" },
  deadline: { ru: "Приём заявок до", uz: "Arizalar qabuli", pl: "Przyjmowanie ofert do" },
  daysLeft: {
    ru: (d: number) => (d <= 0 ? "сегодня последний день" : `осталось ${d} дн.`),
    uz: (d: number) => (d <= 0 ? "bugun oxirgi kun" : `${d} kun qoldi`),
    pl: (d: number) => (d <= 0 ? "dziś ostatni dzień" : `zostało ${d} dn.`),
  },
  closed: { ru: "приём закончен", uz: "qabul tugagan", pl: "przyjmowanie zakończone" },
  open: { ru: "Открыть лот", uz: "Lotni ochish", pl: "Otwórz lot" },
  takenBy: { ru: "Взял", uz: "Oldi", pl: "Wziął" },
  howItWorks: { ru: "Как скаут ищет тендеры", uz: "Skaut tenderlarni qanday qidiradi", pl: "Jak skaut szuka przetargów" },
  foot: {
    ru: "Скаут читает только открытые списки лотов — то, что площадка показывает любому посетителю без входа. Подать заявку — на самой площадке, с ЭЦП компании.",
    uz: "Skaut faqat ochiq lotlar ro‘yxatini o‘qiydi — maydoncha har qanday tashrif buyuruvchiga kirishsiz ko‘rsatadigan narsani. Ariza — maydonchaning o‘zida, kompaniya ERI bilan.",
    pl: "Skaut czyta tylko otwarte listy lotów — to, co platforma pokazuje każdemu bez logowania. Ofertę składa się na samej platformie, podpisem elektronicznym firmy.",
  },
});

/** Статусы лота — кнопки и чипы. */
export const tenderStatusDict = defineDict({
  new: { ru: "Новые", uz: "Yangi", pl: "Nowe" },
  taken: { ru: "Беру", uz: "Olaman", pl: "Biorę" },
  applied: { ru: "Подали", uz: "Topshirildi", pl: "Złożone" },
  skipped: { ru: "Не наше", uz: "Bizniki emas", pl: "Nie nasze" },
});
