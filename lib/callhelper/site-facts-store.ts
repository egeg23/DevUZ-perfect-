/**
 * DevUz CallHelper — чтение сайта компании для суфлёра (логика —
 * site-facts.ts). Сеть — только дорогой аудита (lib/audit/fetch.ts: probe и
 * safeBytes, каждый адрес и редирект проверяются, внутренние сети закрыты):
 * адрес вписывает колл-центр, и он может вести куда угодно. Страницы — по
 * одной, с общим сроком: это чужой сайт. Расход модели пишется в
 * model_usage с меткой «callhelper», как подсказки.
 */
import { probe, safeBytes } from "@/lib/audit/fetch";
import { modelTroubleSays } from "@/lib/model-trouble";
import { anthropic } from "@/lib/model-road";
import { collectOpenAi, useOpenAi } from "@/lib/callhelper/openai-model";
import { pageText } from "@/lib/proto/collect";
import { CALLHELPER_SITE_MODEL, SITE_SYSTEM, SITE_TEXT_MIN, checkFacts, jsonOf, pickPages, sitePrompt } from "@/lib/callhelper/site-facts";

/** Весь обход не дольше: кабинет ждёт ответа. */
const READ_BUDGET_MS = 30_000;
const PAGE_MAX_BYTES = 512 * 1024;

export type SiteFactsResult = { site: string; about: string[] } | { error: "site_unreachable" | "site_empty" };

export type AskSite = (prompt: string) => Promise<string | null>;

const askModel: AskSite = async (prompt) => {
  if (useOpenAi()) return collectOpenAi("site", SITE_SYSTEM, prompt, 4500, 30_000);
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const response = await anthropic("callhelper").messages.create({
      model: CALLHELPER_SITE_MODEL,
      // 40 фактов по-русски с JSON — около 3 000 токенов: 2 500 обрывали ответ.
      max_tokens: 4500,
      system: SITE_SYSTEM,
      messages: [{ role: "user", content: prompt }],
    });
    if (response.stop_reason === "refusal") return null;
    return response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  } catch (error) {
    console.error("CallHelper: сайт компании не разобран —", modelTroubleSays(error));
    return null;
  }
};

export async function readCompanySite(url: string, ask: AskSite = askModel): Promise<SiteFactsResult> {
  const deadline = Date.now() + READ_BUDGET_MS;
  let home;
  try {
    home = await probe(url, { browser: true });
  } catch {
    return { error: "site_unreachable" };
  }
  if (home.status >= 400) return { error: "site_unreachable" };

  const pages = [{ url: home.finalUrl, text: pageText(home.html) }];
  for (const href of pickPages(home.html, home.finalUrl)) {
    if (Date.now() > deadline) break;
    try {
      const r = await safeBytes(href, { maxBytes: PAGE_MAX_BYTES, accept: "text/html,*/*", browser: true });
      if (r.status >= 400) continue;
      const text = pageText(r.bytes.toString("utf8"));
      if (text.length >= SITE_TEXT_MIN) pages.push({ url: href, text });
    } catch {
      // Страница не отдалась — читаем остальные.
    }
  }

  const source = pages.map((p) => p.text).join("\n");
  if (source.trim().length < SITE_TEXT_MIN) return { error: "site_empty" };
  const answer = await ask(sitePrompt(pages));
  const about = answer ? checkFacts(jsonOf(answer), source) : [];
  if (!about.length) return { error: "site_empty" };
  return { site: home.finalUrl, about };
}
