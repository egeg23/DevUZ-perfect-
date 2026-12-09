import { CIRCLE_NICHES, circleNicheOf, isCircleNiche, type CircleNiche } from "@/lib/admin/sales-after-reply";

/**
 * Ниши компаний в порции дня и в потоке «Получать лиды» — выбирает сам
 * сотрудник.
 *
 * Владелец, 09.12.2026: «Надо сделать так, чтобы менеджеры в настройках сами
 * выбирали, какая порция дня им приходит / тендеры / касания по нишам и тд
 * приходят от бота им, галочку поставил - приходит, не поставил - бот не
 * присылает. Чтобы каждый настраивал все под себя».
 *
 * Хранится там же, где галочки бота и виды лидов, — в `staff.notify_off`,
 * строками `niche:<ниша>` (снятые ниши). По умолчанию все: новая ниша
 * приходит всем, пока её не снимут. Ниша компании — та же, что у кружков
 * (`circleNicheOf`: ключ классификатора, кампания с карт, название и сайт);
 * не узнали — «general», в форме это «Остальные компании».
 *
 * Сняли все ниши — порция и поток не выдают ничего: это выбор человека, а
 * не поломка. Компания, которую никто не хочет, остаётся в пуле: её возьмёт
 * автопрогон или человек руками.
 */

export const NICHE_PREFIX = "niche:";

export { CIRCLE_NICHES as TOUCH_NICHES };
export type TouchNiche = CircleNiche;

/** Хочет ли человек компании этой ниши. Пусто — хочет: по умолчанию все. */
export function wantsNiche(off: readonly string[] | null | undefined, niche: TouchNiche): boolean {
  return !(off ?? []).includes(NICHE_PREFIX + niche);
}

/** Ниши, которые человек снял, — множеством, для раздачи. */
export function skippedNiches(off: readonly string[] | null | undefined): Set<TouchNiche> {
  const out = new Set<TouchNiche>();
  for (const v of off ?? []) {
    if (!v.startsWith(NICHE_PREFIX)) continue;
    const key = v.slice(NICHE_PREFIX.length);
    if (isCircleNiche(key)) out.add(key);
  }
  return out;
}

/** Снятые ниши из формы: форма присылает только отмеченное. */
export function nicheOffFromForm(checked: readonly string[]): string[] {
  const on = new Set(checked);
  return CIRCLE_NICHES.filter((niche) => !on.has(niche)).map((niche) => NICHE_PREFIX + niche);
}

/** Записанный список: всё прочее как было, ниши — новые. */
export function mergeNicheOff(current: readonly string[] | null | undefined, nicheOff: readonly string[]): string[] {
  const rest = (current ?? []).filter((v) => !v.startsWith(NICHE_PREFIX));
  return [...rest, ...nicheOff.filter((v) => v.startsWith(NICHE_PREFIX) && isCircleNiche(v.slice(NICHE_PREFIX.length)))];
}

/** Сколько ниш снято — для строки в «Настройках» и «Команде». */
export function nicheOffCount(off: readonly string[] | null | undefined): number {
  return CIRCLE_NICHES.filter((niche) => !wantsNiche(off, niche)).length;
}

/** Ниша компании из пула. */
export function touchNicheOf(p: { niche?: unknown; label?: unknown; host?: unknown }): TouchNiche {
  return circleNicheOf(p);
}

/**
 * Раздача порции с нишами: по кругу, как `distribute`, но каждому — только
 * компании его ниш, по порядку пула (худшие сайты первыми). Компания, которую
 * никто не хочет, никому не выдаётся.
 */
export function distributeByNiche(
  people: readonly { id: string; quota: number; skip: ReadonlySet<TouchNiche> }[],
  pool: readonly { id: string; niche: TouchNiche }[],
): Map<string, string[]> {
  const out = new Map<string, string[]>(people.map((p) => [p.id, []]));
  const taken = new Set<string>();
  const cursor = new Map<string, number>(people.map((p) => [p.id, 0]));
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const person of people) {
      const mine = out.get(person.id)!;
      if (mine.length >= person.quota) continue;
      let i = cursor.get(person.id)!;
      while (i < pool.length && (taken.has(pool[i].id) || person.skip.has(pool[i].niche))) i += 1;
      cursor.set(person.id, i + 1);
      if (i >= pool.length) continue;
      mine.push(pool[i].id);
      taken.add(pool[i].id);
      progressed = true;
    }
  }
  return out;
}
