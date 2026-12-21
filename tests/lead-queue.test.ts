import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  NIGHT_GRACE_MINUTES,
  isOffHours,
  shareBlocks,
  OFFER_MINUTES,
  QUEUE_ROLES,
  clock,
  isWorkingHours,
  mayTake,
  missedNotice,
  monthStartOf,
  offerHeading,
  pickNext,
  watchHeading,
  withinShare,
  type Candidate,
} from "@/lib/admin/lead-queue";

const ROOT = new URL("../", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, ROOT), "utf8");

/**
 * Честная очередь на тёплые лиды.
 *
 * Владелец: «есть ушлый менеджер, который всех лидов берёт на себя, а в
 * холодную не работает вообще». Лид доставался тому, кто быстрее нажал.
 * Теперь он предлагается одному — у кого за месяц меньше всех, — на
 * полчаса; не взял — следующему; круг пройден — открыт всем.
 */

const c = (id: string, taken: number, missed = 0, lastOfferAt: string | null = null): Candidate => ({
  id,
  taken,
  missed,
  lastOfferAt,
});

test("лид достаётся тому, у кого меньше всех", () => {
  const next = pickNext([c("ушлый", 12), c("азиз", 3), c("дина", 5)], new Set());
  assert.equal(next?.id, "азиз");
});

test("пропущенное предложение считается полученным шансом", () => {
  // Кто не берёт ничего — в отпуске, болеет, не смотрит в телефон, —
  // навсегда оставался бы с наименьшим числом и получал каждый лид первым.
  // Каждый лид ждал бы его полчаса, прежде чем дойти до того, кто работает.
  const next = pickNext([c("в отпуске", 0, 6), c("работает", 4)], new Set());
  assert.equal(next?.id, "работает");
});

test("при равенстве — тот, кому дольше не предлагали", () => {
  const next = pickNext(
    [
      c("вчера", 2, 0, "2026-09-21T10:00:00Z"),
      c("неделю назад", 2, 0, "2026-09-15T10:00:00Z"),
      c("ни разу", 2, 0, null),
    ],
    new Set(),
  );
  assert.equal(next?.id, "ни разу");

  // Иначе двое с одинаковым счётом решались бы в пользу одного и того же.
  const again = pickNext([c("вчера", 2, 0, "2026-09-21T10:00:00Z"), c("неделю назад", 2, 0, "2026-09-15T10:00:00Z")], new Set());
  assert.equal(again?.id, "неделю назад");
});

test("второй раз за круг лид тому же не предлагают", () => {
  const all = [c("азиз", 1), c("дина", 2), c("ушлый", 9)];
  assert.equal(pickNext(all, new Set(["азиз"]))?.id, "дина");
  assert.equal(pickNext(all, new Set(["азиз", "дина"]))?.id, "ушлый");
  // Круг пройден — предлагать некому, лид открывается всем.
  assert.equal(pickNext(all, new Set(["азиз", "дина", "ушлый"])), null);
});

const NOW = new Date("2026-09-22T10:00:00Z");
const LIVE = "2026-09-22T10:20:00Z";
const GONE = "2026-09-22T09:55:00Z";

test("в свои полчаса лид берёт только тот, кому он предложен", () => {
  const offers = [{ staffId: "азиз", expiresAt: LIVE, outcome: null }];
  const base = { offers, openedAt: null, now: NOW };

  assert.deepEqual(mayTake({ ...base, role: "manager", staffId: "азиз" }), { ok: true });

  const other = mayTake({ ...base, role: "manager", staffId: "ушлый" });
  assert.equal(other.ok, false);
  // Руководитель стоит в очереди наравне со всеми — вне её только владелец.
  assert.equal(mayTake({ ...base, role: "head", staffId: "рук" }).ok, false);
  assert.deepEqual(mayTake({ ...base, role: "admin", staffId: "владелец" }), { ok: true });
});

