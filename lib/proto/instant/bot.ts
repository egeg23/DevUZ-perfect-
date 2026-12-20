/**
 * «Макет в боте» — поток в личке бота студии.
 *
 * Владелец, 10.11.2026: «пользователь пишет название сайта, дальше
 * включается наш промпт, а в конце показываем стоимость сайта + допы как
 * обычно»; «категорию… выбирают сами, а мы тянем соответствующий макет».
 *
 *   /maket (или /start maket) → адрес сайта или «Сайта нет» → ниша кнопкой →
 *   виджет хода сборки (lib/proto/instant/widget) → «Открыть макет» → цена
 *   сайта и допов → лид в очередь тёплых лидов (routeNewLead), источник
 *   «mockup».
 *
 * Сайта нет — четыре вопроса (название, телефон, адрес, услуги с ценами).
 * Ниша без шаблона — честно «скоро», лид менеджеру.
 *
 * Это ответ на действие клиента, поэтому собирать можно и ночью; карточка
 * лида команде ночью ждёт утра по общему правилу (startQueue, «Ночью бот
 * молчит»). Правило «бот макеты сам не собирает» (AUTO_PROTO) — про касания
 * и здесь не тронуто: макет собирается только по просьбе самого клиента.
 */
import { cases } from "@/content/cases";
import { company } from "@/content/company";
import { friendCopy } from "@/content/friend-bot";
import { OFFER_MS, announceText } from "@/lib/admin/mockup-offer";
import { PROTOTYPE_HOURS } from "@/lib/admin/outreach";
import { CIRCLE_NICHES, CIRCLE_NICHE_RU, circleNicheOf, isCircleNiche, type CircleNiche } from "@/lib/admin/sales-after-reply";
import { FRIEND_START } from "@/lib/partners/friend";
import { buildInstant, type InstantBuild } from "@/lib/proto/instant/build";
import { limitVerdict, mayUseInstant, siteUrlOf } from "@/lib/proto/instant/limits";
import { addonTitle, announceExtra, offerAddons } from "@/lib/proto/instant/offer";
import { readClientSite, siteFromAnswers, type ReadResult } from "@/lib/proto/instant/read";
import type { Flow } from "@/lib/proto/instant/store";
import { INSTANT_LOCALES, instantReady, mockupSpeaks, siteLocaleOf, type InstantLocale, type InstantNiche, type InstantSite } from "@/lib/proto/instant/types";
import { STEP_WAIT, stepCaption, widgetHtml, widgetState, type BuildFail, type BuildStep, type WidgetInfo } from "@/lib/proto/instant/widget";

/** Сколько виден каждый шаг сборки в виджете. */
export const STEP_SHOW_MS = 1200;
import { esc } from "@/lib/proto/instant/safe";

export const INSTANT_CB = "im";
export const INSTANT_START = "maket";

export type Ctx = {
  chatId: number;
  tgId: number;
  username: string | null;
  locale: InstantLocale;
  /** id сотрудника, если пишет сотрудник: без лимита, макет тестовый, без лида. */
  staffId: string | null;
  /** Роль сотрудника по базе: пока поток закрыт, пускаем только admin и head. */
  role: string | null;
};

type Btn = { text: string; callback_data: string } | { text: string; url: string };

/** Всё, что поток делает снаружи: Telegram, база, модель. В тестах — подделка. */
export type Deps = {
  send: (chatId: number, html: string, rows?: Btn[][]) => Promise<number | null>;
  edit: (chatId: number, messageId: number, html: string) => Promise<boolean>;
  /** Открывается ли сайт (наш аудитор, lib/audit/fetch): null — да, иначе почему нет. Нет функции — тест: «да». */
  reachable?: (url: string) => Promise<string | null>;
  sendWidget: (chatId: number, input: { html: string; chatData: string; caption: string }) => Promise<number | null>;
  editWidget: (chatId: number, messageId: number, chatData: string) => Promise<boolean>;
  editCaption: (chatId: number, messageId: number, caption: string) => Promise<boolean>;
  flowOf: (chatId: number) => Promise<Flow | null>;
  saveFlow: (chatId: number, flow: Flow) => Promise<void>;
  dropFlow: (chatId: number) => Promise<void>;
  claimBuild: (chatId: number, flow: Flow) => Promise<boolean>;
  counts: (tgId: number) => Promise<{ mine: number; link: string | null; draft?: boolean } | null>;
  read: (url: string, niche: InstantNiche, locale: InstantLocale, onStep: (s: BuildStep, site?: InstantSite) => Promise<void>) => Promise<ReadResult>;
  /** Пауза между шагами виджета: сборка идёт миллисекунды, а человек должен успеть увидеть шаг. */
  pace?: (ms: number) => Promise<void>;
  save: (build: InstantBuild, ctx: Ctx) => Promise<{ id: string; token: string } | null>;
  lead: (input: LeadInput) => Promise<string | null>;
  setLead: (protoId: string, leadId: string) => Promise<void>;
  protoUrl: (token: string) => string;
  now: () => Date;
  /** MOCKUP_BOT_OPEN; в тестах — оба положения. */
  open?: boolean;
  /** Человек выбрал язык: бот дальше говорит на нём, выбор переживает выкатку. */
  setLang?: (chatId: number, locale: InstantLocale) => Promise<void>;
};

export type LeadInput = {
  ctx: Ctx;
  name: string;
  niche: CircleNiche;
  site: string | null;
  link: string | null;
  phone: string | null;
  why: "built" | "soon" | "failed";
};

/**
 * Через сколько часов дизайнер пришлёт макет, собранный вручную. Одно число
 * на всё: то же обещание, что в письмах касаний (PROTOTYPE_HOURS).
 */
export const MANUAL_HOURS = PROTOTYPE_HOURS;

/** Лид, которому макет собирают руками: сферы без шаблона или сборка не прошла. */
export const manualWhy = (why: LeadInput["why"]) => why !== "built";

/** Ниши кружков → ниши кейсов (forNiches в content/cases.ts). */
export const CASE_NICHES: Record<CircleNiche, readonly string[]> = {
  general: [],
  medcentr: ["medcentr"],
  stomatologiya: ["stomatologiya"],
  mebel: ["mebel"],
  restoran: ["restoran"],
  "salon-krasoty": [],
  turagentstvo: ["turagentstvo"],
  "uchebnyy-centr": ["uchebnyy-centr"],
  nedvizhimost: ["nedvizhimost", "agentstvo-nedvizhimosti"],
  avtoservis: ["avtoservis"],
  avtosalon: ["avtoservis"],
  magazin: ["internet-magazin"],
  stroitelstvo: ["stroitelnaya-kompaniya"],
  logistika: ["logistika"],
  uslugi: ["yurfirma", "svyaz"],
};

