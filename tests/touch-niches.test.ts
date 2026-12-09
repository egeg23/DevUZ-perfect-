/**
 * Ниши компаний в порции дня и потоке — выбирает сам сотрудник
 * (lib/admin/touch-niches.ts).
 *
 * Владелец, 09.12.2026: «менеджеры в настройках сами выбирали, какая порция
 * дня им приходит / тендеры / касания по нишам и тд… галочку поставил -
 * приходит, не поставил - бот не присылает».
 *
 * Запуск: npm test
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { distribute } from "@/lib/admin/portion";
import { keepLeadOff, mergeLeadOff } from "@/lib/admin/lead-kinds";
import {
  NICHE_PREFIX,
  TOUCH_NICHES,
  distributeByNiche,
  mergeNicheOff,
  nicheOffCount,
  nicheOffFromForm,
  skippedNiches,
  touchNicheOf,
  wantsNiche,
} from "@/lib/admin/touch-niches";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("по умолчанию — все ниши; снятые хранятся строками niche:", () => {
  assert.ok(TOUCH_NICHES.every((n) => wantsNiche(null, n)));
  assert.equal(nicheOffCount([]), 0);
  const off = nicheOffFromForm(TOUCH_NICHES.filter((n) => n !== "stomatologiya" && n !== "mebel"));
  assert.deepEqual(off, ["niche:stomatologiya", "niche:mebel"]);
  assert.equal(wantsNiche(off, "stomatologiya"), false);
  assert.equal(wantsNiche(off, "medcentr"), true);
  assert.deepEqual([...skippedNiches([...off, "niche:nonsense", "queue"])], ["stomatologiya", "mebel"]);
});

test("три списка в одном notify_off друг друга не стирают", () => {
  const current = ["queue", "lead:tender", `${NICHE_PREFIX}restoran`];
  // Галочки бота поменялись — виды лидов и ниши остались.
  assert.deepEqual(keepLeadOff(current, ["portion"]), ["portion", "lead:tender", "niche:restoran"]);
  // Виды лидов поменялись — галочки бота и ниши остались.
  assert.deepEqual(mergeLeadOff(current, ["lead:scout"]), ["queue", "niche:restoran", "lead:scout"]);
  // Ниши поменялись — остальное осталось, чужое не записывается.
  assert.deepEqual(mergeNicheOff(current, ["niche:mebel", "niche:bad", "queue"]), ["queue", "lead:tender", "niche:mebel"]);
});

test("ниша компании — как у кружков: ключ, кампания с карт, название и сайт", () => {
  assert.equal(touchNicheOf({ niche: "stomatologiya" }), "stomatologiya");
  assert.equal(touchNicheOf({ niche: "стоматология" }), "stomatologiya");
  assert.equal(touchNicheOf({ label: "Мебельная фабрика Уют" }), "mebel");
  assert.equal(touchNicheOf({ label: "ООО Ромашка" }), "general");
});

test("раздача с нишами: каждому только его ниши, по порядку пула, без повторов", () => {
  const pool = [
    { id: "a", niche: "stomatologiya" as const },
    { id: "b", niche: "mebel" as const },
    { id: "c", niche: "stomatologiya" as const },
    { id: "d", niche: "restoran" as const },
    { id: "e", niche: "mebel" as const },
  ];
  const out = distributeByNiche(
    [
      { id: "dent", quota: 3, skip: new Set(TOUCH_NICHES.filter((n) => n !== "stomatologiya")) },
      { id: "all", quota: 2, skip: new Set() },
      { id: "none", quota: 2, skip: new Set(TOUCH_NICHES) },
    ],
    pool,
  );
  assert.deepEqual(out.get("dent"), ["a", "c"]);
  assert.deepEqual(out.get("all"), ["b", "d"]);
  assert.deepEqual(out.get("none"), [], "сняли все ниши — ничего не выдаётся");

  // Никто ничего не снял — то же, что прежняя раздача.
  const ids = pool.map((p) => p.id);
  const people = [{ id: "x", quota: 2 }, { id: "y", quota: 2 }];
  assert.deepEqual(
    distributeByNiche(people.map((p) => ({ ...p, skip: new Set() })), pool),
    distribute(people, ids),
  );
});

test("порция, замены и поток учитывают ниши; «Настройки» — себе", () => {
  const portion = read("lib/admin/portion-store.ts");
  assert.match(portion, /distributeByNiche\(/);
  assert.match(portion, /skippedNiches\(p\.off\)/);
  assert.match(portion, /pool\(due \+ 3, new Set\(everyone\.map\(\(r\) => r\.prospect_id\)\), skip\)/);
  const stream = read("lib/admin/stream-store.ts");
  assert.match(stream, /skippedNiches\(await notifyOffOf\(staffId\)\)/);
  assert.match(stream, /pool\(need \+ 3, exclude, skip\)/);
  const audit = read("lib/admin/audit.ts");
  assert.match(audit, /"staff\.touch_niches"/);
  // Сняли себе очередь — владельцу и руководителю строка.
  const actions = read("app/admin/settings/actions.ts");
  assert.match(actions, /off\.includes\("queue"\)/);
  assert.match(actions, /tellBosses\(/);
});
