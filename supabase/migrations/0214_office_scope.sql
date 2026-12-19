-- Офис — атрибут серверной записи, не язык и не параметр формы.
-- Применять одной транзакцией до выпуска кода. Смена команды — отдельно
-- после проверки новой версии. RLS и права клиентских ролей не расширяются.
set local lock_timeout = '3s';

alter table public.staff add column office text not null default 'uz_ge';
alter table public.leads add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.prospects add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.projects add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.staff_tasks add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.staff_task_events add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.staff_bell add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.staff_broadcasts add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.scout_signals add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.scout_tenders add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.scout_chats add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.lead_messages add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.lead_notices add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.lead_offers add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.lead_reminders add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.lead_streams add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.lead_transfers add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.project_payments add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.project_shares add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.outreach_messages add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.outreach_edits add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.touch_portions add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.talk_reviews add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.sales_marks add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.mockup_offers add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.letter_texts add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.protos add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.proto_codes add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.proto_views add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.contracts add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.contract_invoices add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.orders add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.tg_account_staff add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.tg_accounts add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.push_subscriptions add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private','all'));
alter table public.panel_presence add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.panel_usage add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.learn_attempts add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.reviews add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.plans add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.payouts add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.team_invites add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.team_news_sent add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.voice_notes add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.maps_campaigns add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.maps_places add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));
alter table public.bot_text_edits add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));

alter table public.audit_events add column office text not null default 'uz_ge' check (office in ('uz_ge','pl','private'));

update public.staff set office='all' where role='admin';
alter table public.staff add constraint staff_office_by_role check (
  (role='admin' and office='all') or (role<>'admin' and office in ('uz_ge','pl'))
);
update public.push_subscriptions p set office='all'
 where exists (select 1 from public.staff s where s.id=p.staff_id and s.role='admin');

-- Чтение ограничивает серверный клиент. Запись проверяется также здесь:
-- в частности, upsert не должен задеть другую команду по общему уникальному ключу.
-- TG_ARGV содержит пары (поле uuid, родительская таблица), только из DDL ниже.
create function public.check_devuz_office() returns trigger
language plpgsql security invoker set search_path = '' as $office$
declare
  scope text := coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-devuz-office','uz_ge');
  dest text;
  parent_scope text;
  ref_id uuid;
  fields jsonb;
  i integer := 0;
begin
  if current_user = 'postgres' and current_setting('devuz.office_maintenance',true) = 'on' then
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;
  if scope not in ('pl','uz_ge','all') or (scope <> 'uz_ge' and current_user not in ('service_role','postgres')) then
    raise insufficient_privilege using message='Invalid office scope';
  end if;
  if tg_op <> 'INSERT' then
    if scope <> 'all' and old.office <> scope then
      raise insufficient_privilege using message='Cannot write outside office';
    end if;
    if tg_op='DELETE' then return old; end if;
    if new.office is distinct from old.office then
      raise insufficient_privilege using message='Office moves require a separate migration';
    end if;
    dest := old.office;
  else
    dest := nullif(scope,'all');
  end if;

  if tg_table_name = 'staff' then
    if new.role='admin' then
      if scope <> 'all' then raise insufficient_privilege using message='Owner only'; end if;
      dest := 'all';
    elsif scope <> 'all' and (tg_op='INSERT' and new.role<>'manager' or tg_op='UPDATE' and old.role<>new.role) then
      raise insufficient_privilege using message='Owner assigns roles';
    end if;
  end if;

  -- Аудит неизменяем. Для владельца относим новые события к объекту,
  -- в том числе когда он поставил задачу сотруднику польского офиса.
  if tg_table_name = 'audit_events' and scope='all' and tg_op='INSERT' then
    if new.target_id ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12} fields := to_jsonb(new); end if;
  while i < tg_nargs loop
    ref_id := (fields ->> tg_argv[i])::uuid;
    if ref_id is not null and (tg_op='INSERT' or (to_jsonb(old)->>tg_argv[i]) is distinct from ref_id::text) then
      execute format('select office from public.%I where id=$1 for share', tg_argv[i+1])
        into parent_scope using ref_id;
      if parent_scope is null then raise foreign_key_violation using message='Missing office reference'; end if;
      if parent_scope <> 'all' or tg_table_name='push_subscriptions' then
        if dest is not null and dest <> parent_scope then
          raise insufficient_privilege using message='Cross-office reference';
        end if;
        dest := parent_scope;
      end if;
    end if;
    i := i+2;
  end loop;
  if tg_table_name = 'staff_tasks' and scope='all' then
    if new.creator_id = new.assignee_id and exists (
      select 1 from public.staff where id=new.creator_id and role='admin'
    ) then
      dest := 'private';
    end if;
  end if;
  new.office := coalesce(dest,new.office,'uz_ge');
  if new.office='private' and scope<>'all' then
    raise insufficient_privilege using message='Owner only';
  end if;
  return new;
