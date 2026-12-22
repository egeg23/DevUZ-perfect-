import { resolveScript, type Resolved } from "@/lib/callhelper/modes";
import type { CallObjection, CallScript } from "@/lib/callhelper/script";

/**
 * DevUz CallHelper — что видно по разговору сразу, без модели.
 *
 * Всё, что можно решить словами, решает код за миллисекунды и бесплатно:
 * какое возражение сказал клиент, какой этап сценария пройден и какой
 * следующий, не сказал ли оператор запрещённое слово, какие обязательные
 * фразы ещё не прозвучали, предупредили ли о записи разговора. Модель
 * (suggest.ts) только дописывает живую следующую фразу поверх этого.
 *
 * Чистые функции: работают и в браузере оператора (подсказка появляется в
 * ту же секунду), и на сервере (то же решение уходит модели как подсказка).
 */

export type CallLine = {
  who: "client" | "operator";
  text: string;
  /**
   * Название возражения, которое ИИ узнал в этой реплике по смыслу. Список
   * слов ловит только дословное: замер 30.11.2026 — 3 из 42 живых формулировок
   * («кусается сумма», «мне надо всё взвесить»). Имя сверяется со сценарием.
   */
  tag?: string;
};

/**
 * Общие возражения — когда в сценарии колл-центра своего ответа нет. Слова —
 * начало слова, ответы — нейтральные, без цен и обещаний: колл-центр почти
 * всегда заменит их своими.
 */
export const BASE_OBJECTIONS: readonly (CallObjection & { key: string })[] = [
  {
    key: "busy",
    name: "Нет времени",
    words: ["нет времени", "некогда", "занят", "на работе", "за рулём", "за рулем", "перезвоните"],
    answer: "Тогда одну минуту, и вы сразу поймёте, нужно ли вам это. Или наберу ровно в то время, которое скажете: сегодня вечером или завтра утром?",
  },
  {
    key: "expensive",
    name: "Дорого",
    words: ["дорого", "дороговато", "денег нет", "нет денег", "не потяну", "дешевле"],
    answer: "Дорого выходит, когда платишь за лишнее. Скажите, что вам нужно точно, а без чего обойдётесь, и сумма станет другой. С чего начнём?",
  },
  {
    // Не возражение, а вопрос: без ответа на него оператор теряется (проверка 30.11.2026).
    key: "price",
    name: "Сколько стоит",
    words: ["сколько стоит", "сколько это стоит", "какая цена", "какая стоимость", "почём", "почем", "сколько будет стоить", "цена вопроса"],
    answer: "Сумма зависит от того, что именно вам нужно. Пара вопросов, и назову точно. Подскажите, что для вас важнее всего?",
  },
  {
    key: "think",
    name: "Подумаю",
    // «Сам перезвоню», «наберу», «попозже» — так кончились 16 звонков из 20 в записях с YouTube (01.12.2026).
    words: ["подумаю", "подумать", "не сейчас", "позже", "попозже", "потом", "перезвоню", "перезвоним", "наберу", "перенаберу", "позвоню", "сам напишу"],
    answer: "Конечно. Чтобы вам потом не объяснять всё заново, давайте я придержу время и запишу ваш номер, а не получится, просто перенесём. Удобнее сегодня вечером или завтра?",
  },
  {
    key: "not_interested",
    name: "Не интересно",
    words: ["не интересно", "неинтересно", "не надо", "не нужно", "не нуждаюсь"],
    answer: "Понял вас. Один вопрос, чтобы больше не беспокоить: это сейчас не актуально или уже решили вопрос в другом месте?",
  },
  {
    key: "have",
    name: "Уже есть",
    words: ["уже есть", "уже работаем", "у нас есть", "уже обращались"],
    answer: "И не меняйте, просто сравните: со вторым предложением на руках и со своими договариваются лучше. Что там устраивает, а что хотелось бы поправить?",
  },
  {
    key: "send",
    name: "Пришлите информацию",
    words: ["пришлите", "скиньте", "на почту", "в ватсап", "в whatsapp", "в телеграм", "напишите"],
    answer: "Конечно, пришлю. Чтобы отправить именно то, что нужно, уточню один момент: что для вас сейчас главное?",
  },
  {
    // «А зачем вам мой номер?» — в записях звонков 02.12.2026 так отказывали оператору, который просил телефон.
    key: "no_phone",
    name: "Зачем мой номер",
    words: ["зачем мой номер", "зачем вам мой", "зачем телефон", "без телефона", "номер не дам", "не буду оставлять", "не оставлю номер"],
    answer: "Понимаю, лишние звонки никому не нужны. Номер нужен только чтобы прислать то, о чём договорились, и предупредить, если что-то поменяется. Продиктуете или удобнее, чтобы я написал вам в мессенджер?",
  },
  {
    key: "who",
    name: "Кто вы, откуда номер",
    words: ["откуда номер", "откуда у вас", "кто вы", "кто это", "что за компания", "вы кто"],
    answer: "Вы оставляли заявку, поэтому звоню. Если неудобно, скажите, и я больше не побеспокою.",
  },
  {
    key: "boss",
    name: "Посоветуюсь",
    words: ["посоветуюсь", "с мужем", "с женой", "с руководител", "с директор", "не я решаю"],
    answer: "Конечно. Давайте договоримся, когда перезвонить, чтобы вы уже успели обсудить. Завтра в это же время удобно?",
  },
];

