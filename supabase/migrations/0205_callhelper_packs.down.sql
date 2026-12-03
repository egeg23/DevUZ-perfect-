drop index if exists public.callhelper_payments_packs;
alter table public.callhelper_payments
  drop column if exists pack_month,
  drop column if exists pack_minutes,
  drop column if exists kind;
