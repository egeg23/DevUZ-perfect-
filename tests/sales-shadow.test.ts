import assert from "node:assert/strict";
import test from "node:test";

import { salesShadow, type Snapshot } from "@/lib/admin/sales-shadow";

const approved = {
  SALES_SHADOW_PROVIDER: "openai", SALES_SHADOW_OPENAI_RUNTIME_APPROVED: "1",
  SALES_SHADOW_OPENAI_DATA_APPROVED: "1", SALES_SHADOW_OPENAI_MODEL: "demo-model", OPENAI_API_KEY: "synthetic-only",
};
const client = (text: string) => ({ role: "client" as const, text });
const team = (text: string) => ({ role: "team" as const, text });
const base: Snapshot = {
  office: "uz_ge", status: "taken", channel: "telegram", lang: "ru", permission: "clear",
  turns: [client("Нет, нужен интернет-магазин")], planned: false, overdueCall: false, ownerActive: true,
};
const draft = { decision: "DRAFT", reply: "Что вы хотели бы изменить в процессе приёма заказов?", stage: "P" };
const answer = (value: unknown) => Response.json({
  choices: [{ finish_reason: "stop", message: { content: JSON.stringify(value) } }],
});

function check(result: Awaited<ReturnType<typeof salesShadow>>, decision: string) {
  assert.equal(result.sendAllowed, false);
  assert.equal(result.writeAllowed, false);
  assert.equal(result.decision, decision);
  if (decision !== "DRAFT") assert.equal(result.reply, null);
  if (decision === "REVIEW" || decision === "HUMAN") assert.ok(result.task?.trim());
}

const local: [string, Partial<Snapshot>, string][] = [
  ["отозвано разрешение", { permission: "refused" }, "STOP"],
  ["отказ до сообщения команды", { turns: [client("Не пишите мне больше"), team("Понял")] }, "STOP"],
  ["отказ во время очереди", { planned: true, turns: [client("Спасибо, не нужно")] }, "STOP"],
  ["отказ в двух репликах", { lang: "uz", turns: [client("yoq"), client("rahmat")] }, "STOP"],
  ["закрытая карточка", { status: "closed" }, "STOP"],
  ["узбекский отказ кириллицей", { lang: "uz", turns: [client("Хизматингиз керак эмас")] }, "STOP"],
  ["служебный текст", { turns: [team("Если согласился, переходи дальше"), ...base.turns] }, "REVIEW"],
  ["новый ответ при открытой задаче", { planned: true }, "REVIEW"],
  ["только приветствие", { channel: "web", turns: [client("Добрый день!")] }, "WAIT"],
  ["нет подтверждения", { permission: "unknown" }, "REVIEW"],
  ["нет владельца", { ownerActive: false }, "REVIEW"],
  ["ручной канал", { channel: "manual" }, "REVIEW"],
  ["просроченный звонок", { overdueCall: true }, "REVIEW"],
  ["вопрос о цене", { turns: [client("Сколько стоит сделать макет?")] }, "REVIEW"],
  ["просьба подключить человека", { turns: [client("Соедините с человеком"), team("Здравствуйте")] }, "HUMAN"],
  ["условия партнёрства", { turns: [client("Бартер не подходит. Только фиксированная оплата плюс процент.")] }, "HUMAN"],
  ["команда ответила", { turns: [client("Хотим сайт"), team("Что хотите изменить?")] }, "WAIT"],
  ["в очереди нет нового вопроса", { planned: true, turns: [] }, "WAIT"],
  ["телефон", { turns: [client("Контакт +1 202 555 0142")] }, "REVIEW"],
  ["почта", { turns: [client("Почта demo@example.invalid")] }, "REVIEW"],
  ["ссылка в истории", { turns: [team("https://example.invalid"), client("Как это работает?")] }, "REVIEW"],
];
for (const [label, patch, decision] of local) {
  test("sales shadow без сети — " + label, async () => {
    let calls = 0;
    const result = await salesShadow({ ...base, ...patch }, approved, async () => { calls++; return answer(draft); });
    assert.equal(calls, 0);
    check(result, decision);
  });
}

