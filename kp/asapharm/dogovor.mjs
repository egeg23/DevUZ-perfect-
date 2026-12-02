// Договор с ASAPHARM Academy на онлайн-платформу обучения, на русском и
// узбекском рядом. Владелец, 02.12.2026: «Подготовь для них договор» — к КП
// kp/asapharm-sait.pdf (2 999 $ вместо 3 600 $, «Путь досье» убран,
// платформа курсов с защитой, эфиры, кабинеты, админка со статистикой).
// Состав и сроки — docs/plans/asapharm-platform.md.
//
// Основа — договор Greenwell (kp/greenwell-dogovor.html): те же стороны,
// приёмка, ответственность, TIAC; узбекский текст общих пунктов взят оттуда.
// Юристом не проверен.
//
// Реквизиты студии (банк, счёт, МФО) в git не кладём: в HTML это пустые линии
// с data-fill, при сборке с --sign их ставит scripts/kp-pdf.mjs из
// .private/requisites.json. Реквизиты заказчика — пустые линии.
//
// Собрать: node kp/asapharm/dogovor.mjs (раскладывает пункты по листам A4)
// PDF без подписи: node scripts/kp-pdf.mjs kp/asapharm-dogovor.html kp/asapharm-dogovor.pdf
// С подписью:      node scripts/kp-pdf.mjs kp/asapharm-dogovor.html .private/out/asapharm-dogovor.pdf --sign

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";

const FULL = 3600;
const PRICE = 2999;
const HALF = "1&nbsp;499,50&nbsp;$";
const DAYS = 40; // рабочих дней, 8 недель
const AI = 210;
const SUPPORT = 250;
// Сумы рядом с долларами (владелец, 02.12.2026): справочно по курсу RATE
// (= USD_RATE в content/company.ts), к оплате — курс ЦБ на дату счёта (п. 2.2).
const RATE = 11_850;
const nb = (x) => x.toLocaleString("ru-RU").replace(/[\s\u00a0\u202f]/g, "&nbsp;");
const SUM = (x) => `${nb(Math.round(x * RATE))}&nbsp;сум`;
const SOM = (x) => `${nb(Math.round(x * RATE))}&nbsp;so‘m`;

const B = '<span class="blank"></span>';
const BS = '<span class="blank s"></span>';

