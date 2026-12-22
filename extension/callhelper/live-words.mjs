// Слова клиента, пока он говорит (0.13.0).
//
// Владелец, 22.12.2026: «Как ускорить Яндекс на распознавание?.. Мне важна
// скорость». Замер: распознавание отвечает за 0,2 с, а оператор видел текст
// через 0,65 — браузер не отдаёт ответ на реплику, пока не ушла вся реплика.
// Слова и ответ сценария идут вторым потоком (`calls/{id}/events`), итоговый
// текст и фраза ИИ — как раньше. Второго потока нет (старая коробка, обрыв) —
// всё приходит в конце реплики.

/** Две строки боковой панели. */
export const NOW_MAX = 96;

/** Хвост сказанного: видно последние слова, начало длинной реплики уходит. */
export function nowTail(words, max = NOW_MAX) {
  const text = String(words ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const tail = text.slice(-max);
  const at = tail.indexOf(" ");
  return `…${at >= 0 && at < max / 2 ? tail.slice(at + 1) : tail}`;
}

/** Что делать с событием второго потока: `turn` — реплика клиента, которая идёт сейчас. */
export function wordsEvent(event, turn) {
  if (!turn || !event || event.turn !== turn) return null;
  if (typeof event.words === "string") return { show: event.words };
  if (event.early && event.hint?.objection && event.phrase) return { early: event };
  return null;
}