end
$office$;
revoke all on function public.check_devuz_office() from public, anon, authenticated;

create trigger guard_office before insert or update or delete on public.staff
  for each row execute function public.check_devuz_office('head_staff_id','staff');
create trigger guard_office before insert or update or delete on public.leads
  for each row execute function public.check_devuz_office('assigned_staff_id','staff', 'contact_revealed_by','staff');
create trigger guard_office before insert or update or delete on public.prospects
  for each row execute function public.check_devuz_office('lead_id','leads', 'touched_by','staff', 'claimed_by','staff', 'closed_by','staff', 'handled_by','staff', 'proto_taken_by','staff');
create trigger guard_office before insert or update or delete on public.projects
  for each row execute function public.check_devuz_office('lead_id','leads', 'owner_staff_id','staff');
create trigger guard_office before insert or update or delete on public.staff_tasks
  for each row execute function public.check_devuz_office('last_actor_id','staff', 'assignee_id','staff', 'creator_id','staff', 'mockup_lead_id','leads', 'mockup_prospect_id','prospects', 'project_id','projects');
create trigger guard_office before insert or update or delete on public.staff_task_events
  for each row execute function public.check_devuz_office('actor_id','staff', 'task_id','staff_tasks', 'notify_staff_id','staff');
create trigger guard_office before insert or update or delete on public.staff_bell
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.staff_broadcasts
  for each row execute function public.check_devuz_office('cancelled_by','staff', 'author_id','staff');
create trigger guard_office before insert or update or delete on public.scout_signals
  for each row execute function public.check_devuz_office('lead_id','leads', 'answered_by','staff');
create trigger guard_office before insert or update or delete on public.scout_tenders
  for each row execute function public.check_devuz_office('taken_by','staff', 'lead_id','leads');
create trigger guard_office before insert or update or delete on public.scout_chats
  for each row execute function public.check_devuz_office('added_by','staff', 'removed_by','staff');
create trigger guard_office before insert or update or delete on public.lead_messages
  for each row execute function public.check_devuz_office('author_staff_id','staff', 'lead_id','leads');
create trigger guard_office before insert or update or delete on public.lead_notices
  for each row execute function public.check_devuz_office('lead_id','leads');
