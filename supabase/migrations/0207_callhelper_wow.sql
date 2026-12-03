-- DevUz CallHelper: тариф WOW (владелец, 30.11.2026: «функция глобального RAG
-- доступна только после 5000 минут по новому виду подписки - WOW»;
-- 03.12.2026: «Делай все пункты»). Колл-центр на WOW получает в подсказках
-- общий опыт ниши. Ставит владелец, на сайте WOW не покупается; пакет минут
-- WOW-компания покупает как все, и строка пакета пишет её тариф.
alter table public.callhelper_orgs drop constraint if exists callhelper_orgs_plan_check;
alter table public.callhelper_orgs
  add constraint callhelper_orgs_plan_check check (plan in ('trial', 'start', 'work', 'wow'));

alter table public.callhelper_payments drop constraint if exists callhelper_payments_plan_check;
alter table public.callhelper_payments
  add constraint callhelper_payments_plan_check check (plan in ('start', 'work') or (plan = 'wow' and kind = 'pack'));
