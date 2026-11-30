import { analyzeResolved, BASE_OBJECTIONS, norm, objectionOfLine, type CallLine } from "@/lib/callhelper/engine";
import { resolveScript } from "@/lib/callhelper/modes";
import { LIMITS, type CallScript } from "@/lib/callhelper/script";
import { maskPersonal } from "@/lib/callhelper/suggest";

/**
 * DevUz CallHelper — обучение на репликах операторов (владелец, 30.11.2026:
 * «сделать систему самообучения на ответов опытных операторов, которые могут
 * отвечать… без подсказок но используя нашу программу… Живое общение вместо
 * банального впариванря скрипта»).
 *
 * В конце звонка расширение присылает разговор текстом, чтобы получить итог.
 * Сам разговор не хранится. Отсюда берётся только одно: что оператор ответил
 * на возражение клиента. Слова клиента не сохраняются, телефоны и почта
 * вырезаются. Рядом лежит, чем кончился звонок, поэтому видно, какие ответы
 * доводят до цели.
 *
 * Всё кодом, без модели. Руководитель видит находки своих операторов в
 * кабинете и одним нажатием ставит ответ в сценарий. Опыт других компаний
 * своей ниши получает только тариф WOW (оферта, раздел 6): здесь его нет.
 */

export const LEARN = {
  /** Реплик с одного звонка. */
  perCall: 12,
  min: 20,
  max: 400,
  /** Ответ похож на ответ сценария сильнее этого — оператор читал с экрана. */
  sameAsScript: 0.5,
  /** Находок на одно возражение в кабинете. */
  shown: 6,
  days: 90,
} as const;

export type LearnedReply = { objection: string; stage: string | null; text: string; own: boolean };

const wordsOf = (text: string): Set<string> => new Set(norm(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4));

/** Доля общих слов (от четырёх букв) у двух текстов: 0 — разные, 1 — одни и те же. */
export function alike(a: string, b: string): number {
  const x = wordsOf(a);
  const y = wordsOf(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both += 1;
  return both / Math.min(x.size, y.size);
}

/** Что оператор ответил на каждое возражение звонка: первое появление возражения, один ответ. */
export function repliesOf(script: CallScript, lines: readonly CallLine[]): LearnedReply[] {
  const resolved = resolveScript(script);
  const out: LearnedReply[] = [];
  for (let i = 0; i < lines.length && out.length < LEARN.perCall; i++) {
    if (lines[i].who !== "client") continue;
    const found = objectionOfLine(lines[i], resolved.script, resolved.base);
    if (!found || out.some((r) => r.objection === found.name)) continue;
    const said: string[] = [];
    for (let j = i + 1; j < lines.length && lines[j].who === "operator"; j++) said.push(lines[j].text);
    const text = maskPersonal(said.join(" ")).replace(/\s+/g, " ").trim().slice(0, LEARN.max);
    if (text.length < LEARN.min) continue;
    const hint = analyzeResolved(resolved, lines.slice(0, i + 1));
    out.push({
      objection: found.name.slice(0, 80),
      stage: hint.current !== null ? resolved.script.stages[hint.current].name.slice(0, 80) : null,
      text,
      own: alike(text, found.answer) < LEARN.sameAsScript,
    });
  }
  return out;
}

export type ReplyRow = { id: string; objection: string; stage: string | null; text: string; own: boolean; booked: boolean; operator: string | null; at: string };

export type Finding = {
  objection: string;
  /** Звонков, где возражение прозвучало и оператор ответил. */
  calls: number;
  /** Из них дошли до цели. */
  booked: number;
  /** Что сейчас отвечает сценарий: видно, с чем сравнивать. */
  scriptAnswer: string | null;
  operators: { name: string; calls: number; booked: number }[];
  /** Ответы своими словами: сначала те, после которых звонок дошёл до цели, потом новые. */
  replies: { id: string; text: string; operator: string | null; booked: boolean; stage: string | null; at: string }[];
};

export function findingsOf(rows: readonly ReplyRow[], script: CallScript | null): Finding[] {
  const resolved = script ? resolveScript(script) : null;
  const byName = new Map<string, ReplyRow[]>();
  for (const r of rows) byName.set(r.objection, [...(byName.get(r.objection) ?? []), r]);
  const out: Finding[] = [];
  for (const [objection, list] of byName) {
    const ops = new Map<string, { calls: number; booked: number }>();
    for (const r of list) {
      const name = r.operator?.trim() || "Без имени";
      const o = ops.get(name) ?? { calls: 0, booked: 0 };
      o.calls += 1;
      if (r.booked) o.booked += 1;
      ops.set(name, o);
    }
    const seen = new Set<string>();
    const replies = list
      .filter((r) => r.own)
      .sort((a, b) => Number(b.booked) - Number(a.booked) || b.at.localeCompare(a.at))
      .filter((r) => {
        const key = norm(r.text);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, LEARN.shown)
      .map((r) => ({ id: r.id, text: r.text, operator: r.operator, booked: r.booked, stage: r.stage, at: r.at }));
    const own = resolved ? resolved.script.objections.find((o) => norm(o.name) === norm(objection)) : undefined;
    out.push({
      objection,
      calls: list.length,
      booked: list.filter((r) => r.booked).length,
      scriptAnswer: own?.answer ?? BASE_OBJECTIONS.find((o) => norm(o.name) === norm(objection))?.answer ?? null,
      operators: [...ops].map(([name, o]) => ({ name, ...o })).sort((a, b) => b.booked - a.booked || b.calls - a.calls),
      replies,
    });
  }
  return out.sort((a, b) => b.calls - a.calls);
}

/**
 * Поставить находку ответом сценария. Слова, по которым узнаём возражение,
 * остаются прежними (сценария, ниши или общие). «Наш скрипт» становится
 * «Автоматическим»: ниша по-прежнему даёт всё остальное, а этот ответ уже свой.
 * null — такого возражения в сценарии больше нет.
 */
export function applyFinding(script: CallScript, objection: string, answer: string): CallScript | null {
  const resolved = resolveScript(script);
  const same = (name: string) => norm(name) === norm(objection);
  const known = resolved.script.objections.find((o) => same(o.name)) ?? (resolved.base ? BASE_OBJECTIONS.find((o) => same(o.name)) : undefined);
  if (!known) return null;
  const text = answer.replace(/\s+/g, " ").trim().slice(0, LIMITS.answer);
  if (!text) return null;
  const mine = { name: known.name, words: [...known.words].slice(0, LIMITS.words), answer: text };
  const rest = script.objections.filter((o) => !same(o.name));
  if (rest.length >= LIMITS.objections) return null;
  return { ...script, objections: [mine, ...rest], ...(script.mode === "ours" ? { mode: "auto" as const } : {}) };
}
