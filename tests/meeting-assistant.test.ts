import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { validateDraft, enqueue, processJob, startWorker, liveAdapter } from '../scripts/meeting-assistant/assistant.mjs';

const transcript = 'Павел согласен подготовить смету к четвергу. Мария согласен проверить бюджет. Нужно уточнить время созвона.';
const raw = {tasks:[
  {title:'Подготовить смету',body:'Смета для тестового проекта',assignee:'lead',dueText:'к четвергу',evidence:'Павел согласен подготовить смету к четвергу.'},
  {title:'Проверить бюджет',body:'',assignee:'owner',dueText:null,evidence:'Мария согласен проверить бюджет.'},
  {title:'Уточнить время созвона',body:'',assignee:'lead',dueText:'завтра',evidence:'Нужно уточнить время созвона.'}
]};
const aliases = {owner:['Мария'],lead:['Павел']};
const deps = {aliases,transcribe:async()=>transcript,extract:async()=>raw};
const fakeMediaCheck = () => {};

test('evidence, roles, deadline and deduplication are validated; everything remains draft',()=>{
  const tasks=validateDraft({tasks:[...raw.tasks,raw.tasks[0]]},transcript,aliases);
  assert.deepEqual(tasks.map(t=>[t.assignee,t.dueText,t.status]),[
    ['lead','к четвергу','review_required'],['owner',null,'review_required'],['unassigned',null,'review_required']]);
  assert.throws(()=>validateDraft({tasks:[{...raw.tasks[0],evidence:'невозможная цитата'}]},transcript,aliases),/Цитата/);
  assert.throws(()=>validateDraft({tasks:[{...raw.tasks[0],assignee:'random'}]},transcript,aliases),/поля/);
});

test('queue is consent gated, same audio cannot switch project, readback has no whole transcript; duplicate does not invoke model',async()=>{
  const root=await mkdtemp(join(tmpdir(),'devuz-meeting-'));
  try{
    const audio=join(root,'fake.m4a'); await writeFile(audio,'synthetic audio bytes');
    await assert.rejects(enqueue({root,recording:audio,project:'DEMO',check:fakeMediaCheck}),/согласие/);
    const job=await enqueue({root,recording:audio,project:'DEMO',consent:true,check:fakeMediaCheck});
    assert.equal(job.status,'queued');
    await assert.rejects(enqueue({root,recording:audio,project:'ANOTHER',consent:true,check:fakeMediaCheck}),/другому проекту/);
    let stt=0;
    const services={...deps,transcribe:async()=>{stt++;return transcript;}};
    assert.equal((await processJob(root,job.id,services)).status,'preview');
    assert.equal((await processJob(root,job.id,services)).status,'duplicate');
    assert.equal(stt,1);
    const data=JSON.parse(await readFile(join(root,'outbox',job.id+'.json'),'utf8'));
    assert.equal(data.project,'DEMO');assert.equal(data.tasks.length,3);assert.equal('transcript' in data,false);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('bad model response does not write a draft; same job is retriable manually',async()=>{
  const root=await mkdtemp(join(tmpdir(),'devuz-meeting-'));
  try{
    const audio=join(root,'mock.wav');await writeFile(audio,'synthetic wav');
    const job=await enqueue({root,recording:audio,project:'DEMO',consent:true,check:fakeMediaCheck});
    await assert.rejects(processJob(root,job.id,{...deps,extract:async()=>({tasks:[{...raw.tasks[0],evidence:'hallucinated'}]})}),/Цитата/);
    assert.deepEqual(await readdir(join(root,'outbox')),[]);
    assert.equal((await processJob(root,job.id,deps)).status,'preview');
  }finally{await rm(root,{recursive:true,force:true});}
});

test('worker responds to a file-system event for a ready manifest',async()=>{
  const root=await mkdtemp(join(tmpdir(),'devuz-meeting-'));
  let worker: Awaited<ReturnType<typeof startWorker>>|undefined;
  try{
    let observed='';
    worker=await startWorker(root,deps,{onResult:r=>{observed=r.status}});
    const file=join(root,'mock.m4a');await writeFile(file,'synthetic event');
    await enqueue({root,recording:file,project:'DEMO',consent:true,check:fakeMediaCheck});
    for(let i=0;i<60&&!observed;i++)await sleep(50);
    assert.equal(observed,'preview');
  }finally{worker?.close();await rm(root,{recursive:true,force:true});}
});

test('live adapter refuses unapproved host and uses documented endpoints with strict review-only schema',async()=>{
  assert.throws(()=>liveAdapter({apiKey:'fake',approvedHost:false}),/согласованном/);
  const calls:string[]=[];
  const fetcher: typeof fetch = async (input,init) => {
    const url=String(input);calls.push(url);
    if(url.endsWith('/audio/transcriptions')){
      assert.equal((init?.body as FormData).get('model'),'gpt-transcribe');
      assert.equal((init?.body as FormData).get('response_format'),'text');
      return new Response(transcript);
    }
    const body=JSON.parse(String(init?.body));
    assert.equal(body.store,false);assert.equal(body.text.format.strict,true);
    return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(raw)}]}]});
  };
  const api=liveAdapter({apiKey:'fake',approvedHost:true,fetcher});
  const t=await api.transcribe(Buffer.from('test'),'.m4a');assert.equal(t,transcript);
  assert.deepEqual(await api.extract(t),raw);
  assert.equal(calls.length,2);
});
