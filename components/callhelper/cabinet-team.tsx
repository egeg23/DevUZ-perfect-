"use client";

import { useState } from "react";

import { card, h2, minutes, mmss, num, scoreTone, type StatsReply } from "@/components/callhelper/cabinet-kit";
import { LockedTeaser } from "@/components/callhelper/cabinet-locked";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";

/**
 * «Сотрудники»: по каждому оператору звонки, минуты, оценка качества, доля
 * этапов и предупреждений о записи, три главные ошибки и частые возражения.
 * Худшие по качеству — заметнее (оценка цветом). Нажатие раскрывает строку.
 */
export function CabinetTeam({ data }: { data: StatsReply }) {
  const [open, setOpen] = useState<string | null>(null);
  const { stats, locked } = data;
  return (
    <section className="grid gap-4">
      <div>
        <h2 className={h2}>{T.team.title}</h2>
        <p className="mt-1 text-[0.9rem] text-white/60">{T.team.lead}</p>
      </div>
      {locked ? <p className={`${card} text-[0.95rem] text-white/70`}>{T.overview.locked}</p> : null}
      {!stats.operators.length ? (
        <p className={`${card} text-[0.95rem] text-white/70`}>{T.team.empty}</p>
      ) : (
        <ul className="grid gap-3">
          {stats.operators.map((o) => {
            const isOpen = open === o.name;
            return (
              <li key={o.name} className={card}>
                <button type="button" onClick={() => setOpen(isOpen ? null : o.name)} aria-expanded={isOpen} className="grid w-full gap-3 text-left md:grid-cols-[1.3fr_2fr] md:items-center">
                  <span className="flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-green/15 font-display font-bold text-green">{o.name.slice(0, 1).toUpperCase()}</span>
                    <span className="min-w-0">
                      <b className="block truncate text-white">{o.name}</b>
                      {o.errors[0] ? <span className="block truncate text-[0.82rem] text-[#ffb59f]">{errorText(o.errors[0])}</span> : null}
                    </span>
                  </span>
                  <span className="grid grid-cols-4 gap-2">
                    <Cell title={T.team.calls} value={num(o.calls)} />
                    <Cell title={T.team.minutes} value={num(minutes(o.seconds))} />
                    <Cell title={T.team.avg} value={mmss(o.avgSeconds)} />
                    <Cell title={T.team.score} value={o.score === null ? "·" : String(o.score)} tone={scoreTone(o.score)} />
                  </span>
                </button>
                {isOpen && locked ? (
                  <div className="mt-4">
                    <LockedTeaser title={o.name} text={T.lockedBlocks.person} rows={2} />
                  </div>
                ) : null}
                {isOpen && !locked ? (
                  <div className="mt-4 grid gap-4 border-t border-line pt-4 md:grid-cols-3">
                    <div className="grid grid-cols-2 gap-3">
                      <Cell title={T.team.stages} value={o.stagesRate === null ? "·" : `${o.stagesRate}%`} />
                      <Cell title={T.team.record} value={o.recordRate === null ? "·" : `${o.recordRate}%`} tone={o.recordRate !== null && o.recordRate < 90 ? "text-[#ff9b8a]" : undefined} />
                    </div>
                    <div>
                      <p className="text-[0.78rem] uppercase tracking-[0.14em] text-white/45">{T.team.errors}</p>
                      {o.errors.length ? (
                        <ul className="mt-2 grid gap-1.5 text-[0.9rem] text-white/85">
                          {o.errors.map((e) => (
                            <li key={`${e.kind}${e.label}`} className="flex justify-between gap-3">
                              <span className="min-w-0">{errorText(e)}</span>
                              <b className="shrink-0 text-[#ffb59f]">
                                {e.count} {T.team.times}
                              </b>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-[0.9rem] text-green">{T.team.none}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[0.78rem] uppercase tracking-[0.14em] text-white/45">{T.team.objections}</p>
                      <ul className="mt-2 grid gap-1.5 text-[0.9rem] text-white/85">
                        {o.objections.map((x) => (
                          <li key={x.label} className="flex justify-between gap-3">
                            <span>{x.label}</span>
                            <b className="text-white">{x.count}</b>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function errorText(e: { kind: "record" | "banned" | "must" | "stage"; label: string }): string {
  return e.kind === "record" ? e.label : `${T.team.kind[e.kind]}: ${e.label}`;
}

function Cell({ title, value, tone }: { title: string; value: string; tone?: string }) {
  return (
    <span className="grid">
      <span className="truncate text-[0.66rem] uppercase tracking-[0.08em] text-white/45 sm:text-[0.72rem] sm:tracking-[0.12em]">{title}</span>
      <span className={`font-display text-[1.05rem] font-bold sm:text-[1.25rem] ${tone ?? "text-white"}`}>{value}</span>
    </span>
  );
}
