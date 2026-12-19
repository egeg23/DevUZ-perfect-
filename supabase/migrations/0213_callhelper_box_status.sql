-- Один снимок данных для цены. Суммируем секунды только у участников программы.
create or replace function public.callhelper_box_status(
  p_org uuid, p_start timestamptz, p_end timestamptz, p_seconds integer, p_min_operators integer
) returns text
language sql stable strict security invoker
set search_path = ''
as $$
  select case
    when not exists (
      select 1 from public.stats_snapshots
      where key = 'callhelper-box:' || p_org::text and payload->'enrolled' = 'true'::jsonb
    ) then 'none'
    when public.callhelper_box_operators(p_org, p_start, p_end, p_seconds) < p_min_operators then 'paused'
    when exists (
      select 1 from public.callhelper_payments
      where org_id = p_org and box_month = to_char(p_end at time zone 'Europe/Moscow', 'YYYY-MM')
        and status = 'paid'
    ) then 'used'
    else 'eligible'
  end
$$;
revoke all on function public.callhelper_box_status(uuid,timestamptz,timestamptz,integer,integer) from public, anon, authenticated;
grant execute on function public.callhelper_box_status(uuid,timestamptz,timestamptz,integer,integer) to service_role;