/**
 * Кейсы сферы клиента — до трёх ссылок на страницы кейсов; сферы нет или
 * кейсов в ней нет — страница всех кейсов. Адреса — devuz.studio/<язык>/cases,
 * их же пропускает badOurLinks.
 */
export function caseLinks(niche: CircleNiche, locale: InstantLocale): { name: string; url: string }[] {
  const keys = CASE_NICHES[niche];
  const found = cases.filter((c) => c.forNiches.some((n) => keys.includes(n))).slice(0, 3);
  if (found.length) return found.map((c) => ({ name: c.name, url: `https://devuz.studio/${siteLocaleOf(locale)}/cases/${c.slug}` }));
  return [{ name: ALL_CASES[locale], url: `https://devuz.studio/${siteLocaleOf(locale)}/cases` }];
}

const ALL_CASES: Record<InstantLocale, string> = { ru: "Все кейсы", uz: "Barcha keyslar", en: "All case studies", ar: "كل أعمالنا", pl: "Wszystkie realizacje" };

/** Ручной путь клиенту: честно про дизайнера и срок, и кейсы его сферы. */
export function manualText(locale: InstantLocale, niche: CircleNiche): string {
  const links = caseLinks(niche, locale).map((c) => `• <a href="${esc(c.url)}">${esc(c.name)}</a>`);
  return [T[locale].manual(MANUAL_HOURS), "", ...links].join("\n");
}

/** Instagram в ответе клиента: ссылка на профиль. Сайта по нему не прочитать — идём вопросами. */
export function instagramOf(text: string): string | null {
  const m = /instagram\.com\/([A-Za-z0-9._]{2,30})/i.exec(text);
  return m && !/^(p|reel|reels|stories|explore)$/i.test(m[1]) ? m[1] : null;
}

