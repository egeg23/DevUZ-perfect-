import type { Locale } from "@/lib/i18n";

/**
 * Тексты бота.
 *
 * Отдельно от словаря сайта: у бота другая аудитория первого касания. На
 * сайт человек приходит по ссылке и уже видел, чем мы занимаемся; в бота он
 * может попасть по чужой пересылке и не знать о студии ничего. Поэтому здесь
 * не «продолжение интерфейса», а самостоятельное первое сообщение.
 *
 * Внутренних сведений тут нет и быть не должно: команду `/start` может
 * нажать кто угодно.
 */
export type BotCopy = {
  /** Первое сообщение случайному человеку, нажавшему «Старт». */
  welcome: string;
  /** Разговор с сайта не поднялся: токен протух или уже использован. */
  resumeLost: string;
  /** Заявка по этому разговору уже у менеджера. */
  alreadySent: (requestNo: string) => string;
  /** Гарантия не сработала — скидка подтверждена. */
  discount: string;
  /**
   * Первое сообщение тому, кто пришёл по ссылке с сайта, пока шёл таймер
   * первой минуты: скидка 30% закреплена. Вместо обычного приветствия — в
   * нём обещание двадцати секунд, а скидка у человека уже есть.
   */
  minuteWon: string;
  /** Пришёл по такой ссылке, но минута уже вышла: действует гарантия двадцати секунд. */
  minuteLate: string;
  /** Ответ не получился. */
  error: string;
  /**
   * Модель не ответила (кончились деньги, лежит дорога): слова клиента уже
   * у владельца и руководителя «📩 Обращением в бота», ответит человек.
   */
  later: string;
  /**
   * Сообщений слишком много подряд: модель не зовём, клиенту — одна
   * короткая просьба подождать (lib/qualify/bot-flood.ts).
   */
  slowDown: string;
  /** Непонятная команда в личке. */
  unknown: string;
  /** Короткая публичная справка. */
  help: string;
  /** Разговор сброшен по просьбе клиента. */
  reset: string;
  /**
   * Пометка о переходе с сайта, которая уходит в историю модели.
   *
   * Раньше она была русской для всех. Для модели это последняя реплика в
   * переписке, и правило «пиши на языке собеседника» срабатывало по ней:
   * китаец, начавший разговор на /zh, получал в Telegram ответ по-русски.
   * Поэтому пометка на языке разговора, а в системном промпте отдельно
   * сказано, что это служебная строка, а не слова клиента.
   */
  resumeMarker: string;
  /** То же для клиента, который пришёл с витрины, отправив бриф. */
  briefMarker: string;
};

const ru: BotCopy = {
  welcome: [
    "👋 <b>DevUz Studio</b> — разработка полного цикла в Ташкенте.",
    "",
    "Менеджер уже здесь и ждёт ваше сообщение. Сайты, мобильные приложения, маркетплейсы, сервисы доставки, AI-продукты на LLM и RAG.",
    "",
    "⚡️ Отвечаем за 20 секунд, круглосуточно. Не уложимся — скидка 30% на проект.",
    "",
    "Расскажите своими словами, что нужно сделать.",
  ].join("\n"),
  resumeLost: [
    "Здравствуйте! Разговор с сайта не подтянулся — видимо, прошло слишком много времени.",
    "",
    "Ничего страшного: напишите в двух словах, что нужно сделать, и продолжим отсюда.",
  ].join("\n"),
  alreadySent: (requestNo) =>
    [
      `Ваша заявка <b>${requestNo}</b> уже у менеджера — он напишет вам сюда.`,
      "",
      "Если хотите что-то добавить или уточнить, пишите прямо здесь: всё дойдёт вместе с заявкой.",
    ].join("\n"),
  discount: "Извините, в 20 секунд мы не уложились — скидка <b>30%</b> за вами. Менеджер её учтёт.",
  minuteWon: [
    "👋 <b>DevUz Studio</b> — разработка полного цикла в Ташкенте.",
    "",
    "🎁 Вы успели в первую минуту — скидка <b>30%</b> на проект закреплена за вами. Менеджер учтёт её в расчёте.",
    "",
    "Расскажите своими словами, что нужно сделать.",
  ].join("\n"),
  minuteLate: [
    "👋 <b>DevUz Studio</b> — разработка полного цикла в Ташкенте.",
    "",
    "⏱ Минута на скидку уже вышла, но гарантия в силе: отвечаем за 20 секунд, круглосуточно. Не уложимся — скидка 30% на проект.",
    "",
    "Расскажите своими словами, что нужно сделать.",
  ].join("\n"),
  error:
    "Что-то пошло не так на нашей стороне. Напишите сообщение ещё раз — обычно со второго всё проходит.",
  later: "Спасибо, сообщение получили и передали менеджеру. Он ответит вам здесь, в этом чате.",
  slowDown: "Сообщений пришло много подряд, мы их видим. Дайте нам немного времени: менеджер ответит здесь, в этом чате.",
  unknown: "Такой команды у меня нет. Просто напишите, что нужно сделать, — я на связи.",
  help: [
    "<b>DevUz Studio</b>",
    "",
    "Опишите задачу обычным сообщением — я задам пару уточняющих вопросов и передам всё менеджеру вместе с номером заявки.",
    "",
    "/ref — партнёрская программа: ваша ссылка и баланс",
    "/reset — начать разговор заново",
  ].join("\n"),
  reset: "Готово, начинаем с чистого листа. Расскажите, что нужно сделать.",
  resumeMarker: "[перешёл из чата на сайте в Telegram и нажал «Старт»]",
  briefMarker: "[отправил бриф с витрины и открыл бота по ссылке]",
};