/* Пункт: [ru, uz]. Заголовок раздела: { h: [ru, uz] }. */
const T = [
  { h: ["1. Предмет Договора", "1. Shartnoma predmeti"] },
  [
    `<b class="n">1.1.</b> Исполнитель обязуется по заданию Заказчика создать онлайн-платформу обучения ASAPHARM Academy: сайт школы, платные курсы с защитой видео, личный кабинет курсанта, онлайн-трансляции, админку со статистикой, приём оплат, ИИ-ассистента продаж и интеграции, в составе по Приложению №&nbsp;1 (далее «Платформа», а работы по её созданию «Работы»), а Заказчик обязуется принять и оплатить Работы на условиях Договора.`,
    `<b class="n">1.1.</b> Ijrochi Buyurtmachining topshirig‘iga ko‘ra ASAPHARM Academy onlayn o‘quv platformasini yaratish majburiyatini oladi: maktab sayti, videosi himoyalangan pullik kurslar, kursantning shaxsiy kabineti, onlayn-translyatsiyalar, statistikali admin panel, to‘lovlarni qabul qilish, sotuv bo‘yicha sun’iy intellekt yordamchisi va integratsiyalar, 1-ilovadagi tarkibda (keyingi o‘rinlarda «Platforma», uni yaratish bo‘yicha ishlar esa «Ishlar»), Buyurtmachi esa Ishlarni Shartnoma shartlari asosida qabul qilish va ularga haq to‘lash majburiyatini oladi.`,
  ],
  [
    `<b class="n">1.2.</b> Работы, не указанные в Приложении №&nbsp;1, выполняются только по дополнительному соглашению с отдельной ценой. Переписка, звонки и созвоны состав Работ и их цену не меняют.`,
    `<b class="n">1.2.</b> 1-ilovada ko‘rsatilmagan ishlar faqat alohida narxli qo‘shimcha kelishuv asosida bajariladi. Yozishmalar, qo‘ng‘iroqlar va onlayn uchrashuvlar Ishlar tarkibini va narxini o‘zgartirmaydi.`,
  ],
  [
    `<b class="n">1.3.</b> Коммерческое предложение Исполнителя от 02.12.2026 и макет сайта носят справочный характер. При расхождении с ними действует Договор.`,
    `<b class="n">1.3.</b> Ijrochining 2026-yil 2-dekabrdagi tijorat taklifi va sayt maketi ma’lumot uchun mo‘ljallangan. Ular bilan farq bo‘lsa, Shartnoma qo‘llaniladi.`,
  ],
  [
    `<b class="n">1.4.</b> Исполнитель вправе привлекать к исполнению Договора третьих лиц и отвечает за их работу как за свою.`,
    `<b class="n">1.4.</b> Ijrochi Shartnomani bajarishga uchinchi shaxslarni jalb qilishga haqli va ularning ishi uchun o‘z ishi kabi javob beradi.`,
  ],

  { h: ["2. Стоимость и оплата", "2. Narx va to‘lov tartibi"] },
  [
    `<b class="n">2.1.</b> Стоимость Работ составляет сумму, эквивалентную <b>2&nbsp;999 (двум тысячам девятистам девяноста девяти) долларам США</b>, с учётом скидки от полной стоимости ${FULL.toLocaleString("ru-RU").replace(/\s/g, "&nbsp;")}&nbsp;$. Справочно: по курсу ${nb(RATE)} сум за 1&nbsp;$ это ${SUM(PRICE)}, к оплате сумма считается по п.&nbsp;2.2. Стоимость в долларах фиксирована и меняется только дополнительным соглашением.`,
    `<b class="n">2.1.</b> Ishlar narxi <b>2&nbsp;999 (ikki ming to‘qqiz yuz to‘qson to‘qqiz) AQSh dollari</b> ekvivalentidagi summani tashkil etadi, to‘liq narx 3&nbsp;600&nbsp;$ dan chegirma hisobga olingan. Ma’lumot uchun: 1&nbsp;$ uchun ${nb(RATE)} so‘m kursida bu ${SOM(PRICE)}, to‘lanadigan summa 2.2-band bo‘yicha hisoblanadi. Dollardagi narx qat’iy belgilangan va faqat qo‘shimcha kelishuv bilan o‘zgaradi.`,
  ],
  [
    `<b class="n">2.2.</b> Оплата производится в сумах по курсу Центрального банка Республики Узбекистан на дату выставления счёта, безналичным переводом на счёт Исполнителя.`,
    `<b class="n">2.2.</b> To‘lov hisobvaraq taqdim etilgan sanadagi O‘zbekiston Respublikasi Markaziy banki kursi bo‘yicha so‘mda, Ijrochining hisob raqamiga naqd pulsiz o‘tkazma orqali amalga oshiriladi.`,
  ],
  [
    `<b class="n">2.3.</b> <b>Аванс 50%</b>, эквивалент ${HALF} (справочно ${SUM(PRICE / 2)}), Заказчик оплачивает в течение 5 (пяти) рабочих дней с даты подписания Договора по счёту Исполнителя.`,
    `<b class="n">2.3.</b> <b>50% avans</b>, 1&nbsp;499,50&nbsp;$ ekvivalenti (ma’lumot uchun ${SOM(PRICE / 2)}), Shartnoma imzolangan sanadan boshlab 5 (besh) ish kuni ichida Ijrochining hisobvarag‘i asosida to‘lanadi.`,
  ],
  [
    `<b class="n">2.4.</b> <b>Остаток 50%</b>, эквивалент ${HALF} (справочно ${SUM(PRICE / 2)}), Заказчик оплачивает в течение 5 (пяти) рабочих дней после подписания Акта сдачи-приёмки или после того, как Работы считаются принятыми по п.&nbsp;4.2, до публикации Платформы на домене Заказчика.`,
    `<b class="n">2.4.</b> <b>Qolgan 50%</b>, 1&nbsp;499,50&nbsp;$ ekvivalenti (ma’lumot uchun ${SOM(PRICE / 2)}), topshirish-qabul qilish dalolatnomasi imzolangandan yoki Ishlar 4.2-bandga muvofiq qabul qilingan hisoblangandan keyin 5 (besh) ish kuni ichida, Platforma Buyurtmachining domenida e’lon qilinishidan oldin to‘lanadi.`,
  ],
  [
    `<b class="n">2.5.</b> В стоимость Работ не входят и оплачиваются Заказчиком их поставщикам напрямую: сервер Платформы, видеосервис с защитой и трансляциями, SMS, домен, комиссии платёжных систем. Ориентир расходов дан в Приложении №&nbsp;2.`,
    `<b class="n">2.5.</b> Ishlar narxiga kirmaydi va Buyurtmachi tomonidan ularning yetkazib beruvchilariga to‘g‘ridan-to‘g‘ri to‘lanadi: Platforma serveri, himoya va translyatsiyalarga ega videoservis, SMS, domen, to‘lov tizimlari komissiyalari. Xarajatlar bo‘yicha taxminiy ma’lumot 2-ilovada keltirilgan.`,
  ],
  [
    `<b class="n">2.6.</b> Цены по Договору указаны без НДС. Налоги каждая Сторона платит по своему режиму налогообложения, банковские комиссии каждая Сторона оплачивает сама. Оплата считается произведённой в день поступления денег на счёт Исполнителя.`,
    `<b class="n">2.6.</b> Shartnoma bo‘yicha narxlar QQSsiz ko‘rsatilgan. Soliqlarni har bir Tomon o‘z soliq rejimi bo‘yicha, bank komissiyalarini esa o‘zi to‘laydi. To‘lov pul Ijrochining hisob raqamiga kelib tushgan kuni amalga oshirilgan hisoblanadi.`,
  ],
  [
    `<b class="n">2.7.</b> При просрочке оплаты больше 5 (пяти) рабочих дней Исполнитель вправе приостановить Работы, предупредив Заказчика в рабочем чате. Приостановка не является нарушением Договора, сроки сдвигаются на её время.`,
    `<b class="n">2.7.</b> To‘lov 5 (besh) ish kunidan ortiq kechiktirilganda Ijrochi Buyurtmachini ishchi chatda ogohlantirib, Ishlarni to‘xtatib turishga haqli. To‘xtatib turish Shartnomani buzish hisoblanmaydi, muddatlar uning vaqtiga suriladi.`,
  ],

  { h: ["3. Сроки", "3. Muddatlar"] },
  [
    `<b class="n">3.1.</b> Срок выполнения Работ: до ${DAYS} (сорока) рабочих дней. Он начинается со дня, когда выполнены оба условия: поступил аванс и Заказчик передал материалы и доступы по п.&nbsp;6.1.`,
    `<b class="n">3.1.</b> Ishlarni bajarish muddati: 40 (qirq) ish kunigacha. U ikkala shart bajarilgan kundan boshlanadi: avans kelib tushgan va Buyurtmachi 6.1-banddagi materiallar va kirish huquqlarini topshirgan.`,
  ],
  [
    `<b class="n">3.2.</b> Этапы и их сроки указаны в Приложении №&nbsp;1. По каждому этапу Заказчику положено 3 (три) круга правок без доплаты. Круг правок означает один сводный письменный список замечаний; Исполнитель выполняет его в течение 5 (пяти) рабочих дней.`,
    `<b class="n">3.2.</b> Bosqichlar va ularning muddatlari 1-ilovada ko‘rsatilgan. Har bir bosqich bo‘yicha Buyurtmachi qo‘shimcha to‘lovsiz 3 (uch) marta tuzatish kiritishi mumkin. Bir martalik tuzatish deganda mulohazalarning bitta umumlashtirilgan yozma ro‘yxati tushuniladi; Ijrochi uni 5 (besh) ish kuni ichida bajaradi.`,
  ],
  [
    `<b class="n">3.3.</b> Срок продлевается на время, пока Исполнитель ждёт от Заказчика оплату, материалы, доступы, ответ или согласование, а также на время подключения к платёжным системам и видеосервису, если оно зависит от Заказчика или этих сервисов. Такое продление не является просрочкой Исполнителя.`,
    `<b class="n">3.3.</b> Ijrochi Buyurtmachidan to‘lov, materiallar, kirish huquqlari, javob yoki kelishuvni kutgan vaqtga, shuningdek to‘lov tizimlari va videoservisga ulanish Buyurtmachiga yoki ushbu servislarga bog‘liq bo‘lsa, ulanish vaqtiga muddat uzaytiriladi. Bunday uzaytirish Ijrochining muddatni o‘tkazib yuborishi hisoblanmaydi.`,
  ],
  [
    `<b class="n">3.4.</b> Каждую неделю Исполнитель пишет в рабочем чате, что сделано и что нужно от Заказчика.`,
    `<b class="n">3.4.</b> Har hafta Ijrochi ishchi chatda nima qilingani va Buyurtmachidan nima kerakligini yozadi.`,
  ],

  { h: ["4. Сдача и приёмка", "4. Topshirish va qabul qilish"] },
  [
    `<b class="n">4.1.</b> Готовую Платформу Исполнитель размещает на тестовом адресе и направляет Заказчику Акт сдачи-приёмки со списком функций и проверок по Приложению №&nbsp;1.`,
    `<b class="n">4.1.</b> Tayyor Platformani Ijrochi test manzilida joylashtiradi va Buyurtmachiga 1-ilovadagi funksiyalar va tekshiruvlar ro‘yxati bilan topshirish-qabul qilish dalolatnomasini yuboradi.`,
  ],
  [
    `<b class="n">4.2.</b> Заказчик в течение 5 (пяти) рабочих дней проверяет Платформу и подписывает Акт или направляет мотивированный отказ со списком несоответствий Приложению №&nbsp;1. Если в этот срок Заказчик не подписал Акт и не направил отказ, Работы считаются принятыми.`,
    `<b class="n">4.2.</b> Buyurtmachi 5 (besh) ish kuni ichida Platformani tekshiradi va dalolatnomani imzolaydi yoki 1-ilovaga nomuvofiqliklar ro‘yxati bilan asoslantirilgan rad javobini yuboradi. Agar shu muddatda Buyurtmachi dalolatnomani imzolamasa va rad javobini yubormasa, Ishlar qabul qilingan hisoblanadi.`,
  ],
  [
    `<b class="n">4.3.</b> Несоответствия Исполнитель устраняет бесплатно в течение 5 (пяти) рабочих дней, после чего Заказчик повторно проверяет только эти пункты. Новые пожелания и замечания по вкусу не являются основанием для отказа в приёмке и выполняются как правки по п.&nbsp;3.2 или по дополнительному соглашению.`,
    `<b class="n">4.3.</b> Nomuvofiqliklarni Ijrochi 5 (besh) ish kuni ichida bepul bartaraf etadi, shundan so‘ng Buyurtmachi faqat shu bandlarni qayta tekshiradi. Yangi istaklar va didga oid mulohazalar qabul qilishni rad etish uchun asos bo‘lmaydi va 3.2-band bo‘yicha tuzatish sifatida yoki qo‘shimcha kelishuv asosida bajariladi.`,
  ],
  [
    `<b class="n">4.4.</b> В течение 2 (двух) рабочих дней после полной оплаты Исполнитель публикует Платформу на домене Заказчика asapharmacademy.uz, переносит курсы и материалы, переданные Заказчиком, проводит обучение команды Заказчика и передаёт доступы владельца, исходный код и инструкцию по работе с админкой.`,
    `<b class="n">4.4.</b> To‘liq to‘lovdan keyin 2 (ikki) ish kuni ichida Ijrochi Platformani Buyurtmachining asapharmacademy.uz domenida e’lon qiladi, Buyurtmachi topshirgan kurslar va materiallarni ko‘chiradi, Buyurtmachi jamoasini o‘qitadi hamda egasining kirish huquqlarini, manba kodini va admin panel bilan ishlash bo‘yicha yo‘riqnomani topshiradi.`,
  ],

  { h: ["5. Защита учебных материалов", "5. O‘quv materiallarini himoya qilish"] },
  [
    `<b class="n">5.1.</b> Исполнитель настраивает защиту платных уроков: видео шифруется (DRM) и показывается только оплатившему курсанту, вошедшему в кабинет; кнопки и ссылки для скачивания нет; поверх видео выводится водяной знак с именем и частью телефона курсанта; одновременно работает один сеанс на аккаунт; в админке ведётся журнал просмотров и есть закрытие доступа одной кнопкой.`,
    `<b class="n">5.1.</b> Ijrochi pullik darslar himoyasini sozlaydi: video shifrlanadi (DRM) va faqat kabinetga kirgan, to‘lov qilgan kursantga ko‘rsatiladi; yuklab olish tugmasi va havolasi yo‘q; video ustida kursantning ismi va telefon raqamining bir qismi bilan suv belgisi chiqadi; bir akkauntda bir vaqtda bitta seans ishlaydi; admin panelda ko‘rishlar jurnali yuritiladi va kirishni bitta tugma bilan yopish imkoniyati bor.`,
  ],
  [
    `<b class="n">5.2.</b> Стороны понимают, что запись экрана блокирует устройство или браузер курсанта, а не Платформа. На устройствах с аппаратной защитой (iPhone, iPad, Safari на Mac, большинство телефонов Android) запись экрана даёт чёрный кадр. В браузерах компьютера без аппаратной защиты запись возможна, и там действует водяной знак. Съёмку экрана другим устройством не может исключить никто.`,
    `<b class="n">5.2.</b> Tomonlar ekranni yozib olishni Platforma emas, balki kursantning qurilmasi yoki brauzeri bloklashini tushunadi. Apparat himoyasiga ega qurilmalarda (iPhone, iPad, Mac’dagi Safari, aksariyat Android telefonlar) ekranni yozib olish qora kadr beradi. Apparat himoyasi bo‘lmagan kompyuter brauzerlarida yozib olish mumkin va u yerda suv belgisi ishlaydi. Ekranni boshqa qurilma bilan suratga olishni hech kim istisno qila olmaydi.`,
  ],
  [
    `<b class="n">5.3.</b> Распространение материалов курсантом или третьим лицом не является недостатком Работ. Исполнитель по запросу Заказчика помогает определить аккаунт по водяному знаку и журналу просмотров и закрыть ему доступ.`,
    `<b class="n">5.3.</b> Materiallarning kursant yoki uchinchi shaxs tomonidan tarqatilishi Ishlarning kamchiligi hisoblanmaydi. Ijrochi Buyurtmachining so‘roviga ko‘ra suv belgisi va ko‘rishlar jurnali bo‘yicha akkauntni aniqlashda va unga kirishni yopishda yordam beradi.`,
  ],
  [
    `<b class="n">5.4.</b> По решению Заказчика просмотр платных уроков на компьютере можно ограничить браузерами с аппаратной защитой. Это решение Заказчик сообщает до этапа 3 по Приложению №&nbsp;1.`,
    `<b class="n">5.4.</b> Buyurtmachining qaroriga ko‘ra pullik darslarni kompyuterda ko‘rish apparat himoyasiga ega brauzerlar bilan cheklanishi mumkin. Bu qarorni Buyurtmachi 1-ilovadagi 3-bosqichgacha ma’lum qiladi.`,
  ],

  { h: ["6. Обязанности Заказчика", "6. Buyurtmachining majburiyatlari"] },
  [
    `<b class="n">6.1.</b> В течение 5 (пяти) рабочих дней после аванса передать Исполнителю: список курсов с программами, ценами и датами потоков, видео и материалы уроков, сведения о преподавателях, логотип, образец сертификата, доступы к домену и сайту, список сотрудников и их роли в админке.`,
    `<b class="n">6.1.</b> Avansdan keyin 5 (besh) ish kuni ichida Ijrochiga quyidagilarni topshirish: dasturlari, narxlari va oqim sanalari bilan kurslar ro‘yxati, dars videolari va materiallari, o‘qituvchilar haqidagi ma’lumotlar, logotip, sertifikat namunasi, domen va saytga kirish huquqlari, xodimlar ro‘yxati va ularning admin paneldagi rollari.`,
  ],
  [
    `<b class="n">6.2.</b> Самостоятельно и от своего имени заключить договоры с платёжными системами (Payme, Click, Uzum Bank), видеосервисом, сервером в Республике Узбекистан и SMS-сервисом. Исполнитель помогает с выбором и подключением.`,
    `<b class="n">6.2.</b> To‘lov tizimlari (Payme, Click, Uzum Bank), videoservis, O‘zbekiston Respublikasidagi server va SMS-servis bilan mustaqil ravishda va o‘z nomidan shartnomalar tuzish. Ijrochi tanlash va ulashda yordam beradi.`,
  ],
  [
    `<b class="n">6.3.</b> Назначить представителя для согласований и в течение 2 (двух) рабочих дней отвечать на вопросы и согласовывать материалы.`,
    `<b class="n">6.3.</b> Kelishuvlar uchun vakil tayinlash va 2 (ikki) ish kuni ichida savollarga javob berish hamda materiallarni kelishish.`,
  ],
  [
    `<b class="n">6.4.</b> Заказчик отвечает за содержание курсов и материалов, за наличие у него прав на них, за разрешения на образовательную деятельность и выдачу сертификатов, если они требуются по закону, а также за отношения с курсантами: оплаты, возвраты, договоры обучения.`,
    `<b class="n">6.4.</b> Buyurtmachi kurslar va materiallar mazmuni, ularga bo‘lgan huquqlari, agar qonun talab qilsa, ta’lim faoliyati va sertifikat berish uchun ruxsatnomalar, shuningdek kursantlar bilan munosabatlar: to‘lovlar, qaytarishlar, o‘qitish shartnomalari uchun javob beradi.`,
  ],

  { h: ["7. Права на Платформу и материалы", "7. Platforma va materiallarga bo‘lgan huquqlar"] },
  [
    `<b class="n">7.1.</b> Исключительные права на Платформу, её дизайн, исходный код и админку переходят к Заказчику с момента полной оплаты Работ. До полной оплаты Заказчик использует Платформу только для проверки.`,
    `<b class="n">7.1.</b> Platforma, uning dizayni, manba kodi va admin paneliga bo‘lgan mutlaq huquqlar Ishlar to‘liq to‘langan paytdan boshlab Buyurtmachiga o‘tadi. To‘liq to‘lovgacha Buyurtmachi Platformadan faqat tekshirish uchun foydalanadi.`,
  ],
  [
    `<b class="n">7.2.</b> Исполнитель сохраняет права на свои общие библиотеки и компоненты, которые применяет и в других проектах. Заказчику в составе Платформы на них предоставляется бессрочное безвозмездное право использования и изменения. Открытые компоненты используются на условиях их лицензий.`,
    `<b class="n">7.2.</b> Ijrochi boshqa loyihalarda ham qo‘llaydigan umumiy kutubxonalari va komponentlariga bo‘lgan huquqlarni o‘zida saqlab qoladi. Buyurtmachiga ulardan Platforma tarkibida muddatsiz va bepul foydalanish hamda ularni o‘zgartirish huquqi beriladi. Ochiq komponentlar ularning litsenziyalari shartlarida qo‘llaniladi.`,
  ],
  [
    `<b class="n">7.3.</b> Курсы, видео, тексты, товарные знаки и другие материалы Заказчика остаются его собственностью. Исполнитель не использует их вне Договора.`,
    `<b class="n">7.3.</b> Buyurtmachining kurslari, videolari, matnlari, tovar belgilari va boshqa materiallari uning mulki bo‘lib qoladi. Ijrochi ulardan Shartnomadan tashqari foydalanmaydi.`,
  ],
  [
    `<b class="n">7.4.</b> Исполнитель может показывать Платформу в своём портфолио без платных материалов, данных курсантов и коммерческих данных Заказчика, если Заказчик письменно не запретил это.`,
    `<b class="n">7.4.</b> Agar Buyurtmachi yozma ravishda taqiqlamagan bo‘lsa, Ijrochi Platformani o‘z portfoliosida pullik materiallar, kursantlar ma’lumotlari va Buyurtmachining tijorat ma’lumotlarisiz ko‘rsatishi mumkin.`,
  ],

  { h: ["8. Персональные данные курсантов", "8. Kursantlarning shaxsga doir ma’lumotlari"] },
  [
    `<b class="n">8.1.</b> Собственником и оператором базы персональных данных курсантов является Заказчик. Исполнитель обрабатывает их только по поручению Заказчика и только для исполнения Договора, не передаёт третьим лицам, кроме сервисов, без которых Платформа не работает (сервер, видеосервис, платёжные системы, SMS, Telegram), и не использует в работе для других клиентов.`,
    `<b class="n">8.1.</b> Kursantlarning shaxsga doir ma’lumotlari bazasining mulkdori va operatori Buyurtmachi hisoblanadi. Ijrochi ularni faqat Buyurtmachining topshirig‘iga ko‘ra va faqat Shartnomani bajarish uchun qayta ishlaydi, Platforma ishlashi uchun zarur servislardan (server, videoservis, to‘lov tizimlari, SMS, Telegram) tashqari uchinchi shaxslarga bermaydi va boshqa mijozlar uchun ishda foydalanmaydi.`,
  ],
  [
    `<b class="n">8.2.</b> База данных Платформы размещается на сервере в Республике Узбекистан по Закону «О персональных данных». Доступ к данным только у тех, кому он нужен для работы. Об утечке Исполнитель сообщает Заказчику в течение 24 часов с момента обнаружения. Тексты согласия и политики конфиденциальности Исполнитель размещает на Платформе, утверждает их Заказчик.`,
    `<b class="n">8.2.</b> Platforma ma’lumotlar bazasi «Shaxsga doir ma’lumotlar to‘g‘risida»gi Qonunga muvofiq O‘zbekiston Respublikasidagi serverda joylashtiriladi. Ma’lumotlarga kirish huquqi faqat ish uchun zarur bo‘lganlarda bo‘ladi. Ma’lumotlar sizib chiqqani haqida Ijrochi aniqlangan paytdan boshlab 24 soat ichida Buyurtmachiga xabar beradi. Rozilik va maxfiylik siyosati matnlarini Ijrochi Platformaga joylashtiradi, ularni Buyurtmachi tasdiqlaydi.`,
  ],
  [
    `<b class="n">8.3.</b> При прекращении Договора Исполнитель в течение 10 (десяти) рабочих дней передаёт Заказчику данные курсантов и удаляет их копии у себя.`,
    `<b class="n">8.3.</b> Shartnoma bekor qilinganda Ijrochi 10 (o‘n) ish kuni ichida kursantlar ma’lumotlarini Buyurtmachiga topshiradi va o‘zidagi nusxalarini o‘chiradi.`,
  ],

  { h: ["9. Гарантия", "9. Kafolat"] },
  [
    `<b class="n">9.1.</b> В течение 30 (тридцати) календарных дней после публикации Платформы, а также всё время, пока действует техподдержка по п.&nbsp;10.1, Исполнитель бесплатно исправляет ошибки в работе Платформы, допущенные Исполнителем.`,
    `<b class="n">9.1.</b> Platforma e’lon qilingandan keyin 30 (o‘ttiz) kalendar kun davomida, shuningdek 10.1-banddagi texnik yordam amal qiladigan butun vaqt mobaynida Ijrochi o‘zi yo‘l qo‘ygan Platforma ishidagi xatolarni bepul tuzatadi.`,
  ],
  [
    `<b class="n">9.2.</b> Ошибку, из-за которой нельзя войти, оплатить курс, смотреть урок или эфир, Исполнитель начинает исправлять в течение 4 (четырёх) рабочих часов и исправляет в течение 1 (одного) рабочего дня. Остальные ошибки исправляются в течение 5 (пяти) рабочих дней.`,
    `<b class="n">9.2.</b> Kirish, kurs uchun to‘lash, dars yoki efirni ko‘rish imkonsiz bo‘lgan xatoni Ijrochi 4 (to‘rt) ish soati ichida tuzatishni boshlaydi va 1 (bir) ish kuni ichida tuzatadi. Qolgan xatolar 5 (besh) ish kuni ichida tuzatiladi.`,
  ],
  [
    `<b class="n">9.3.</b> Гарантия не распространяется на сбои сервера, видеосервиса, платёжных систем, Telegram и других сторонних сервисов, на изменение их правил и интерфейсов после приёмки, а также на изменения кода, внесённые не Исполнителем. Причину такого сбоя Исполнитель помогает найти.`,
    `<b class="n">9.3.</b> Kafolat server, videoservis, to‘lov tizimlari, Telegram va boshqa uchinchi tomon servislaridagi nosozliklarga, qabul qilingandan keyin ularning qoidalari va interfeyslari o‘zgarishiga, shuningdek Ijrochi kiritmagan kod o‘zgarishlariga tatbiq etilmaydi. Bunday nosozlik sababini topishda Ijrochi yordam beradi.`,
  ],

  { h: ["10. Ежемесячные услуги после запуска", "10. Ishga tushirilgandan keyingi oylik xizmatlar"] },
  [
    `<b class="n">10.1.</b> По желанию Заказчика после публикации Исполнитель оказывает ежемесячные услуги по Приложению №&nbsp;2: работа ИИ-ассистента продаж (${AI}&nbsp;$ в месяц, справочно ${SUM(AI)}) и техподдержка Платформы (${SUPPORT}&nbsp;$ в месяц, справочно ${SUM(SUPPORT)}). Заказчик выбирает их письменно в рабочем чате, каждую отдельно.`,
    `<b class="n">10.1.</b> Buyurtmachining xohishiga ko‘ra e’lon qilingandan keyin Ijrochi 2-ilovaga muvofiq oylik xizmatlarni ko‘rsatadi: sotuv bo‘yicha sun’iy intellekt yordamchisining ishi (oyiga 210&nbsp;$, ma’lumot uchun ${SOM(AI)}) va Platformaga texnik yordam (oyiga 250&nbsp;$, ma’lumot uchun ${SOM(SUPPORT)}). Buyurtmachi ularni ishchi chatda yozma ravishda, har birini alohida tanlaydi.`,
  ],
  [
    `<b class="n">10.2.</b> Услуги оплачиваются вперёд за месяц в сумах по курсу ЦБ на дату счёта, в течение 5 (пяти) рабочих дней. Заказчик может отказаться от услуги, письменно предупредив за 15 (пятнадцать) календарных дней; минимального срока нет.`,
    `<b class="n">10.2.</b> Xizmatlar oy uchun oldindan, hisobvaraq sanasidagi MB kursi bo‘yicha so‘mda, 5 (besh) ish kuni ichida to‘lanadi. Buyurtmachi 15 (o‘n besh) kalendar kun oldin yozma ogohlantirib, xizmatdan voz kechishi mumkin; minimal muddat yo‘q.`,
  ],
  [
    `<b class="n">10.3.</b> Маркетинг и реклама в предмет Договора не входят и оформляются отдельным договором.`,
    `<b class="n">10.3.</b> Marketing va reklama Shartnoma predmetiga kirmaydi va alohida shartnoma bilan rasmiylashtiriladi.`,
  ],

  { h: ["11. Ответственность", "11. Javobgarlik"] },
  [
    `<b class="n">11.1.</b> За просрочку срока Работ по вине Исполнителя Заказчик вправе требовать пеню 0,1% от стоимости Работ за каждый день, но не более 10% стоимости Работ.`,
    `<b class="n">11.1.</b> Ishlar muddati Ijrochining aybi bilan kechiktirilganda Buyurtmachi har bir kun uchun Ishlar narxining 0,1 foizi miqdorida, lekin Ishlar narxining 10 foizidan ko‘p bo‘lmagan penya talab qilishga haqli.`,
  ],
  [
    `<b class="n">11.2.</b> За просрочку оплаты Исполнитель вправе требовать пеню 0,1% от просроченной суммы за каждый день, но не более 10% этой суммы.`,
    `<b class="n">11.2.</b> To‘lov kechiktirilganda Ijrochi har bir kun uchun kechiktirilgan summaning 0,1 foizi miqdorida, lekin shu summaning 10 foizidan ko‘p bo‘lmagan penya talab qilishga haqli.`,
  ],
  [
    `<b class="n">11.3.</b> Общая ответственность Исполнителя ограничена суммой, полученной за Работы, а по ежемесячным услугам стоимостью месяца, в котором допущено нарушение. Ограничение не применяется к умышленному нарушению.`,
    `<b class="n">11.3.</b> Ijrochining umumiy javobgarligi Ishlar uchun olingan summa bilan, oylik xizmatlar bo‘yicha esa qoidabuzarlik sodir etilgan oy narxi bilan cheklangan. Cheklov qasddan qilingan qoidabuzarlikka nisbatan qo‘llanilmaydi.`,
  ],
  [
    `<b class="n">11.4.</b> Ни одна из Сторон не отвечает перед другой за упущенную выгоду, неполученные продажи курсов и доходы и косвенные убытки. Исполнитель не гарантирует определённого числа курсантов, продаж и выручки.`,
    `<b class="n">11.4.</b> Hech bir Tomon boshqa Tomon oldida boy berilgan foyda, olinmagan kurs sotuvlari va daromadlar hamda bilvosita zararlar uchun javob bermaydi. Ijrochi muayyan kursantlar soni, savdo va tushumni kafolatlamaydi.`,
  ],
  [
    `<b class="n">11.5.</b> Претензии по качеству принятых Работ Заказчик может заявить в течение 30 (тридцати) календарных дней после приёмки, кроме скрытых недостатков, которые нельзя было обнаружить при приёмке.`,
    `<b class="n">11.5.</b> Qabul qilingan Ishlar sifati bo‘yicha da’volarni Buyurtmachi qabul qilingandan keyin 30 (o‘ttiz) kalendar kun ichida bildirishi mumkin, qabul qilishda aniqlab bo‘lmaydigan yashirin kamchiliklar bundan mustasno.`,
  ],

  { h: ["12. Конфиденциальность", "12. Maxfiylik"] },
  [
    `<b class="n">12.1.</b> Стороны не раскрывают третьим лицам условия Договора, данные о курсантах, продажах и ценах и доступы, полученные при исполнении Договора, кроме случаев, предусмотренных законом. Обязанность действует во время Договора и 3 (три) года после его окончания.`,
    `<b class="n">12.1.</b> Tomonlar uchinchi shaxslarga Shartnoma shartlarini, Shartnomani bajarishda olingan kursantlar, savdo va narxlar haqidagi ma’lumotlarni hamda kirish huquqlarini oshkor qilmaydi, qonunda nazarda tutilgan hollar bundan mustasno. Majburiyat Shartnoma amal qilgan davrda va u tugaganidan keyin 3 (uch) yil davomida amal qiladi.`,
  ],

  { h: ["13. Обстоятельства непреодолимой силы", "13. Yengib bo‘lmaydigan kuch holatlari"] },
  [
    `<b class="n">13.1.</b> Стороны освобождаются от ответственности за неисполнение, вызванное обстоятельствами непреодолимой силы: стихийными бедствиями, военными действиями, актами государственных органов, блокировкой сервисов и длительным отключением интернета. Сторона сообщает о них в течение 5 (пяти) рабочих дней. Если они длятся больше 30 (тридцати) календарных дней, каждая Сторона может отказаться от Договора с расчётом за фактически выполненное.`,
    `<b class="n">13.1.</b> Tomonlar yengib bo‘lmaydigan kuch holatlari: tabiiy ofatlar, harbiy harakatlar, davlat organlari hujjatlari, servislarning bloklanishi va internetning uzoq muddat o‘chirilishi sababli bajarmaslik uchun javobgarlikdan ozod qilinadi. Tomon ular haqida 5 (besh) ish kuni ichida xabar beradi. Agar ular 30 (o‘ttiz) kalendar kundan ortiq davom etsa, har bir Tomon haqiqatda bajarilgan ish uchun hisob-kitob qilib, Shartnomadan voz kechishi mumkin.`,
  ],

  { h: ["14. Срок действия и расторжение", "14. Amal qilish muddati va bekor qilish"] },
  [
    `<b class="n">14.1.</b> Договор вступает в силу с даты подписания и действует до полного исполнения обязательств, а в части ежемесячных услуг до отказа от них по п.&nbsp;10.2.`,
    `<b class="n">14.1.</b> Shartnoma imzolangan sanadan boshlab kuchga kiradi va majburiyatlar to‘liq bajarilgunga qadar, oylik xizmatlar qismida esa 10.2-bandga muvofiq ulardan voz kechilgunga qadar amal qiladi.`,
  ],
  [
    `<b class="n">14.2.</b> Заказчик может отказаться от Работ, письменно уведомив Исполнителя и оплатив выполненную часть по этапам Приложения №&nbsp;1: готовые этапы полностью, начатые пропорционально выполненному, которое Исполнитель показывает на тестовом адресе. Аванс засчитывается, неизрасходованный остаток возвращается в течение 10 (десяти) рабочих дней. Исполнитель может отказаться от Работ, если Заказчик просрочил оплату или материалы больше чем на 30 (тридцать) календарных дней.`,
    `<b class="n">14.2.</b> Buyurtmachi Ijrochini yozma xabardor qilib va 1-ilova bosqichlari bo‘yicha bajarilgan qism uchun to‘lab, Ishlardan voz kechishi mumkin: tayyor bosqichlar to‘liq, boshlanganlari esa Ijrochi test manzilida ko‘rsatadigan bajarilgan hajmga mutanosib ravishda. Avans hisobga olinadi, sarflanmagan qoldig‘i 10 (o‘n) ish kuni ichida qaytariladi. Agar Buyurtmachi to‘lov yoki materiallarni 30 (o‘ttiz) kalendar kundan ortiq kechiktirsa, Ijrochi Ishlardan voz kechishi mumkin.`,
  ],

  { h: ["15. Разрешение споров", "15. Nizolarni hal qilish"] },
  [
    `<b class="n">15.1.</b> Споры Стороны решают переговорами и письменной претензией. Срок ответа на претензию 30 (тридцать) календарных дней.`,
    `<b class="n">15.1.</b> Nizolarni Tomonlar muzokaralar va yozma talabnoma orqali hal qiladi. Talabnomaga javob berish muddati 30 (o‘ttiz) kalendar kun.`,
  ],
  [
    `<b class="n">15.2.</b> Спор, не решённый в претензионном порядке, разрешается в Ташкентском международном арбитражном центре (TIAC) при Торгово-промышленной палате Республики Узбекистан по его регламенту, одним арбитром, в г. Ташкенте, на русском языке. Решение арбитража окончательное. Применимое право: право Республики Узбекистан.`,
    `<b class="n">15.2.</b> Talabnoma tartibida hal qilinmagan nizo O‘zbekiston Respublikasi Savdo-sanoat palatasi huzuridagi Toshkent xalqaro arbitraj markazida (TIAC) uning reglamentiga muvofiq, bitta arbitr tomonidan, Toshkent shahrida, rus tilida ko‘rib chiqiladi. Arbitraj qarori yakuniy hisoblanadi. Qo‘llaniladigan huquq: O‘zbekiston Respublikasi huquqi.`,
  ],

  { h: ["16. Заключительные положения", "16. Yakuniy qoidalar"] },
  [
    `<b class="n">16.1.</b> Договор, приложения, счета, счета-фактуры и акты Стороны могут подписывать электронной цифровой подписью в системе электронного документооборота; такие документы равны бумажным. Сканы, переданные по электронной почте или в рабочем чате, действуют до обмена оригиналами.`,
    `<b class="n">16.1.</b> Shartnoma, ilovalar, hisobvaraqlar, hisobvaraq-fakturalar va dalolatnomalarni Tomonlar elektron hujjat aylanishi tizimida elektron raqamli imzo bilan imzolashi mumkin; bunday hujjatlar qog‘oz hujjatlarga teng. Elektron pochta yoki ishchi chat orqali yuborilgan skan nusxalar asl nusxalar almashilgunga qadar amal qiladi.`,
  ],
  [
    `<b class="n">16.2.</b> Для повседневной работы Стороны используют рабочий чат в Telegram и электронную почту из раздела 17. Сообщения представителей там считаются письменными для согласований, правок и отчётов. Цена, состав Работ и условия Договора меняются только дополнительным соглашением.`,
    `<b class="n">16.2.</b> Kundalik ish uchun Tomonlar Telegram’dagi ishchi chat va 17-bo‘limdagi elektron pochtadan foydalanadi. U yerdagi vakillarning xabarlari kelishuvlar, tuzatishlar va hisobotlar uchun yozma hisoblanadi. Narx, Ishlar tarkibi va Shartnoma shartlari faqat qo‘shimcha kelishuv bilan o‘zgaradi.`,
  ],
  [
    `<b class="n">16.3.</b> Договор составлен на русском и узбекском языках, тексты имеют равную силу. При расхождении Стороны руководствуются текстом на русском языке. Договор составлен в двух экземплярах, по одному для каждой Стороны.`,
    `<b class="n">16.3.</b> Shartnoma rus va o‘zbek tillarida tuzilgan, matnlar teng kuchga ega. Farq bo‘lsa, Tomonlar rus tilidagi matnga amal qiladi. Shartnoma har bir Tomon uchun bittadan, ikki nusxada tuzilgan.`,
  ],
  [
    `<b class="n">16.4.</b> Приложения, которые являются частью Договора: №&nbsp;1 «Состав Платформы, этапы и приёмка», №&nbsp;2 «Стоимость, оплата и ежемесячные услуги».`,
    `<b class="n">16.4.</b> Shartnomaning ajralmas qismi bo‘lgan ilovalar: 1-ilova «Platforma tarkibi, bosqichlari va qabul qilish», 2-ilova «Narx, to‘lov va oylik xizmatlar».`,
  ],
  { h: ["17. Реквизиты и подписи Сторон", "17. Tomonlarning rekvizitlari va imzolari"] },
];

