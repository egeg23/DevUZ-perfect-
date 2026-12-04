/**
 * DevUz CallHelper — тарифы подписки и доля менеджера.
 *
 * Владелец, 25.11.2026, на тарифы с большей маржой: «Цены те же, минут
 * меньше»; менеджеру — «20% от прибыли». Себестоимость минуты разговора —
 * распознавание двух голосов и подсказки, ≈1,0–1,55 ₽; эквайринг и налог —
 * 9% от суммы. Подписка и оплата — следующими шагами; цены здесь, чтобы
 * страница продукта, оферта и «Финансы» взяли одно и то же.
 */

export type CallTariff = { key: "start" | "work"; name: string; rub: number; minutes: number };

/** Цена за оператора в месяц и минуты разговора в пакете. */
export const CALLHELPER_TARIFFS: readonly CallTariff[] = [
  { key: "start", name: "Старт", rub: 4_900, minutes: 1_000 },
  { key: "work", name: "Рабочий", rub: 9_900, minutes: 2_500 },
];

/**
 * Тариф WOW (владелец, 30.11.2026: «функция глобального RAG доступна только
 * после 5000 минут по новому виду подписки - WOW. Она стоит 24990 в месяц на
 * оператора и имеет 3000 минут… укажи это в оферте. Больше никуда не
 * выноси»). Только здесь подсказки берут общий опыт ниши: приёмы операторов
 * других компаний. Стоит отдельно от `CALLHELPER_TARIFFS`: его нет в
 * покупке, на главной, в кабинете и расширении. В оферте и — с 01.12.2026
 * (владелец: «я не вижу 3 тарифа за 24990 который мы обсуждали, добавь его
 * на промо странице») — карточкой на странице продукта и строкой в версии
 * для агентов. С 03.12.2026 работает (владелец: «Делай все пункты»): план
 * `wow` у колл-центра (orgs.ts), опыт ниши в подсказке
 * (niche-experience.ts). На сайте не покупается: ставит владелец, когда у
 * компании набралось `afterMinutes` минут (orgs-admin.ts `planAllowed`).
 */
export const CALLHELPER_WOW = { name: "WOW", rub: 24_990, minutes: 3_000, afterMinutes: 5_000 } as const;

/** До тарифа WOW: сколько минут компания набрала за всё время и сколько осталось. */
export function wowProgress(seconds: number): { name: string; after: number; used: number; left: number; open: boolean } {
  const after = CALLHELPER_WOW.afterMinutes;
  const used = Math.max(0, Math.floor(seconds / 60));
  return { name: CALLHELPER_WOW.name, after, used, left: Math.max(0, after - used), open: used >= after };
}

/**
 * Пакеты минут вместо оплаты сверх тарифа (владелец, 03.12.2026: «Перерасход
 * минут мы не делаем. Оплатил - получил. Можем сделать возможность докупать
 * пакеты минут… Не поминутно»). Минуты тарифа кончились — подсказки встают,
 * пока не докупят пакет. Пакет — на всю компанию, всех операторов, и
 * действует до конца месяца, в котором куплен (по Москве); неистраченные
 * минуты не переносятся. Новые цены — только здесь.
 */
export const CALLHELPER_PACKS = [
  { key: "p500", minutes: 500, rub: 1_490 },
  { key: "p1000", minutes: 1_000, rub: 2_950 },
  { key: "p3000", minutes: 3_000, rub: 8_790 },
] as const;
export type CallPack = (typeof CALLHELPER_PACKS)[number];
export const packOf = (key: unknown): CallPack | null => CALLHELPER_PACKS.find((p) => p.key === key) ?? null;
const rubText = (n: number) => n.toLocaleString("ru-RU").replace(/\s/g, "\u00a0");
/** Пакеты одной строкой: «500 минут за 1 490 ₽, 1 000 минут за 2 790 ₽, …». */
export function packsText(): string {
  return CALLHELPER_PACKS.map((p) => `${rubText(p.minutes)}\u00a0минут за ${rubText(p.rub)}\u00a0₽`).join(", ");
}
/** Самый дешёвый пакет: для строк «пакеты от …». */
export const CALLHELPER_PACK_FROM = CALLHELPER_PACKS[0];

/** Пробный период: дни и минуты на компанию (правила — trial.ts). */
export { TRIAL as CALLHELPER_TRIAL } from "@/lib/callhelper/trial";

/** Ведущему — процент от прибыли подписки (сумма − себестоимость − 9%). */
export const CALLHELPER_MANAGER_PERCENT = 20;

/** Себестоимость минуты, ₽: нижняя (паузы вырезаны) и верхняя граница. */
export const CALLHELPER_MINUTE_COST = { low: 1.0, high: 1.55 } as const;

/** Эквайринг и налог ИП в РФ, доля от суммы. */
export const CALLHELPER_FEES = 0.09;

/** Чистыми студии после себестоимости, сборов и доли менеджера — при полном расходе пакета. */
export function studioNet(rub: number, minutes: number, minuteCost: number): number {
  const profit = rub - minutes * minuteCost - rub * CALLHELPER_FEES;
  return Math.round(profit * (1 - CALLHELPER_MANAGER_PERCENT / 100));
}

/**
 * Дата запуска для клиентов (владелец, 25.11.2026: «напиши что запуск будет
 * 14.12.26 года»). Блок на главной говорит «запуск 14 декабря 2026».
 */
export const CALLHELPER_LAUNCH = "2026-12-14";

/**
 * Минута запуска (владелец, 02.12.2026: «Регистрацию открываем по плану,
 * сделай таймер обратного отчета а и после таймера все должно заработал.
 * Само»): 14 декабря в 10:00 по Москве. До неё на сайте обратный отсчёт, с
 * неё регистрация открыта сама (signupOpenAt), нажимать ничего не нужно.
 */
export const CALLHELPER_LAUNCH_AT = `${CALLHELPER_LAUNCH}T10:00:00+03:00`;
export const CALLHELPER_LAUNCH_HOUR = "10:00 по Москве";

export const launchMs = (): number => Date.parse(CALLHELPER_LAUNCH_AT);

/**
 * Открыта ли регистрация в эту минуту. Выключатель владельца главнее даты:
 * «открыть» открывает и до запуска; «закрыть», нажатое после запуска, держит
 * закрытой. Без нажатий решает дата: с минуты запуска открыта сама.
 */
export function signupOpenAt(now: number, owner: { open?: unknown; at?: string | null } | null): boolean {
  if (owner?.open === true) return true;
  const launched = now >= launchMs();
  if (owner?.open === false) {
    const at = Date.parse(String(owner.at ?? ""));
    if (Number.isFinite(at) && at >= launchMs()) return false;
  }
  return launched;
}

/** «14 декабря 2026» из CALLHELPER_LAUNCH, с неразрывным пробелом после числа. */
export function launchText(iso = CALLHELPER_LAUNCH): string {
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  return `${d}\u00a0${months[m - 1]} ${y}`;
}
