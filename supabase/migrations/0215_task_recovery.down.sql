-- Откат не отменяет выполненных вручную передач и не удаляет их историю.
drop function if exists public.recover_office_task(uuid,uuid,uuid,timestamptz,uuid);
alter table public.staff_tasks drop column if exists overdue_creator_pending;
notify pgrst, 'reload schema';