test("вышло время — шанс упущен, даже если свип ещё не передал лид", () => {
  // До пяти минут между проходами свипа. Отдать лид в эти минуты тому, кто
  // первым нажмёт, значило бы вернуть то, от чего очередь и строилась.
  const offers = [{ staffId: "азиз", expiresAt: GONE, outcome: null }];
  assert.equal(mayTake({ role: "manager", staffId: "азиз", offers, openedAt: null, now: NOW }).ok, false);
  assert.equal(mayTake({ role: "manager", staffId: "ушлый", offers, openedAt: null, now: NOW }).ok, false);
});

test("между предложениями лид не бесхозный", () => {
  // Предыдущее закрыто, следующее ещё не выдано: действующего нет, но лид
  // в очереди — и взять его в эту щель не может никто, кроме владельца.
  const offers = [{ staffId: "азиз", expiresAt: GONE, outcome: "expired" }];
  assert.equal(mayTake({ role: "manager", staffId: "ушлый", offers, openedAt: null, now: NOW }).ok, false);
});

test("лид вне очереди и открытый лид берёт любой", () => {
  // Пришёл до очереди или очередь некому было вести — открыт, как раньше.
  assert.deepEqual(mayTake({ role: "manager", staffId: "ушлый", offers: [], openedAt: null, now: NOW }), { ok: true });
  // Круг пройден.
  const offers = [{ staffId: "азиз", expiresAt: GONE, outcome: "expired" }];
  assert.deepEqual(mayTake({ role: "manager", staffId: "ушлый", offers, openedAt: GONE, now: NOW }), { ok: true });
});

test("месяц и часы — по Ташкенту", () => {
  // 1 сентября, полночь по Ташкенту — это 19:00 UTC тридцать первого.
  assert.equal(monthStartOf(new Date("2026-09-22T10:00:00Z")).toISOString(), "2026-08-31T19:00:00.000Z");
  // Лид, пришедший в первые пять часов месяца по Ташкенту, — уже новый месяц.
  assert.equal(monthStartOf(new Date("2026-09-30T20:00:00Z")).toISOString(), "2026-09-30T19:00:00.000Z");

  assert.equal(clock("2026-09-22T09:35:00Z"), "14:35");
});

test("шапки говорят срок и не ломают разметку", () => {
  assert.match(offerHeading("2026-09-22T09:35:00Z"), new RegExp(`${OFFER_MINUTES} минут — до 14:35`));
  // Имя и название уходят в HTML: угловая скобка в них заставила бы
  // Telegram отклонить сообщение целиком — и лид не дошёл бы вовсе.
  assert.ok(watchHeading("<b>Азиз", "2026-09-22T09:35:00Z").includes("&lt;b&gt;Азиз"));
  assert.ok(missedNotice("ООО <Ромашка>").includes("&lt;Ромашка&gt;"));
});

test("в очереди менеджеры и руководитель, владелец — вне её", () => {
  assert.deepEqual([...QUEUE_ROLES].sort(), ["head", "manager"]);
});

