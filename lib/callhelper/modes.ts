import { nicheByKey, type NicheTemplate } from "@/lib/callhelper/niches";
import { type CallScript, type ScriptMode } from "@/lib/callhelper/script";

/**
 * DevUz CallHelper — три режима сценария (владелец, 29.11.2026: «должно быть
 * 3 режима: Наш скрипт, автоматический (информация по звонку, которой в
 * скрипте нет в информации, которую дал клиент, идёт от нас) и ручной (только
 * информация, которую дал клиент, иначе „сценарий“, который прописал клиент)»).
 *
 * - «Наш скрипт» (`ours`) — готовый сценарий ниши целиком, с названием
 *   компании колл-центра; продукт — колл-центра, если он его написал.
 * - «Автоматический» (`auto`) — сценарий колл-центра главный; пустое
 *   (продукт, цель, этапы) берётся из ниши, возражения ниши идут после своих,
 *   потом общие; модель знает факты ниши.
 * - «Ручной» (`manual`) — только сценарий колл-центра: ни ниши, ни общих
 *   возражений, модель не выходит за написанное.
 *
 * Разбор — здесь, один раз на подсказку: движок и модель получают готовый
 * сценарий. Разобранный сценарий без ниши, поэтому повторный разбор его не
 * меняет.
 */

export type Resolved = {
  script: CallScript;
  mode: ScriptMode;
  /** Общие возражения (engine.BASE_OBJECTIONS) после своих. В «Ручном» — нет. */
  base: boolean;
  /** Что знает опытный оператор ниши: только модели, в «Ручном» — пусто. */
  facts: string[];
  /**
   * Факты о компании колл-центра (сценарий `about`, с её сайта или руками):
   * во всех режимах, «Ручном» тоже — это слова самого колл-центра.
   */
  about: string[];
  niche: NicheTemplate | null;
};

const SLOTS: Record<string, string> = { company: "(название компании)", name: "(ваше имя)" };

/** Подстановки шаблона: название компании колл-центра и место под имя оператора. */
export function fillSlots(text: string, company?: string, name?: string): string {
  return text.replace(/\{(company|name)\}/g, (_, slot: string) => {
    if (slot === "company" && company) return `«${company.replace(/[«»"]/g, "")}»`;
    if (slot === "name" && name) return name;
    return SLOTS[slot];
  });
}

/** Готовый сценарий ниши с названием компании. */
export function nicheScript(t: NicheTemplate, company?: string, name?: string): CallScript {
  const fill = (s: string) => fillSlots(s, company, name);
  return {
    product: fill(t.product),
    goal: fill(t.goal),
    stages: t.stages.map((s) => ({ ...s, say: fill(s.say) })),
    objections: t.objections.map((o) => ({ ...o, answer: fill(o.answer) })),
    must: [...t.must],
    banned: [...t.banned],
  };
}

const sameName = (a: string, b: string) => a.trim().toLowerCase().replace(/ё/g, "е") === b.trim().toLowerCase().replace(/ё/g, "е");

export function resolveScript(script: CallScript): Resolved {
  const mode: ScriptMode = script.mode ?? "auto";
  const niche = mode === "manual" ? null : nicheByKey(script.niche);
  const company = script.company;
  const own: CallScript = { ...script, niche: undefined };
  const about = [...(script.about ?? [])];

  if (mode === "manual") return { script: own, mode, base: false, facts: [], about, niche: null };
  if (!niche) return { script: own, mode, base: true, facts: [], about, niche: null };

  const ready = nicheScript(niche, company);
  if (mode === "ours") {
    return {
      script: { ...ready, product: script.product || ready.product, mode, company, site: script.site, about: script.about },
      mode,
      base: true,
      facts: [...niche.facts],
      about,
      niche,
    };
  }

  // «Автоматический»: своё главнее, ниша добирает пустое и возражения, которых у колл-центра нет.
  const objections = [...script.objections, ...ready.objections.filter((o) => !script.objections.some((s) => sameName(s.name, o.name)))];
  return {
    script: {
      ...own,
      product: script.product || ready.product,
      goal: script.goal || ready.goal,
      stages: script.stages.length ? script.stages : ready.stages,
      objections,
      must: script.must.length ? script.must : ready.must,
      banned: [...new Set([...script.banned, ...ready.banned])],
    },
    mode,
    base: true,
    facts: [...niche.facts],
    about,
    niche,
  };
}
