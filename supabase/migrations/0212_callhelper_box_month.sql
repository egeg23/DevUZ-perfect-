-- Секунды считаются по личным ключам на стороне БД, без ограничения на число звонков в выдаче REST.
create or replace function public.callhelper_box_operators(
  p_org uuid, p_start timestamptz, p_end timestamptz, p_seconds integer
) returns integer
language sql stable security invoker
set search_path = ''
as $$
  select count(*)::integer from (
    select c.operator_id
    from public.callhelper_calls c
    join public.callhelper_operators o on o.id = c.operator_id and o.org_id = c.org_id
    where c.org_id = p_org and c.ended_at >= p_start and c.ended_at < p_end
      and c.seconds > 0 and (o.active or o.disabled_at >= p_end)
    group by c.operator_id
    having sum(c.seconds) >= p_seconds
  ) qualified
$$;
revoke all on function public.callhelper_box_operators(uuid,timestamptz,timestamptz,integer) from public, anon, authenticated;
grant execute on function public.callhelper_box_operators(uuid,timestamptz,timestamptz,integer) to service_role;

-- Один льготный месяц на компанию, включая одновременные запросы СБП и счёта.
-- У старых счетов и обычных покупок отметка остаётся пустой.
alter table public.callhelper_payments add column if not exists box_month text
  check (box_month is null or (kind = 'tariff' and months = 1 and box_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'));
create unique index if not exists callhelper_box_month_once
  on public.callhelper_payments (org_id, box_month) where box_month is not null and status in ('pending','paid');
