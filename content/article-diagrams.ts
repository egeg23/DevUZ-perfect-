import { MARKETING_TOPICS } from "@/content/marketing-topics";
import { TENDER_TOPICS } from "@/content/razbor/tenders";

type Lang = "ru" | "uz";
type Steps = [string, string, string, string];
type Pair = [Steps, Steps];

// Ниша задаёт, что человек проверяет и что делает. Канал меняет точку входа.
const niches: Record<string, [string, string, string, string, string, string]> = {
  "stroitelnoy-kompanii": ["Строительство", "Проекты и смета", "Запрос расчёта", "Qurilish", "Loyiha va smeta", "Hisob so‘rovi"],
  avtoservisa: ["Автосервис", "Услуги и цены", "Запись на ремонт", "Avtoservis", "Xizmat va narx", "Ta’mirga yozilish"],
  "dostavki-edy": ["Доставка еды", "Меню и зона доставки", "Заказ", "Ovqat yetkazish", "Menyu va hudud", "Buyurtma"],
  restorana: ["Ресторан", "Меню и атмосфера", "Бронь столика", "Restoran", "Menyu va muhit", "Joy band qilish"],
  "internet-magazina": ["Интернет-магазин", "Карточка товара", "Покупка", "Internet do‘kon", "Mahsulot sahifasi", "Xarid"],
  medcentra: ["Медицинский центр", "Выбор врача", "Запись на приём", "Tibbiyot markazi", "Shifokor tanlash", "Qabulga yozilish"],
  stomatologii: ["Стоматология", "Метод лечения", "Консультация", "Stomatologiya", "Davolash usuli", "Maslahat"],
  otelya: ["Отель", "Номер и даты", "Бронирование", "Mehmonxona", "Xona va sana", "Band qilish"],
  "chastnoy-shkoly": ["Частная школа", "Программа и условия", "Визит в школу", "Xususiy maktab", "Dastur va shartlar", "Maktabga tashrif"],
  kofeyni: ["Кофейня", "Адрес и часы работы", "Маршрут", "Qahvaxona", "Manzil va ish vaqti", "Yo‘nalish"],
  "yuridicheskoy-firmy": ["Юридическая фирма", "Область права", "Вопрос юристу", "Yuridik firma", "Huquq sohasi", "Yuristga savol"],
  "magazina-odezhdy": ["Магазин одежды", "Фасон и размер", "Примерка", "Kiyim do‘koni", "Uslub va o‘lcham", "Kiyib ko‘rish"],
  "fitnes-kluba": ["Фитнес-клуб", "Расписание и тренер", "Пробное занятие", "Fitnes klubi", "Jadval va murabbiy", "Sinov darsi"],
  "agentstva-nedvizhimosti": ["Недвижимость", "Фото и планировка", "Просмотр жилья", "Ko‘chmas mulk", "Surat va reja", "Uy ko‘rish"],
  "logisticheskoy-kompanii": ["Логистика", "Маршрут и груз", "Расчёт перевозки", "Logistika", "Yo‘nalish va yuk", "Narxni hisoblash"],
  "salona-krasoty": ["Салон красоты", "Портфолио мастера", "Запись в салон", "Go‘zallik saloni", "Usta ishlari", "Salonga yozilish"],
  "detskogo-sada": ["Детский сад", "Группы и режим дня", "Экскурсия", "Bolalar bog‘chasi", "Guruh va kun tartibi", "Tashrif"],
  "mebelnoy-fabriki": ["Мебельная фабрика", "Размеры и материалы", "Заявка на замер", "Mebel fabrikasi", "O‘lcham va material", "O‘lchov so‘rovi"],
  "uchebnogo-centra": ["Учебный центр", "Курс и расписание", "Пробный урок", "O‘quv markazi", "Kurs va jadval", "Sinov darsi"],
  turagentstva: ["Турагентство", "Тур и условия", "Заявка на подбор", "Turagentlik", "Tur va shartlar", "Sayohat so‘rovi"],
};

