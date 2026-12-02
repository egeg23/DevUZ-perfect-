-- Свой пакет минут кабинета на месяц (тестовый доступ, владелец, 02.12.2026:
-- «Начисли им по 500 минут»). Задан — вместо пакета тарифа, и сверх него
-- подсказки встают (`minutes_over`): тестовый доступ не тратит распознавание
-- и модель без предела. Пусто — как раньше, пакет тарифа × места.
alter table public.callhelper_orgs
  add column if not exists minutes_cap integer check (minutes_cap is null or minutes_cap > 0);
