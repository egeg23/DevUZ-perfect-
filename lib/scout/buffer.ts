/**
 * Накопитель сообщений между чтением и разбором.
 *
 * Клиент Telegram отдаёт сообщения по одному и сразу. Разбирать их по
 * одному нельзя: каждый вызов модели — это отдельная плата за один и тот
 * же системный промпт и отдельная задержка. Поэтому сообщения копятся и
 * уходят пачкой — либо когда пачка набралась, либо когда истекло окно.
 *
 * Окно нужно не для экономии, а против тишины: в чате, где пишут раз в
 * полчаса, сообщение иначе лежало бы до набора пачки, то есть до вечера.
 */

export type BufferedMessage = {
  chatId: number;
  messageId: number;
  [key: string]: unknown;
};

export type Buffer<T extends BufferedMessage> = {
  push: (message: T) => void;
  /** Отправить накопленное немедленно. */
  flush: () => Promise<void>;
  /** Wait for the scheduled backoff and the resulting drain, without bypassing it. */
  waitForRetry: () => Promise<boolean>;
  /** Остановить окно и слить остаток. */
  stop: () => Promise<void>;
  size: () => number;
  /** Failed message identities that still need a successful replay. */
  failedCount: () => number;
};

export type BufferJournal<T extends BufferedMessage> = {
  load: () => T[];
  put: (message: T) => void;
  ack: (message: T) => void;
};

export type BufferOptions<T extends BufferedMessage> = {
  /** Сколько ждать, прежде чем отправить неполную пачку. */
  flushMs: number;
  /** Размер, при котором пачка уходит не дожидаясь окна. */
  maxBatch: number;
  onFlush: (batch: T[]) => Promise<void>;
  /** Optional in-memory retry delay; persistent recovery is a separate concern. */
  retryMs?: number;
  journal?: BufferJournal<T>;
  /** Подменяется в тестах; в бою — setTimeout. */
  timer?: {
    set: (fn: () => void, ms: number) => unknown;
    clear: (handle: unknown) => void;
  };
};

/** Allowlist only known diagnostics; never log arbitrary error text, payloads or keys. */
export function safeRetryReason(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  const status = /^scout: OpenAI HTTP ([1-5][0-9]{2})$/.exec(error.message);
  if (status) return "openai_http_" + status[1];
  const missing = /^scout: OpenAI verdicts incomplete \(([1-9]|1[0-9]|20) missing\)$/.exec(error.message);
  if (missing) return "openai_missing_" + missing[1];
  if (error.message === "scout: signal persistence failed") return "persistence";
  if (error.message === "scout: incomplete or duplicate classification") return "classification_incomplete";
  if (error.message === "scout: OpenAI refused") return "openai_refusal";
  if (error.name === "TimeoutError") return "timeout";
  return "unknown";
}

