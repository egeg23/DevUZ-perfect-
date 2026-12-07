// 0.9.0 (владелец, 04.12.2026: «Делаем 1-2-3»): номер сделки или звонка в
// АТС, горячая клавиша «начать или завершить» и итог звонка от оператора.
// Здесь нет ни браузера, ни сети: только правила, их проверяет тест
// (tests/callhelper-ext-090.test.ts).

/** Как на сервере (externalIdOf): латиница, цифры и . _ : -, до 120 знаков. */
export const EXT_ID_MAX = 120;
const EXT_ID = /^[A-Za-z0-9._:-]{1,120}$/;

/** Пусто — "", годится — номер, не годится — null (звонок не начинаем). */
export function extIdOf(value) {
  const v = String(value ?? "").trim();
  if (!v) return "";
  return EXT_ID.test(v) ? v : null;
}

export const EXT_ID_PROBLEM = "Номер сделки или звонка: только латиница, цифры и знаки . _ : -, до 120 знаков. Например deal:45. Телефон клиента сюда не пишите.";

/** Итог звонка словами оператора: те же ключи, что у API (CALL_OUTCOMES). */
export const OUTCOMES = [
  { key: "booked", label: "Записался" },
  { key: "callback", label: "Перезвонить" },
  { key: "refused", label: "Отказ" },
  { key: "voicemail", label: "Автоответчик" },
];

/**
 * Что делает Alt+Shift+S при том, что сейчас на экране. Звук программы на
 * компьютере Chrome открывает только по нажатию в самой панели, поэтому
 * начать такой звонок клавишей нельзя: подсказываем нажать кнопку.
 */
export function toggleAction({ view, inCall, shift, source }) {
  if (inCall) return "end";
  if (view === "v-call" && shift) return "stop-shift";
  if (view === "v-ready" || view === "v-summary") return source === "system" ? "press-button" : "start";
  return "none";
}
