-- DevUz CallHelper: пакеты минут вместо оплаты сверх тарифа (владелец,
-- 03.12.2026: «Перерасход минут мы не делаем. Оплатил - получил. Можем
-- сделать возможность докупать пакеты минут… Не поминутно»).
-- Счёт на пакет — та же строка callhelper_payments: kind = 'pack', минуты
-- пакета и месяц, в котором они действуют (по Москве, 'ГГГГ-ММ'). План,
-- места и месяцы у такой строки — те, что были у колл-центра при покупке
-- (проверки 0197 не меняются), «оплачено до» пакет не двигает.
alter table public.callhelper_payments
  add column if not exists kind text not null default 'tariff' check (kind in ('tariff', 'pack')),
  add column if not exists pack_minutes integer check (pack_minutes is null or pack_minutes > 0),
  add column if not exists pack_month text check (pack_month is null or pack_month ~ '^\d{4}-\d{2}$');

create index if not exists callhelper_payments_packs
  on public.callhelper_payments (org_id, pack_month)
  where kind = 'pack' and status = 'paid';
