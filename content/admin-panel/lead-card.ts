import { PANEL_INTL, defineDict, plural, type PanelLocale } from "@/lib/admin/i18n";

/**
 * Карточка лида (/admin/leads/[id]) и её части: обсуждение, смета,
 * подписи статусов и полей брифа.
 *
 * Термины — по content/admin-panel/GLOSSARY.md: «Взять себе» — «O‘zimga
 * olish» / «Przejmij», контакт клиента — «mijoz kontakti» / «dane
 * kontaktowe» (польское «kontakt» в панели — это касание), переписка —
 * «yozishma» / «korespondencja».
 *
 * Данные из базы (имена, бриф, заметки, переписка, причина, по которой
 * модель отдала разговор) не переводятся: это то, что написали люди и
 * модель, а не подписи панели.
 */

/**
 * Дата и время по Ташкенту, коротко: «18.09, 14:09».
 *
 * Своя, а не `when` из списка лидов: там — русская, здесь — на языке
 * панели. Зона та же и по той же причине: панелью пользуются из Ташкента.
 */
export function cardWhen(iso: string, locale: PanelLocale): string {
  return new Intl.DateTimeFormat(PANEL_INTL[locale], {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Tashkent",
  }).format(new Date(iso));
}

/**
 * Ответ действия карточки: `?r=код` в адресе → текст на языке панели.
 *
 * Коды — это `reason` из lib/admin/ownership.ts (OwnershipResult) и
 * lib/admin/transfers.ts (TransferVerdict), плюс свои коды действий:
 * asked / approved / declined. Тест panel-i18n-lead-card сверяет, что
 * каждый код, который может уйти в адрес, здесь есть.
 */
export const leadResultDict = defineDict({
  ok: { ru: "Готово.", uz: "Tayyor.", pl: "Gotowe." },
  taken: {
    ru: "Лида уже взял кто-то другой — обновите страницу.",
    uz: "Bu lidni boshqa xodim allaqachon olgan — sahifani yangilang.",
    pl: "Tego leada przejął już ktoś inny — odśwież stronę.",
  },
  queued: {
    ru: "Не ваша очередь: лид сейчас предложен другому на 30 минут. Не возьмёт — лид уйдёт следующему, и очередь может дойти до вас.",
    uz: "Navbat sizniki emas: lid hozir 30 daqiqaga boshqa xodimga taklif qilingan. U olmasa, lid keyingisiga o‘tadi va navbat sizga ham yetib kelishi mumkin.",
    pl: "To nie Twoja kolej: lead jest teraz zaproponowany komuś innemu na 30 minut. Jeśli go nie weźmie, trafi do kolejnej osoby i kolejka może dojść do Ciebie.",
  },
  share: {
    ru: "Вы уже взяли свою равную долю лидов за месяц. Этот лид пришёл в нерабочее время, а на месте коллега, у которого меньше. Если за 10 минут его никто не возьмёт, сможете взять вы.",
    uz: "Siz oylik teng ulushingizni allaqachon oldingiz. Bu lid ish vaqtidan tashqari kelgan, joyida esa kamroq olgan hamkasb bor. 10 daqiqada hech kim olmasa, siz olishingiz mumkin.",
    pl: "Twoja równa część leadów na ten miesiąc jest już wykorzystana. Ten lead przyszedł poza godzinami pracy, a na miejscu jest kolega, który ma mniej. Jeśli w 10 minut nikt go nie weźmie, możesz go wziąć ty.",
  },
  // Лидогенерация после оплаты (lib/admin/leadgen-lock.ts).
  paid: {
    ru: "Клиент лидогенерации уже оплатил: статус и ступени теперь меняют владелец или руководитель.",
    uz: "Lidogeneratsiya mijozi allaqachon to‘lagan: endi holat va bosqichlarni egasi yoki rahbar o‘zgartiradi.",
    pl: "Klient generowania leadów już zapłacił: status i etapy zmienia teraz właściciel lub kierownik.",
  },
  forbidden: {
    ru: "Лид закреплён не за вами.",
    uz: "Lid sizga biriktirilmagan.",
    pl: "Ten lead nie jest przypisany do Ciebie.",
  },
  gone: { ru: "Лид не найден.", uz: "Lid topilmadi.", pl: "Nie znaleziono leada." },
  offline: { ru: "База недоступна.", uz: "Bazaga ulanib bo‘lmadi.", pl: "Baza danych jest niedostępna." },
  failed: {
    ru: "Не получилось. Попробуйте ещё раз.",
    uz: "Bo‘lmadi. Yana bir bor urinib ko‘ring.",
    pl: "Nie udało się. Spróbuj ponownie.",
  },
  asked: {
    ru: "Просьба отправлена. Лид остаётся у вас, пока её не подтвердят.",
    uz: "So‘rov yuborildi. Tasdiqlanmaguncha lid sizda qoladi.",
    pl: "Prośba wysłana. Lead zostaje u Ciebie, dopóki nie zostanie zatwierdzona.",
  },
  approved: {
    ru: "Передача подтверждена — лид у нового ответственного.",
    uz: "Berish tasdiqlandi — lid endi yangi mas’ulda.",
    pl: "Przekazanie zatwierdzone — lead jest już u nowej osoby odpowiedzialnej.",
  },
  declined: {
    ru: "Передачу отклонили. Лид остаётся у прежнего ответственного.",
    uz: "Berish rad etildi. Lid oldingi mas’ulda qoladi.",
    pl: "Przekazanie odrzucone. Lead zostaje u dotychczasowej osoby odpowiedzialnej.",
  },
  not_mine: {
    ru: "Передать может тот, у кого лид, либо руководитель или владелец.",
    uz: "Lidni o‘sha lid biriktirilgan xodim, rahbar yoki egasi bera oladi.",
    pl: "Przekazać może osoba, która prowadzi leada, albo kierownik lub właściciel.",
  },
  free: {
    ru: "Лид свободен — его берут кнопкой «Взять себе», а не передают.",
    uz: "Lid bo‘sh — uni berishmaydi, «O‘zimga olish» tugmasi bilan olishadi.",
    pl: "Lead jest wolny — nie przekazuje się go, tylko przejmuje przyciskiem „Przejmij”.",
  },
  self: { ru: "Это тот же сотрудник.", uz: "Bu o‘sha xodimning o‘zi.", pl: "To ta sama osoba." },
  pending: {
    ru: "По этому лиду уже ждёт решения другая просьба.",
    uz: "Bu lid bo‘yicha boshqa so‘rov allaqachon qarorni kutmoqda.",
    pl: "Dla tego leada inna prośba czeka już na decyzję.",
  },
  // «Написать клиенту в бот» (владелец, 23.10.2026, lib/qualify/bot-inbox-store.ts).
  bot_sent: {
    ru: "Ушло клиенту от бота студии. Модель в этом разговоре молчит 7 дней, дальше отвечаете вы.",
    uz: "Mijozga studiya botidan ketdi. Model bu suhbatda 7 kun jim turadi, endi siz javob berasiz.",
    pl: "Wysłano klientowi od bota studia. Model milczy w tej rozmowie 7 dni, dalej odpowiadasz Ty.",
  },
  bot_empty: { ru: "Пустое сообщение не отправляется.", uz: "Bo‘sh xabar yuborilmaydi.", pl: "Pustej wiadomości nie wysyłamy." },
  bot_bad_link: {
    ru: "Не ушло: в тексте ссылка на витрину или кейс, которых у нас нет, у клиента откроется пустая страница. Ссылку на макет берите в «Макетах».",
    uz: "Ketmadi: matnda bizda yo‘q vitrina yoki loyiha havolasi bor, mijozda bo‘sh sahifa ochiladi. Maket havolasini «Maketlar»dan oling.",
    pl: "Nie wysłano: w tekście jest link do witryny lub realizacji, których u nas nie ma, klient zobaczy pustą stronę. Link do makiety weź z «Makiety».",
  },
  bot_no_chat: {
    ru: "Клиент не писал боту студии или заблокировал его: бот первым написать не может.",
    uz: "Mijoz studiya botiga yozmagan yoki uni bloklagan: bot birinchi bo‘lib yoza olmaydi.",
    pl: "Klient nie pisał do bota studia albo go zablokował: bot nie może napisać pierwszy.",
  },
  bot_failed: {
    ru: "Не ушло: Telegram не принял сообщение. Попробуйте ещё раз через минуту.",
    uz: "Ketmadi: Telegram xabarni qabul qilmadi. Bir daqiqadan keyin yana urinib ko‘ring.",
    pl: "Nie wysłano: Telegram nie przyjął wiadomości. Spróbuj ponownie za minutę.",
  },
});