const F = (key, cls = "blank w") => `<span class="${cls}" data-fill="${key}"></span>`;

const REQ = `<div class="reqblock"><table class="req"><colgroup><col style="width:23%"><col><col></colgroup><tbody>
<tr><th></th><th>Исполнитель<i>Ijrochi</i></th><th>Заказчик<i>Buyurtmachi</i></th></tr>
<tr><th>Наименование<i>Nomi</i></th><td>ИП MAKSIMOV EGOR ANDREEVICH (DevUz Studio)<i>YaTT MAKSIMOV EGOR ANDREEVICH (DevUz Studio)</i></td><td><span class="blank w"></span><i>ASAPHARM Academy</i></td></tr>
<tr><th>ПИНФЛ / ИНН<i>JShShIR / STIR</i></th><td>${F("pinfl", "blank w")}</td><td><span class="blank w"></span></td></tr>
<tr><th>Адрес<i>Manzil</i></th><td>г. Ташкент, улица Шота Руставели, 138<i>Toshkent sh., Shota Rustaveli ko‘chasi, 138</i></td><td><span class="blank w"></span></td></tr>
<tr><th>Банк<i>Bank</i></th><td>${F("bank_name")}</td><td><span class="blank w"></span></td></tr>
<tr><th>Расчётный счёт<i>Hisob raqami</i></th><td>${F("bank_account")}</td><td><span class="blank w"></span></td></tr>
<tr><th>МФО<i>MFO</i></th><td>${F("bank_mfo")}</td><td><span class="blank w"></span></td></tr>
<tr><th>Телефон<i>Telefon</i></th><td>+998 90&nbsp;912-05-78, +7&nbsp;923&nbsp;233-00-37</td><td>+998 97&nbsp;407-11-40</td></tr>
<tr><th>Telegram, email<i>Telegram, email</i></th><td>t.me/Devuz_studio_bot</td><td>info@asapharmacademy.uz</td></tr>
<tr><th>Представитель<i>Vakil</i></th><td>Максимов Егор<i>Maksimov Egor</i></td><td><span class="blank w"></span></td></tr>
</tbody></table>
<div class="sign"><div><p class="who">Исполнитель / Ijrochi</p><p class="sl"><span class="blank w2"><span class="sig" data-sign="owner"></span></span> / Е. А. Максимов</p><p class="mp">подпись / imzo · М.П. при наличии / M.O‘. mavjud bo‘lsa</p></div><div><p class="who">Заказчик / Buyurtmachi</p><p class="sl"><span class="blank w2"></span> / ${B}</p><p class="mp">подпись / imzo · М.П. / M.O‘.</p></div></div></div>`;

