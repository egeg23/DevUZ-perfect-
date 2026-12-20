-- Нет автоматической передачи и повторной отправки старых уведомлений.
-- Отдельная отметка нужна для повторной доставки только постановщику.
alter table public.staff_tasks
  add column overdue_creator_pending boolean not null default false;

-- Одно действие владельца из панели. Конкурентный запрос со старой формой
-- ничего не делает. Запись задачи, истории и аудита атомарна.
create function public.recover_office_task(
  p_actor uuid, p_task uuid, p_previous uuid, p_version timestamptz, p_assignee uuid
) returns boolean
language plpgsql security invoker set search_path = '' as $recover$
declare
  item public.staff_tasks%rowtype;
  stamp timestamptz;
  handover jsonb;
  taken boolean;
begin
  if current_user <> 'service_role' or
     (nullif(current_setting('request.headers',true),'')::jsonb->>'x-devuz-office') is distinct from 'all' then
    raise insufficient_privilege using message = 'Owner scope required';
  end if;
  perform 1 from public.staff
    where id=p_actor and role='admin' and office='all' and is_active for share;
  if not found then return false; end if;

  select * into item from public.staff_tasks
    where id=p_task and assignee_id=p_previous and updated_at=p_version
      and status in ('new','in_work') and office in ('uz_ge','pl')
    for update;
  if not found then return false; end if;

  perform 1 from public.staff
    where id=p_previous and office=item.office and not is_active for share;
  if not found then return false; end if;
  perform 1 from public.staff
    where id=p_assignee and is_active and (office=item.office or id=p_actor) for share;
  if not found then return false; end if;

  stamp := clock_timestamp();
  handover := jsonb_build_object('from',p_previous,'to',p_assignee);
  -- Возврат постановщику и принятие владельцем сразу переводят задачу в работу.
  taken := p_assignee in (p_actor,item.creator_id);
  update public.staff_tasks set
    assignee_id=p_assignee, updated_at=stamp, last_actor_id=p_actor,
    last_event=case when taken then 'edited' else 'created' end,
    status=case when taken then 'in_work' else 'new' end,
    taken_at=case when taken then stamp end, notified_at=case when taken then stamp end,
    tg_chat=null, tg_message_id=null, take_nudged_at=null, soon_nudged_at=null,
    overdue_sent_at=null, overdue_creator_pending=false, awaiting_date_at=null
  where id=item.id;

  insert into public.staff_task_events(task_id,actor_id,kind,changes,at)
    values (item.id,p_actor,'edited',jsonb_build_object('assignee',handover),stamp);
  insert into public.audit_events(actor_staff_id,action,target_type,target_id,meta)
    values (p_actor,'task.edited','task',item.id::text,
      jsonb_build_object('via','panel','reason','inactive_assignee',
                         'fields',jsonb_build_array('assignee'),'assignee',handover));
  return true;
end
$recover$;

revoke all on function public.recover_office_task(uuid,uuid,uuid,timestamptz,uuid)
  from public, anon, authenticated;
grant execute on function public.recover_office_task(uuid,uuid,uuid,timestamptz,uuid) to service_role;
notify pgrst, 'reload schema';
