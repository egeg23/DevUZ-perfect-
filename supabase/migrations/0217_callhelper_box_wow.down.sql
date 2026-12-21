-- Сначала отозвать подключения и дождаться удаления, включая файлы Google.
do $$ begin
  if exists (select 1 from public.callhelper_box_audio) or exists (select 1 from public.callhelper_box_stop) then raise exception 'Box cleanup pending'; end if;
end $$;
drop function public.ch_box_jobs();
drop view public.ch_box_progress,public.ch_box_current,public.ch_box_active;
drop table public.callhelper_box_audio,public.callhelper_box_pbx,public.callhelper_box_stop;
drop function public.ch_box_block();
drop trigger ch_reply_outcome on public.callhelper_replies;
drop trigger ch_outcome on public.callhelper_calls;
drop function public.ch_sync_outcome();