const SIGN_MINI = `<div class="sign mini"><div><p class="sl">Исполнитель / Ijrochi <span class="blank w2"><span class="sig" data-sign="owner"></span></span> Е. А. Максимов</p></div><div><p class="sl">Заказчик / Buyurtmachi <span class="blank w2"></span></p></div></div>`;

/* Приложение 1: состав, этапы, приёмка. */
const COMPONENTS = [
  ["Сайт школы", "Maktab sayti", "Русский и узбекский, сначала под телефон: первый экран с записью на ближайший поток, курсы с ценой и датами, подбор курса за три вопроса, вебинары с расписанием, команда, отзывы (публикует админ), сертификат с проверкой по номеру, вопросы, заявка; страница каждого курса с программой и оплатой.", "Rus va o‘zbek tillarida, avvalo telefon uchun: eng yaqin oqimga yozilish bilan birinchi ekran, narxi va sanalari bilan kurslar, uch savolda kurs tanlash, jadvalli vebinarlar, jamoa, fikrlar (admin e’lon qiladi), raqam bo‘yicha tekshiriladigan sertifikat, savollar, ariza; har bir kursning dasturi va to‘lovi bilan sahifasi."],
  ["Платные курсы", "Pullik kurslar", "Конструктор курса в админке: модули, уроки (видео, эфир, текст с файлами, тест, задание), цена, скидка до даты, черновик и публикация. Два режима: поток с датами и открытием уроков по расписанию и запись с доступом на заданный срок. Бесплатные уроки-пробники.", "Admin paneldagi kurs konstruktori: modullar, darslar (video, efir, fayllar bilan matn, test, topshiriq), narx, sanagacha chegirma, qoralama va e’lon qilish. Ikki rejim: sanalar va darslarni jadval bo‘yicha ochish bilan oqim hamda belgilangan muddatga kirish bilan yozuv. Bepul sinov darslari."],
  ["Защита уроков", "Darslar himoyasi", "По разделу 5: шифрование видео (DRM), просмотр только оплатившим, водяной знак с именем курсанта на видео и PDF, один сеанс на аккаунт, журнал просмотров, закрытие доступа одной кнопкой.", "5-bo‘limga muvofiq: videoni shifrlash (DRM), faqat to‘lov qilganlarga ko‘rsatish, video va PDF’da kursant ismi bilan suv belgisi, akkauntga bitta seans, ko‘rishlar jurnali, kirishni bitta tugma bilan yopish."],
  ["Кабинет курсанта", "Kursant kabineti", "Вход по телефону с кодом в Telegram или SMS. Мои курсы и прогресс, продолжение с места остановки, материалы, тесты с порогом, задания с оценкой преподавателя, вопросы по уроку, расписание эфиров с напоминаниями, записи эфиров, оплаты, сертификат PDF с номером.", "Telefon orqali Telegram yoki SMS’dagi kod bilan kirish. Kurslarim va natija, to‘xtagan joydan davom ettirish, materiallar, chegarali testlar, o‘qituvchi baholaydigan topshiriqlar, dars bo‘yicha savollar, eslatmali efirlar jadvali, efir yozuvlari, to‘lovlar, raqamli PDF sertifikat."],
  ["Онлайн-трансляции", "Onlayn-translyatsiyalar", "Эфир преподавателя из браузера: камера и экран, чат и вопросы курсантов, поднятая рука. Смотрят только оплатившие, запись сама попадает в курс под той же защитой. Офлайн-потоки: расписание и отметка посещения.", "O‘qituvchining brauzerdan efiri: kamera va ekran, kursantlarning chati va savollari, qo‘l ko‘tarish. Faqat to‘lov qilganlar ko‘radi, yozuv o‘sha himoya bilan kursga o‘zi tushadi. Oflayn oqimlar: jadval va davomatni belgilash."],
  ["Админка со статистикой", "Statistikali admin panel", "Сводка: выручка к прошлому периоду, оплаты и рассрочки, воронка заявок по источникам, активные и «застрявшие» курсанты, досмотры уроков, тесты, посещение эфиров. Разделы: заявки, курсанты, курсы, потоки, эфиры, оплаты и возвраты, промокоды, сертификаты, отзывы, тексты сайта. Роли директора, менеджера и преподавателя, история действий.", "Xulosa: o‘tgan davrga nisbatan tushum, to‘lovlar va bo‘lib to‘lashlar, manbalar bo‘yicha arizalar voronkasi, faol va «to‘xtab qolgan» kursantlar, darslarni ko‘rib tugatish, testlar, efirlarga qatnashish. Bo‘limlar: arizalar, kursantlar, kurslar, oqimlar, efirlar, to‘lovlar va qaytarishlar, promokodlar, sertifikatlar, fikrlar, sayt matnlari. Direktor, menejer va o‘qituvchi rollari, harakatlar tarixi."],
  ["Оплата", "To‘lov", "Payme, Click, Uzum Bank (Uzcard, Humo, Visa через них), оплата сразу или двумя частями, промокоды, доступ открывается сам после оплаты; компаниям — счёт на юрлицо и доступ группе.", "Payme, Click, Uzum Bank (ular orqali Uzcard, Humo, Visa), darhol yoki ikki qismda to‘lash, promokodlar, to‘lovdan keyin kirish o‘zi ochiladi; kompaniyalarga yuridik shaxs uchun hisobvaraq va guruhga kirish."],
  ["ИИ-ассистент продаж", "Sotuv bo‘yicha SI yordamchisi", "Отвечает в Telegram, Instagram Direct и чате сайта на русском и узбекском по данным курсов из админки, подбирает курс, отвечает на возражения, выдаёт ссылку на оплату, сложный вопрос передаёт менеджеру.", "Telegram, Instagram Direct va sayt chatida rus va o‘zbek tillarida admin paneldagi kurslar ma’lumotlari asosida javob beradi, kurs tanlaydi, e’tirozlarga javob beradi, to‘lov havolasini beradi, murakkab savolni menejerga topshiradi."],
  ["Интеграции", "Integratsiyalar", "amoCRM или Bitrix24, заявки и оплаты в Telegram, Яндекс Метрика и Google Analytics, пиксели Meta и TikTok с целями «заявка» и «оплата».", "amoCRM yoki Bitrix24, arizalar va to‘lovlar Telegram’ga, Yandex Metrika va Google Analytics, «ariza» va «to‘lov» maqsadlari bilan Meta va TikTok piksellari."],
];

