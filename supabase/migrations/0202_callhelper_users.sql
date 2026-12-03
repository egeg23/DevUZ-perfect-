-- DevUz CallHelper: несколько входов в кабинет колл-центра (владелец,
-- 03.12.2026: «Несколько входов в кабинет: руководителю, старшему смены и
-- контролю качества нужны свои входы с разными правами»).
--
-- Хозяин кабинета — по-прежнему почта и пароль в callhelper_orgs (его сессии
-- без user_id). Остальных заводит хозяин в «Настройках»: роль owner, supervisor
-- (старший смены) или qa (контроль качества). Пароль — только отпечатком
-- scrypt, первый пароль временный (temp_pass), человек меняет его сам.
-- Почта уникальна на всю платформу: сверку с callhelper_orgs.login делает код.

create table if not exists public.callhelper_users (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.callhelper_orgs(id) on delete cascade,
  email text not null check (length(email) <= 120 and email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name text not null check (length(name) between 1 and 120),
  role text not null check (role in ('owner', 'supervisor', 'qa')),
  pass_hash text not null check (length(pass_hash) <= 200),
  temp_pass boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);
create unique index if not exists callhelper_users_email_idx on public.callhelper_users (email);
create index if not exists callhelper_users_org_idx on public.callhelper_users (org_id);
alter table public.callhelper_users enable row level security;

alter table public.callhelper_sessions
  add column if not exists user_id uuid references public.callhelper_users(id) on delete cascade;
create index if not exists callhelper_sessions_user_idx on public.callhelper_sessions (user_id) where user_id is not null;
