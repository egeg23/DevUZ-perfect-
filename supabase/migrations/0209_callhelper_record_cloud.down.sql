drop table if exists public.callhelper_recordings;
drop table if exists public.callhelper_record_links;
alter table public.callhelper_orgs drop constraint if exists callhelper_orgs_record_target_check;
alter table public.callhelper_orgs drop constraint if exists callhelper_orgs_record_days_check;
alter table public.callhelper_orgs drop column if exists record_target;
alter table public.callhelper_orgs drop column if exists record_days;
alter table public.callhelper_orgs drop column if exists record_devuz_at;