/**
 * Статус, приоритет и бюджет — одни на всю панель: в списке на главной и в
 * карточке лида подпись обязана совпадать. Живут в home.ts, здесь — имена,
 * под которыми их знает карточка.
 */
export {
  statusDict as leadStatusDict,
  priorityDict as leadPriorityDict,
  budgetDict as leadBudgetDict,
} from "@/content/admin-panel/home";

export const leadTimingDict = defineDict({
  T1: { ru: "сейчас", uz: "hozir", pl: "teraz" },
  T2: { ru: "в этом квартале", uz: "shu chorakda", pl: "w tym kwartale" },
  T3: { ru: "когда-нибудь", uz: "qachondir", pl: "kiedyś" },
});

export const leadAuthorityDict = defineDict({
  A1: { ru: "решает сам", uz: "o‘zi hal qiladi", pl: "decyduje sam" },
  A2: { ru: "влияет на решение", uz: "qarorga ta’sir qiladi", pl: "wpływa na decyzję" },
  A3: { ru: "передаёт дальше", uz: "yuqoriga yetkazadi", pl: "przekazuje dalej" },
});

export const leadNeedDict = defineDict({
  N1: { ru: "болит сейчас", uz: "muammo hozir dolzarb", pl: "pilna potrzeba" },
  N2: { ru: "понимает задачу", uz: "vazifani tushunadi", pl: "rozumie zadanie" },
  N3: { ru: "присматривается", uz: "hali qarab turibdi", pl: "rozgląda się" },
});

export const leadExpertiseDict = defineDict({
  high: { ru: "разбирается", uz: "yaxshi tushunadi", pl: "zna się" },
  medium: { ru: "средне", uz: "o‘rtacha", pl: "średnio" },
  low: { ru: "не разбирается", uz: "tushunmaydi", pl: "nie zna się" },
});

/** За что клиенту скидка — менеджеру важно: извиняться за ожидание или нет. */
export const leadDiscountDict = defineDict({
  promise: {
    ru: "скидка 30% — не уложились в 20 секунд",
    uz: "30% chegirma — 20 soniyada ulgurmadik",
    pl: "rabat 30% — nie zdążyliśmy w 20 sekund",
  },
  minute: {
    ru: "скидка 30% — написал в первую минуту",
    uz: "30% chegirma — birinchi daqiqada yozgan",
    pl: "rabat 30% — napisał w pierwszej minucie",
  },
});

/** Состояние просьбы о передаче (lib/admin/transfers.ts, TransferStatus). */
export const leadTransferStatusDict = defineDict({
  requested: { ru: "ждёт подтверждения", uz: "tasdiqni kutmoqda", pl: "czeka na zatwierdzenie" },
  approved: { ru: "подтверждена", uz: "tasdiqlandi", pl: "zatwierdzone" },
  declined: { ru: "отклонена", uz: "rad etildi", pl: "odrzucone" },
});

/** Тип контакта клиента (lib/contact.ts, CONTACT_LABEL — русский, для брифа). */
export const leadContactKindDict = defineDict({
  telegram: { ru: "Telegram", uz: "Telegram", pl: "Telegram" },
  phone: { ru: "телефон", uz: "telefon", pl: "telefon" },
  email: { ru: "почта", uz: "e-pochta", pl: "e-mail" },
  none: { ru: "не оставлен", uz: "qoldirilmagan", pl: "nie podano" },
});

/** Почему партнёрскую привязку не засчитали (lib/partners/rules.ts, VoidReason). */
export const leadVoidDict = defineDict({
  self: { ru: "партнёр привёл сам себя", uz: "hamkor o‘zini o‘zi olib kelgan", pl: "partner polecił sam siebie" },
  existing_client: {
    ru: "клиент уже был у студии до ссылки",
    uz: "mijoz havoladan oldin ham studiya mijozi bo‘lgan",
    pl: "klient był już klientem studia przed kliknięciem linku",
  },
  blocked: { ru: "партнёр заблокирован", uz: "hamkor bloklangan", pl: "partner jest zablokowany" },
});

