/* Заголовки и описания страниц боевого сайта под запросы поиска.

   Владелец DevUz, 30.11.2026, на «у CZECHFARM основные страницы под запросы
   не подбирались» — «Делай». Сверка — кнопка «Вордстат — проверить ключ» →
   czechfarm (scripts/seo/czechfarm-queries.mjs), цифры —
   docs/research/czechfarm-queries.md. Запрос страницы стоит первым в
   заголовке и есть в описании. Только заголовок и описание: тексты страниц
   утверждает компания, и её правки в панели держатся за исходный текст.
   Заголовок или описание, вписанные в панели («Заголовки страниц»), главнее.
   Порядок языков: ru, uz, en, ar. Макет остаётся с прежними. */
export const SEO = {
  "": {
    t: ["Фармацевтическая компания в Узбекистане · CZECHFARM", "Farmatsevtika kompaniyasi O‘zbekistonda · CZECHFARM", "Pharmaceutical company in Uzbekistan · CZECHFARM", "شركة أدوية في أوزبكستان · CZECHFARM"],
    d: [
      "CZECHFARM: фармацевтическая компания в Узбекистане с 2011 года. Свои бренды лекарств и БАД, вывод зарубежных производителей на рынок, аптеки и врачи.",
      "CZECHFARM: 2011-yildan beri O‘zbekistondagi farmatsevtika kompaniyasi. Dori vositalari va BAD brendlari, xorijiy ishlab chiqaruvchilarni bozorga olib chiqish.",
      "CZECHFARM is a pharmaceutical company in Uzbekistan since 2011: own brands of medicines and dietary supplements, market entry for international manufacturers.",
      "CZECHFARM شركة أدوية في أوزبكستان منذ عام 2011. علامات خاصة من الأدوية والمكملات الغذائية، إدخال الشركات المصنعة الأجنبية إلى السوق، والعمل مع الصيدليات والأطباء.",
    ],
  },
  about: {
    t: ["О компании CZECHFARM: фармацевтика в Узбекистане с 2011 года", "CZECHFARM haqida: 2011-yildan beri O‘zbekiston farmatsevtikasida", "About CZECHFARM: pharma company in Uzbekistan since 2011", "عن CZECHFARM: شركة أدوية في أوزبكستان منذ 2011"],
    d: [
      "Фармацевтическая компания CZECHFARM: миссия, принципы и модель работы. С 2011 года связываем производителей лекарств, врачей и аптеки Узбекистана.",
      "CZECHFARM farmatsevtika kompaniyasi: missiya, tamoyillar va ish modeli. 2011-yildan beri ishlab chiqaruvchilar, shifokorlar va dorixonalarni bog‘laymiz.",
      "CZECHFARM pharmaceutical company: mission, principles and business model. Since 2011 we connect manufacturers, doctors and pharmacies in Uzbekistan.",
      "شركة الأدوية CZECHFARM: الرسالة والمبادئ ونموذج العمل. منذ عام 2011 نربط مصنّعي الأدوية بالأطباء والصيدليات في أوزبكستان.",
    ],
  },
  products: {
    t: ["Лекарственные препараты, витамины и БАД · продукты CZECHFARM", "Dori vositalari, vitaminlar va BAD · CZECHFARM mahsulotlari", "Pharmaceutical products and dietary supplements · CZECHFARM", "أدوية ومكملات غذائية · منتجات CZECHFARM"],
    d: [
      "Лекарственные препараты, витамины и БАД CZECHFARM в аптеках Узбекистана: каталог по направлениям, поиск по названию и действующему веществу.",
      "CZECHFARM dori vositalari, vitaminlar va BAD O‘zbekiston dorixonalarida: yo‘nalishlar bo‘yicha katalog, nomi va ta’sir etuvchi modda bo‘yicha qidiruv.",
      "CZECHFARM pharmaceutical products, vitamins and dietary supplements in pharmacies across Uzbekistan: catalogue by area, search by name and active substance.",
      "أدوية وفيتامينات ومكملات غذائية من CZECHFARM في صيدليات أوزبكستان: كتالوج حسب المجال العلاجي، بحث بالاسم والمادة الفعالة، وشهادات التسجيل.",
    ],
  },
  partners: {
    t: ["Фармацевтический дистрибьютор в Узбекистане: запуск бренда под ключ", "O‘zbekistonda farmatsevtika distribyutori: brendni ishga tushirish", "Pharmaceutical distributor in Uzbekistan: turnkey brand launch", "موزع أدوية في أوزبكستان: إطلاق العلامة الدوائية"],
    d: [
      "CZECHFARM выводит препараты зарубежных производителей на рынок Узбекистана: регистрация лекарственных средств, бренд, маркетинг, аптечные сети.",
      "CZECHFARM xorijiy ishlab chiqaruvchilar dorilarini O‘zbekiston bozoriga olib chiqadi: ro‘yxatdan o‘tkazish, brend, marketing, dorixona tarmoqlari.",
      "CZECHFARM brings international manufacturers to Uzbekistan as a pharmaceutical distributor and brand partner: drug registration, marketing, pharmacy chains.",
      "CZECHFARM تُدخل منتجات الشركات المصنعة الأجنبية إلى سوق أوزبكستان: تسجيل الأدوية، العلامة التجارية، التسويق، تجار الجملة وسلاسل الصيدليات.",
    ],
  },
  investors: {
    t: ["Инвестиции в Узбекистан: фармацевтическая платформа CZECHFARM", "O‘zbekistonga investitsiya: CZECHFARM farmatsevtika platformasi", "Invest in Uzbekistan: CZECHFARM pharmaceutical platform", "الاستثمار في أوزبكستان: منصة CZECHFARM الدوائية"],
    d: [
      "Инвестиции в фармацевтический рынок Узбекистана: CZECHFARM для инвесторов. Модель компании, стратегические цели до 2035 года и материалы по запросу.",
      "O‘zbekiston farmatsevtika bozoriga investitsiya: CZECHFARM investorlar uchun. Kompaniya modeli, 2035-yilgacha maqsadlar, so‘rov bo‘yicha materiallar.",
      "Invest in the Uzbekistan pharmaceutical market with CZECHFARM: business model, strategic goals to 2035 and investor materials on request.",
      "الاستثمار في سوق الأدوية في أوزبكستان مع CZECHFARM: نموذج الشركة، الأهداف الاستراتيجية حتى عام 2035، ومواد للمستثمرين عند الطلب.",
    ],
  },
  news: {
    t: ["Фармацевтика Узбекистана: новости и статьи CZECHFARM", "O‘zbekiston farmatsevtikasi: CZECHFARM yangiliklari va maqolalari", "Uzbekistan pharma news and articles · CZECHFARM", "أخبار ومقالات قطاع الأدوية في أوزبكستان · CZECHFARM"],
    d: [
      "Новости CZECHFARM и статьи о фармацевтике Узбекистана: запуск фарм-бренда, регистрация лекарств, GMP, БАД, работа с аптеками.",
      "CZECHFARM yangiliklari va O‘zbekiston farmatsevtikasi haqida maqolalar: farm-brendni ishga tushirish, dorilarni ro‘yxatdan o‘tkazish, GMP, BAD.",
      "CZECHFARM news and articles on the pharmaceutical market of Uzbekistan: pharma brand launch, drug registration, GMP certification, dietary supplements.",
      "أخبار CZECHFARM ومقالات عن قطاع الأدوية في أوزبكستان: إطلاق علامة دوائية، تسجيل الأدوية، شهادة GMP، المكملات الغذائية، والعمل مع الصيدليات.",
    ],
  },
  contacts: {
    t: ["Контакты CZECHFARM: фармацевтическая компания, Узбекистан", "CZECHFARM bilan aloqa: farmatsevtika kompaniyasi, O‘zbekiston", "Contact CZECHFARM: pharmaceutical company, Uzbekistan", "اتصل بـ CZECHFARM: شركة أدوية، أوزبكستان"],
    d: [
      "Связаться с CZECHFARM: одна форма для производителей, аптек, врачей и инвесторов. Обращение попадает к нужному человеку.",
      "CZECHFARM bilan bog‘lanish: ishlab chiqaruvchilar, dorixonalar, shifokorlar va investorlar uchun bitta shakl. Murojaat kerakli odamga yetadi.",
      "Contact CZECHFARM: one form for manufacturers, pharmacies, doctors and investors. Your message reaches the right person.",
      "تواصل مع CZECHFARM: نموذج واحد للشركات المصنعة والصيدليات والأطباء والمستثمرين. رسالتك تصل إلى الشخص المناسب.",
    ],
  },
};