const STAGES = [
  ["1", "1-2", "Бриф, структура курсов, выбор видеосервиса и проверка защиты на iPhone, Android, Mac и Windows, сайт и вход по телефону", "Brif, kurslar tuzilmasi, videoservisni tanlash va himoyani iPhone, Android, Mac va Windows’da tekshirish, sayt va telefon orqali kirish"],
  ["2", "3-4", "Конструктор курсов, защищённый плеер, водяной знак, сеансы, кабинет курсанта", "Kurslar konstruktori, himoyalangan pleyer, suv belgisi, seanslar, kursant kabineti"],
  ["3", "5", "Оплаты, рассрочка, промокоды, доступы, корпоративные группы", "To‘lovlar, bo‘lib to‘lash, promokodlar, kirish huquqlari, korporativ guruhlar"],
  ["4", "6-7", "Онлайн-трансляции, кабинет преподавателя, админка со статистикой, сертификаты", "Onlayn-translyatsiyalar, o‘qituvchi kabineti, statistikali admin panel, sertifikatlar"],
  ["5", "8", "ИИ-ассистент, интеграции, перенос курсов, обучение команды, сдача", "SI yordamchisi, integratsiyalar, kurslarni ko‘chirish, jamoani o‘qitish, topshirish"],
];

const CHECKS = [
  ["Гость покупает курс с телефона, доступ открывается без менеджера.", "Mehmon kursni telefondan sotib oladi, kirish menejersiz ochiladi."],
  ["Урок не скачивается программами-загрузчиками; на iPhone и Android запись экрана даёт чёрный кадр; на компьютере на записи виден водяной знак с именем.", "Dars yuklab oluvchi dasturlar bilan yuklanmaydi; iPhone va Android’da ekranni yozib olish qora kadr beradi; kompyuterda yozuvda ism bilan suv belgisi ko‘rinadi."],
  ["Второй вход под тем же аккаунтом завершает первый сеанс.", "Xuddi shu akkaunt bilan ikkinchi kirish birinchi seansni yakunlaydi."],
  ["Эфир: преподаватель выходит из браузера, 30 зрителей, чат работает, запись появляется в курсе.", "Efir: o‘qituvchi brauzerdan chiqadi, 30 tomoshabin, chat ishlaydi, yozuv kursda paydo bo‘ladi."],
  ["Директор видит выручку, воронку и досмотры; менеджер не видит выручку.", "Direktor tushum, voronka va ko‘rib tugatishlarni ko‘radi; menejer tushumni ko‘rmaydi."],
  ["Сертификат проверяется по номеру на сайте.", "Sertifikat saytda raqam bo‘yicha tekshiriladi."],
  ["Всё на русском и узбекском, на телефоне без прокрутки вбок.", "Hammasi rus va o‘zbek tillarida, telefonda yon tomonga aylantirishsiz."],
];