/** Всё остальное на странице карточки — сверху вниз, как на экране. */
export const leadCardDict = defineDict({
  back: { ru: "← к списку", uz: "← ro‘yxatga", pl: "← do listy" },
  // Вместо голого 404, когда лид успел взять другой (Дина, 29.10.2026).
  takenByOther: {
    ru: "Этот лид уже взял другой сотрудник. Взятый лид открыт только тому, кто его ведёт, руководителю и владельцу. Свободные лиды ждут в списке.",
    uz: "Bu lidni boshqa xodim allaqachon olgan. Olingan lid faqat uni yuritayotgan xodimga, rahbarga va egasiga ochiq. Bo‘sh lidlar ro‘yxatda kutmoqda.",
    pl: "Tego leada przejęła już inna osoba. Przejęty lead jest otwarty tylko dla osoby, która go prowadzi, kierownika i właściciela. Wolne leady czekają na liście.",
  },

  // ── Порядок в лидах (lib/admin/lead-tidy.ts) ──
  autoLost: {
    ru: (when: string) =>
      `🗂 Бот закрыл лид как «проиграли» ${when}: 21 день без движения и без ответа на его вопрос. Если клиент ещё в работе — нажмите «в работе».`,
    uz: (when: string) =>
      `🗂 Bot lidni ${when} da «yutqazilgan» deb yopdi: 21 kun harakatsiz va savoliga javob yo‘q. Mijoz hali ishda bo‘lsa — «ishda»ni bosing.`,
    pl: (when: string) =>
      `🗂 Bot zamknął leada jako «przegrany» ${when}: 21 dni bez ruchu i bez odpowiedzi na jego pytanie. Jeśli klient jest nadal w toku, kliknij «w toku».`,
  },

  // ── Очередь ──
  yourTurn: {
    ru: (until: string) => `⏳ Лид ваш до ${until}. Не возьмёте — он уйдёт следующему по очереди.`,
    uz: (until: string) => `⏳ Lid ${until} gacha sizniki. Olmasangiz — navbatdagi keyingi xodimga o‘tadi.`,
    pl: (until: string) => `⏳ Lead jest Twój do ${until}. Jeśli go nie weźmiesz, trafi do kolejnej osoby w kolejce.`,
  },
  queueHelp: { ru: "Как работает очередь", uz: "Navbat qanday ishlaydi", pl: "Jak działa kolejka" },
  adminQueue: {
    ru: (holder: string, until: string) =>
      `👁 В очереди у ${holder} до ${until}. Вы вне очереди — можете взять сами.`,
    uz: (holder: string, until: string) =>
      `👁 ${holder} navbatida, ${until} gacha. Siz navbatdan tashqaridasiz — o‘zingiz olishingiz mumkin.`,
    pl: (holder: string, until: string) =>
      `👁 W kolejce u ${holder} do ${until}. Jesteś poza kolejką — możesz przejąć go od razu.`,
  },
  someone: { ru: "сотрудника", uz: "xodim", pl: "pracownika" },
  shareBanner: {
    ru: "🌙 Лид пришёл в нерабочее время и делится поровну. Свою долю за месяц вы уже взяли — он для тех, у кого меньше.",
    uz: "🌙 Lid ish vaqtidan tashqari kelgan va teng taqsimlanadi. Oylik ulushingizni allaqachon oldingiz — u kamroq olganlar uchun.",
    pl: "🌙 Lead przyszedł poza godzinami pracy i jest dzielony po równo. Twoja część na ten miesiąc jest już wykorzystana — trafi do osób, które mają mniej.",
  },
  hiddenBanner: {
    ru: "Лид сейчас в очереди у другого сотрудника. Ник клиента скрыт, пока очередь не дойдёт до вас.",
    uz: "Lid hozir boshqa xodimning navbatida. Navbat sizga yetmaguncha mijozning niki yashirilgan.",
    pl: "Lead jest teraz w kolejce u innej osoby. Nick klienta jest ukryty, dopóki kolejka nie dojdzie do Ciebie.",
  },

  // ── Владение ──
  owner: { ru: "Ведёт", uz: "Mas’ul", pl: "Prowadzi" },
  takeHelp: { ru: "Взять, вернуть, отказаться", uz: "Olish, qaytarish, voz kechish", pl: "Przejęcie, zwrot, odrzucenie" },
  nobody: { ru: "никто — лид свободен", uz: "hech kim — lid bo‘sh", pl: "nikt — lead jest wolny" },
  since: {
    ru: (at: string) => `с ${at}`,
    uz: (at: string) => `${at} dan beri`,
    pl: (at: string) => `od ${at}`,
  },
  take: { ru: "Взять себе", uz: "O‘zimga olish", pl: "Przejmij" },
  release: { ru: "Вернуть в очередь", uz: "Navbatga qaytarish", pl: "Zwróć do kolejki" },

  // ── Передача ──
  transfer: { ru: "Передача", uz: "Berish", pl: "Przekazanie" },
  requestedBy: {
    ru: (name: string, at: string) => `попросил ${name} · ${at}`,
    uz: (name: string, at: string) => `so‘radi: ${name} · ${at}`,
    pl: (name: string, at: string) => `prośba od: ${name} · ${at}`,
  },
  approve: { ru: "Подтвердить", uz: "Tasdiqlash", pl: "Zatwierdź" },
  decline: { ru: "Отклонить", uz: "Rad etish", pl: "Odrzuć" },
  waitingDecision: {
    ru: "Ждём решения руководителя или владельца. Пока лид остаётся у прежнего ответственного.",
    uz: "Rahbar yoki egasining qarorini kutyapmiz. Hozircha lid oldingi mas’ulda qoladi.",
    pl: "Czekamy na decyzję kierownika lub właściciela. Do tego czasu lead zostaje u dotychczasowej osoby odpowiedzialnej.",
  },
  handOver: { ru: "Передать", uz: "Berish", pl: "Przekaż" },
  transferHelp: { ru: "Как передать лид", uz: "Lidni qanday berish", pl: "Jak przekazać leada" },
  toWhom: { ru: "кому", uz: "kimga", pl: "komu" },
  whyHandOver: { ru: "почему передаёте", uz: "nega berayapsiz", pl: "dlaczego przekazujesz" },
  askHandOver: { ru: "Попросить передать", uz: "Berishni so‘rash", pl: "Poproś o przekazanie" },
  approvedBy: {
    ru: "подтверждает руководитель или владелец",
    uz: "rahbar yoki egasi tasdiqlaydi",
    pl: "zatwierdza kierownik lub właściciel",
  },

  status: { ru: "Статус", uz: "Holat", pl: "Status" },

  // ── Контакт ──
  contact: { ru: "Контакт клиента", uz: "Mijoz kontakti", pl: "Dane kontaktowe klienta" },
  contactHelp: {
    ru: "Контакт, переписка, обсуждение",
    uz: "Kontakt, yozishma, muhokama",
    pl: "Dane kontaktowe, korespondencja, dyskusja",
  },
  kindUnknown: { ru: "тип не указан", uz: "turi ko‘rsatilmagan", pl: "typ nieznany" },
  viewLogged: { ru: "просмотр записан в журнал", uz: "ko‘rish jurnalga yozildi", pl: "wyświetlenie zapisano w dzienniku" },
  contactNone: { ru: "контакт не оставлен", uz: "kontakt qoldirilmagan", pl: "klient nie zostawił danych kontaktowych" },
  showContact: { ru: "Показать контакт", uz: "Kontaktni ko‘rsatish", pl: "Pokaż dane kontaktowe" },
  lastOpened: {
    ru: (at: string) => `последний раз открывали ${at}`,
    uz: (at: string) => `oxirgi marta ochilgan: ${at}`,
    pl: (at: string) => `ostatnio otwierane: ${at}`,
  },
  neverOpened: { ru: "ещё никто не открывал", uz: "hali hech kim ochmagan", pl: "nikt jeszcze nie otwierał" },
  takeForContact: {
    ru: "Возьмите лида в работу, чтобы увидеть контакт.",
    uz: "Kontaktni ko‘rish uchun lidni ishga oling.",
    pl: "Przejmij leada, aby zobaczyć dane kontaktowe.",
  },
  heldByOther: {
    ru: "Лид закреплён за другим менеджером.",
    uz: "Lid boshqa menejerga biriktirilgan.",
    pl: "Lead jest przypisany do innego menedżera.",
  },

  // ── Первичка по касанию ──
  talk: { ru: "Первичка по касанию", uz: "Aloqa bo‘yicha birlamchi suhbat", pl: "Pierwsza rozmowa po kontakcie" },
  talkHelp: { ru: "Кто отвечает клиенту", uz: "Mijozga kim javob beradi", pl: "Kto odpowiada klientowi" },
  aiAnswers: { ru: "отвечает ИИ", uz: "SI javob beryapti", pl: "odpowiada AI" },
  /** Причина — из базы, как её записала модель или панель, не переводится. */
  youAnswer: {
    ru: (reason: string) => `отвечаете вы${reason ? ` — ${reason}` : ""}`,
    uz: (reason: string) => `siz javob berasiz${reason ? ` — ${reason}` : ""}`,
    pl: (reason: string) => `odpowiadasz Ty${reason ? ` — ${reason}` : ""}`,
  },
  client: { ru: "клиент", uz: "mijoz", pl: "klient" },
  aiForUs: { ru: "ИИ от нашего имени", uz: "SI bizning nomimizdan", pl: "AI w naszym imieniu" },
  you: { ru: "вы", uz: "siz", pl: "Ty" },
  /**
   * С какого рабочего аккаунта (sentFrom): `null` — главный, пусто — аккаунта
   * в базе уже нет. Название и ник — как в «Аккаунтах», не переводятся.
   */
  from: {
    ru: (label: string | null, handle: string | null) =>
      label === null ? "с главного аккаунта" : label ? `с аккаунта «${label}»${handle ? ` ${handle}` : ""}` : "с рабочего аккаунта",
    uz: (label: string | null, handle: string | null) =>
      label === null ? "asosiy akkauntdan" : label ? `«${label}» akkauntidan${handle ? ` (${handle})` : ""}` : "ish akkauntidan",
    pl: (label: string | null, handle: string | null) =>
      label === null ? "z konta głównego" : label ? `z konta «${label}»${handle ? ` ${handle}` : ""}` : "z konta firmowego",
  },
  talkEmpty: {
    ru: "Письмо ушло, ответа пока нет. Как ответит — первичку подхватит ИИ, а вы увидите разговор здесь.",
    uz: "Xat yuborildi, hozircha javob yo‘q. Javob kelishi bilan birlamchi suhbatni SI olib boradi, siz esa suhbatni shu yerda ko‘rasiz.",
    pl: "Wiadomość wysłana, odpowiedzi jeszcze nie ma. Gdy klient odpisze, pierwszą rozmowę podejmie AI, a Ty zobaczysz ją tutaj.",
  },
  takeOverTalk: { ru: "Отвечать самому", uz: "O‘zim javob beraman", pl: "Odpowiadam osobiście" },
  aiNote: {
    ru: "ИИ ведёт первичку от имени студии и остановится сам, когда выяснит задачу, бюджет и сроки. Лид ваш в любом случае — он не переназначается.",
    uz: "SI birlamchi suhbatni studiya nomidan olib boradi va vazifa, byudjet hamda muddatlarni aniqlagach o‘zi to‘xtaydi. Lid baribir sizniki — u boshqaga o‘tkazilmaydi.",
    pl: "AI prowadzi pierwszą rozmowę w imieniu studia i sam się zatrzyma, gdy ustali zadanie, budżet i terminy. Lead i tak jest Twój — nie zostanie przepisany.",
  },
  openTelegram: {
    ru: "Открыть переписку в Telegram",
    uz: "Yozishmani Telegramda ochish",
    pl: "Otwórz korespondencję w Telegramie",
  },
  telegramNote: {
    ru: "писать нужно с рабочего аккаунта студии — с него ушло письмо, и для клиента это один собеседник",
    uz: "studiyaning ish akkauntidan yozish kerak — xat undan ketgan, mijoz uchun esa bu bitta suhbatdosh",
    pl: "pisz z firmowego konta studia — z niego wyszła wiadomość, a dla klienta to jeden rozmówca",
  },
  /** То же, когда известно, с какого аккаунта: `from` — уже готовое «с аккаунта «…»». */
  telegramFrom: {
    ru: (from: string) => `писать нужно ${from} — с него ушло письмо, и для клиента это один собеседник`,
    uz: (from: string) => `${from} yozish kerak — xat undan ketgan, mijoz uchun esa bu bitta suhbatdosh`,
    pl: (from: string) => `pisz ${from} — z niego wyszła wiadomość, a dla klienta to jeden rozmówca`,
  },

  // ── Лента карточки (components/admin/lead-timeline.tsx, владелец, 25.10.2026) ──
  timeline: { ru: "Лента", uz: "Lenta", pl: "Oś zdarzeń" },
  timelineHint: {
    ru: "Всё с клиентом по времени: переписка, заметки команды, ступени и напоминания. Ответ — в поле внизу.",
    uz: "Mijoz bilan bo‘lgan hammasi vaqt bo‘yicha: yozishma, jamoa izohlari, bosqichlar va eslatmalar. Javob — pastdagi maydonda.",
    pl: "Wszystko z klientem według czasu: korespondencja, notatki zespołu, etapy i przypomnienia. Odpowiedź — w polu na dole.",
  },
  evCreated: { ru: "Лид пришёл", uz: "Lid keldi", pl: "Lead wpłynął" },
  evStage: {
    ru: (stage: string, by: string | null) => `Ступень: ${stage}${by ? ` · ${by}` : ""}`,
    uz: (stage: string, by: string | null) => `Bosqich: ${stage}${by ? ` · ${by}` : ""}`,
    pl: (stage: string, by: string | null) => `Etap: ${stage}${by ? ` · ${by}` : ""}`,
  },
  evReminder: {
    ru: (due: string, note: string | null) => `Напоминание на ${due}${note ? `: ${note}` : ""}`,
    uz: (due: string, note: string | null) => `${due} ga eslatma${note ? `: ${note}` : ""}`,
    pl: (due: string, note: string | null) => `Przypomnienie na ${due}${note ? `: ${note}` : ""}`,
  },
  evReminderDone: {
    ru: (note: string | null) => `Напоминание закрыто${note ? `: ${note}` : ""}`,
    uz: (note: string | null) => `Eslatma yopildi${note ? `: ${note}` : ""}`,
    pl: (note: string | null) => `Przypomnienie zamknięte${note ? `: ${note}` : ""}`,
  },
  /** Заметка команды в ленте: «Команде · Имя». Имя — как в «Команде», не переводится. */
  noteBy: {
    ru: (name: string) => `заметка команде · ${name}`,
    uz: (name: string) => `jamoaga izoh · ${name}`,
    pl: (name: string) => `notatka dla zespołu · ${name}`,
  },
  chanLabel: { ru: "Куда", uz: "Qayerga", pl: "Dokąd" },
  /** `from` — готовое «с аккаунта «…»» (from). */
  chanTouch: {
    ru: (from: string) => `Клиенту ${from}`,
    uz: (from: string) => `Mijozga ${from}`,
    pl: (from: string) => `Do klienta ${from}`,
  },
  chanBot: { ru: "Клиенту от бота студии", uz: "Mijozga studiya botidan", pl: "Do klienta od bota studia" },
  chanNote: { ru: "Заметка команде", uz: "Jamoaga izoh", pl: "Notatka dla zespołu" },
  notePlaceholder: {
    ru: "Что известно по этому клиенту",
    uz: "Bu mijoz haqida nima ma’lum",
    pl: "Co wiadomo o tym kliencie",
  },
  noteHint: {
    ru: "Клиенту не уходит. Видно всей команде, владельцу лида придёт в Telegram.",
    uz: "Mijozga ketmaydi. Butun jamoaga ko‘rinadi, lid egasiga Telegramda xabar keladi.",
    pl: "Nie trafia do klienta. Widzi to cały zespół, osoba prowadząca leada dostanie powiadomienie w Telegramie.",
  },
  timelineEmpty: {
    ru: "Пока пусто: здесь появятся переписка, заметки и ступени.",
    uz: "Hozircha bo‘sh: bu yerda yozishma, izohlar va bosqichlar paydo bo‘ladi.",
    pl: "Na razie pusto: tu pojawią się korespondencja, notatki i etapy.",
  },
  chatEarlier: {
    ru: "Переписка в чате сайта или в боте — до того, как лид попал к нам:",
    uz: "Sayt chati yoki botdagi yozishma — lid bizga kelishidan oldin:",
    pl: "Korespondencja na czacie strony lub w bocie — zanim lead do nas trafił:",
  },

  // ── Ответ клиенту из карточки (components/admin/talk-chat.tsx) ──
  replyPlaceholder: { ru: "Напишите клиенту…", uz: "Mijozga yozing…", pl: "Napisz do klienta…" },
  replySend: { ru: "Отправить", uz: "Yuborish", pl: "Wyślij" },
  replySending: { ru: "Отправляю…", uz: "Yuborilmoqda…", pl: "Wysyłam…" },
  /** `from` — готовое «с аккаунта «…»» (from). */
  replyHint: {
    ru: (from: string) =>
      `Уйдёт ${from} — тем же собеседником, с которым клиент уже переписывается. Как только вы ответите, ИИ замолкает: дальше разговор ваш. Ctrl+Enter — отправить.`,
    uz: (from: string) =>
      `${from} ketadi — mijoz allaqachon yozishayotgan o‘sha suhbatdosh nomidan. Siz javob berishingiz bilan SI jim bo‘ladi: suhbat endi sizniki. Ctrl+Enter — yuborish.`,
    pl: (from: string) =>
      `Wyjdzie ${from} — od tego samego rozmówcy, z którym klient już pisze. Gdy tylko odpowiesz, AI milknie: dalej rozmowa jest Twoja. Ctrl+Enter — wyślij.`,
  },
  lineQueued: { ru: "отправляется…", uz: "yuborilmoqda…", pl: "wysyłanie…" },
  // «Ответы на возражения» под полем ответа (lib/admin/objections.ts): кнопка
  // вставляет готовый текст, менеджер правит и отправляет.
  quickTitle: { ru: "Ответы на возражения", uz: "E’tirozlarga javoblar", pl: "Odpowiedzi na zastrzeżenia" },
  quickHint: {
    ru: "Нажмите — текст встанет в поле на языке клиента. Поправьте под разговор и отправьте.",
    uz: "Bosing: matn mijoz tilida maydonga tushadi. Suhbatga moslab tuzating va yuboring.",
    pl: "Kliknij: tekst trafi do pola w języku klienta. Popraw pod rozmowę i wyślij.",
  },
  quick_what: { ru: "Какой сайт, что это", uz: "Qanday sayt? Bu nima?", pl: "Jaka strona? Co to?" },
  quick_free: { ru: "Бесплатно, в чём подвох", uz: "Bepulmi? Qayerda hiyla?", pl: "Za darmo? Gdzie haczyk?" },
  quick_no_links: { ru: "Не открывает ссылки", uz: "Havola ochmayman", pl: "Nie otwieram linków" },
  quick_boss: { ru: "Передаст руководству", uz: "Rahbarga yetkazaman", pl: "Przekażę szefowi" },
  quick_social: { ru: "Продают через Инстаграм", uz: "Instagram orqali sotamiz", pl: "Sprzedajemy przez Instagram" },
  quick_have_site: { ru: "Уже есть сайт", uz: "Sayt bor", pl: "Strona już jest" },
  quick_expensive: { ru: "Дорого, есть дешевле", uz: "Qimmat", pl: "Drogo" },
  quick_mockup: { ru: "Макет готов + показ", uz: "Maket tayyor + ko‘rsatish", pl: "Makieta gotowa + pokaz" },
  // «Вопросы SPIN» (lib/admin/spin.ts): ступени по порядку, вопрос — на языке клиента.
  spinTitle: { ru: "Вопросы SPIN", uz: "SPIN savollari", pl: "Pytania SPIN" },
  spinHint: {
    ru: "По порядку: как у него сейчас, замечает ли проблему, к чему она ведёт, нужна ли ему польза. Один вопрос за раз, после «пользы» — предложение макета.",
    uz: "Tartib bilan: hozir qanday, muammoni sezadimi, u nimaga olib keladi, foyda kerakmi. Bir martada bitta savol, «foyda»dan keyin maket taklifi.",
    pl: "Po kolei: jak jest teraz, czy widzi problem, do czego prowadzi, czy korzyść jest mu potrzebna. Jedno pytanie naraz, po «korzyści» propozycja makiety.",
  },
  quick_spin_situation: { ru: "Ситуация", uz: "Vaziyat", pl: "Sytuacja" },
  quick_spin_problem: { ru: "Проблема", uz: "Muammo", pl: "Problem" },
  quick_spin_implication: { ru: "Последствия", uz: "Oqibat", pl: "Konsekwencje" },
  quick_spin_need: { ru: "Польза", uz: "Foyda", pl: "Korzyść" },
  /** Причина — как её записал скаут или Telegram, не переводится. */
  lineFailed: {
    ru: (why: string) => `не ушло${why ? `: ${why}` : ""}`,
    uz: (why: string) => `yuborilmadi${why ? `: ${why}` : ""}`,
    pl: (why: string) => `nie wysłano${why ? `: ${why}` : ""}`,
  },
  re_empty: { ru: "Пустое сообщение не отправить.", uz: "Bo‘sh xabarni yuborib bo‘lmaydi.", pl: "Pustej wiadomości nie da się wysłać." },
  re_too_long: {
    ru: "Слишком длинно: в Telegram одним сообщением уходит до 4000 знаков.",
    uz: "Juda uzun: Telegramda bitta xabarda 4000 belgigacha ketadi.",
    pl: "Za długo: w Telegramie jedna wiadomość to do 4000 znaków.",
  },
  // lib/admin/our-links.ts: адрес витрины или кейса, которого у нас нет.
  re_bad_link: {
    ru: "Ссылка не откроется: у клиента будет пустая страница. Поправьте и отправьте снова.",
    uz: "Havola ochilmaydi: mijozda bo‘sh sahifa chiqadi. Tuzatib, qayta yuboring.",
    pl: "Link się nie otworzy: klient zobaczy pustą stronę. Popraw i wyślij ponownie.",
  },
  badLinkFix: {
    ru: (link: string, fix: string) => `${link}: такой страницы нет, верная ссылка ${fix}.`,
    uz: (link: string, fix: string) => `${link}: bunday sahifa yo‘q, to‘g‘ri havola ${fix}.`,
    pl: (link: string, fix: string) => `${link}: takiej strony nie ma, poprawny link to ${fix}.`,
  },
  badLinkNone: {
    ru: (link: string) => `${link}: такой страницы нет. Ссылку на макет берите в «Макетах», на кейс — в «Кейсах» на сайте.`,
    uz: (link: string) => `${link}: bunday sahifa yo‘q. Maket havolasini «Maketlar»dan, loyiha havolasini saytdagi «Loyihalar»dan oling.`,
    pl: (link: string) => `${link}: takiej strony nie ma. Link do makiety weź z «Makiety», do realizacji — z «Realizacje» na stronie.`,
  },
  re_gone: {
    ru: "Переписка изменилась — обновите страницу.",
    uz: "Yozishma o‘zgardi — sahifani yangilang.",
    pl: "Rozmowa się zmieniła — odśwież stronę.",
  },
  re_manual: {
    ru: "Эта переписка шла с вашего телефона — ответьте там же.",
    uz: "Bu yozishma telefoningizdan bo‘lgan — o‘sha yerda javob bering.",
    pl: "Ta rozmowa szła z Twojego telefonu — odpowiedz tam.",
  },
  re_offline: {
    ru: "База не отвечает — попробуйте через минуту.",
    uz: "Baza javob bermayapti — bir daqiqadan keyin urinib ko‘ring.",
    pl: "Baza nie odpowiada — spróbuj za minutę.",
  },
  re_failed: {
    ru: "Не получилось поставить в отправку — попробуйте ещё раз.",
    uz: "Yuborishga qo‘yib bo‘lmadi — yana urinib ko‘ring.",
    pl: "Nie udało się dodać do wysyłki — spróbuj jeszcze raz.",
  },
  re_forbidden: {
    ru: "Лид не за вами — ответить отсюда нельзя.",
    uz: "Lid sizga biriktirilmagan — bu yerdan javob berib bo‘lmaydi.",
    pl: "Lead nie jest Twój — nie odpowiesz stąd.",
  },

  // ── Переписка с клиентом ──
  transcript: { ru: "Переписка с клиентом", uz: "Mijoz bilan yozishma", pl: "Korespondencja z klientem" },
  assistant: { ru: "ассистент", uz: "assistent", pl: "asystent" },
  noTranscript: {
    ru: "Переписки нет — заявка пришла формой, а не из чата.",
    uz: "Yozishma yo‘q — murojaat chatdan emas, formadan kelgan.",
    pl: "Brak korespondencji — zgłoszenie przyszło przez formularz, a nie z czatu.",
  },
  showTranscript: { ru: "Показать переписку", uz: "Yozishmani ko‘rsatish", pl: "Pokaż korespondencję" },
  botWrite: { ru: "Написать клиенту в бот", uz: "Mijozga botda yozish", pl: "Napisz klientowi w bocie" },
  botWriteSend: { ru: "Отправить", uz: "Yuborish", pl: "Wyślij" },
  botWritePlaceholder: { ru: "Текст клиенту", uz: "Mijozga matn", pl: "Tekst do klienta" },
  botWriteHint: {
    ru: "Уйдёт от бота студии, не с вашего аккаунта. После этого модель 7 дней молчит: разговор ведёте вы. Ответ клиента придёт вам в бот.",
    uz: "Sizning akkauntingizdan emas, studiya botidan ketadi. Shundan keyin model 7 kun jim turadi: suhbatni siz olib borasiz. Mijozning javobi sizga botga keladi.",
    pl: "Pójdzie od bota studia, nie z Twojego konta. Potem model milczy 7 dni: rozmowę prowadzisz Ty. Odpowiedź klienta przyjdzie do Ciebie w bocie.",
  },
  botWriteHelp: { ru: "Как писать клиенту в бот", uz: "Mijozga botda qanday yoziladi", pl: "Jak pisać do klienta w bocie" },
  transcriptHint: {
    ru: "всё, что клиент рассказал о деньгах и сроках",
    uz: "mijoz pul va muddatlar haqida aytgan hamma narsa",
    pl: "wszystko, co klient powiedział o pieniądzach i terminach",
  },
  takeForTranscript: {
    ru: "Возьмите лида в работу, чтобы прочитать переписку.",
    uz: "Yozishmani o‘qish uchun lidni ishga oling.",
    pl: "Przejmij leada, aby przeczytać korespondencję.",
  },

  // ── Напоминания ──
  reminders: { ru: "Напоминания", uz: "Eslatmalar", pl: "Przypomnienia" },
  /** Ближайшее открытое напоминание — «Следующий шаг» (lib/admin/next-step.ts). */
  nextStep: {
    ru: (due: string, note: string | null) => `Следующий шаг: ${due}${note ? ` — ${note}` : ""}`,
    uz: (due: string, note: string | null) => `Keyingi qadam: ${due}${note ? ` — ${note}` : ""}`,
    pl: (due: string, note: string | null) => `Następny krok: ${due}${note ? ` — ${note}` : ""}`,
  },
  noNextStep: {
    ru: "Следующего шага нет: назначьте напоминание, когда и что сделать. Пока шаг впереди, бот «Порядок в лидах» про этот лид не спрашивает.",
    uz: "Keyingi qadam yo‘q: qachon va nima qilishni eslatma qilib qo‘ying. Qadam oldinda turganda «Lidlarda tartib» boti bu lid haqida so‘ramaydi.",
    pl: "Brak następnego kroku: ustaw przypomnienie, kiedy i co zrobić. Dopóki krok jest przed Tobą, bot porządku w leadach nie pyta o ten lead.",
  },
  remindersHelp: { ru: "Как работают напоминания", uz: "Eslatmalar qanday ishlaydi", pl: "Jak działają przypomnienia" },
  autoOff: { ru: "Выключить автонапоминания", uz: "Avtoeslatmalarni o‘chirish", pl: "Wyłącz automatyczne przypomnienia" },
  autoOn: { ru: "Включить автонапоминания", uz: "Avtoeslatmalarni yoqish", pl: "Włącz automatyczne przypomnienia" },
  noNote: { ru: "без пометки", uz: "izohsiz", pl: "bez opisu" },
  auto: { ru: "авто", uz: "avto", pl: "auto" },
  undelivered: {
    ru: (attempts: number) =>
      `не доставлено (${attempts} ${plural("ru", attempts, "попытка", "попытки", "попыток")}) — проверьте, не заблокирован ли бот`,
    uz: (attempts: number) => `yetkazilmadi (${attempts} ta urinish) — bot bloklanmaganini tekshiring`,
    pl: (attempts: number) =>
      `nie dostarczono (${attempts} ${plural("pl", attempts, "próba", "próby", "prób")}) — sprawdź, czy bot nie jest zablokowany`,
  },
  sent: { ru: "отправлено", uz: "yuborildi", pl: "wysłano" },
  overdue: { ru: "просрочено", uz: "muddati o‘tdi", pl: "po terminie" },
  done: { ru: "сделано", uz: "bajarildi", pl: "zrobione" },
  nothingPlanned: { ru: "Ничего не запланировано.", uz: "Hech narsa rejalashtirilmagan.", pl: "Nic nie zaplanowano." },
  remindIn: { ru: "напомнить через", uz: "eslatish:", pl: "przypomnij za" },
  hoursUnit: { ru: "ч.", uz: "soatdan keyin", pl: "godz." },
  remindWhat: { ru: "о чём напомнить", uz: "nima haqida eslatish", pl: "o czym przypomnieć" },
  setting: { ru: "Ставим…", uz: "Qo‘yilmoqda…", pl: "Ustawianie…" },
  set: { ru: "Поставить", uz: "Qo‘yish", pl: "Ustaw" },

  // ── Поля брифа ──
  who: { ru: "Кто", uz: "Kim", pl: "Kto" },
  company: { ru: "Компания", uz: "Kompaniya", pl: "Firma" },
  partner: { ru: "Партнёр", uz: "Hamkor", pl: "Partner" },
  niche: { ru: "Ниша", uz: "Soha", pl: "Branża" },
  services: { ru: "Услуги", uz: "Xizmatlar", pl: "Usługi" },
  budget: { ru: "Бюджет", uz: "Byudjet", pl: "Budżet" },
  timing: { ru: "Сроки", uz: "Muddatlar", pl: "Terminy" },
  authority: { ru: "Решение", uz: "Qaror", pl: "Decyzja" },
  need: { ru: "Потребность", uz: "Ehtiyoj", pl: "Potrzeba" },
  expertise: { ru: "Экспертиза", uz: "Mavzuni bilishi", pl: "Znajomość tematu" },
  priority: { ru: "Приоритет", uz: "Ustuvorlik", pl: "Priorytet" },
  wroteFrom: { ru: "Откуда писал", uz: "Qayerdan yozgan", pl: "Skąd pisał" },
  when: { ru: "Когда", uz: "Qachon", pl: "Kiedy" },
  where: { ru: "Где", uz: "Qayerda", pl: "Gdzie" },
  tgHandle: { ru: "Ник в Telegram", uz: "Telegramdagi nik", pl: "Nick w Telegramie" },
  handleHidden: { ru: "скрыт — лид сейчас не ваш", uz: "yashirilgan — lid hozir sizniki emas", pl: "ukryty — lead nie jest teraz Twój" },

  // ── Партнёр ──
  refDays: {
    ru: (days: number) => `по ссылке за ${days} дн. до заявки`,
    uz: (days: number) => `havola orqali, murojaatdan ${days} kun oldin`,
    pl: (days: number) => `z linku, ${days} ${plural("pl", days, "dzień", "dni", "dni")} przed zgłoszeniem`,
  },
  notCounted: {
    ru: (why: string) => `не засчитано: ${why}`,
    uz: (why: string) => `hisobga olinmadi: ${why}`,
    pl: (why: string) => `nie zaliczono: ${why}`,
  },
  partnerMissing: {
    ru: (code: string) => `код ${code} — партнёр не найден`,
    uz: (code: string) => `kod ${code} — hamkor topilmadi`,
    pl: (code: string) => `kod ${code} — nie znaleziono partnera`,
  },
  // «Промокод или кто привёл» — менеджер вписывает, что сказал клиент.
  promoLabel: { ru: "Промокод или кто привёл", uz: "Promokod yoki kim olib kelgan", pl: "Kod promocyjny lub kto przyprowadził" },
  promoPlaceholder: { ru: "AZIZ", uz: "AZIZ", pl: "AZIZ" },
  promoSave: { ru: "Записать", uz: "Yozish", pl: "Zapisz" },
  promoSaving: { ru: "Записываю…", uz: "Yozilmoqda…", pl: "Zapisuję…" },
  promoHint: {
    ru: "Клиент назвал промокод или сказал, кто его привёл, — впишите. Партнёру уйдёт строка в бот, деньги ему посчитаются сами.",
    uz: "Mijoz promokodni aytdi yoki kim olib kelganini aytdi — yozing. Hamkorga botda xabar boradi, puli o‘zi hisoblanadi.",
    pl: "Klient podał kod promocyjny albo powiedział, kto go przyprowadził — wpisz. Partner dostanie wiadomość w bocie, pieniądze policzą się same.",
  },
  promoOk: {
    ru: "Записано: клиент партнёра, партнёру ушла строка в бот.",
    uz: "Yozildi: hamkor mijozi, hamkorga botda xabar ketdi.",
    pl: "Zapisano: klient partnera, partner dostał wiadomość w bocie.",
  },
  promoVoid: {
    ru: "Записано, но не засчитано — причина рядом с именем партнёра.",
    uz: "Yozildi, lekin hisobga olinmadi — sababi hamkor ismi yonida.",
    pl: "Zapisano, ale nie zaliczono — powód jest obok nazwy partnera.",
  },
  promoNotFound: {
    ru: "Такого промокода нет. Проверьте у клиента, как пишется, или спросите руководителя.",
    uz: "Bunday promokod yo‘q. Mijozdan qanday yozilishini so‘rang yoki rahbardan so‘rang.",
    pl: "Nie ma takiego kodu. Sprawdź u klienta, jak się pisze, albo zapytaj kierownika.",
  },
  promoAlready: {
    ru: "Лид уже записан на партнёра. Поменять может только владелец — в проекте.",
    uz: "Lid allaqachon hamkorga yozilgan. Faqat egasi o‘zgartira oladi — loyihada.",
    pl: "Lead jest już zapisany na partnera. Zmienić może tylko właściciel — w projekcie.",
  },
  promoForbidden: {
    ru: "Вписать может тот, у кого лид, руководитель и владелец.",
    uz: "Lid kimda bo‘lsa, o‘sha, rahbar va egasi yoza oladi.",
    pl: "Wpisać może osoba, która ma leada, kierownik i właściciel.",
  },
  promoEmpty: {
    ru: "Впишите промокод или имя партнёра.",
    uz: "Promokod yoki hamkor ismini yozing.",
    pl: "Wpisz kod promocyjny lub nazwę partnera.",
  },
  promoFailed: {
    ru: "Не получилось записать. Попробуйте ещё раз.",
    uz: "Yozib bo‘lmadi. Yana urinib ko‘ring.",
    pl: "Nie udało się zapisać. Spróbuj jeszcze raz.",
  },

  brief: { ru: "Бриф", uz: "Brif", pl: "Brief" },
  quote: { ru: "Смета", uz: "Smeta", pl: "Kosztorys" },
  notes: { ru: "Заметки", uz: "Izohlar", pl: "Notatki" },
  footer: {
    ru: "Контакт и переписка открываются кнопкой, а не сразу: полный разговор — самое чувствительное из того, что клиент рассказал о своём бизнесе. Открытие этой карточки, каждое получение контакта и каждое чтение переписки записаны в журнал. Обсуждение видно всей команде — контакт клиента в него лучше не вставлять: закрытость контакта на этом и держится.",
    uz: "Kontakt va yozishma darhol emas, tugma bilan ochiladi: to‘liq suhbat — mijoz o‘z biznesi haqida aytganlarining eng nozik qismi. Bu kartochkaning ochilishi, kontaktni har bir olish va yozishmani har bir o‘qish jurnalga yoziladi. Muhokama butun jamoaga ko‘rinadi — mijoz kontaktini unga yozmagan ma’qul: kontaktning yopiqligi aynan shunga tayanadi.",
    pl: "Dane kontaktowe i korespondencja otwierają się przyciskiem, a nie od razu: pełna rozmowa to najbardziej wrażliwe z tego, co klient powiedział o swojej firmie. Otwarcie tej karty, każde pobranie danych kontaktowych i każde czytanie korespondencji są zapisywane w dzienniku. Dyskusję widzi cały zespół — lepiej nie wklejać do niej danych kontaktowych klienta: na tym opiera się ich poufność.",
  },
});

