set role service_role;
set request.headers = '{"x-devuz-office":"all"}';
do $test$
declare
 h uuid := '00000000-0000-0000-0000-000000000001';
 other_head uuid := '00000000-0000-0000-0000-000000000002';
 owner_id uuid := '00000000-0000-0000-0000-000000000003';
 old_id uuid := '00000000-0000-0000-0000-000000000004';
 item_id uuid := gen_random_uuid();
 stamp timestamptz := now();
begin
 insert into staff_tasks(id,creator_id,office,assignee_id,updated_at,status) values (item_id,old_id,'uz_ge',old_id,stamp,'new');
 assert not recover_office_task(h,item_id,old_id,stamp,h);
 assert not recover_office_task(owner_id,item_id,old_id,stamp,other_head);
 assert recover_office_task(owner_id,item_id,old_id,stamp,h);
 assert not recover_office_task(owner_id,item_id,old_id,stamp,h);
 assert (select count(*)=1 from staff_task_events where task_id=item_id);
 assert (select count(*)=1 from audit_events where target_id=item_id::text);
 assert exists(select from staff_tasks where id=item_id and assignee_id=h and not overdue_creator_pending);
end
$test$;