const T = {
  ru: {
    ask: "Соберу макет вашего сайта прямо здесь, за пару минут.\n\nПришлите адрес сайта вашей компании, например <code>clinic.uz</code>. Сайта нет, только Instagram — нажмите «Сайта нет».",
    nosite: "Сайта нет",
    badUrl: "Не похоже на адрес сайта. Пришлите адрес вида <code>clinic.uz</code> или нажмите «Сайта нет».",
    niche: "Чем занимается ваша компания? Выберите, и я возьму готовый макет под вашу сферу.",
    other: "Другое",
    qWhat: "Напишите в двух словах, чем занимается компания, например <code>ремонт квартир</code> или <code>юридические услуги</code>. Возьму самый близкий наш макет.",
    qName: "Как называется ваша компания?",
    qPhone: "Телефон для записи, например <code>+998 90 123 45 67</code>",
    qAddress: "Адрес, как его ищут клиенты. Нет адреса — напишите «нет».",
    qServices: "Перечислите 3-6 услуг, каждую с новой строки. Цену, если есть, — через тире: <code>Чистка - 300 000 сум</code>",
    badPhone: "Не вижу номера. Пришлите телефон цифрами.",
    has: (link: string) => `Ваш макет уже собран, он один на аккаунт: <a href="${esc(link)}">открыть макет</a>.\n\nХотите доработать или собрать сайт — напишите здесь, менеджер ответит.`,
    busy: "Уже собираю, ещё минутку.",
    later: "Сейчас не получается проверить очередь. Попробуйте через пару минут: /maket",
    open: "Не получилось открыть сайт. Проверьте адрес и пришлите ещё раз или нажмите «Сайта нет».",
    failed: `Собрать сам не смог: макет соберёт наш дизайнер вручную и пришлёт сюда в течение ${PROTOTYPE_HOURS} часов.`,
    ready: (name: string) => `Готово! Макет сайта «${esc(name)}» по вашим данным.\n\nСсылка открыта 48 часов. Потом понадобится пароль, его можно попросить здесь.`,
    openBtn: "Открыть макет",
    adminBtn: "🛠 Админка",
    admin: "Админка рядом: туда приходят записи и заявки с макета, демо-данные. Попробуйте записаться на макете и откройте админку.",
    addons: "Что можно добавить к сайту:",
    kpBtn: "📄 Коммерческое предложение",
    kp: "Коммерческое предложение на нашем бланке: выберите основу и допы, итог посчитается сам. Цена закреплена на 48 часов.",
    after: "Хотите такой сайт? Напишите здесь «Да», менеджер свяжется и ответит на вопросы.",
    greet: "Здравствуйте! Соберём макет вашего нового сайта прямо здесь, за 2 минуты и бесплатно. Пришлите адрес вашего сайта или Instagram.",
    greetGo: "Собрать макет",
    greetOther: "У меня другой вопрос",
    manual: (h: number) => `Для вашей сферы макет соберёт наш дизайнер вручную, пришлём сюда в течение ${h} часов. Пока посмотрите, что мы уже делали:`,
  },
  uz: {
    ask: "Saytingiz maketini shu yerning o‘zida, bir-ikki daqiqada yig‘ib beraman.\n\nKompaniyangiz sayti manzilini yuboring, masalan <code>clinic.uz</code>. Sayt yo‘q, faqat Instagram bo‘lsa — «Sayt yo‘q» tugmasini bosing.",
    nosite: "Sayt yo‘q",
    badUrl: "Bu sayt manziliga o‘xshamaydi. <code>clinic.uz</code> ko‘rinishidagi manzilni yuboring yoki «Sayt yo‘q» tugmasini bosing.",
    niche: "Kompaniyangiz nima bilan shug‘ullanadi? Tanlang, sohangizga mos tayyor maketni olaman.",
    other: "Boshqa",
    qWhat: "Kompaniya nima bilan shug‘ullanishini ikki so‘zda yozing, masalan <code>kvartira ta’miri</code> yoki <code>yuridik xizmatlar</code>. Eng yaqin maketimizni olaman.",
    qName: "Kompaniyangiz nomi qanday?",
    qPhone: "Yozilish uchun telefon, masalan <code>+998 90 123 45 67</code>",
    qAddress: "Mijozlar qidiradigan manzil. Manzil yo‘q bo‘lsa — «yo‘q» deb yozing.",
    qServices: "3-6 ta xizmatni har birini yangi qatordan yozing. Narxi bo‘lsa, tire orqali: <code>Tozalash - 300 000 so‘m</code>",
    badPhone: "Raqamni ko‘rmayapman. Telefonni raqamlar bilan yuboring.",
    has: (link: string) => `Maketingiz allaqachon tayyor, bitta akkauntga bitta: <a href="${esc(link)}">maketni ochish</a>.\n\nSaytni yig‘ish yoki o‘zgartirish kerak bo‘lsa, shu yerda yozing, menejer javob beradi.`,
    busy: "Yig‘yapman, bir daqiqa.",
    later: "Hozir navbatni tekshirib bo‘lmayapti. Bir-ikki daqiqadan keyin urinib ko‘ring: /maket",
    open: "Saytni ochib bo‘lmadi. Manzilni tekshirib, qayta yuboring yoki «Sayt yo‘q» tugmasini bosing.",
    failed: `O‘zim yig‘a olmadim: maketni dizaynerimiz qo‘lda yig‘ib, ${PROTOTYPE_HOURS} soat ichida shu yerga yuboradi.`,
    ready: (name: string) => `Tayyor! «${esc(name)}» sayti maketi sizning ma’lumotlaringiz bo‘yicha.\n\nHavola 48 soat ochiq, keyin parol bilan: uni shu yerda so‘rang.`,
    openBtn: "Maketni ochish",
    adminBtn: "🛠 Admin panel",
    admin: "Admin panel yonida: maketdagi yozuvlar va arizalar shu yerga keladi, demo ma’lumotlar. Maketda yozilib ko‘ring va admin panelni oching.",
    addons: "Saytga nimalar qo‘shish mumkin:",
    kpBtn: "📄 Tijorat taklifi",
    kp: "Blankamizdagi tijorat taklifi: asos va qo‘shimchalarni tanlang, jami o‘zi hisoblanadi. Narx 48 soatga qotirildi.",
    after: "Shunday sayt kerakmi? Shu yerda «Ha» deb yozing, menejer bog‘lanadi.",
    greet: "Assalomu alaykum! Yangi saytingiz maketini shu yerning o‘zida, 2 daqiqada va bepul yig‘amiz. Saytingiz yoki Instagram manzilini yuboring.",
    greetGo: "Maketni yig‘ish",
    greetOther: "Boshqa savolim bor",
    manual: (h: number) => `Sohangiz uchun maketni dizaynerimiz qo‘lda yig‘adi, ${h} soat ichida shu yerga yuboramiz. Hozircha qilgan ishlarimizni ko‘ring:`,
  },
  en: {
    ask: "I’ll build a mockup of your website right here in a couple of minutes.\n\nSend your company’s website address, for example <code>clinic.com</code>. No website, only Instagram? Tap «No website».",
    nosite: "No website",
    badUrl: "That doesn’t look like a website address. Send an address like <code>clinic.com</code> or tap «No website».",
    niche: "What does your company do? Pick one and I’ll take a ready mockup for your field.",
    other: "Other",
    qWhat: "Describe in two words what your company does, for example <code>apartment renovation</code> or <code>legal services</code>. I’ll take our closest mockup.",
    qName: "What is your company called?",
    qPhone: "Phone number for bookings, for example <code>+48 512 345 678</code>",
    qAddress: "Your address, the way clients search for it. No address? Write «no».",
    qServices: "List 3-6 services, one per line. Add the price after a hyphen if you have one: <code>Cleaning - 50 $</code>",
    badPhone: "I can’t see a number. Please send the phone number in digits.",
    has: (link: string) => `Your mockup is already built, one per account: <a href="${esc(link)}">open the mockup</a>.\n\nWant changes or a full website? Write here and a manager will reply.`,
    busy: "Already building, one more minute.",
    later: "I can’t check the queue right now. Please try again in a couple of minutes: /maket",
    open: "I couldn’t open the website. Check the address and send it again, or tap «No website».",
    failed: `I couldn’t build it myself: our designer will build the mockup by hand and send it here within ${PROTOTYPE_HOURS} hours.`,
    ready: (name: string) => `Done! A website mockup for «${esc(name)}» based on your details.\n\nThe link is open for 48 hours, after that by password: ask for it here.`,
    openBtn: "Open the mockup",
    adminBtn: "🛠 Admin panel",
    admin: "The admin panel is next to it: bookings and requests from the mockup arrive there, with demo data. Try booking on the mockup and open the admin panel.",
    addons: "What you can add to the website:",
    kpBtn: "📄 Commercial offer",
    kp: "A commercial offer on our letterhead: choose the base and the extras, the total adds up by itself. The price is fixed for 48 hours.",
    after: "Want a website like this? Write «Yes» here and a manager will get in touch and answer your questions.",
    greet: "Hello! We’ll build a mockup of your new website right here, in 2 minutes and for free. Send your website or Instagram address.",
    greetGo: "Build a mockup",
    greetOther: "I have another question",
    manual: (h: number) => `For your field our designer will build the mockup by hand and send it here within ${h} hours. Meanwhile, take a look at what we have already made:`,
  },
  ar: {
    ask: "سأجهّز نموذجًا لموقعكم هنا مباشرة خلال دقيقتين.\n\nأرسلوا عنوان موقع شركتكم، مثلًا <code>clinic.com</code>. لا يوجد موقع، فقط Instagram؟ اضغطوا «لا يوجد موقع».",
    nosite: "لا يوجد موقع",
    badUrl: "هذا لا يشبه عنوان موقع. أرسلوا عنوانًا مثل <code>clinic.com</code> أو اضغطوا «لا يوجد موقع».",
    niche: "ما مجال عمل شركتكم؟ اختاروا، وسآخذ نموذجًا جاهزًا لمجالكم.",
    other: "مجال آخر",
    qWhat: "اكتبوا بكلمتين ما الذي تقوم به الشركة، مثلًا <code>تجديد الشقق</code> أو <code>خدمات قانونية</code>. سآخذ أقرب نموذج لدينا.",
    qName: "ما اسم شركتكم؟",
    qPhone: "رقم الهاتف للحجز، مثلًا <code>+971 50 123 4567</code>",
    qAddress: "العنوان كما يبحث عنه العملاء. لا يوجد عنوان؟ اكتبوا «لا».",
    qServices: "اكتبوا من 3 إلى 6 خدمات، كل خدمة في سطر. السعر إن وُجد بعد شرطة: <code>تنظيف - 50 $</code>",
    badPhone: "لا أرى رقمًا. أرسلوا رقم الهاتف بالأرقام.",
    has: (link: string) => `نموذجكم جاهز بالفعل، نموذج واحد لكل حساب: <a href="${esc(link)}">افتحوا النموذج</a>.\n\nتريدون تعديله أو بناء الموقع؟ اكتبوا هنا وسيرد المدير.`,
    busy: "أعمل عليه الآن، دقيقة واحدة.",
    later: "لا يمكنني التحقق من الدور الآن. حاولوا بعد دقيقتين: /maket",
    open: "لم أتمكن من فتح الموقع. تحققوا من العنوان وأرسلوه مرة أخرى أو اضغطوا «لا يوجد موقع».",
    failed: `لم أتمكن من تجهيزه بنفسي: سيجهّز مصممنا النموذج يدويًا ويرسله هنا خلال ${PROTOTYPE_HOURS} ساعة.`,
    ready: (name: string) => `تم! نموذج موقع «${esc(name)}» حسب بياناتكم.\n\nالرابط مفتوح 48 ساعة، بعدها بكلمة مرور: اطلبوها هنا.`,
    openBtn: "افتحوا النموذج",
    adminBtn: "🛠 لوحة الإدارة",
    admin: "لوحة الإدارة بجانبه: تصل إليها الحجوزات والطلبات من النموذج، ببيانات تجريبية. جرّبوا الحجز في النموذج وافتحوا لوحة الإدارة.",
    addons: "ما يمكن إضافته إلى الموقع:",
    kpBtn: "📄 العرض التجاري",
    kp: "عرض تجاري على ورقتنا الرسمية: اختاروا الأساس والإضافات، والمجموع يُحسب تلقائيًا. السعر ثابت لمدة 48 ساعة.",
    after: "تريدون موقعًا كهذا؟ اكتبوا هنا «نعم» وسيتواصل معكم المدير ويجيب عن أسئلتكم.",
    greet: "مرحبًا! سنجهّز نموذجًا لموقعكم الجديد هنا مباشرة، خلال دقيقتين ومجانًا. أرسلوا عنوان موقعكم أو حسابكم على Instagram.",
    greetGo: "جهّزوا النموذج",
    greetOther: "لديّ سؤال آخر",
    manual: (h: number) => `لمجالكم سيجهّز مصممنا النموذج يدويًا ويرسله هنا خلال ${h} ساعة. وإلى ذلك الحين، اطّلعوا على أعمالنا:`,
  },
  pl: {
    ask: "Zbuduję makietę Twojej strony tutaj, w kilka minut.\n\nWyślij adres strony swojej firmy, na przykład <code>klinika.pl</code>. Nie masz strony, tylko Instagram? Naciśnij «Nie mam strony».",
    nosite: "Nie mam strony",
    badUrl: "To nie wygląda na adres strony. Wyślij adres w rodzaju <code>klinika.pl</code> albo naciśnij «Nie mam strony».",
    niche: "Czym zajmuje się Twoja firma? Wybierz, a wezmę gotową makietę dla Twojej branży.",
    other: "Inna branża",
    qWhat: "Napisz w dwóch słowach, czym zajmuje się firma, na przykład <code>remont mieszkań</code> albo <code>usługi prawne</code>. Wezmę naszą najbliższą makietę.",
    qName: "Jak nazywa się Twoja firma?",
    qPhone: "Telefon do zapisów, na przykład <code>+48 512 345 678</code>",
    qAddress: "Adres, tak jak szukają go klienci. Nie ma adresu? Napisz «nie».",
    qServices: "Wypisz 3-6 usług, każdą w nowej linii. Cenę, jeśli jest, po myślniku: <code>Czyszczenie - 200 zł</code>",
    badPhone: "Nie widzę numeru. Wyślij telefon cyframi.",
    has: (link: string) => `Twoja makieta jest już gotowa, jedna na konto: <a href="${esc(link)}">otwórz makietę</a>.\n\nChcesz ją dopracować albo zbudować stronę? Napisz tutaj, menedżer odpowie.`,
    busy: "Już buduję, jeszcze minutka.",
    later: "Nie mogę teraz sprawdzić kolejki. Spróbuj za kilka minut: /maket",
    open: "Nie udało się otworzyć strony. Sprawdź adres i wyślij go jeszcze raz albo naciśnij «Nie mam strony».",
    failed: `Nie udało mi się zbudować jej samemu: nasz projektant zbuduje makietę ręcznie i wyśle ją tutaj w ciągu ${PROTOTYPE_HOURS} godzin.`,
    ready: (name: string) => `Gotowe! Makieta strony «${esc(name)}» na podstawie Twoich danych.\n\nLink jest otwarty przez 48 godzin, potem na hasło: poproś o nie tutaj.`,
    openBtn: "Otwórz makietę",
    adminBtn: "🛠 Panel administracyjny",
    admin: "Panel administracyjny jest obok: trafiają tam zapisy i zgłoszenia z makiety, dane demo. Zapisz się na makiecie i otwórz panel.",
    addons: "Co można dodać do strony:",
    kpBtn: "📄 Oferta handlowa",
    kp: "Oferta handlowa na naszym papierze firmowym: wybierz podstawę i dodatki, suma policzy się sama. Cena jest zablokowana na 48 godzin.",
    after: "Chcesz taką stronę? Napisz tutaj «Tak», menedżer się z Tobą skontaktuje i odpowie na pytania.",
    greet: "Dzień dobry! Zbudujemy makietę Twojej nowej strony tutaj, w 2 minuty i za darmo. Wyślij adres swojej strony albo Instagrama.",
    greetGo: "Zbuduj makietę",
    greetOther: "Mam inne pytanie",
    manual: (h: number) => `Dla Twojej branży makietę zbuduje ręcznie nasz projektant, wyślemy ją tutaj w ciągu ${h} godzin. Na razie zobacz, co już zrobiliśmy:`,
  },
} as const;

