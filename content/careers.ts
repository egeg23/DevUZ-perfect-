import type { Locale } from "@/lib/i18n";
import type { JobError, JobRole } from "@/lib/careers/apply";

/**
 * «Работа у нас» (/{язык}/careers) на шести языках сайта и ответы бота тому,
 * кто написал, что хочет работать в студии (lib/careers).
 *
 * Владелец, 02.12.2026: «Надо на сайте добавить раздел работай у нас и эти
 * сообщения отсылать мне и Александру».
 *
 * Списка вакансий, зарплат и условий здесь нет: их владелец не называл.
 * Страница говорит только то, что правда при любом раскладе: чем занимается
 * студия, кто читает анкету и что отвечаем, когда есть задача. Без длинных
 * тире.
 */
export const CAREERS_PATH = "careers";

type Area = { key: Exclude<JobRole, "other">; title: string; text: string };

export type CareersCopy = {
  /** Подпись ссылки в подвале сайта. */
  footer: string;
  seoTitle: string;
  description: string;
  eyebrow: string;
  title: string;
  lead: string;
  areasTitle: string;
  areas: Area[];
  other: string;
  note: string;
  stepsTitle: string;
  steps: string[];
  form: {
    title: string;
    name: string;
    contact: string;
    role: string;
    rolePick: string;
    about: string;
    link: string;
    consent: string;
    privacyLink: string;
    button: string;
    sending: string;
    sent: string;
    failed: string;
    rate: string;
    errors: Record<Exclude<JobError, "invalid_json">, string>;
  };
  /** Строка под анкетой: то же самое можно написать боту. `{bot}` — ссылка. */
  alt: string;
  altLink: string;
  bot: { first: (url: string) => string; more: string };
};

