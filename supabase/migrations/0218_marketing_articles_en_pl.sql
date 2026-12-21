-- Статьи о маркетинге на английском и польском (владелец, 15.12.2026: «Добавь»).
-- У каждой версии свой запрос и регион поиска: английская — США, Великобритания,
-- Канада; польская — Польша. Версия пишется не у каждой статьи, поэтому колонки
-- пустые по умолчанию; _tried_at — когда пробовали (досылка не чаще раза в неделю),
-- _query — запрос версии, _note — почему не вышла.
alter table public.marketing_articles
  add column if not exists en jsonb,
  add column if not exists pl jsonb,
  add column if not exists en_query text,
  add column if not exists pl_query text,
  add column if not exists en_note text,
  add column if not exists pl_note text,
  add column if not exists en_tried_at timestamptz,
  add column if not exists pl_tried_at timestamptz;
