import { callhelperStatsDict } from "@/content/admin-panel/callhelper-stats";
import { pick, type PanelLocale } from "@/lib/admin/i18n";
import { RAG_NICHE_TARGET, type Money, type OwnerStats } from "@/lib/callhelper/owner-stats";
import { CALLHELPER_WOW } from "@/lib/callhelper/tariffs";

const rub = (n: number) => `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: n !== 0 && Math.abs(n) < 100 ? 2 : 0 }).format(n)} ₽`;
const num = (n: number) => new Intl.NumberFormat("ru-RU").format(n);

const DAY = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const dayText = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : DAY.format(d);
};

function Bar({ share }: { share: number }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-line" aria-hidden>
      <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(share * 100)}%` }} />
    </span>
  );
}

/**
 * «Статистика CallHelper» — только владельцу (страница рисует блок при
 * `staff.role === "admin"`). Расчёт — lib/callhelper/owner-stats.ts.
 */
export function CallHelperStats({ locale, stats }: { locale: PanelLocale; stats: OwnerStats | null }) {
  const t = pick(callhelperStatsDict, locale);
  if (!stats) {
    return (
      <section id="stats" className="mt-6 rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-sm font-semibold">{t.title}</h2>
        <p className="mt-2 text-sm text-muted">{t.failed}</p>
      </section>
    );
  }
  const rows: Array<{ label: string; get: (m: Money) => string; strong?: boolean; sub?: (m: Money) => string | null }> = [
    { label: t.revenue, get: (m) => rub(m.revenue) },
    { label: t.stt, get: (m) => `− ${rub(m.stt)}`, sub: (m) => (m.sttEstimated > 0 ? t.sttEstimated(rub(m.sttEstimated)) : null) },
    { label: t.model, get: (m) => `− ${rub(m.model)}`, sub: () => (stats.modelCapped ? t.modelCapped : null) },
    { label: t.fees, get: (m) => `− ${rub(m.fees)}` },
    { label: t.net, get: (m) => rub(m.net), strong: true },
  ];
  const withReplies = stats.niches.filter((n) => n.replies > 0);
  const c = stats.clients;
  return (
    <section id="stats" className="mt-6 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{t.title}</h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.lead}</p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line p-3">
          <div className="text-xs text-muted">{t.minutes}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{num(stats.minutes.month)}</div>
          <div className="text-xs text-muted">
            {t.month} · {t.total}: {num(stats.minutes.total)}
          </div>
          <div className="text-xs text-muted">{t.calls30(stats.minutes.calls30)}</div>
        </div>
        <div className="rounded-xl border border-line p-3">
          <div className="text-xs text-muted">{t.net}</div>
          <div className={`mt-1 text-2xl font-semibold tabular-nums ${stats.money.month.net < 0 ? "text-red-500" : ""}`}>{rub(stats.money.month.net)}</div>
          <div className="text-xs text-muted">
            {t.month} · {t.total}: {rub(stats.money.total.net)}
          </div>
        </div>
        <div className="rounded-xl border border-line p-3">
          <div className="text-xs text-muted">{t.stt}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{rub(stats.money.month.stt)}</div>
          <div className="text-xs text-muted">
            {t.month} · {t.total}: {rub(stats.money.total.stt)}
          </div>
        </div>
        <div className="rounded-xl border border-line p-3">
          <div className="text-xs text-muted">{t.clients}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{num(c.paid)}</div>
          <div className="text-xs text-muted">
            {t.clientsPaid} · {t.clientsTrial}: {num(c.trial)} · {t.clientsWow}: {num(c.wow)}
          </div>
          <div className="text-xs text-muted">
            {t.clientsActive7}: {num(c.active7)} · {t.clientsActive30}: {num(c.active30)}
          </div>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-0 text-left text-sm sm:min-w-[420px]">
          <thead className="text-xs text-muted">
            <tr>
              <th className="py-1 pr-3 font-medium" />
              <th className="py-1 pr-3 text-right font-medium">{t.month}</th>
              <th className="py-1 text-right font-medium">{t.total}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const subs = [r.sub?.(stats.money.month), r.sub?.(stats.money.total)].filter(Boolean);
              return (
                <tr key={r.label} className={`border-t border-line align-top ${r.strong ? "font-semibold" : ""}`}>
                  <td className="py-2 pr-3">
                    {r.label}
                    {subs.length ? <span className="block text-xs font-normal text-muted">{subs[subs.length - 1]}</span> : null}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{r.get(stats.money.month)}</td>
                  <td className="whitespace-nowrap py-2 text-right tabular-nums">{r.get(stats.money.total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 max-w-3xl text-xs leading-relaxed text-muted">{stats.sttSince ? t.sttNote(dayText(stats.sttSince)) : t.sttNoteNone}</p>
      <p className="mt-1 text-xs text-muted">{t.clientsTotal(c.total, c.off)}</p>

      <h3 className="mt-5 text-sm font-semibold">{t.ragTitle}</h3>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.ragLead(RAG_NICHE_TARGET)}</p>
      {withReplies.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t.ragEmpty}</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="cards-on-phone w-full min-w-0 text-left text-sm sm:min-w-[640px]">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-1 pr-3 font-medium">{t.ragNiche}</th>
                <th className="py-1 pr-3 font-medium">{t.ragReplies}</th>
                <th className="py-1 pr-3 font-medium">{t.ragOwn}</th>
                <th className="py-1 pr-3 font-medium">{t.ragGood}</th>
                <th className="py-1 font-medium">{t.ragOrgs}</th>
              </tr>
            </thead>
            <tbody>
              {withReplies.map((n) => (
                <tr key={n.key} className="border-t border-line align-top">
                  <td data-label={t.ragNiche} className="py-2 pr-3">
                    {n.name}
                    <span className="mt-1 block max-w-xs">
                      <Bar share={n.share} />
                    </span>
                  </td>
                  <td data-label={t.ragReplies} className="py-2 pr-3 tabular-nums">{num(n.replies)}</td>
                  <td data-label={t.ragOwn} className="py-2 pr-3 tabular-nums">{num(n.own)}</td>
                  <td data-label={t.ragGood} className="py-2 pr-3 tabular-nums">
                    {num(n.good)} / {RAG_NICHE_TARGET}
                  </td>
                  <td data-label={t.ragOrgs} className="py-2 tabular-nums">{num(n.orgs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {withReplies.length > 0 && stats.niches.length > withReplies.length ? (
        <p className="mt-1 text-xs text-muted">{t.ragMore(stats.niches.length - withReplies.length)}</p>
      ) : null}

      <h3 className="mt-5 text-sm font-semibold">{t.wowTitle(CALLHELPER_WOW.afterMinutes)}</h3>
      {stats.toWow.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t.wowEmpty}</p>
      ) : (
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {stats.toWow.map((o) => (
            <li key={o.name} className="rounded-xl border border-line p-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="truncate">{o.name}</span>
                <span className="shrink-0 tabular-nums text-muted">
                  {num(o.minutes)} / {num(CALLHELPER_WOW.afterMinutes)}
                </span>
              </div>
              <div className="mt-1">
                <Bar share={o.share} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