const en: BotCopy = {
  welcome: [
    "👋 <b>DevUz Studio</b> — full-cycle development studio in Tashkent.",
    "",
    "A manager is already here waiting for your message. Websites, mobile apps, marketplaces, delivery services, AI products on LLM and RAG.",
    "",
    "⚡️ We reply within 20 seconds, around the clock. If we miss it — 30% off your project.",
    "",
    "Tell us in your own words what you need built.",
  ].join("\n"),
  resumeLost: [
    "Hi! I couldn't pull up your conversation from the website — it's probably been a while.",
    "",
    "No problem: tell me briefly what you need, and we'll pick it up from here.",
  ].join("\n"),
  alreadySent: (requestNo) =>
    [
      `Your request <b>${requestNo}</b> is already with a manager — they'll write to you here.`,
      "",
      "If you'd like to add or clarify anything, just write here: it'll reach them with your request.",
    ].join("\n"),
  discount: "Sorry, we missed the 20 seconds — the <b>30%</b> discount is yours. The manager will apply it.",
  minuteWon: [
    "👋 <b>DevUz Studio</b> — full-cycle development studio in Tashkent.",
    "",
    "🎁 You made it within the first minute — <b>30%</b> off your project is locked in for you. The manager will apply it to the quote.",
    "",
    "Tell us in your own words what you need built.",
  ].join("\n"),
  minuteLate: [
    "👋 <b>DevUz Studio</b> — full-cycle development studio in Tashkent.",
    "",
    "⏱ The discount minute is over, but the guarantee still stands: we reply within 20 seconds, around the clock. If we miss it — 30% off your project.",
    "",
    "Tell us in your own words what you need built.",
  ].join("\n"),
  error: "Something broke on our side. Send the message again — it usually goes through the second time.",
  later: "Thank you, we got your message and passed it to a manager. They will reply right here in this chat.",
  slowDown: "We got a lot of messages in a row and we can see them. Please give us a little time: a manager will reply right here in this chat.",
  unknown: "I don't have that command. Just write what you need — I'm here.",
  help: [
    "<b>DevUz Studio</b>",
    "",
    "Describe your task in a normal message — I'll ask a couple of follow-up questions and pass everything to a manager along with a request number.",
    "",
    "/ref — partner program: your link and balance",
    "/reset — start the conversation over",
  ].join("\n"),
  reset: "Done, clean slate. Tell me what you need built.",
  resumeMarker: "[moved from the website chat to Telegram and pressed Start]",
  briefMarker: "[sent a brief from the showcase and opened the bot via the link]",
};

