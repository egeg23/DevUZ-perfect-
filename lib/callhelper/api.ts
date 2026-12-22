import { normLogin, passwordProblem, sessionHash, sessionTokenOk } from "@/lib/callhelper/account";
import { USERS_MAX, isCabinetRole, parseUserForm, roleAllows, type CabinetRole, type SessionUser, type StoredUser, type UserForm } from "@/lib/callhelper/users";
import { boxSeatRub, type BoxStatus } from "@/lib/callhelper/box";
import { PAY_METHODS, PAY_MONTHS, invoiceRub, packAllowed, parseInvoiceAsk, parsePackAsk, payMethodOf, type InvoiceAsk, type PayMethod, type PayStatus } from "@/lib/callhelper/billing";
import { crmEvent, crmModeOf, crmTestEvent, crmUrlOf, type CrmEvent, type CrmLast, type CrmMode } from "@/lib/callhelper/crm";
import type { CallLine } from "@/lib/callhelper/engine";
import { EXPORT_MAX_DAYS, EXTERNAL_ID_MAX, callsCsv, csvName, exportRange, externalIdOf } from "@/lib/callhelper/export";
import {
  AUDIO_MAX_BYTES,
  AUDIO_MIN_BYTES,
  CALL_OUTCOMES,
  bookedOf,
  callSecondsLimit,
  callSummary,
  keyFromHeader,
  keyHash,
  keyHint,
  monthMinutes,
  planRub,
  operatorKeyLooksRight,
  orgGate,
  outcomeOf,
  scriptsLimitOf,
  seatsOf,
  type CallSummary,
  type Org,
} from "@/lib/callhelper/orgs";
import { EXT_ERR_DEDUP_MS, EXT_ERR_HOUR_MAX, parseExtReport, type ExtReport } from "@/lib/callhelper/ext-errors";
import { LEARN, applyFinding, findingsOf, repliesOf, type LearnedReply, type ReplyRow } from "@/lib/callhelper/learn";
import { nicheScript } from "@/lib/callhelper/modes";
import { NICHE_GROUPS, NICHES, nicheByKey, nicheKnown } from "@/lib/callhelper/niches";
import { EXAMPLE_SCRIPT, cleanScript, formFromScript, scriptFromForm, scriptProblems, siteOf, type CallScript, type ScriptForm } from "@/lib/callhelper/script";
import { fileKind, type FileKind, type ImportResult } from "@/lib/callhelper/script-import";
import { callHeard, listenCall, tellCall } from "@/lib/callhelper/live-bus";
import type { LiveStt } from "@/lib/callhelper/stt-stream";
import { cleanLines, quickSuggest, type HintEvent, type Suggestion } from "@/lib/callhelper/suggest";
import { STAT_DAYS, dayStats, orgStats, trialOpen, type StatCall } from "@/lib/callhelper/stats";
import { CALLHELPER_PACKS, CALLHELPER_TARIFFS, wowProgress, type CallPack } from "@/lib/callhelper/tariffs";
import type { Party } from "@/lib/callhelper/party";
import { TRIAL, TRIAL_LIMITS } from "@/lib/callhelper/trial";
import { CALLHELPER_EXT_VERSION } from "@/content/callhelper-extension";
import { extOriginOf, isRecordTarget, providerOf, recFileOf, recordDaysOf, type DiskProvider, type RecordTarget, type StoredRecording } from "@/lib/callhelper/rec-storage";
import type { UploadAsk, UploadTarget } from "@/lib/callhelper/rec-storage-store";
import { TRAIN_AUDIO_MAX, trainSizeOf, trainUploadOpen, type TrainSummary } from "@/lib/callhelper/train";
import type { TrainCall } from "@/lib/callhelper/train-store";

/**
 * DevUz CallHelper API v1 — разбор запроса без Next и без базы: всё, что
 * ходит наружу, приходит через `ApiStore` (lib/callhelper/api-store.ts), а
 * тест подставляет своё. Адреса — `/api/callhelper/v1/…`, ключ колл-центра —
 * `Authorization: Bearer chk_…`. Описание для людей — /ru/callhelper/api.
 */

export type StoredScript = { id: string; name: string; script: CallScript; updatedAt: string };
export type StoredCall = {
  id: string;
  scriptId: string | null;
  startedAt: string;
  endedAt: string | null;
  operator: string | null;
  externalId: string | null;
  source: string;
  seconds: number;
  summary: CallSummary | null;
};

/** Оператор с личным ключом `cho_…` (миграция 0199). */
export type StoredOperator = { id: string; name: string; keyHint: string; active: boolean; createdAt: string };

