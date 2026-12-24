import type { Locale } from "@/lib/i18n";

/**
 * Можно ли по этому контакту ответить. До 24.12.2026 формы принимали любое
 * слово: заявка с контактом «8898» дошла до менеджера, а ответить было некуда.
 *
 * Мягче, чем проверка заявки от ИИ-агента (lib/agent/lead.ts): человек пишет
 * ник без «@» и приписывает к номеру «WhatsApp», и терять его за это нельзя.
 */
export function contactReachable(raw: string): boolean {
  const value = raw.trim();
  if (/[^\s@]+@[^\s@]+\.[^\s@]{2,}/.test(value)) return true;
  if (value.replace(/\D/g, "").length >= 7) return true;
  if (/(?:^|\s)@[A-Za-z0-9_.]{4,}/.test(value) || /t\.me\/\+?[A-Za-z0-9_-]{4,}/i.test(value)) return true;
  // Ник без «@»: одно слово латиницей от пяти знаков, как в Telegram.
  return /^[A-Za-z][A-Za-z0-9_.]{4,}$/.test(value);
}

export const CONTACT_HINT: Record<Locale, string> = {
  ru: "Укажите телефон, @ник в Telegram или почту, чтобы мы могли ответить",
  en: "Enter a phone number, Telegram @username or email so we can reply",
  uz: "Javob bera olishimiz uchun telefon, Telegram @nik yoki pochtani yozing",
  zh: "请填写电话、Telegram @用户名或邮箱，方便我们回复",
  uk: "Вкажіть телефон, @нік у Telegram або пошту, щоб ми могли відповісти",
  pl: "Podaj telefon, @nick w Telegramie lub e-mail, abyśmy mogli odpowiedzieć",
};

/** Проверка в форме: не годится — подсказка браузера у поля, заявка не уходит. */
export function checkContact(form: HTMLFormElement, locale: Locale): boolean {
  const input = form.elements.namedItem("contact") as HTMLInputElement;
  if (contactReachable(input.value)) return true;
  input.setCustomValidity(CONTACT_HINT[locale]);
  // Пока ошибка стоит, браузер не пустит и исправленную форму: снимаем при вводе.
  input.addEventListener("input", () => input.setCustomValidity(""), { once: true });
  input.reportValidity();
  return false;
}
