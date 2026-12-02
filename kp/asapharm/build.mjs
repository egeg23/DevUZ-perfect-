// Два КП для ASAPHARM Academy (asapharmacademy.uz) на одних цифрах:
// разовая оплата и подписка. Владелец, 27.11.2026: «2 коммерческих
// предложения для проекта asapharm… Вариант с разовой оплатой… Вариант с
// оплатой по подписке… По сайту думаю ценник со всеми допами для онлайн
// курсов, защитой от записи экрана и скачивания должна быть до 2500$,
// остальное посчитай исходя из нашего прайса по маркетингу и средней
// стоимости разработки по проектам».
//
// Откуда числа:
//   вся разработка 3 600 $ одной суммой — слово владельца, 27.11.2026:
//     «давай 3600$ цену за сайт со всеми допами для школы курсов,
//     личными кабинетами курсантов, онлайн трансляций» (до этого — 2 500 $;
//     оплаты, ИИ-ассистент, интеграции, защита видео — тоже внутри);
//   ИИ-ассистент в месяц — тариф «Про» ИИ-сотрудника, 2 490 000 сум
//     (lib/ai-staff/plans.ts);
//   маркетинг — content/marketing.ts (прайс крупного агентства минус 10%),
//     по курсу USD_RATE = 11 850 (content/company.ts);
//   −5% при оплате трёх месяцев вперёд — PREPAY_DISCOUNT, комиссия 10% с
//     бюджета и НДС 12% систем — AD_COMMISSION, AD_VAT.
//
// Пересобрать:
//   node kp/asapharm/build.mjs
//   node scripts/kp-pdf.mjs kp/asapharm-razovo.html kp/asapharm-razovo.pdf
//   node scripts/kp-pdf.mjs kp/asapharm-podpiska.html kp/asapharm-podpiska.pdf
//   node scripts/kp-pdf.mjs kp/asapharm-sait.html kp/asapharm-sait.pdf

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const RATE = 11_850;
const usd = (uzs) => Math.round(uzs / RATE);

// Владелец, 02.12.2026: «По сайту делаем КП со скидкой 2999$ (с учетом
// скидки вместо 3600$)… Блок "Путь досье" убираем полностью. Делаем админку
// и полноценный сервис для курсов (с защитой от скачивания и записью
// экрана)… потоковую трансляцию от учителя к ученику, личные кабинеты,
// админку со статистикой, возможностью делать платные курсы с просмотром
// только на сайте с защитой».
const DEV = [
  { t: "Сайт школы", d: "На русском и узбекском, сначала под телефон: первый экран с записью на ближайший поток, курсы, подбор курса за три вопроса, вебинары с расписанием, команда, отзывы, сертификаты с проверкой по номеру и заявка" },
  { t: "Платные курсы с защитой", d: "Вы сами собираете курс в админке: модули, видеоуроки, материалы, тесты, цена. Урок смотрят только на сайте и только оплатившие: видео зашифровано (DRM), кнопки «Скачать» нет, поверх идёт водяной знак с именем курсанта, один аккаунт работает на одном устройстве за раз" },
  { t: "Личный кабинет курсанта", d: "Свои курсы и расписание, уроки с места, где остановился, материалы и тесты, прогресс по модулям, записи прошедших трансляций, оплаты, сертификат после окончания. Вход по телефону, без паролей" },
  { t: "Онлайн-трансляции", d: "Преподаватель выходит в эфир из браузера: камера, экран с презентацией, чат и вопросы курсантов, поднятая рука. Смотрят только оплатившие, запись сама ложится в кабинет под той же защитой. Офлайн-потоки: расписание и отметка посещения" },
  { t: "Админка со статистикой", d: "Сводка: выручка, оплаты, заявки и откуда они, сколько курсантов учится и кто застрял. По курсу: досмотры уроков, тесты, посещение эфиров. Курсы, потоки, доступы, промокоды, роли директора, менеджера и преподавателя, история действий" },
  { t: "Оплата всеми способами", d: "Payme, Click, Uzum Bank, карты Uzcard, Humo и Visa через них. Оплата сразу или частями, промокоды. Оплатил: доступ к курсу открывается сам, вам приходит уведомление" },
  { t: "ИИ-ассистент продаж", d: "Знает ваши курсы, цены и даты. Отвечает круглосуточно в Telegram, Instagram Direct и на сайте на русском и узбекском, подбирает курс, отвечает на возражения и присылает ссылку на оплату. Сложный вопрос передаёт менеджеру с перепиской" },
  { t: "Интеграции", d: "CRM (amoCRM или Bitrix24), заявки и оплаты в Telegram, Яндекс Метрика и Google Analytics, пиксели Meta и TikTok, цели для рекламы" },
];
const DEV_FULL = 3600;
const DEV_SUM = 2999; // со скидкой, по слову владельца

