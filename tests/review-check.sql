set role service_role;
set request.headers = '{"x-devuz-office":"uz_ge"}';
do $test$
declare
 h uuid := '00000000-0000-0000-0000-000000000001';
 foreign_head uuid := '00000000-0000-0000-0000-000000000002';
 card uuid := gen_random_uuid();
 stamp timestamptz := now();
 phone text := '+998000000000';
begin
 assert not has_function_privilege('authenticated','public.confirm_manual_review(uuid,uuid,uuid,text,timestamptz,text,text,inet)','execute');
 insert into prospects(id,office,status,target_kind,target,claimed_by,autopilot_at,message,ai_handling)
 values(card,'uz_ge','manual','manual',phone,h,stamp,'test draft',false);
 assert not confirm_manual_review(foreign_head,card,h,phone,stamp,'test','check',null);
 assert not confirm_manual_review(h,card,h,'+998000000001',stamp,'test','check',null);
 begin
   perform confirm_manual_review(h,card,h,phone,stamp,'test','check','192.0.2.1');
   raise exception 'expected audit error';
 exception when check_violation then null;
 end;
 assert not exists(select from leads);
 assert exists(select from prospects where id=card and status='manual' and lead_id is null and sent_at is null);
 assert confirm_manual_review(h,card,h,phone,stamp,'test','check',null);
 assert not confirm_manual_review(h,card,h,phone,stamp,'test','check',null);
 assert (select count(*)=1 from leads where contact_handle=phone and contact_kind='phone' and assigned_staff_id=h);
 assert (select count(*)=1 from audit_events where target_id=card::text);
 assert exists(select from prospects where id=card and not ai_handling and message is null and draft='test draft' and lead_id is not null);
end
$test$;
