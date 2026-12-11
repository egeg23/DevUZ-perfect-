import assert from "node:assert/strict";
import { test } from "node:test";
import { scoutHostSmoke } from "@/lib/scout/host-smoke";
const env = { SCOUT_PROVIDER: "openai", SCOUT_OPENAI_REGION_VERIFIED: "1", SCOUT_OPENAI_DATA_VERIFIED: "1" };
const deny = async () => { throw new Error("unexpected network"); };
test("Scout host smoke refuses missing approvals, proxy, model and threshold drift before key lookup", async () => {
  for (const invalid of [{}, {...env, HTTPS_PROXY: "http://example.invalid"}, {...env, SCOUT_OPENAI_MODEL: "other"}, {...env, SCOUT_MIN_SCORE: "70"}]) {
    let reads = 0;
    const result = await scoutHostSmoke({ env: invalid, readKey: async () => { reads++; return "fake"; }, fetcher: deny });
    assert.equal(result.ok, false);
    assert.equal(reads, 0);
  }
});
test("Scout host smoke uses fixed synthetic requests, actual adapter and aggregate usage only", async () => {
  let calls = 0;
  const result = await scoutHostSmoke({ env, readKey: async () => "fake", fetcher: async (url, init) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, "gpt-5.4-mini");
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.match(body.input, /Нужен корпоративный сайт/);
    assert.doesNotMatch(body.input, /positive|negative|contract/);
    const verdicts = [80, 0, 25].map((score,i) => ({ key: "s"+i, score, category: i===2?"субподряд":"сайт", rationale:"synthetic" }));
    return Response.json({status:"completed", usage:{input_tokens:100,output_tokens:30,input_tokens_details:{cached_tokens:40}}, output:[{type:"message",content:[{type:"output_text",text:JSON.stringify({verdicts})}]}]});
  }});
  assert.equal(calls, 1);
  assert.deepEqual(result, {ok:true,model:"gpt-5.4-mini",verdicts:3,usageResponses:1,input_tokens:60,output_tokens:30,cache_read_tokens:40,cache_write_tokens:0});
});
test("Scout host smoke hides arbitrary key and transport errors", async () => {
  const keyError = await scoutHostSmoke({env, readKey: deny, fetcher: deny});
  assert.deepEqual(keyError,{ok:false,reason:"key_unavailable"});
  const result = await scoutHostSmoke({env,readKey:async()=>"fake",fetcher:async()=>{throw new Error("secret text");}});
  assert.deepEqual(result,{ok:false,reason:"unknown"});
  const denied = await scoutHostSmoke({env,readKey:async()=>"fake",fetcher:async()=>new Response("private response",{status:403})});
  assert.deepEqual(denied,{ok:false,reason:"openai_http_403"});
});