create trigger guard_office before insert or update or delete on public.lead_offers
  for each row execute function public.check_devuz_office('lead_id','leads', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.lead_reminders
  for each row execute function public.check_devuz_office('staff_id','staff', 'lead_id','leads');
create trigger guard_office before insert or update or delete on public.lead_streams
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.lead_transfers
  for each row execute function public.check_devuz_office('from_staff_id','staff', 'lead_id','leads', 'to_staff_id','staff', 'requested_by','staff', 'decided_by','staff');
create trigger guard_office before insert or update or delete on public.project_payments
  for each row execute function public.check_devuz_office('confirmed_by','staff', 'project_id','projects');
create trigger guard_office before insert or update or delete on public.project_shares
  for each row execute function public.check_devuz_office('staff_id','staff', 'project_id','projects', 'set_by','staff');
create trigger guard_office before insert or update or delete on public.outreach_messages
  for each row execute function public.check_devuz_office('lead_id','leads', 'prospect_id','prospects');
create trigger guard_office before insert or update or delete on public.outreach_edits
  for each row execute function public.check_devuz_office('prospect_id','prospects', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.touch_portions
  for each row execute function public.check_devuz_office('prospect_id','prospects', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.talk_reviews
  for each row execute function public.check_devuz_office('lead_id','leads', 'prospect_id','prospects');
create trigger guard_office before insert or update or delete on public.sales_marks
  for each row execute function public.check_devuz_office('prospect_id','prospects', 'lead_id','leads', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.mockup_offers
  for each row execute function public.check_devuz_office('lead_id','leads', 'task_id','staff_tasks', 'approved_by','staff', 'prospect_id','prospects');
create trigger guard_office before insert or update or delete on public.letter_texts
  for each row execute function public.check_devuz_office('created_by','staff', 'owner_id','staff');
create trigger guard_office before insert or update or delete on public.protos
  for each row execute function public.check_devuz_office('created_by','staff', 'owner_staff_id','staff', 'prospect_id','prospects');
create trigger guard_office before insert or update or delete on public.proto_codes
  for each row execute function public.check_devuz_office('created_by','staff', 'proto_id','protos');
create trigger guard_office before insert or update or delete on public.proto_views
  for each row execute function public.check_devuz_office('proto_id','protos');
create trigger guard_office before insert or update or delete on public.contracts
  for each row execute function public.check_devuz_office('prepared_by','staff', 'signed_by','staff', 'sent_by','staff', 'project_id','projects', 'approved_by','staff');
create trigger guard_office before insert or update or delete on public.contract_invoices
  for each row execute function public.check_devuz_office('paid_by','staff', 'issued_by','staff', 'contract_id','contracts');
create trigger guard_office before insert or update or delete on public.orders
  for each row execute function public.check_devuz_office('assigned_staff_id','staff', 'paid_by','staff');
create trigger guard_office before insert or update or delete on public.tg_account_staff
  for each row execute function public.check_devuz_office('created_by','staff', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.tg_accounts
  for each row execute function public.check_devuz_office('created_by','staff');
create trigger guard_office before insert or update or delete on public.push_subscriptions
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.panel_presence
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.panel_usage
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.learn_attempts
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.reviews
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.plans
  for each row execute function public.check_devuz_office('staff_id','staff', 'set_by','staff');
create trigger guard_office before insert or update or delete on public.payouts
  for each row execute function public.check_devuz_office('created_by','staff', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.team_invites
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.team_news_sent
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.voice_notes
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.maps_campaigns
  for each row execute function public.check_devuz_office('created_by','staff');
create trigger guard_office before insert or update or delete on public.maps_places
  for each row execute function public.check_devuz_office('campaign_id','maps_campaigns');
create trigger guard_office before insert or update or delete on public.bot_text_edits
  for each row execute function public.check_devuz_office('prospect_id','prospects', 'staff_id','staff');
create trigger guard_office before insert on public.audit_events
  for each row execute function public.check_devuz_office();
notify pgrst, 'reload schema';
 then
      case new.target_type
        when 'lead' then select office into dest from public.leads where id=new.target_id::uuid;
        when 'task' then select office into dest from public.staff_tasks where id=new.target_id::uuid;
        when 'staff' then select nullif(office,'all') into dest from public.staff where id=new.target_id::uuid;
        when 'project' then select office into dest from public.projects where id=new.target_id::uuid;
        else null;
      end case;
    end if;
    if dest is null and new.actor_staff_id is not null then
      select nullif(office,'all') into dest from public.staff where id=new.actor_staff_id;
    end if;
  end if;
  if tg_nargs > 0 then fields := to_jsonb(new); end if;
  while i < tg_nargs loop
    ref_id := (fields ->> tg_argv[i])::uuid;
    if ref_id is not null and (tg_op='INSERT' or (to_jsonb(old)->>tg_argv[i]) is distinct from ref_id::text) then
      execute format('select office from public.%I where id=$1 for share', tg_argv[i+1])
        into parent_scope using ref_id;
      if parent_scope is null then raise foreign_key_violation using message='Missing office reference'; end if;
      if parent_scope <> 'all' or tg_table_name='push_subscriptions' then
        if dest is not null and dest <> parent_scope then
          raise insufficient_privilege using message='Cross-office reference';
        end if;
        dest := parent_scope;
      end if;
    end if;
    i := i+2;
  end loop;
  new.office := coalesce(dest,new.office,'uz_ge');
  if new.office='private' and scope<>'all' then
    raise insufficient_privilege using message='Owner only';
  end if;
  return new;
end
$office$;
revoke all on function public.check_devuz_office() from public, anon, authenticated;

create trigger guard_office before insert or update or delete on public.staff
  for each row execute function public.check_devuz_office('head_staff_id','staff');
create trigger guard_office before insert or update or delete on public.leads
  for each row execute function public.check_devuz_office('assigned_staff_id','staff', 'contact_revealed_by','staff');
create trigger guard_office before insert or update or delete on public.prospects
  for each row execute function public.check_devuz_office('lead_id','leads', 'touched_by','staff', 'claimed_by','staff', 'closed_by','staff', 'handled_by','staff', 'proto_taken_by','staff');
create trigger guard_office before insert or update or delete on public.projects
  for each row execute function public.check_devuz_office('lead_id','leads', 'owner_staff_id','staff');
create trigger guard_office before insert or update or delete on public.staff_tasks
  for each row execute function public.check_devuz_office('last_actor_id','staff', 'assignee_id','staff', 'creator_id','staff', 'mockup_lead_id','leads', 'mockup_prospect_id','prospects', 'project_id','projects');
create trigger guard_office before insert or update or delete on public.staff_task_events
  for each row execute function public.check_devuz_office('actor_id','staff', 'task_id','staff_tasks', 'notify_staff_id','staff');
create trigger guard_office before insert or update or delete on public.staff_bell
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.staff_broadcasts
  for each row execute function public.check_devuz_office('cancelled_by','staff', 'author_id','staff');
create trigger guard_office before insert or update or delete on public.scout_signals
  for each row execute function public.check_devuz_office('lead_id','leads', 'answered_by','staff');
create trigger guard_office before insert or update or delete on public.scout_tenders
  for each row execute function public.check_devuz_office('taken_by','staff', 'lead_id','leads');
create trigger guard_office before insert or update or delete on public.scout_chats
  for each row execute function public.check_devuz_office('added_by','staff', 'removed_by','staff');
create trigger guard_office before insert or update or delete on public.lead_messages
  for each row execute function public.check_devuz_office('author_staff_id','staff', 'lead_id','leads');
create trigger guard_office before insert or update or delete on public.lead_notices
  for each row execute function public.check_devuz_office('lead_id','leads');
create trigger guard_office before insert or update or delete on public.lead_offers
  for each row execute function public.check_devuz_office('lead_id','leads', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.lead_reminders
  for each row execute function public.check_devuz_office('staff_id','staff', 'lead_id','leads');
create trigger guard_office before insert or update or delete on public.lead_streams
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.lead_transfers
  for each row execute function public.check_devuz_office('from_staff_id','staff', 'lead_id','leads', 'to_staff_id','staff', 'requested_by','staff', 'decided_by','staff');
create trigger guard_office before insert or update or delete on public.project_payments
  for each row execute function public.check_devuz_office('confirmed_by','staff', 'project_id','projects');
create trigger guard_office before insert or update or delete on public.project_shares
  for each row execute function public.check_devuz_office('staff_id','staff', 'project_id','projects', 'set_by','staff');
create trigger guard_office before insert or update or delete on public.outreach_messages
  for each row execute function public.check_devuz_office('lead_id','leads', 'prospect_id','prospects');
create trigger guard_office before insert or update or delete on public.outreach_edits
  for each row execute function public.check_devuz_office('prospect_id','prospects', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.touch_portions
  for each row execute function public.check_devuz_office('prospect_id','prospects', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.talk_reviews
  for each row execute function public.check_devuz_office('lead_id','leads', 'prospect_id','prospects');
create trigger guard_office before insert or update or delete on public.sales_marks
  for each row execute function public.check_devuz_office('prospect_id','prospects', 'lead_id','leads', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.mockup_offers
  for each row execute function public.check_devuz_office('lead_id','leads', 'task_id','staff_tasks', 'approved_by','staff', 'prospect_id','prospects');
create trigger guard_office before insert or update or delete on public.letter_texts
  for each row execute function public.check_devuz_office('created_by','staff', 'owner_id','staff');
create trigger guard_office before insert or update or delete on public.protos
  for each row execute function public.check_devuz_office('created_by','staff', 'owner_staff_id','staff', 'prospect_id','prospects');
create trigger guard_office before insert or update or delete on public.proto_codes
  for each row execute function public.check_devuz_office('created_by','staff', 'proto_id','protos');
create trigger guard_office before insert or update or delete on public.proto_views
  for each row execute function public.check_devuz_office('proto_id','protos');
create trigger guard_office before insert or update or delete on public.contracts
  for each row execute function public.check_devuz_office('prepared_by','staff', 'signed_by','staff', 'sent_by','staff', 'project_id','projects', 'approved_by','staff');
create trigger guard_office before insert or update or delete on public.contract_invoices
  for each row execute function public.check_devuz_office('paid_by','staff', 'issued_by','staff', 'contract_id','contracts');
create trigger guard_office before insert or update or delete on public.orders
  for each row execute function public.check_devuz_office('assigned_staff_id','staff', 'paid_by','staff');
create trigger guard_office before insert or update or delete on public.tg_account_staff
  for each row execute function public.check_devuz_office('created_by','staff', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.tg_accounts
  for each row execute function public.check_devuz_office('created_by','staff');
create trigger guard_office before insert or update or delete on public.push_subscriptions
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.panel_presence
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.panel_usage
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.learn_attempts
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.reviews
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.plans
  for each row execute function public.check_devuz_office('staff_id','staff', 'set_by','staff');
create trigger guard_office before insert or update or delete on public.payouts
  for each row execute function public.check_devuz_office('created_by','staff', 'staff_id','staff');
create trigger guard_office before insert or update or delete on public.team_invites
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.team_news_sent
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.voice_notes
  for each row execute function public.check_devuz_office('staff_id','staff');
create trigger guard_office before insert or update or delete on public.maps_campaigns
  for each row execute function public.check_devuz_office('created_by','staff');
create trigger guard_office before insert or update or delete on public.maps_places
  for each row execute function public.check_devuz_office('campaign_id','maps_campaigns');
create trigger guard_office before insert or update or delete on public.bot_text_edits
  for each row execute function public.check_devuz_office('prospect_id','prospects', 'staff_id','staff');
notify pgrst, 'reload schema';
