import { HelpHint } from "@/components/admin/help-link";
import { callhelperExtErrorsDict } from "@/content/admin-panel/callhelper-ext-errors";
import { CALLHELPER_EXT_VERSION } from "@/content/callhelper-extension";
import { helpAnchor } from "@/lib/admin/help";
import { pick, type PanelLocale } from "@/lib/admin/i18n";
import { extOlder, type ExtErrRow } from "@/lib/callhelper/ext-errors";

const WHEN = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : WHEN.format(d);
};

/**
 * «Сбои у клиентов» DevUz CallHelper — только владельцу (страница рисует
 * блок при `staff.role === "admin"`). Отчёты шлёт само расширение
 * (lib/callhelper/ext-errors.ts); что не сработало и причина — по-русски,
 * как строка владельцу в Telegram.
 */
export function CallHelperExtErrors({ locale, rows }: { locale: PanelLocale; rows: ExtErrRow[] }) {
  const t = pick(callhelperExtErrorsDict, locale);
  return (
    <section id="ext-errors" className="mt-6 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="text-sm font-semibold">{t.title}</h2>
        <HelpHint topic={helpAnchor("/admin/callhelper", "ext-errors")} />
      </div>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.lead}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{t.empty}</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="cards-on-phone w-full min-w-0 text-left text-sm sm:min-w-[720px]">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-1 pr-3 font-medium">{t.company}</th>
                <th className="py-1 pr-3 font-medium">{t.what}</th>
                <th className="py-1 pr-3 font-medium">{t.times}</th>
                <th className="py-1 pr-3 font-medium">{t.browser}</th>
                <th className="py-1 pr-3 font-medium">{t.raw}</th>
                <th className="py-1 font-medium">{t.last}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.org}|${r.kind}|${r.code}`} className="border-t border-line align-top">
                  <td data-label={t.company} className="py-2 pr-3">{r.company || r.org.slice(0, 8)}</td>
                  <td data-label={t.what} className="py-2 pr-3">
                    {r.what}
                    <span className="block text-xs text-muted">{r.reason}</span>
                  </td>
                  <td data-label={t.times} className="py-2 pr-3 tabular-nums">{r.count}</td>
                  <td data-label={t.browser} className="py-2 pr-3 text-xs">
                    {[r.browser, r.ext ? `v${r.ext}` : ""].filter(Boolean).join(" · ") || "?"}
                    {extOlder(r.ext, CALLHELPER_EXT_VERSION) ? <span className="block text-gold">{t.old(CALLHELPER_EXT_VERSION)}</span> : null}
                  </td>
                  <td data-label={t.raw} className="py-2 pr-3 font-mono text-xs text-muted">{r.raw}</td>
                  <td data-label={t.last} className="whitespace-nowrap py-2 text-xs text-muted">{when(r.last)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
