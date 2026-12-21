-- Запускать только после отката приложения. Суммы выписанных счетов сохраняются.
drop index if exists public.callhelper_box_month_once;
alter table public.callhelper_payments drop column if exists box_month;
drop function if exists public.callhelper_box_operators(uuid,timestamptz,timestamptz,integer);
