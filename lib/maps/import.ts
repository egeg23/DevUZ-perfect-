/**
 * Кампании автопоиска из таблицы — разбор строк, без базы.
 *
 * Владелец, 09.12.2026: «Сделай возможность загружать эксель по шаблону…
 * чтобы поиск по нишам / странам можно было добавлять через эксель»
 * (шаблон — «Ниши_и_города_Казахстан.xlsx»: столбцы «Ниша» и «Город»).
 *
 * Столбцы узнаются по заголовку: «Ниша», «Город» и необязательная «Страна»
 * (по-русски, по-узбекски и по-английски). Заголовка нет — первый столбец
 * ниша, второй город. Страна дописывается к городу («Алматы, Казахстан»):
 * так Google ищет в нужной стране. Только страна без города — поиск по
 * всей стране. Повторы в файле и пустые строки отбрасываются.
 */

export const IMPORT_MAX_ROWS = 1000;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;

const NICHE_HEAD = /^(ниша|ниши|сфера|категория|niche|category|soha|yo['ʻ‘`’]?nalish)$/i;
const CITY_HEAD = /^(город|города|city|town|shahar)$/i;
const COUNTRY_HEAD = /^(страна|country|davlat|mamlakat)$/i;

export type ImportItem = { niche: string; city: string };
export type ImportParse = { items: ImportItem[]; skipped: number; header: boolean };

const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const head = (s: string | undefined) => clean(s).replace(/[*:.]$/, "").toLowerCase();

/** Строки таблицы → кампании «ниша · город». Ниша 2–120 знаков, город 2–80. */
export function campaignsFromRows(rows: readonly (readonly string[])[]): ImportParse {
  const first = rows[0] ?? [];
  const find = (re: RegExp) => first.findIndex((c) => re.test(head(c)));
  let niche = find(NICHE_HEAD);
  let city = find(CITY_HEAD);
  const country = find(COUNTRY_HEAD);
  const header = niche >= 0 || city >= 0 || country >= 0;
  if (!header) {
    niche = 0;
    city = 1;
  }
  const body = header ? rows.slice(1) : rows;

  const seen = new Set<string>();
  const items: ImportItem[] = [];
  let skipped = 0;
  for (const row of body.slice(0, IMPORT_MAX_ROWS)) {
    const n = clean(niche >= 0 ? row[niche] : "");
    const c = clean(city >= 0 ? row[city] : "");
    const k = clean(country >= 0 ? row[country] : "");
    if (!n && !c && !k) continue;
    const place = c && k && !c.toLowerCase().includes(k.toLowerCase()) ? `${c}, ${k}` : c || k;
    if (n.length < 2 || n.length > 120 || place.length < 2 || place.length > 80) {
      skipped += 1;
      continue;
    }
    const key = `${n.toLowerCase()}|${place.toLowerCase()}`;
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    seen.add(key);
    items.push({ niche: n, city: place });
  }
  skipped += Math.max(0, body.length - IMPORT_MAX_ROWS);
  return { items, skipped, header };
}

/** CSV из Excel: «;» или «,» (что чаще в первой строке), кавычки по правилам CSV. */
export function csvRows(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const line1 = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (line1.match(/;/g)?.length ?? 0) >= (line1.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      if (rows.length > IMPORT_MAX_ROWS + 1) break;
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

/** Ответ загрузки в адресе: `imported:<новых>:<уже было>:<пропущено>`. */
export function importNotice(added: number, existed: number, skipped: number): string {
  return `imported:${added}:${existed}:${skipped}`;
}

export function readImportNotice(notice: string | undefined): { added: number; existed: number; skipped: number } | null {
  const m = /^imported:(\d+):(\d+):(\d+)$/.exec(notice ?? "");
  return m ? { added: Number(m[1]), existed: Number(m[2]), skipped: Number(m[3]) } : null;
}
