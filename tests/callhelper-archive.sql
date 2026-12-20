-- Проверка на случайной компании. Все изменения, включая задания, откатываются.
begin;
do $$
declare
  company uuid := gen_random_uuid();
  contract uuid := gen_random_uuid();
  cid uuid := gen_random_uuid();
  aid uuid := gen_random_uuid();
  snapshot text := 'callhelper-box:'||company::text;
  initial_ms bigint;
begin
  if has_table_privilege('anon','public.ch_box_current','select') or
     has_table_privilege('authenticated','public.callhelper_box_audio','select') or
     has_function_privilege('anon','public.ch_box_jobs()','execute') then raise exception 'RLS'; end if;
  select ms into initial_ms from public.ch_box_progress;
  insert into public.callhelper_orgs(id,name,active,key_hash,key_hint)
    values(company,'Box archive QA rollback',true,encode(sha256(gen_random_uuid()::text::bytea),'hex'),'TEST');
  insert into public.callhelper_calls(id,org_id,seconds,started_at,ended_at,summary)
    values(cid,company,33,now()-interval '33 seconds',now(),'{}');
  insert into public.callhelper_replies(org_id,call_id,niche,objection,reply,own)
    values(company,cid,'auto_new','Дорого','Давайте сравним доступные варианты',true);
  update public.callhelper_calls set summary='{"outcome":"booked"}' where id=cid;
  if not (select booked from public.callhelper_replies where call_id=cid) then raise exception 'late win'; end if;
  update public.callhelper_calls set summary='{"outcome":"refused"}' where id=cid;
  if (select booked from public.callhelper_replies where call_id=cid) then raise exception 'late refusal'; end if;
  insert into public.callhelper_replies(org_id,call_id,niche,objection,reply,own,booked)
    values(company,cid,'auto_new','Срок','Какой день вам удобнее?',true,true);
  if exists(select from public.callhelper_replies where call_id=cid and booked) then raise exception 'race'; end if;
  insert into public.callhelper_box_pbx(org_id,key_hash,agreement,version,approved_at,valid_until,transfer_approved)
    values(company,encode(sha256(gen_random_uuid()::text::bytea),'hex'),contract,'2026-12-20',now()-interval '1 hour',now()+interval '1 day',true);
  if exists(select from public.ch_box_active where org_id=company) then raise exception 'not enrolled'; end if;
  insert into public.stats_snapshots(key,payload,computed_at) values(snapshot,'{"enrolled":true}',now()-interval '1 hour');
  insert into public.callhelper_box_audio(id,org_id,call_id,agreement,operator_basis,caller_basis,consent_at,expires_at,niche,synthetic,ms,fingerprint,wrapped_key,ciphertext)
    values(aid,company,cid,contract,gen_random_uuid(),gen_random_uuid(),now()-interval '2 minutes',now()+interval '1 hour','auto_new',false,33000,aid::text,'test','test');
  if (select ms from public.ch_box_progress)<>initial_ms then raise exception 'queued counted'; end if;
  if not exists(select from public.ch_box_jobs() j where j.id=aid) or exists(select from public.ch_box_jobs() j where j.id=aid) then raise exception 'job lease'; end if;
  update public.callhelper_box_audio set drive_id=aid::text,verified_at=now(),ciphertext=null where id=aid;
  if (select ms from public.ch_box_progress)<>initial_ms+33000 then raise exception 'not counted'; end if;
  update public.callhelper_box_pbx set synthetic=true where org_id=company;
  update public.callhelper_box_audio set synthetic=true where id=aid;
  if (select ms from public.ch_box_progress)<>initial_ms then raise exception 'test counted'; end if;
  update public.callhelper_box_pbx set synthetic=false where org_id=company;
  update public.callhelper_box_audio set synthetic=false where id=aid;
  delete from public.stats_snapshots where key=snapshot;
  if (select ms from public.ch_box_progress)<>initial_ms then raise exception 'unenrolled'; end if;
  insert into public.callhelper_box_stop(org_id,call_id) values(company,cid);
  if exists(select from public.callhelper_box_audio where id=aid and (wrapped_key is not null or withdrawn_at is null)) then raise exception 'key'; end if;
end $$;
select 'archive + WOW OK' as result;
rollback;
