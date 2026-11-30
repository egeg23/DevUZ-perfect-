-- DevUz CallHelper: личный кабинет руководителя колл-центра по почте и паролю
-- (владелец, 29.11.2026: «Давай сделаем личные кабинеты для пользователей,
-- чтобы оплата автоматически создавала им кабинет если до сих пор нет, там
-- логин пароль, вся статистика по звонкам для руководителя, главные ошибки по
-- сотрудникам и тд. Баланс, оставшиеся минуты»).
--
-- Вход — почта (`login`) и пароль: в базе только отпечаток scrypt. Ключ chk_
-- остаётся для расширения операторов и API. Сессия кабинета — строка
-- `callhelper_sessions`, в куке только случайный токен, в базе его отпечаток.
-- Покупка без кабинета: данные будущего кабинета лежат в счёте (`signup`,
-- пароль — отпечатком), кабинет заводится, когда Platega подтвердила оплату.

alter table public.callhelper_orgs
  add column if not exists login text check (login is null or (length(login) <= 120 and login = lower(login) and login ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  add column if not exists pass_hash text check (pass_hash is null or length(pass_hash) <= 200),
  add column if not exists inn text check (inn is null or inn ~ '^[0-9]{10}([0-9]{2})?$'),
  add column if not exists phone text check (phone is null or phone ~ '^[0-9]{11,15}$'),
  add column if not exists owner_name text check (owner_name is null or length(owner_name) <= 120);
create unique index if not exists callhelper_orgs_login_idx on public.callhelper_orgs (login) where login is not null;

create table if not exists public.callhelper_sessions (
  token_hash text primary key check (length(token_hash) = 64),
  org_id uuid not null references public.callhelper_orgs(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists callhelper_sessions_org_idx on public.callhelper_sessions (org_id);
alter table public.callhelper_sessions enable row level security;

alter table public.callhelper_payments
  add column if not exists signup jsonb,
  -- Вход в новый кабинет по ссылке возврата — один раз.
  add column if not exists session_given_at timestamptz;
