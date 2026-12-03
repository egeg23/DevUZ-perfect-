update public.callhelper_orgs set plan = 'work' where plan = 'wow';
alter table public.callhelper_orgs drop constraint if exists callhelper_orgs_plan_check;
alter table public.callhelper_orgs
  add constraint callhelper_orgs_plan_check check (plan in ('trial', 'start', 'work'));
delete from public.callhelper_payments where plan = 'wow';
alter table public.callhelper_payments drop constraint if exists callhelper_payments_plan_check;
alter table public.callhelper_payments
  add constraint callhelper_payments_plan_check check (plan in ('start', 'work'));