const uz: BotCopy = {
  welcome: [
    "👋 <b>DevUz Studio</b> — Toshkentdagi to‘liq tsiklli ishlab chiqish studiyasi.",
    "",
    "Menejer shu yerda, xabaringizni kutmoqda. Saytlar, mobil ilovalar, marketpleyslar, yetkazib berish servislari, LLM va RAG asosidagi AI-mahsulotlar.",
    "",
    "⚡️ 20 soniyada javob beramiz, kunu tun. Ulgurmasak — loyihaga 30% chegirma.",
    "",
    "O‘z so‘zlaringiz bilan nima kerakligini ayting.",
  ].join("\n"),
  resumeLost: [
    "Assalomu alaykum! Saytdagi suhbatni tiklay olmadim — ancha vaqt o‘tgan ko‘rinadi.",
    "",
    "Hechqisi yo‘q: qisqacha nima kerakligini yozing, shu yerdan davom etamiz.",
  ].join("\n"),
  alreadySent: (requestNo) =>
    [
      `Sizning <b>${requestNo}</b> raqamli arizangiz menejerda — u shu yerga yozadi.`,
      "",
      "Biror narsa qo‘shmoqchi yoki aniqlashtirmoqchi bo‘lsangiz, shu yerga yozing: hammasi ariza bilan birga yetib boradi.",
    ].join("\n"),
  discount: "Uzr, 20 soniyaga ulgurmadik — <b>30%</b> chegirma sizniki. Menejer buni hisobga oladi.",
  minuteWon: [
    "👋 <b>DevUz Studio</b> — Toshkentdagi to‘liq tsiklli ishlab chiqish studiyasi.",
    "",
    "🎁 Birinchi daqiqada ulgurdingiz — loyihaga <b>30%</b> chegirma siz uchun band qilindi. Menejer uni hisob-kitobda inobatga oladi.",
    "",
    "O‘z so‘zlaringiz bilan nima kerakligini ayting.",
  ].join("\n"),
  minuteLate: [
    "👋 <b>DevUz Studio</b> — Toshkentdagi to‘liq tsiklli ishlab chiqish studiyasi.",
    "",
    "⏱ Chegirma daqiqasi tugadi, lekin kafolat kuchda: 20 soniyada javob beramiz, kunu tun. Ulgurmasak — loyihaga 30% chegirma.",
    "",
    "O‘z so‘zlaringiz bilan nima kerakligini ayting.",
  ].join("\n"),
  error: "Bizning tomonda nimadir ishlamadi. Xabarni yana yuboring — odatda ikkinchi marta o‘tib ketadi.",
  later: "Rahmat, xabaringizni oldik va menejerga yetkazdik. U sizga shu yerda, shu chatda javob beradi.",
  slowDown: "Ketma-ket ko‘p xabar keldi, biz ularni ko‘ryapmiz. Bizga biroz vaqt bering: menejer shu yerda, shu chatda javob beradi.",
  unknown: "Bunday buyruq yo‘q. Shunchaki nima kerakligini yozing — men shu yerdaman.",
  help: [
    "<b>DevUz Studio</b>",
    "",
    "Vazifangizni oddiy xabar bilan tasvirlab bering — bir-ikki aniqlashtiruvchi savol beraman va hammasini ariza raqami bilan menejerga uzataman.",
    "",
    "/ref — hamkorlik dasturi: havola va balans",
    "/reset — suhbatni boshidan boshlash",
  ].join("\n"),
  reset: "Tayyor, toza varaqdan boshlaymiz. Nima kerakligini ayting.",
  resumeMarker: "[saytdagi chatdan Telegramga o‘tdi va «Start» bosdi]",
  briefMarker: "[vitrinadan brif yubordi va havola orqali botni ochdi]",
};