/** Нижний регистр, ё как е, лишние пробелы — чтобы «Дорого!» и «дорого» были одним словом. */
export function norm(text: string): string {
  return String(text ?? "").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
}

/** Слова-вставки, которые не меняют смысл фразы. */
const FILLERS = "это|вообще|же|там|ну|все|примерно|хоть|у вас|вам|мне|бы|то|уже|просто";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Слово или фраза сценария стоит в тексте с начала слова: «дорог» ловит «дорого», но не «недорого». */
export function hasWord(text: string, word: string): boolean {
  const w = norm(word);
  if (w.length < 2) return false;
  // Между словами фразы человек вставляет «это», «вообще», «же»: «сколько это вообще стоит» — тот же вопрос, что «сколько стоит».
  const body = w.split(" ").map(escape).join(`(?:\\s+(?:${FILLERS}))*\\s+`);
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${body}`, "u").test(norm(text).replace(/[,.!?;:]+/g, " ").replace(/\s+/g, " "));
}

/** `weak` — узнано только по общему слову (VAGUE): последнее слово за ИИ. */
export type FoundObjection = { name: string; answer: string; from: "script" | "base"; weak?: true };

/**
 * Слова, которые клиент говорит и без возражения: «не хочу потом ходить с
 * кукольным лицом» — не «Подумаю», «боюсь, что из жилья выселят» — не «Стыдно,
 * боюсь». Прогон по 30 нишам 22.12.2026: слова узнали 29 возражений, 8 неверно,
 * почти все по таким словам; ИИ по смыслу ошибся в 5 из 61. Поэтому одно общее
 * слово само не решает: сначала точные слова других возражений, потом ИИ, и
 * только если он не ответил (или фраз ИИ в стране нет) — оно.
 */
const VAGUE = new Set(["потом", "позже", "попозже", "боюсь", "страшно", "рано", "поздно", "долго", "далеко", "работаю", "работа", "отпуск", "случайно", "заметно", "маленький", "возраст", "весной", "муж", "жена", "с мужем", "с женой", "с братом", "с сестрой", "на работе увидят"]);
/** Как слова возражения нашлись в тексте: точно, только общим словом или никак. */
function matched(text: string, words: readonly string[]): "strong" | "weak" | null {
  const hit = words.filter((w) => hasWord(text, w));
  return !hit.length ? null : hit.some((w) => !VAGUE.has(norm(w))) ? "strong" : "weak";
}

const STOP_CALLS: FoundObjection = {
  name: "Просьба не звонить",
  from: "base",
  answer: "Извините за беспокойство. Завершаю звонок. Хорошего дня.",
};

/** Явный отказ от звонков важнее отработки возражений, в том числе в ручном сценарии. */
export function asksToStopCalls(text: string): boolean {
  const t = plain(text);
  if (/(?:^| )(?:удалите|уберите|исключите|вычеркните) (?:пожалуйста )?(?:(?:мой |этот )?номер|меня из (?:вашей )?(?:базы|списка))(?: |$)/u.test(t)) return true;
  if (/(?:^| )(?:больше (?:мне )?не (?:звоните|звонить|перезванивайте|беспокойте)|не (?:звоните|беспокойте) (?:мне |меня )?больше|(?:хватит|прекратите) (?:мне )?(?:звонить|названивать))(?: |$)/u.test(t)) return true;
  // «Почему вы мне не звоните?» и «не звоните сейчас, перезвоните завтра» не означают отказ.
  return /^(?:(?:пожалуйста|прошу|вас|мне|сюда) )*не (?:звоните|звонить|перезванивайте|беспокойте)(?: (?:мне|меня|сюда|пожалуйста|никогда|спасибо))*$/u.test(t);
}

/**
 * Возражение в словах клиента: сначала свои возражения колл-центра (в
 * «Автоматическом» за ними — возражения ниши), потом общие. В «Ручном» общих
 * нет (`base = false`): только то, что написал колл-центр.
 */
export function objectionIn(text: string, script: CallScript, base = true): FoundObjection | null {
  if (asksToStopCalls(text)) return STOP_CALLS;
  let weak: FoundObjection | null = null;
  for (const o of script.objections) {
    const how = matched(text, o.words);
    if (how === "strong") return { name: o.name, answer: o.answer, from: "script" };
    if (how) weak ??= { name: o.name, answer: o.answer, from: "script", weak: true };
  }
  if (!base) return weak;
  for (const o of BASE_OBJECTIONS) {
    const how = matched(text, o.words);
    if (!how || (how === "weak" && weak)) continue;
    // Колл-центр завёл возражение с тем же названием, но другими словами: ответ — его.
    // Своё возражение с тем же названием или с теми же словами главнее общего: «почём» у ниши — её «Сколько стоит, скажите по телефону».
    const shared = new Set(o.words.map(norm));
    const own = script.objections.find((s) => norm(s.name) === norm(o.name)) ?? script.objections.find((s) => s.words.some((w) => shared.has(norm(w))));
    const found: FoundObjection = own ? { name: own.name, answer: own.answer, from: "script" } : { name: o.name, answer: o.answer, from: "base" };
    if (how === "strong") return found;
    weak = { ...found, weak: true };
  }
  return weak;
}

/** Возражение по названию: своё, ниши или общее. Нет такого — null. */
export function objectionByName(name: string | undefined, script: CallScript, base = true): FoundObjection | null {
  const want = norm(name ?? "");
  if (!want) return null;
  const own = script.objections.find((o) => norm(o.name) === want);
  if (own) return { name: own.name, answer: own.answer, from: "script" };
  const common = base ? BASE_OBJECTIONS.find((o) => norm(o.name) === want) : undefined;
  return common ? { name: common.name, answer: common.answer, from: "base" } : null;
}

/** Возражение реплики: по точным словам сценария, потом по метке ИИ, потом по общему слову. */
export function objectionOfLine(line: CallLine, script: CallScript, base = true): FoundObjection | null {
  const found = objectionIn(line.text, script, base);
  return found && !found.weak ? found : (objectionByName(line.tag, script, base) ?? found);
}

/**
 * Предупредили ли о записи: без этого звонок в России записывать нельзя (152-ФЗ).
 * Тестовый прогон 07.12.2026: ни в одном из 18 звонков предупреждение не
 * засчиталось, хотя этап «Приветствие и запись» проходили. Люди говорят «звонок
 * может быть записан», «разговор будет записываться», «запись звонка». Просто
 * «записываю» и «вы записаны» — это запись к врачу, не предупреждение.
 */
const RECORD_RE =
  /(?:^|[^\p{L}])(?:записывается|записываются|записываться|ведется запись|идет запись|запись (?:разговора|звонка|беседы)|(?:разговор|звонок|беседа|беседу|разговоры|звонки)(?:\s+\p{L}+){0,3}\s+(?:записывается|записываются|записываться|записан|записана|записано|записаны|запишется)|(?:записываем|записывается|записываются)(?:\s+\p{L}+){0,2}\s+(?:разговор|звонок|беседу|звонки|разговоры))/u;

/** Текст без знаков препинания: распознавание речи ставит запятые не там, где они стоят в сценарии. */
const plain = (text: string) => norm(text).replace(/[,.!?;:«»"“”()\-–—]+/g, " ").replace(/\s+/g, " ").trim();

/** Оператор предупредил о записи разговора. */
export function saidRecordNotice(operator: string): boolean {
  return RECORD_RE.test(plain(operator));
}

/**
 * Обязательная фраза сказана: слова фразы по порядку, между ними — до двух
 * чужих слов («Белинского, 63» = «на Белинского дом 63», «консультация
 * бесплатная» = «консультация у нас бесплатная»).
 */
export function saidMust(operator: string, must: string): boolean {
  const words = plain(must).split(" ").filter(Boolean);
  if (!words.length) return true;
  const body = words.map(escape).join("(?:\\s+\\S+){0,2}\\s+");
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${body}`, "u").test(plain(operator));
}

