import { test } from "node:test";
import assert from "node:assert/strict";
import { openAiHint } from "../lib/callhelper/openai-hint";

const sse = (e: object) => "data: " + JSON.stringify(e) + "\n\n";
const opts = {key:"test-key", system:"system", prompt:"prompt", maxTokens:64};
function mock(events: object[], status=200): typeof fetch {
  return async () => new Response(events.map(sse).join(""),{status});
}
async function collect(fetcher: typeof fetch) {
  let out = "";
  for await (const d of openAiHint({...opts,fetcher})) out += d;
  return out;
}
test("OpenAI preserves streaming text and usage", async () => {
  let used = false;
  const stream = openAiHint({...opts,fetcher:mock([
    {type:"response.output_text.delta",delta:"Добрый "},
    {type:"response.output_text.delta",delta:"день"},
    {type:"response.completed",response:{usage:{input_tokens:12,output_tokens:3}}}
  ]),onUsage: u => { assert.equal(u.output_tokens,3); used=true; }});
  assert.deepEqual(await stream.next(),{value:"Добрый ",done:false});
  assert.deepEqual(await stream.next(),{value:"день",done:false});
  assert.equal((await stream.next()).done,true);
  assert.equal(used,true);
});
test("OpenAI rejects interrupted and refused streams", async () => {
  await assert.rejects(collect(mock([{type:"response.output_text.delta",delta:"часть"}])), /interrupted/);
  await assert.rejects(collect(mock([{type:"response.incomplete"}])), /incomplete/);
  await assert.rejects(collect(mock([],401)), /401/);
});
test("OpenAI sends bounded requests to official API", async () => {
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(url,"https://api.openai.com/v1/responses");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model,"gpt-5.4-mini");
    assert.equal(body.store,false);
    assert.equal(body.stream,true);
    assert.equal(body.max_output_tokens,64);
    return new Response(sse({type:"response.completed"}));
  };
  assert.equal(await collect(fetcher),"");
});
