-- Обратно к почте и российскому ИНН: кабинеты с логином-номером и компании
-- других стран прежние проверки не прошли бы, поэтому логин у них снимается.
alter table public.callhelper_orgs drop constraint if exists callhelper_orgs_login_check;
update public.callhelper_orgs set login = null where login ~ '^[0-9]{11,15}$';
alter table public.callhelper_orgs add constraint callhelper_orgs_login_check
  check (login is null or (length(login) <= 120 and login = lower(login) and login ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
alter table public.callhelper_orgs drop constraint if exists callhelper_orgs_inn_check;
alter table public.callhelper_orgs add constraint callhelper_orgs_inn_check check (inn is null or inn ~ '^[0-9]{10}([0-9]{2})?$') not valid;
alter table public.callhelper_orgs drop column if exists country;
alter table public.callhelper_trials drop constraint if exists callhelper_trials_inn_check;
alter table public.callhelper_trials add constraint callhelper_trials_inn_check check (inn ~ '^[0-9]{10}([0-9]{2})?$') not valid;
alter table public.callhelper_trials drop column if exists country;