export type CallHint = {
  /** На просьбу не звонить — только завершение разговора, без предложения продажи. */
  stopCalls?: true;
  /** Возражение в последней реплике клиента, если она последняя в разговоре. */
  objection: FoundObjection | null;
  /** Запрещённые слова, которые оператор сказал за звонок. */
  banned: string[];
  stages: { name: string; done: boolean; optional?: true }[];
  /** Номер первого непройденного обязательного этапа или null, если пройдены все. */
  current: number | null;
  /** Обязательные фразы, которых ещё не было. */
  missingMust: string[];
  /** Оператор уже говорил, а о записи не предупредил (только если сценарий этого требует). */
  noRecordNotice: boolean;
  /** Сценарий требует предупредить о записи: среди обязательных фраз есть предупреждение. */
  recordRequired: boolean;
  /** Что сказать сейчас: ответ на возражение или фраза текущего этапа. */
  next: string;
};

const stageSay = (script: CallScript, current: number | null): string => (current !== null ? (script.stages[current].say ?? "") : "");

/** Подсказка без возражения, узнанного только по общему слову: пока ИИ не ответил, на экране фраза этапа. */
export const withoutWeak = (hint: CallHint, script: CallScript): CallHint =>
  hint.objection?.weak ? { ...hint, objection: null, next: stageSay(script, hint.current) } : hint;

