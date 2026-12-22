/**
 * Регионы с доступом к CallHelper — выбирает владелец в разделе (владелец,
 * 22.12.2026: «Сделай так, чтобы я мог выбрать регионы с доступом. Надо
 * обкатать сначала все, потом вводить ограничения»). По умолчанию открыты все.
 * Закрытая страна: нет регистрации, покупки и новых звонков; кабинет, итоги и
 * оплаченные счета остаются видны. Страна — по адресу подключения
 * (openai-region.ts), база лежит у нас, адрес никуда не отправляется.
 */

/** Страны, где есть русскоязычные колл-центры, отдельной строкой; прочие и неизвестные — «Остальные». */
export const REGIONS = ["RU", "BY", "KZ", "UZ", "KG", "TJ", "TM", "AM", "AZ", "GE", "MD", "UA", "IL", "TR", "AE", "DE", "PL", "LV", "LT", "EE", "CZ", "RS", "GB", "US"] as const;
export const OTHER_REGION = "ZZ";

const KNOWN: ReadonlySet<string> = new Set([...REGIONS, OTHER_REGION]);

/** Строка списка, к которой относится страна: своя или «Остальные». */
export const regionRow = (country: string): string => (KNOWN.has(country) ? country : OTHER_REGION);

/** Закрытые строки из базы или формы: только из списка, без повторов, в порядке списка. */
export function cleanClosed(raw: unknown): string[] {
  const asked = new Set(Array.isArray(raw) ? raw.map(String) : []);
  return [...KNOWN].filter((code) => asked.has(code));
}

export const countryOpen = (country: string, closed: readonly string[]): boolean => !closed.includes(regionRow(country));

/** Форма отдаёт отмеченные строки — закрыто то, что не отмечено. */
export const closedFromOpen = (open: readonly string[]): string[] => cleanClosed([...KNOWN].filter((code) => !open.includes(code)));

/** Название страны на языке панели: «Россия», «Rossiya», «Rosja». */
export function regionName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale === "uz" ? "uz-Latn" : locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
