/**
 * DevUz CallHelper — страны колл-центров: налоговый номер и подсказки ИИ.
 *
 * Владелец, 22.12.2026: суфлёр на русском языке, но «не для пользователей из
 * России… русскоговорящих по миру 450 млн». Поэтому регистрация, покупка и счёт
 * принимают компанию любой страны, а не только российский ИНН. Файл без
 * node-модулей: его читает и форма в браузере.
 *
 * `ai` — пишет ли фразы ИИ: OpenAI в этой стране разрешён (openai-region.ts,
 * сверяет тест). Где нет (Россия, Беларусь), суфлёр показывает ответы сценария;
 * решает это сервер по адресу оператора, а здесь мы говорим об этом заранее.
 */

/** Контрольная сумма ИНН России: 10 цифр — организация, 12 — ИП. */
export function innValid(raw: string): boolean {
  const d = String(raw ?? "").replace(/\D/g, "");
  const n = [...d].map(Number);
  const check = (weights: number[]) => (weights.reduce((s, w, i) => s + w * n[i], 0) % 11) % 10;
  if (d.length === 10 && !/^0{10}$/.test(d)) return check([2, 4, 10, 3, 5, 9, 4, 6, 8]) === n[9];
  if (d.length === 12 && !/^0{12}$/.test(d)) {
    return check([7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === n[10] && check([3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === n[11];
  }
  return false;
}

/** Контрольная цифра БИН и ИИН Казахстана: 12 цифр, второй ряд весов — когда первый дал 10. */
export function binValid(raw: string): boolean {
  if (!/^\d{12}$/.test(raw) || /^0{12}$/.test(raw)) return false;
  const n = [...raw].map(Number);
  const sum = (shift: number) => n.slice(0, 11).reduce((s, x, i) => s + x * (((i + shift) % 11) + 1), 0) % 11;
  const first = sum(0);
  const digit = first === 10 ? sum(2) : first;
  return digit === n[11];
}

export type CallCountry = { code: string; name: string; tax: string; ai: boolean; valid: (id: string) => boolean };

const digits = (...sizes: number[]) => (id: string) => /^\d+$/.test(id) && !/^0+$/.test(id) && sizes.includes(id.length);

export const CALL_COUNTRIES: readonly CallCountry[] = [
  { code: "KZ", name: "Казахстан", tax: "БИН или ИИН", ai: true, valid: binValid },
  { code: "UZ", name: "Узбекистан", tax: "ИНН или ПИНФЛ", ai: true, valid: digits(9, 14) },
  { code: "KG", name: "Кыргызстан", tax: "ИНН", ai: true, valid: digits(14) },
  { code: "AM", name: "Армения", tax: "УНН (ՀՎՀՀ)", ai: true, valid: digits(8) },
  { code: "GE", name: "Грузия", tax: "Идентификационный код", ai: true, valid: digits(9, 11) },
  { code: "AZ", name: "Азербайджан", tax: "ИНН (VÖEN)", ai: true, valid: digits(10) },
  { code: "MD", name: "Молдова", tax: "IDNO", ai: true, valid: digits(13) },
  { code: "BY", name: "Беларусь", tax: "УНП", ai: false, valid: (id) => /^[0-9A-Z]{2}\d{7}$/.test(id) && !/^0+$/.test(id) },
  { code: "RU", name: "Россия", tax: "ИНН", ai: false, valid: innValid },
  { code: "ZZ", name: "Другая страна", tax: "Налоговый номер компании", ai: true, valid: (id) => /^[0-9A-Z]{5,20}$/.test(id) && !/^0+$/.test(id) },
];

export const countryOf = (code: unknown): CallCountry | null => CALL_COUNTRIES.find((c) => c.code === code) ?? null;

/** Налоговый номер в одном виде или пустая строка, если он не подходит стране. */
export function taxIdOf(code: unknown, raw: unknown): string {
  const id = String(raw ?? "").toUpperCase().replace(/[\s./-]/g, "").slice(0, 24);
  const country = countryOf(code);
  return country?.valid(id) ? id : "";
}

/** Подпись номера в документах: «ИНН 7707083893», «БИН или ИИН 971240001315». */
export const taxLabel = (code: unknown): string => countryOf(code ?? "RU")?.tax ?? "ИНН";