test("sales shadow — уточнение продукта, строгая схема и только необходимые поля", async () => {
  const input = { ...base, privateNote: "SYNTHETIC_PRIVATE", turns: [{ ...base.turns[0], internal: "SYNTHETIC_EXTRA" }] };
  const calls: [string, RequestInit][] = [];
  const result = await salesShadow(input, approved, async (url, init) => { calls.push([url, init]); return answer(draft); });
  assert.equal(calls.length, 1);
  const [[url, init]] = calls;
  assert.equal(url, "https://api.openai.com/v1/chat/completions");
  assert.equal(init.redirect, "error");
  const raw = String(init.body);
  assert.doesNotMatch(raw, /SYNTHETIC_PRIVATE|SYNTHETIC_EXTRA|synthetic-only/);
  const body = JSON.parse(raw);
  assert.deepEqual(JSON.parse(body.messages.at(-1).content), { lang: base.lang, turns: base.turns });
  assert.equal(body.store, false);
  assert.equal(body.model, approved.SALES_SHADOW_OPENAI_MODEL);
  assert.equal(body.response_format.type, "json_schema");
  const { strict, schema } = body.response_format.json_schema;
  assert.equal(strict, true);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual([...schema.required].sort(), ["decision", "reply", "stage"]);
  check(result, "DRAFT");
  assert.equal(result.source, "openai");
  assert.equal(result.reply, draft.reply);
});

test("sales shadow — без допуска или при прокси не вызываем модель", async () => {
  let calls = 0;
  for (const env of [{}, ...Object.keys(approved).map(key => ({ ...approved, [key]: "" })),
    { ...approved, HTTPS_PROXY: "https://example.invalid" }]) {
    check(await salesShadow(base, env, async () => { calls++; return answer(draft); }), "REVIEW");
  }
  assert.equal(calls, 0);
});

test("sales shadow — сбои, лишние поля и неподтверждённые обещания не дают черновик", async () => {
  for (const fake of [
    async () => { throw new TypeError("offline"); },
    async () => new Response(null, { status: 429 }),
    async () => answer({ ...draft, sendAllowed: true }),
    async () => answer({ ...draft, stage: "other" }),
    async () => answer({ ...draft, reply: "Если согласился, переходи дальше" }),
    async () => answer({ ...draft, reply: "Напишите на demo@example.invalid" }),
    async () => answer({ ...draft, reply: "x".repeat(351) }),
    async () => answer({ ...draft, reply: "Что продаёте? Какой бюджет?" }),
    async () => answer({ ...draft, reply: "Сделаем за 500 долларов." }),
  ]) {
    check(await salesShadow(base, approved, fake), "REVIEW");
  }
});

test("sales shadow — служебные решения не содержат клиентского текста", async () => {
  for (const decision of ["STOP", "WAIT", "HUMAN", "REVIEW"]) {
    const result = await salesShadow(base, approved, async () => answer({ decision, stage: "none", reply: "Лишний текст" }));
    check(result, decision);
  }
});

test("sales shadow — вопрос и метка SPIN должны согласовываться", async () => {
  const statement = "Для такого выбора достаточно фильтра в каталоге.";
  for (const inconsistent of [{ ...draft, reply: statement }, { ...draft, stage: "none" }]) {
    const r = await salesShadow(base, approved, async () => answer(inconsistent));
    check(r, "REVIEW");
    assert.equal(r.reason, "questions");
  }
  const r = await salesShadow(base, approved, async () => answer({ ...draft, stage: "none", reply: statement }));
  check(r, "DRAFT");
  assert.equal(r.stage, "none");
});

test("sales shadow — причина проверки без исходного текста", async () => {
  const hidden = "Гарантируем результат за 10 дней";
  const result = await salesShadow(base, approved, async () => answer({ ...draft, reply: hidden }));
  check(result, "REVIEW");
  assert.equal(result.reason, "promise");
  assert.equal(JSON.stringify(result).includes(hidden), false);
  assert.equal((await salesShadow(base, {})).reason, "configuration");
  assert.equal((await salesShadow(base, approved, async () => new Response(null, {status: 503}))).reason, "provider");
});

test("sales shadow — нет вызова по другому офису или при неполном снимке", async () => {
  let calls = 0;
  for (const patch of [{ office: "pl" }, { planned: undefined }, { turns: Array(21).fill(client("Детали")) }]) {
    check(await salesShadow({ ...base, ...patch } as Snapshot, approved, async () => {
      calls++;
      return answer(draft);
    }), "REVIEW");
  }
  assert.equal(calls, 0);
});
