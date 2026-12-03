-- Итоги звонков в CRM колл-центра (владелец, 03.12.2026: «Делай все пункты»
-- на «Выгрузка итогов звонка в amoCRM и Битрикс24»). Адрес https, куда
-- сервер шлёт итог после каждого звонка, секрет подписи (показывается один
-- раз при сохранении адреса, им подписывается тело HMAC-SHA256) и последняя
-- отправка: код ответа и время. Таблица закрыта RLS (0195): читает только
-- сервер ключом сервиса.
alter table public.callhelper_orgs
  add column if not exists crm_url text check (crm_url is null or (length(crm_url) <= 500 and crm_url like 'https://%')),
  add column if not exists crm_secret text check (crm_secret is null or crm_secret ~ '^[0-9a-f]{64}$'),
  add column if not exists crm_last jsonb;