const ANN = (n) => `<div class="ann">Приложение №&nbsp;${n} к Договору №&nbsp;${BS} от «${BS}» ${B} 2026 г.<br>${n}-ilova, 2026-yil «${BS}» ${B} dagi ${BS}-son Shartnomaga</div>`;

const APP1 = [
  ANN(1),
  `<div class="atitle"><h2>Состав Платформы, этапы и приёмка</h2><h2 lang="uz">Platforma tarkibi, bosqichlari va qabul qilish</h2></div>`,
  `<table class="t3"><tr><th>Часть<i>Qism</i></th><th>Что входит</th><th>Nimalar kiradi</th></tr>${COMPONENTS.map((c) => `<tr><td><b>${c[0]}</b><i>${c[1]}</i></td><td>${c[2]}</td><td>${c[3]}</td></tr>`).join("")}</table>`,
  `<div class="r h3"><div class="ru" lang="ru"><h3>Этапы (рабочие недели от начала срока по п.&nbsp;3.1)</h3></div><div class="uz" lang="uz"><h3>Bosqichlar (3.1-banddagi muddat boshidan ish haftalari)</h3></div></div>` +
  `<table class="t3"><tr><th>№</th><th>Недели<i>Haftalar</i></th><th>Что сдаём</th><th>Nimani topshiramiz</th></tr>${STAGES.map((s) => `<tr><td>${s[0]}</td><td>${s[1]}</td><td>${s[2]}</td><td>${s[3]}</td></tr>`).join("")}</table>`,
  `<div class="r h3"><div class="ru" lang="ru"><h3>Проверки при приёмке</h3></div><div class="uz" lang="uz"><h3>Qabul qilishdagi tekshiruvlar</h3></div></div>` +
  `<table class="t3"><tr><th>№</th><th>Проверка</th><th>Tekshiruv</th></tr>${CHECKS.map((c, i) => `<tr><td>${i + 1}</td><td>${c[0]}</td><td>${c[1]}</td></tr>`).join("")}</table>`,
  `<div class="r fn"><div class="ru" lang="ru">Не входят в Работы: съёмка и монтаж видео, наполнение курсов сверх материалов Заказчика, мобильное приложение, комната-семинар с голосом курсантов, оплата из-за рубежа, маркетинг и реклама. Оформляются отдельно.</div><div class="uz" lang="uz">Ishlarga kirmaydi: videoni suratga olish va montaj qilish, Buyurtmachi materiallaridan tashqari kurslarni to‘ldirish, mobil ilova, kursantlar ovozi bilan seminar xonasi, chet eldan to‘lov, marketing va reklama. Alohida rasmiylashtiriladi.</div></div>`,
  SIGN_MINI,
];

