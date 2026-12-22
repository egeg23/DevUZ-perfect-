-- Обратно: крипта считается СБП-счётом, у физлиц в пробных ставится заглушка номера.
update public.callhelper_payments set method = 'sbp' where method = 'crypto';
alter table public.callhelper_payments drop constraint if exists callhelper_payments_method_check;
alter table public.callhelper_payments add constraint callhelper_payments_method_check check (method in ('sbp', 'invoice'));
alter table public.callhelper_trials drop constraint if exists callhelper_trials_party_inn;
update public.callhelper_trials set inn = 'P' || phone where inn is null;
alter table public.callhelper_trials
  alter column inn set not null,
  drop column if exists party,
  add column if not exists country text not null default 'RU' check (country ~ '^[A-Z]{2}$');
alter table public.callhelper_orgs
  drop column if exists party,
  add column if not exists country text not null default 'RU' check (country ~ '^[A-Z]{2}$');
