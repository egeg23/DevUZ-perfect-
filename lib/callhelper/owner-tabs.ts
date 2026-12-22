/**
 * Вкладки раздела владельца /admin/callhelper (владелец, 22.12.2026: «Мне не
 * нравится что в админке опять идет длинная страница где все блоки. Разнеси
 * их по типам»). Открыта одна вкладка, и данные грузятся только для неё.
 *
 * Блок узнаётся по якорю: на `#box`, `#stt`, `#regions` уже ведут ссылки в
 * переписке, инструкции и боте, поэтому старый адрес сам открывает вкладку.
 */
export const OWNER_TABS = ["clients", "plans", "stats", "desk", "records", "settings"] as const;
export type OwnerTab = (typeof OWNER_TABS)[number];

export const TAB_OF_BLOCK = {
  clients: "clients",
  orgs: "plans",
  invoices: "plans",
  wait: "plans",
  stats: "stats",
  "ext-errors": "stats",
  desk: "desk",
  box: "records",
  storage: "records",
  signup: "settings",
  regions: "settings",
  stt: "settings",
  balance: "settings",
} as const satisfies Record<string, OwnerTab>;
export type OwnerBlock = keyof typeof TAB_OF_BLOCK;

const BASE = "/admin/callhelper";

/** Адрес блока: своя вкладка, итог действия, якорь. */
export function blockHref(block: OwnerBlock, query: Record<string, string> = {}): string {
  const params = new URLSearchParams({ tab: TAB_OF_BLOCK[block], ...query });
  return `${BASE}?${params}#${block}`;
}

/** Вкладка по адресу; незнакомое — первая. */
export function ownerTab(raw: string | undefined): OwnerTab {
  return OWNER_TABS.find((t) => t === raw) ?? OWNER_TABS[0];
}

/** Куда ведёт якорь из старой ссылки. null — такого блока нет. */
export function tabOfHash(hash: string): OwnerTab | null {
  const block = hash.replace(/^#/, "");
  return Object.hasOwn(TAB_OF_BLOCK, block) ? TAB_OF_BLOCK[block as OwnerBlock] : null;
}