const channels: Record<string, [string, string]> = {
  sayt: ["Страница сайта", "Sayt sahifasi"], yandex: ["Поиск в Яндексе", "Yandex qidiruvi"],
  google: ["Поиск в Google", "Google qidiruvi"], instagram: ["Пост в Instagram", "Instagram posti"],
  telegram: ["Пост в Telegram", "Telegram posti"],
};

// Короткая схема аргумента, без вымышленных результатов и процентов.
const topics: Record<string, Pair> = {
  "ch:g:objections": [["Когда говорят «дорого»", "Выслушать", "Уточнить причину", "Сверить варианты"], ["«Qimmat» desa", "Tinglash", "Sababini so‘rash", "Solishtirish"]],
  "ai-chat-site": [["Диалог с чат-ботом", "Вопрос клиента", "Уточнение задачи", "Передача человеку"], ["Chatbot bilan suhbat", "Mijoz savoli", "Aniqlik kiritish", "Menejerga uzatish"]],
  "forma-zayavki": [["Заявка с сайта", "Вопрос клиента", "Короткая форма", "Понятный ответ"], ["Saytdagi so‘rov", "Mijoz savoli", "Qisqa shakl", "Aniq javob"]],
  "explainer:smm": [["Как работает SMM", "Вопрос аудитории", "Полезный пост", "Обсуждение"], ["SMM qanday ishlaydi", "Auditoriya savoli", "Foydali post", "Muhokama"]],
  "explainer:smm-panel": [["Накрутка в соцсетях", "Покупка подписок", "Пустые профили", "Искажение охвата"], ["Sun’iy obunalar", "Obuna sotib olish", "Bo‘sh profillar", "Noto‘g‘ri qamrov"]],
  "explainer:target": [["Таргетинг", "Сегмент", "Объявление", "Целевое действие"], ["Target reklama", "Segment", "E’lon", "Maqsadli harakat"]],
  "explainer:seo": [["Поисковое продвижение", "Запрос", "Страница с ответом", "Переход из поиска"], ["SEO", "So‘rov", "Javobli sahifa", "Saytga kirish"]],
  "explainer:product-ads": [["Реклама товара", "Потребность", "Товар в деле", "Заказ"], ["Mahsulot reklamasi", "Ehtiyoj", "Namoyish", "Buyurtma"]],
  "explainer:marketing": [["Маркетинг", "Потребность", "Предложение", "Обратная связь"], ["Marketing", "Ehtiyoj", "Taklif", "Fikr-mulohaza"]],
  "explainer:tashkent-ads": [["Местная реклама", "Район", "Аудитория", "Точка продаж"], ["Mahalliy reklama", "Hudud", "Auditoriya", "Savdo nuqtasi"]],
  "explainer:google-ads": [["Google Ads", "Поисковый запрос", "Объявление", "Целевая страница"], ["Google Ads", "Qidiruv so‘rovi", "E’lon", "Maqsadli sahifa"]],
  "explainer:yandex-ads": [["Яндекс Директ", "Ключевая фраза", "Показ рекламы", "Обращение"], ["Yandex Direct", "Kalit ibora", "Reklama", "Murojaat"]],
  "explainer:digital": [["Цифровой маркетинг", "Канал", "Касание с брендом", "Измерение отклика"], ["Digital marketing", "Kanal", "Brend bilan aloqa", "Natijani o‘lchash"]],
  "explainer:outdoor": [["Наружная реклама", "Место", "Короткое сообщение", "Поиск бренда"], ["Tashqi reklama", "Joy", "Qisqa xabar", "Brend qidiruvi"]],
  "explainer:agency": [["Выбор агентства", "Задача", "Проверка кейсов", "План работ"], ["Agentlik tanlash", "Vazifa", "Tajribani tekshirish", "Ish rejasi"]],
  "explainer:smm-manager": [["Работа SMM-менеджера", "План", "Публикации", "Анализ отклика"], ["SMM menejer ishi", "Reja", "Postlar", "Javoblar tahlili"]],
  "mistake:target-bez-pikselya": [["Пиксель на сайте", "Переход", "Событие", "Сигнал платформе"], ["Sayt pikseli", "Tashrif", "Hodisa", "Platformaga signal"]],
  "mistake:reklama-na-glavnuyu": [["Куда вести рекламу", "Обещание", "Страница услуги", "Заявка"], ["Reklama havolasi", "Va’da", "Xizmat sahifasi", "So‘rov"]],
  "mistake:otvet-v-direkt": [["Ответ в директ", "Сообщение", "Быстрый ответ", "Следующий шаг"], ["Direktda javob", "Xabar", "Tez javob", "Keyingi qadam"]],
  "mistake:utm-metki": [["UTM-метки", "Ссылка с меткой", "Визит", "Источник заявки"], ["UTM belgilari", "Belgili havola", "Tashrif", "So‘rov manbai"]],
  "mistake:otchet-po-ohvatam": [["Что считать в отчёте", "Охват", "Заявки", "Продажи"], ["Reklama hisoboti", "Qamrov", "So‘rovlar", "Savdo"]],
  "mistake:pokupka-podpischikov": [["Покупка подписчиков", "Новые аккаунты", "Мало реакций", "Проверка качества"], ["Obunachi xaridi", "Yangi akkauntlar", "Kam faollik", "Sifat nazorati"]],
  "mistake:net-retargetinga": [["Ретаргетинг", "Визит на сайт", "Напоминание", "Возврат"], ["Retargeting", "Tashrif", "Eslatma", "Qaytish"]],
  "mistake:medlennyy-sayt": [["Скорость сайта", "Клик по рекламе", "Долгая загрузка", "Риск ухода"], ["Sayt tezligi", "Reklama kliki", "Uzoq yuklanish", "Ketish xavfi"]],
  "mistake:kartochka-v-kartah": [["Карточка на карте", "Поиск рядом", "Адрес и отзывы", "Маршрут"], ["Xaritadagi profil", "Yaqin joy qidiruvi", "Manzil va sharhlar", "Yo‘nalish"]],
  "mistake:uzbekskiy-yazyk": [["Язык сайта", "Запрос клиента", "Понятный текст", "Проверка смысла"], ["Sayt tili", "Mijoz so‘rovi", "Ravon matn", "Ma’no tekshiruvi"]],
  "mistake:skidki-vmesto-cennosti": [["Ценность предложения", "Задача", "Польза", "Обоснование цены"], ["Taklif qiymati", "Vazifa", "Foyda", "Narx asosi"]],
  "mistake:konkursy-radi-podpischikov": [["Розыгрыш", "Приз", "Участники", "Проверка спроса"], ["Sovrinli o‘yin", "Sovrin", "Ishtirokchilar", "Talab tahlili"]],
  "mistake:blogery-bez-proverki": [["Выбор блогера", "Аудитория", "Живые реакции", "Тест рекламы"], ["Bloger tanlash", "Auditoriya", "Haqiqiy javoblar", "Reklama sinovi"]],
  "mistake:odna-reklama-na-vseh": [["Сегментация", "Группа клиентов", "Свой запрос", "Своя реклама"], ["Segmentlash", "Mijozlar guruhi", "Alohida ehtiyoj", "Mos reklama"]],
  "mistake:telegram-ads-bez-offera": [["Telegram Ads", "Задача читателя", "Ясная польза", "Переход в канал"], ["Telegram Ads", "O‘quvchi vazifasi", "Aniq foyda", "Kanalga o‘tish"]],
  "mistake:kontent-bez-plana": [["Контент-план", "Цель", "Темы и форматы", "Календарь"], ["Kontent rejasi", "Maqsad", "Mavzu va format", "Taqvim"]],
  "mistake:seo-bez-tehniki": [["Техническое SEO", "Обход сайта", "Индексация", "Видимость в поиске"], ["Texnik SEO", "Saytni ko‘rish", "Indekslash", "Qidiruvda ko‘rinish"]],
  "mistake:stoimost-zayavki-i-klienta": [["Стоимость клиента", "Расходы", "Число покупателей", "Цена привлечения"], ["Mijoz narxi", "Xarajat", "Xaridorlar soni", "Jalb etish narxi"]],
  "mistake:net-crm": [["Заявка в CRM", "Обращение", "Ответственный", "Срок ответа"], ["CRM tizimi", "Murojaat", "Mas’ul", "Javob muddati"]],
  "mistake:ab-test": [["A/B-тест", "Гипотеза", "Варианты A и B", "Сравнение заявок"], ["A/B sinovi", "Gipoteza", "A va B variantlari", "So‘rovlar tahlili"]],
};

