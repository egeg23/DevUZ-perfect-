-- DevUz CallHelper: физическое лицо или компания (владелец, 22.12.2026:
-- «Убери графу "страна компании"… давай разделим - физическое лицо и
-- юридическое лицо. Для физ лиц у нас есть платега и крипта, для юр лиц -
-- через поддержку оплата»). Кто был раньше — компании.
--
-- Колонка country из 0220 жила один день и нигде не читается.

alter table public.callhelper_orgs
  add column if not exists party text not null default 'company' check (party in ('person', 'company')),
  drop column if exists country;

alter table public.callhelper_trials
  add column if not exists party text not null default 'company' check (party in ('person', 'company')),
  alter column inn drop not null,
  drop column if exists country;
alter table public.callhelper_trials drop constraint if exists callhelper_trials_party_inn;
alter table public.callhelper_trials add constraint callhelper_trials_party_inn check (party = 'person' or inn is not null);

alter table public.callhelper_payments drop constraint if exists callhelper_payments_method_check;
alter table public.callhelper_payments add constraint callhelper_payments_method_check check (method in ('sbp', 'crypto', 'invoice'));
