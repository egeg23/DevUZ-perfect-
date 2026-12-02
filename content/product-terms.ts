import type { Locale } from "@/lib/i18n";

/**
 * «Доставка и возврат» на странице готового продукта, на шести языках сайта.
 *
 * Владелец, 03.12.2026, на отчёт Search Console о товарах («отсутствует
 * hasMerchantReturnPolicy», «отсутствует shippingDetails»): «сделай все по
 * правилам… По условиям возврата - пропиши это на всех языках».
 *
 * Здесь только то, что уже сказано в оферте (content/offer.ts, разделы 4, 6
 * и 7), короче и рядом с ценой: разметка товара говорит Google то же самое
 * (lib/schema.ts), а разметка, которой нет на странице, — нарушение его
 * правил. Числа — `PRODUCT_TERMS`; тест сверяет их с текстом оферты.
 */
export const PRODUCT_TERMS = {
  /** Рабочих дней от оплаты до ссылки на архив с кодом (оферта, раздел 4). */
  deliveryDays: 3,
  /** Банковских дней на возврат денег, если продукт не передан (раздел 6). */
  refundDays: 10,
  /** Календарных дней бесплатного исправления ошибок (раздел 7). */
  fixDays: 30,
} as const;

/** Раздел оферты о возврате: на него ведут страница товара и разметка. */
export const OFFER_RETURNS_ANCHOR = "s6";

export type ProductTerms = {
  title: string;
  deliveryTitle: string;
  delivery: string;
  returnsTitle: string;
  returns: string[];
  /** Подпись ссылки на раздел оферты. */
  link: string;
};

const { deliveryDays: D, refundDays: R, fixDays: F } = PRODUCT_TERMS;

export const productTerms: Record<Locale, ProductTerms> = {
  ru: {
    title: "Доставка и возврат",
    deliveryTitle: "Доставка",
    delivery: `Продукт цифровой. После оплаты счёта передаём ссылку на архив с исходным кодом и документацией в течение ${D} рабочих дней. Доставка бесплатная.`,
    returnsTitle: "Условия возврата",
    returns: [
      "После передачи ссылки на исходный код продукт возврату не подлежит: код нельзя вернуть так, чтобы он перестал быть у покупателя. Поэтому продукт можно посмотреть до покупки.",
      `Если мы не можем передать оплаченный продукт, возвращаем всю сумму в течение ${R} банковских дней.`,
      `Ошибки, найденные в течение ${F} календарных дней после передачи, исправляем бесплатно.`,
    ],
    link: "Полные условия: публичная оферта, раздел 6",
  },
  en: {
    title: "Delivery and returns",
    deliveryTitle: "Delivery",
    delivery: `This is a digital product. After the invoice is paid, we send a link to the archive with the source code and documentation within ${D} business days. Delivery is free.`,
    returnsTitle: "Return policy",
    returns: [
      "Once the link to the source code has been handed over, the product cannot be returned: code cannot be given back in a way that removes it from the buyer. That is why you can see the product before you buy.",
      `If we are unable to hand over a paid product, we refund the full amount within ${R} banking days.`,
      `Defects found within ${F} calendar days after handover are fixed free of charge.`,
    ],
    link: "Full terms: public offer, section 6",
  },
  uz: {
    title: "Yetkazib berish va qaytarish",
    deliveryTitle: "Yetkazib berish",
    delivery: `Mahsulot raqamli. Hisob to‘langach, ${D} ish kuni ichida manba kodi va hujjatlar joylangan arxivga havola beramiz. Yetkazib berish bepul.`,
    returnsTitle: "Qaytarish shartlari",
    returns: [
      "Manba kodiga havola berilgandan keyin mahsulot qaytarilmaydi: kodni xaridorda qolmaydigan qilib qaytarib bo‘lmaydi. Shuning uchun mahsulotni sotib olishdan oldin ko‘rish mumkin.",
      `To‘langan mahsulotni bera olmasak, butun summani ${R} bank kuni ichida qaytaramiz.`,
      `Topshirilgandan keyin ${F} kalendar kuni ichida topilgan xatolarni bepul tuzatamiz.`,
    ],
    link: "To‘liq shartlar: ommaviy oferta, 6-bo‘lim",
  },
  zh: {
    title: "交付与退货",
    deliveryTitle: "交付",
    delivery: `这是数字产品。发票付款后，我们会在 ${D} 个工作日内发送包含源代码和文档的压缩包链接。交付免费。`,
    returnsTitle: "退货政策",
    returns: [
      "源代码链接一经交付，产品不可退货：代码无法以让买方不再持有的方式退回。因此，购买前可以先查看产品。",
      `如果我们无法交付已付款的产品，将在 ${R} 个银行工作日内全额退款。`,
      `交付后 ${F} 个日历日内发现的错误，我们免费修复。`,
    ],
    link: "完整条款：公开要约第 6 节",
  },
  uk: {
    title: "Доставка та повернення",
    deliveryTitle: "Доставка",
    delivery: `Продукт цифровий. Після оплати рахунку передаємо посилання на архів із вихідним кодом і документацією протягом ${D} робочих днів. Доставка безкоштовна.`,
    returnsTitle: "Умови повернення",
    returns: [
      "Після передачі посилання на вихідний код продукт поверненню не підлягає: код неможливо повернути так, щоб він перестав бути в покупця. Тому продукт можна подивитися до покупки.",
      `Якщо ми не можемо передати оплачений продукт, повертаємо всю суму протягом ${R} банківських днів.`,
      `Помилки, знайдені протягом ${F} календарних днів після передачі, виправляємо безкоштовно.`,
    ],
    link: "Повні умови: публічна оферта, розділ 6",
  },
  pl: {
    title: "Dostawa i zwroty",
    deliveryTitle: "Dostawa",
    delivery: `Produkt jest cyfrowy. Po opłaceniu faktury przekazujemy link do archiwum z kodem źródłowym i dokumentacją w ciągu ${D} dni roboczych. Dostawa jest bezpłatna.`,
    returnsTitle: "Zasady zwrotu",
    returns: [
      "Po przekazaniu linku do kodu źródłowego produkt nie podlega zwrotowi: kodu nie da się zwrócić tak, aby przestał być u kupującego. Dlatego produkt można obejrzeć przed zakupem.",
      `Jeśli nie możemy przekazać opłaconego produktu, zwracamy całą kwotę w ciągu ${R} dni bankowych.`,
      `Błędy znalezione w ciągu ${F} dni kalendarzowych od przekazania naprawiamy bezpłatnie.`,
    ],
    link: "Pełne warunki: oferta publiczna, punkt 6",
  },
};