const cases: Record<string, Pair> = {
  "dollar-shave-club": [["Dollar Shave Club", "Ролик", "Подписка", "Доставка бритв"], ["Dollar Shave Club", "Video", "Obuna", "Yetkazib berish"]],
  "old-spice": [["Old Spice", "Комментарий", "Видеоответ", "Разговор"], ["Old Spice", "Izoh", "Videojavob", "Suhbat"]],
  "ice-bucket-challenge": [["Ice Bucket Challenge", "Вызов", "Видео", "Передача эстафеты"], ["Ice Bucket Challenge", "Chaqiriq", "Video", "Estafeta"]],
  "share-a-coke": [["Share a Coke", "Имя на бутылке", "Фотография", "Публикация"], ["Share a Coke", "Idishdagi ism", "Surat", "Post"]],
  "red-bull-stratos": [["Red Bull Stratos", "Прыжок", "Трансляция", "Обсуждение"], ["Red Bull Stratos", "Sakrash", "Jonli efir", "Muhokama"]],
  "dove-real-beauty": [["Dove", "Образ красоты", "Истории героинь", "Дискуссия"], ["Dove", "Go‘zallik obrazi", "Hikoyalar", "Muhokama"]],
  "spotify-wrapped": [["Spotify Wrapped", "Музыка за год", "Личные итоги", "Рассказ друзьям"], ["Spotify Wrapped", "Yillik musiqa", "Shaxsiy natija", "Ulashish"]],
  "dropbox-referral": [["Dropbox", "Приглашение", "Регистрация", "Бонус обоим"], ["Dropbox", "Taklif", "Ro‘yxatdan o‘tish", "Ikkiga bonus"]],
  "hotmail-signature": [["Hotmail", "Письмо", "Подпись со ссылкой", "Регистрация"], ["Hotmail", "Xat", "Havolali imzo", "Ro‘yxatdan o‘tish"]],
  "will-it-blend": [["Will It Blend?", "Вопрос", "Опыт с блендером", "Демонстрация"], ["Will It Blend?", "Savol", "Blender sinovi", "Namoyish"]],
  "think-small": [["Think Small", "Малый размер", "Преимущество", "Выбор машины"], ["Think Small", "Kichik o‘lcham", "Afzallik", "Mashina tanlash"]],
  "got-milk": [["Got Milk?", "Знакомая ситуация", "Нет молока", "Вспомнить о покупке"], ["Got Milk?", "Tanish vaziyat", "Sut yo‘q", "Xaridni eslash"]],
  "duolingo-owl": [["Duolingo", "Маскот", "Юмор", "Подписка"], ["Duolingo", "Qahramon", "Hazil", "Obuna"]],
  "think-different": [["Think Different", "Герои", "Общая идея", "Образ бренда"], ["Think Different", "Qahramonlar", "G‘oya", "Brend obrazi"]],
};

