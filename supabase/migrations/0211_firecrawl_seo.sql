-- Firecrawl в сборе запросов статей (lib/seo/serp.ts): выдача Google по
-- стране языка, когда Вордстат, Trends и планировщик промолчали. Расход —
-- из того же дневного лимита, своим видом.
alter table public.firecrawl_usage drop constraint if exists firecrawl_usage_kind_check;
alter table public.firecrawl_usage add constraint firecrawl_usage_kind_check
  check (kind in ('search', 'contacts', 'bloggers', 'seo'));
