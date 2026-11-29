import { hasWord } from "@/lib/callhelper/engine";
import { LIMITS } from "@/lib/callhelper/script";
import type { NicheTemplate } from "@/lib/callhelper/niches/types";
import { aiMarkers } from "@/lib/proto/plain-text";

const DASH = /[—–]|\s-\s|&mdash;/;
const SLOT = /\{([^}]*)\}/g;

/** Что не так с шаблоном ниши. Пустой список — шаблон можно выкатывать. */
export function nicheProblems(t: NicheTemplate): string[] {
  const out: string[] = [];
  const at = (where: string, text: string, max: number) => {
    if (!text.trim()) out.push(`${where}: пусто`);
    if (text.length > max) out.push(`${where}: длиннее ${max} (${text.length})`);
    if (/\d/.test(text)) out.push(`${where}: цифры («${text.match(/\S*\d\S*/)?.[0]}»)`);
    if (DASH.test(text)) out.push(`${where}: тире`);
    const ai = aiMarkers(text);
    if (ai.length) out.push(`${where}: штамп ${ai.join(", ")}`);
    for (const m of text.matchAll(SLOT)) if (m[1] !== "company" && m[1] !== "name") out.push(`${where}: подстановка {${m[1]}}`);
    if (/[a-z]{3,}/i.test(text.replace(SLOT, ""))) out.push(`${where}: латиница`);
  };
  const words = (where: string, list: string[]) => {
    if (!list.length) out.push(`${where}: нет слов`);
    if (list.length > LIMITS.words) out.push(`${where}: больше ${LIMITS.words} слов`);
    for (const w of list) {
      if (w !== w.toLowerCase().trim() || w.length < 2 || w.length > LIMITS.word) out.push(`${where}: слово «${w}»`);
    }
    if (new Set(list).size !== list.length) out.push(`${where}: повтор слова`);
  };

  if (!/^[a-z][a-z0-9_]*$/.test(t.key)) out.push("key");
  at("product", t.product, LIMITS.text);
  at("goal", t.goal, LIMITS.text);
  at("why", t.why, 200);
  if (t.stages.length < 5 || t.stages.length > 9) out.push(`этапов ${t.stages.length}, нужно 5-9`);
  if (!t.stages[0]?.say.includes("{name}") || !t.stages[0]?.say.includes("{company}")) out.push("первый этап без {name} и {company}");
  if (!/записыва/.test(t.stages[0]?.say ?? "")) out.push("первый этап не предупреждает о записи");
  for (const s of t.stages) {
    at(`этап «${s.name}»`, s.say, LIMITS.text);
    words(`этап «${s.name}»`, s.words);
    if (!s.words.some((w) => hasWord(s.say.replace(SLOT, ""), w))) out.push(`этап «${s.name}»: ни одного слова этапа нет в его фразе`);
  }
  if (t.objections.length < 10 || t.objections.length > LIMITS.objections) out.push(`возражений ${t.objections.length}, нужно 10-${LIMITS.objections}`);
  const names = new Set<string>();
  for (const o of t.objections) {
    if (names.has(o.name)) out.push(`возражение «${o.name}» дважды`);
    names.add(o.name);
    at(`возражение «${o.name}»`, o.answer, LIMITS.answer);
    words(`возражение «${o.name}»`, o.words);
    if (o.answer.length < 120) out.push(`возражение «${o.name}»: ответ короче 120 знаков`);
    if (!o.answer.includes("?")) out.push(`возражение «${o.name}»: ответ не ведёт к шагу вопросом`);
  }
  if (!t.must.some((m) => /записыва/.test(m))) out.push("must без «разговор записывается»");
  if (t.must.length > LIMITS.must) out.push("must: много");
  if (t.banned.length < 4 || t.banned.length > LIMITS.banned) out.push("banned: нужно 4-40");
  for (const b of t.banned) if (b !== b.toLowerCase() || b.length < 2 || b.length > LIMITS.word) out.push(`banned «${b}»`);
  if (t.facts.length < 6 || t.facts.length > 12) out.push(`фактов ${t.facts.length}, нужно 6-12`);
  t.facts.forEach((f, i) => at(`факт ${i + 1}`, f, 240));
  // Запрещённое не должно звучать в самом шаблоне: оператор прочтёт его и нарушит.
  const spoken = [...t.stages.map((s) => s.say), ...t.objections.map((o) => o.answer)].join("\n");
  for (const b of t.banned) if (hasWord(spoken, b)) out.push(`запрещённое «${b}» есть в тексте шаблона`);
  return out;
}