const tenders: Record<string, Pair> = {
  "sayt-gosorgana": [["Сайт ведомства", "Разделы", "Доступность", "Проверка поиска"], ["Davlat sayti", "Bo‘limlar", "Qulaylik", "Qidiruv sinovi"]],
  "mobilnoe-prilozhenie": [["Мобильное приложение", "Сценарий", "Устройства", "Приёмка"], ["Mobil ilova", "Ssenariy", "Qurilmalar", "Qabul qilish"]],
  "portal-onlayn-uslug": [["Портал услуг", "Вход", "Заявление", "Статус"], ["Xizmatlar portali", "Kirish", "Ariza", "Holat"]],
  sed: [["Документооборот", "Документ", "Согласование", "Архив"], ["Hujjat aylanishi", "Hujjat", "Tasdiqlash", "Arxiv"]],
  "chat-bot": topics["ai-chat-site"],
  "lichnyy-kabinet": [["Личный кабинет", "Вход", "Права доступа", "Данные клиента"], ["Shaxsiy kabinet", "Kirish", "Ruxsatlar", "Mijoz ma’lumoti"]],
  "integraciya-api": [["Интеграция по API", "Запрос", "Проверка формата", "Ответ"], ["API integratsiyasi", "So‘rov", "Format tekshiruvi", "Javob"]],
  crm: topics["mistake:net-crm"],
  "korporativnyy-magazin": [["Интернет-магазин", "Каталог", "Корзина", "Оформление"], ["Internet do‘kon", "Katalog", "Savat", "Buyurtma"]],
  "distancionnoe-obuchenie": [["Онлайн-обучение", "Урок", "Задание", "Проверка"], ["Masofaviy ta’lim", "Dars", "Topshiriq", "Tekshiruv"]],
  "onlayn-zapis": [["Онлайн-запись", "Услуга", "Свободное время", "Подтверждение"], ["Onlayn yozilish", "Xizmat", "Bo‘sh vaqt", "Tasdiqlash"]],
  dashboard: [["Аналитическая панель", "Источник данных", "Расчёт показателя", "Сверка с отчётом"], ["Tahlil paneli", "Ma’lumot manbai", "Hisoblash", "Hisobot bilan tekshirish"]],
  "ai-assistent": [["ИИ-ассистент", "Вопрос", "База знаний", "Проверка ответа"], ["AI yordamchi", "Savol", "Bilimlar bazasi", "Javob tekshiruvi"]],
  soprovozhdenie: [["Поддержка сайта", "Инцидент", "Срок реакции", "Проверка решения"], ["Sayt yordami", "Hodisa", "Javob muddati", "Yechim sinovi"]],
  redizayn: [["Редизайн сайта", "Старые адреса", "Карта переходов", "Проверка ссылок"], ["Sayt redizayni", "Eski manzillar", "O‘tish xaritasi", "Havola sinovi"]],
  "ocenka-tendera": [["Оценка IT-закупки", "Объём работ", "Оценка ресурсов", "Сверка смет"], ["IT xarid bahosi", "Ish hajmi", "Resurslar", "Smetalar tahlili"]],
};