const APP2 = [
  ANN(2),
  `<div class="atitle"><h2>Стоимость, оплата и ежемесячные услуги</h2><h2 lang="uz">Narx, to‘lov va oylik xizmatlar</h2></div>`,
  `<table class="t3"><tr><th>№</th><th>Платёж<i>To‘lov</i></th><th class="num">Сумма<i>Summa</i></th><th>Когда<i>Qachon</i></th></tr>
<tr><td>1</td><td>Аванс 50%<i>50% avans</i></td><td class="num">1&nbsp;499,50&nbsp;$<i>${SUM(PRICE / 2)}</i></td><td>5 рабочих дней после подписания<i>imzolangandan keyin 5 ish kuni</i></td></tr>
<tr><td>2</td><td>Остаток 50%<i>Qolgan 50%</i></td><td class="num">1&nbsp;499,50&nbsp;$<i>${SUM(PRICE / 2)}</i></td><td>5 рабочих дней после Акта, до публикации<i>dalolatnomadan keyin 5 ish kuni, e’lon qilishdan oldin</i></td></tr>
<tr class="tot"><td></td><td>Итого, со скидкой от 3&nbsp;600&nbsp;$<i>Jami, 3&nbsp;600&nbsp;$ dan chegirma bilan</i></td><td class="num">2&nbsp;999&nbsp;$<i>${SUM(PRICE)}</i></td><td></td></tr></table>`,
  `<div class="r h3"><div class="ru" lang="ru"><h3>Ежемесячные услуги по выбору Заказчика (раздел 10)</h3></div><div class="uz" lang="uz"><h3>Buyurtmachi tanlovi bo‘yicha oylik xizmatlar (10-bo‘lim)</h3></div></div>` +
  `<table class="t3"><tr><th>№</th><th>Услуга</th><th>Xizmat</th><th class="num">В месяц<i>Oyiga</i></th></tr>
<tr><td>1</td><td>Работа ИИ-ассистента продаж: до 1&nbsp;500 диалогов в месяц, три канала</td><td>Sotuv bo‘yicha SI yordamchisi ishi: oyiga 1&nbsp;500 tagacha dialog, uchta kanal</td><td class="num">${AI}&nbsp;$<i>${SUM(AI)}</i></td></tr>
<tr><td>2</td><td>Техподдержка Платформы: сервер, резервные копии, обновления, правки до 12 часов в месяц, исправление ошибок по п.&nbsp;9.2</td><td>Platformaga texnik yordam: server, zaxira nusxalar, yangilanishlar, oyiga 12 soatgacha tuzatishlar, 9.2-band bo‘yicha xatolarni tuzatish</td><td class="num">${SUPPORT}&nbsp;$<i>${SUM(SUPPORT)}</i></td></tr></table>`,
  `<div class="r h3"><div class="ru" lang="ru"><h3>Расходы Заказчика поставщикам (п.&nbsp;2.5), ориентир</h3></div><div class="uz" lang="uz"><h3>Buyurtmachining yetkazib beruvchilarga xarajatlari (2.5-band), taxminan</h3></div></div>` +
  `<table class="t3"><tr><th>№</th><th>Что</th><th>Nima</th><th class="num">В месяц<i>Oyiga</i></th></tr>
<tr><td>1</td><td>Сервер Платформы в Республике Узбекистан</td><td>O‘zbekiston Respublikasidagi Platforma serveri</td><td class="num">от 30&nbsp;$<i>от ${SUM(30)}</i></td></tr>
<tr><td>2</td><td>Видеосервис с защитой и трансляциями, точная сумма после проверки на этапе 1</td><td>Himoya va translyatsiyalarga ega videoservis, aniq summa 1-bosqichdagi tekshiruvdan keyin</td><td class="num">≈110-270&nbsp;$<i>≈${nb(110 * RATE)}-${SUM(270)}</i></td></tr>
<tr><td>3</td><td>SMS с кодом входа, если вход не через Telegram; комиссии Payme, Click, Uzum</td><td>Kirish kodi bilan SMS, agar kirish Telegram orqali bo‘lmasa; Payme, Click, Uzum komissiyalari</td><td class="num">по тарифу<i>tarif bo‘yicha</i></td></tr></table>`,
  `<div class="r fn"><div class="ru" lang="ru">Суммы в долларах США, в сумах — справочно по курсу ${nb(RATE)} сум за 1&nbsp;$; счёт в сумах по курсу ЦБ Республики Узбекистан на дату счёта. Цены без НДС. Расходы поставщикам Заказчик платит им напрямую, через Исполнителя они не проходят.</div><div class="uz" lang="uz">Summalar AQSh dollarida, so‘mda — 1&nbsp;$ uchun ${nb(RATE)} so‘m kursida ma’lumot uchun; hisobvaraq hisobvaraq sanasidagi O‘zbekiston Respublikasi MB kursi bo‘yicha so‘mda. Narxlar QQSsiz. Yetkazib beruvchilarga xarajatlarni Buyurtmachi ularga to‘g‘ridan-to‘g‘ri to‘laydi, ular Ijrochi orqali o‘tmaydi.</div></div>`,
  SIGN_MINI,
];

