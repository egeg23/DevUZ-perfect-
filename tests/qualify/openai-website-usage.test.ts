import assert from "node:assert/strict";
import test from "node:test";
import { websiteUsageRow } from "@/lib/qualify/openai-website-usage";

test("site usage: cache hits are counted once, actual model and road are preserved", () => {
  assert.deepEqual(websiteUsageRow("synthetic-actual", {
    prompt_tokens: 120, completion_tokens: 15, prompt_tokens_details: { cached_tokens: 80 },
    synthetic_private_field: "must never be stored",
  }), {
    site: "qualify-chat", model: "synthetic-actual", road: "openai",
    input_tokens: 40, output_tokens: 15, cache_write_tokens: 0, cache_read_tokens: 80,
  });
  assert.equal(websiteUsageRow("synthetic", { prompt_tokens: 10, completion_tokens: 2 })?.input_tokens, 10);
});

test("site usage: missing or impossible counts do not create fictitious rows", () => {
  for (const usage of [
    {}, { prompt_tokens: -1, completion_tokens: 0 },
    { prompt_tokens: 10, completion_tokens: 2, prompt_tokens_details: { cached_tokens: 11 } },
    { prompt_tokens: "10", completion_tokens: 2 },
    { prompt_tokens: 1.5, completion_tokens: 2 },
    { prompt_tokens: 2147483648, completion_tokens: 2 },
  ]) assert.equal(websiteUsageRow("synthetic", usage), null);
});
