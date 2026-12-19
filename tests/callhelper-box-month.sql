begin;
do $$
declare
  company uuid := gen_random_uuid();
  employee uuid;
  start_at timestamptz := '2026-10-01 00:00:00+03';
  end_at timestamptz := '2026-11-01 00:00:00+03';
  qualified integer;
  duplicate_blocked boolean := false;
begin
  insert into public.callhelper_orgs(id,name,key_hash,key_hint)
    values(company,'Box monthly QA rollback',encode(sha256(gen_random_uuid()::text::bytea),'hex'),'TEST');
  for n in 1..13 loop
    insert into public.callhelper_operators(org_id,name,key_hash,key_hint,active,disabled_at)
      values(company,'QA-'||n,encode(sha256(gen_random_uuid()::text::bytea),'hex'),'TEST',n<>12,case when n=12 then end_at-interval '1 day' end) returning id into employee;
    -- За 10 операторов по 120000 секунд (у первого больше), за 11-го 119999.
    -- 12-й отключён до конца месяца, у 13-го всё в следующем месяце.
    insert into public.callhelper_calls(org_id,operator_id,seconds,started_at,ended_at)
      select company,employee,case when n=11 and i=1 then 999 when n=1 then 1100 else 1000 end,
        t - interval '20 minutes',t
      from (select i, (case when n=13 then end_at else start_at end)+i*interval '1 hour' as t from generate_series(1,120) i) periods;
    if n=11 then
      insert into public.callhelper_calls(org_id,operator_id,seconds,started_at,ended_at)
        values(company,employee,1,end_at-interval '1 second',end_at);
    end if;
  end loop;
  select public.callhelper_box_operators(company,start_at,end_at,120000) into qualified;
  if qualified<>10 then raise exception 'expected 10 got %',qualified; end if;
  if public.callhelper_box_status(company,start_at,end_at,120000,11) is distinct from 'none' then raise exception 'expected none'; end if;
  insert into public.stats_snapshots(key,payload,computed_at) values ('callhelper-box:'||company::text,'{"enrolled":true}',now());
  if public.callhelper_box_status(company,start_at,end_at,120000,11) is distinct from 'paused' then raise exception 'expected paused'; end if;
  insert into public.callhelper_calls(org_id,operator_id,seconds,started_at,ended_at)
    select company,id,1,start_at-interval '1 second',start_at from public.callhelper_operators where org_id=company and name='QA-11';
  select public.callhelper_box_operators(company,start_at,end_at,120000) into qualified;
  if qualified<>11 then raise exception 'expected 11 got %',qualified; end if;
  if public.callhelper_box_operators(company,end_at,'2026-12-01 00:00:00+03',120000)<>1 then raise exception 'month leak'; end if;
  if public.callhelper_box_operators(gen_random_uuid(),start_at,end_at,120000)<>0 then raise exception 'org leak'; end if;
  insert into public.callhelper_payments(id,org_id,plan,operators,months,amount_rub,box_month)
    values(gen_random_uuid(),company,'work',11,1,70785,'2026-11');
  if public.callhelper_box_status(company,start_at,end_at,120000,11) is distinct from 'eligible' then raise exception 'expected eligible'; end if;
  begin
    insert into public.callhelper_payments(id,org_id,plan,operators,months,amount_rub,box_month)
      values(gen_random_uuid(),company,'start',11,1,35035,'2026-11');
  exception when unique_violation then duplicate_blocked:=true;
  end;
  if not duplicate_blocked then raise exception 'duplicate accepted'; end if;
  update public.callhelper_payments set status='failed' where org_id=company;
  insert into public.callhelper_payments(id,org_id,plan,operators,months,amount_rub,box_month)
    values(gen_random_uuid(),company,'work',11,1,70785,'2026-11');
  update public.callhelper_payments set status='paid',paid_at=now() where org_id=company and status='pending';
  if public.callhelper_box_status(company,start_at,end_at,120000,11) is distinct from 'used' then raise exception 'expected used'; end if;
  if public.callhelper_box_status(company,end_at,'2026-12-01 00:00:00+03',120000,11) is distinct from 'paused' then raise exception 'expected paused next month'; end if;
  if has_function_privilege('authenticated','public.callhelper_box_status(uuid,timestamptz,timestamptz,integer,integer)','execute')
    or has_function_privilege('anon','public.callhelper_box_status(uuid,timestamptz,timestamptz,integer,integer)','execute')
    then raise exception 'status exposed'; end if;
end $$;
rollback;
select count(*) as fixtures_remaining, has_function_privilege('anon','public.callhelper_box_operators(uuid,timestamptz,timestamptz,integer)','execute') as anon_execution from public.callhelper_orgs where name='Box monthly QA rollback';
