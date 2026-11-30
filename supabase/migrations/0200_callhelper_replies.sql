-- DevUz CallHelper: обучение на репликах операторов (владелец, 30.11.2026:
-- «сделать систему самообучения на ответов опытных операторов… Живое общение
-- вместо банального впариванря скрипта», «По умолчанию включено»; отключить
-- можно только на тарифе WOW: «хотябы сделаем такую возможность на самом
-- дорогом третьем тарифе, но не на первых двух»).
--
-- Что хранится: ответ оператора текстом на возражение клиента, название
-- возражения, этап и дошёл ли звонок до цели. Слова клиента и звук не
-- хранятся, телефоны и почта вырезаны до записи. Строка на звонок и
-- возражение. Читает и пишет только сервер.

create table if not exists public.callhelper_replies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.callhelper_orgs(id) on delete cascade,
  call_id uuid not null references public.callhelper_calls(id) on delete cascade,
  operator text check (operator is null or length(operator) <= 120),
  niche text check (niche is null or length(niche) <= 40),
  objection text not null check (length(objection) between 1 and 80),
  stage text check (stage is null or length(stage) <= 80),
  reply text not null check (length(reply) between 1 and 400),
  -- Своими словами: ответ не похож на ответ сценария.
  own boolean not null default false,
  -- Звонок прошёл все этапы сценария.
  booked boolean not null default false,
  created_at timestamptz not null default now(),
  unique (call_id, objection)
);
create index if not exists callhelper_replies_org_idx on public.callhelper_replies (org_id, created_at desc);
create index if not exists callhelper_replies_niche_idx on public.callhelper_replies (niche, objection) where own and booked;
alter table public.callhelper_replies enable row level security;

alter table public.callhelper_orgs
  add column if not exists learn_off boolean not null default false;
