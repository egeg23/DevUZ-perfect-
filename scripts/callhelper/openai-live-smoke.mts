import { EXAMPLE_SCRIPT } from "@/lib/callhelper/script";
import { collectOpenAi } from "@/lib/callhelper/openai-model";
import { suggest, suggestStream } from "@/lib/callhelper/suggest";
import { importScriptFile } from "@/lib/callhelper/script-import-store";
import { readCompanySite } from "@/lib/callhelper/site-facts-store";

if (!process.env.OPENAI_API_KEY) throw new Error("The smoke runner has no key");
const time = () => performance.now();
const ms = (since: number) => Math.round(time() - since);
const client = [{ who: "client", text: "Это дороговато для меня, платить сразу неудобно." }] as const;

async function run(label: string, smoke: () => Promise<boolean>) {
  const start = time();
  try {
    const ok = await smoke();
    console.log(JSON.stringify({ task: label, ok, ms: ms(start) }));
    if (!ok) process.exitCode = 1;
  } catch {
    console.error(label + ": smoke raised an error");
    process.exitCode = 1;
  }
}

await run("streaming hint", async () => {
  const start = time();
  let code: number | undefined;
  let delta: number | undefined;
  let model = false;
  for await (const event of suggestStream(EXAMPLE_SCRIPT, client)) {
    if ("source" in event && event.source === "code") code ??= ms(start);
    if ("delta" in event) delta ??= ms(start);
    if ("source" in event && event.source === "model") model = true;
  }
  console.log(JSON.stringify({ firstCodeMs: code, firstDeltaMs: delta, finalWasModel: model }));
  return code !== undefined && delta !== undefined && model;
});

await run("ordinary hint", async () => (await suggest(EXAMPLE_SCRIPT, client)).source === "model");

await run("objection classifier", async () =>
  (await collectOpenAi("label", "Выбери из списка Дорого, Нет времени, Нет. Ответь одним названием.", "Мне это по карману не потянуть.", 64, 1400))
    ?.toLowerCase().includes("дорого") === true);

await run("scenario import", async () => {
  const source = Buffer.from(`Продукт: кухни на заказ. Цель звонка: записать на бесплатный замер.
Приветствие: Здравствуйте, меня зовут Анна, студия кухонь Дом. Разговор записывается.
Уточнение: Подскажите, пожалуйста, какой формы у вас кухня?
Запись: Мастер приедет на бесплатный замер. Вам удобнее завтра утром или после обеда?
Возражение: Дорого. Ответ: Понимаю. Замер бесплатный, мастер посчитает точную цену.`);
  const result = await importScriptFile(source, "txt", "smoke.txt");
  if ("error" in result) console.log("scenario import verdict: " + result.error);
  return !("error" in result) && result.found.stages >= 2;
});

await run("public site analysis", async () => {
  const result = await readCompanySite("https://devuz.studio/ru/callhelper");
  if ("error" in result) console.log("site analysis verdict: " + result.error);
  return !("error" in result) && result.about.length > 0;
});
