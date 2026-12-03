alter table public.callhelper_orgs
  drop column if exists crm_last,
  drop column if exists crm_secret,
  drop column if exists crm_url;
