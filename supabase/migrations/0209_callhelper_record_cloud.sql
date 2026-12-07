-- DevUz CallHelper: записи разговоров в облако (владелец, 07.12.2026: «чтобы
-- при загрузке не на свой компьютер, а в какой-нибудь общий Google диск…
-- Либо на нашем Яндекс.Облаке… либо… на Google диск»; на выбор — «Оба
-- варианта»). Куда пишет расширение, решает руководитель кабинета:
-- компьютер оператора, Google Диск или Яндекс Диск самого колл-центра или
-- хранилище DevUz (наш Яндекс Диск, по договору поручения, со сроком).
alter table public.callhelper_orgs add column if not exists record_target text not null default 'local';
alter table public.callhelper_orgs drop constraint if exists callhelper_orgs_record_target_check;
alter table public.callhelper_orgs add constraint callhelper_orgs_record_target_check
  check (record_target in ('local', 'gdrive', 'ydisk', 'devuz'));
-- Сколько дней хранить записи в хранилище DevUz, и когда Заказчик согласился на хранение у нас.
alter table public.callhelper_orgs add column if not exists record_days integer not null default 90;
alter table public.callhelper_orgs drop constraint if exists callhelper_orgs_record_days_check;
alter table public.callhelper_orgs add constraint callhelper_orgs_record_days_check check (record_days between 7 and 365);
alter table public.callhelper_orgs add column if not exists record_devuz_at timestamptz;

-- Подключённый диск колл-центра: ключ обновления — только зашифрованным (lib/ads/crypto.ts).
create table if not exists public.callhelper_record_links (
  org_id uuid primary key references public.callhelper_orgs(id) on delete cascade,
  provider text not null check (provider in ('google', 'yandex')),
  token text not null,
  account text,
  folder_id text,
  connected_at timestamptz not null default now()
);
alter table public.callhelper_record_links enable row level security;

-- Записи в хранилище DevUz: что лежит, до какого дня, удалено ли.
create table if not exists public.callhelper_recordings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.callhelper_orgs(id) on delete cascade,
  call_id uuid,
  operator text,
  name text not null,
  kind text not null check (kind in ('audio', 'text')),
  path text not null,
  size bigint,
  uploaded boolean not null default false,
  created_at timestamptz not null default now(),
  delete_after timestamptz not null,
  deleted_at timestamptz
);
create index if not exists callhelper_recordings_org_idx on public.callhelper_recordings (org_id, created_at desc);
create index if not exists callhelper_recordings_due_idx on public.callhelper_recordings (delete_after) where deleted_at is null;
alter table public.callhelper_recordings enable row level security;
