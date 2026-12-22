-- Звонки из расширения для обучения CallHelper (владелец, 21.12.2026: «Мы должны
-- полностью записывать разговоры чтобы по ним дообучать наш сервис», хранить —
-- «на гугл диске просто»). Звук и текст разговора лежат в архиве DevUz на Google
-- Диске (то же подключение, что у архива DevUz Box), здесь — только учёт файлов
-- и срок удаления. Слов разговора и звука в базе нет.
create table public.callhelper_train_files (
  id uuid primary key default gen_random_uuid(),
  -- Без внешних ключей: удалили колл-центр или звонок — строка остаётся, и свип
  -- всё равно удалит файл с Диска в свой срок.
  org_id uuid not null,
  call_id uuid not null,
  kind text not null check (kind in ('audio', 'text')),
  niche text,
  drive_id text unique,
  size bigint check (size is null or size > 0),
  seconds integer check (seconds is null or seconds >= 0),
  uploaded boolean not null default false,
  created_at timestamptz not null default now(),
  delete_after timestamptz not null,
  deleted_at timestamptz,
  unique (call_id, kind)
);
create index ch_train_sweep on public.callhelper_train_files (delete_after) where deleted_at is null;
create index ch_train_org on public.callhelper_train_files (org_id, created_at desc);
alter table public.callhelper_train_files enable row level security;
-- Только сервис (ключ сервиса обходит RLS): политик для ролей нет.
revoke all on public.callhelper_train_files from anon, authenticated;