const TECH = [
  { t: "Работа ИИ-ассистента", d: "до 1 500 диалогов в месяц, три канала, старшая модель", p: usd(2_490_000) },
  { t: "Техподдержка платформы", d: "сервер, резервные копии, обновления, правки, до 12 часов работ в месяц", p: 250 },
];
const TECH_SUM = TECH.reduce((s, x) => s + x.p, 0);

const MKT = [
  { t: "Контент и соцсети", d: "контент-стратегия, Instagram, TikTok и YouTube: 4 съёмки преподавателей, 8 роликов, 4 поста и 30 сторис в месяц, ролики и картинки нейросетями, тексты на русском и узбекском", m: usd(23_256_000), f: usd(35_856_000) },
  { t: "Таргет в Instagram и Facebook", d: "медиаплан, 4 креатива в месяц, ретаргетинг, заявки сразу в CRM", m: usd(7_200_000), f: usd(9_000_000), ads: true },
  { t: "iMe Ads и реклама в Telegram", d: "фармацевтические и медицинские каналы, креативы, ведение", m: usd(2_970_000), f: usd(4_410_000), ads: true },
  { t: "Google Ads и Яндекс Директ", d: "контекстная реклама по запросам «курсы регистрации лекарств», «фармаконадзор» и похожим, ведение и оптимизация", m: usd(9_315_000), f: usd(12_195_000), ads: true },
  { t: "Маркетинг-сопровождение", d: "все каналы одним планом, планёрка раз в неделю, отчёт: заявки, цена заявки, записи на курс", m: usd(9_000_000), f: usd(9_000_000) },
];
const MKT_M = MKT.reduce((s, x) => s + x.m, 0);
const MKT_F = MKT.reduce((s, x) => s + x.f, 0);

const PREPAY = 0.05;
const AD_START = 500; // на канал
const AD_CH = MKT.filter((x) => x.ads).length;
const AD_BUDGET = AD_START * AD_CH;
const AD_VAT = Math.round(AD_BUDGET * 0.12);
const AD_FEE = Math.round(AD_BUDGET * 0.1);

// Разработка и маркетинг — отдельными счетами (владелец, 27.11.2026:
// «Раздели маркетинг и разработку»): у каждой части своя сумма и свои
// условия, клиент может взять одну без другой.
// Разово: разработка одним платежом; маркетинг — три месяца вперёд минус 5%.
const MKT_Q = MKT_F + MKT_M * 2;
const MKT_DISC = Math.round(MKT_Q * PREPAY);
const MKT_ONE = MKT_Q - MKT_DISC;

// Подписка: разработка частями за 12 месяцев +15%, маркетинг помесячно.
const MONTHS = 12;
const DEV_SUB = Math.ceil((DEV_SUM * 1.15) / MONTHS);
const DEV_SAVE = DEV_SUB * MONTHS - DEV_SUM;

