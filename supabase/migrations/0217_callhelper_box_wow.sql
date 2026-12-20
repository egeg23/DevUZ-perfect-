-- Исправление исхода после конца звонка сразу меняет находки и опыт WOW.
create function public.ch_sync_outcome() returns trigger language plpgsql
security invoker set search_path = '' as $$
declare outcome text;
begin
  if tg_table_name = 'callhelper_replies' then
    select summary->>'outcome' into outcome from public.callhelper_calls
      where id = new.call_id and org_id = new.org_id for share;
    if outcome is not null then new.booked := outcome = 'booked'; end if;
  else
    outcome := new.summary->>'outcome';
    if outcome is not null then
      update public.callhelper_replies set booked = (outcome = 'booked')
        where call_id = new.id and org_id = new.org_id and booked <> (outcome = 'booked');
    end if;
  end if;
  return new;
end $$;
create trigger ch_outcome after update of summary on public.callhelper_calls
  for each row execute function public.ch_sync_outcome();
create trigger ch_reply_outcome before insert on public.callhelper_replies
  for each row execute function public.ch_sync_outcome();

-- Отдельное подключение корпоративной АТС. Документы и согласия остаются у компании.
create table public.callhelper_box_pbx (
  org_id uuid primary key references public.callhelper_orgs(id) on delete cascade,
  key_hash text unique not null check (key_hash ~ '^[0-9a-f]{64}$'),
  agreement uuid not null unique,
  version text not null,
  approved_at timestamptz not null default now(),
  valid_until timestamptz not null,
  transfer_approved boolean not null default false,
  synthetic boolean not null default false,
  check (valid_until > approved_at)
);
create table public.callhelper_box_audio (
  id uuid primary key,
  org_id uuid not null,
  call_id uuid unique not null,
  agreement uuid not null,
  operator_basis uuid not null,
  caller_basis uuid not null,
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  niche text not null,
  synthetic boolean not null,
  ms integer not null check (ms between 1000 and 3600000),
  fingerprint text unique not null,
  wrapped_key text,
  ciphertext text,
  drive_id text unique,
  verified_at timestamptz,
  retry_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  deleted_at timestamptz,
  check (operator_basis <> caller_basis),
  check (verified_at is null or (ciphertext is null and drive_id is not null))
);
create index ch_box_retry on public.callhelper_box_audio (retry_at) where deleted_at is null and (verified_at is null or withdrawn_at is not null);
create index ch_box_expire on public.callhelper_box_audio (expires_at);
create index ch_box_org on public.callhelper_box_audio (org_id);
alter table public.callhelper_box_audio enable row level security;
alter table public.callhelper_box_pbx enable row level security;
revoke all on public.callhelper_box_audio, public.callhelper_box_pbx from public, anon, authenticated;
grant select,insert,update,delete on public.callhelper_box_audio, public.callhelper_box_pbx to service_role;

-- Один и тот же допуск при приёме, выдаче задания, подсчёте и отзыве.
create view public.ch_box_active with (security_invoker = true) as
select p.* from public.callhelper_box_pbx p
join public.callhelper_orgs o on o.id=p.org_id and o.active
join public.stats_snapshots s on s.key='callhelper-box:'||p.org_id::text and s.payload->'enrolled'='true'::jsonb
where p.transfer_approved and p.version='2026-12-20' and now() between p.approved_at and p.valid_until;

create view public.ch_box_current with (security_invoker = true) as
select a.id, a.ms, a.niche, a.verified_at, a.synthetic from public.callhelper_box_audio a
join public.ch_box_active p on p.agreement=a.agreement and p.org_id=a.org_id and p.synthetic=a.synthetic
join public.callhelper_calls c on c.id=a.call_id and c.org_id=a.org_id
where a.expires_at>now() and a.withdrawn_at is null and a.wrapped_key is not null;

create view public.ch_box_progress with (security_invoker = true) as
select coalesce(sum(ms) filter(where verified_at is not null and not synthetic),0) as ms,
 count(*) filter(where verified_at is null) as pending,
 count(*) filter(where verified_at is not null and not synthetic) as files,
 (select count(*) from public.callhelper_box_audio where withdrawn_at is not null and deleted_at is null) as deleting
from public.ch_box_current;

-- Отзыв до доставки тоже окончателен. Запись об отказе содержит только ID и срок.
create table public.callhelper_box_stop (
  org_id uuid not null, call_id uuid not null, expires_at timestamptz not null default now()+interval '90 days',
  primary key (org_id,call_id)
);
alter table public.callhelper_box_stop enable row level security;
revoke all on public.callhelper_box_stop from public,anon,authenticated;
grant select,insert,delete on public.callhelper_box_stop to service_role;
create function public.ch_box_block() returns trigger language plpgsql
security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.call_id::text,0));
  if tg_table_name = 'callhelper_box_stop' then
    update public.callhelper_box_audio set withdrawn_at=now(),wrapped_key=null,ciphertext=null
      where org_id=new.org_id and call_id=new.call_id and withdrawn_at is null;
  elsif exists(select 1 from public.callhelper_box_stop where org_id=new.org_id and call_id=new.call_id)
    or not exists(select 1 from public.ch_box_active p where p.org_id=new.org_id and p.agreement=new.agreement and p.synthetic=new.synthetic) then
    raise exception 'inactive' using errcode='42501';
  end if;
  return new;
end $$;
create trigger ch_box_stop before insert on public.callhelper_box_stop for each row execute function public.ch_box_block();
create trigger ch_box_check before insert on public.callhelper_box_audio for each row execute function public.ch_box_block();
revoke all on function public.ch_box_block() from public,anon,authenticated;
grant execute on function public.ch_box_block() to service_role;

-- Сначала уничтожаем обёрнутый ключ. Сохраняем ID до подтверждения удаления Google.
create function public.ch_box_jobs() returns table(id uuid) language plpgsql
security invoker set search_path = '' as $$
begin
  update public.callhelper_box_audio a set withdrawn_at=now(),wrapped_key=null,ciphertext=null
    where a.withdrawn_at is null and
      (not exists (select 1 from public.ch_box_current v where v.id=a.id)
       or (a.verified_at is null and a.created_at < now()-interval '24 hours'));
  delete from public.callhelper_box_stop where expires_at<=now();
  delete from public.callhelper_box_audio where deleted_at is not null and expires_at<=now();
  return query
    with jobs as (
      select a.id from public.callhelper_box_audio a
      where a.deleted_at is null and a.retry_at<=now() and (a.withdrawn_at is not null or a.verified_at is null)
      order by a.retry_at limit 12 for update skip locked
    )
    update public.callhelper_box_audio a set retry_at=now()+interval '10 minutes'
      from jobs where jobs.id=a.id returning a.id;
end $$;
revoke all on public.ch_box_active,public.ch_box_current,public.ch_box_progress from public,anon,authenticated;
grant select on public.ch_box_active,public.ch_box_current,public.ch_box_progress to service_role;
revoke all on function public.ch_box_jobs(),public.ch_sync_outcome() from public,anon,authenticated;
grant execute on function public.ch_box_jobs(),public.ch_sync_outcome() to service_role;
