"use client";

import { cancelInvoiceAction, confirmInvoiceAction } from "@/app/admin/callhelper/actions";
import { usePanelDict } from "@/components/admin/panel-locale";
import { callhelperDict } from "@/content/admin-panel/callhelper";
import type { BankInvoiceRow } from "@/lib/callhelper/billing-store";

const BTN = "rounded-lg bg-green px-3 py-1.5 text-sm font-medium text-ink disabled:opacity-60";
const QUIET = "rounded-lg border border-line px-3 py-1.5 text-sm text-muted hover:text-text disabled:opacity-60";

const day = (iso: string) => new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(0, 10);

/**
 * «Счета юрлиц» в разделе DevUz CallHelper — только владельцу. Колл-центр
 * выставил себе счёт в кабинете и заплатил переводом: «Оплата пришла»
 * включает тариф тем же путём, что подтверждение Platega.
 */
export function CallHelperInvoices({ rows, result }: { rows: BankInvoiceRow[]; result: string | null }) {
  const t = usePanelDict(callhelperDict);
  return (
    <section id="invoices" className="mt-6 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{t.invTitle}</h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.invLead}</p>
      {result ? (
        <p data-result={result === "paid" || result === "cancelled" ? "ok" : "warn"} className="mt-2 text-sm text-green">
          {t.invResult(result)}
        </p>
      ) : null}
      {rows.length ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full sm:min-w-[44rem] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-1 pr-3 font-normal">{t.invNumber}</th>
                <th className="py-1 pr-3 font-normal">{t.invBuyer}</th>
                <th className="py-1 pr-3 font-normal">{t.invWhat}</th>
                <th className="py-1 pr-3 text-right font-normal">{t.invSum}</th>
                <th className="py-1 pr-3 font-normal">{t.invState}</th>
                <th className="py-1 font-normal" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line align-top">
                  <td className="py-2 pr-3">
                    <b>{r.number}</b>
                    <span className="block text-xs text-muted">{day(r.createdAt)}</span>
                  </td>
                  <td className="py-2 pr-3">
                    {r.company}
                    <span className="block text-xs text-muted">
                      {t.invInn} {r.inn}
                      {r.orgName && r.orgName !== r.company ? ` · ${r.orgName}` : ""}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-xs text-muted">{r.what}</td>
                  <td className="py-2 pr-3 text-right">{r.amountRub.toLocaleString("ru-RU")} ₽</td>
                  <td className="py-2 pr-3">
                    <span className={r.status === "paid" ? "text-green" : r.status === "failed" ? "text-muted" : "text-gold"}>{t.invStatus(r.status)}</span>
                    {r.paidAt ? <span className="block text-xs text-muted">{day(r.paidAt)}</span> : null}
                    <span className="block text-xs">
                      {r.docUrl ? (
                        <a href={r.docUrl} target="_blank" rel="noopener noreferrer" className="text-green hover:underline">
                          {t.invDoc}
                        </a>
                      ) : null}
                      {r.actUrl ? (
                        <>
                          {" · "}
                          <a href={r.actUrl} target="_blank" rel="noopener noreferrer" className="text-green hover:underline">
                            {t.invAct}
                          </a>
                        </>
                      ) : null}
                    </span>
                  </td>
                  <td className="py-2">
                    {r.status === "pending" ? (
                      <div className="flex flex-wrap gap-2">
                        <form action={confirmInvoiceAction} onSubmit={(e) => (window.confirm(t.invPaidAsk) ? undefined : e.preventDefault())}>
                          <input type="hidden" name="payment" value={r.id} />
                          <button type="submit" className={BTN}>
                            {t.invPaid}
                          </button>
                        </form>
                        <form action={cancelInvoiceAction} onSubmit={(e) => (window.confirm(t.invCancelAsk) ? undefined : e.preventDefault())}>
                          <input type="hidden" name="payment" value={r.id} />
                          <button type="submit" className={QUIET}>
                            {t.invCancel}
                          </button>
                        </form>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">{t.invEmpty}</p>
      )}
    </section>
  );
}