/** Узбекские названия ниш для кнопок; русские — CIRCLE_NICHE_RU. */
const NICHE_UZ: Record<CircleNiche, string> = {
  general: "Boshqa",
  medcentr: "Tibbiyot markazi",
  stomatologiya: "Stomatologiya",
  mebel: "Mebel-ta’mir",
  restoran: "Restoran",
  "salon-krasoty": "Go‘zallik saloni",
  turagentstvo: "Turagentlik",
  "uchebnyy-centr": "O‘quv markazi",
  nedvizhimost: "Ko‘chmas mulk",
  avtoservis: "Avtoservis",
  avtosalon: "Avtosalon",
  magazin: "Internet-do‘kon",
  stroitelstvo: "Qurilish va ta’mir",
  logistika: "Logistika",
  uslugi: "Biznes xizmatlari",
};

/** Названия ниш на кнопках на английском, арабском и польском. */
const NICHE_EXTRA: Record<"en" | "ar" | "pl", Record<CircleNiche, string>> = {
  en: { general: "Other", medcentr: "Medical center", stomatologiya: "Dentistry", mebel: "Furniture and renovation", restoran: "Restaurant", "salon-krasoty": "Beauty salon", turagentstvo: "Travel agency", "uchebnyy-centr": "Training center", nedvizhimost: "Real estate", avtoservis: "Car service", avtosalon: "Car dealership", magazin: "Online store", stroitelstvo: "Construction", logistika: "Logistics", uslugi: "Business services" },
  ar: { general: "مجال آخر", medcentr: "مركز طبي", stomatologiya: "طب الأسنان", mebel: "أثاث وتجديد", restoran: "مطعم", "salon-krasoty": "صالون تجميل", turagentstvo: "وكالة سفر", "uchebnyy-centr": "مركز تدريب", nedvizhimost: "عقارات", avtoservis: "صيانة سيارات", avtosalon: "معرض سيارات", magazin: "متجر إلكتروني", stroitelstvo: "بناء وتشطيب", logistika: "شحن ولوجستيات", uslugi: "خدمات للأعمال" },
  pl: { general: "Inna branża", medcentr: "Centrum medyczne", stomatologiya: "Stomatologia", mebel: "Meble i remont", restoran: "Restauracja", "salon-krasoty": "Salon urody", turagentstvo: "Biuro podróży", "uchebnyy-centr": "Centrum szkoleniowe", nedvizhimost: "Nieruchomości", avtoservis: "Warsztat samochodowy", avtosalon: "Salon samochodowy", magazin: "Sklep internetowy", stroitelstvo: "Budowa i remont", logistika: "Logistyka", uslugi: "Usługi dla firm" },
};

