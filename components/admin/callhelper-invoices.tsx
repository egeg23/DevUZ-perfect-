"use client";

import { useState, useTransition } from "react";

import { cancelInvoiceAction, confirmInvoiceAction, issueInvoiceAction } from "@/app/admin/callhelper/actions";
import { usePanelDict } from "@/components/admin/panel-locale";
import { callhelperDict } from "@/content/admin-panel/callhelper";
import { PAY_MONTHS } from "@/lib/callhelper/billing";
import type { BankInvoiceRow } from "@/lib/callhelper/billing-store";
import { CALLHELPER_PACKS, CALLHELPER_TARIFFS } from "@/lib/callhelper/tariffs";

const BTN = "rounded-lg bg-green px-3 py-1.5 text-sm font-medium text-ink disabled:opacity-60";
const QUIET = "rounded-lg border border-line px-3 py-1.5 text-sm text-muted hover:text-text disabled:opacity-60";

const FIELD = "w-full rounded-lg border border-line bg-transparent px-3 py-1.5 text-sm text-text";

const day = (iso: string) => new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(0, 10);

/**
 * «Счета юрлиц» в разделе DevUz CallHelper — только владельцу. Компания
 * написала в поддержку: «Выставить счёт» даёт ссылку на счёт, «Оплата
 * пришла» включает тариф тем же путём, что подтверждение Platega.
 */
export function CallHelperInvoices({ rows, orgs, result }: { rows: BankInvoiceRow[]; orgs: { id: string; name: string }[]; result: string | null }) {
  const t = usePanelDict(callhelperDict);
  return (
    <section id="invoices" className="mt-6 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{t.invTitle}</h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.invLead}</p>
      <IssueForm orgs={orgs} />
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

/** Форма счёта: отправка без перезагрузки, при ошибке вписанное остаётся. */
function IssueForm({ orgs }: { orgs: { id: string; name: string }[] }) {
  const t = usePanelDict(callhelperDict);
  const [what, setWhat] = useState<string>(CALLHELPER_TARIFFS[0].key);
  const [busy, start] = useTransition();
  const [done, setDone] = useState<Awaited<ReturnType<typeof issueInvoiceAction>> | null>(null);
  const text = (name: string, label: string, required = false, max = 200) => (
    <label className="grid gap-1 text-xs text-muted">
      {label}
      <input name={name} required={required} maxLength={max} className={FIELD} />
    </label>
  );
  return (
    <details className="mt-3 rounded-xl border border-line p-3">
      <summary className="cursor-pointer text-sm font-medium">{t.invIssue}</summary>
      <form
        className="mt-3 grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setDone(null);
          start(async () => setDone(await issueInvoiceAction(data)));
        }}
      >
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="grid gap-1 text-xs text-muted">
            {t.invOrg}
            <select name="org" required defaultValue="" className={FIELD}>
              <option value="" disabled />
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-muted">
            {t.invWhat}
            <select name="what" value={what} onChange={(e) => setWhat(e.target.value)} className={FIELD}>
              {CALLHELPER_TARIFFS.map((p) => (
                <option key={p.key} value={p.key}>
                  «{p.name}», {p.rub.toLocaleString("ru-RU")} ₽
                </option>
              ))}
              {CALLHELPER_PACKS.map((p) => (
                <option key={p.key} value={`pack:${p.key}`}>
                  {t.invPack(p.minutes.toLocaleString("ru-RU"))}, {p.rub.toLocaleString("ru-RU")} ₽
                </option>
              ))}
            </select>
          </label>
          {what.startsWith("pack:") ? null : (
            <>
              <label className="grid gap-1 text-xs text-muted">
                {t.invSeats}
                <input name="operators" type="number" min={1} max={500} defaultValue={1} required className={FIELD} />
              </label>
              <label className="grid gap-1 text-xs text-muted">
                {t.invMonths}
                <select name="months" className={FIELD}>
                  {PAY_MONTHS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
        <p className="text-xs text-muted">{t.invOrgHint}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {text("company", t.invCompany, true)}
          {text("inn", t.invTax, true, 24)}
          {text("address", t.invAddress, true, 300)}
          {text("kpp", t.invKpp, false, 9)}
          {text("account", t.invAccount, false, 40)}
          {text("bik", t.invBik, false, 12)}
          {text("bank", t.invBank)}
          {text("email", t.invEmail, false, 120)}
        </div>
        {done && "error" in done ? (
          <p role="alert" className="text-sm text-gold">
            {t.invError(done.error)}
          </p>
        ) : null}
        {done && "url" in done ? (
          <p role="status" className="text-sm text-green">
            {t.invMade(done.number)}{" "}
            <a href={done.url} target="_blank" rel="noopener noreferrer" className="break-all underline">
              https://devuz.studio{done.url}
            </a>
          </p>
        ) : null}
        <button type="submit" disabled={busy} className={`${BTN} w-fit`}>
          {t.invIssue}
        </button>
      </form>
    </details>
  );
}
