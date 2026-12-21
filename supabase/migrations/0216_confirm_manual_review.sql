-- «Связался сам» после неудачной доставки автопрогона. Только для
-- назначенной ручной проверки. Лид и отметка создаются одной транзакцией.
create function public.confirm_manual_review(
  p_actor uuid, p_prospect uuid, p_claimed uuid, p_target text,
  p_autopilot_at timestamptz, p_note text, p_request_no text, p_ip inet
) returns boolean
language plpgsql security invoker set search_path = '' as $confirm$
declare
  scope text := nullif(current_setting('request.headers',true),'')::jsonb->>'x-devuz-office';
  actor public.staff%rowtype;
  item public.prospects%rowtype;
  new_lead uuid;
  stamp timestamptz := clock_timestamp();
  company_name text;
  number_ref text;
  comment_text text := coalesce(nullif(left(btrim(p_note),500),''),'Связался сам');
begin
  if current_user <> 'service_role' or scope is null or scope not in ('uz_ge','all') then
    raise insufficient_privilege using message = 'Office access denied';
  end if;
  select s.* into actor from public.staff s
    where s.id=p_actor and s.is_active and (
      (scope='all' and s.role='admin' and s.office='all') or
      (scope='uz_ge' and s.role='head' and s.office='uz_ge' and s.id=p_claimed
       and (s.section_access->'/admin/prospect') is distinct from 'false'::jsonb)
    ) for share;
  if not found then return false; end if;

  -- Одновременное подтверждение или «Не пишем» увидит уже изменённый
  -- статус. Бронь, номер, закрытие и назначение перепроверяются под замком.
  select p.* into item from public.prospects p
    where p.id=p_prospect and p.office='uz_ge' and p.status='manual' and p.target_kind='manual'
      and p.autopilot_at=p_autopilot_at and p.claimed_by=p_claimed and p.target=p_target
      and p.target ~ '^[+0-9 ()-]+$' and length(regexp_replace(p.target,'[^0-9]','','g')) between 9 and 15
      and p.closed_reason is null and p.lead_id is null and p.sent_at is null and p.touched_by is null
      and p.dispatch_by is null and p.dispatch_at is null and p.autopilot_replied_at is null
      and p.ai_handling=false for update;
  if not found then return false; end if;

  number_ref := coalesce(nullif(item.request_no,''),p_request_no);
  if nullif(number_ref,'') is null then return false; end if;
  company_name := coalesce(nullif(item.label,''),nullif(item.host,''),item.target);

  -- Подтверждён только факт контакта. Не подставляем недоступный Telegram,
  -- не выдаём черновик письма за отправку и не запускаем модель.
  insert into public.leads (
    source, office, request_no, locale, contact_name, company, contact_kind, contact_handle,
    niche, niche_tier, expertise, services, budget, authority, need, timing,
    intent, score, grade, priority, summary, notes, status, assigned_staff_id, assigned_to, assigned_at
  ) values (
    'outreach','uz_ge',number_ref,'ru',company_name,item.label,'phone',item.target,
    company_name,3,'medium',array['web-development'],'B3','A3','N3','T3',
    'exploring',0,'D','nurture',
    jsonb_build_object('client',company_name,'request',comment_text,'niche',company_name),
    'Ручной контакт. ' || comment_text,'taken',actor.id,
    coalesce('@' || nullif(actor.username,''),actor.display_name),stamp
  ) returning id into new_lead;

  update public.prospects set
    status='sent', sent_at=stamp, touched_by=actor.id, touched_at=stamp,
    lead_id=new_lead, request_no=number_ref, manual_note=comment_text, ai_handling=false,
    draft=coalesce(draft,message), message=null, failure=null,
    letter_wanted=null, letter_wanted_at=null, boss_promised_at=null
  where id=item.id and status='manual' and lead_id is null;
  if not found then raise exception 'Manual confirmation lost'; end if;

  insert into public.audit_events(actor_staff_id,action,target_type,target_id,ip,meta)
    values (actor.id,'prospect.manual_sent','prospect',item.id::text,p_ip,
      jsonb_build_object('via','manual_review','lead_id',new_lead));
  return true;
end
$confirm$;

revoke all on function public.confirm_manual_review(uuid,uuid,uuid,text,timestamptz,text,text,inet)
  from public, anon, authenticated;
grant execute on function public.confirm_manual_review(uuid,uuid,uuid,text,timestamptz,text,text,inet)
  to service_role;
notify pgrst, 'reload schema';
