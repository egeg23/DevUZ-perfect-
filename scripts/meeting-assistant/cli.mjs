import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { homedir } from 'node:os';
import { enqueue,processJob,startWorker,liveAdapter } from './assistant.mjs';

const rootDefault=resolve(homedir(),'.devuz-meeting-assistant');
const {values,positionals}=parseArgs({allowPositionals:true,options:{
  root:{type:'string',default:rootDefault}, recording:{type:'string'}, project:{type:'string'},
  consent:{type:'boolean',default:false},id:{type:'string'}, live:{type:'boolean',default:false},
  help:{type:'boolean',default:false}
}});
function usage(){ console.log('queue --recording <готовая аудиозапись> --project <проект> --consent\nrun --id <id> --live\nwatch --live\nДополнительный параметр: --root <приватная папка>\nПилот формирует только черновики. Никаких записей в панели или уведомлений.');}
async function main(){
  const cmd=positionals[0];
  if(values.help || !cmd){usage();return;}
  if(cmd==='queue'){
    console.log(JSON.stringify(await enqueue({root:values.root,recording:values.recording,project:values.project,consent:values.consent})));
    return;
  }
  if(!['run','watch'].includes(cmd))throw Error('Неизвестная команда');
  if(!values.live)throw Error('Для обращения к API явно укажите --live');
  const aliases={owner:(process.env.DEVUZ_MEETING_OWNER_ALIASES||'').split(',').map(s=>s.trim()).filter(Boolean),lead:(process.env.DEVUZ_MEETING_LEAD_ALIASES||'').split(',').map(s=>s.trim()).filter(Boolean)};
  const deps=liveAdapter({aliases,apiKey:process.env.OPENAI_API_KEY,approvedHost:process.env.DEVUZ_MEETING_APPROVED_HOST==='1',model:process.env.DEVUZ_MEETING_TASK_MODEL||'gpt-5.4-mini'});
  if(cmd==='run'){console.log(JSON.stringify(await processJob(values.root,values.id,deps)));return;}
  // Errors are surfaced without contents of the recording or model responses.
  const worker=await startWorker(values.root,deps,{onResult:r=>console.log(JSON.stringify(r)),onError:(id,e)=>console.error(JSON.stringify({id,error: e.message.slice(0,200)}))});
  console.log('DevUz Meeting Assistant: ожидание новых согласованных записей');
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>worker.close());
}
main().catch(e=>{console.error(e.message.slice(0,200));process.exitCode=1;});