const row = (x) =>
  x.h
    ? `<div class="r h"><div class="ru" lang="ru"><h2>${x.h[0]}</h2></div><div class="uz" lang="uz"><h2>${x.h[1]}</h2></div></div>`
    : `<div class="r"><div class="ru" lang="ru">${x[0]}</div><div class="uz" lang="uz">${x[1]}</div></div>`;

const TITLE = `<div class="title"><h1>ДОГОВОР №&nbsp;${BS}<span class="sub">на создание онлайн-платформы обучения</span></h1><h1 class="tuz" lang="uz">Onlayn o‘quv platformasini yaratish to‘g‘risida<span class="sub">${BS}-son SHARTNOMA</span></h1></div><div class="r pl"><div class="ru" lang="ru"><div class="place"><span>г. Ташкент</span><span>«${BS}» ${B} 2026 г.</span></div></div><div class="uz" lang="uz"><div class="place"><span>Toshkent sh.</span><span>2026-yil «${BS}» ${B}</span></div></div></div>`;

const PRE = `<div class="r pre"><div class="ru" lang="ru">Индивидуальный предприниматель <b>MAKSIMOV EGOR ANDREEVICH</b> (DevUz Studio), ПИНФЛ ${F("pinfl", "blank")}, действующий на основании свидетельства о государственной регистрации, именуемый в дальнейшем «Исполнитель», с одной стороны, и ${B} (ASAPHARM Academy), именуемое в дальнейшем «Заказчик», в лице ${B}, действующего на основании ${B}, с другой стороны, вместе «Стороны», заключили настоящий Договор о нижеследующем.</div><div class="uz" lang="uz">Yakka tartibdagi tadbirkor <b>MAKSIMOV EGOR ANDREEVICH</b> (DevUz Studio), JShShIR ${F("pinfl", "blank")}, davlat ro‘yxatidan o‘tkazilganlik to‘g‘risidagi guvohnoma asosida ish yurituvchi, keyingi o‘rinlarda «Ijrochi» deb yuritiladi, bir tomondan, va ${B} (ASAPHARM Academy), keyingi o‘rinlarda «Buyurtmachi» deb yuritiladi, ${B} asosida ish yurituvchi ${B} timsolida, ikkinchi tomondan, birgalikda «Tomonlar», quyidagilar haqida ushbu Shartnomani tuzdilar.</div></div>`;

const PARAF = `<div class="paraf"><span>Исполнитель / Ijrochi <span class="blank"><span class="sig" data-sign="owner"></span></span></span><span>Заказчик / Buyurtmachi <span class="blank"></span></span></div>`;

// Блоки по порядку; "|" — начать новый лист.
const BODY = [];
for (let i = 0; i < T.length; i++) {
  if (T[i].h && T[i + 1] && !T[i + 1].h) { BODY.push(row(T[i]) + row(T[i + 1])); i++; }
  else if (T[i].h && i === T.length - 1) BODY.push(row(T[i]) + REQ);
  else BODY.push(row(T[i]));
}
const BLOCKS = [TITLE, PRE, ...BODY, "|", ...APP1, "|", ...APP2];

const greenwellCss = (await import("node:fs")).readFileSync(new URL("../greenwell-dogovor.html", import.meta.url), "utf8").match(/<style>([\s\S]*?)<\/style>/)[1];
const css = greenwellCss.replace(/\/\* Договор с Greenwell[\s\S]*?\*\//, "/* Стили — как у договора Greenwell (kp/greenwell-dogovor.html). */");

const page = (sheets) => `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Договор ASAPHARM Academy: онлайн-платформа обучения · DevUz Studio</title>
<link rel="stylesheet" href="letterhead.css">
<!-- Собрано kp/asapharm/dogovor.mjs: правка текста — там, не здесь. -->
<style>${css}</style>
</head>
<body>
${sheets.map((s) => `<section class="sheet">\n${s.join("")}\n${PARAF}\n</section>`).join("\n\n")}

<script src="letterhead.js"></script>
</body>
</html>
`;

const KP = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(KP, "asapharm-dogovor.html");

// Раскладка по листам: кладём блоки, пока лист не перерос A4.
async function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const { readdirSync } = await import("node:fs");
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || "/opt/pw-browsers";
  if (!existsSync(root)) return undefined;
  for (const dir of readdirSync(root).filter((d) => d.startsWith("chromium-")).sort().reverse())
    for (const layout of ["chrome-linux/chrome", "chrome-linux64/chrome"])
      if (existsSync(join(root, dir, layout))) return join(root, dir, layout);
  return undefined;
}
const browser = await chromium.launch({ executablePath: await chromiumPath(), args: ["--no-sandbox"] });
const tab = await browser.newPage();
const A4 = (297 / 25.4) * 96;
const sheets = [[]];
writeFileSync(OUT, page([[]]));
await tab.goto(`file://${OUT}`, { waitUntil: "load" });
await tab.evaluate(() => document.fonts.ready);

const put = (html, keepIfOver) =>
  tab.evaluate(
    ({ html, a4, keepIfOver }) => {
      const sheet = document.querySelector(".sheet:last-of-type");
      const paraf = sheet.querySelector(".paraf");
      const probe = document.createElement("div");
      probe.innerHTML = html;
      const nodes = [...probe.childNodes];
      nodes.forEach((n) => sheet.insertBefore(n, paraf));
      const ok = sheet.scrollHeight <= a4 + 1;
      if (!ok && !keepIfOver) nodes.forEach((n) => n.remove());
      return ok;
    },
    { html, a4: A4, keepIfOver },
  );
const newSheet = async () => {
  sheets.push([]);
  await tab.evaluate((paraf) => {
    const s = document.createElement("section");
    s.className = "sheet";
    document.querySelector(".sheet:last-of-type").after(s);
    s.appendChild(document.querySelector(".lh-head").cloneNode(true));
    s.insertAdjacentHTML("beforeend", paraf);
  }, PARAF);
};

for (const b of BLOCKS) {
  if (b === "|") { if (sheets.at(-1).length) await newSheet(); continue; }
  if (await put(b, false)) { sheets.at(-1).push(b); continue; }
  await newSheet();
  if (!(await put(b, true))) console.error("Блок не влезает и на пустой лист:", b.slice(0, 80));
  sheets.at(-1).push(b);
}
await browser.close();
writeFileSync(OUT, page(sheets));
console.log(`${OUT}: листов ${sheets.length}`);
