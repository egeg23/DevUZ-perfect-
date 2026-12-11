// Run inside the web container; only fixed boolean fields, no network or Vault.
const env = process.env;
const enabled = env.LLM_RESERVE === "on";
const runtime = env.LLM_RESERVE_RUNTIME_APPROVED === "1";
const data = env.LLM_RESERVE_DATA_APPROVED === "1";
const proxy = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]
  .some(k => Boolean(env[k]?.trim()));
const sites = (env.LLM_RESERVE_SITES ?? "").split(",").some(s => Boolean(s.trim()));
console.log("LLM_RESERVE_RUNTIME_EVIDENCE " + JSON.stringify({
  enabled, runtime, data, proxy, sites,
  localGateOpen: enabled && runtime && data && !proxy,
}));
