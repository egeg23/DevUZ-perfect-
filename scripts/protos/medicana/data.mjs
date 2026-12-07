// Факты MEDICANA — только с их сайта medicana.uz (снимок 07.12.2026,
// BEFORE.md, SOURCES.md). Тексты на ru (главная) и uz (латиница). Цен
// клиника не публикует: цена приёма в записи — пример по рынку Ташкента
// (SOURCES.md), подписан «пример», клиника ставит свои в панели.

export const LANGS = ["ru", "uz"];

export const CLINIC = {
  name: "MEDICANA",
  tel: "+998909147201",
  phone: "+998 90 914 72 01",
  tel2: "+998783332626",
  phone2: "+998 78 333 26 26",
  mail: "medicana.uz@mail.ru",
  map: "https://yandex.uz/maps/?text=" + encodeURIComponent("Ташкент, Яшнабадский район, 6-й проезд Ависозлар, MEDICANA"),
  addr: {
    ru: "Ташкент, Яшнабадский район, 6-й проезд Ависозлар",
    uz: "Toshkent, Yashnobod tumani, Avisozlar 6-tor ko‘chasi",
  },
  kind: { ru: "Многопрофильный медицинский центр", uz: "Ko‘p tarmoqli tibbiyot markazi" },
  about: {
    ru: "Медицинский центр «Medicana»: современное многопрофильное медицинское учреждение. У нас работают специалисты самой высокой квалификации с большой лечебной практикой.",
    uz: "«Medicana» tibbiyot markazi zamonaviy ko‘p tarmoqli tibbiyot muassasasi. Bizda oliy toifali va katta davolash tajribasiga ega mutaxassislar ishlaydi.",
  },
  hours: { ru: "Часы приёма уточняйте по телефону", uz: "Qabul vaqtini telefon orqali aniqlang" },
};

/* 13 направлений, как в меню их сайта (у них «Лабаратория» — поправлено). */
export const DIRS = [
  { id: "endo", icon: "drop", ru: ["Эндокринология", "Щитовидная железа, сахарный диабет, гормоны"], uz: ["Endokrinologiya", "Qalqonsimon bez, qandli diabet, gormonlar"] },
  { id: "surg", icon: "scalpel", ru: ["Хирургия", "Операции и наблюдение после них"], uz: ["Jarrohlik", "Operatsiyalar va ulardan keyingi kuzatuv"] },
  { id: "uro", icon: "kidney", ru: ["Урология", "Взрослая и детская урология, андрология"], uz: ["Urologiya", "Kattalar va bolalar urologiyasi, andrologiya"] },
  { id: "us", icon: "wave", ru: ["УЗИ", "Ультразвуковая диагностика"], uz: ["UZI", "Ultratovush diagnostikasi"] },
  { id: "rhino", icon: "nose", ru: ["Ринология", "Нос и околоносовые пазухи"], uz: ["Rinologiya", "Burun va burun yon bo‘shliqlari"] },
  { id: "trauma", icon: "bone", ru: ["Травматология", "Травмы, переломы, восстановление"], uz: ["Travmatologiya", "Jarohatlar, sinishlar, tiklanish"] },
  { id: "ped", icon: "child", ru: ["Педиатрия", "Здоровье детей"], uz: ["Pediatriya", "Bolalar salomatligi"] },
  { id: "gastro", icon: "stomach", ru: ["Гастроэнтерология", "Желудок, кишечник, печень"], uz: ["Gastroenterologiya", "Oshqozon, ichak, jigar"] },
  { id: "ortho", icon: "joint", ru: ["Ортопедия", "Суставы и позвоночник"], uz: ["Ortopediya", "Bo‘g‘imlar va umurtqa pog‘onasi"] },
  { id: "nsurg", icon: "brain", ru: ["Нейрохирургия", "Хирургия нервной системы"], uz: ["Neyrojarrohlik", "Asab tizimi jarrohligi"] },
  { id: "neuro", icon: "pulse", ru: ["Неврология", "Головная боль, сон, нервная система"], uz: ["Nevrologiya", "Bosh og‘rig‘i, uyqu, asab tizimi"] },
  { id: "lab", icon: "flask", ru: ["Лаборатория", "Анализы"], uz: ["Laboratoriya", "Tahlillar"] },
  { id: "cardio", icon: "heart", ru: ["Кардиология", "Сердце и сосуды"], uz: ["Kardiologiya", "Yurak va qon tomirlari"] },
];

