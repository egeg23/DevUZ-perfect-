alter table public.marketing_articles
  drop column if exists en,
  drop column if exists pl,
  drop column if exists en_query,
  drop column if exists pl_query,
  drop column if exists en_note,
  drop column if exists pl_note,
  drop column if exists en_tried_at,
  drop column if exists pl_tried_at;