export type ApiStore = {
  orgByKeyHash(hash: string): Promise<Org | null>;
  /**
   * Личные ключи операторов (operators-store.ts). Нет — работает только
   * общий ключ, как до миграции 0199.
   */
  operators?: {
    byKeyHash(hash: string): Promise<{ org: Org; operator: StoredOperator } | null>;
    /** Сколько у колл-центра включённых операторов. */
    count(orgId: string): Promise<number>;
    list(orgId: string, now: Date): Promise<(StoredOperator & { onCall: boolean; lastCallAt: string | null })[]>;
    create(orgId: string, name: string): Promise<{ operator: StoredOperator; key: string } | "taken" | "failed">;
    rotate(orgId: string, id: string): Promise<string | null>;
    setActive(orgId: string, id: string, active: boolean, now: Date): Promise<boolean>;
  };
  usedSeconds(org: Org, now: Date): Promise<number>;
  /** Минуты пакетов, оплаченных на текущий месяц (billing-store.ts). Нет — пакетов нет. */
  packMinutes?(orgId: string, now: Date): Promise<number>;
  /** Секунды разговора компании за всё время, по всем операторам: счёт до тарифа WOW. */
  totalSeconds?(orgId: string, now: Date): Promise<number>;
  startTrial(orgId: string, now: Date): Promise<void>;
  scripts(orgId: string): Promise<StoredScript[]>;
  saveScript(orgId: string, id: string | null, name: string, script: CallScript): Promise<StoredScript | null>;
  deleteScript(orgId: string, id: string): Promise<boolean>;
  createCall(orgId: string, call: { scriptId: string | null; operator: string; operatorId?: string | null; externalId: string; source: string }, now: Date): Promise<StoredCall | null>;
  call(orgId: string, id: string): Promise<StoredCall | null>;
  activeCalls(orgId: string, now: Date): Promise<number>;
  /** Звонок жив: отметка времени и секунды в счёт минут, не чаще раза в полминуты. */
  tick(orgId: string, callId: string, now: Date): Promise<void>;
  endCall(orgId: string, callId: string, summary: CallSummary, now: Date): Promise<void>;
  /** Итог оператора у завершённого звонка: тот же summary с полем outcome. */
  setSummary?(orgId: string, callId: string, summary: CallSummary): Promise<void>;
  calls(orgId: string, since: Date | null, limit: number): Promise<StoredCall[]>;
  recognize(pcm: Uint8Array): Promise<{ text: string } | { error: "stt_off" | "stt_down" }>;
  /** `org` — для тарифа WOW: подсказка берёт общий опыт ниши (niche-experience-store.ts). */
  suggest(script: CallScript, lines: CallLine[], org?: Org): Promise<Suggestion>;
  /** Открыть потоковое распознавание одной реплики. Нет — работает только `stt` целым куском. */
  /** `keep` — номер звонка: его реплики идут в одном подключении распознавания (stt-keep.ts). */
  live?(opts?: { onPartial?: (text: string, fixed: boolean) => void; eou?: boolean; keep?: string }): Promise<LiveStt | { error: string }>;
  /** Звонок кончился: закрыть его подключения распознавания. */
  liveEnd?(callId: string): void;
  /** Подсказка потоком: ответ сценария, потом фраза ИИ по словам. */
  suggestStream?(script: CallScript, lines: CallLine[], org?: Org, tune?: HintTune): AsyncIterable<HintEvent>;
  /** Окно лимита — минута, если не сказано иное. */
  limit(key: string, max: number, windowMs?: number): boolean;
  /**
   * Факты о компании с её сайта (site-facts-store.ts). Нет — адреса
   * `scripts/site` нет. Ничего не сохраняет: факты сохраняет руководитель со
   * сценарием.
   */
  siteFacts?(url: string): Promise<{ site: string; about: string[] } | { error: "site_unreachable" | "site_empty" | "ai_region" }>;
  /**
   * Сценарий из файла колл-центра (script-import-store.ts): текст файла и
   * модель. Нет — адреса `scripts/import` нет. Ничего не сохраняет: сценарий
   * встаёт в форму, руководитель проверяет и сохраняет.
   */
  importScript?(bytes: Uint8Array, kind: FileKind, name: string): Promise<ImportResult | { error: "file_bad" | "file_empty" | "import_down" | "ai_region" }>;
  /**
   * Личный кабинет (account-store.ts): сессия по паролю, данные кабинета,
   * новый ключ, оплаты, звонки для статистики. Нет — кабинетных адресов нет.
   */
  account?: {
    orgBySession(hash: string, now: Date): Promise<Org | null>;
    /** Кабинет и кто вошёл (миграция 0202): `user: null` — хозяин. Нет — все сессии хозяйские. */
    sessionOf?(hash: string, now: Date): Promise<{ org: Org; user: SessionUser | null } | null>;
    get(orgId: string): Promise<{ login: string | null; company: string; party: Party; inn: string | null; phone: string | null; ownerName: string | null; keyHint: string } | null>;
    checkPassword(orgId: string, password: string): Promise<boolean>;
    setCredentials(orgId: string, change: { login?: string; password?: string }): Promise<"ok" | "taken" | "failed">;
    rotateKey(orgId: string): Promise<string | null>;
    payments(orgId: string): Promise<
      {
        id: string;
        createdAt: string;
        plan: string;
        operators: number;
        months: number;
        amountRub: number;
        status: string;
        paidUntil: string | null;
        packMinutes?: number | null;
        invoice?: { number: string; invoiceUrl: string; actUrl: string | null } | null;
      }[]
    >;
    statCalls(orgId: string, since: Date): Promise<StatCall[]>;
  };
  /**
   * Входы в кабинет: старший смены, контроль качества, ещё руководители
   * (users-store.ts). Нет — раздела «Входы в кабинет» нет.
   */
  users?: {
    list(orgId: string): Promise<StoredUser[]>;
    create(orgId: string, form: UserForm): Promise<{ user: StoredUser; password: string } | "taken" | "failed">;
    setRole(orgId: string, id: string, role: CabinetRole): Promise<boolean>;
    setActive(orgId: string, id: string, active: boolean): Promise<boolean>;
    resetPassword(orgId: string, id: string): Promise<string | null>;
    checkPassword(userId: string, password: string): Promise<boolean>;
    setPassword(userId: string, password: string): Promise<boolean>;
  };
  /** Реплики операторов на возражения (learn-store.ts). Нет — не сохраняются и находок нет. */
  learn?: {
    save(orgId: string, callId: string, meta: { operator: string | null; niche: string | null; booked: boolean }, replies: readonly LearnedReply[]): Promise<void>;
    list(orgId: string, since: Date): Promise<ReplyRow[]>;
    byId(orgId: string, id: string): Promise<ReplyRow | null>;
  };
  /** Сбои расширения у клиентов (ext-errors-store.ts). Нет — адреса `ext-errors` нет. */
  extErrors?: { save(org: Org, report: ExtReport, now: Date): Promise<void> };
  /**
   * Итоги звонков в CRM колл-центра (crm-store.ts): адрес https, секрет
   * подписи, последняя отправка. Нет — адресов `crm` нет и итоги не уходят.
   */
  crm?: {
    get(orgId: string): Promise<{ url: string | null; mode: CrmMode | null; last: CrmLast | null }>;
    save(orgId: string, url: string | null): Promise<{ secret: string | null } | "blocked" | "failed">;
    send(orgId: string, event: CrmEvent): Promise<CrmLast | null>;
  };
  /**
   * Запись разговора на компьютер оператора (миграция 0208): руководитель
   * включает на всю компанию, расширение пишет файл у оператора. Нет — адреса
   * `recording` нет.
   */
  recording?: {
    set(orgId: string, change: { on: boolean; target?: RecordTarget; days?: number; devuzAt?: string }): Promise<boolean>;
    /** Записи в облако (rec-storage-store.ts). Нет — только компьютер оператора. */
    link?(orgId: string): Promise<{ provider: DiskProvider; account: string | null; connectedAt: string } | null>;
    connectUrl?(orgId: string, provider: DiskProvider): Promise<string | null>;
    unlink?(orgId: string): Promise<boolean>;
    devuzReady?(): Promise<boolean>;
    upload?(org: Org, ask: UploadAsk, now: Date): Promise<UploadTarget | null>;
    uploaded?(orgId: string, id: string): Promise<boolean>;
    list?(orgId: string, since: Date): Promise<StoredRecording[]>;
    fileLink?(orgId: string, id: string): Promise<string | null>;
  };
  /**
   * Звонки для обучения: звук и текст в архив DevUz на Google Диске
   * (train-store.ts). Нет или Диск не подключён — расширение звонки не пишет.
   */
  train?: {
    ready(): Promise<boolean>;
    upload(call: TrainCall, size: number, origin: string | null, now: Date): Promise<{ url: string; id: string } | "done" | null>;
    uploaded(orgId: string, id: string, seconds: number | null): Promise<boolean>;
    text(call: TrainCall, lines: readonly CallLine[], summary: TrainSummary | null, now: Date): Promise<boolean>;
  };
  /** Оплата тарифа (billing-store.ts). Нет — оплаты нет, как при выключенной. */
  billing?: {
    on: boolean;
    box?(orgId: string, now: Date): Promise<BoxStatus>;
    invoice(org: Org, ask: InvoiceAsk, method: PayMethod, now: Date): Promise<{ id: string; url: string; amountRub: number } | { error: "pay_off" | "pay_failed" | "crypto_off" | "box_invoiced" }>;
    /** Счёт на пакет минут. Нет — пакеты не продаются. */
    pack?(org: Org, pack: CallPack, method: PayMethod, now: Date): Promise<{ id: string; url: string; amountRub: number } | { error: "pay_off" | "pay_failed" | "crypto_off" | "need_tariff" }>;
    payment(orgId: string, id: string, now: Date): Promise<{ id: string; status: PayStatus; amountRub: number; paidUntil: string | null } | null>;
  };
};

export type ApiRequest = {
  method: string;
  /** Часть адреса после `/api/callhelper/v1/`. */
  path: string[];
  query: URLSearchParams;
  /** Открыта ли страна запроса владельцем (regions.ts). Нет — ограничений нет. */
  regionOpen?(): Promise<boolean>;
  auth: string | null;
  /** Токен сессии кабинета из куки (только запросы с нашего сайта). */
  session?: string | null;
  json(): Promise<unknown>;
  bytes(): Promise<Uint8Array>;
  /** Тело запроса по мере прихода: звук реплики, пока человек говорит. */
  stream?(): AsyncIterable<Uint8Array>;
};

/** `stream` — ответ строками JSON по мере готовности (`calls/{id}/live`). */
export type ApiReply = { status: number; body: unknown; stream?: AsyncIterable<unknown>; file?: { name: string; type: string; text: string } };

/** Чтений сайта компании на колл-центр за окно: каждое — обход чужого сайта и вызов модели. */
export const SITE_READS = 5;
export const SITE_READS_WINDOW_MS = 10 * 60_000;

/** Загрузок файла сценария на колл-центр за окно: каждая — вызов модели. */
export const IMPORT_READS = 5;
export const IMPORT_READS_WINDOW_MS = 10 * 60_000;

/** Сколько операторов с личными ключами может завести колл-центр. */
export const OPERATORS_MAX = 200;

const fail = (status: number, error: string, extra: Record<string, unknown> = {}): ApiReply => ({ status, body: { error, ...extra } });
const ok = (body: unknown, status = 200): ApiReply => ({ status, body });

/** Кадр потока `live`: байт вида, четыре байта длины, содержимое. */
export const LIVE_AUDIO = 1;
export const LIVE_META = 2;
const LIVE_META_MAX = 120_000;
const LIVE_AUDIO_MAX = 64_000;

/**
 * Одна реплика потоком (`POST calls/{id}/live`): звук уходит в распознавание,
 * пока человек говорит; после конца звука — текст, ответ сценария и фраза ИИ
 * по словам, всё одним ответом. Тело запроса — кадры: звук по мере речи и в
 * конце один кадр с репликами разговора (к концу фразы клиента в них уже
 * есть последние слова оператора). Сервер разговор не хранит.
 *
 * Подсказка готовится заранее (владелец, 01.12.2026: «найти вариант как
 * сократить время отклика на всей этой схеме»): расширение замечает паузу и
 * присылает кадр с репликами и `soon`, сервер берёт слова, которые
 * распознавание уже отдало на лету, и начинает узнавать возражение и писать
 * фразу, не дожидаясь конца реплики. Итоговый текст совпал — подсказка уже в
 * пути; клиент договорил иначе — заготовка выбрасывается, всё идёт заново.
 */
/**
 * Как просить фразу у OpenAI: `one` — возражение и фраза одним запросом, `fast` —
 * быстрая очередь, `mini` — младшая модель; `yandex` — модель, которая пишет
 * фразы для России. Замер 22.12.2026 на 30 нишах, первое слово ИИ после конца
 * реплики: двумя запросами 1,66 с, одним 1,24 с при той же цене, быстрой очередью
 * 1,02 с, но вдвое дороже. Поэтому всем — `one`, остальное только для замера.
 */
export type HintTune = { one?: boolean; fast?: boolean; mini?: boolean; yandex?: boolean };
export const tuneOf = (ai: string | null): HintTune => {
  const parts = (ai || "one").split("-");
  return { one: parts.includes("one"), fast: parts.includes("fast"), mini: parts.includes("mini"), yandex: parts.includes("yandex") };
};

export type LivePartial = { text: string; at: number; /** Дописано начисто: конец фразы сообщили мы. */ fixed?: boolean };

/** Сколько заготовок на одну реплику: клиент делает паузы, а запрос к модели платный. */
const SPEC_MAX = 2;
/** Слова на лету не менялись столько мс: гипотеза устоялась. */
const SPEC_SETTLE_MS = 120;
const SPEC_WAIT_MS = 700;

/**
 * Конец фразы сообщаем распознаванию сами, по паузе из расширения (кадр `soon`,
 * 210 мс тишины). Разведка скорости 22.12.2026: заготовка писалась по черновым
 * словам, последние слова реплики приходили позже, и с итогом она совпадала у
 * половины реплик (63 из 120). По просьбе Яндекс сразу дописывает услышанное:
 * заготовка совпала у всех 120, текст на экране через 0,65 с вместо 0,85.
 */