const n = (x) => x.toLocaleString("ru-RU").replace(/[\s\u00a0\u202f]/g, "\u00a0");
const $ = (x) => `${n(x)}\u00a0$`;
// Сумы рядом с долларами (владелец, 02.12.2026): по курсу RATE, в счёте — курс ЦБ на дату счёта.
const S = (x) => `${n(Math.round(x * RATE))}\u00a0сум`;
const $s = (x) => `${$(x)} (${S(x)})`;
const C = (x, tail = "") => `${$(x)}${tail}<span class="uzs">${S(x)}${tail}</span>`;

const HEAD = (title) => `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} · DevUz Studio</title>
<link rel="stylesheet" href="letterhead.css">
<!-- Собрано kp/asapharm/build.mjs: правка цифр — там, не здесь. -->
<style>
  td.grp { background: #f6f7f8; font-weight: 600; }
  .uzs { display: block; font-size: 7.5pt; font-weight: 400; color: rgba(0,0,0,.6); white-space: nowrap; }
  td small { display: block; color: rgba(0,0,0,.7); font-size: 8.5pt; }
  .who { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; margin: 2mm 0 3mm; }
  .who div { border: 1px solid rgba(0,0,0,.25); border-radius: 2mm; padding: 2.5mm 3mm; font-size: 9pt; }
  .who b { display: block; font-size: 10pt; }
  .big { margin: 2mm 0 3mm; padding: 3.5mm 4mm; border: 2px solid #000; border-radius: 2mm; }
  .big p { margin: 0 0 1.5mm; } .big p:last-child { margin: 0; }
  .big .sum { font-size: 18pt; font-weight: 600; }
  .soft { margin: 2mm 0 3mm; padding: 3mm 4mm; background: #f4f6f9; border-radius: 2mm; }
  .soft p { margin: 0 0 1.5mm; } .soft p:last-child { margin: 0; }
</style>
</head>
<body>
`;

const STEPS = `<h2>Как идём</h2>
  <ul>
    <li><b>Разработка:</b> недели 1-8: сайт, курсы с защитой, кабинет курсанта, трансляции, админка, оплаты, ассистент, интеграции. Принимаете по частям на тестовом адресе, на 8-й неделе запуск.</li>
    <li><b>Маркетинг:</b> неделя 1 — бриф, доступы, контент-стратегия, медиаплан, контент с первой недели. Реклама ведёт на платформу с её запуска, до него — на ваш нынешний сайт и в Telegram. Раз в месяц — отчёт по заявкам и записям.</li>
  </ul>`;

const PROT_HTML = `  <h2 style="margin-top:6mm">Защита уроков: смотреть можно, унести нельзя</h2>
  <div class="soft">
    <p><b>Скачивание.</b> Урок не лежит на сайте файлом: он порезан на короткие куски, каждый зашифрован (DRM, как у онлайн-кинотеатров), ключ выдаётся только курсанту, который вошёл в кабинет и оплатил курс, и только на время просмотра. Кнопки «Скачать» нет, программы-загрузчики получают набор зашифрованных кусков.</p>
    <p><b>Запись экрана.</b> На iPhone, iPad, в Safari на Mac и на большинстве телефонов Android запись экрана и снимок дают чёрный кадр вместо урока: это делает сама система устройства. На компьютере с Windows это зависит от браузера, поэтому там работает вторая линия.</p>
    <p><b>Вторая линия.</b> Поверх видео идёт водяной знак с именем и телефоном курсанта, он двигается по кадру. Один аккаунт работает на одном устройстве за раз. Если запись всё же появится в сети, по знаку видно, чей это аккаунт, и доступ закрывается одной кнопкой.</p>
    <p>Честно: снять экран второй камерой не запретит ни одна школа в мире. Но такая запись плохого качества и с именем того, кто снимал.</p>
  </div>

`;

