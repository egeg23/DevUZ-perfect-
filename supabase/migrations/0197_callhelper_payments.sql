-- DevUz CallHelper: оплата тарифа из кабинета колл-центра через Platega
-- (владелец, 26.11.2026: «Платежку подключим… Как будет одобрено - начнем»;
-- 28.11.2026 на «оплата, но выключенной до одобрения» — «Давай»).
--
-- Строка — счёт Platega: номер строки и есть номер платежа у Platega.
-- «Оплачено» ставит только ответ Platega (lib/callhelper/billing-store.ts),
-- и только один раз: условным обновлением pending → paid, после которого
-- колл-центру продлевается «оплачено до». Счёт остаётся и после удаления
-- колл-центра: это деньги. Строка владельцу — с 08:00 до 21:00 по Ташкенту,
-- оплата ночью — утром (`told_at`).

create table if not exists public.callhelper_payments (
  id uuid primary key,
  created_at timestamptz not null default now(),
  org_id uuid references public.callhelper_orgs(id) on delete set null,
  plan text not null check (plan in ('start', 'work')),
  operators integer not null check (operators between 1 and 500),
  months integer not null check (months in (1, 3, 6, 12)),
  amount_rub integer not null check (amount_rub > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  pay_url text check (pay_url is null or length(pay_url) <= 1000),
  paid_at timestamptz,
  paid_until timestamptz,
  -- Строка владельцу ушла (днём, правило «Ночью бот молчит»).
  told_at timestamptz
);
create index if not exists callhelper_payments_org_idx on public.callhelper_payments (org_id, created_at desc);
create index if not exists callhelper_payments_pending_idx on public.callhelper_payments (created_at desc) where status = 'pending';

alter table public.callhelper_payments enable row level security;