export function createBuffer<T extends BufferedMessage>(
  options: BufferOptions<T>,
): Buffer<T> {
  const timer = options.timer ?? {
    set: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clear: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };

  /**
   * Ключ — пара «чат + сообщение». Клиент присылает одно и то же дважды
   * чаще, чем кажется: при переподключении, при правке сообщения, при
   * пересылке апдейта. Дубль в пачке — это дубль в ленте оператора и
   * лишний вызов модели.
   */
  const pending = new Map<string, T>();
  const failed = new Set<string>();
  // Successful processing with a pending journal acknowledgement, by exact revision.
  // Memory only: after a crash the durable journal remains the source of replay.
  const processed = new Map<string, T>();

  let handle: unknown = null;
  let stopped = false;
  let retryBlocked = false;
  const retryWaiters = new Set<() => void>();
  const retryMs = options.retryMs;
  if (options.journal && retryMs === undefined) throw new Error("scout: journal requires retry mode");
  for (const item of options.journal?.load() ?? []) pending.set(key(item), item);

  /**
   * Отправки не идут внахлёст.
   *
   * Разбор пачки занимает секунды, и за это время окно успевает истечь
   * снова. Две одновременные отправки читают и очищают один и тот же
   * накопитель: часть сообщений уходит дважды, часть теряется.
   *
   * Первая версия делала это цепочкой промисов с рекурсивным доливом
   * внутри — и вставала намертво. Долив вызывался из тела отправки и
   * пристраивался в ту же очередь, то есть ждал завершения отправки,
   * внутри которой он и был запущен. Поймал тест на перекрытии; ни типы,
   * ни сборка такого не видят.
   *
   * Поэтому теперь не цепочка, а один проход с циклом: он сам выгребает
   * всё, что накопилось, включая пришедшее за время разбора.
   */
  let current: Promise<void> | null = null;

  function retainForRetry(batch: T[], reason: string, ackOnly = false): void {
    // Rotate failures to the tail, preserving the newest revision. An old
    // successful verdict must never cause a newer revision to skip processing.
    for (const item of batch) {
      const id = key(item);
      const latest = pending.get(id) ?? item;
      if (latest !== item) processed.delete(id);
      else if (ackOnly) processed.set(id, item);
      pending.delete(id);
      pending.set(id, latest);
      failed.add(id);
    }
    retryBlocked = true;
    console.error("scout: batch retained for retry", batch.length, reason);
    if (handle !== null) { timer.clear(handle); handle = null; }
    if (!stopped) {
      handle = timer.set(() => {
        handle = null;
        retryBlocked = false;
        const waiters = [...retryWaiters];
        retryWaiters.clear();
        void flush().finally(() => { for (const ready of waiters) ready(); });
      }, retryMs!);
    }
  }

  async function drain(): Promise<void> {
    while (pending.size) {
      // Previously failed messages retry alone. Fresh messages cannot be poisoned by them.
      const items = [...pending.values()];
      const batch = failed.has(key(items[0])) ? items.slice(0, 1) :
        items.filter(item => !failed.has(key(item))).slice(0, options.maxBatch);
      for (const item of batch) pending.delete(key(item));

      try {
        const unprocessed = batch.filter(item => processed.get(key(item)) !== item);
        if (unprocessed.length) await options.onFlush(unprocessed);
      } catch (error) {
        if (retryMs !== undefined) {
          retainForRetry(batch, safeRetryReason(error));
          return;
        }
        console.error("scout: пачка не разобрана", error);
        continue;
      }

      // A disk error after successful processing is not a model failure.
      // Acknowledge each item independently; retry only unconfirmed revisions.
      const unacked: T[] = [];
      for (const item of batch) {
        try {
          options.journal?.ack(item);
          processed.delete(key(item));
          failed.delete(key(item));
        } catch {
          unacked.push(item);
        }
      }
      if (unacked.length) {
        retainForRetry(unacked, "journal_ack", true);
        return;
      }
    }
  }

  function schedule(): void {
    if (stopped || handle !== null || !pending.size) return;
    handle = timer.set(() => {
      handle = null;
      void flush();
    }, options.flushMs);
  }

  function flush(): Promise<void> {
    // Проход уже идёт — дожидаемся его. Он сам подберёт то, что пришло за
    // это время; если между концом цикла и сбросом флага что-то успело
    // прилететь, запускаем ещё один.
    if (retryBlocked) return Promise.resolve();
    if (current) {
      return current.then(() => (pending.size && !retryBlocked ? flush() : undefined));
    }

    current = drain().finally(() => {
      current = null;
    });
    return current;
  }

  function key(message: T): string {
    return `${message.chatId}:${message.messageId}`;
  }

  schedule();
  return {
    push(message: T): void {
      if (stopped) return;
      options.journal?.put(message);
      processed.delete(key(message));
      pending.set(key(message), message);
      if (retryBlocked) return;

      if (pending.size >= options.maxBatch) {
        if (handle !== null) {
          timer.clear(handle);
          handle = null;
        }
        void flush();
        return;
      }
      schedule();
    },

    flush,

    async waitForRetry(): Promise<boolean> {
      if (!retryBlocked || stopped) return false;
      await new Promise<void>(resolve => retryWaiters.add(resolve));
      return !stopped;
    },

    async stop(): Promise<void> {
      stopped = true;
      if (handle !== null) {
        timer.clear(handle);
        handle = null;
      }
      retryBlocked = false;
      for (const ready of retryWaiters) ready();
      retryWaiters.clear();
      await flush();
      if (retryMs !== undefined && pending.size && !options.journal) throw new Error("scout: pending batch remains in memory at shutdown");
    },

    size: () => pending.size,
    failedCount: () => failed.size,
  };
}
