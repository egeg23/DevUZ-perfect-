-- DevUz CallHelper: личные ключи операторов (владелец, 30.11.2026: «Давай
-- пофиксим то что ты указал в слабых местах»: общий ключ нельзя отозвать у
-- одного человека, имя оператор пишет сам, ключ можно переслать).
--
-- Оператора заводит руководитель в кабинете: имя закреплено, ключ `cho_…`
-- показывается один раз, в базе только отпечаток. Отключили — ключ сразу не
-- работает, остальные звонят дальше. Пока у колл-центра есть хоть один
-- включённый оператор, общий ключ `chk_…` звонков не начинает.

create table if not exists public.callhelper_operators (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.callhelper_orgs(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  key_hash text not null unique check (length(key_hash) = 64),
  key_hint text not null check (length(key_hint) <= 8),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  disabled_at timestamptz
);
create unique index if not exists callhelper_operators_name_idx on public.callhelper_operators (org_id, lower(name));
create index if not exists callhelper_operators_org_idx on public.callhelper_operators (org_id);
alter table public.callhelper_operators enable row level security;

alter table public.callhelper_calls
  add column if not exists operator_id uuid references public.callhelper_operators(id) on delete set null;
create index if not exists callhelper_calls_operator_idx on public.callhelper_calls (operator_id) where ended_at is null;
