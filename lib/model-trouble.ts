import Anthropic from "@anthropic-ai/sdk";

/**
 * Отказ модели, переведённый на человеческий.
 *
 * 21 сентября менеджер нажал «Связаться» и увидел на карточке вот это:
 *
 *     400 {"type":"error","error":{"type":"invalid_request_error","message":
 *     "Your credit balance is too low to access the Anthropic API…"}}
 *
 * Строка верная и совершенно бесполезная: менеджер не знает ни что такое
 * credit balance, ни к кому с этим идти, и решает, что сломалась кнопка.
 * В тот же час чат на сайте отвечал посетителям `{"type":"error"}` — то
 * есть лид, который стоил денег, уходил с мыслью «у них не работает сайт».
 *
 * Поэтому одно место, которое отличает «у поставщика кончились деньги» от
 * «в коде ошибка». Первое — состояние, о нём говорят словами и предлагают
 * запасной путь. Второе — дефект, и его прятать нельзя.
 */

export type ModelTrouble = {
  /** Для решений в коде: показывать форму, повторять позже или звать владельца. */
  kind: "billing" | "auth" | "limit" | "down" | "organization_disabled";
  /** Одна фраза: что случилось и что делать. Её видит сотрудник. */
  says: string;
};

/**
 * Признак нехватки денег ищется в тексте, а не по коду ответа.
 *
 * 400 у этого API означает «запрос неверен» — и наш собственный промах с
 * параметрами придёт тем же кодом. Отличает их только сообщение, поэтому
 * без совпадения по тексту 400 остаётся дефектом, а не «состоянием».
 */
const BILLING = /credit balance|billing|insufficient (funds|credit)|out of credit/i;
const ORGANIZATION_DISABLED = /\borganization_on_hold\b|\bthis organization has been disabled\b/i;

/** Фразы отказов — одним местом: по ним же отказ узнаётся, когда до кода дошла только строка. */
const SAYS = {
  unreachable: "Модель не отвечает — до поставщика не достучаться. Повторите через несколько минут.",
  billing:
    "На ключе модели кончились деньги. Пополните баланс в Anthropic Console — " +
    "всё заработает само, выкатывать ничего не нужно.",
  gateway:
    "На ProxyAPI кончились деньги, а прокси не отвечает — модель молчит. Пополните баланс " +
    "в кабинете ProxyAPI → «Биллинг», дальше всё само.",
  auth: "Ключ модели не принят. Проверьте ANTHROPIC_API_KEY на сервере.",
  organization_disabled: "Anthropic отключил организацию. Сообщите администратору DevUz.",
  limit: "Модель отказывает по частоте запросов. Подождите минуту и повторите.",
  down: "Модель временно недоступна — это на стороне поставщика. Повторите через несколько минут.",
} as const;

export function modelTrouble(error: unknown): ModelTrouble | null {
  // Сеть до поставщика не дошла: для сайта это то же самое, что молчащая
  // модель, и посетителю нужен тот же запасной путь.
  if (error instanceof Anthropic.APIConnectionError) {
    return { kind: "down", says: SAYS.unreachable };
  }

  if (!(error instanceof Anthropic.APIError)) return null;

  const status = error.status;
  const text = `${error.message ?? ""}`;

  if ((status === 400 || status === 403) && ORGANIZATION_DISABLED.test(text)) {
    return { kind: "organization_disabled", says: SAYS.organization_disabled };
  }
  if (status === 400 && BILLING.test(text)) {
    return { kind: "billing", says: SAYS.billing };
  }
  // 402 отдаёт только шлюз ProxyAPI, когда на нём кончился баланс, а прокси
  // лежит (lib/model-road.ts): 26.10.2026 так полдня молчали бот, чат на
  // сайте и касания, а чат показывал посетителям «ошибку» вместо формы.
  if (status === 402) {
    return { kind: "billing", says: SAYS.gateway };
  }
  if (status === 401 || status === 403) {
    return { kind: "auth", says: SAYS.auth };
  }
  if (status === 429) {
    return { kind: "limit", says: SAYS.limit };
  }
  if (typeof status === "number" && status >= 500) {
    return { kind: "down", says: SAYS.down };
  }

  return null;
}

/**
 * То же, но всегда строкой: для мест, где сотруднику нужно показать хоть
 * что-то. Дефект отдаётся как есть — прятать его за вежливой фразой значит
 * лишить себя единственной зацепки.
 */
export function modelTroubleSays(error: unknown): string {
  const trouble = modelTrouble(error);
  if (trouble) return trouble.says;
  return error instanceof Error ? error.message : String(error);
}

/**
 * Отказ модели — по фразе, которую уже вернул modelTroubleSays.
 *
 * Для мест, куда доходит только строка: подготовка письма отдаёт
 * `{ ok: false, why }`. Отказ модели там — повод попробовать снова, когда
 * она вернётся (1 октября кончились деньги, и порция ушла без текстов), а
 * дефект или письмо, не прошедшее проверку, — нет: повтор их не исправит,
 * а деньги спишет.
 */
export function isModelTroubleSays(text: string | null | undefined): boolean {
  return (Object.values(SAYS) as string[]).includes(text ?? "");
}
