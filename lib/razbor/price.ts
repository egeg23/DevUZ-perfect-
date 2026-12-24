import { basePriceUzs, defaultSelection, estimate, usdOf } from "@/lib/calculator";
import { services } from "@/content/services";
import { serviceFor } from "@/lib/razbor/service-link";
import type { RazborReadLocale } from "@/lib/razbor/model";

/**
 * Цена в разборе — та же, что на странице услуги, куда он ведёт.
 *
 * До 24.12.2026 ресторан и доставка еды получали цену маркетплейса
 * («от $15000, 12–32 недель»), а статьи до ноября хранят прежнюю цену сайта
 * ($2500). Цена лежала текстом в статье и с прайсом не менялась. Теперь её
 * считает код при показе, а прежние суммы внутри абзацев приводятся к
 * нынешним (`withCurrentPrice`): новый прайс — и все статьи сразу с ним.
 */
export type RazborOffer = { usd: number; from: number; to: number };

export function razborOffer(niche: string): RazborOffer {
  if (serviceFor(niche) === "online-store") {
    const shop = estimate("ecommerce", defaultSelection("ecommerce"), "ru");
    if (shop) return { usd: usdOf(basePriceUzs("ecommerce")), from: shop.weeksLow, to: shop.weeksHigh };
  }
  const site = services.find((s) => s.slug === "web-development") ?? services[0];
  return { usd: site.priceFromUsd, from: site.weeksFrom, to: site.weeksTo };
}

/** «tydzień», «tygodnie», «tygodni» — по последнему числу промежутка. */
export function plWeeks(n: number): string {
  if (n === 1) return "tydzień";
  const last = n % 10;
  const tens = n % 100;
  return last >= 2 && last <= 4 && (tens < 12 || tens > 14) ? "tygodnie" : "tygodni";
}

export function razborPrice(niche: string, locale: RazborReadLocale): string {
  const { usd, from, to } = razborOffer(niche);
  switch (locale) {
    case "uz":
      return `$${usd} dan, ${from}–${to} hafta`;
    case "en":
      return `from $${usd}, ${from}-${to} weeks`;
    case "pl":
      return `od $${usd}, ${from}-${to} ${plWeeks(to)}`;
    default:
      return `от $${usd}, ${from}–${to} недель`;
  }
}

/** Прежние «от» студии в текстах статей. Чужих цен в долларах в разборах нет: проверка чисел их не пропускает. */
const OLD_PRICE = /\$(?:15[\s,.]?000|2[\s,.]?500|1[\s,.]?500|1[\s,.]?000)(?!\d)/g;
const OLD_WEEKS = /(?<!\d)(?:12|3|1)(\s?[–-]\s?)(?:32|8|6)(\s*)(недел[ьи]|haftada|hafta|weeks|tygodnie|tygodni)/g;

export function withCurrentPrice(text: string, niche: string): string {
  const { usd, from, to } = razborOffer(niche);
  const priced = text.replace(OLD_PRICE, `$${usd}`);
  // Срок меняем только рядом с ценой студии: «за 3–8 недель» без неё может быть о другом.
  if (!priced.includes(`$${usd}`)) return text;
  return priced.replace(OLD_WEEKS, (_, dash: string, gap: string, word: string) => {
    const fixed = word.startsWith("недел") ? "недель" : word.startsWith("tygod") ? plWeeks(to) : word;
    return `${from}${dash}${to}${gap}${fixed}`;
  });
}
