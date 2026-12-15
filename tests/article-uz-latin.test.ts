import { test } from "node:test";
import assert from "node:assert/strict";
import { checkArticle, cyrillicWords, latinizeUz, uzLatinWord } from "@/lib/marketing/article-check";
import type { MarketingTopic } from "@/content/marketing-topics";

// 15.12.2026: статья о Яндексе не вышла — узбекская версия трижды пришла с
// «Яндекс» кириллицей, а проверка не говорила модели, какое слово чинить.

test("проверка называет слова кириллицей", () => {
  const topic = { key: "t", query: {} } as unknown as MarketingTopic;
  const problems = checkArticle(topic, "uz", {
    title: "Kofexona uchun Яндекс",
    description: "x",
    paragraphs: ["Яндексда reklama"],
    tips: [],
  });
  const line = problems.map((p) => p.text).find((t) => t.includes("кириллица"));
  assert.ok(line?.includes("Яндекс") && line.includes("Яндексда"), line);
});

test("слово кириллицей — латиницей, бренды своим написанием", () => {
  assert.equal(uzLatinWord("Яндексда"), "Yandexda");
  assert.equal(uzLatinWord("ўқиш"), "o'qish");
  assert.equal(uzLatinWord("Ғалаба"), "G'alaba");
  assert.deepEqual(cyrillicWords("a Яндекс b Яндекс в"), ["Яндекс", "в"]);
});

test("латиница кодом — только при нескольких словах", () => {
  const few = latinizeUz({ title: "Яндекс", description: "ok", paragraphs: ["Яндексда bor"], tips: ["t"] });
  assert.deepEqual(few, { title: "Yandex", description: "ok", paragraphs: ["Yandexda bor"], tips: ["t"] });
  assert.equal(latinizeUz({ title: "a", description: "b", paragraphs: ["c"], tips: [] }), null);
  const many = "бир икки уч тўрт беш олти етти саккиз тўққиз";
  assert.equal(latinizeUz({ title: many, description: "", paragraphs: [], tips: [] }), null);
});

test("свип статей чинит узбекскую кириллицу кодом после попыток", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync("lib/marketing/articles-run.ts", "utf8");
  assert.match(src, /latinizeUz\(lastText\)/);
});