test("взять вне очереди нельзя ни из бота, ни из панели", () => {
  const ownership = read("lib/admin/ownership.ts");
  const take = ownership.slice(ownership.indexOf("export async function takeLead"));
  // Проверка стоит до записи: запрет, живущий в одной кнопке, обходился бы
  // другой, а проверка после записи уже ничего не запрещает.
  const check = take.indexOf("mayTake(");
  const write = take.indexOf(".update({");
  assert.ok(check > 0 && check < write, "лид берут до проверки очереди");
  assert.match(take, /if \(!verdict\.ok\) return \{ ok: false, reason: verdict\.reason \}/);
  // Взятый лид свип не должен «передать дальше» через полчаса.
  assert.match(take, /await closeOfferAfterTake\(leadId, staff\.id\)/);

  // Отпущенный и возвращённый в новые лид открыт — иначе в очереди без
  // действующего предложения его не взял бы никто.
  assert.match(ownership.slice(ownership.indexOf("export async function releaseLead")), /await openQueue\(leadId\)/);
  assert.match(ownership, /if \(status === "new"\) await openQueue\(leadId\)/);

  assert.match(read("app/api/telegram/webhook/route.ts"), /taken\.reason === "queued"/);
  // Текст ответа — в словаре карточки, страница берёт его по коду из адреса.
  assert.match(read("content/admin-panel/lead-card.ts"), /queued: \{\s*ru: "Не ваша очередь/);
  assert.match(read("app/admin/leads/[id]/page.tsx"), /leadResultDict\[result as keyof typeof leadResultDict\]/);
});

test("очередь на всех входах, крупный заказ — мимо неё", () => {
  // Разные пути для одного лида — это ровно то, через что лиды и уходили
  // тому, кто быстрее: через вход, где очереди почему-то не оказалось.
  for (const file of ["lib/qualify/engine.ts", "app/api/lead/route.ts", "app/api/brief/route.ts"]) {
    assert.match(read(file), /routeNewLead\(/, `${file} рассылает лид мимо очереди`);
  }
  assert.match(read("lib/qualify/engine.ts"), /route\.ownerOnly\s*\n?\s*\? await deps\.sendLead/);
  assert.match(read("app/api/brief/route.ts"), /route\.ownerOnly\s*\n?\s*\? sendLead/);
});

test("свип передаёт лиды раньше тяжёлых смен и без двойной передачи", () => {
  const sweep = read("app/api/reminders/sweep/route.ts");
  const queue = sweep.indexOf("await advanceAllOfficeQueues(");
  assert.ok(queue > 0, "свип не ведёт очередь");
  for (const heavy of ["await runRazborShift(", "await runTalks(", "await sweepOrders("]) {
    assert.ok(queue < sweep.indexOf(heavy), `очередь идёт после ${heavy}`);
  }

  // Предложение закрывается условным обновлением до всего остального: два
  // прохода свипа не передадут один лид дважды.
  const store = read("lib/admin/lead-queue-store.ts");
  const advance = store.slice(store.indexOf("export async function advanceQueues"));
  assert.match(advance, /outcome: "expired"[\s\S]{0,120}\.is\("outcome", null\)/);
  assert.ok(advance.indexOf('outcome: "expired"') < advance.indexOf("missedNotice("));

  const migration = read("supabase/migrations/0045_lead_offers.sql");
  assert.match(migration, /on public\.lead_offers \(lead_id\)\s*\n\s*where outcome is null/);
});

test("ник клиента не виден тому, чья очередь не пришла", () => {
  // Иначе очередь обходилась бы без кнопки: открыл чужой лид в панели,
  // увидел ник — написал клиенту сам.
  const page = read("app/admin/leads/[id]/page.tsx");
  assert.match(page, /const hideHandle = free && !turn\.ok;/);
  assert.match(page, /hideHandle \? t\.handleHidden : usernameOf\(/);
  assert.match(read("content/admin-panel/lead-card.ts"), /handleHidden: \{ ru: "скрыт — лид сейчас не ваш"/);

  // Контакт и переписка свободного лида — только владельцу: руководитель
  // стоит в очереди наравне со всеми, и кнопка «Показать контакт» была
  // вторым входом в обход неё (ник скрывали, контакт — нет).
  const ownership = read("lib/admin/ownership.ts");
  for (const fn of ["export async function revealContact", "export async function revealTranscript"]) {
    const body = ownership.slice(ownership.indexOf(fn));
    assert.match(body.slice(0, 600), /if \(!lead \|\| !canReveal\(lead, staff\)\) return null;/, fn);
  }
  assert.match(page, /\) : reveals \? \(\s*<div[^>]*>\s*<form action=\{revealContactAction\}>/);
  assert.match(page, /\) : reveals \? \(\s*<div[^>]*>\s*<form action=\{revealTranscriptAction\}>/);
});

/* ── Нерабочее время: равная доля вместо получаса ───────────────────────── */

test("рабочие часы — с 08:00 до 18:00 по Ташкенту", () => {
  // Ташкент — UTC+5 без перевода часов.
  assert.equal(isWorkingHours(new Date("2026-09-22T02:59:00Z")), false, "07:59");
  assert.equal(isWorkingHours(new Date("2026-09-22T03:00:00Z")), true, "08:00");
  assert.equal(isWorkingHours(new Date("2026-09-22T12:59:00Z")), true, "17:59");
  assert.equal(isWorkingHours(new Date("2026-09-22T13:00:00Z")), false, "18:00");
  assert.equal(isWorkingHours(new Date("2026-09-22T18:00:00Z")), false, "23:00");
});

test("ночью никто не берёт больше, чем при равном распределении", () => {
  // Семеро, у всех по нулю: первый лид может взять любой.
  assert.equal(withinShare({ mine: 0, total: 0, people: 7 }), true);

  // Азиз взял один. Второй ему уже не положен, пока у остальных по нулю, —
  // а любому из них положен.
  assert.equal(withinShare({ mine: 1, total: 1, people: 7 }), false);
  assert.equal(withinShare({ mine: 0, total: 1, people: 7 }), true);

  // У всех по одному — можно брать второй.
  assert.equal(withinShare({ mine: 1, total: 7, people: 7 }), true);

  // Дневные лиды тоже в счёте: взявший днём пять при единицах у остальных
  // ночью не возьмёт, пока другие не догонят.
  assert.equal(withinShare({ mine: 5, total: 11, people: 7 }), false);
  assert.equal(withinShare({ mine: 1, total: 11, people: 7 }), true);

  // Очереди нет — делить не на кого, потолка нет.
  assert.equal(withinShare({ mine: 3, total: 3, people: 0 }), true);
});

test("ночной лид: потолок доли, а не чужая очередь", () => {
  const night = { offers: [], openedAt: "2026-09-22T14:00:00Z", now: NOW };

  const over = mayTake({ ...night, role: "manager", staffId: "ушлый", share: { mine: 4, total: 6, people: 7 } });
  assert.deepEqual(over, { ok: false, reason: "share", holder: null, until: null });

  assert.deepEqual(
    mayTake({ ...night, role: "manager", staffId: "азиз", share: { mine: 0, total: 6, people: 7 } }),
    { ok: true },
  );
  // Владелец вне очереди — и вне потолка.
  assert.deepEqual(
    mayTake({ ...night, role: "admin", staffId: "владелец", share: { mine: 40, total: 40, people: 7 } }),
    { ok: true },
  );

  // Дневной отказ отличается от ночного: у каждого своя причина и свои слова.
  const offers = [{ staffId: "азиз", expiresAt: LIVE, outcome: null }];
  const day = mayTake({ role: "manager", staffId: "ушлый", offers, openedAt: null, now: NOW });
  assert.equal(day.ok === false && day.reason, "queued");
});

test("ночью очередь не начинается и дальше не передаёт", () => {
  const store = read("lib/admin/lead-queue-store.ts");

  // Новый лид ночью — сразу всем, до выбора, кому предлагать.
  const start = store.slice(store.indexOf("export async function startQueue"));
  const night = start.indexOf("if (!isWorkingHours(now))");
  assert.ok(night > 0 && night < start.indexOf("pickNext("), "ночной лид всё равно ушёл в очередь");

  // Полчаса вышли уже вечером — не следующему, а всем по равной доле.
  const advance = store.slice(store.indexOf("export async function advanceQueues"));
  const evening = advance.indexOf("if (!isWorkingHours(now))");
  assert.ok(evening > 0 && evening < advance.indexOf("pickNext("), "вечером лид ушёл к следующему спящему");

  // Флаг у лида, а не проверка часов при нажатии: ночной лид остаётся
  // ночным и утром.
  assert.match(store, /update\(\{ fair_share: true, queue_opened_at: now\.toISOString\(\) \}\)/);

  const ownership = read("lib/admin/ownership.ts");
  assert.match(ownership, /queue\.fairShare \? await nightShareFor\(staff\) : null/);
  assert.match(read("app/api/telegram/webhook/route.ts"), /taken\.reason === "share"/);
  assert.match(read("content/admin-panel/lead-card.ts"), /share: \{\s*ru: "Вы уже взяли свою равную долю/);
  assert.match(read("app/admin/leads/[id]/page.tsx"), /leadResultDict\[result as keyof typeof leadResultDict\]/);
  assert.match(read("supabase/migrations/0046_lead_fair_share.sql"), /add column if not exists fair_share boolean not null default false/);
});

test("контакт свободного лида открывает только владелец, взятого — тот, за кем лид, и руководитель", async () => {
  const { canReveal } = await import("@/lib/admin/ownership");
  const who = (role: "admin" | "head" | "manager", id: string = role) =>
    ({ id, role, display_name: id, username: null, telegram_user_id: 1, is_active: true }) as never;
  const free = { assigned_staff_id: null };
  assert.equal(canReveal(free, who("admin")), true, "владелец вне очереди");
  assert.equal(canReveal(free, who("head")), false, "руководитель в обход очереди");
  assert.equal(canReveal(free, who("manager")), false);

  const managers = { assigned_staff_id: "m1" };
  assert.equal(canReveal(managers, who("manager", "m1")), true, "свой лид");
  assert.equal(canReveal(managers, who("manager", "m2")), false, "чужой лид");
  assert.equal(canReveal(managers, who("head")), true, "руководитель по взятому лиду");
});

/* ── 13.10.2026: тёплые лиды — тем, кто на месте; три сгоревших подряд ── */

test("днём лид — сначала тем, кто был активен за 30 минут", async () => {
  const { pickNext, activeNow } = await import("@/lib/admin/lead-queue");
  const now = new Date("2026-10-13T07:00:00Z");
  const fresh = "2026-10-13T06:45:00Z";
  const stale = "2026-10-13T06:00:00Z";
  const cands = [
    { id: "спит", taken: 0, missed: 0, lastOfferAt: null, activeAt: stale },
    { id: "на месте", taken: 5, missed: 2, lastOfferAt: null, activeAt: fresh },
  ];
  assert.equal(activeNow(fresh, now), true);
  assert.equal(activeNow(stale, now), false);
  assert.equal(activeNow(null, now), false);
  assert.equal(pickNext(cands, new Set(), now)?.id, "на месте", "активный — первым, хоть у него и больше");
  assert.equal(pickNext(cands, new Set())?.id, "спит", "без now — прежнее правило");
  // Внутри активных — прежнее правило честности.
  const two = [
    { id: "a", taken: 4, missed: 0, lastOfferAt: null, activeAt: fresh },
    { id: "b", taken: 1, missed: 1, lastOfferAt: null, activeAt: fresh },
    { id: "c", taken: 0, missed: 0, lastOfferAt: null, activeAt: null },
  ];
  assert.equal(pickNext(two, new Set(), now)?.id, "b");
  // Активный уже пропустил этот лид — дальше активных нет, идём ко всем.
  assert.equal(pickNext(two, new Set(["a", "b"]), now)?.id, "c");
});

test("никого на месте — как раньше", async () => {
  const { pickNext } = await import("@/lib/admin/lead-queue");
  const now = new Date("2026-10-13T07:00:00Z");
  const all = [
    { id: "x", taken: 3, missed: 0, lastOfferAt: null, activeAt: null },
    { id: "y", taken: 1, missed: 0, lastOfferAt: null },
  ];
  assert.equal(pickNext(all, new Set(), now)?.id, "y");
});

test("три сгоревших подряд за день — до конца дня из очереди", async () => {
  const { missStreak, benched, pickNext, STREAK_OUT } = await import("@/lib/admin/lead-queue");
  assert.equal(STREAK_OUT, 3);
  assert.equal(missStreak([]), 0);
  assert.equal(missStreak(["expired", "expired", "expired"]), 3);
  assert.equal(missStreak(["expired", "expired", "taken", "expired"]), 1, "взял — счёт с нуля");
  assert.equal(missStreak(["expired", "cancelled", "expired", null]), 2, "забрал владелец и действующее — мимо");
  assert.equal(benched({ streak: 2 }), false);
  assert.equal(benched({ streak: 3 }), true);
  const now = new Date("2026-10-13T07:00:00Z");
  const cands = [
    { id: "выпал", taken: 0, missed: 3, lastOfferAt: null, streak: 3, activeAt: "2026-10-13T06:59:00Z" },
    { id: "другой", taken: 9, missed: 0, lastOfferAt: null, streak: 0 },
  ];
  assert.equal(pickNext(cands, new Set(), now)?.id, "другой", "выпавший не получает, даже если на месте");
  assert.equal(pickNext([cands[0]], new Set(), now), null, "одни выпавшие — лид откроется всем");
});

test("очередь читает присутствие и сгоревшие за день; ночное правило не тронуто", () => {
  const store = readFileSync(new URL("../lib/admin/lead-queue-store.ts", import.meta.url), "utf8");
  assert.match(store, /pickNext\(candidates, new Set\(\), now\)/);
  assert.match(store, /pickNext\(candidates, tried, now\)/);
  for (const t of ["panel_presence", "panel_usage", "bot_seen_at"]) assert.ok(store.includes(t), t);
  assert.match(store, /streak === STREAK_OUT\) await noteBenched/);
  assert.match(store, /wants\(r\.notify_off as string\[\] \| null, "reports"\)/);
  assert.match(
    readFileSync(new URL("../app/api/telegram/webhook/route.ts", import.meta.url), "utf8"),
    /await noteBotSeen\(update\.callback_query\.from\.id\)/,
  );
});

/**
 * Владелец, 03.11.2026: «когда нерабочее время и приходит лид … свободный
 * менеджер не может оперативно его взять … из-за лимита. Поправь».
 */
test("нерабочее время: равная доля держит, только пока есть кому уступить, и не дольше 10 минут", () => {
  const now = new Date("2026-11-03T15:00:00Z"); // вторник, 20:00 по Ташкенту
  const opened = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  const over = { mine: 4, total: 6, people: 7 };
  const base = { role: "manager" as const, staffId: "d", offers: [], openedAt: opened(2), now };
  assert.equal(mayTake({ ...base, share: { ...over, othersAwake: 1 }, waitingSince: opened(2) }).ok, false, "коллега с меньшей долей на месте — уступить");
  assert.equal(mayTake({ ...base, share: { ...over, othersAwake: 0 }, waitingSince: opened(2) }).ok, true, "больше никого на месте — берёт тот, кто есть");
  assert.equal(mayTake({ ...base, share: { ...over, othersAwake: 2 }, waitingSince: opened(NIGHT_GRACE_MINUTES) }).ok, true, "ждёт 10 минут — берёт первый");
  assert.equal(shareBlocks({ mine: 0, total: 6, people: 7, othersAwake: 3 }, opened(1), now), false, "своя доля не взята — всегда можно");
});

test("нерабочее время: чужие полчаса очереди не держат — вечер, ночь, выходные", () => {
  const offers = (now: Date) => [{ staffId: "спит", expiresAt: new Date(now.getTime() + 20 * 60_000).toISOString(), outcome: null }];
  const take = (iso: string) => {
    const now = new Date(iso);
    return mayTake({ role: "manager", staffId: "на-месте", offers: offers(now), openedAt: null, now }).ok;
  };
  assert.equal(take("2026-11-03T06:00:00Z"), false, "вторник, 11:00 — дневная очередь как раньше");
  assert.equal(take("2026-11-03T14:30:00Z"), true, "вторник, 19:30");
  assert.equal(take("2026-11-02T02:00:00Z"), true, "понедельник, 07:00");
  assert.equal(take("2026-11-07T06:00:00Z"), true, "суббота, 11:00");
  assert.equal(isOffHours(new Date("2026-11-08T07:00:00Z")), true, "воскресенье");
  assert.equal(isOffHours(new Date("2026-11-04T07:00:00Z")), false, "среда, 12:00");
  // Кто на месте — считает хранилище: другие в очереди, активные за 30 минут, со своей долей не взятой.
  const store = read("lib/admin/lead-queue-store.ts");
  assert.match(store, /othersAwake: candidates\.filter\(\s*\(c\) => c\.id !== staffId && activeNow\(c\.activeAt, now\) && withinShare/);
  assert.match(read("lib/admin/ownership.ts"), /waitingSince: queue\.openedAt/);
});
