// Конструктор цены макета MEDICANA: сайт и допы тумблерами.
//
// Владелец DevUz, 07.12.2026: «Полная переработка сайта. Сделать продающим…
// Внедрять макет системы платежа и записи к врачам». Правило студии: сайт
// 1 000 $ (обычная цена 2 500 $), с допами не дороже 3 000 $. Тумблер
// включает и выключает настоящий блок на сайте (data-addon="<id>"). Допы —
// то, что клиники Ташкента уже делают или клиники берут первым у нас
// (SOURCES.md): онлайн-оплата приёма, панель с записью, кабинет пациента с
// анализами, напоминания, бронь стационара, страницы под поиск. Все допы
// вместе — 2 000 $, с сайтом — 3 000 $.

export const BASE = {
  price: 2500,
  promo: 1000,
  weeks: [3, 5],
  ru: { t: "Сайт MEDICANA", d: "На русском и узбекском, сначала под телефон: 13 направлений, 13 врачей с фильтром, запись к врачу в несколько нажатий с «Моей записью», стационар, вопросы, контакты, карта и звонок в одно нажатие." },
  uz: { t: "MEDICANA sayti", d: "Rus va o‘zbek tillarida, avvalo telefon uchun: 13 yo‘nalish, filtrli 13 shifokor, bir necha bosishda shifokorga yozilish va «Mening yozuvim», statsionar, savollar, kontaktlar, xarita va bir bosishda qo‘ng‘iroq." },
};

/** Акция: 48 часов с первого открытия макета на этом устройстве. */
export const OFFER_HOURS = 48;

/* star — клиники берут первым; who — у кого это уже есть в Ташкенте. */
export const ADDONS = [
  { id: "pay", price: 400, star: true,
    ru: { t: "Онлайн-оплата приёма: Click, Payme, Uzum, карта", e: "Пациент платит при записи, клиника видит оплату в панели, чек приходит на телефон. Возврат и перенос оплаченного приёма из панели", who: "в разборе клиник Ташкента до времени записи доводит только Medion, оплаты при записи нет" },
    uz: { t: "Qabulni onlayn to‘lash: Click, Payme, Uzum, karta", e: "Bemor yozilishda to‘laydi, klinika to‘lovni panelda ko‘radi, chek telefonga keladi. To‘langan qabulni qaytarish va ko‘chirish paneldan", who: "Toshkent klinikalari tahlilida yozilishni vaqtgacha faqat Medion yetkazadi, yozilishda to‘lov yo‘q" } },
  { id: "admin", price: 450, star: true,
    ru: { t: "Панель клиники: записи, оплаты, расписание", e: "Запись с сайта первой строкой, администратор подтверждает время, пациент видит статус на сайте. Расписание врачей, цены приёма, оплаты по способам, стационар, роли: администратор не видит выручку, история действий, два языка", who: "как в наших панелях Greenwell и «Сияния Севера»" },
    uz: { t: "Klinika paneli: yozuvlar, to‘lovlar, jadval", e: "Saytdan yozuv birinchi qatorda, administrator vaqtni tasdiqlaydi, bemor holatni saytda ko‘radi. Shifokorlar jadvali, qabul narxlari, usullar bo‘yicha to‘lovlar, statsionar, rollar: administrator tushumni ko‘rmaydi, harakatlar tarixi, ikki til", who: "Greenwell va «Siyaniye Severa» panellarimizdagidek" } },
  { id: "fly", price: 300, star: true,
    ru: { t: "Пролёт: от входа до экрана записи", e: "Камера подлетает к вывеске MEDICANA, входит на ресепшен, проходит в люкс стационара и заканчивает на экране записи; отдельно под телефон и компьютер", who: "у клиник Ташкента не нашли" },
    uz: { t: "Parvoz: kirishdan yozilish ekranigacha", e: "Kamera MEDICANA peshtoqiga yaqinlashadi, qabulxonaga kiradi, statsionar lyuksidan o‘tib yozilish ekranida tugaydi; telefon va kompyuter uchun alohida", who: "Toshkent klinikalarida topilmadi" } },
  { id: "cabinet", price: 300,
    ru: { t: "Кабинет пациента: анализы и заключения", e: "Вход по номеру телефона и коду. Результаты лаборатории и УЗИ, заключения врачей и история визитов в одном месте, без поездки за бумагой", who: "регистратура перестаёт отвечать на звонки «готовы ли анализы»" },
    uz: { t: "Bemor kabineti: tahlillar va xulosalar", e: "Telefon raqami va kod orqali kirish. Laboratoriya va UZI natijalari, shifokor xulosalari va tashriflar tarixi bir joyda, qog‘oz uchun borish shart emas", who: "qabulxona «tahlillar tayyormi» qo‘ng‘iroqlariga javob bermaydi" } },
  { id: "remind", price: 150,
    ru: { t: "Напоминания о приёме в Telegram и SMS", e: "За день и за два часа до приёма пациенту приходит время, врач и ссылка на карту; ответ «Не смогу» сразу освобождает окно в расписании", who: "администратору не нужно обзванивать пациентов накануне" },
    uz: { t: "Qabul haqida Telegram va SMS eslatmalar", e: "Qabuldan bir kun va ikki soat oldin bemorga vaqt, shifokor va xarita havolasi keladi; «Kela olmayman» javobi jadvaldagi oynani darhol bo‘shatadi", who: "administrator bemorlarga oldindan qo‘ng‘iroq qilishi shart emas" } },
  { id: "ward", price: 150,
    ru: { t: "Заявка на стационар", e: "Пациент выбирает одно- или двухместный люкс и даты, заявка приходит в панель вместе с направлением врача; видно, сколько из 20 мест свободно", who: "места стационара видны и пациенту, и врачу" },
    uz: { t: "Statsionarga ariza", e: "Bemor bir yoki ikki o‘rinli lyuks va sanalarni tanlaydi, ariza shifokor yo‘llanmasi bilan panelga keladi; 20 o‘rindan nechtasi bo‘shligi ko‘rinadi", who: "statsionar o‘rinlari bemorga ham, shifokorga ham ko‘rinadi" } },
  { id: "pages", price: 250,
    ru: { t: "Страницы направлений и врачей под поиск", e: "Урология, эндокринология, УЗИ и остальные: своя страница у каждого направления и врача на двух языках, чтобы пациенты находили вас в Google и Яндексе", who: "сейчас у сайта одна страница на всё" },
    uz: { t: "Qidiruv uchun yo‘nalish va shifokor sahifalari", e: "Urologiya, endokrinologiya, UZI va boshqalar: har bir yo‘nalish va shifokorning ikki tilda o‘z sahifasi, bemorlar sizni Google va Yandexda topishi uchun", who: "hozir saytda hammasi bitta sahifada" } },
];

export const ALL = BASE.promo + ADDONS.reduce((s, a) => s + a.price, 0);