export function nicheLabel(n: CircleNiche, locale: InstantLocale): string {
  if (n === "general") return T[locale].other;
  if (locale === "uz") return NICHE_UZ[n];
  if (locale === "ru") return CIRCLE_NICHE_RU[n];
  return NICHE_EXTRA[locale][n];
}

/** Допы ниши — те же, что в КП (lib/proto/instant/offer): цены из планов наших макетов. */
export function addonLines(locale: InstantLocale, niche: InstantNiche = "stomatologiya"): string[] {
  return offerAddons(niche).map((a) => `• ${esc(addonTitle(a, locale))}: ${a.price} $`);
}

/** Цена: те же спецусловия 48 часов, что после любого макета, и допы из плана. */
export function priceText(locale: InstantLocale, now: Date, niche: InstantNiche = "stomatologiya"): string {
  const expires = new Date(now.getTime() + OFFER_MS).toISOString();
  const announce = locale === "ru" || locale === "uz" ? announceText(locale, expires) : announceExtra(locale, expires);
  return [esc(announce), "", T[locale].addons, ...addonLines(locale, niche), "", T[locale].after].join("\n");
}

export function nicheRows(locale: InstantLocale): Btn[][] {
  const label = (n: CircleNiche) => nicheLabel(n, locale);
  const order = [...CIRCLE_NICHES.filter((n) => n !== "general"), "general" as const];
  const rows: Btn[][] = [];
  for (let i = 0; i < order.length; i += 2) {
    rows.push(order.slice(i, i + 2).map((n) => ({ text: label(n), callback_data: `${INSTANT_CB}:n:${n}` })));
  }
  return rows;
}

const fresh = (ctx: Ctx, stage: Flow["stage"]): Flow => ({
  stage,
  locale: ctx.locale,
  url: null,
  nosite: false,
  niche: null,
  answers: {},
  at: new Date().toISOString(),
});

/**
 * Проверка лимита: клиенту один макет на аккаунт, сотруднику без лимита.
 * Отказ — сообщение клиенту. Прошлая сборка не прошла проверку (черновик) —
 * ссылки на неё нет: макет собирает дизайнер, об этом и говорим.
 */
async function allowed(ctx: Ctx, deps: Deps): Promise<boolean> {
  const counts = await deps.counts(ctx.tgId);
  // База не ответила — лимит не проверить: не собираем, говорим честно.
  if (!counts) {
    await deps.send(ctx.chatId, T[ctx.locale].later);
    return false;
  }
  if (limitVerdict({ staff: Boolean(ctx.staffId), mine: counts.mine }) === "has") {
    const link = counts.link && !counts.draft ? deps.protoUrl(counts.link) : "";
    await deps.send(ctx.chatId, link ? T[ctx.locale].has(link) : T[ctx.locale].failed);
    return false;
  }
  return true;
}

/**
 * Язык — первым вопросом (владелец, 12.11.2026: «чтобы бот после приветствия
 * сразу предлагал сделать макет прямо внутри… Но перед этим, чтобы выбрал
 * язык бота и макета»). Один выбор на всё: на нём бот говорит дальше и на нём
 * собирается макет. Вопрос на всех языках сразу: чей язык у человека, мы ещё
 * не знаем.
 *
 * 13.11.2026 (владелец: «В тг боте добавляем при старте еще языки
 * (английский, арабский, польский)»): кнопок пять. Макет на en, ar, pl
 * собирается у сфер с переводом (MOCKUP_EXTRA), остальные сферы на этих
 * языках — ручным путём.
 */
export const LANG_TEXT = [
  "Здравствуйте! На каком языке вам удобнее? На нём же соберём макет.",
  "Assalomu alaykum! Qaysi tilda qulay? Maketni ham shu tilda yig‘amiz.",
  "Hello! Which language do you prefer? We’ll build the mockup in it too.",
  "مرحبًا! ما اللغة الأنسب لكم؟ سنجهّز النموذج بها أيضًا.",
  "Dzień dobry! W jakim języku Ci wygodniej? W nim też zbudujemy makietę.",
].join("\n\n");
const LANG_ROWS: Btn[][] = [
  [
    { text: "🇷🇺 Русский", callback_data: `${INSTANT_CB}:l:ru` },
    { text: "🇺🇿 O‘zbekcha", callback_data: `${INSTANT_CB}:l:uz` },
  ],
  [
    { text: "🇬🇧 English", callback_data: `${INSTANT_CB}:l:en` },
    { text: "🇸🇦 العربية", callback_data: `${INSTANT_CB}:l:ar` },
  ],
  [{ text: "🇵🇱 Polski", callback_data: `${INSTANT_CB}:l:pl` }],
];

export const isInstantLocale = (v: string | undefined): v is InstantLocale => (INSTANT_LOCALES as readonly string[]).includes(v ?? "");

