/** model_usage stores uncached input separately from cache reads.
 * The Responses API reports total input, including cached tokens.
 */
export function scoutUsage(usage: Record<string, unknown>) {
  const count = (value: unknown) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
  const total = count(usage.input_tokens);
  const details = usage.input_tokens_details as Record<string, unknown> | undefined;
  const cached = Math.min(total, count(details?.cached_tokens));
  return {
    input_tokens: total - cached,
    output_tokens: count(usage.output_tokens),
    cache_read_tokens: cached,
    cache_write_tokens: 0,
  };
}
