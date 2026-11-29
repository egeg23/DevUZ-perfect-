alter table public.callhelper_payments drop column if exists signup, drop column if exists session_given_at;
drop table if exists public.callhelper_sessions;
drop index if exists public.callhelper_orgs_login_idx;
alter table public.callhelper_orgs
  drop column if exists login,
  drop column if exists pass_hash,
  drop column if exists inn,
  drop column if exists phone,
  drop column if exists owner_name;
