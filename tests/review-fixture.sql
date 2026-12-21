-- Синтетическая схема для одноразового сервера, только затронутые поля.
create role service_role;
create role anon;
create role authenticated;
create table staff (
 id uuid primary key, role text, office text, is_active boolean, section_access jsonb default '{}',
 username text, display_name text default 'Test'
);
create table prospects (
 id uuid primary key, office text, status text, target_kind text, target text, claimed_by uuid,
 autopilot_at timestamptz, request_no text, closed_reason text, lead_id uuid, sent_at timestamptz,
 touched_by uuid, touched_at timestamptz, dispatch_by uuid, dispatch_at timestamptz,
 autopilot_replied_at timestamptz, ai_handling boolean, label text, host text, manual_note text,
 message text, draft text, failure text, letter_wanted text, letter_wanted_at timestamptz,
 boss_promised_at timestamptz
);
create table leads (
 id uuid primary key default gen_random_uuid(), source text, office text, request_no text unique, locale text,
 contact_name text, company text, contact_kind text, contact_handle text, niche text, niche_tier integer,
 expertise text, services text[], budget text, authority text, need text, timing text, intent text,
 score integer, grade text, priority text, summary jsonb, notes text, status text,
 assigned_staff_id uuid, assigned_to text, assigned_at timestamptz
);
create table staff_tasks (
 id uuid primary key, creator_id uuid, office text, assignee_id uuid, updated_at timestamptz, status text,
 last_actor_id uuid, last_event text, taken_at timestamptz, notified_at timestamptz,
 tg_chat text, tg_message_id bigint, take_nudged_at timestamptz, soon_nudged_at timestamptz,
 overdue_sent_at timestamptz, awaiting_date_at timestamptz
);
create table staff_task_events (task_id uuid,actor_id uuid,kind text,changes jsonb,at timestamptz);
create table audit_events (
 actor_staff_id uuid,action text,target_type text,target_id text,ip inet,meta jsonb,
 constraint fail_in_test check (ip is distinct from '192.0.2.1'::inet)
);
grant select,insert,update on all tables in schema public to service_role;
insert into staff(id,role,office,is_active) values
 ('00000000-0000-0000-0000-000000000001','head','uz_ge',true),
 ('00000000-0000-0000-0000-000000000002','head','pl',true),
 ('00000000-0000-0000-0000-000000000003','admin','all',true),
 ('00000000-0000-0000-0000-000000000004','manager','uz_ge',false);
