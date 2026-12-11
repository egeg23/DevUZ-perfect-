import { classifyOpenAi, prepareScoutBatch, SCOUT_OPENAI_MODEL, scoutOpenAiApproved } from "@/lib/scout/openai-classify";
import { SCOUT_OPENAI_SYSTEM } from "@/lib/scout/prompt";
import { scoutUsage } from "@/lib/scout/usage";
import { safeRetryReason } from "@/lib/scout/buffer";

// Fixed synthetic probes only. No caller-supplied text, Telegram or database writes.
const fixtures = [
  { key: "positive", text: "Нужен корпоративный сайт под ключ. Ищем студию, бюджет есть.", expected: true },
  { key: "negative", text: "Предлагаем разработку сайтов, ищем клиентов.", expected: false },
  { key: "contract", text: "Наше агентство ищет подрядчика на оплачиваемый проект по разработке сайта.", expected: true },
];
type Options = {
  env: Record<string, string | undefined>;
  readKey: () => Promise<string | null>;
  fetcher?: typeof fetch;
};
export async function scoutHostSmoke({ env, readKey, fetcher }: Options) {
  const fail = (reason: string) => ({ ok: false as const, reason });
  // Never manufacture attestations or clear inherited proxy variables.
  if (!scoutOpenAiApproved(env)) return fail("activation_gate");
  if ((env.SCOUT_OPENAI_MODEL || SCOUT_OPENAI_MODEL) !== SCOUT_OPENAI_MODEL) return fail("model_mismatch");
  if (env.SCOUT_MIN_SCORE?.trim() && Number(env.SCOUT_MIN_SCORE) !== 60) return fail("threshold_mismatch");
  let key: string | null;
  try { key = await readKey(); } catch { return fail("key_unavailable"); }
  if (!key?.trim()) return fail("key_unavailable");
  const prepared = prepareScoutBatch(fixtures.map(({key,text}) => ({key,text})));
  const totals = { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0 };
  let usageResponses = 0;
  try {
    const verdicts = prepared.restore(await classifyOpenAi({
      key, system: SCOUT_OPENAI_SYSTEM, batch: prepared.batch, model: SCOUT_OPENAI_MODEL, fetcher,
      onUsage(raw) {
        usageResponses++;
        const counts = scoutUsage(raw);
        totals.input_tokens += counts.input_tokens;
        totals.output_tokens += counts.output_tokens;
        totals.cache_read_tokens += counts.cache_read_tokens;
        totals.cache_write_tokens += counts.cache_write_tokens;
      },
    }));
    const matched = verdicts.filter(v => fixtures.find(f => f.key === v.key)?.expected ===
      (v.score >= 60 || v.category === "субподряд")).length;
    if (verdicts.length !== fixtures.length || matched !== fixtures.length) return fail("verdict_mismatch");
    if (!usageResponses || totals.input_tokens + totals.cache_read_tokens <= 0 || totals.output_tokens <= 0) return fail("usage_missing");
    return { ok: true as const, model: SCOUT_OPENAI_MODEL, verdicts: verdicts.length, usageResponses, ...totals };
  } catch (error) { return fail(safeRetryReason(error)); }
}
