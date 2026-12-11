import assert from "node:assert/strict";
import { test } from "node:test";
import { scoutHostSmoke, checkScoutHostQueue } from "@/lib/scout/host-smoke";
import { chmodSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const queueReady = () => {};
const env = { SCOUT_PROVIDER: "openai", SCOUT_OPENAI_REGION_VERIFIED: "1", SCOUT_OPENAI_DATA_VERIFIED: "1" };
const deny = async () => { throw new Error("unexpected network"); };
test("Scout host smoke refuses missing approvals, proxy, model and threshold drift before key lookup", async () => {
  for (const invalid of [{}, {...env, HTTPS_PROXY: "http://example.invalid"}, {...env, SCOUT_OPENAI_MODEL: "other"}, {...env, SCOUT_MIN_SCORE: "70"}]) {
    let reads = 0;
    const result = await scoutHostSmoke({ env: invalid, checkQueue: () => { throw new Error("unexpected queue check"); }, readKey: async () => { reads++; return "fake"; }, fetcher: deny });
    assert.equal(result.ok, false);
    assert.equal(reads, 0);
  }
});
test("Scout host smoke uses fixed synthetic requests, actual adapter and aggregate usage only", async () => {
  let calls = 0;
  const result = await scoutHostSmoke({ env, checkQueue: queueReady, readKey: async () => "fake", fetcher: async (url, init) => {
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
  const keyError = await scoutHostSmoke({env, checkQueue: queueReady, readKey: deny, fetcher: deny});
  assert.deepEqual(keyError,{ok:false,reason:"key_unavailable"});
  const result = await scoutHostSmoke({env,checkQueue:queueReady,readKey:async()=>"fake",fetcher:async()=>{throw new Error("secret text");}});
  assert.deepEqual(result,{ok:false,reason:"unknown"});
  const denied = await scoutHostSmoke({env,checkQueue:queueReady,readKey:async()=>"fake",fetcher:async()=>new Response("private response",{status:403})});
  assert.deepEqual(denied,{ok:false,reason:"openai_http_403"});
});

test("Scout host smoke blocks API and key lookup if durable queue is unavailable", async () => {
  let reads = 0;
  let calls = 0;
  for (const options of [
    {},
    { checkQueue: () => { throw new Error("private path or key"); } },
  ]) {
    const result = await scoutHostSmoke({
      env, ...options,
      readKey: async () => { reads++; return "fake"; },
      fetcher: async () => { calls++; return new Response(); },
    });
    assert.deepEqual(result, { ok: false, reason: "queue_unavailable" });
  }
  assert.equal(reads, 0);
  assert.equal(calls, 0);
});

test("Scout host queue preflight checks actual private directory and key format without writing records", () => {
  const directory = mkdtempSync(join(tmpdir(), "scout-host-queue-"));
  try {
    chmodSync(directory, 0o700);
    const config = { SCOUT_QUEUE_DIR: directory, SCOUT_QUEUE_KEY: "ab".repeat(32) };
    assert.doesNotThrow(() => checkScoutHostQueue(config));
    assert.deepEqual(readdirSync(directory), []);
    assert.throws(() => checkScoutHostQueue({ ...config, SCOUT_QUEUE_KEY: "invalid" }));
    assert.throws(() => checkScoutHostQueue({ ...config, SCOUT_QUEUE_DIR: join(directory, "missing") }));
    chmodSync(directory, 0o755);
    assert.throws(() => checkScoutHostQueue(config));
    assert.deepEqual(readdirSync(directory), []);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Scout host smoke rejects high-scoring subcontract misclassified as ordinary lead and category swaps", async () => {
  for (const verdicts of [
    [{score:80,category:"сайт"},{score:0,category:"другое"},{score:90,category:"сайт"}],
    [{score:25,category:"субподряд"},{score:0,category:"другое"},{score:25,category:"субподряд"}],
    [{score:59,category:"сайт"},{score:0,category:"другое"},{score:25,category:"субподряд"}],
  ]) {
    let calls = 0;
    const result = await scoutHostSmoke({ env, checkQueue: queueReady, readKey: async () => "fake", fetcher: async () => {
      calls++;
      return Response.json({status:"completed",usage:{input_tokens:100,output_tokens:30},
        output:[{type:"message",content:[{type:"output_text",text:JSON.stringify({verdicts:verdicts.map((v,i)=>({...v,key:"s"+i,rationale:"synthetic"}))})}]}]});
    }});
    assert.equal(calls,1);
    assert.deepEqual(result,{ok:false,reason:"verdict_mismatch"});
  }
});