const INTRO = (title, sub) => `<section class="sheet">
  <h1>${title}</h1>
  <p class="subtitle">${sub}</p>
  <div class="place"><span>г. Ташкент</span><span>2 декабря 2026 г.</span></div>

  <h2>Что делаем</h2>
  <p>Своя платформа академии, где люди узнают о курсе, записываются, платят и учатся офлайн или онлайн, и маркетинг, который приводит на неё слушателей. Две части, у каждой свой ответственный и свой счёт: можно взять обе или одну.</p>
  <div class="who">
    <div><b>Техническая часть · Егор</b>Платформа курсов, видеоуроки и материалы, оплата, ИИ-ассистент продаж, интеграции и работа сервиса.</div>
    <div><b>Маркетинг · Александр</b>Контент-стратегия, Instagram, TikTok и YouTube, реклама в Instagram, iMe Ads, Google Ads и Яндекс Директ, заявки на обучение.</div>
  </div>

  ${STEPS}
</section>

<section class="sheet">
  <h2 style="margin-top:6mm">Техническая часть: разработка</h2>
  <table>
    <tr><th>Что</th><th class="num" style="width:22mm">Цена</th></tr>
    ${DEV.map((x) => `<tr><td><b>${x.t}</b><small>${x.d}</small></td><td class="num">входит</td></tr>`).join("\n    ")}
    <tr><td><b>Вся разработка одной суммой</b>, 7-8 недель. Со скидкой, вместо ${$s(DEV_FULL)}</td><td class="num"><s>${$(DEV_FULL)}</s><br><b>${C(DEV_SUM)}</b></td></tr>
  </table>
</section>
`;

const MONTHLY = `<section class="sheet">
${PROT_HTML}
  <h2>Техническая часть: каждый месяц</h2>
  <table>
    <tr><th>Что</th><th class="num" style="width:22mm">В месяц</th></tr>
    ${TECH.map((x) => `<tr><td><b>${x.t}</b><small>${x.d}</small></td><td class="num">${C(x.p)}</td></tr>`).join("\n    ")}
    <tr><td><b>Итого</b></td><td class="num"><b>${C(TECH_SUM)}</b></td></tr>
  </table>

  <h2>Ваши расходы, в цену не входят</h2>
  <table>
    <tr><td>Сервер платформы</td><td class="num">от ${C(30, " в месяц").replace("<span class=\"uzs\">", "<span class=\"uzs\">от ")}</td></tr>
    <tr><td>Видеосервис с защитой и трансляциями</td><td class="num">по тарифу сервиса, зависит от часов видео и числа зрителей</td></tr>
    <tr><td>Домен asapharmacademy.uz</td><td class="num">у вас уже есть</td></tr>
    <tr><td>Payme, Click, Uzum</td><td class="num">комиссия по договору</td></tr>
  </table>
</section>

<section class="sheet">
  <h2 style="margin-top:6mm">Маркетинг</h2>
  <p>Первый месяц дороже: в него входят контент-стратегия, оформление страниц, медиаплан и настройка рекламных кабинетов.</p>
  <table>
    <tr><th>Что</th><th class="num" style="width:22mm">1-й месяц</th><th class="num" style="width:22mm">Дальше</th></tr>
    ${MKT.map((x) => `<tr><td><b>${x.t}</b><small>${x.d}</small></td><td class="num">${C(x.f)}</td><td class="num">${C(x.m)}</td></tr>`).join("\n    ")}
    <tr><td><b>Итого маркетинг</b></td><td class="num"><b>${C(MKT_F)}</b></td><td class="num"><b>${C(MKT_M)}</b></td></tr>
  </table>

  <h2>Рекламный бюджет: отдельно, платите площадкам</h2>
  <table>
    <tr><td>Советуем на старт: ${$s(AD_START)} на каждый рекламный канал (${AD_CH} канала)</td><td class="num">${C(AD_BUDGET)}</td></tr>
    <tr><td>НДС 12%, который начисляют рекламные системы</td><td class="num">${C(AD_VAT)}</td></tr>
    <tr><td>Наша комиссия 10% от бюджета</td><td class="num">${C(AD_FEE)}</td></tr>
  </table>
  <p>Бюджет можно менять каждый месяц: увеличиваем там, где заявка дешевле.</p>

  <div class="soft"><p><b>Платформа и маркетинг у одной команды:</b> пока идёт договор на маркетинг, исправления платформы и доработки для поиска делаем без доплаты. Все заявки с рекламы, соцсетей и ассистента приходят в одну CRM с пометкой канала: видно, что приносит записи на курс.</p></div>
</section>
`;

