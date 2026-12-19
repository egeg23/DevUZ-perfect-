-- Откат только до включения второго офиса. Никогда не объединять историю автоматически.
set local lock_timeout = '3s';
do $undo$
declare t text; found_other boolean;
begin
  foreach t in array array['audit_events','staff','leads','prospects','projects','staff_tasks','staff_task_events','staff_bell','staff_broadcasts','scout_signals','scout_tenders','scout_chats','lead_messages','lead_notices','lead_offers','lead_reminders','lead_streams','lead_transfers','project_payments','project_shares','outreach_messages','outreach_edits','touch_portions','talk_reviews','sales_marks','mockup_offers','letter_texts','protos','proto_codes','proto_views','contracts','contract_invoices','orders','tg_account_staff','tg_accounts','push_subscriptions','panel_presence','panel_usage','learn_attempts','reviews','plans','payouts','team_invites','team_news_sent','voice_notes','maps_campaigns','maps_places','bot_text_edits'] loop
    execute format('select exists(select 1 from public.%I where office in (''pl'',''private''))',t) into found_other;
    if found_other then raise exception 'Separate office data present'; end if;
    execute format('drop trigger guard_office on public.%I',t);
    execute format('alter table public.%I drop column office',t);
  end loop;
end
$undo$;
drop function public.check_devuz_office();
notify pgrst, 'reload schema';
