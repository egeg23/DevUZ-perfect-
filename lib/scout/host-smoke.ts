import { classifyOpenAi, prepareScoutBatch, SCOUT_OPENAI_MODEL, scoutOpenAiGateFailure } from "@/lib/scout/openai-classify";
import { SCOUT_OPENAI_SYSTEM } from "@/lib/scout/prompt";
import { scoutUsage } from "@/lib/scout/usage";
import { safeRetryReason } from "@/lib/scout/buffer";
import { createScoutJournal } from "@/lib/scout/journal";
import { accessSync, constants } from "node:fs";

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
  checkQueue?: (env: Record<string, string | undefined>) => void;
};

/** Read-only preflight using the worker journal constructor. No records are
 * decrypted, created, or removed. Does not prove durable storage or key continuity. */
export function checkScoutHostQueue(env: Record<string, string | undefined>): void {
  const directory = env.SCOUT_QUEUE_DIR || "";
  const journal = createScoutJournal(directory, env.SCOUT_QUEUE_KEY || "");
  accessSync(directory, constants.R_OK | constants.W_OK | constants.X_OK);
  if (!journal.hasCapacity()) throw new Error("scout queue: no free capacity");
}

export async function scoutHostSmoke({ env, readKey, fetcher, checkQueue = checkScoutHostQueue }: Options) {
  const fail = (reason: string) => ({ ok: false as const, reason });
  // Never manufacture attestations or clear inherited proxy variables.
  const gateFailure = scoutOpenAiGateFailure(env);
  if (gateFailure) return fail(gateFailure);
  // A model-only success must not hide a queue that prevents worker startup.
  try { checkQueue(env); } catch { return fail("queue_unavailable"); }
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
    const matched = verdicts.filter(v => {
      const fixture = fixtures.find(f => f.key === v.key);
      if (!fixture || fixture.expected !== (v.score >= 60 || v.category === "субподряд")) return false;
      // A high-scoring generic lead cannot prove the subcontract exception.
      // Likewise an ordinary lead must pass by score, not by an incorrect category.
      return fixture.key === "contract" ? v.category === "субподряд" :
        v.category !== "субподряд";
    }).length;
    if (verdicts.length !== fixtures.length || matched !== fixtures.length) return fail("verdict_mismatch");
    if (!usageResponses || totals.input_tokens + totals.cache_read_tokens <= 0 || totals.output_tokens <= 0) return fail("usage_missing");
    return { ok: true as const, model: SCOUT_OPENAI_MODEL, verdicts: verdicts.length, usageResponses, ...totals };
  } catch (error) { return fail(safeRetryReason(error)); }
}