export const careers: Record<Locale, CareersCopy> = {
  ru: {
    footer: "Работа у нас",
    seoTitle: "Работа в DevUz Studio: анкета для разработчиков, дизайнеров и менеджеров",
    description:
      "Хотите работать в студии разработки DevUz Studio? Заполните короткую анкету: её читают владелец студии и руководитель.",
    eyebrow: "Работа у нас",
    title: "Работа в DevUz Studio",
    lead: "Мы делаем сайты, приложения, Telegram-ботов и ИИ-сотрудников для бизнеса. Хотите работать с нами? Расскажите о себе в анкете ниже. Её читают владелец студии и руководитель.",
    areasTitle: "Кто нам интересен",
    areas: [
      { key: "sales", title: "Продажи", text: "Пишете и звоните компаниям, показываете макет, доводите до договора." },
      { key: "dev", title: "Разработка", text: "Сайты, мобильные приложения, Telegram-боты, интеграции." },
      { key: "design", title: "Дизайн", text: "Макеты сайтов и приложений, анимация, работа с брендом клиента." },
      { key: "ai", title: "ИИ и автоматизация", text: "ИИ-сотрудники, чат-боты, сценарии, работа с языковыми моделями." },
      { key: "marketing", title: "Маркетинг и контент", text: "Статьи, соцсети, реклама, продвижение в поиске." },
      { key: "intern", title: "Стажировка", text: "Опыта мало, но есть время и желание учиться. Расскажите, что уже пробовали сами." },
    ],
    other: "Другое",
    note: "Списка открытых вакансий здесь нет. Напишите, что умеете: если есть задача под вас, мы ответим сами.",
    stepsTitle: "Что будет после анкеты",
    steps: [
      "Анкета приходит владельцу студии и руководителю.",
      "Если есть подходящая задача, вам напишут на контакт из анкеты.",
      "Дальше знакомимся и договариваемся об условиях.",
    ],
    form: {
      title: "Анкета",
      name: "Как вас зовут",
      contact: "Telegram, телефон или почта",
      role: "Направление",
      rolePick: "Выберите направление",
      about: "О себе: что умеете, с чем работали, из какого вы города",
      link: "Ссылка на резюме, портфолио или GitHub (если есть)",
      consent: "Согласен на обработку моих данных для рассмотрения отклика.",
      privacyLink: "Политика конфиденциальности",
      button: "Отправить анкету",
      sending: "Отправляем…",
      sent: "Спасибо! Анкету получат владелец и руководитель студии. Если есть задача под вас, вам напишут.",
      failed: "Не получилось отправить. Попробуйте ещё раз или напишите нам в Telegram.",
      rate: "Слишком много попыток. Попробуйте через 10 минут.",
      errors: {
        consent_required: "Отметьте согласие на обработку данных.",
        name_required: "Напишите, как вас зовут.",
        contact_required: "Оставьте контакт: телефон, @ник в Telegram или почту.",
        contact_invalid: "Проверьте контакт: нужен телефон, @ник в Telegram или почта.",
        about_short: "Напишите о себе хотя бы пару предложений.",
      },
    },
    alt: "Удобнее в Telegram? Напишите боту студии «хочу работать у вас»:",
    altLink: "открыть бота",
    bot: {
      first: (url) =>
        `Спасибо, что написали! Ваше сообщение получат владелец студии и руководитель.\n\nЧтобы вам ответили быстрее, напишите сюда одним сообщением: как вас зовут, что умеете, с чем работали, и пришлите ссылку на резюме или работы.\n\nИли заполните анкету на сайте: ${url}`,
      more: "Добавили к вашему отклику. Если есть задача под вас, вам напишут сюда.",
    },
  },
  uz: {
    footer: "Bizda ishlash",
    seoTitle: "DevUz Studio’da ish: dasturchi, dizayner va menejerlar uchun anketa",
    description:
      "DevUz Studio’da ishlamoqchimisiz? Qisqa anketani to‘ldiring: uni studiya egasi va rahbari o‘qiydi.",
    eyebrow: "Bizda ishlash",
    title: "DevUz Studio’da ish",
    lead: "Biz biznes uchun saytlar, ilovalar, Telegram-botlar va AI-xodimlar yaratamiz. Biz bilan ishlamoqchimisiz? Quyidagi anketada o‘zingiz haqingizda yozing. Uni studiya egasi va rahbari o‘qiydi.",
    areasTitle: "Kimlar bizga qiziq",
    areas: [
      { key: "sales", title: "Savdo", text: "Kompaniyalarga yozasiz va qo‘ng‘iroq qilasiz, maket ko‘rsatasiz, shartnomagacha olib borasiz." },
      { key: "dev", title: "Dasturlash", text: "Saytlar, mobil ilovalar, Telegram-botlar, integratsiyalar." },
      { key: "design", title: "Dizayn", text: "Sayt va ilova maketlari, animatsiya, mijoz brendi bilan ishlash." },
      { key: "ai", title: "AI va avtomatlashtirish", text: "AI-xodimlar, chat-botlar, ssenariylar, til modellari bilan ishlash." },
      { key: "marketing", title: "Marketing va kontent", text: "Maqolalar, ijtimoiy tarmoqlar, reklama, qidiruvda ilgari surish." },
      { key: "intern", title: "Amaliyot", text: "Tajriba kam, lekin vaqt va o‘rganish istagi bor. O‘zingiz nimalarni sinab ko‘rganingizni yozing." },
    ],
    other: "Boshqa",
    note: "Bu yerda ochiq vakansiyalar ro‘yxati yo‘q. Nimalarni bilishingizni yozing: sizga mos vazifa bo‘lsa, o‘zimiz javob beramiz.",
    stepsTitle: "Anketadan keyin nima bo‘ladi",
    steps: [
      "Anketa studiya egasi va rahbariga keladi.",
      "Mos vazifa bo‘lsa, anketadagi kontaktingizga yozishadi.",
      "Keyin tanishamiz va shartlarni kelishamiz.",
    ],
    form: {
      title: "Anketa",
      name: "Ismingiz",
      contact: "Telegram, telefon yoki pochta",
      role: "Yo‘nalish",
      rolePick: "Yo‘nalishni tanlang",
      about: "O‘zingiz haqingizda: nimalarni bilasiz, nima bilan ishlagansiz, qaysi shahardansiz",
      link: "Rezyume, portfolio yoki GitHub havolasi (bo‘lsa)",
      consent: "Arizamni ko‘rib chiqish uchun ma’lumotlarimni qayta ishlashga roziman.",
      privacyLink: "Maxfiylik siyosati",
      button: "Anketani yuborish",
      sending: "Yuborilmoqda…",
      sent: "Rahmat! Anketani studiya egasi va rahbari oladi. Sizga mos vazifa bo‘lsa, yozishadi.",
      failed: "Yuborib bo‘lmadi. Yana urinib ko‘ring yoki bizga Telegramda yozing.",
      rate: "Urinishlar juda ko‘p. 10 daqiqadan keyin urinib ko‘ring.",
      errors: {
        consent_required: "Ma’lumotlarni qayta ishlashga rozilikni belgilang.",
        name_required: "Ismingizni yozing.",
        contact_required: "Kontakt qoldiring: telefon, Telegramdagi @nik yoki pochta.",
        contact_invalid: "Kontaktni tekshiring: telefon, Telegramdagi @nik yoki pochta kerak.",
        about_short: "O‘zingiz haqingizda kamida ikki jumla yozing.",
      },
    },
    alt: "Telegram qulayroqmi? Studiya botiga «sizda ishlamoqchiman» deb yozing:",
    altLink: "botni ochish",
    bot: {
      first: (url) =>
        `Yozganingiz uchun rahmat! Xabaringizni studiya egasi va rahbari oladi.\n\nTezroq javob berishlari uchun shu yerga bitta xabar bilan yozing: ismingiz, nimalarni bilasiz, nima bilan ishlagansiz, va rezyume yoki ishlaringizga havola yuboring.\n\nYoki saytdagi anketani to‘ldiring: ${url}`,
      more: "Arizangizga qo‘shdik. Sizga mos vazifa bo‘lsa, shu yerga yozishadi.",
    },
  },
  en: {
    footer: "Work with us",
    seoTitle: "Jobs at DevUz Studio: apply as a developer, designer or sales manager",
    description:
      "Want to work at DevUz Studio? Fill in a short form: the studio owner and the head of the team read every application.",
    eyebrow: "Work with us",
    title: "Jobs at DevUz Studio",
    lead: "We build websites, apps, Telegram bots and AI employees for businesses. Want to work with us? Tell us about yourself in the form below. The studio owner and the head of the team read it.",
    areasTitle: "Who we are interested in",
    areas: [
      { key: "sales", title: "Sales", text: "You write to and call companies, show a mockup and bring the deal to a contract." },
      { key: "dev", title: "Development", text: "Websites, mobile apps, Telegram bots, integrations." },
      { key: "design", title: "Design", text: "Website and app mockups, animation, work with the client's brand." },
      { key: "ai", title: "AI and automation", text: "AI employees, chatbots, scenarios, work with language models." },
      { key: "marketing", title: "Marketing and content", text: "Articles, social media, ads, search." },
      { key: "intern", title: "Internship", text: "Little experience, but time and a wish to learn. Tell us what you have already tried on your own." },
    ],
    other: "Other",
    note: "There is no list of open positions here. Tell us what you can do: if we have a task for you, we will write to you.",
    stepsTitle: "What happens after the form",
    steps: [
      "The form goes to the studio owner and the head of the team.",
      "If there is a suitable task, we write to the contact you left.",
      "Then we get to know each other and agree on the terms.",
    ],
    form: {
      title: "Application form",
      name: "Your name",
      contact: "Telegram, phone or email",
      role: "Area",
      rolePick: "Choose an area",
      about: "About you: what you can do, what you have worked with, which city you are in",
      link: "Link to your CV, portfolio or GitHub (if any)",
      consent: "I agree to the processing of my data to review my application.",
      privacyLink: "Privacy policy",
      button: "Send the form",
      sending: "Sending…",
      sent: "Thank you! The studio owner and the head of the team will get your form. If there is a task for you, they will write to you.",
      failed: "Could not send the form. Please try again or message us on Telegram.",
      rate: "Too many attempts. Please try again in 10 minutes.",
      errors: {
        consent_required: "Please tick the consent to data processing.",
        name_required: "Please tell us your name.",
        contact_required: "Please leave a contact: phone, Telegram @username or email.",
        contact_invalid: "Please check the contact: we need a phone, a Telegram @username or an email.",
        about_short: "Please write at least a couple of sentences about yourself.",
      },
    },
    alt: "Prefer Telegram? Write “I want to work for you” to the studio bot:",
    altLink: "open the bot",
    bot: {
      first: (url) =>
        `Thank you for writing! The studio owner and the head of the team will get your message.\n\nTo get an answer faster, write here in one message: your name, what you can do, what you have worked with, and send a link to your CV or work.\n\nOr fill in the form on the site: ${url}`,
      more: "Added to your application. If there is a task for you, they will write to you here.",
    },
  },
  pl: {
    footer: "Praca u nas",
    seoTitle: "Praca w DevUz Studio: formularz dla programistów, projektantów i handlowców",
    description:
      "Chcesz pracować w DevUz Studio? Wypełnij krótki formularz: czytają go właściciel studia i kierownik zespołu.",
    eyebrow: "Praca u nas",
    title: "Praca w DevUz Studio",
    lead: "Tworzymy strony, aplikacje, boty Telegram i pracowników AI dla firm. Chcesz z nami pracować? Opowiedz o sobie w formularzu poniżej. Czytają go właściciel studia i kierownik zespołu.",
    areasTitle: "Kogo szukamy",
    areas: [
      { key: "sales", title: "Sprzedaż", text: "Piszesz i dzwonisz do firm, pokazujesz makietę, doprowadzasz do umowy." },
      { key: "dev", title: "Programowanie", text: "Strony, aplikacje mobilne, boty Telegram, integracje." },
      { key: "design", title: "Projektowanie", text: "Makiety stron i aplikacji, animacja, praca z marką klienta." },
      { key: "ai", title: "AI i automatyzacja", text: "Pracownicy AI, chatboty, scenariusze, praca z modelami językowymi." },
      { key: "marketing", title: "Marketing i treści", text: "Artykuły, media społecznościowe, reklama, wyszukiwarki." },
      { key: "intern", title: "Staż", text: "Mało doświadczenia, ale jest czas i chęć do nauki. Napisz, co już próbowałeś samodzielnie." },
    ],
    other: "Inne",
    note: "Nie ma tu listy otwartych stanowisk. Napisz, co umiesz: jeśli mamy zadanie dla Ciebie, sami się odezwiemy.",
    stepsTitle: "Co dzieje się po wysłaniu formularza",
    steps: [
      "Formularz trafia do właściciela studia i kierownika zespołu.",
      "Jeśli jest odpowiednie zadanie, napiszemy na kontakt z formularza.",
      "Potem poznajemy się i ustalamy warunki.",
    ],
    form: {
      title: "Formularz",
      name: "Jak masz na imię",
      contact: "Telegram, telefon lub e-mail",
      role: "Obszar",
      rolePick: "Wybierz obszar",
      about: "O sobie: co umiesz, z czym pracowałeś, z jakiego jesteś miasta",
      link: "Link do CV, portfolio lub GitHub (jeśli masz)",
      consent: "Zgadzam się na przetwarzanie moich danych w celu rozpatrzenia zgłoszenia.",
      privacyLink: "Polityka prywatności",
      button: "Wyślij formularz",
      sending: "Wysyłanie…",
      sent: "Dziękujemy! Formularz dostaną właściciel studia i kierownik zespołu. Jeśli jest zadanie dla Ciebie, napiszą.",
      failed: "Nie udało się wysłać. Spróbuj ponownie lub napisz do nas na Telegramie.",
      rate: "Za dużo prób. Spróbuj za 10 minut.",
      errors: {
        consent_required: "Zaznacz zgodę na przetwarzanie danych.",
        name_required: "Napisz, jak masz na imię.",
        contact_required: "Zostaw kontakt: telefon, @nazwę w Telegramie lub e-mail.",
        contact_invalid: "Sprawdź kontakt: potrzebny telefon, @nazwa w Telegramie lub e-mail.",
        about_short: "Napisz o sobie przynajmniej dwa zdania.",
      },
    },
    alt: "Wolisz Telegram? Napisz do bota studia „chcę u was pracować”:",
    altLink: "otwórz bota",
    bot: {
      first: (url) =>
        `Dziękujemy za wiadomość! Dostaną ją właściciel studia i kierownik zespołu.\n\nAby szybciej dostać odpowiedź, napisz tutaj w jednej wiadomości: jak masz na imię, co umiesz, z czym pracowałeś, i wyślij link do CV lub swoich prac.\n\nAlbo wypełnij formularz na stronie: ${url}`,
      more: "Dodaliśmy to do Twojego zgłoszenia. Jeśli jest zadanie dla Ciebie, napiszą tutaj.",
    },
  },
  uk: {
    footer: "Робота у нас",
    seoTitle: "Робота в DevUz Studio: анкета для розробників, дизайнерів і менеджерів",
    description:
      "Хочете працювати в студії розробки DevUz Studio? Заповніть коротку анкету: її читають власник студії та керівник.",
    eyebrow: "Робота у нас",
    title: "Робота в DevUz Studio",
    lead: "Ми робимо сайти, застосунки, Telegram-ботів та ШІ-співробітників для бізнесу. Хочете працювати з нами? Розкажіть про себе в анкеті нижче. Її читають власник студії та керівник.",
    areasTitle: "Хто нам цікавий",
    areas: [
      { key: "sales", title: "Продажі", text: "Пишете й телефонуєте компаніям, показуєте макет, доводите до договору." },
      { key: "dev", title: "Розробка", text: "Сайти, мобільні застосунки, Telegram-боти, інтеграції." },
      { key: "design", title: "Дизайн", text: "Макети сайтів і застосунків, анімація, робота з брендом клієнта." },
      { key: "ai", title: "ШІ та автоматизація", text: "ШІ-співробітники, чат-боти, сценарії, робота з мовними моделями." },
      { key: "marketing", title: "Маркетинг і контент", text: "Статті, соцмережі, реклама, просування в пошуку." },
      { key: "intern", title: "Стажування", text: "Досвіду мало, але є час і бажання вчитися. Розкажіть, що вже пробували самі." },
    ],
    other: "Інше",
    note: "Списку відкритих вакансій тут немає. Напишіть, що вмієте: якщо є завдання для вас, ми відповімо самі.",
    stepsTitle: "Що буде після анкети",
    steps: [
      "Анкета надходить власнику студії та керівнику.",
      "Якщо є відповідне завдання, вам напишуть на контакт з анкети.",
      "Далі знайомимося й домовляємося про умови.",
    ],
    form: {
      title: "Анкета",
      name: "Як вас звати",
      contact: "Telegram, телефон або пошта",
      role: "Напрям",
      rolePick: "Оберіть напрям",
      about: "Про себе: що вмієте, з чим працювали, з якого ви міста",
      link: "Посилання на резюме, портфоліо або GitHub (якщо є)",
      consent: "Погоджуюся на обробку моїх даних для розгляду відгуку.",
      privacyLink: "Політика конфіденційності",
      button: "Надіслати анкету",
      sending: "Надсилаємо…",
      sent: "Дякуємо! Анкету отримають власник і керівник студії. Якщо є завдання для вас, вам напишуть.",
      failed: "Не вдалося надіслати. Спробуйте ще раз або напишіть нам у Telegram.",
      rate: "Забагато спроб. Спробуйте за 10 хвилин.",
      errors: {
        consent_required: "Позначте згоду на обробку даних.",
        name_required: "Напишіть, як вас звати.",
        contact_required: "Залиште контакт: телефон, @нік у Telegram або пошту.",
        contact_invalid: "Перевірте контакт: потрібен телефон, @нік у Telegram або пошта.",
        about_short: "Напишіть про себе хоча б кілька речень.",
      },
    },
    alt: "Зручніше в Telegram? Напишіть боту студії «хочу працювати у вас»:",
    altLink: "відкрити бота",
    bot: {
      first: (url) =>
        `Дякуємо, що написали! Ваше повідомлення отримають власник студії та керівник.\n\nЩоб вам відповіли швидше, напишіть сюди одним повідомленням: як вас звати, що вмієте, з чим працювали, і надішліть посилання на резюме або роботи.\n\nАбо заповніть анкету на сайті: ${url}`,
      more: "Додали до вашого відгуку. Якщо є завдання для вас, вам напишуть сюди.",
    },
  },
  zh: {
    footer: "加入我们",
    seoTitle: "DevUz Studio 招聘：开发、设计和销售岗位申请表",
    description: "想在 DevUz Studio 工作？请填写简短的申请表：工作室负责人和团队主管会亲自阅读。",
    eyebrow: "加入我们",
    title: "在 DevUz Studio 工作",
    lead: "我们为企业制作网站、应用、Telegram 机器人和 AI 员工。想和我们一起工作？请在下方表格中介绍自己。工作室负责人和团队主管会阅读。",
    areasTitle: "我们感兴趣的方向",
    areas: [
      { key: "sales", title: "销售", text: "联系企业，展示样稿，推进到签约。" },
      { key: "dev", title: "开发", text: "网站、移动应用、Telegram 机器人、系统集成。" },
      { key: "design", title: "设计", text: "网站和应用样稿、动效、客户品牌相关工作。" },
      { key: "ai", title: "AI 与自动化", text: "AI 员工、聊天机器人、对话流程、语言模型相关工作。" },
      { key: "marketing", title: "营销与内容", text: "文章、社交媒体、广告、搜索推广。" },
      { key: "intern", title: "实习", text: "经验不多，但有时间并愿意学习。请说说你自己尝试过什么。" },
    ],
    other: "其他",
    note: "这里没有在招职位列表。请写下你会做什么：如果有适合你的任务，我们会主动联系你。",
    stepsTitle: "提交之后",
    steps: ["申请表会发送给工作室负责人和团队主管。", "如果有合适的任务，我们会通过你留下的联系方式联系你。", "之后相互了解并商定条件。"],
    form: {
      title: "申请表",
      name: "你的名字",
      contact: "Telegram、电话或邮箱",
      role: "方向",
      rolePick: "请选择方向",
      about: "自我介绍：你会做什么、做过什么、所在城市",
      link: "简历、作品集或 GitHub 链接（如有）",
      consent: "我同意为审核申请而处理我的个人数据。",
      privacyLink: "隐私政策",
      button: "提交申请",
      sending: "正在提交…",
      sent: "谢谢！工作室负责人和团队主管会收到你的申请。如果有适合你的任务，他们会联系你。",
      failed: "提交失败。请重试，或在 Telegram 上联系我们。",
      rate: "尝试次数过多，请 10 分钟后再试。",
      errors: {
        consent_required: "请勾选同意处理个人数据。",
        name_required: "请填写你的名字。",
        contact_required: "请留下联系方式：电话、Telegram @用户名或邮箱。",
        contact_invalid: "请检查联系方式：需要电话、Telegram @用户名或邮箱。",
        about_short: "请至少用两三句话介绍自己。",
      },
    },
    alt: "更习惯用 Telegram？给工作室机器人发送“我想在你们这里工作”：",
    altLink: "打开机器人",
    bot: {
      first: (url) =>
        `感谢来信！工作室负责人和团队主管会收到你的消息。\n\n想更快得到回复，请在这里用一条消息写明：你的名字、会做什么、做过什么，并附上简历或作品链接。\n\n也可以在网站上填写申请表：${url}`,
      more: "已添加到你的申请中。如果有适合你的任务，他们会在这里联系你。",
    },
  },
};
