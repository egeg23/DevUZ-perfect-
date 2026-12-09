/**
 * Кампании автопоиска из Excel (lib/maps/import.ts). Владелец, 09.12.2026:
 * «Сделай возможность загружать эксель по шаблону… чтобы поиск по нишам /
 * странам можно было добавлять через эксель».
 *
 * Запуск: npm test
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { xlsxRows } from "@/lib/admin/xlsx";
import { IMPORT_MAX_ROWS, campaignsFromRows, csvRows, importNotice, readImportNotice } from "@/lib/maps/import";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("шаблон владельца: «Ниша» и «Город» — кампания на строку, повторы и пустое — мимо", () => {
  const p = campaignsFromRows([
    ["Ниша", "Город"],
    ["Стоматологии", "Алматы"],
    ["Стоматологии", "алматы"],
    ["", ""],
    ["Окна ПВХ", "Шымкент"],
    ["X", "Астана"],
  ]);
  assert.equal(p.header, true);
  assert.deepEqual(p.items, [
    { niche: "Стоматологии", city: "Алматы" },
    { niche: "Окна ПВХ", city: "Шымкент" },
  ]);
  assert.equal(p.skipped, 2);
});

test("страна дописывается к городу, только страна — поиск по стране, без заголовка — первые два столбца", () => {
  const p = campaignsFromRows([
    ["Страна", "Город", "Ниша"],
    ["Казахстан", "Алматы", "Автосалоны"],
    ["Кыргызстан", "", "Окна ПВХ"],
    ["Казахстан", "Алматы, Казахстан", "Застройщики"],
  ]);
  assert.deepEqual(p.items.map((i) => i.city), ["Алматы, Казахстан", "Кыргызстан", "Алматы, Казахстан"]);
  assert.deepEqual(campaignsFromRows([["Стоматологии", "Бишкек"]]).items, [{ niche: "Стоматологии", city: "Бишкек" }]);
  assert.equal(campaignsFromRows([["Soha", "Shahar"], ["Mebel", "Toshkent"]]).items[0].city, "Toshkent");
});

test("не больше 1000 строк, CSV через «;» и кавычки", () => {
  const many = [["Ниша", "Город"], ...Array.from({ length: IMPORT_MAX_ROWS + 5 }, (_, i) => [`Ниша ${i}`, "Алматы"])];
  const p = campaignsFromRows(many);
  assert.equal(p.items.length, IMPORT_MAX_ROWS);
  assert.equal(p.skipped, 5);
  assert.deepEqual(csvRows('﻿Ниша;Город\r\n"Окна; ПВХ";Астана\n'), [["Ниша", "Город"], ["Окна; ПВХ", "Астана"]]);
  assert.deepEqual(readImportNotice(importNotice(12, 3, 1)), { added: 12, existed: 3, skipped: 1 });
  assert.equal(readImportNotice("created"), null);
});

test("шаблон для скачивания читается тем же разбором", () => {
  const rows = xlsxRows(readFileSync(new URL("../public/templates/maps-campaigns.xlsx", import.meta.url)));
  const p = campaignsFromRows(rows);
  assert.equal(p.header, true);
  assert.ok(p.items.length >= 3);
  assert.ok(p.items.every((i) => i.city.includes(", ")));
});

test("загрузка: только владелец и руководитель, без поиска сразу, с журналом; очередь по кругу", () => {
  const actions = read("app/admin/prospect/actions.ts");
  const at = actions.indexOf("export async function importMapsCampaignsAction(");
  const body = actions.slice(at, actions.indexOf("export async function", at + 10));
  assert.match(body, /requireRole\("admin", "head"\)/);
  assert.match(body, /IMPORT_MAX_BYTES/);
  assert.match(body, /record\("maps\.campaigns_imported"/);
  assert.doesNotMatch(body, /runSearch\(/, "сотня кампаний разом съела бы дневной лимит");
  const store = read("lib/maps/store.ts");
  assert.match(store, /\.limit\(2000\)/);
  assert.match(store, /\(a\.last_run_at \?\? ""\)\.localeCompare\(b\.last_run_at \?\? ""\)/);
  assert.match(read("components/admin/maps-campaigns.tsx"), /<form action=\{importMapsCampaignsAction\}/);
});

test("шаблон отдаётся файлом: .xlsx мимо middleware", () => {
  assert.match(read("middleware.ts"), /\|zip\|xlsx\)\)/);
});
