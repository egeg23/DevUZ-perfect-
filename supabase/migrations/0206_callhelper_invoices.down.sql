drop index if exists public.callhelper_payments_invoices;
drop trigger if exists callhelper_invoice_number on public.callhelper_payments;
drop function if exists public.callhelper_invoice_number();
alter table public.callhelper_payments
  drop column if exists invoice_told_at,
  drop column if exists doc_token,
  drop column if exists invoice_no,
  drop column if exists buyer,
  drop column if exists method;
drop sequence if exists public.callhelper_invoice_no;