const zh: BotCopy = {
  welcome: [
    "👋 <b>DevUz Studio</b> — 塔什干的全流程开发工作室。",
    "",
    "客户经理已在线，等待您的消息。网站、移动应用、电商平台、配送服务，以及基于 LLM 与 RAG 的 AI 产品。",
    "",
    "⚡️ 20 秒内回复，全天候。超时未回 — 项目立减 30%。",
    "",
    "请用您自己的话说说需要做什么。",
  ].join("\n"),
  resumeLost: ["您好！没能调出您在网站上的对话 — 大概是间隔太久了。", "", "没关系：简单说说您的需求，我们从这里继续。"].join("\n"),
  alreadySent: (requestNo) =>
    [`您的申请 <b>${requestNo}</b> 已交给客户经理，他会在这里联系您。`, "", "如果还想补充或说明什么，直接写在这里即可，会一并转达。"].join("\n"),
  discount: "抱歉，我们没能在 20 秒内回复 — <b>30%</b> 的折扣归您，客户经理会为您计入。",
  minuteWon: [
    "👋 <b>DevUz Studio</b> — 塔什干的全流程开发工作室。",
    "",
    "🎁 您在第一分钟内联系了我们 — 项目 <b>30%</b> 的折扣已为您锁定，客户经理会在报价中计入。",
    "",
    "请用您自己的话说说需要做什么。",
  ].join("\n"),
  minuteLate: [
    "👋 <b>DevUz Studio</b> — 塔什干的全流程开发工作室。",
    "",
    "⏱ 折扣的一分钟已经结束，但保证依然有效：20 秒内回复，全天候。超时未回 — 项目立减 30%。",
    "",
    "请用您自己的话说说需要做什么。",
  ].join("\n"),
  error: "我们这边出了点问题。请再发一次消息 — 通常第二次就能成功。",
  later: "谢谢，我们已收到您的消息并转交给经理。经理会在这个聊天里回复您。",
  slowDown: "我们连续收到了很多消息，都已看到。请给我们一点时间：经理会在这个聊天里回复您。",
  unknown: "我没有这个命令。直接写下您的需求就好 — 我在。",
  help: ["<b>DevUz Studio</b>", "", "用普通消息描述您的需求 — 我会问一两个补充问题，然后连同申请编号一起转交客户经理。", "", "/ref — 合作伙伴计划：链接与余额", "/reset — 重新开始对话"].join("\n"),
  reset: "好的，重新开始。请说说需要做什么。",
  resumeMarker: "[从网站聊天转到 Telegram 并按下了「开始」]",
  briefMarker: "[在展示页提交了需求单并通过链接打开了机器人]",
};

const uk: BotCopy = {
  welcome: [
    "👋 <b>DevUz Studio</b> — розробка повного циклу в Ташкенті.",
    "",
    "Менеджер уже тут і чекає на ваше повідомлення. Сайти, мобільні застосунки, маркетплейси, сервіси доставки, AI-продукти на LLM і RAG.",
    "",
    "⚡️ Відповідаємо за 20 секунд, цілодобово. Не встигнемо — знижка 30% на проєкт.",
    "",
    "Розкажіть своїми словами, що потрібно зробити.",
  ].join("\n"),
  resumeLost: [
    "Вітаємо! Розмова із сайту не підтягнулася — мабуть, минуло забагато часу.",
    "",
    "Нічого страшного: напишіть коротко, що потрібно зробити, і продовжимо звідси.",
  ].join("\n"),
  alreadySent: (requestNo) =>
    [
      `Ваша заявка <b>${requestNo}</b> уже в менеджера — він напише вам сюди.`,
      "",
      "Якщо хочете щось додати чи уточнити, пишіть просто тут: усе дійде разом із заявкою.",
    ].join("\n"),
  discount: "Перепрошуємо, за 20 секунд ми не встигли — знижка <b>30%</b> ваша. Менеджер її врахує.",
  minuteWon: [
    "👋 <b>DevUz Studio</b> — розробка повного циклу в Ташкенті.",
    "",
    "🎁 Ви встигли за першу хвилину — знижку <b>30%</b> на проєкт закріплено за вами. Менеджер урахує її в розрахунку.",
    "",
    "Розкажіть своїми словами, що потрібно зробити.",
  ].join("\n"),
  minuteLate: [
    "👋 <b>DevUz Studio</b> — розробка повного циклу в Ташкенті.",
    "",
    "⏱ Хвилина на знижку вже минула, але гарантія діє: відповідаємо за 20 секунд, цілодобово. Не встигнемо — знижка 30% на проєкт.",
    "",
    "Розкажіть своїми словами, що потрібно зробити.",
  ].join("\n"),
  error:
    "Щось пішло не так на нашому боці. Надішліть повідомлення ще раз — зазвичай із другої спроби все проходить.",
  later: "Дякуємо, повідомлення отримали й передали менеджеру. Він відповість вам тут, у цьому чаті.",
  slowDown: "Повідомлень прийшло багато поспіль, ми їх бачимо. Дайте нам трохи часу: менеджер відповість тут, у цьому чаті.",
  unknown: "Такої команди в мене немає. Просто напишіть, що потрібно зробити, — я на зв'язку.",
  help: [
    "<b>DevUz Studio</b>",
    "",
    "Опишіть завдання звичайним повідомленням — я поставлю кілька уточнювальних запитань і передам усе менеджерові разом із номером заявки.",
    "",
    "/ref — партнерська програма: ваше посилання й баланс",
    "/reset — почати розмову заново",
  ].join("\n"),
  reset: "Готово, починаємо з чистого аркуша. Розкажіть, що потрібно зробити.",
  resumeMarker: "[перейшов із чату на сайті в Telegram і натиснув «Старт»]",
  briefMarker: "[надіслав бриф із вітрини й відкрив бота за посиланням]",
};

