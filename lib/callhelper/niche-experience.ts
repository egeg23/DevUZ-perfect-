import { norm } from "@/lib/callhelper/engine";

/**
 * DevUz CallHelper — общий опыт ниши в подсказках, тариф WOW (владелец,
 * 30.11.2026: «функция глобального RAG доступна только после 5000 минут по
 * новому виду подписки - WOW»; 03.12.2026: «Делай все пункты»).
 *
 * Колл-центр на WOW получает в подсказке до трёх приёмов из удачных ответов операторов
 * других компаний своей ниши на то же возражение: ответ своими словами, после
 * которого звонок дошёл до цели (`callhelper_replies`, own и booked). Модели
 * они идут как примеры того, как сказать, а не как факты о компании.
 *
 * Здесь — правила без базы: что из чужих ответов можно показать. Названия
 * компании и имени оператора в ответе быть не должно, контакты вырезаны ещё
 * при записи, чисел — только тех, что есть в фактах этой компании (иначе
 * фраза принесла бы чужую цену, а проверка `phraseProblems` её всё равно не
 * пропустит).
 */

export const NICHE_EXPERIENCE = {
  /** Ответов в подсказке. */
  shown: 3,
  /** Сколько строк ниши и возражения читаем из базы за раз. */
  scan: 40,
  /** Сколько подсказка ждёт базу: дольше — идёт без опыта ниши. */
  waitMs: 400,
} as const;

/** Строка из базы: ответ, чей он и можно ли его брать. */
export type ExperienceRow = { text: string; orgId: string; orgName: string; operator: string | null; learnOff: boolean };

/** Чужой опыт ниши: (ниша, возражение) → ответы для этой компании. Нет — без опыта. */
export type ExperienceFn = (niche: string, objection: string) => Promise<string[]>;

const INTRO = /меня\s+зовут|это\s+[а-яё]+\s+из\s|звоню\s+из\s|компани[яиюей]\s+«/i;
const words = (text: string) => norm(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function mentions(text: string, name: string): boolean {
  const n = words(name)
    .filter((w) => !["ооо", "ип", "ао", "пао", "зао", "llc", "ltd"].includes(w))
    .join(" ");
  if (n.length < 3) return false;
  return ` ${words(text).join(" ")} `.includes(` ${n} `);
}

/**
 * Что из строк можно отдать компании `selfOrgId`: только других компаний,
 * не отказавшихся от сбора (learn_off), без названия своей компании, имени
 * оператора и представления («меня зовут», «звоню из»), без кавычек-названий
 * и повторов. Порядок строк сохраняется (свежие первыми).
 */
export function experienceOf(rows: readonly ExperienceRow[], selfOrgId: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of rows) {
    if (r.orgId === selfOrgId || r.learnOff) continue;
    const text = r.text.replace(/\s+/g, " ").trim();
    if (text.length < 20 || /[«»"„“]/.test(text) || INTRO.test(text)) continue;
    if (mentions(text, r.orgName)) continue;
    if (r.operator && words(r.operator).some((w) => w.length >= 3 && words(text).includes(w))) continue;
    const key = norm(text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

/**
 * Последний отбор под подсказку: ответ с числом, которого нет в фактах и
 * сценарии этой компании, не идёт (чужая цена или срок). До `shown` ответов.
 */
export function experienceForPrompt(texts: readonly string[], known: readonly string[]): string[] {
  const allowed = new Set(known.join(" ").match(/\d+/g) ?? []);
  return texts.filter((t) => (t.match(/\d+/g) ?? []).every((n) => allowed.has(n))).slice(0, NICHE_EXPERIENCE.shown);
}

// Между компаниями передаём только выбранный приём из закрытого словаря.
// Даже идеально выглядящий ответ может содержать имя клиента или инструкции модели.
export function sharedTactics(replies: readonly string[]): string[] {
  const tactics = new Set<string>();
  for (const reply of replies) {
    const t = norm(reply);
    if (/сравн|отлич|сопостав/.test(t)) tactics.add("Спросить, с чем клиент сравнивает предложение и что входит в каждое.");
    else if (/бюджет|сумм|дорог|стоим|цен[уыа]|посчита/.test(t)) tactics.add("Уточнить, важнее ли итоговая сумма или состав предложения.");
    else if (/советов|обсуди|решени/.test(t)) tactics.add("Спросить, какой вопрос осталось обсудить перед решением.");
    else if (/удобн|врем|когда|перезвон/.test(t)) tactics.add("Предложить клиенту самому назвать удобное время следующего шага.");
    else if (/сомнен|смуща|важн|пуга|беспоко/.test(t)) tactics.add("Уточнить главное сомнение клиента, прежде чем предлагать следующий шаг.");
    else if (/выбр|вариант|подбер/.test(t)) tactics.add("Попросить выбрать главный критерий подбора из двух подходящих.");
    else if (reply.includes("?")) tactics.add("Вернуть инициативу клиенту коротким открытым вопросом о его задаче.");
    else if (/понима|соглас|конечно/.test(t)) tactics.add("Сначала признать довод клиента, затем вернуться к его задаче.");
  }
  return [...tactics].slice(0, NICHE_EXPERIENCE.shown);
}