/** Подсказка по сценарию колл-центра: режим и ниша разбираются здесь (modes.ts). */
export function analyze(script: CallScript, lines: readonly CallLine[]): CallHint {
  return analyzeResolved(resolveScript(script), lines);
}

export function analyzeResolved(resolved: Resolved, lines: readonly CallLine[]): CallHint {
  const { script, base } = resolved;
  const said = lines.filter((l) => l.who === "operator").map((l) => l.text);
  const operator = said.join("\n");
  const last = lines[lines.length - 1];
  const client = lines.findLast((l) => l.who === "client");
  const objection = last?.who === "client" ? objectionOfLine(last, script, base)
    : client && asksToStopCalls(client.text) ? STOP_CALLS : null;

  const stages = script.stages.map((s) => ({ name: s.name, done: s.words.some((w) => hasWord(operator, w)), ...(s.optional ? { optional: true as const } : {}) }));
  const firstOpen = stages.findIndex((s) => !s.done && !s.optional);
  const current = firstOpen === -1 ? null : firstOpen;

  const banned = script.banned.filter((w) => hasWord(operator, w));
  const missingMust = script.must.filter((m) => !saidMust(operator, m));
  // Колл-центр убрал «разговор записывается» из обязательных (звонки не пишет) — не напоминаем
  // (тестовый прогон 07.12.2026: «убрать пункт где нужно сказать о том, что разговор записывается»).
  const recordRequired = script.must.some((m) => saidRecordNotice(m));
  const noRecordNotice = recordRequired && said.length > 0 && !saidRecordNotice(operator);

  const next = objection?.answer ?? stageSay(script, current);
  const hint = { objection, banned, stages, current, missingMust, noRecordNotice, recordRequired, next };
  return objection === STOP_CALLS ? { ...hint, stopCalls: true } : hint;
}