const SIGNOFF = `<div class="signoff"><div>С уважением,<br><b>Егор Максимов</b>, DevUz Studio<br><span class="muted small">ИП MAKSIMOV EGOR ANDREEVICH</span></div><div style="text-align:center"><span class="line"><span class="sig" data-sign="owner"></span>&nbsp;</span><span class="muted small cap">подпись</span></div></div>`;

const CONTACTS = `<div class="note">Telegram: <b>t.me/Devuz_studio_bot</b> · <b>+998 90 912-05-78</b> (Александр) · <b>+7 923 233-00-37</b> (Егор)</div>`;

const PARTS_CSS = `<style>
  .parts { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; margin: 2mm 0 3mm; }
  .parts > div { border: 2px solid #000; border-radius: 2mm; padding: 3mm 3.5mm; font-size: 9pt; }
  .parts h3 { margin: 0 0 1.5mm; font-size: 11pt; }
  .parts .sum { display: block; margin: 1mm 0 1.5mm; font-size: 17pt; font-weight: 600; }
  .parts p { margin: 0 0 1.5mm; } .parts p:last-child { margin: 0; }
  .parts table { font-size: 8.5pt; margin: 0 0 2mm; }
</style>`;

const ONE_SHEET = `<section class="sheet">
  ${PARTS_CSS}
  <h2 style="margin-top:6mm">Стоимость при разовой оплате</h2>
  <p>Разработка и маркетинг — отдельными счетами: можно заказать вместе или только одну часть.</p>
  <div class="parts">
    <div>
      <h3>Разработка · Егор</h3>
      <span class="sum">${C(DEV_SUM)}</span>
      <p>Одним платежом, со скидкой вместо ${$s(DEV_FULL)}: сайт школы, платные курсы с защитой, кабинет курсанта, онлайн-трансляции, админка со статистикой, оплаты, ИИ-ассистент, интеграции. Срок 7-8 недель.</p>
      <p>После запуска — <b>${$s(TECH_SUM)} в месяц</b>: ИИ-ассистент ${$s(TECH[0].p)} и техподдержка ${$s(TECH[1].p)}.</p>
      <p>Без рассрочки дешевле подписки на ${$s(DEV_SAVE)}.</p>
    </div>
    <div>
      <h3>Маркетинг · Александр</h3>
      <span class="sum">${C(MKT_ONE)}</span>
      <table>
        <tr><td>Первый месяц</td><td class="num">${C(MKT_F)}</td></tr>
        <tr><td>Второй и третий</td><td class="num">${C(MKT_M * 2)}</td></tr>
        <tr><td>Скидка 5% за три месяца вперёд</td><td class="num">−${C(MKT_DISC)}</td></tr>
      </table>
      <p>С четвёртого месяца — <b>${$s(MKT_M)} в месяц</b>. Рекламный бюджет площадкам — отдельно.</p>
    </div>
  </div>

  <h2>Оплата и гарантия</h2>
  <ul>
    <li>Разработка — одним платежом до начала работ, маркетинг — за три месяца вперёд. Счёт в сумах по курсу ЦБ на дату счёта (суммы в сумах в КП — по курсу ${n(RATE)} сум за 1 $), по оферте <b>devuz.studio/ru/offer</b>. Исполнитель: ИП MAKSIMOV EGOR ANDREEVICH (DevUz Studio).</li>
    <li>30 дней после запуска ошибки исправляем бесплатно, дальше — в рамках техподдержки. Платформа и код ваши с первого дня запуска.</li>
    <li>Рекламные кабинеты, страницы в соцсетях и данные курсантов оформлены на вас.</li>
  </ul>
  ${SIGNOFF}
  ${CONTACTS}
</section>
`;

