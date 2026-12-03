import { recheckBalance, saveBillingKey } from "@/app/admin/callhelper/actions";
import { SubmitButton } from "@/components/admin/submit-button";
import { callhelperDict } from "@/content/admin-panel/callhelper";
import { pick, type PanelLocale } from "@/lib/admin/i18n";
import { money, type BalanceSnapshot } from "@/lib/callhelper/yandex-balance";

const FIELD = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-text focus:border-green/60 focus:outline-none";
const WHEN = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" });
const rub = (n: number) => `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(n)} ₽`;

/**
 * «Баланс Яндекс Облака» в разделе DevUz CallHelper — только владельцу.
 * Ключ на страницу не попадает: «задано / пусто», остаток и дни из снимка
 * (`stats_snapshots` «callhelper-yandex-balance»), итог действия — из ?b=….
 */
export function CallHelperBalance({
  locale,
  state,
  snap,
  result,
}: {
  locale: PanelLocale;
  state: { account: boolean; key: boolean };
  snap: BalanceSnapshot | null;
  result: string | null;
}) {
  const t = pick(callhelperDict, locale);
  const message = result ? t.balResult(result) : "";
  const good = result === "ok" || result === "fresh";
  const ready = state.account && state.key;
  const low = snap && snap.days !== null && snap.days !== undefined && snap.days <= 3;
  return (
    <section id="balance" className="mt-6 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{t.balTitle}</h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.balLead}</p>

      {ready ? (
        snap && snap.balance !== undefined ? (
          <div className="mt-3 rounded-xl border border-line p-3">
            <div className="text-xs text-muted">{t.balNow}</div>
            <div className={`mt-1 text-2xl font-semibold tabular-nums ${low ? "text-gold" : ""}`}>{money({ balance: snap.balance, currency: snap.currency ?? "RUB" })}</div>
            <div className="text-xs text-muted">{typeof snap.days === "number" ? t.balDays(snap.days) : t.balNoSpend}</div>
            {snap.avg ? <div className="text-xs text-muted">{t.balAvg(rub(snap.avg))}</div> : null}
            <div className="text-xs text-muted">{t.balAt(WHEN.format(new Date(snap.at)))}</div>
            {snap.error ? <p className="mt-2 text-xs text-gold">{t.balLastError(t.balResult(snap.error))}</p> : null}
          </div>
        ) : snap?.error ? (
          <p className="mt-3 text-xs text-gold">{t.balLastError(t.balResult(snap.error))}</p>
        ) : (
          <p className="mt-3 text-xs text-muted">{t.balNever}</p>
        )
      ) : null}

      <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-muted">
        <li>{t.balStep1}</li>
        <li>{t.balStep2}</li>
        <li>{t.balStep3}</li>
        <li>{t.balStep4}</li>
      </ol>
      {message ? (
        <p data-result={good ? "ok" : "warn"} className={`mt-3 text-sm ${good ? "text-green" : "text-gold"}`}>
          {message}
        </p>
      ) : null}
      <form action={saveBillingKey} className="mt-3 grid gap-3">
        <label className="text-xs font-medium text-text">
          {t.balAccount} · <span className={state.account ? "text-green" : "text-muted"}>{state.account ? t.sttSet : t.sttEmpty}</span>
          <input name="account" autoComplete="off" spellCheck={false} maxLength={60} className={`${FIELD} mt-1 sm:max-w-sm`} />
        </label>
        <label className="text-xs font-medium text-text">
          {t.balKey} · <span className={state.key ? "text-green" : "text-muted"}>{state.key ? t.sttSet : t.sttEmpty}</span>
          <textarea name="sakey" rows={4} autoComplete="off" spellCheck={false} maxLength={10_000} className={`${FIELD} mt-1 font-mono text-xs`} />
        </label>
        <div className="flex flex-wrap gap-3">
          <SubmitButton base="rounded-lg px-3 py-1.5 text-sm font-medium" pendingLabel={t.sttWait}>
            {t.balSave}
          </SubmitButton>
          {ready ? (
            <SubmitButton base="rounded-lg px-3 py-1.5 text-sm" tone="quiet" formAction={recheckBalance} pendingLabel={t.sttWait}>
              {t.balRecheck}
            </SubmitButton>
          ) : null}
        </div>
      </form>
    </section>
  );
}
