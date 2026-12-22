/**
 * События звонка сразу, не дожидаясь конца реплики (`GET calls/{id}/events`).
 *
 * Браузер не отдаёт ответ на запрос, пока не ушло всё его тело, поэтому
 * расширение видело текст только после паузы в 0,55 с. Здесь второй поток:
 * слова на экране, пока клиент говорит, и ответ сценария, как только в них
 * прозвучало возражение (владелец, 22.12.2026: «Мне важна скорость»). Разговор
 * не хранится: событие уходит тем, кто слушает звонок сейчас, и забывается.
 */
const BEAT_MS = 15_000;
const LISTENERS_MAX = 4;
const QUEUE_MAX = 200;

type Listener = (event: unknown) => void;
const rooms = new Map<string, Set<Listener>>();

export function tellCall(call: string, event: unknown): void {
  for (const listen of rooms.get(call) ?? []) listen(event);
}

export const callHeard = (call: string): boolean => rooms.has(call);

/** События звонка до `untilMs` или до `{ end: true }`; пустая строка раз в 15 с держит соединение. `null` — слушателей слишком много. */
export function listenCall(call: string, untilMs: number, beatMs = BEAT_MS): AsyncIterable<unknown> | null {
  const room = rooms.get(call) ?? new Set<Listener>();
  if (room.size >= LISTENERS_MAX) return null;
  const queue: unknown[] = [];
  let wake: (() => void) | null = null;
  let over = false;
  const listen: Listener = (event) => {
    if (queue.length < QUEUE_MAX) queue.push(event);
    wake?.();
  };
  const leave = () => {
    over = true;
    room.delete(listen);
    if (!room.size && rooms.get(call) === room) rooms.delete(call);
    wake?.();
  };
  room.add(listen);
  rooms.set(call, room);
  return {
    [Symbol.asyncIterator]: () => ({
      async next(): Promise<IteratorResult<unknown>> {
        if (over) return { done: true, value: undefined };
        const now = Date.now();
        if (!queue.length && now < untilMs) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, Math.min(beatMs, untilMs - now));
            wake = () => {
              clearTimeout(timer);
              resolve();
            };
          });
          wake = null;
        }
        if (queue.length) {
          const value = queue.shift();
          if ((value as { end?: unknown }).end === true) leave();
          return { done: false, value };
        }
        if (over || Date.now() >= untilMs) {
          leave();
          return { done: true, value: undefined };
        }
        return { done: false, value: { beat: true } };
      },
      async return(): Promise<IteratorResult<unknown>> {
        leave();
        return { done: true, value: undefined };
      },
    }),
  };
}