const SUB_SHEET = `<section class="sheet">
  ${PARTS_CSS}
  <h2 style="margin-top:6mm">Стоимость по подписке</h2>
  <p>Без крупного платежа в начале. Разработка и маркетинг — отдельными счетами: можно заказать вместе или только одну часть.</p>
  <div class="parts">
    <div>
      <h3>Разработка · Егор</h3>
      <span class="sum">${C(DEV_SUB, " в месяц")}</span>
      <p>12 месяцев: ${$s(DEV_SUM)} (со скидкой вместо ${$s(DEV_FULL)}) + 15% за рассрочку. Сайт школы, платные курсы с защитой, кабинет курсанта, онлайн-трансляции, админка со статистикой, оплаты, ИИ-ассистент, интеграции. Срок 7-8 недель.</p>
      <p>С запуска платформы добавляется <b>${$s(TECH_SUM)} в месяц</b>: ИИ-ассистент ${$s(TECH[0].p)} и техподдержка ${$s(TECH[1].p)}.</p>
    </div>
    <div>
      <h3>Маркетинг · Александр</h3>
      <span class="sum">${C(MKT_M, " в месяц")}</span>
      <p>Первый месяц — ${$s(MKT_F)}: в нём стратегия, оформление и настройка рекламы. Платёж в начале каждого месяца, договор от трёх месяцев.</p>
      <p>Рекламный бюджет площадкам — отдельно.</p>
    </div>
  </div>

  <h2>Условия подписки</h2>
  <ul>
    <li>Счёт в сумах по курсу ЦБ на дату счёта (суммы в сумах в КП — по курсу ${n(RATE)} сум за 1 $), по оферте <b>devuz.studio/ru/offer</b>. Исполнитель: ИП MAKSIMOV EGOR ANDREEVICH (DevUz Studio).</li>
    <li>Разработка: договор на 12 месяцев. Платформа и код переходят вам, когда оплачена вся разработка. Захотите закончить раньше — доплачиваете остаток, и платформа ваша.</li>
    <li>Маркетинг: каналы можно менять раз в месяц, убрать или добавить, сумма пересчитывается.</li>
    <li>Пока идёт подписка, ошибки платформы исправляем бесплатно. Рекламные кабинеты, страницы в соцсетях и данные курсантов оформлены на вас.</li>
  </ul>
  ${SIGNOFF}
  ${CONTACTS}
</section>
`;

