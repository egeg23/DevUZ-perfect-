import { defineDict } from "@/lib/admin/i18n";

/** «Сбои у клиентов» — блок владельца в /admin/callhelper (lib/callhelper/ext-errors.ts). */
export const callhelperExtErrorsDict = defineDict({
  title: { ru: "Сбои у клиентов", uz: "Mijozlardagi nosozliklar", pl: "Awarie u klientów" },
  lead: {
    ru: "Только вам. Расширение у операторов само сообщает, что не сработало: звук, микрофон, вход, живой поток или ответ сервера. За 7 дней, свежие сверху. Слов разговора и звука здесь нет. Тот же сбой у той же компании за 10 минут считается один раз.",
    uz: "Faqat sizga. Operatorlardagi kengaytma nima ishlamaganini o‘zi xabar qiladi: ovoz, mikrofon, kirish, jonli oqim yoki server javobi. 7 kun uchun, yangilari tepada. Suhbat so‘zlari va ovoz bu yerda yo‘q. Bir kompaniyadagi bir xil nosozlik 10 daqiqada bir marta hisoblanadi.",
    pl: "Tylko dla ciebie. Rozszerzenie u operatorów samo zgłasza, co nie zadziałało: dźwięk, mikrofon, logowanie, strumień na żywo albo odpowiedź serwera. Za 7 dni, najnowsze na górze. Nie ma tu słów rozmowy ani dźwięku. Ta sama awaria w tej samej firmie w ciągu 10 minut liczy się raz.",
  },
  empty: { ru: "За 7 дней сбоев не было.", uz: "7 kun ichida nosozlik bo‘lmadi.", pl: "W ciągu 7 dni nie było awarii." },
  company: { ru: "Компания", uz: "Kompaniya", pl: "Firma" },
  what: { ru: "Что не сработало", uz: "Nima ishlamadi", pl: "Co nie zadziałało" },
  times: { ru: "Раз", uz: "Marta", pl: "Razy" },
  browser: { ru: "Браузер и версия", uz: "Brauzer va versiya", pl: "Przeglądarka i wersja" },
  raw: { ru: "Ответ браузера", uz: "Brauzer javobi", pl: "Odpowiedź przeglądarki" },
  last: { ru: "Последний раз", uz: "Oxirgi marta", pl: "Ostatnio" },
  old: {
    ru: (v: string) => `старая версия, на сайте ${v}`,
    uz: (v: string) => `eski versiya, saytda ${v}`,
    pl: (v: string) => `stara wersja, na stronie ${v}`,
  },
});