/** Обсуждение лида (components/admin/lead-thread.tsx). */
export const leadThreadDict = defineDict({
  title: { ru: "Обсуждение", uz: "Muhokama", pl: "Dyskusja" },
  edited: { ru: "· изменено", uz: "· tahrirlangan", pl: "· edytowano" },
  empty: { ru: "Пока пусто.", uz: "Hozircha bo‘sh.", pl: "Na razie pusto." },
  placeholder: {
    ru: "Что известно по этому клиенту",
    uz: "Bu mijoz haqida nima ma’lum",
    pl: "Co wiadomo o tym kliencie",
  },
  sending: { ru: "Отправляем…", uz: "Yuborilmoqda…", pl: "Wysyłanie…" },
  send: { ru: "Отправить", uz: "Yuborish", pl: "Wyślij" },
  visibility: {
    ru: "Видно всей команде. Владельцу лида придёт в Telegram.",
    uz: "Butun jamoaga ko‘rinadi. Lid egasiga Telegramda xabar keladi.",
    pl: "Widzi to cały zespół. Osoba prowadząca leada dostanie powiadomienie w Telegramie.",
  },
});

/** Смета (components/admin/quote-card.tsx). Строки самой сметы — из lib/admin/quote.ts. */
export const quoteCardDict = defineDict({
  weeks: {
    ru: (n: number) => `${n} нед.`,
    uz: (n: number) => `${n} hafta`,
    pl: (n: number) => `${n} tyg.`,
  },
  weeksRange: {
    ru: (low: number, high: number) => `${low}–${high} нед.`,
    uz: (low: number, high: number) => `${low}–${high} hafta`,
    pl: (low: number, high: number) => `${low}–${high} tyg.`,
  },
  afterCall: { ru: "после созвона", uz: "qo‘ng‘iroqdan keyin", pl: "po rozmowie" },
  fromShowcase: {
    ru: "цена с витрины, клиент её видел",
    uz: "narx vitrinadan, mijoz uni ko‘rgan",
    pl: "cena z witryny, klient ją widział",
  },
  fromCalculator: { ru: "по калькулятору сайта", uz: "sayt kalkulyatori bo‘yicha", pl: "wg kalkulatora na stronie" },
  floor: { ru: "не ниже", uz: "kamida", pl: "nie mniej niż" },
  ceiling: { ru: "до", uz: "ko‘pi bilan", pl: "do" },
  rush: { ru: "ускорение", uz: "tezlashtirish", pl: "przyspieszenie" },
  term: { ru: "срок", uz: "muddat", pl: "termin" },
  work: { ru: "Что входит", uz: "Nimalar kiradi", pl: "Co obejmuje" },
  chosen: { ru: "Выбрано", uz: "Tanlangan", pl: "Wybrano" },
  extras: { ru: "Что предложить дополнительно", uz: "Qo‘shimcha nima taklif qilish mumkin", pl: "Co zaproponować dodatkowo" },
  talk: { ru: "Что говорить", uz: "Nima deyish kerak", pl: "Co mówić" },
});

