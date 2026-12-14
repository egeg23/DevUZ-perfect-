delete from public.firecrawl_usage where kind = 'seo';
alter table public.firecrawl_usage drop constraint if exists firecrawl_usage_kind_check;
alter table public.firecrawl_usage add constraint firecrawl_usage_kind_check
  check (kind in ('search', 'contacts', 'bloggers'));
