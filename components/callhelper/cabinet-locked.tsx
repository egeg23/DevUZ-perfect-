"use client";

import { cta } from "@/components/callhelper/cabinet-kit";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";

/** Событие «открыть вкладку оплаты»: его слушает оболочка кабинета. */
export const UPGRADE_EVENT = "callhelper:upgrade";

/**
 * Закрытый на пробном блок: размытые полосы без чисел (настоящих данных
 * сервер на пробном не отдаёт, рисовать нечего), что откроется и кнопка в
 * «Оплату». Видно, что блок есть, но не что в нём.
 */
export function LockedTeaser({ title, text, rows = 3 }: { title: string; text: string; rows?: number }) {
  return (
    <section data-locked className="relative overflow-hidden rounded-2xl border border-line bg-surface/60 p-5">
      <p className="text-[0.78rem] uppercase tracking-[0.14em] text-white/45">{title}</p>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-5 bottom-5 top-12 grid content-start gap-3 opacity-60 blur-[3px] select-none">
        {Array.from({ length: rows + 2 }, (_, i) => (
          <span key={i} className="grid gap-1.5">
            <span className="h-3 rounded bg-white/15" style={{ width: `${70 - (i % 3) * 12}%` }} />
            <span className="h-1.5 rounded-full bg-green/30" style={{ width: `${88 - (i % 3) * 20}%` }} />
          </span>
        ))}
      </div>
      <div className="relative mt-3 grid justify-items-center gap-3 rounded-xl bg-ink/55 px-4 py-5 text-center">
        <span aria-hidden="true" className="text-[1.4rem]">🔒</span>
        <p className="max-w-[24rem] text-[0.9rem] text-white/85">{text}</p>
        <button type="button" className={cta} onClick={() => window.dispatchEvent(new Event(UPGRADE_EVENT))}>
          {T.lockedCta}
        </button>
      </div>
    </section>
  );
}
