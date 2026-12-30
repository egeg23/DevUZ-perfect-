/**
 * Новый макет с facts.openHours = 48 закрывается через 48 часов с публикации.
 * facts.openHours = "48-first" — 48 часов с первого открытия клиентом, не
 * открывали — открыт (владелец, 30.12.2026, K-TUNGSTEN: «выстави таймер до
 * первого открытия на 48 часов снова»). Отсчёт заново — opened_at = null.
 * Дата сама по себе не меняет режим доступа. Старые макеты сохраняют правило ниже.
 *
 * Владелец, 14.10.2026: «Убедись, что все макеты, которые мы делаем,
 * доступны 24 часа, после автоматически переходят на пароль. Не завязывай
 * это правило на ИИ, сделай сценарием».
 *
 * Правило для каждого прототипа из «Макетов» (protos, кроме собранных ботом
 * для касаний — auto):
 * - 24 часа считаются с момента, когда ссылка впервые ушла клиенту
 *   (mockup_offers.sent_at); не знаем об отправке — с первого открытия не
 *   нами (protos.opened_at: наши открытия из панели и превью мессенджеров
 *   туда не идут); не открывали — с публикации (protos.created_at);
 * - через 24 часа свип закрывает макет так же, как первый пароль из
 *   «Сгенерировать пароль»: protos.closed_at. Дальше — пароли на сутки;
 * - уже закрытый не трогаем; постоянный пароль владельца (facts.lock) —
 *   главнее: с lockAt макет закрывается в свой час, без него он и так закрыт;
 * - facts.open — владелец велел держать макет открытым без пароля (SamAuto,
 *   21.10.2026: «сделаем в виде макета без пароля»). Ручная настройка главнее
 *   правила: свип его не закрывает. «Сгенерировать пароль» закроет и его.
 *
 * Витрина cases.devuz.studio сюда не входит: это наши работы для сайта
 * студии, открытые нарочно (SHOWCASE_LOCK — только по решению владельца).
 *
 * Здесь чистая арифметика: «сейчас» приходит аргументом. База —
 * lib/proto/auto-close-store.ts.
 */

export const OPEN_HOURS = 24;
export const OPEN_MS = OPEN_HOURS * 3600_000;

/** Закрылся позже своего часа больше чем на это — старый хвост: одной сводкой, без кнопки на каждый. */
export const LATE_MS = 60 * 60_000;

/** facts.openHours: срок идёт с первого открытия, а не с публикации. */
export const FROM_FIRST_OPEN = "48-first";

export type OpenFrom = "sent" | "opened" | "published";

export type AutoCloseInput = {
  auto: boolean | null;
  closedAt: string | null;
  /** facts.lock — постоянный пароль владельца (хеш). */
  lock: string | null;
  /** facts.lockAt — с какой минуты он действует. */
  lockAt: string | null;
  /** Первая отправка ссылки клиенту (mockup_offers). */
  sentAt: string | null;
  /** Первое открытие не нами. */
  openedAt: string | null;
  createdAt: string;
  /** facts.open — открыт без пароля по слову владельца. */
  open?: boolean;
  /** Только для новых клиентских макетов. Не выводить из даты или адреса. */
  openHours?: number;
  /** 48 часов с первого открытия (FROM_FIRST_OPEN). */
  firstOpen?: boolean;
};

const time = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

/** С какой минуты идёт срок и почему. */
export function openFrom(i: Pick<AutoCloseInput, "sentAt" | "openedAt" | "createdAt" | "openHours" | "firstOpen">): { at: number; by: OpenFrom } {
  if (i.firstOpen) return { at: time(i.openedAt) ?? 0, by: "opened" };
  if (i.openHours === 48) return { at: time(i.createdAt) ?? 0, by: "published" };
  const sent = time(i.sentAt);
  if (sent !== null) return { at: sent, by: "sent" };
  const opened = time(i.openedAt);
  if (opened !== null) return { at: opened, by: "opened" };
  return { at: time(i.createdAt) ?? 0, by: "published" };
}

/**
 * Когда правило закроет макет. null — правило его не касается: собран ботом,
 * уже закрыт, на нём постоянный пароль владельца или владелец велел держать
 * его открытым.
 */
export function autoCloseAt(i: AutoCloseInput): number | null {
  if (i.auto === true || i.closedAt || i.lock || i.open) return null;
  if (i.firstOpen && time(i.openedAt) === null) return null;
  return openFrom(i).at + (i.openHours === 48 ? 48 * 3600_000 : OPEN_MS);
}

/** И HTML, и ролик закрываются в срок, даже если свип ещё не записал closed_at. */
export function publicationExpired(row: { facts?: unknown; auto?: unknown; created_at?: unknown }, now = Date.now()): boolean {
  const facts = row.facts as { openHours?: unknown; open?: unknown; lock?: unknown } | null;
  if (facts?.openHours !== 48) return false;
  const at = autoCloseAt({
    openHours: 48, auto: row.auto === true, open: facts.open === true || facts.open === "true",
    lock: typeof facts.lock === "string" ? facts.lock : null, lockAt: null, closedAt: null,
    sentAt: null, openedAt: null, createdAt: String(row.created_at ?? ""),
  });
  return at !== null && now >= at;
}

/** Пора закрывать. */
export function closeDue(i: AutoCloseInput, now: Date): boolean {
  const at = autoCloseAt(i);
  return at !== null && now.getTime() >= at;
}

/**
 * Когда макет перестанет открываться без пароля — для «открыт ещё N ч» в
 * «Макетах». Ручной lockAt — его час; иначе — правило. null — уже закрыт
 * или не закрывается.
 */
export function closesAt(i: AutoCloseInput, now: Date): number | null {
  if (i.closedAt) return null;
  if (i.lock) {
    const at = time(i.lockAt);
    return at !== null && at > now.getTime() ? at : null;
  }
  return autoCloseAt(i);
}

/** «открыт ещё N ч»: целые часы вверх, не меньше 1, пока не закрыт. */
export function hoursLeft(at: number, now: Date): number {
  return Math.max(1, Math.ceil((at - now.getTime()) / 3600_000));
}

/** Строка в бот тому, кто отправлял макет. */
export function closedText(name: string, hours = OPEN_HOURS): string {
  return `🔒 Макет «${name}» закрылся паролем: прошло ${hours === 48 ? "48 часов" : "24 часа"}. Нужен клиенту — нажмите «Сгенерировать пароль».`;
}

/** Сводка старых: макеты, которые закрылись разом при первом проходе правила. */
export function closedDigest(names: readonly string[]): string | null {
  if (!names.length) return null;
  const list = names.slice(0, 20).map((n) => `• ${n}`);
  const more = names.length > 20 ? [`…и ещё ${names.length - 20}`] : [];
  return [
    `🔒 Закрылись паролем: ${names.length}`,
    ...list,
    ...more,
    "Нужен клиенту — «Сгенерировать пароль» в разделе «Макеты» или «🔒 Закрыть паролем» в «Макетах клиентов».",
  ].join("\n");
}

/** Кнопка «Сгенерировать пароль» под строкой: mc:<id прототипа>. */
export const CODE_CALLBACK = "mc";

export function parseCodeCallback(parts: readonly string[]): { protoId: string } | null {
  if (parts[0] !== CODE_CALLBACK || parts.length !== 2) return null;
  return /^[0-9a-f-]{36}$/.test(parts[1]) ? { protoId: parts[1] } : null;
}