const EOU_DEFAULT = true;
/**
 * Одно подключение распознавания на звонок (stt-keep.ts). Замер 22.12.2026, 10
 * звонков: 31 единица оплаты вместо ~80, ошибок в словах 5,1% против 5,6%,
 * возражения 30 из 30 в обоих, текст через 0,65 с. `keep=0` — прежний путь.
 */
const KEEP_DEFAULT = true;
/** Столько звука после паузы — ещё тишина до конца реплики (550 − 210 мс с запасом), больше — человек договорил. */
const QUIET_TAIL_BYTES = 32 * 420;
/** Реплика упёрлась в предел длины: её режут на полуслове, а не по тишине. */
const LONG_BYTES = 32 * 11_000;

/** Текст для сверки заготовки с итогом: без регистра, знаков и «ё». */
export const specKey = (text: string): string =>
  text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/g, " ")
    .trim();

type Spec = { key: string; lines: string; events: HintEvent[]; done: boolean; wake: (() => void) | null; stop: () => void };

function startSpec(script: CallScript, lines: CallLine[], key: string, suggestStream: (script: CallScript, lines: CallLine[]) => AsyncIterable<HintEvent>): Spec {
  const it = suggestStream(script, lines)[Symbol.asyncIterator]();
  let stopped = false;
  const spec: Spec = {
    key,
    lines: JSON.stringify(lines.slice(0, -1)),
    events: [],
    done: false,
    wake: null,
    stop() {
      stopped = true;
      void it.return?.().catch(() => undefined);
    },
  };
  void (async () => {
    try {
      for (;;) {
        const step = await it.next();
        if (step.done || stopped) break;
        spec.events.push(step.value);
        spec.wake?.();
      }
    } catch {
      // модель не ответила: заготовка просто кончилась
    } finally {
      spec.done = true;
      spec.wake?.();
    }
  })();
  return spec;
}

async function* drainSpec(spec: Spec): AsyncGenerator<HintEvent> {
  for (let at = 0; ; ) {
    while (at < spec.events.length) yield spec.events[at++];
    if (spec.done) return;
    await new Promise<void>((resolve) => {
      spec.wake = resolve;
    });
  }
}

type EarlyLines = { lines: CallLine[] | null };

/**
 * Ответ сценария по словам на лету: возражение прозвучало — ответ встаёт на
 * экран, пока клиент договаривает. Только слова сценария, без модели, и каждое
 * возражение один раз. Реплики до этой расширение присылает первым кадром.
 */
export function earlyAnswer(script: CallScript, early: EarlyLines): (text: string) => (HintEvent & { early: true }) | null {
  const told = new Set<string>();
  return (text) => {
    if (!early.lines) return null;
    const got = quickSuggest(script, [...early.lines, { who: "client", text }]);
    const name = got.hint.objection?.name;
    // Общее слово («потом», «боюсь») само возражения не решает: его ждёт ИИ.
    if (!name || got.hint.objection?.weak || told.has(name)) return null;
    told.add(name);
    return { ...got, early: true };
  };
}

async function* liveTurn(
  body: AsyncIterable<Uint8Array>,
  stt: LiveStt,
  who: "client" | "operator",
  script: CallScript | null,
  suggestStream: (script: CallScript, lines: CallLine[]) => AsyncIterable<HintEvent>,
  hintAllowed: () => boolean,
  partial: LivePartial = { text: "", at: 0 },
  eou = false,
  early: EarlyLines = { lines: null },
  clock: () => number = Date.now,
): AsyncGenerator<unknown> {
  let spec: Spec | null = null;
  let specs = 0;
  let allowed: boolean | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let asked = false;
  let askedAt = 0;
  const prepare = (said: unknown, since: number) => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (who !== "client" || !script || specs >= SPEC_MAX || allowed === false) return;
    const quiet = clock() - partial.at;
    // Слов ещё нет или они только что менялись: подождём, но недолго. Просили итог — ждём его.
    const wait = asked ? !partial.fixed : !partial.text || quiet < SPEC_SETTLE_MS;
    if (wait) {
      if (clock() - since < SPEC_WAIT_MS) timer = setTimeout(() => prepare(said, since), asked ? 20 : partial.text ? Math.max(20, SPEC_SETTLE_MS - quiet) : 60);
      return;
    }
    const key = specKey(partial.text);
    if (key.split(" ").length < 2) return;
    const lines = cleanLines([...(Array.isArray(said) ? said : []), { who: "client", text: partial.text }]);
    if (spec && spec.key === key && spec.lines === JSON.stringify(lines.slice(0, -1))) return;
    allowed ??= hintAllowed();
    if (!allowed) return;
    spec?.stop();
    specs++;
    spec = startSpec(script, lines, key, suggestStream);
  };
  let rest: Uint8Array = new Uint8Array(0);
  let meta: Record<string, unknown> = {};
  let total = 0;
  let odd: Uint8Array = new Uint8Array(0);
  let bad = "";
  const join = (a: Uint8Array, b: Uint8Array) => {
    const out = new Uint8Array(a.length + b.length);
    out.set(a);
    out.set(b, a.length);
    return out;
  };
  try {
    read: for await (const chunk of body) {
      rest = join(rest, chunk);
      while (rest.length >= 5) {
        const kind = rest[0];
        const size = new DataView(rest.buffer, rest.byteOffset + 1, 4).getUint32(0);
        if ((kind !== LIVE_AUDIO && kind !== LIVE_META) || size > (kind === LIVE_AUDIO ? LIVE_AUDIO_MAX : LIVE_META_MAX)) {
          bad = "bad_frame";
          break read;
        }
        if (rest.length < 5 + size) break;
        const data = rest.subarray(5, 5 + size);
        rest = rest.slice(5 + size);
        if (kind === LIVE_META) {
          try {
            meta = JSON.parse(new TextDecoder().decode(data)) as Record<string, unknown>;
          } catch {
            bad = "bad_json";
            break read;
          }
          if (Array.isArray(meta?.lines)) early.lines = cleanLines(meta.lines);
          if (meta?.soon === true) {
            if (eou && stt.eou) {
              asked = true;
              askedAt = total;
              partial.fixed = false;
              stt.eou();
            }
            prepare(meta.lines, clock());
          }
          continue;
        }
        total += data.length;
        if (total > AUDIO_MAX_BYTES) {
          bad = "too_big";
          break read;
        }
        // Звук уходит целыми отсчётами: нечётный байт ждёт следующего кадра.
        const all = join(odd, data);
        const even = all.length - (all.length % 2);
        odd = all.slice(even);
        if (even) stt.write(all.subarray(0, even));
      }
    }
  } catch {
    bad = "aborted";
  }
  if (!bad && rest.length) bad = "bad_frame";
  if (!bad && total < AUDIO_MIN_BYTES) bad = "audio";
  if (timer) clearTimeout(timer);
  const ready = spec as Spec | null;
  if (bad) {
    ready?.stop();
    stt.abort();
    yield { error: bad };
    return;
  }
  const heard = await stt.end(asked && total - askedAt <= QUIET_TAIL_BYTES && total < LONG_BYTES);
  if ("error" in heard) {
    ready?.stop();
    yield { error: heard.error };
    return;
  }
  const lines = cleanLines([...(Array.isArray(meta?.lines) ? meta.lines : []), { who: "client", text: heard.text }]);
  // Заготовка писалась по тем же словам и тому же разговору: она и есть подсказка.
  const hit = !!ready && ready.key === specKey(heard.text) && ready.lines === JSON.stringify(lines.slice(0, -1));
  // `ready` — подсказка уже готовилась: по нему синтетика считает, как часто заготовка угадывает.
  yield { who, text: heard.text, ...(who === "client" ? { ready: hit } : {}) };
  if (who !== "client" || !script || !heard.text) {
    ready?.stop();
    return;
  }
  if (!(allowed ?? hintAllowed())) {
    yield { error: "rate" };
    return;
  }
  if (ready && hit) {
    yield* drainSpec(ready);
    return;
  }
  ready?.stop();
  yield* suggestStream(script, lines);
}

const userOut = (u: StoredUser) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, temp_password: u.tempPass, created_at: u.createdAt, last_login_at: u.lastLoginAt });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/**
 * На пробном итог звонка — у первых `TRIAL_LIMITS.summaries` звонков с итогом
 * (владелец, 29.11.2026: «на 5 звонках показывалось, а дальше подписку
 * просил»). Итог считается и хранится всегда, остальные открываются после
 * оплаты тарифа.
 */
async function trialSummaryOwner(store: ApiStore, org: Org): Promise<Set<string> | undefined> {
  if (org.plan !== "trial") return undefined;
  const done = (await store.calls(org.id, null, 200)).filter((c) => c.summary);
  done.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  return new Set(done.slice(0, TRIAL_LIMITS.summaries).map((c) => c.id));
}
const shownCall = (c: StoredCall, open: Set<string> | undefined): StoredCall & { summaryLocked?: true } =>
  open === undefined || !c.summary || open.has(c.id) ? c : { ...c, summary: null, summaryLocked: true };

const scriptOut = (s: StoredScript) => ({ id: s.id, name: s.name, script: s.script, form: formFromScript(s.script), updated_at: s.updatedAt });
const callOut = (c: StoredCall & { summaryLocked?: true }) => ({
  id: c.id,
  script_id: c.scriptId,
  operator: c.operator,
  external_id: c.externalId,
  source: c.source,
  started_at: c.startedAt,
  ended_at: c.endedAt,
  seconds: c.seconds,
  summary: c.summary,
  ...(c.summaryLocked ? { summary_locked: true } : {}),
});