/* Врачи — как на их сайте. Фото — их, без водяного знака чужого сайта;
   у двоих фото с водяным знаком medlink, у них инициалы. dir — направление
   записи по специальности со страницы. */
export const DOCTORS = [
  { id: "mirsamatov", photo: true, dirs: ["uro"], ru: ["Мирсаматов Миразим Мирахатович", "Уролог-андролог, уролог высшей категории, член Американской ассоциации урологов"], uz: ["Mirsamatov Mirazim Miraxatovich", "Urolog-androlog, oliy toifali urolog, Amerika urologlar assotsiatsiyasi a’zosi"] },
  { id: "mirhasilova", photo: true, dirs: ["surg"], ru: ["Мирхасилова Надира Садировна", "Кандидат медицинских наук, врач высшей категории, акушер-гинеколог"], uz: ["Mirhasilova Nadira Sadirovna", "Tibbiyot fanlari nomzodi, oliy toifali shifokor, akusher-ginekolog"] },
  { id: "magzumov", photo: false, init: ["МИ", "MI"], dirs: ["gastro"], ru: ["Магзумов Илхом Хамидуллаевич", "Доктор медицинских наук, гепатолог, врач высшей категории"], uz: ["Magzumov Ilxom Xamidullayevich", "Tibbiyot fanlari doktori, gepatolog, oliy toifali shifokor"] },
  { id: "tillashayhov", photo: true, dirs: ["uro", "surg"], ru: ["Тиллашайхов Мирзағолиб Нигматович", "Хирург-онколог, уролог, доктор медицинских наук, профессор, врач высшей категории, стаж 40 лет"], uz: ["Tillashayxov Mirzag‘olib Nigmatovich", "Jarroh-onkolog, urolog, tibbiyot fanlari doktori, professor, oliy toifali shifokor, staji 40 yil"] },
  { id: "boyko", photo: true, dirs: ["uro"], ru: ["Бойко Елена Владимировна", "Онколог, уролог, доктор медицинских наук, профессор, стаж 23 года"], uz: ["Boyko Yelena Vladimirovna", "Onkolog, urolog, tibbiyot fanlari doktori, professor, staji 23 yil"] },
  { id: "akbarov", photo: true, dirs: ["uro"], ru: ["Акбаров Шахзод Анварбекович", "Врач-онколог, онкоуролог, стаж 5 лет"], uz: ["Akbarov Shahzod Anvarbekovich", "Onkolog shifokor, onkourolog, staji 5 yil"] },
  { id: "nodira", photo: false, init: ["НЖ", "NJ"], dirs: ["neuro", "cardio"], ru: ["Нодира Жавлоновна", "Кардионевролог, психоневролог, кандидат медицинских наук, врач высшей категории"], uz: ["Nodira Javlonovna", "Kardionevrolog, psixonevrolog, tibbiyot fanlari nomzodi, oliy toifali shifokor"] },
  { id: "holikov", photo: true, dirs: ["trauma", "ortho"], ru: ["Холиков Алишер Мухаммаджонович", "Ортопед-травматолог, врач высшей категории"], uz: ["Xolikov Alisher Muhammadjonovich", "Ortoped-travmatolog, oliy toifali shifokor"] },
  { id: "mahkamov", photo: true, dirs: ["surg"], ru: ["Махкамов Баходир Илхомович", "Анестезиолог-реаниматолог, врач высшей категории"], uz: ["Mahkamov Bahodir Ilhomovich", "Anesteziolog-reanimatolog, oliy toifali shifokor"] },
  { id: "kalegin", photo: true, dirs: ["surg"], ru: ["Калегин Александр Викторович", "Кандидат медицинских наук, врач высшей категории, гинеколог"], uz: ["Kalegin Aleksandr Viktorovich", "Tibbiyot fanlari nomzodi, oliy toifali shifokor, ginekolog"] },
  { id: "li", photo: true, dirs: ["uro", "ped"], ru: ["Ли Эмилиан Алексеевич", "Детский уролог, кандидат медицинских наук, врач высшей категории"], uz: ["Li Emilian Alekseyevich", "Bolalar urologi, tibbiyot fanlari nomzodi, oliy toifali shifokor"] },
  { id: "kim", photo: true, dirs: ["surg"], ru: ["Ким Владислав Петрович", "Доцент, кандидат медицинских наук, врач высшей категории"], uz: ["Kim Vladislav Petrovich", "Dotsent, tibbiyot fanlari nomzodi, oliy toifali shifokor"] },
  { id: "hodjamberdieva", photo: true, dirs: ["endo"], ru: ["Дильназ Ходжамбердиева", "Врач-эндокринолог"], uz: ["Dilnaz Xodjamberdiyeva", "Endokrinolog shifokor"] },
];

