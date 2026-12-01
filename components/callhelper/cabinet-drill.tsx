"use client";

import { useEffect, useRef } from "react";

import { card, label, mmss, num } from "@/components/callhelper/cabinet-kit";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";
import { drillOf, type Drill, type DrillKey } from "@/lib/callhelper/drill";
import type { OrgStats } from "@/lib/callhelper/stats";

const D = T.overview.drill;

/**
 * Плитка главного числа — кнопка: нажатие раскрывает под рядом плиток
 * подробности (`DrillPanel`). Открыта одна за раз, повторное нажатие,
 * «Закрыть» или Esc сворачивают, фокус возвращается на плитку.
 */
export function KpiTile({
  id,
  title,
  value,
  delta,
  deltaUnit,
  tone,
  small,
  open,
  onToggle,
}: {
  id: DrillKey;
  title: string;
  value: string;
  delta?: number | null;
  deltaUnit: string;
  tone?: string;
  small?: boolean;
  open: boolean;
  onToggle: (id: DrillKey) => void;
}) {
  return (
    <button
      type="button"
      id={`kpi-${id}`}
      aria-expanded={open}
      aria-controls={`drill-${id}`}
      onClick={() => onToggle(id)}
      className={`${card} group flex h-full flex-col items-start text-left transition-colors hover:border-green/50 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green ${open ? "border-green/70 bg-surface ring-1 ring-green/40" : ""}`}
    >
      <span className={label}>{title}</span>
      <span className={`mt-1.5 font-display font-extrabold ${small ? "text-[1.6rem]" : "text-[2rem]"} ${tone ?? "text-white"}`}>{value}</span>
      {delta !== undefined && delta !== null ? (
        <span className={`mt-0.5 text-[0.8rem] ${delta >= 0 ? "text-green" : "text-[#ff9b8a]"}`}>
          {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}
          {deltaUnit} {T.overview.vsPrev}
        </span>
      ) : null}
      <span className={`mt-auto inline-flex items-center gap-1 pt-3 text-[0.8rem] font-semibold ${open ? "text-green" : "text-white/50 group-hover:text-green"}`}>
        {open ? D.less : D.more}
        <svg viewBox="0 0 12 12" className={`h-3 w-3 motion-safe:transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true">
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </button>
  );
}

const fmt = (d: Drill, v: number) => (d.key === "avg" ? mmss(v) : d.percent && d.key !== "score" ? `${v}%` : num(v));
const DAY = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

export function DrillPanel({ id, title, stats, onClose, onTeam, onDay }: { id: DrillKey; title: string; stats: OrgStats; onClose: () => void; onTeam: () => void; onDay: (day: string) => void }) {
  const d = drillOf(id, stats);
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, onClose]);

  const bar = d.worseIfMore ? "bg-gold/70" : "bg-green/70";
  const advice = (D.advice as Record<string, string>)[id];

  return (
    <section
      ref={box}
      id={`drill-${id}`}
      tabIndex={-1}
      aria-labelledby={`drill-${id}-title`}
      className={`${card} grid gap-5 border-green/40 outline-none`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h3 id={`drill-${id}-title`} className="font-display text-[1.2rem] font-bold text-white">
            {title}
          </h3>
          <p className="max-w-2xl text-[0.88rem] leading-relaxed text-white/65">
            <b className="font-semibold text-white/80">{D.how}:</b> {(D.explain as Record<DrillKey, string>)[id]}
          </p>
        </div>
        <button type="button" onClick={onClose} className="shrink-0 rounded-full border border-white/20 px-3.5 py-1.5 text-[0.84rem] font-semibold text-white hover:border-white/50">
          {D.close} ✕
        </button>
      </div>

      <div className={`grid gap-5 ${d.days.length || d.lines.length || d.parts ? "lg:grid-cols-[1.4fr_1fr]" : ""}`}>
        <div className="grid min-w-0 content-start gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className={label}>{D.byOperator}</p>
            {d.team !== null ? (
              <p className="text-[0.82rem] text-white/60">
                {D.teamValue}: <b className="text-white">{fmt(d, d.team)}</b>
              </p>
            ) : null}
          </div>
          {d.rows.length ? (
            <ul className="grid gap-3">
              {d.rows.map((r) => (
                <li key={r.name} className="grid gap-1">
                  <span className="flex items-baseline justify-between gap-3 text-[0.92rem]">
                    <span className="flex min-w-0 items-baseline gap-2">
                      <span className="truncate text-white/90">{r.name}</span>
                      {r.mark ? (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[0.7rem] font-semibold ${r.mark === "best" || r.mark === "most" ? "bg-green/15 text-green" : "bg-[#ff9b8a]/15 text-[#ffb3a5]"}`}
                        >
                          {r.mark === "best" ? D.best : r.mark === "most" ? D.most : r.mark === "low" ? D.low : d.worseIfMore ? D.worstBad : D.worst}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      <b className="text-white">{fmt(d, r.value)}</b>
                      {r.part !== null ? <span className="ml-1.5 text-[0.78rem] text-white/50">{r.part}% {D.ofAll}</span> : null}
                    </span>
                  </span>
                  <span className="relative h-2 rounded-full bg-white/10">
                    <span className={`block h-2 rounded-full ${r.mark === "low" || r.mark === "worst" ? "bg-[#ff9b8a]/70" : bar}`} style={{ width: `${Math.max(r.value ? 2 : 0, r.share * 100)}%` }} />
                    {d.teamShare !== null ? (
                      <span className="absolute -top-1 h-4 w-0.5 rounded bg-white/70" style={{ left: `calc(${d.teamShare * 100}% - 1px)` }} title={`${D.team}: ${fmt(d, d.team ?? 0)}`} aria-hidden="true" />
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[0.9rem] text-white/55">{D.noOperators}</p>
          )}
          {d.teamShare !== null && d.rows.length ? (
            <p className="flex items-center gap-2 text-[0.76rem] text-white/45">
              <span className="inline-block h-3 w-0.5 rounded bg-white/70" aria-hidden="true" /> {D.team}
            </p>
          ) : null}
          {d.worseIfMore && d.rows.length && d.rows.every((r) => r.value === 0) ? <p className="text-[0.88rem] text-green">{D.allClean}</p> : null}
        </div>

        {d.days.length || d.lines.length || d.parts ? (
          <div className="grid min-w-0 content-start gap-4">
            {d.prev !== null ? (
              <p className="text-[0.88rem] text-white/65">
                {D.prev}: <b className="text-white">{fmt(d, d.prev)}</b>
              </p>
            ) : null}

            {d.days.length ? (
              <div className="grid gap-2">
                <p className={label}>{D.busiest}</p>
                <div className="flex flex-wrap gap-2">
                  {d.days.map((x) => (
                    <button
                      key={x.day}
                      type="button"
                      onClick={() => onDay(x.day)}
                      className="rounded-xl border border-line px-3 py-2 text-left text-[0.84rem] text-white/80 hover:border-green/50 hover:text-white"
                    >
                      <b className="block text-white">{DAY(x.day)}</b>
                      {x.calls} {D.callsShort} · {Math.round(x.seconds / 60)} {D.minShort}
                    </button>
                  ))}
                </div>
                <p className="text-[0.76rem] text-white/45">{D.busiestHint}</p>
              </div>
            ) : null}

            {d.parts ? <Parts parts={d.parts} /> : null}

            {d.lines.length ? (
              <div className="grid gap-2">
                <p className={label}>{id === "stages" ? D.stuck : id === "banned" ? D.bannedWords : D.mustPhrases}</p>
                <ul className="grid gap-1.5">
                  {d.lines.map((l) => (
                    <li key={l.label} className="flex justify-between gap-3 text-[0.9rem] text-white/85">
                      <span className="min-w-0 truncate">{l.label}</span>
                      <b className="shrink-0 text-white">{l.count}</b>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="max-w-2xl text-[0.84rem] text-white/60">{advice ?? ""}</p>
        <button type="button" onClick={onTeam} className="shrink-0 rounded-full bg-green/15 px-4 py-2 text-[0.86rem] font-semibold text-green hover:bg-green/25">
          {D.toTeam} →
        </button>
      </div>
    </section>
  );
}

function Parts({ parts }: { parts: NonNullable<Drill["parts"]> }) {
  const rows = [
    { key: "stages", label: D.partStages, v: parts.stages },
    { key: "record", label: D.partRecord, v: parts.record },
    { key: "clean", label: D.partClean, v: parts.clean },
    { key: "must", label: D.partMust, v: parts.must },
  ];
  const known = rows.filter((r) => r.v !== null);
  const weakest = known.length ? known.reduce((a, b) => ((b.v ?? 0) < (a.v ?? 0) ? b : a)) : null;
  return (
    <div className="grid gap-2">
      <p className={label}>{D.parts}</p>
      <ul className="grid gap-2.5">
        {rows.map((r) => (
          <li key={r.key} className="grid gap-1">
            <span className="flex justify-between gap-3 text-[0.86rem] text-white/80">
              <span className="min-w-0">{r.label}</span>
              <b className="shrink-0 text-white">{r.v === null ? "·" : `${r.v}%`}</b>
            </span>
            <span className="h-1.5 rounded-full bg-white/10">
              <span className={`block h-1.5 rounded-full ${weakest && weakest.key === r.key && (r.v ?? 100) < 100 ? "bg-[#ff9b8a]/70" : "bg-green/60"}`} style={{ width: `${r.v ?? 0}%` }} />
            </span>
          </li>
        ))}
      </ul>
      {weakest && (weakest.v ?? 100) < 100 ? (
        <p className="text-[0.84rem] text-[#ffc4b8]">
          {D.weakest}: {weakest.label.replace(/ \(.*\)$/, "").toLowerCase()}
        </p>
      ) : null}
    </div>
  );
}
