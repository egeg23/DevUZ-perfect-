-- DevUz CallHelper: оплата по счёту для юрлиц и ИП (владелец, 03.12.2026,
-- «Делай все пункты»: колл-центру-юрлицу нужен счёт и акт, а не только СБП).
-- Счёт — та же строка callhelper_payments: method = 'invoice', реквизиты
-- покупателя (buyer), номер счёта и акта (invoice_no, по порядку только у
-- счетов), ключ ссылки на документы (doc_token) и отметка «владельцу
-- написали о счёте» (invoice_told_at). Оплату отмечает владелец в панели,
-- дальше тот же settle, что после Platega. pay_url у счёта пустой: свип
-- Platega его не спрашивает.
create sequence if not exists public.callhelper_invoice_no;
-- Номера счетов берёт только сервер: чужие роли номера не сдвигают.
revoke all on sequence public.callhelper_invoice_no from anon, authenticated;

alter table public.callhelper_payments
  add column if not exists method text not null default 'sbp' check (method in ('sbp', 'invoice')),
  add column if not exists buyer jsonb,
  add column if not exists invoice_no integer unique,
  add column if not exists doc_token text unique check (doc_token is null or doc_token ~ '^[A-Za-z0-9_-]{32,64}$'),
  add column if not exists invoice_told_at timestamptz;

create or replace function public.callhelper_invoice_number()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.method = 'invoice' and new.invoice_no is null then
    new.invoice_no := nextval('public.callhelper_invoice_no');
  end if;
  return new;
end;
$$;

drop trigger if exists callhelper_invoice_number on public.callhelper_payments;
create trigger callhelper_invoice_number
  before insert on public.callhelper_payments
  for each row execute function public.callhelper_invoice_number();

create index if not exists callhelper_payments_invoices
  on public.callhelper_payments (status, created_at desc)
  where method = 'invoice';