/* Стационар — их слова. */
export const WARD = {
  beds: 20,
  ru: { t: "Стационар на 20 мест", d: "К услугам пациентов одно- и двухместные комфортабельные люкс номера.", list: ["Телевизор со спутниковым телевидением", "Холодильник и бытовая техника", "Отдельная туалетная комната", "Душевая кабина в каждом номере"] },
  uz: { t: "20 o‘rinli statsionar", d: "Bemorlar uchun bir va ikki o‘rinli qulay lyuks xonalar.", list: ["Sun’iy yo‘ldosh televideniyesi bilan televizor", "Muzlatkich va maishiy texnika", "Alohida hojatxona", "Har bir xonada dush kabinasi"] },
};

/* Пример цены приёма для записи и оплаты (сум): середина рынка Ташкента,
   SOURCES.md. На странице подписан «пример», клиника меняет в панели. */
export const PRICE = { visit: 250000, us: 180000, lab: 90000 };

/* Пролёт: доля сцены, где видна глава (4 ключевых кадра, 3 ролика). */
export const CHAPTERS = [
  { at: 0, ru: ["MEDICANA:", "запись к врачу и оплата онлайн"], uz: ["MEDICANA:", "shifokorga yozilish va onlayn to‘lov"] },
  { at: 0.34, ru: ["Ресепшен без очереди:", "вы уже записаны с сайта"], uz: ["Navbatsiz qabulxona:", "siz saytdan allaqachon yozilgansiz"] },
  { at: 0.64, ru: ["Стационар на 20 мест:", "одно- и двухместные люксы"], uz: ["20 o‘rinli statsionar:", "bir va ikki o‘rinli lyukslar"] },
  { at: 0.92, ru: ["Врач, день, время, оплата:", "в несколько нажатий"], uz: ["Shifokor, kun, vaqt, to‘lov:", "bir necha bosishda"] },
];

export const FAQ = [
  { ru: ["Как записаться к врачу?", "Нажмите «Записаться», выберите направление, врача, день и время, оставьте имя и телефон. Администратор подтвердит запись, статус виден в «Моей записи»."], uz: ["Shifokorga qanday yozilaman?", "«Yozilish»ni bosing, yo‘nalish, shifokor, kun va vaqtni tanlang, ism va telefonni qoldiring. Administrator yozuvni tasdiqlaydi, holati «Mening yozuvim»da ko‘rinadi."] },
  { ru: ["Можно оплатить приём заранее?", "Да: Click, Payme, Uzum или картой Uzcard и Humo прямо на сайте. Можно и оплатить в клинике в день приёма."], uz: ["Qabulni oldindan to‘lash mumkinmi?", "Ha: Click, Payme, Uzum yoki Uzcard va Humo kartasi bilan to‘g‘ridan to‘g‘ri saytda. Qabul kuni klinikada to‘lash ham mumkin."] },
  { ru: ["Если планы поменялись?", "Отмените или перенесите запись в «Моей записи» или по телефону. Оплаченный приём администратор перенесёт на другое время."], uz: ["Rejalar o‘zgarsa-chi?", "Yozuvni «Mening yozuvim»da yoki telefon orqali bekor qiling yoki ko‘chiring. To‘langan qabulni administrator boshqa vaqtga ko‘chiradi."] },
  { ru: ["Есть ли стационар?", "Да, на 20 мест: одно- и двухместные люкс номера с телевизором, холодильником и отдельной туалетной комнатой с душевой кабиной."], uz: ["Statsionar bormi?", "Ha, 20 o‘rinli: televizor, muzlatkich va dush kabinali alohida hojatxonasi bor bir va ikki o‘rinli lyuks xonalar."] },
  { ru: ["Где вы находитесь?", "Ташкент, Яшнабадский район, 6-й проезд Ависозлар. Перед визитом позвоните: +998 90 914 72 01."], uz: ["Qayerda joylashgansiz?", "Toshkent, Yashnobod tumani, Avisozlar 6-tor ko‘chasi. Tashrifdan oldin qo‘ng‘iroq qiling: +998 90 914 72 01."] },
];