const pl: BotCopy = {
  welcome: [
    "👋 <b>DevUz Studio</b> — software house z Taszkentu, pełen cykl tworzenia produktu.",
    "",
    "Menedżer już tu jest i czeka na Twoją wiadomość. Strony internetowe, aplikacje mobilne, marketplace'y, serwisy dostaw, produkty AI oparte na LLM i RAG.",
    "",
    "⚡️ Odpowiadamy w 20 sekund, całą dobę. Jeśli się spóźnimy — 30% rabatu na projekt.",
    "",
    "Opisz własnymi słowami, czego potrzebujesz.",
  ].join("\n"),
  resumeLost: [
    "Cześć! Nie udało się wczytać rozmowy ze strony — pewnie minęło zbyt dużo czasu.",
    "",
    "Nic nie szkodzi: napisz w dwóch słowach, czego potrzebujesz, i kontynuujemy tutaj.",
  ].join("\n"),
  alreadySent: (requestNo) =>
    [
      `Twoje zapytanie <b>${requestNo}</b> jest już u menedżera — odezwie się do Ciebie tutaj.`,
      "",
      "Jeśli chcesz coś dodać lub doprecyzować, pisz śmiało tutaj: wszystko trafi do niego razem z zapytaniem.",
    ].join("\n"),
  discount: "Przepraszamy, nie zmieściliśmy się w 20 sekundach — rabat <b>30%</b> jest Twój. Menedżer go uwzględni.",
  minuteWon: [
    "👋 <b>DevUz Studio</b> — software house z Taszkentu, pełen cykl tworzenia produktu.",
    "",
    "🎁 Udało się w pierwszej minucie — rabat <b>30%</b> na projekt jest już Twój. Menedżer uwzględni go w wycenie.",
    "",
    "Opisz własnymi słowami, czego potrzebujesz.",
  ].join("\n"),
  minuteLate: [
    "👋 <b>DevUz Studio</b> — software house z Taszkentu, pełen cykl tworzenia produktu.",
    "",
    "⏱ Minuta na rabat już minęła, ale gwarancja obowiązuje: odpowiadamy w 20 sekund, całą dobę. Jeśli się spóźnimy — 30% rabatu na projekt.",
    "",
    "Opisz własnymi słowami, czego potrzebujesz.",
  ].join("\n"),
  error:
    "Coś poszło nie tak po naszej stronie. Wyślij wiadomość jeszcze raz — zwykle za drugim razem wszystko działa.",
  later: "Dziękujemy, wiadomość dotarła i przekazaliśmy ją menedżerowi. Odpowie tutaj, w tym czacie.",
  slowDown: "Dostaliśmy dużo wiadomości pod rząd i je widzimy. Dajcie nam chwilę: menedżer odpowie tutaj, w tym czacie.",
  unknown: "Nie znam takiej komendy. Po prostu napisz, czego potrzebujesz — jestem tutaj.",
  help: [
    "<b>DevUz Studio</b>",
    "",
    "Opisz zadanie zwykłą wiadomością — zadam kilka pytań doprecyzowujących i przekażę wszystko menedżerowi razem z numerem zapytania.",
    "",
    "/ref — program partnerski: Twój link i saldo",
    "/reset — zacznij rozmowę od nowa",
  ].join("\n"),
  reset: "Gotowe, zaczynamy od czystej karty. Napisz, czego potrzebujesz.",
  resumeMarker: "[przeszedł z czatu na stronie do Telegrama i nacisnął „Start”]",
  briefMarker: "[wysłał brief z witryny i otworzył bota przez link]",
};

const copy: Record<Locale, BotCopy> = { ru, en, uz, zh, uk, pl };

export function botCopy(locale: Locale): BotCopy {
  return copy[locale] ?? ru;
}
