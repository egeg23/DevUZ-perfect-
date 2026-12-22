"use client";

import Link from "next/link";
import { useState } from "react";

import { HelpHint } from "@/components/admin/help-link";
import { usePanelDict } from "@/components/admin/panel-locale";
import { callhelperDict } from "@/content/admin-panel/callhelper";
import { callhelperClientsDict } from "@/content/admin-panel/callhelper-clients";
import { helpAnchor } from "@/lib/admin/help";
import type { ClientRow, ClientsSummary, ClientState } from "@/lib/callhelper/clients";
import { blockHref } from "@/lib/callhelper/owner-tabs";

const STATES: readonly ClientState[] = ["new", "trying", "using", "quiet", "idle", "off"];
const TONE: Record<ClientState, string> = {
  new: "border-gold/50 bg-gold/10 text-gold",
  trying: "border-green/40 text-green",
  using: "border-green/60 bg-green/15 text-green",
  quiet: "border-line text-muted",
  idle: "border-line text-muted",
  off: "border-line text-faint",
};

const DATE = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Tashkent" });
const date = (iso: string) => (Number.isNaN(Date.parse(iso)) ? "—" : DATE.format(new Date(iso)));
const rub = (n: number) => `${new Intl.NumberFormat("ru-RU").format(n)} ₽`;

function Stat({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className="rounded-xl border border-line p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted">{sub}</div>
    </div>
  );
}

/** «Клиенты» — первая вкладка раздела CallHelper, только владельцу. Счёт — lib/callhelper/clients.ts. */
export function CallHelperClients({ rows, summary }: { rows: ClientRow[] | null; summary: ClientsSummary | null }) {
  const t = usePanelDict(callhelperClientsDict);
  const plans = usePanelDict(callhelperDict);
  const [only, setOnly] = useState<ClientState | "all">("all");
  const name = (s: ClientState) => t[`state_${s}`];
  // «Все» — без отключённых: это прошлые проверки и ушедшие, у них свой чип.
  const shown = (rows ?? []).filter((r) => (only === "all" ? r.state !== "off" : r.state === only));

  return (
    <section id="clients" className="mt-6 rounded-2xl border border-line bg-surface p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        {t.title}
        <HelpHint topic={helpAnchor("/admin/callhelper", "clients")} />
      </h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.lead}</p>
      {!rows || !summary ? (
        <p role="alert" className="mt-3 text-sm text-gold">
          {t.failed}
        </p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={t.total} value={summary.total} sub={`${name("off")}: ${summary.byState.off}`} />
            <Stat label={t.registered} value={summary.registered7} sub={t.registered30(summary.registered30)} />
            <Stat label={t.active} value={summary.byState.trying + summary.byState.using} sub={t.activeSub(summary.byState.trying, summary.byState.using)} />
            <Stat label={t.paying} value={summary.paying} sub={t.payingSub} />
          </div>

          <div role="group" aria-label={t.colState} className="mt-4 flex flex-wrap gap-2">
            {(["all", ...STATES] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={only === s}
                title={s === "all" ? undefined : t[`hint_${s}`]}
                onClick={() => setOnly(s)}
                className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${only === s ? "border-green/60 bg-green/10 text-green" : "border-line text-muted hover:text-text"}`}
              >
                {s === "all" ? t.all : name(s)} <span className="tabular-nums">{s === "all" ? summary.total : summary.byState[s]}</span>
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <p className="mt-4 text-sm text-muted">{t.empty}</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="cards-on-phone w-full min-w-0 text-left text-sm sm:min-w-[880px]">
                <thead className="text-xs text-muted">
                  <tr>
                    {[t.colClient, t.colState, t.colRegistered, t.colNiche, t.colCalls, t.colPlan].map((h) => (
                      <th key={h} className="py-1 pr-3 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id} className="border-t border-line align-top">
                      <td data-label={t.colClient} className="py-2 pr-3">
                        <div className="min-w-0 flex-1">
                          <span className="font-medium">{r.name}</span>
                          <span className="block text-xs text-muted">
                            {[t[r.party], r.contact].filter(Boolean).join(" · ")}
                          </span>
                        </div>
                      </td>
                      <td data-label={t.colState} className="py-2 pr-3">
                        <div className="min-w-0 flex-1">
                          <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs ${TONE[r.state]}`}>{name(r.state)}</span>
                          <span className="mt-1 block text-xs text-muted">{t[`hint_${r.state}`]}</span>
                        </div>
                      </td>
                      <td data-label={t.colRegistered} className="whitespace-nowrap py-2 pr-3 tabular-nums">
                        {date(r.registeredAt)}
                      </td>
                      <td data-label={t.colNiche} className="py-2 pr-3">
                        <div className="min-w-0 flex-1">
                          {r.niches.length ? (
                            r.niches.map((n) => (
                              <span key={n} className="block">
                                {n}
                              </span>
                            ))
                          ) : (
                            <span className="text-muted">{t.noNiche}</span>
                          )}
                        </div>
                      </td>
                      <td data-label={t.colCalls} className="py-2 pr-3 sm:min-w-[170px]">
                        <div className="min-w-0 flex-1">
                          {r.calls === 0 ? (
                            <span className="text-muted">{t.noCalls}</span>
                          ) : (
                            <>
                              <span className="tabular-nums">{r.calls}</span>
                              <span className="block text-xs text-muted">{t.callsSub(r.calls7, r.minutes)}</span>
                              {r.lastCallAt ? <span className="block text-xs text-muted">{t.last(date(r.lastCallAt))}</span> : null}
                            </>
                          )}
                          {r.operators ? <span className="block text-xs text-muted">{t.operators(r.operators)}</span> : null}
                        </div>
                      </td>
                      <td data-label={t.colPlan} className="py-2 sm:min-w-[130px]">
                        <div className="min-w-0 flex-1">
                          {plans.orgPlanName(r.plan)}
                          {r.plan !== "trial" && r.paidUntil ? <span className={`block text-xs ${r.paidNow ? "text-muted" : "text-gold"}`}>{t.until(date(r.paidUntil))}</span> : null}
                          {r.paidRub ? <span className="block text-xs text-muted">{t.paidSum(rub(r.paidRub))}</span> : null}
                          <Link href={blockHref("orgs")} className="block text-xs text-green underline-offset-2 hover:underline">
                            {t.manage}
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