/** Сценарий звонка: названный в нём или первый у колл-центра; нет ни одного — пустой. */
async function scriptFor(store: ApiStore, orgId: string, scriptId: string | null): Promise<CallScript> {
  const all = await store.scripts(orgId);
  return (all.find((s) => s.id === scriptId) ?? all[0])?.script ?? cleanScript({});
}

export async function handleApi(req: ApiRequest, store: ApiStore, now: Date = new Date()): Promise<ApiReply> {
  // Ключ — операторам и программам, сессия по паролю — руководителю в кабинете.
  const key = keyFromHeader(req.auth);
  const token = !key && sessionTokenOk(req.session) ? req.session : null;
  if (!key && !token) return fail(401, "unauthorized");
  // Личный ключ оператора: имя закреплено, отключённый не звонит, кабинет не открывает.
  let operator: StoredOperator | null = null;
  let org: Org | null = null;
  // Кто вошёл в кабинет: null — хозяин (почта колл-центра) или ключ, пока пароля нет.
  let user: SessionUser | null = null;
  if (key && operatorKeyLooksRight(key)) {
    const hit = (await store.operators?.byKeyHash(keyHash(key))) ?? null;
    if (!hit) return fail(401, "unauthorized");
    if (!hit.operator.active) return fail(403, "operator_off");
    operator = hit.operator;
    org = hit.org;
  } else if (key) {
    org = await store.orgByKeyHash(keyHash(key));
  } else if (store.account?.sessionOf) {
    const hit = await store.account.sessionOf(sessionHash(token!), now);
    org = hit?.org ?? null;
    user = hit?.user ?? null;
  } else {
    org = (await store.account?.orgBySession(sessionHash(token!), now)) ?? null;
  }
  if (!org) return fail(401, "unauthorized");
  const via = operator ? "operator" : key ? "key" : "session";
  // Права входа (владелец, 03.12.2026: «руководителю, старшему смены и контролю качества нужны свои входы с разными правами»).
  const role: CabinetRole = user?.role ?? "owner";
  // Кабинет (статистика, деньги, ключ): по паролю; общим ключом — только пока пароля нет.
  const leader = via === "session" || (via === "key" && !org.login);
  // Есть личные ключи — общий ключ звонков не начинает: его могли переслать кому угодно.
  const sharedBlocked = async () => via === "key" && Boolean(store.operators) && (await store.operators!.count(org!.id)) > 0;

  // Только там, где нужен допуск или баланс. Счета и история доступны и без минут.
  const balanceOf = async () => {
    const [used, packs] = await Promise.all([
      store.usedSeconds(org, now),
      org.plan === "trial" || !store.packMinutes ? 0 : store.packMinutes(org.id, now),
    ]);
    return { used, packs, gate: orgGate(org, used, now.getTime(), packs) };
  };
  const [head, id, action] = req.path;
  const route = `${req.method} ${head ?? ""}${id ? "/:id" : ""}${action ? `/${action}` : ""}`;
  const boxOf = async (): Promise<BoxStatus> => {
    if (!org!.active || org!.plan === "wow" || !store.billing?.box) return "none";
    return store.billing.box(org!.id, now);
  };
  // Сколько минут до тарифа WOW (владелец, 02.12.2026: «покажи сколько минут осталось до открытия тарифа»).
  const wowOf = async () => (store.totalSeconds ? wowProgress(await store.totalSeconds(org!.id, now)) : null);

  // Старший смены и контроль качества: только своё по списку роли (users.ts), остальное — 403 на каждом адресе.
  if (via === "session" && !roleAllows(role, route)) return fail(403, "forbidden");

  if (route === "GET me") {
    const [{ used, gate }, wow] = await Promise.all([balanceOf(), wowOf()]);
    return ok({
      org: { id: org.id, name: org.name, plan: org.plan, operators: seatsOf(org), paid_until: org.paidUntil },
      login: user ? user.email : (org.login ?? null),
      via,
      role,
      ...(user ? { user: { name: user.name, email: user.email }, must_change_password: user.tempPass } : {}),
      ...(operator ? { operator: { name: operator.name } } : {}),
      access: gate.ok
        ? { ok: true, minutes_left: gate.minutesLeft, hours_left: gate.hoursLeft, minutes_included: gate.minutesIncluded }
        : { ok: false, reason: gate.reason },
      used_minutes: Math.floor(used / 60),
      // Запись разговора на компьютер оператора: включает руководитель, расширение пишет файл у себя.
      record_local: Boolean(org.recordLocal),
      // Куда класть записи: компьютер оператора или облако (rec-storage.ts).
      record_target: org.recordLocal ? (org.recordTarget ?? "local") : "local",
      // Звонок целиком (звук и текст) — в архив обучения DevUz: оферта, раздел 6. Выключено только у `learn_off`.
      train: !org.learnOff && Boolean(store.train) && (await store.train!.ready()),
      wow,
      // Версия расширения на сайте: старое расширение показывает оператору «вышла новая версия».
      ext_latest: CALLHELPER_EXT_VERSION,
      limits: { scripts: scriptsLimitOf(org), call_seconds: callSecondsLimit(org) },
    });
  }

  // Расширение сообщает о сбое у оператора (ext-errors.ts): только вид, код и ответ браузера, без разговора.
  // Доступ закрыт (кончился пробный) — всё равно принимаем: сбой от этого не перестаёт быть сбоем.
  if (route === "POST ext-errors") {
    if (!store.extErrors) return fail(404, "not_found");
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail(400, "bad_json");
    }
    const report = parseExtReport(body);
    if (!report) return fail(400, "bad_report");
    if (!store.limit(`ext-err-dup:${org.id}:${report.kind}:${report.code}`, 1, EXT_ERR_DEDUP_MS)) return ok({ kept: false });
    if (!store.limit(`ext-err:${org.id}`, EXT_ERR_HOUR_MAX, 3600_000)) return fail(429, "rate");
    await store.extErrors.save(org, report, now);
    return ok({ kept: true });
  }

  // Смена в расширении: распознать кусок до начала звонка, чтобы гудки и тишина не заводили пустых звонков.
  // Минуты здесь не идут: счёт начинается со звонка.
  if (route === "POST stt") {
    const { gate } = await balanceOf();
    if (!gate.ok) return fail(402, gate.reason);
    if (await sharedBlocked()) return fail(403, "use_operator_key");
    if (!store.limit(`probe:${org.id}`, 30 * seatsOf(org))) return fail(429, "rate");
    const pcm = await req.bytes();
    if (pcm.byteLength > AUDIO_MAX_BYTES) return fail(413, "too_big", { max_bytes: AUDIO_MAX_BYTES });
    if (pcm.byteLength < AUDIO_MIN_BYTES || pcm.byteLength % 2) return fail(400, "audio");
    const heard = await store.recognize(pcm);
    if ("error" in heard) return fail(503, heard.error);
    return ok({ who: req.query.get("who") === "operator" ? "operator" : "client", text: heard.text });
  }

  // Запись разговора в облако: расширение просит одноразовую ссылку и само кладёт файл в Google или Яндекс.
  if (head === "rec-upload" && req.method === "POST") {
    const rec = store.recording;
    if (!rec?.upload || !rec.uploaded) return fail(404, "not_found");
    if (!org.recordLocal || !org.recordTarget || org.recordTarget === "local") return fail(409, "record_local");
    if (!org.active) return fail(402, "inactive");
    if (await sharedBlocked()) return fail(403, "use_operator_key");
    if (id) {
      if (!UUID.test(id)) return fail(404, "not_found");
      return (await rec.uploaded(org.id, id)) ? ok({ ok: true }) : fail(404, "not_found");
    }
    let body: Record<string, unknown> = {};
    try {
      body = ((await req.json()) ?? {}) as Record<string, unknown>;
    } catch {
      return fail(400, "bad_json");
    }
    const file = recFileOf(body);
    if (!file) return fail(400, "bad_file");
    if (!store.limit(`rec-upload:${org.id}`, 60 * seatsOf(org))) return fail(429, "rate");
    const callId = typeof body.call_id === "string" && UUID.test(body.call_id) ? body.call_id : null;
    const target = await rec.upload(org, { ...file, callId, operator: operator?.name ?? null, origin: extOriginOf(body.origin) }, now);
    if (!target) return fail(502, "storage_failed");
    return ok({ url: target.url, ...(target.id ? { id: target.id } : {}), ...(target.needsHost ? { needs_host: target.needsHost } : {}) });
  }

  if (head === "stats" || head === "account" || head === "key" || head === "payments" || head === "operators" || head === "findings" || head === "users" || head === "export" || head === "crm" || head === "recording" || head === "recordings") {
    if (!store.account || (head === "operators" && !store.operators) || (head === "findings" && !store.learn) || (head === "users" && !store.users) || (head === "crm" && !store.crm) || (head === "recording" && !store.recording) || (head === "recordings" && !store.recording?.list)) return fail(404, "not_found");
    if (!leader) return fail(403, "use_password");
  }

  // Входы в кабинет: заводит, меняет роль, выключает и сбрасывает пароль хозяин кабинета (роль «Руководитель»), только по паролю.
  if (head === "users") {
    const users = store.users!;
    if (via !== "session") return fail(403, "use_password");
    if (route === "GET users") {
      return ok({
        owner: { email: org.login ?? null },
        users: (await users.list(org.id)).map(userOut),
        max: USERS_MAX,
      });
    }
    let body: Record<string, unknown> = {};
    try {
      body = ((await req.json()) ?? {}) as Record<string, unknown>;
    } catch {
      return fail(400, "bad_json");
    }
    if (!store.limit(`users:${org.id}`, 20)) return fail(429, "rate");
    if (route === "POST users") {
      const parsed = parseUserForm(body);
      if (!parsed.ok) return fail(400, parsed.error);
      if (parsed.form.email === org.login) return fail(409, "login_taken");
      if ((await users.list(org.id)).length >= USERS_MAX) return fail(409, "users_limit", { max: USERS_MAX });
      const made = await users.create(org.id, parsed.form);
      if (made === "taken") return fail(409, "login_taken");
      if (made === "failed") return fail(502, "save_failed");
      return ok({ user: userOut(made.user), password: made.password }, 201);
    }
    if (id && UUID.test(id) && req.method === "POST") {
      // Себя не выключить и не понизить: иначе кабинет можно остаться без руководителя.
      if (user && id === user.id) return fail(403, "forbidden");
      if (action === "role") {
        if (!isCabinetRole(body.role)) return fail(400, "bad_role");
        return (await users.setRole(org.id, id, body.role)) ? ok({ ok: true }) : fail(404, "not_found");
      }
      if (action === "off" || action === "on") {
        return (await users.setActive(org.id, id, action === "on")) ? ok({ ok: true }) : fail(404, "not_found");
      }
      if (action === "password") {
        const fresh = await users.resetPassword(org.id, id);
        return fresh ? ok({ password: fresh }, 201) : fail(404, "not_found");
      }
    }
    return fail(404, "not_found");
  }

  // Находки: что операторы отвечают на возражения своими словами и чем кончаются такие звонки.
  if (head === "findings") {
    const learn = store.learn!;
    const all = await store.scripts(org.id);
    if (route === "GET findings") {
      // На пробном разбор открыт у первых пяти звонков; находки копятся неделями, поэтому они с подпиской.
      if (org.plan === "trial") return ok({ locked: true, findings: [], days: LEARN.days });
      const pick = req.query.get("script_id");
      const script = (all.find((s) => s.id === pick) ?? all[0])?.script ?? null;
      const rows = await learn.list(org.id, new Date(now.getTime() - LEARN.days * 86400_000));
      return ok({ locked: false, days: LEARN.days, learning: !org.learnOff, findings: findingsOf(rows, script) });
    }
    if (route === "POST findings/:id/apply" && UUID.test(id)) {
      if (org.plan === "trial") return fail(402, "unpaid");
      let body: Record<string, unknown> = {};
      try {
        body = ((await req.json()) ?? {}) as Record<string, unknown>;
      } catch {
        return fail(400, "bad_json");
      }
      const target = all.find((s) => s.id === body.script_id) ?? (all.length === 1 ? all[0] : null);
      if (!target) return fail(400, "script", { problems: ["script_id"] });
      const row = await learn.byId(org.id, id);
      if (!row) return fail(404, "not_found");
      const next = applyFinding(target.script, row.objection, row.text);
      if (!next) return fail(409, "objection_gone");
      const problems = scriptProblems(next, nicheKnown);
      if (problems.length) return fail(400, "script", { problems });
      const saved = await store.saveScript(org.id, target.id, target.name, next);
      return saved ? ok({ script: scriptOut(saved) }) : fail(502, "save_failed");
    }
    return fail(404, "not_found");
  }

  // Операторы с личными ключами: заводит, отключает и перевыпускает руководитель.
  if (head === "operators") {
    const ops = store.operators!;
    if (route === "GET operators") {
      const list = await ops.list(org.id, now);
      return ok({
        operators: list.map((o) => ({ id: o.id, name: o.name, key_hint: o.keyHint, active: o.active, created_at: o.createdAt, on_call: o.onCall, last_call_at: o.lastCallAt })),
        shared_key_calls: !list.some((o) => o.active),
      });
    }
    if (route === "POST operators") {
      let body: Record<string, unknown> = {};
      try {
        body = ((await req.json()) ?? {}) as Record<string, unknown>;
      } catch {
        return fail(400, "bad_json");
      }
      const name = text(body.name, 120);
      if (name.length < 2) return fail(400, "bad_name");
      if ((await ops.list(org.id, now)).length >= OPERATORS_MAX) return fail(409, "operators_limit", { max: OPERATORS_MAX });
      const made = await ops.create(org.id, name);
      if (made === "taken") return fail(409, "name_taken");
      if (made === "failed") return fail(502, "save_failed");
      return ok({ operator: { id: made.operator.id, name: made.operator.name, key_hint: made.operator.keyHint, active: true }, key: made.key }, 201);
    }
    if (id && UUID.test(id) && req.method === "POST") {
      if (action === "key") {
        const fresh = await ops.rotate(org.id, id);
        return fresh ? ok({ key: fresh, key_hint: keyHint(fresh) }, 201) : fail(404, "not_found");
      }
      if (action === "off" || action === "on") {
        return (await ops.setActive(org.id, id, action === "on", now)) ? ok({ ok: true }) : fail(404, "not_found");
      }
    }
    return fail(404, "not_found");
  }

  if (route === "GET stats") {
    const asked = Number(req.query.get("days"));
    const days = (STAT_DAYS as readonly number[]).includes(asked) ? asked : 30;
    const trial = org.plan === "trial";
    // Пробный короткий: берём звонки с самого начала, чтобы «первые пять» были первыми.
    const tariffRub = planRub(org.plan);
    const [raw, { used, packs, gate }, box, wow] = await Promise.all([
      store.account!.statCalls(org.id, trial ? new Date(0) : new Date(now.getTime() - 2 * days * 86400_000)),
      balanceOf(),
      tariffRub ? boxOf() : ("none" as const),
      wowOf(),
    ]);
    const open = trial ? trialOpen(raw, TRIAL_LIMITS.summaries) : null;
    const stats = orgStats(open ? open.calls : raw, now, days);
    const usedMin = Math.floor(used / 60);
    const base = org.plan === "trial" ? TRIAL.minutes : monthMinutes(org);
    const included = base + packs;
    return ok({
      stats,
      locked: Boolean(open?.hidden),
      ...(open ? { trial: { open: TRIAL_LIMITS.summaries, shown: open.shown, hidden: open.hidden } } : {}),
      balance: {
        plan: org.plan,
        operators: seatsOf(org),
        paid_until: org.paidUntil,
        access: gate.ok ? "ok" : gate.reason,
        minutes_included: included,
        minutes_used: usedMin,
        minutes_left: Math.max(0, included - usedMin),
        hours_left: gate.ok ? gate.hoursLeft : null,
        minutes_tariff: base,
        minutes_packs: packs,
        price_rub: tariffRub !== null && box !== "unavailable" ? boxSeatRub(tariffRub, box === "used" ? "eligible" : box) * seatsOf(org) : null,
        wow,
      },
    });
  }

  // Развёрнутый день графика: `GET /stats/day?date=ГГГГ-ММ-ДД` (день по Москве, не старше 90 дней).
  if (route === "GET stats/:id" && id === "day") {
    const date = req.query.get("date") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(400, "bad_request");
    const start = Date.parse(`${date}T00:00:00+03:00`);
    if (!Number.isFinite(start) || start > now.getTime() || now.getTime() - start > 91 * 86400_000) return fail(400, "bad_request");
    const trial = org.plan === "trial";
    const raw = await store.account!.statCalls(org.id, trial ? new Date(0) : new Date(start - 3600_000));
    const day = dayStats(trial ? trialOpen(raw, TRIAL_LIMITS.summaries).calls : raw, date);
    const hidden = day.list.filter((c) => c.locked).length;
    return ok({ day, locked: hidden > 0, ...(trial ? { trial: { open: TRIAL_LIMITS.summaries, hidden } } : {}) });
  }

  // Вход сотрудника: своя почта, имя и роль; данных компании и ключа здесь нет.
  if (route === "GET account" && user) {
    return ok({ account: { login: user.email, company: org.name, inn: null, phone: null, owner_name: user.name, key_hint: "", via, role, name: user.name, temp_password: user.tempPass } });
  }

  // Вход сотрудника меняет только свой пароль: со старым (временным) паролем, почту меняет хозяин.
  if (route === "PUT account" && user) {
    let body: Record<string, unknown>;
    try {
      body = ((await req.json()) ?? {}) as Record<string, unknown>;
    } catch {
      return fail(400, "bad_json");
    }
    if (!store.users) return fail(404, "not_found");
    if (!store.limit(`account-user:${user.id}`, 10)) return fail(429, "rate");
    if (body.login !== undefined && body.login !== "" && normLogin(body.login) !== user.email) return fail(403, "forbidden");
    const password = typeof body.password === "string" ? body.password : "";
    if (!password) return fail(400, "weak_password", { problem: "short" });
    const weak = passwordProblem(password, user.email);
    if (weak) return fail(400, "weak_password", { problem: weak });
    if (!(await store.users.checkPassword(user.id, String(body.current_password ?? "")))) return fail(403, "wrong_password");
    return (await store.users.setPassword(user.id, password)) ? ok({ ok: true, login: user.email }) : fail(502, "save_failed");
  }

  // Выгрузка итогов за период файлом для Excel: `GET /export?from=ГГГГ-ММ-ДД&to=ГГГГ-ММ-ДД` (дни по Москве, до 90 дней).
  if (route === "GET export") {
    const range = exportRange(req.query.get("from"), req.query.get("to"), now);
    if (!range) return fail(400, "bad_range", { max_days: EXPORT_MAX_DAYS });
    if (!store.limit(`export:${org.id}`, 10)) return fail(429, "rate");
    const trial = org.plan === "trial";
    // На пробном итог открыт у первых пяти звонков с самого начала: закрытые остаются закрытыми и в файле.
    const raw = await store.account!.statCalls(org.id, trial ? new Date(0) : new Date(range.from));
    const shown = trial ? trialOpen(raw, TRIAL_LIMITS.summaries).calls : raw;
    const rows = shown.filter((c) => {
      const at = Date.parse(c.startedAt);
      return at >= range.from && at < range.to;
    });
    const from = req.query.get("from")!;
    const to = req.query.get("to")!;
    return { status: 200, body: null, file: { name: csvName(from, to), type: "text/csv; charset=utf-8", text: callsCsv(rows) } };
  }

  // Итоги звонков в CRM: адрес https, куда сервер шлёт итог после каждого звонка.
  if (head === "crm") {
    const crm = store.crm!;
    if (route === "GET crm") return ok({ crm: await crm.get(org.id) });
    if (route === "PUT crm") {
      let body: Record<string, unknown> = {};
      try {
        body = ((await req.json()) ?? {}) as Record<string, unknown>;
      } catch {
        return fail(400, "bad_json");
      }
      if (!store.limit(`crm:${org.id}`, 10)) return fail(429, "rate");
      const empty = body.url === null || body.url === "" || body.url === undefined;
      const url = empty ? null : crmUrlOf(body.url);
      if (!empty && !url) return fail(400, "bad_url");
      const saved = await crm.save(org.id, url);
      if (saved === "blocked") return fail(400, "bad_url");
      if (saved === "failed") return fail(502, "save_failed");
      return ok({ crm: { url, mode: url ? crmModeOf(url) : null, secret: saved.secret } });
    }
    if (route === "POST crm/:id" && id === "test") {
      if (!store.limit(`crm-test:${org.id}`, 5)) return fail(429, "rate");
      const last = await crm.send(org.id, crmTestEvent(now));
      return last ? ok({ last }) : fail(409, "crm_off");
    }
    return fail(404, "not_found");
  }

  // Запись разговора на компьютер оператора — галочка руководителя на всю компанию (старшему смены и контролю качества — 403).
  // Куда класть: компьютер, диск колл-центра (Google или Яндекс) или хранилище DevUz со сроком.
  if (head === "recording") {
    const rec = store.recording!;
    const cloud = Boolean(rec.link && rec.connectUrl && rec.upload);
    const state = async () => {
      const link = cloud ? await rec.link!(org.id) : null;
      return {
        on: Boolean(org.recordLocal),
        target: org.recordTarget ?? "local",
        days: org.recordDays ?? 90,
        devuz_accepted: Boolean(org.recordDevuzAt),
        devuz_ready: cloud && rec.devuzReady ? await rec.devuzReady() : false,
        cloud,
        link: link ? { provider: link.provider, account: link.account, connected_at: link.connectedAt } : null,
      };
    };
    if (route === "GET recording") return ok(await state());
    let body: Record<string, unknown> = {};
    try {
      body = ((await req.json()) ?? {}) as Record<string, unknown>;
    } catch {
      return fail(400, "bad_json");
    }
    if (!store.limit(`recording:${org.id}`, 10)) return fail(429, "rate");
    if (route === "POST recording/:id" && id === "connect") {
      if (!cloud) return fail(404, "not_found");
      const provider = body.provider === "google" || body.provider === "yandex" ? body.provider : null;
      if (!provider) return fail(400, "bad_request");
      const url = await rec.connectUrl!(org.id, provider);
      return url ? ok({ url }) : fail(503, "storage_keys");
    }
    if (route === "DELETE recording/:id" && id === "link") {
      if (!cloud || !rec.unlink) return fail(404, "not_found");
      if (!(await rec.unlink(org.id))) return fail(502, "save_failed");
      // Диск отключили — дальше пишет компьютер оператора, а не в никуда.
      if (org.recordTarget === "gdrive" || org.recordTarget === "ydisk") await rec.set(org.id, { on: Boolean(org.recordLocal), target: "local" });
      return ok({ ok: true });
    }
    if (route === "PUT recording") {
      if (typeof body.on !== "boolean") return fail(400, "bad_request");
      const change: { on: boolean; target?: RecordTarget; days?: number; devuzAt?: string } = { on: body.on };
      if (body.target !== undefined) {
        if (!isRecordTarget(body.target)) return fail(400, "bad_request");
        if (body.target !== "local" && !cloud) return fail(400, "bad_request");
        const provider = providerOf(body.target);
        if (provider) {
          const link = await rec.link!(org.id);
          if (link?.provider !== provider) return fail(409, "storage_not_linked");
        }
        if (body.target === "devuz") {
          if (!(rec.devuzReady && (await rec.devuzReady()))) return fail(409, "storage_devuz_off");
          // Хранение у DevUz — обработка по поручению: без согласия руководителя не включаем.
          if (!org.recordDevuzAt && body.accept_devuz !== true) return fail(409, "storage_terms");
          if (!org.recordDevuzAt) change.devuzAt = now.toISOString();
        }
        change.target = body.target;
      }
      if (body.days !== undefined) {
        const days = recordDaysOf(body.days);
        if (!days) return fail(400, "bad_request");
        change.days = days;
      }
      if (!(await rec.set(org.id, change))) return fail(502, "save_failed");
      Object.assign(org, { recordLocal: change.on, ...(change.target ? { recordTarget: change.target } : {}), ...(change.days ? { recordDays: change.days } : {}), ...(change.devuzAt ? { recordDevuzAt: change.devuzAt } : {}) });
      return ok(await state());
    }
    return fail(404, "not_found");
  }

  // Записи в хранилище DevUz: список и временная ссылка послушать (кабинет).
  if (head === "recordings") {
    const rec = store.recording!;
    if (route === "GET recordings") {
      const days = Math.min(365, Math.max(1, Number(req.query.get("days")) || 30));
      return ok({ recordings: (await rec.list!(org.id, new Date(now.getTime() - days * 86400_000))).map((r) => ({ id: r.id, call_id: r.callId, operator: r.operator, name: r.name, kind: r.kind, size: r.size, created_at: r.createdAt, delete_after: r.deleteAfter })) });
    }
    if (route === "GET recordings/:id" && UUID.test(id)) {
      if (!store.limit(`rec-link:${org.id}`, 120)) return fail(429, "rate");
      const url = rec.fileLink ? await rec.fileLink(org.id, id) : null;
      return url ? ok({ url }) : fail(404, "not_found");
    }
    return fail(404, "not_found");
  }

  if (route === "GET account") {
    const acc = await store.account!.get(org.id);
    return acc
      ? ok({ account: { login: acc.login, company: acc.company, party: acc.party, inn: acc.inn, phone: acc.phone, owner_name: acc.ownerName, key_hint: acc.keyHint, via, role } })
      : fail(404, "not_found");
  }

  // Почта и пароль: первый раз — без старого пароля, дальше — только с ним.
  if (route === "PUT account") {
    let body: Record<string, unknown>;
    try {
      body = ((await req.json()) ?? {}) as Record<string, unknown>;
    } catch {
      return fail(400, "bad_json");
    }
    if (!store.limit(`account:${org.id}`, 10)) return fail(429, "rate");
    const login = body.login === undefined || body.login === "" ? undefined : normLogin(body.login);
    if (login === "") return fail(400, "bad_login");
    const password = typeof body.password === "string" && body.password ? body.password : undefined;
    const target = login ?? org.login ?? "";
    if (password) {
      const weak = passwordProblem(password, target);
      if (weak) return fail(400, "weak_password", { problem: weak });
    }
    if (!org.login) {
      if (!login || !password) return fail(400, "bad_login");
    } else if (!(await store.account!.checkPassword(org.id, String(body.current_password ?? "")))) {
      return fail(403, "wrong_password");
    }
    const done = await store.account!.setCredentials(org.id, { login, password });
    if (done === "taken") return fail(409, "login_taken");
    if (done === "failed") return fail(502, "save_failed");
    return ok({ ok: true, login: login ?? org.login });
  }

  if (route === "POST key") {
    if (!store.limit(`key:${org.id}`, 5)) return fail(429, "rate");
    const fresh = await store.account!.rotateKey(org.id);
    return fresh ? ok({ key: fresh, key_hint: fresh.slice(-4) }, 201) : fail(502, "save_failed");
  }

  if (route === "GET payments") {
    return ok({
      payments: (await store.account!.payments(org.id)).map((p) => ({
        id: p.id,
        created_at: p.createdAt,
        plan: p.plan,
        operators: p.operators,
        months: p.months,
        amount_rub: p.amountRub,
        status: p.status,
        paid_until: p.paidUntil,
        pack_minutes: p.packMinutes ?? null,
        method: p.invoice ? "invoice" : "sbp",
        invoice_number: p.invoice?.number ?? null,
        invoice_url: p.invoice?.invoiceUrl ?? null,
        act_url: p.invoice?.actUrl ?? null,
      })),
    });
  }

  if (route === "GET scripts") return ok({ scripts: (await store.scripts(org.id)).map(scriptOut) });

  // Пример сценария: с него начинает колл-центр, у которого своего ещё нет.
  if (route === "GET scripts/:id" && id === "example") return ok({ script: EXAMPLE_SCRIPT, form: formFromScript(EXAMPLE_SCRIPT) });

  // Готовые сценарии ниш: список для выбора и сам сценарий, чтобы начать с него и поправить под себя.
  if (route === "GET templates") {
    return ok({
      groups: NICHE_GROUPS,
      templates: NICHES.map((n) => ({ key: n.key, name: n.name, group: n.group, call: n.call, why: n.why })),
    });
  }
  if (route === "GET templates/:id") {
    const niche = nicheByKey(id);
    if (!niche) return fail(404, "not_found");
    const script = { ...nicheScript(niche), mode: "auto" as const, niche: niche.key };
    return ok({ template: { key: niche.key, name: niche.name, group: niche.group, call: niche.call, why: niche.why, facts: niche.facts }, script, form: formFromScript(script) });
  }

  // Прочитать сайт компании: факты для суфлёра. Не сохраняет — руководитель правит их и сохраняет сценарий.
  if (route === "POST scripts/:id" && id === "site") {
    if (!store.siteFacts) return fail(404, "not_found");
    let body: Record<string, unknown>;
    try {
      body = ((await req.json()) ?? {}) as Record<string, unknown>;
    } catch {
      return fail(400, "bad_json");
    }
    const url = siteOf(body.url);
    if (!url) return fail(400, "bad_url");
    if (!store.limit(`site:${org.id}`, SITE_READS, SITE_READS_WINDOW_MS)) return fail(429, "rate");
    const read = await store.siteFacts(url);
    if ("error" in read && read.error === "ai_region") return fail(403, "ai_region");
    if ("error" in read) return fail(read.error === "site_empty" ? 422 : 502, read.error);
    return ok({ site: read.site, about: read.about });
  }

  // Сценарий из файла (Word, Excel, PDF, текст): тело запроса — сам файл, имя — `?name=`. Не сохраняет.
  if (route === "POST scripts/:id" && id === "import") {
    if (!store.importScript) return fail(404, "not_found");
    const name = (req.query.get("name") ?? "").slice(0, 200);
    const bytes = await req.bytes();
    const kind = fileKind(bytes, name);
    if (kind === "too_big") return fail(413, "too_big");
    if (kind === "file_empty") return fail(422, "file_empty");
    if (kind === "file_old" || kind === "file_kind") return fail(415, kind);
    if (!store.limit(`import:${org.id}`, IMPORT_READS, IMPORT_READS_WINDOW_MS)) return fail(429, "rate");
    const read = await store.importScript(bytes, kind, name);
    if ("error" in read && read.error === "ai_region") return fail(403, "ai_region");
    if ("error" in read) return fail(read.error === "import_down" ? 502 : 422, read.error);
    return ok({ form: read.form, found: read.found, dropped: read.dropped });
  }

  if (route === "PUT scripts" || route === "PUT scripts/:id") {
    if (id && !UUID.test(id)) return fail(404, "not_found");
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return fail(400, "bad_json");
    }
    const name = text(body?.name, 120) || "Сценарий";
    // Сценарий — готовой структурой или простыми текстовыми полями, как в панели (`form`).
    const form = body?.form && typeof body.form === "object" ? (body.form as Partial<ScriptForm>) : null;
    let script = form ? scriptFromForm(form) : cleanScript(body?.script);
    // Форма без полей сайта (расширение их не показывает) не стирает факты о компании.
    if (id && form && (form.site === undefined || form.about === undefined)) {
      const before = (await store.scripts(org.id)).find((s) => s.id === id)?.script;
      if (before) {
        script = {
          ...script,
          ...(form.site === undefined && before.site ? { site: before.site } : {}),
          ...(form.about === undefined && before.about?.length ? { about: before.about } : {}),
        };
      }
    }
    const problems = scriptProblems(script, nicheKnown);
    if (problems.length) return fail(400, "script", { problems });
    if (!id && (await store.scripts(org.id)).length >= scriptsLimitOf(org)) return fail(402, "scripts_limit", { limit: scriptsLimitOf(org) });
    const saved = await store.saveScript(org.id, id ?? null, name, script);
    return saved ? ok({ script: scriptOut(saved) }) : fail(id ? 404 : 502, id ? "not_found" : "save_failed");
  }

  if (route === "DELETE scripts/:id") {
    if (!UUID.test(id)) return fail(404, "not_found");
    return (await store.deleteScript(org.id, id)) ? ok({ ok: true }) : fail(404, "not_found");
  }

  if (route === "GET calls") {
    const sinceRaw = req.query.get("since");
    const since = sinceRaw && !Number.isNaN(Date.parse(sinceRaw)) ? new Date(sinceRaw) : null;
    const limit = Math.min(200, Math.max(1, Number.parseInt(req.query.get("limit") ?? "50", 10) || 50));
    const first = await trialSummaryOwner(store, org);
    return ok({ calls: (await store.calls(org.id, since, limit)).map((c) => callOut(shownCall(c, first))) });
  }

  // Оплата тарифа из кабинета. Работает и без доступа: оплатить нужно как раз тогда.
  if (route === "GET billing") {
    const box = await boxOf();
    return ok({
      on: !!store.billing?.on,
      box,
      plan: org.plan,
      operators: org.operators,
      paid_until: org.paidUntil,
      tariffs: CALLHELPER_TARIFFS.map((t) => ({ key: t.key, name: t.name, rub: boxSeatRub(t.rub, box), minutes: t.minutes })),
      months: box === "eligible" ? [1] : PAY_MONTHS,
      packs: store.billing?.pack ? CALLHELPER_PACKS.map((p) => ({ key: p.key, minutes: p.minutes, rub: p.rub })) : [],
      packs_allowed: packAllowed(org, now.getTime()),
      // Компания платит через поддержку, физлицо — само (владелец, 22.12.2026).
      party: org.party ?? "person",
      methods: org.party === "company" ? [] : PAY_METHODS,
    });
  }

  if (route === "POST billing") {
    if (!store.billing?.on) return fail(503, "pay_off");
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return fail(400, "bad_json");
    }
    // Форма передаёт показанную сумму только для сверки. Право на скидку
    // определяет сервер заново, даже если запрос содержит собственное поле box.
    async function checkPrice(ask: InvoiceAsk) {
      const status = await boxOf();
      if (status === "unavailable") return fail(503, "price_unavailable");
      if (status === "eligible") {
        if (ask.months !== 1) return fail(409, "box_monthly");
        ask.box = true;
      }
      const expected = (body as Record<string, unknown>).expected_rub;
      if (expected !== undefined && expected !== invoiceRub(ask)) return fail(409, "price_changed");
      return null;
    }
    // Счёт компании выставляет поддержка (issueBankInvoice): договор, счёт и акт — с человеком.
    if (org.party === "company") return fail(409, "company_support");
    const method = payMethodOf((body as Record<string, unknown> | null)?.method);
    const pack = parsePackAsk(body);
    if (pack) {
      if (!store.billing.pack) return fail(503, "pay_off");
      if (!packAllowed(org, now.getTime())) return fail(409, "need_tariff");
      if (!store.limit(`pay:${org.id}`, 10)) return fail(429, "rate");
      const made = await store.billing.pack(org, pack, method, now);
      if ("error" in made) return fail(made.error === "pay_off" ? 503 : made.error === "need_tariff" ? 409 : 502, made.error);
      return ok({ payment: { id: made.id, url: made.url, amount_rub: pack.rub } }, 201);
    }
    const ask = parseInvoiceAsk(body);
    if (!ask) return fail(400, "bad_request");
    // WOW продлевается через поддержку: оплата «Старта» или «Рабочего» сняла бы его.
    if (org.plan === "wow") return fail(409, "wow_support");
    if (!store.limit(`pay:${org.id}`, 10)) return fail(429, "rate");
    const problem = await checkPrice(ask);
    if (problem) return problem;
    const made = await store.billing.invoice(org, ask, method, now);
    if ("error" in made) return fail(made.error === "pay_off" ? 503 : made.error === "box_invoiced" ? 409 : 502, made.error);
    return ok({ payment: { id: made.id, url: made.url, amount_rub: made.amountRub } }, 201);
  }

  if (route === "GET billing/:id") {
    if (!UUID.test(id) || !store.billing) return fail(404, "not_found");
    const pay = await store.billing.payment(org.id, id, now);
    return pay ? ok({ payment: { id: pay.id, status: pay.status, amount_rub: pay.amountRub, paid_until: pay.paidUntil } }) : fail(404, "not_found");
  }

  if (route === "POST calls") {
    if (req.regionOpen && !(await req.regionOpen())) return fail(403, "region_closed");
    const { gate } = await balanceOf();
    if (!gate.ok) return fail(402, gate.reason);
    if (await sharedBlocked()) return fail(403, "use_operator_key");
    let body: Record<string, unknown> = {};
    try {
      body = ((await req.json()) ?? {}) as Record<string, unknown>;
    } catch {
      return fail(400, "bad_json");
    }
    const scriptId = typeof body.script_id === "string" && UUID.test(body.script_id) ? body.script_id : null;
    // Номер звонка в АТС колл-центра: по нему итог находят рядом с записью разговора.
    const externalId = externalIdOf(body.external_id);
    if (externalId === null) return fail(400, "bad_external_id", { max: EXTERNAL_ID_MAX });
    if ((await store.activeCalls(org.id, now)) >= seatsOf(org)) return fail(409, "seats", { seats: seatsOf(org) });
    if (org.plan === "trial" && !org.trialStartedAt) await store.startTrial(org.id, now);
    const call = await store.createCall(
      org.id,
      {
        scriptId,
        operator: operator ? operator.name : text(body.operator, 120),
        operatorId: operator?.id ?? null,
        externalId,
        source: text(body.source, 40) || "api",
      },
      now,
    );
    return call ? ok({ call: callOut(call), limits: { call_seconds: callSecondsLimit(org) } }, 201) : fail(502, "save_failed");
  }

  if (head === "calls" && id && UUID.test(id)) {
    const call = await store.call(org.id, id);
    if (!call) return fail(404, "not_found");
    // Слова клиента и ответ сценария по ходу речи: второй поток рядом с `live`.
    if (route === "GET calls/:id/events") {
      if (call.endedAt) return fail(409, "ended");
      const stream = listenCall(call.id, Date.parse(call.startedAt) + (callSecondsLimit(org) + 60) * 1000);
      return stream ? { status: 200, body: null, stream } : fail(429, "rate");
    }
    if (route === "GET calls/:id") return ok({ call: callOut(shownCall(call, await trialSummaryOwner(store, org))) });

    const live = req.method === "POST" && (action === "stt" || action === "hint" || action === "live");
    if (live) {
      if (call.endedAt) return fail(409, "ended");
      const { gate } = await balanceOf();
      if (!gate.ok) return fail(402, gate.reason);
      if (now.getTime() - Date.parse(call.startedAt) > callSecondsLimit(org) * 1000) return fail(402, "call_limit", { seconds: callSecondsLimit(org) });
    }

    if (route === "POST calls/:id/stt") {
      if (!store.limit(`stt:${org.id}`, 240 * seatsOf(org))) return fail(429, "rate");
      const who = req.query.get("who") === "operator" ? "operator" : "client";
      const pcm = await req.bytes();
      if (pcm.byteLength > AUDIO_MAX_BYTES) return fail(413, "too_big", { max_bytes: AUDIO_MAX_BYTES });
      if (pcm.byteLength < AUDIO_MIN_BYTES || pcm.byteLength % 2) return fail(400, "audio");
      await store.tick(org.id, call.id, now);
      const heard = await store.recognize(pcm);
      if ("error" in heard) return fail(503, heard.error);
      return ok({ who, text: heard.text });
    }

    if (route === "POST calls/:id/live") {
      if (!store.live || !store.suggestStream) return fail(404, "not_found");
      if (!req.stream) return fail(400, "audio");
      if (!store.limit(`stt:${org.id}`, 240 * seatsOf(org))) return fail(429, "rate");
      const who = req.query.get("who") === "operator" ? "operator" : "client";
      const script = who === "client" ? await scriptFor(store, org.id, call.scriptId) : null;
      const partial: LivePartial = { text: "", at: 0 };
      // Номер реплики у расширения: по нему события (`calls/{id}/events`) встают к своей реплике.
      const turn = /^[\w-]{1,40}$/.test(req.query.get("turn") ?? "") ? req.query.get("turn") : null;
      const early: EarlyLines = { lines: null };
      const answer = turn && script ? earlyAnswer(script, early) : null;
      // Замер скорости: синтетика сравнивает варианты на одних и тех же звонках.
      const tune = tuneOf(req.query.get("ai"));
      const eou = req.query.has("eou") ? req.query.get("eou") === "1" : EOU_DEFAULT;
      const stt = await store.live({
        eou,
        ...((req.query.has("keep") ? req.query.get("keep") === "1" : KEEP_DEFAULT) && eou ? { keep: call.id } : {}),
        onPartial: (text, fixed) => {
          if (turn && callHeard(call.id) && text !== partial.text) {
            tellCall(call.id, { turn, who, words: text });
            const got = answer?.(text);
            if (got) tellCall(call.id, { turn, ...got });
          }
          partial.text = text;
          partial.at = Date.now();
          partial.fixed = fixed;
        },
      });
      if ("error" in stt) return fail(503, stt.error);
      await store.tick(org.id, call.id, now);
      const hintAllowed = () => store.limit(`hint:${org.id}`, 60 * seatsOf(org));
      return { status: 200, body: null, stream: liveTurn(req.stream(), stt, who, script, (s, l) => store.suggestStream!(s, l, org, tune), hintAllowed, partial, eou, early) };
    }

    if (route === "POST calls/:id/hint") {
      let body: Record<string, unknown>;
      try {
        body = (await req.json()) as Record<string, unknown>;
      } catch {
        return fail(400, "bad_json");
      }
      // `fast` — ответ сценария без модели: расширение показывает его сразу и
      // следом спрашивает фразу модели. Свой счёт частоты, минуты не трогает.
      const fast = body?.fast === true;
      if (!store.limit(`${fast ? "hint-fast" : "hint"}:${org.id}`, 60 * seatsOf(org))) return fail(429, "rate");
      const script = await scriptFor(store, org.id, call.scriptId);
      if (fast) return ok(quickSuggest(script, cleanLines(body?.lines)));
      await store.tick(org.id, call.id, now);
      return ok(await store.suggest(script, cleanLines(body?.lines), org));
    }

    if (route === "POST calls/:id/end") {
      if (call.endedAt) return ok({ call: callOut(shownCall(call, await trialSummaryOwner(store, org))) });
      let body: Record<string, unknown> = {};
      try {
        body = ((await req.json()) ?? {}) as Record<string, unknown>;
      } catch {
        body = {};
      }
      const outcome = outcomeOf(body.outcome);
      if (outcome === null) return fail(400, "bad_outcome", { allowed: CALL_OUTCOMES });
      const seconds = Math.min((now.getTime() - Date.parse(call.startedAt)) / 1000, callSecondsLimit(org));
      const script = await scriptFor(store, org.id, call.scriptId);
      const lines = cleanLines(body.lines, 400);
      const summary: CallSummary = { ...callSummary(script, lines, seconds), ...(outcome ? { outcome } : {}) };
      await store.endCall(org.id, call.id, summary, now);
      store.liveEnd?.(call.id);
      tellCall(call.id, { end: true });
      // Обучение: только ответы оператора на возражения, без слов клиента. Сбой здесь звонок не роняет.
      if (store.learn && !org.learnOff) {
        const booked = bookedOf(summary) === true;
        await store.learn.save(org.id, call.id, { operator: call.operator, niche: script.niche ?? null, booked }, repliesOf(script, lines)).catch(() => {});
      }
      // Текст разговора целиком — в архив обучения на Google Диске. Ответ звонку запись не ждёт.
      if (store.train && !org.learnOff) {
        void store.train.text({ orgId: org.id, callId: call.id, niche: script.niche ?? null, startedAt: call.startedAt }, lines, summary, now).catch(() => false);
      }
      const ended: StoredCall = { ...call, endedAt: now.toISOString(), seconds: summary.seconds, summary };
      const shown = shownCall(ended, await trialSummaryOwner(store, org));
      // Итог — в CRM колл-центра, если адрес задан. Ответ звонку отправку не ждёт.
      if (store.crm) {
        const event = crmEvent({ id: ended.id, externalId: ended.externalId, operator: ended.operator, startedAt: ended.startedAt, seconds: ended.seconds, summary, locked: Boolean(shown.summaryLocked) });
        void store.crm.send(org.id, event).catch(() => null);
      }
      return ok({ call: callOut(shown) });
    }

    // Звук звонка в архив обучения: расширение просит одноразовую ссылку Google и кладёт файл само.
    if (route === "POST calls/:id/train" || route === "POST calls/:id/train-done") {
      if (!store.train || org.learnOff) return fail(404, "not_found");
      let body: Record<string, unknown> = {};
      try {
        body = ((await req.json()) ?? {}) as Record<string, unknown>;
      } catch {
        return fail(400, "bad_json");
      }
      if (!store.limit(`train:${org.id}`, 60 * seatsOf(org))) return fail(429, "rate");
      if (action === "train-done") {
        const fileId = typeof body.id === "string" && UUID.test(body.id) ? body.id : null;
        if (!fileId) return fail(400, "bad_file");
        const secs = typeof body.seconds === "number" && Number.isFinite(body.seconds) && body.seconds >= 0 ? Math.round(body.seconds) : call.seconds || null;
        return (await store.train.uploaded(org.id, fileId, secs)) ? ok({ ok: true }) : fail(409, "not_uploaded");
      }
      if (!trainUploadOpen(call, now)) return fail(409, "too_late");
      const size = trainSizeOf(body.size);
      if (!size) return fail(400, "bad_file", { max_bytes: TRAIN_AUDIO_MAX });
      const script = await scriptFor(store, org.id, call.scriptId);
      const target = await store.train.upload({ orgId: org.id, callId: call.id, niche: script.niche ?? null, startedAt: call.startedAt }, size, extOriginOf(body.origin), now).catch(() => null);
      if (!target) return fail(502, "storage_failed");
      return target === "done" ? ok({ done: true }) : ok({ url: target.url, id: target.id });
    }

    // Итог оператора после звонка: смена закрыла звонок сама или кнопку не успели нажать.
    if (route === "POST calls/:id/outcome") {
      if (!call.endedAt || !call.summary) return fail(409, "not_ended");
      let body: Record<string, unknown> = {};
      try {
        body = ((await req.json()) ?? {}) as Record<string, unknown>;
      } catch {
        body = {};
      }
      const outcome = outcomeOf(body.outcome);
      if (!outcome) return fail(400, "bad_outcome", { allowed: CALL_OUTCOMES });
      const summary: CallSummary = { ...call.summary, outcome };
      if (store.setSummary) await store.setSummary(org.id, call.id, summary);
      return ok({ call: callOut(shownCall({ ...call, summary }, await trialSummaryOwner(store, org))) });
    }
  }

  return fail(404, "not_found");
}
