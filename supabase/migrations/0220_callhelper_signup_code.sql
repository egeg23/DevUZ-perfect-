-- DevUz CallHelper: регистрация кодом из бота и компания любой страны
-- (владелец, 22.12.2026: «девуз бот > поделиться номером телефона > выслать
-- код. Логин будет номер телефона»; «вывели распознавание на русском языке но
-- не для пользователей из России»).
--
-- Логин кабинета — почта или номер телефона цифрами. Налоговый номер — любой
-- страны (lib/callhelper/countries.ts), страна отдельно; старые строки — RU.

alter table public.callhelper_orgs drop constraint if exists callhelper_orgs_login_check;
alter table public.callhelper_orgs add constraint callhelper_orgs_login_check
  check (login is null or (length(login) <= 120 and login = lower(login) and (login ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or login ~ '^[0-9]{11,15}$')));

alter table public.callhelper_orgs drop constraint if exists callhelper_orgs_inn_check;
alter table public.callhelper_orgs add constraint callhelper_orgs_inn_check check (inn is null or inn ~ '^[0-9A-Z]{5,20}$');
alter table public.callhelper_orgs add column if not exists country text not null default 'RU' check (country ~ '^[A-Z]{2}$');

alter table public.callhelper_trials drop constraint if exists callhelper_trials_inn_check;
alter table public.callhelper_trials add constraint callhelper_trials_inn_check check (inn ~ '^[0-9A-Z]{5,20}$');
alter table public.callhelper_trials add column if not exists country text not null default 'RU' check (country ~ '^[A-Z]{2}$');