const SITE_KP = `<section class="sheet">
  <h1>Онлайн-школа ASAPHARM Academy</h1>
  <p class="subtitle">коммерческое предложение DevUz Studio · сайт и сервис курсов</p>
  <div class="place"><span>г. Ташкент</span><span>2 декабря 2026 г.</span></div>

  <h2>Что входит</h2>
  <p>Свой сервис академии: человек записывается, платит и учится у вас на сайте. Курсы, курсанты и видео остаются у вас.</p>
  <table>
    <tr><th>Что</th><th class="num" style="width:22mm">Цена</th></tr>
    ${DEV.map((x) => `<tr><td><b>${x.t}</b><small>${x.d}</small></td><td class="num">входит</td></tr>`).join("\n    ")}
    <tr><td><b>Всё вместе</b>, 7-8 недель, со скидкой вместо <s>${$(DEV_FULL)}</s>. В сумах: <b>${S(DEV_SUM)}</b></td><td class="num"><b>${$(DEV_SUM)}</b></td></tr>
  </table>
</section>

<section class="sheet">
  <div class="big" style="margin-top:4mm">
    <p>Стоимость со скидкой</p>
    <p class="sum">${$(DEV_SUM)} <span style="font-size:11pt;font-weight:400">вместо <s>${$(DEV_FULL)}</s></span><span class="uzs" style="font-size:10pt;margin-top:-1mm">${S(DEV_SUM)} вместо <s>${S(DEV_FULL)}</s></span></p>
  </div>
${PROT_HTML.replace(' style="margin-top:6mm"', "")}
  <h2>После запуска, каждый месяц</h2>
  <table>
    <tr><th>Что</th><th class="num" style="width:22mm">В месяц</th></tr>
    ${TECH.map((x) => `<tr><td><b>${x.t}</b><small>${x.d}</small></td><td class="num">${C(x.p)}</td></tr>`).join("\n    ")}
    <tr><td><b>Итого</b></td><td class="num"><b>${C(TECH_SUM)}</b></td></tr>
  </table>

  <h2>Ваши расходы, в цену не входят</h2>
  <table>
    <tr><td>Сервер платформы</td><td class="num">от ${C(30, " в месяц").replace("<span class=\"uzs\">", "<span class=\"uzs\">от ")}</td></tr>
    <tr><td>Видеосервис с защитой и трансляциями</td><td class="num">по тарифу сервиса, зависит от часов видео и числа зрителей</td></tr>
    <tr><td>Домен asapharmacademy.uz</td><td class="num">у вас уже есть</td></tr>
    <tr><td>Payme, Click, Uzum</td><td class="num">комиссия по договору</td></tr>
  </table>
</section>

<section class="sheet">
  <h2 style="margin-top:6mm">Как идём</h2>
  <ul>
    <li><b>Недели 1-2:</b> бриф, структура курсов, дизайн сайта и кабинета. Показываем на тестовом адресе.</li>
    <li><b>Недели 3-5:</b> курсы с защитой, кабинет курсанта, админка, оплаты.</li>
    <li><b>Недели 6-7:</b> трансляции, статистика, ИИ-ассистент, интеграции.</li>
    <li><b>Неделя 8:</b> переносим ваши курсы, учим команду, запуск.</li>
  </ul>

  <h2>Оплата и гарантия</h2>
  <ul>
    <li>50% в начале, 50% перед запуском. Счёт в сумах по курсу ЦБ на дату счёта (суммы в сумах в КП — по курсу ${n(RATE)} сум за 1 $), по оферте <b>devuz.studio/ru/offer</b>. Исполнитель: ИП MAKSIMOV EGOR ANDREEVICH (DevUz Studio).</li>
    <li>30 дней после запуска ошибки исправляем бесплатно. Сервис и код ваши после полной оплаты.</li>
    <li>Данные курсантов и видео хранятся на ваших аккаунтах.</li>
  </ul>
  ${SIGNOFF}
  ${CONTACTS}
</section>
`;

const END = `<script src="letterhead.js"></script>
</body>
</html>
`;

const kp = fileURLToPath(new URL("..", import.meta.url));
writeFileSync(join(kp, "asapharm-razovo.html"),
  HEAD("ASAPHARM Academy: разовая оплата") +
  INTRO("Платформа и маркетинг для ASAPHARM Academy", "коммерческое предложение DevUz Studio · вариант 1: разовая оплата") +
  MONTHLY + ONE_SHEET + END);
writeFileSync(join(kp, "asapharm-podpiska.html"),
  HEAD("ASAPHARM Academy: подписка") +
  INTRO("Платформа и маркетинг для ASAPHARM Academy", "коммерческое предложение DevUz Studio · вариант 2: подписка") +
  MONTHLY + SUB_SHEET + END);
writeFileSync(join(kp, "asapharm-sait.html"),
  HEAD("ASAPHARM Academy: онлайн-школа") + SITE_KP + END);

console.log({ DEV_SUM, TECH_SUM, MKT_F, MKT_M, AD_BUDGET, AD_VAT, AD_FEE, MKT_ONE, MKT_DISC, DEV_SUB, DEV_SAVE });