/** Общие кнопки (copy-message.tsx, submit-button.tsx) — подписи по умолчанию. */
export const panelButtonsDict = defineDict({
  copy: { ru: "Скопировать текст", uz: "Matnni nusxalash", pl: "Kopiuj tekst" },
  copied: { ru: "Скопировано", uz: "Nusxalandi", pl: "Skopiowano" },
  saving: { ru: "Сохраняю…", uz: "Saqlanmoqda…", pl: "Zapisywanie…" },
});

export const clauderyReplyDict = defineDict({
  noNick: { ru: "Без публичного @ника", uz: "Ochiq @nom yo‘q", pl: "Brak publicznej nazwy użytkownika" },
  unchecked: { ru: "Не удалось проверить @ник", uz: "@Nomni tekshirib bo‘lmadi", pl: "Nie udało się sprawdzić nazwy użytkownika" },
  noChat: { ru: "Активный чат этого заказа не найден.", uz: "Buyurtmaning faol suhbati topilmadi.", pl: "Nie znaleziono aktywnego czatu tego zamówienia." },
  write: { ru: "Написать через Claudery", uz: "Claudery orqali yozish", pl: "Napisz przez Claudery" },
  hint: {
    ru: "Вы пишете в Telegram от имени бота Claudery. Текстовые ответы появятся в переписке этой заявки.",
    uz: "Siz Telegram’da Claudery boti nomidan yozasiz. Matnli javoblar shu ariza yozishmasida ko‘rinadi.",
    pl: "Piszesz w Telegramie w imieniu bota Claudery. Odpowiedzi tekstowe znajdziesz w korespondencji tego zgłoszenia.",
  },
  send: { ru: "Отправить клиенту", uz: "Mijozga yuborish", pl: "Wyślij do klienta" },
  sent: { ru: "Сообщение отправлено через Claudery.", uz: "Xabar Claudery orqali yuborildi.", pl: "Wiadomość wysłana przez Claudery." },
  sentUnlogged: {
    ru: "Сообщение отправлено, но не попало в историю. Не отправляйте его повторно.",
    uz: "Xabar yuborildi, ammo tarixga yozilmadi. Qayta yubormang.",
    pl: "Wysłano, ale nie zapisano w historii. Nie wysyłaj ponownie.",
  },
  unavailable: {
    ru: "Не удалось подтвердить чат заказа. Обновите карточку и проверьте контакт.",
    uz: "Buyurtma suhbatini tasdiqlab bo‘lmadi. Sahifani yangilang va kontaktni tekshiring.",
    pl: "Nie udało się potwierdzić czatu zamówienia. Odśwież kartę i sprawdź kontakt.",
  },
  beforeSend: {
    ru: "Сбой в панели. Сообщение не передано в Telegram. Попробуйте позже.",
    uz: "Panelda xatolik yuz berdi. Xabar Telegram’ga uzatilmadi. Keyinroq urinib ko‘ring.",
    pl: "Błąd panelu. Wiadomość nie trafiła do Telegrama. Spróbuj później.",
  },
  botBlocked: {
    ru: "Клиент заблокировал бота Claudery. Написать через бота можно только после разблокировки.",
    uz: "Mijoz Claudery botini bloklagan. U blokni olib tashlagach, bot orqali yozish mumkin.",
    pl: "Klient zablokował bota Claudery. Możesz napisać przez bota dopiero po odblokowaniu.",
  },
  accountInactive: {
    ru: "Аккаунт клиента в Telegram деактивирован. Доставка невозможна.",
    uz: "Mijozning Telegram akkaunti faol emas. Xabarni yetkazib bo‘lmaydi.",
    pl: "Konto klienta w Telegramie jest nieaktywne. Dostarczenie wiadomości jest niemożliwe.",
  },
  startNeeded: {
    ru: "Бот не может начать диалог. Сначала клиенту нужно написать боту Claudery.",
    uz: "Bot suhbatni boshlay olmaydi. Avval mijoz Claudery botiga yozishi kerak.",
    pl: "Bot nie może rozpocząć rozmowy. Najpierw klient musi napisać do bota Claudery.",
  },
  chatNotFound: {
    ru: "Telegram не нашёл чат клиента. Проверьте, что открыли актуальный заказ.",
    uz: "Telegram mijoz suhbatini topmadi. Joriy buyurtmani ochganingizni tekshiring.",
    pl: "Telegram nie znalazł czatu klienta. Sprawdź, czy to aktualne zamówienie.",
  },
  telegramDenied: {
    ru: "Telegram запретил боту отправить сообщение в этот чат.",
    uz: "Telegram botga bu suhbatga xabar yuborishni taqiqladi.",
    pl: "Telegram zabronił botowi wysłania wiadomości na ten czat.",
  },
  botSetup: {
    ru: "Нужно проверить подключение бота Claudery. Обратитесь к администратору.",
    uz: "Claudery botining ulanishini tekshirish kerak. Administratorga murojaat qiling.",
    pl: "Trzeba sprawdzić połączenie z botem Claudery. Skontaktuj się z administratorem.",
  },
  rateLimited: {
    ru: "Telegram временно ограничил отправку.",
    uz: "Telegram xabar yuborishni vaqtincha chekladi.",
    pl: "Telegram tymczasowo ograniczył wysyłanie wiadomości.",
  },
  waitSeconds: {
    ru: (n: number) => `Подождите минимум ${n} с.`,
    uz: (n: number) => `Kamida ${n} soniya kuting.`,
    pl: (n: number) => `Poczekaj co najmniej ${n} s.`,
  },
  telegramRejected: {
    ru: "Telegram отклонил сообщение. Обратитесь к администратору.",
    uz: "Telegram xabarni rad etdi. Administratorga murojaat qiling.",
    pl: "Telegram odrzucił wiadomość. Skontaktuj się z administratorem.",
  },
  invalid: { ru: "Введите от 1 до 3500 знаков.", uz: "1 dan 3500 tagacha belgi kiriting.", pl: "Wpisz od 1 do 3500 znaków." },
  badLink: { ru: "Исправьте ссылку на проект DevUz.", uz: "DevUz loyihasi havolasini tuzating.", pl: "Popraw link do projektu DevUz." },
  unconfirmed: {
    ru: "Отправку подтвердить не удалось. Перед повтором проверьте переписку.",
    uz: "Yuborish tasdiqlanmadi. Qaytarishdan oldin yozishmani tekshiring.",
    pl: "Nie potwierdzono wysyłki. Przed ponowieniem sprawdź korespondencję.",
  },
  forbidden: { ru: "Нет доступа к контакту.", uz: "Kontaktga kirish yopiq.", pl: "Brak dostępu do danych kontaktowych." },
});
