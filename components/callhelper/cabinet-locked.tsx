"use client";

import { cta } from "@/components/callhelper/cabinet-kit";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";

/** Событие «открыть вкладку оплаты»: его слушает оболочка кабинета. */
export const UPGRADE_EVENT = "callhelper:upgrade";

/**
 * Пробный: полный разбор — у первых пяти звонков (владелец, 29.11.2026:
 * «на 5 звонках показывалось, а дальше подписку просил по этим пунктам,
 * пусть увидят что это работает»). Пока звонков меньше — сколько разобрано
 * из пяти; дальше — сколько звонков ждут разбора, что откроет подписка, и
 * кнопка в «Оплату». Итогов закрытых звонков сервер на пробном не отдаёт.
 */
export function TrialUpsell({ open, shown = 0, hidden, day }: { open: number; shown?: number; hidden: number; day?: boolean }) {
  const fill = (s: string) => s.replace("{open}", String(open)).replace("{shown}", String(Math.min(shown, open))).replace("{hidden}", String(hidden)).replace("{calls}", callsWord(hidden));
  if (!hidden) {
    return (
      <section data-trial className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-green/30 bg-green/[0.07] p-4">
        <p className="text-[0.92rem] text-white/85">{fill(T.trial.progress)}</p>
        <span className="flex gap-1" aria-hidden="true">
          {Array.from({ length: open }, (_, i) => (
            <span key={i} className={`h-2 w-6 rounded-full ${i < shown ? "bg-green" : "bg-white/15"}`} />
          ))}
        </span>
      </section>
    );
  }
  return (
    <section data-trial data-locked className="grid gap-3 rounded-2xl border border-gold/40 bg-gold/[0.07] p-5">
      <p className="font-display text-[1.1rem] font-bold text-white">🔒 {fill(day ? T.trial.dayHidden : T.trial.hidden)}</p>
      <p className="text-[0.92rem] text-white/75">{fill(T.trial.lead)}</p>
      <ul className="grid gap-1.5 text-[0.9rem] text-white/85 sm:grid-cols-2">
        {T.trial.points.map((p) => (
          <li key={p}>✓ {p}</li>
        ))}
      </ul>
      <div>
        <button type="button" className={cta} onClick={() => window.dispatchEvent(new Event(UPGRADE_EVENT))}>
          {T.trial.cta}
        </button>
      </div>
    </section>
  );
}

/** «звонок», «звонка», «звонков» по числу. */
function callsWord(n: number): string {
  const a = n % 100;
  const b = n % 10;
  return a >= 11 && a <= 14 ? "звонков" : b === 1 ? "звонок" : b >= 2 && b <= 4 ? "звонка" : "звонков";
}