export type Diagram = { src: string; alt: string; title: string; steps: string[]; label: string; key: string };
export const diagrams = new Map<string, Diagram>();

function register(lang: Lang, slug: string, key: string, data?: Steps) {
  if (!data) return;
  const [title, ...steps] = data;
  const label = key.startsWith("niche:") ? (lang === "ru" ? "Путь клиента" : "Mijoz yo‘li")
    : key.startsWith("tender:") ? (lang === "ru" ? "Техническое задание" : "Texnik topshiriq")
    : (lang === "ru" ? "Схема" : "Sxema");
  const src = `/article-images/${lang}/${slug}.png`;
  diagrams.set(src, { src, title, steps, label, key, alt: `${title}. ${label}: ${steps.join(" → ")}` });
}

for (const lang of ["ru", "uz"] as const) {
  const i = lang === "ru" ? 0 : 1;
  for (const { key, slug } of MARKETING_TOPICS) {
    const [kind, name, channel] = key.split(":");
    if (kind === "niche") {
      const row = niches[name];
      const start = channels[channel]?.[i];
      const j = i * 3;
      if (row && start) register(lang, slug, key, [row[j], start, row[j + 1], row[j + 2]]);
    } else register(lang, slug, key, (kind === "case" ? cases[name] : topics[key])?.[i]);
  }
  for (const t of TENDER_TOPICS) register(lang, t[lang].slug, "tender:" + t.key, tenders[t.key]?.[i]);
  register(lang, "forma-zayavki", "forma-zayavki", topics["forma-zayavki"][i]);
}
register("ru", "otvet-na-dorogo", "ch:g:objections", topics["ch:g:objections"][0]);
register("ru", "chat-bot-dlya-sayta", "ai-chat-site", topics["ai-chat-site"][0]);

export function articleDiagram(locale: string, slug: string) {
  return diagrams.get(`/article-images/${locale}/${slug}.png`);
}