/** Язык словом вместо кнопки: «русский», «o‘zbekcha», «узб», «english», «العربية», «polski». */
export function langOfText(text: string): InstantLocale | null {
  const v = text.trim().toLowerCase();
  if (v.length > 24) return null;
  if (/^(🇷🇺\s*)?(рус|rus|ru$)/.test(v)) return "ru";
  if (/^(🇺🇿\s*)?(o['‘’`ʻ]?zb|uzb|узб|ўзб|uz$)/.test(v)) return "uz";
  if (/^(🇬🇧\s*|🇺🇸\s*)?(eng|англ|en$|ingliz)/.test(v)) return "en";
  if (/^(🇸🇦\s*|🇦🇪\s*)?(عرب|العرب|arab|араб|ar$)/.test(v)) return "ar";
  if (/^(🇵🇱\s*)?(pol|поль|pl$)/.test(v)) return "pl";
  return null;
}

async function askLang(ctx: Ctx, deps: Deps, next: "greet" | "url", pending?: string): Promise<void> {
  await deps.saveFlow(ctx.chatId, { ...fresh(ctx, "lang"), next, ...(pending ? { pending } : {}) });
  await deps.send(ctx.chatId, LANG_TEXT, LANG_ROWS);
}

/** Предложение макета на выбранном языке: «Собрать макет» или «другой вопрос». */
async function offerInstant(ctx: Ctx, deps: Deps): Promise<void> {
  const t = T[ctx.locale];
  await deps.saveFlow(ctx.chatId, fresh(ctx, "greet"));
  await deps.send(ctx.chatId, t.greet, [
    [{ text: t.greetGo, callback_data: `${INSTANT_CB}:go` }],
    [{ text: t.greetOther, callback_data: `${INSTANT_CB}:other` }],
  ]);
}

/** Язык выбран: запомнить и идти туда, куда человек шёл. */
async function pickLang(ctx: Ctx, flow: Flow | null, locale: InstantLocale, deps: Deps): Promise<void> {
  await deps.setLang?.(ctx.chatId, locale);
  const to: Ctx = { ...ctx, locale };
  if (flow?.pending && (await takeAddress(to, { ...fresh(to, "greet") }, flow.pending, deps))) return;
  if (flow?.next === "url") {
    await startInstant(to, deps);
    return;
  }
  await offerInstant(to, deps);
}

/** Поток открыт этому человеку? Нет — вызывающий ведёт себя как раньше. */
export const instantOpenFor = (ctx: Pick<Ctx, "role">, open?: boolean) => mayUseInstant(ctx.role, open);

export async function startInstant(ctx: Ctx, deps: Deps): Promise<void> {
  if (!instantOpenFor(ctx, deps.open)) return;
  if (!(await allowed(ctx, deps))) return;
  await deps.saveFlow(ctx.chatId, fresh(ctx, "url"));
  await deps.send(ctx.chatId, T[ctx.locale].ask, [[{ text: T[ctx.locale].nosite, callback_data: `${INSTANT_CB}:nosite` }]]);
}

/**
 * Первое сообщение нового клиента (владелец, 11.11.2026: «фишка с макетом
 * прямо в боте… стала прям основой при первом обращении клиента»). Адрес
 * сайта или Instagram сразу ведёт в сборку, «У меня другой вопрос» и любой
 * другой текст — в прежний разговор. Пока поток закрыт — false, приветствие
 * прежнее.
 */
export async function greetInstant(ctx: Ctx, deps: Deps): Promise<boolean> {
  if (!instantOpenFor(ctx, deps.open)) return false;
  await askLang(ctx, deps, "greet");
  return true;
}

/**
 * `/maket` и ссылка `?start=maket`: человек уже просит макет, поэтому после
 * языка сразу вопрос об адресе сайта, без «Собрать макет».
 */
export async function beginInstant(ctx: Ctx, deps: Deps): Promise<void> {
  if (!instantOpenFor(ctx, deps.open)) return;
  await askLang(ctx, deps, "url");
}

/** Адрес сайта или Instagram — дальше выбор сферы; иначе null. */
async function takeAddress(ctx: Ctx, flow: Flow, value: string, deps: Deps): Promise<boolean> {
  const insta = instagramOf(value);
  const url = insta ? null : siteUrlOf(value);
  if (!insta && !url) return false;
  if (!(await allowed(ctx, deps))) {
    await deps.dropFlow(ctx.chatId);
    return true;
  }
  // Сайт не открылся — говорим сразу, до сферы и виджета (владелец, 11.11.2026,
  // на «Dental.uz»: бот спросил сферу, начал сборку и только потом сдался).
  const fail = url && deps.reachable ? await deps.reachable(url) : null;
  if (fail) {
    console.error("макет в боте: сайт не открылся до сферы:", fail);
    await deps.saveFlow(ctx.chatId, { ...flow, stage: "url", url: null, fail });
    await deps.send(ctx.chatId, T[flow.locale].open, [[{ text: T[flow.locale].nosite, callback_data: `${INSTANT_CB}:nosite` }]]);
    return true;
  }
  const next: Flow = insta
    ? { ...flow, stage: "niche", nosite: true, url: null, answers: { ...flow.answers, instagram: insta } }
    : { ...flow, stage: "niche", url };
  await deps.saveFlow(ctx.chatId, next);
  await deps.send(ctx.chatId, T[flow.locale].niche, nicheRows(flow.locale));
  return true;
}

/**
 * Новый человек без /start сразу прислал адрес сайта или Instagram — это и
 * есть просьба о макете. Пока поток закрыт или это не адрес — false.
 */
export const looksLikeAddress = (text: string) => Boolean(instagramOf(text) || siteUrlOf(text.trim()));

export async function instantFromAddress(ctx: Ctx, text: string, deps: Deps): Promise<boolean> {
  if (!instantOpenFor(ctx, deps.open)) return false;
  if (!looksLikeAddress(text)) return false;
  // Адрес запоминаем и сначала спрашиваем язык: на нём пойдёт и сборка.
  await askLang(ctx, deps, "greet", text.trim().slice(0, 1500));
  return true;
}

/** Текст клиента во время потока. false — потока нет, пусть разбирает первичка. */
export async function handleInstantText(
  chatId: number,
  makeCtx: () => Promise<Ctx>,
  text: string,
  deps: Deps,
): Promise<boolean> {
  // Поток есть не у всех: кто его не начинал, тому — ни одного лишнего запроса, кроме этого.
  const flow = await deps.flowOf(chatId);
  if (!flow) return false;
  const made = await makeCtx();
  if (!instantOpenFor(made, deps.open)) {
    await deps.dropFlow(chatId);
    return false;
  }
  const value = text.trim().slice(0, 1500);
  if (flow.stage === "lang") {
    // Язык словом — как кнопкой; адрес — запомним и спросим язык ещё раз;
    // остальное — человек пришёл с вопросом, отвечает первичка.
    const said = langOfText(value);
    if (said) {
      await pickLang(made, flow, said, deps);
      return true;
    }
    if (looksLikeAddress(value)) {
      await askLang(made, deps, flow.next ?? "greet", value);
      return true;
    }
    await deps.dropFlow(chatId);
    return false;
  }
  // Дальше разговор идёт на выбранном языке, а не на языке приложения Telegram.
  const ctx: Ctx = { ...made, locale: flow.locale };
  const t = T[flow.locale];
  switch (flow.stage) {
    case "greet": {
      // Не адрес — человек пришёл с другим вопросом: приветствие отступает, отвечает первичка.
      if (await takeAddress(ctx, flow, value, deps)) return true;
      await deps.dropFlow(chatId);
      return false;
    }
    case "url": {
      if (await takeAddress(ctx, flow, value, deps)) return true;
      await deps.send(ctx.chatId, t.badUrl, [[{ text: t.nosite, callback_data: `${INSTANT_CB}:nosite` }]]);
      return true;
    }
    case "niche":
    case "q_what": {
      // Сферу написали словами (в ответ на «Другое» или вместо кнопки) — ближайший макет.
      if (value.length < 2) {
        await deps.send(ctx.chatId, t.niche, nicheRows(flow.locale));
        return true;
      }
      const next = { ...flow, answers: { ...flow.answers, what: value.slice(0, 120) } };
      await chooseNiche(ctx, next, nicheFromWords(value), deps);
      return true;
    }
    case "q_name":
      await deps.saveFlow(ctx.chatId, { ...flow, stage: "q_phone", answers: { ...flow.answers, name: value.slice(0, 60) } });
      await deps.send(ctx.chatId, t.qPhone);
      return true;
    case "q_phone":
      if (value.replace(/\D/g, "").length < 9) {
        await deps.send(ctx.chatId, t.badPhone);
        return true;
      }
      await deps.saveFlow(ctx.chatId, { ...flow, stage: "q_address", answers: { ...flow.answers, phone: value.slice(0, 30) } });
      await deps.send(ctx.chatId, t.qAddress);
      return true;
    case "q_address": {
      const none = /^(нет|yo['‘’`]?q|-|no|none|nie|لا|لا يوجد)$/i.test(value);
      await deps.saveFlow(ctx.chatId, { ...flow, stage: "q_services", answers: { ...flow.answers, address: none ? "" : value.slice(0, 140) } });
      await deps.send(ctx.chatId, t.qServices);
      return true;
    }
    case "q_services": {
      const next = { ...flow, answers: { ...flow.answers, services: value } };
      await deps.saveFlow(ctx.chatId, next);
      await runBuild(ctx, next, deps);
      return true;
    }
    case "building":
      await deps.send(ctx.chatId, t.busy);
      return true;
  }
}

/**
 * Кнопка потока: «Собрать макет», «У меня другой вопрос», «Сайта нет» или
 * ниша. "other" — вызывающий отвечает прежним приветствием первички.
 */
export async function handleInstantButton(ctx: Ctx, parts: readonly string[], deps: Deps): Promise<"other" | void> {
  if (!instantOpenFor(ctx, deps.open)) return;
  if (parts[1] === "other") {
    await deps.dropFlow(ctx.chatId);
    return "other";
  }
  const flow = (await deps.flowOf(ctx.chatId)) ?? null;
  if (parts[1] === "l") {
    if (isInstantLocale(parts[2])) await pickLang(ctx, flow, parts[2], deps);
    return;
  }
  // Язык выбран раньше в этом разговоре — он главнее языка приложения Telegram.
  if (flow && flow.stage !== "lang") ctx = { ...ctx, locale: flow.locale };
  if (parts[1] === "go") {
    await startInstant(ctx, deps);
    return;
  }
  if (!flow || flow.stage === "lang") {
    await beginInstant(ctx, deps);
    return;
  }
  const t = T[flow.locale];
  if (parts[1] === "nosite") {
    await deps.saveFlow(ctx.chatId, { ...flow, stage: "niche", nosite: true, url: null });
    await deps.send(ctx.chatId, t.niche, nicheRows(flow.locale));
    return;
  }
  if (parts[1] !== "n" || !isCircleNiche(parts[2]) || flow.stage === "building") return;
  if (parts[2] === "general") {
    // «Другое» — не тупик (владелец, 12.11.2026: «Мы теряем лидов из-за того,
    // что они нажимают "другая ниша"»): спрашиваем словами и берём ближайший макет.
    await deps.saveFlow(ctx.chatId, { ...flow, stage: "q_what" });
    await deps.send(ctx.chatId, t.qWhat);
    return;
  }
  await chooseNiche(ctx, flow, parts[2], deps);
}

/**
 * Сфера словами клиента → наш макет: те же слова, что узнают нишу кружка
 * (circleNicheOf). Не узнали — универсальный макет «Услуги для бизнеса»,
 * а пока его нет — ручной путь.
 */
export const FALLBACK_NICHE = "uslugi" as const;

/** Слова сфер на английском, польском и арабском: кружки их не знают. */
const EXTRA_WORDS: [RegExp, CircleNiche][] = [
  [/dent|teeth|tooth|orthodont|stomat|zęb|zab|أسنان|اسنان/i, "stomatologiya"],
  [/restaur|cafe|café|kawiarn|bistro|pizz|sushi|food|jedzen|مطعم|مقهى/i, "restoran"],
  [/clinic|medic|hospital|health|doctor|klinik|przychodni|lekarz|zdrow|عيادة|طبي|مستشفى|طبيب/i, "medcentr"],
];

export function nicheFromWords(text: string): CircleNiche {
  const extra = EXTRA_WORDS.find(([re]) => re.test(text));
  if (extra) return extra[1];
  const hit = circleNicheOf({ label: text });
  if (hit !== "general") return hit;
  return instantReady(FALLBACK_NICHE) ? FALLBACK_NICHE : "general";
}

async function chooseNiche(ctx: Ctx, flow: Flow, niche: CircleNiche, deps: Deps): Promise<void> {
  const t = T[flow.locale];
  // Сфера без шаблона или без перевода на язык клиента (en, ar, pl есть у
  // MOCKUP_EXTRA) — ручной путь: соберёт дизайнер, клиенту кейсы сферы.
  if (!instantReady(niche) || !mockupSpeaks(niche, flow.locale)) {
    await deps.dropFlow(ctx.chatId);
    await deps.send(ctx.chatId, manualText(flow.locale, niche));
    if (!ctx.staffId) await deps.lead({ ctx, name: ctx.username ? `@${ctx.username}` : "", niche, site: flow.url, link: null, phone: null, why: "soon" });
    return;
  }
  const next: Flow = { ...flow, niche };
  if (flow.nosite) {
    await deps.saveFlow(ctx.chatId, { ...next, stage: "q_name" });
    await deps.send(ctx.chatId, t.qName);
    return;
  }
  await deps.saveFlow(ctx.chatId, next);
  await runBuild(ctx, next, deps);
}

/** Адрес сайта без https:// и www. — для строки браузера в виджете. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

/**
 * Сборка с виджетом. Каждый шаг виджета — после настоящего шага:
 * сайт прочитан, логотип и цвета взяты, услуги разобраны, страница собрана,
 * проверка прошла, макет записан.
 */
export async function runBuild(ctx: Ctx, flow: Flow, deps: Deps): Promise<void> {
  const locale = flow.locale;
  const niche = flow.niche;
  if (!niche || !instantReady(niche)) return;
  if (!(await deps.claimBuild(ctx.chatId, flow))) {
    await deps.send(ctx.chatId, T[locale].busy);
    return;
  }
  // Лимит — ещё раз перед сборкой: между /maket и нишей мог собраться второй.
  if (!(await allowed(ctx, deps))) {
    await deps.dropFlow(ctx.chatId);
    return;
  }

  // Адрес сайта клиента — в строку браузера виджета с первого кадра.
  const host = flow.url && !flow.nosite ? hostOf(flow.url) : null;
  const widget = await deps.sendWidget(ctx.chatId, { html: widgetHtml(locale, niche), chatData: widgetState("read", false, { host }), caption: stepCaption(locale, "read") });
  // Приложение без виджетов (или метод не принят) — тот же ход обычным сообщением.
  const status = widget === null ? await deps.send(ctx.chatId, stepCaption(locale, "read")) : null;
  let info: WidgetInfo = { host };
  const learn = (x: InstantSite) => {
    info = {
      host,
      name: x.name,
      color: x.color,
      services: x.services.map((v) => v.name),
      prices: x.services.map((v) => v.price),
      sub: x.tagline || x.city,
      phone: x.phone,
    };
  };
  const pace = deps.pace ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const step = async (s: BuildStep, failed: BuildFail | false = false) => {
    // Постановка поверх настоящих шагов (владелец, 10.11.2026: «показывай
    // прям интерактивно… как ты собираешь»): каждый шаг виден не меньше секунды.
    // С виджетом ждём, пока доиграет сцена прошлого шага (STEP_WAIT): подпись
    // не убегает вперёд картинки. Без виджета — по-старому.
    if (!failed && s !== "read") await pace(widget ? Math.max(STEP_SHOW_MS, STEP_WAIT[s]) : STEP_SHOW_MS);
    if (widget) {
      await deps.editWidget(ctx.chatId, widget, widgetState(s, failed, info));
      await deps.editCaption(ctx.chatId, widget, stepCaption(locale, s, failed));
    } else if (status) {
      await deps.edit(ctx.chatId, status, stepCaption(locale, s, failed));
    }
  };

  let site: InstantSite | null = null;
  if (flow.nosite) {
    const a = flow.answers;
    site = siteFromAnswers({ niche, locale, name: a.name ?? "", phone: a.phone ?? "", address: a.address ?? "", services: a.services ?? "", instagram: a.instagram ?? null });
    learn(site);
    await step("brand");
    await step("services");
  } else if (flow.url) {
    const res = await deps.read(flow.url, niche, locale, (s, partial) => {
      if (partial) learn(partial);
      return step(s);
    });
    if (!res.ok) {
      await step("read", "site");
      const fail = `${res.why}: ${res.detail ?? ""}`.trim();
      console.error("макет в боте: сайт не прочитан:", fail);
      await deps.saveFlow(ctx.chatId, { ...flow, stage: "url", url: null, fail });
      await deps.send(ctx.chatId, T[locale].open, [[{ text: T[locale].nosite, callback_data: `${INSTANT_CB}:nosite` }]]);
      return;
    }
    site = res.site;
  }
  if (!site) return;

  await step("build");
  const build = buildInstant(site, undefined, deps.now());
  await step("check");
  const name = build.site.name || (ctx.username ? `@${ctx.username}` : "");
  if (build.problems.length) {
    console.error("макет в боте: проверка не прошла", build.problems.map((p) => p.code).join(","));
    await deps.save(build, ctx); // черновиком: в «Макетах» видно, что не так
    await step("check", "build");
    await deps.dropFlow(ctx.chatId);
    await deps.send(ctx.chatId, T[locale].failed);
    if (!ctx.staffId) await deps.lead({ ctx, name, niche, site: flow.url, link: null, phone: build.site.phone, why: "failed" });
    return;
  }
  const saved = await deps.save(build, ctx);
  if (!saved) {
    await step("check", "build");
    await deps.dropFlow(ctx.chatId);
    await deps.send(ctx.chatId, T[locale].failed);
    if (!ctx.staffId) await deps.lead({ ctx, name, niche, site: flow.url, link: null, phone: build.site.phone, why: "failed" });
    return;
  }
  await step("done");
  await deps.dropFlow(ctx.chatId);
  const link = deps.protoUrl(saved.token);
  // Админка нашего макета сферы на данных клиента (lib/proto/instant/admin): кнопка — только если она есть.
  const admin = Boolean(build.pages.admin);
  await deps.send(
    ctx.chatId,
    admin ? `${T[locale].ready(build.site.name)}\n\n${T[locale].admin}` : T[locale].ready(build.site.name),
    admin ? [[{ text: T[locale].openBtn, url: link }], [{ text: T[locale].adminBtn, url: `${link}/admin` }]] : [[{ text: T[locale].openBtn, url: link }]],
  );
  // КП на бланке рядом с макетом: та же цена и те же допы, выбрать и посчитать.
  // «🎁 Приведи друга — сайт бесплатно» (lib/partners/friend): клиенту, сотруднику — нет (он не участвует).
  const kpRows: Btn[][] = [[{ text: T[locale].kpBtn, url: `${link}/kp` }]];
  if (!ctx.staffId) kpRows.push([{ text: friendCopy(locale).button, url: `${company.telegramUrl}?start=${FRIEND_START}` }]);
  await deps.send(ctx.chatId, `${priceText(locale, deps.now(), build.site.niche)}\n\n${T[locale].kp}`, kpRows);
  // Сборка сотрудника: лида в очередь менеджерам нет.
  if (ctx.staffId) return;
  const leadId = await deps.lead({ ctx, name, niche, site: flow.url, link, phone: build.site.phone, why: "built" });
  if (leadId) await deps.setLead(saved.id, leadId);
}
