"use client";

import { useCallback, useState } from "react";

import { DrillPanel, KpiTile } from "@/components/callhelper/cabinet-drill";
import { CabinetDay } from "@/components/callhelper/cabinet-day";
import { card, day, h2, label, minutes, mmss, num, rubs, scoreTone, type StatsReply } from "@/components/callhelper/cabinet-kit";
import { TrialUpsell } from "@/components/callhelper/cabinet-locked";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";
import { RECORD_LOW, type DrillKey } from "@/lib/callhelper/drill";

/**
 * «Обзор» кабинета: тариф и минуты, главные числа периода к прошлому,
 * звонки по дням, возражения, где звонки останавливаются и главные ошибки.
 * Только `transform` и `opacity` в движении нет вовсе: экран рабочий.
 */
export function CabinetOverview({ data, days, setDays, onTeam }: { data: StatsReply; days: number; setDays: (d: number) => void; onTeam?: () => void }) {
  const { stats: s, balance: b } = data;
  const [open, setOpen] = useState<string | null>(null);
  const [drill, setDrill] = useState<DrillKey | null>(null);
  const toggle = useCallback((id: DrillKey) => setDrill((cur) => (cur === id ? null : id)), []);
  const close = useCallback(() => {
    setDrill((cur) => {
      if (cur) requestAnimationFrame(() => document.getElementById(`kpi-${cur}`)?.focus());
      return null;
    });
  }, []);
  const titles: Record<DrillKey, string> = {
    calls: T.overview.calls,
    talk: T.overview.talk,
    avg: T.overview.avg,
    score: T.overview.score,
    stages: T.overview.stages,
    record: T.overview.record,
    banned: T.overview.bannedCalls,
    must: T.overview.mustCalls,
  };
  const panel = (row: readonly DrillKey[]) =>
    drill && row.includes(drill) ? (
      <DrillPanel
        id={drill}
        title={titles[drill]}
        stats={s}
        onClose={close}
        onTeam={() => onTeam?.()}
        onDay={(d) => {
          setOpen(d);
          requestAnimationFrame(() => document.getElementById("cabinet-day")?.scrollIntoView({ block: "start" }));
        }}
      />
    ) : null;
  const plan = (T.access.plan as Record<string, string>)[b.plan] ?? b.plan;
  const share = b.minutes_included ? Math.min(1, b.minutes_used / b.minutes_included) : 0;
  const access = b.access === "ok" ? null : (T.overview.access as Record<string, string>)[b.access];

  return (
    <div className="grid min-w-0 gap-6 [&>*]:min-w-0">
      {access ? (
        <p role="alert" className="rounded-2xl border border-[#ff9b8a]/40 bg-[#ff9b8a]/10 p-4 text-[0.95rem] text-[#ffc4b8]">
          {access}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <section className={`${card} grid gap-4`}>
          <p className={label}>{T.overview.balance}</p>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <span className="font-display text-[1.9rem] font-extrabold text-white">«{plan}»</span>
            <span className="text-[0.95rem] text-white/70">
              {T.overview.seats}: <b className="text-white">{b.operators}</b>
            </span>
            {b.price_rub ? (
              <span className="text-[0.95rem] text-white/70">
                {rubs(b.price_rub)} {T.overview.perMonth}
              </span>
            ) : null}
          </div>
          {b.paid_until && b.plan !== "trial" ? (
            <p className="text-[0.95rem] text-white/75">
              {T.overview.paidUntil}: <b className="text-white">{day(b.paid_until)}</b>
            </p>
          ) : null}
          {b.plan === "trial" && b.hours_left !== null ? (
            <p className="text-[0.95rem] text-white/75">
              <b className="text-white">{b.hours_left}</b> {T.overview.hoursLeft}
            </p>
          ) : null}
          {b.wow ? (
            <div className="grid gap-1.5 border-t border-line pt-3">
              <p className="text-[0.95rem] text-gold">
                🔒 {b.wow.open ? T.overview.wowOpen(b.wow.name) : T.overview.wowLeft(b.wow.name, num(b.wow.left))}
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
                <div className="h-full origin-left rounded-full bg-gold" style={{ transform: `scaleX(${Math.min(1, b.wow.used / b.wow.after)})` }} />
              </div>
              <p className="text-[0.82rem] text-white/55">{T.overview.wowUsed(num(b.wow.used), num(b.wow.after))}</p>
            </div>
          ) : null}
        </section>

        <section className={`${card} flex items-center gap-5`}>
          <Ring share={share} />
          <div className="grid gap-1">
            <p className={label}>{b.plan === "trial" ? T.overview.trialMinutes : T.overview.minutes}</p>
            <p className="font-display text-[1.9rem] font-extrabold text-white">
              {num(b.minutes_left)} <span className="text-[1rem] font-semibold text-white/60">{T.overview.left}</span>
            </p>
            <p className="text-[0.9rem] text-white/65">
              {num(b.minutes_used)} {T.overview.of} {num(b.minutes_included)}
            </p>
            {b.over_minutes > 0 ? (
              <p className="text-[0.9rem] text-gold">
                {T.overview.over}: {num(b.over_minutes)} мин, {T.overview.overSum} {rubs(b.over_rub)}
              </p>
            ) : null}
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={h2}>
          {T.overview.period}: {(T.overview.days as Record<number, string>)[days]}
        </h2>
        <div className="flex gap-1 rounded-full border border-line p-1" role="group" aria-label={T.overview.period}>
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              aria-pressed={days === d}
              className={`rounded-full px-3.5 py-1.5 text-[0.84rem] font-semibold ${days === d ? "bg-green/20 text-white" : "text-white/60 hover:text-white"}`}
            >
              {(T.overview.days as Record<number, string>)[d]}
            </button>
          ))}
        </div>
      </div>

      {!s.calls ? (
        <p className={`${card} text-[0.95rem] text-white/70`}>{T.overview.empty}</p>
      ) : (
        <>
          <p className="-mb-3 text-[0.82rem] text-white/50">{T.overview.tilesHint}</p>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiTile id="calls" title={titles.calls} value={num(s.calls)} delta={delta(s.calls, s.prev.calls)} deltaUnit="%" open={drill === "calls"} onToggle={toggle} />
            <KpiTile id="talk" title={titles.talk} value={num(minutes(s.seconds))} delta={delta(s.seconds, s.prev.seconds)} deltaUnit="%" open={drill === "talk"} onToggle={toggle} />
            <KpiTile id="avg" title={titles.avg} value={mmss(s.avgSeconds)} deltaUnit="%" open={drill === "avg"} onToggle={toggle} />
            <KpiTile
              id="score"
              title={titles.score}
              value={s.score === null ? "·" : `${s.score}`}
              tone={scoreTone(s.score)}
              delta={s.score !== null && s.prev.score !== null ? s.score - s.prev.score : null}
              deltaUnit=""
              open={drill === "score"}
              onToggle={toggle}
            />
          </div>
          {panel(ROW_TOP)}

          {data.trial ? <TrialUpsell open={data.trial.open} shown={data.trial.shown} hidden={data.trial.hidden} /> : null}

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiTile id="stages" title={titles.stages} value={pct(s.stagesRate)} deltaUnit="%" small open={drill === "stages"} onToggle={toggle} />
            <KpiTile id="record" title={titles.record} value={pct(s.recordRate)} tone={s.recordRate !== null && s.recordRate < RECORD_LOW ? "text-[#ff9b8a]" : undefined} deltaUnit="%" small open={drill === "record"} onToggle={toggle} />
            <KpiTile id="banned" title={titles.banned} value={num(s.bannedCalls)} tone={s.bannedCalls ? "text-gold" : undefined} deltaUnit="%" small open={drill === "banned"} onToggle={toggle} />
            <KpiTile id="must" title={titles.must} value={num(s.mustMissedCalls)} tone={s.mustMissedCalls ? "text-gold" : undefined} deltaUnit="%" small open={drill === "must"} onToggle={toggle} />
          </div>
          {panel(ROW_LOW)}

          <section className={card}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className={label}>{T.overview.chart}</p>
              <p className="text-[0.78rem] text-white/45">{T.day.hint}</p>
            </div>
            <Bars data={s.byDay} picked={open} onPick={(d) => setOpen(open === d ? null : d)} />
          </section>

          {open ? (
            <div id="cabinet-day" className="scroll-mt-24">
              <CabinetDay day={open} onClose={() => setOpen(null)} />
            </div>
          ) : null}

          {(
            <div className="grid gap-4 lg:grid-cols-3">
              <ListCard title={T.overview.errors} rows={s.errors.map((e) => ({ label: e.kind === "stage" ? `${T.team.kind.stage}: ${e.label}` : e.kind === "record" ? e.label : `${T.team.kind[e.kind]}: ${e.label}`, count: e.count }))} tone="bad" />
              <ListCard title={T.overview.objections} rows={s.objections} />
              <ListCard title={T.overview.stuck} hint={T.overview.stuckHint} rows={s.stuck} tone="warn" />
            </div>
          )}
        </>
      )}
    </div>
  );
}

const ROW_TOP: readonly DrillKey[] = ["calls", "talk", "avg", "score"];
const ROW_LOW: readonly DrillKey[] = ["stages", "record", "banned", "must"];

const pct = (v: number | null) => (v === null ? "·" : `${v}%`);
function delta(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}

/** Кольцо потраченных минут: зелёное, к концу пакета — золотое. */
function Ring({ share }: { share: number }) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const color = share >= 0.9 ? "var(--color-gold)" : "var(--color-green, #3fd6c8)";
  return (
    <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth="10" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${c * share} ${c}`} />
    </svg>
  );
}

/** Звонки по дням столбиками, подпись — каждый седьмой день. Нажатие на день открывает его разбор. */
function Bars({ data, picked, onPick }: { data: { day: string; calls: number; seconds: number }[]; picked: string | null; onPick: (day: string) => void }) {
  const max = Math.max(1, ...data.map((d) => d.calls));
  const w = 100 / Math.max(1, data.length);
  const step = data.length > 31 ? 14 : data.length > 7 ? 7 : 1;
  return (
    <div className="mt-4">
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-40 w-full" role="img" aria-label={T.overview.chart}>
        {data.map((d, i) => {
          const h = (d.calls / max) * 36;
          return (
            <g
              key={d.day}
              role="button"
              tabIndex={0}
              aria-label={`${d.day.split("-").reverse().join(".")}: ${d.calls} зв.`}
              aria-pressed={picked === d.day}
              className="cursor-pointer outline-none"
              onClick={() => onPick(d.day)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onPick(d.day);
                }
              }}
            >
              <rect x={i * w} y={0} width={w} height={40} fill={picked === d.day ? "rgb(255 255 255 / 0.08)" : "transparent"} />
              <rect
                x={i * w + w * 0.15}
                y={40 - h}
                width={w * 0.7}
                height={Math.max(h, d.calls ? 0.8 : 0.25)}
                rx={0.6}
                fill={picked === d.day ? "var(--color-gold)" : d.calls ? "var(--color-green, #3fd6c8)" : "rgb(255 255 255 / 0.12)"}
              />
              <title>{`${d.day.split("-").reverse().join(".")}: ${d.calls} зв., ${Math.round(d.seconds / 60)} мин`}</title>
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex justify-between text-[0.72rem] text-white/45">
        {data
          .filter((_, i) => i % step === 0 || i === data.length - 1)
          .map((d) => (
            <span key={d.day}>{d.day.slice(8, 10)}.{d.day.slice(5, 7)}</span>
          ))}
      </div>
    </div>
  );
}

function ListCard({ title, hint, rows, tone }: { title: string; hint?: string; rows: { label: string; count: number }[]; tone?: "bad" | "warn" }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const bar = tone === "bad" ? "bg-[#ff9b8a]/60" : tone === "warn" ? "bg-gold/60" : "bg-green/60";
  return (
    <section className={card}>
      <p className={label}>{title}</p>
      {hint ? <p className="mt-1 text-[0.8rem] text-white/45">{hint}</p> : null}
      {rows.length ? (
        <ul className="mt-3 grid gap-2.5">
          {rows.map((r) => (
            <li key={r.label} className="grid gap-1">
              <span className="flex justify-between gap-3 text-[0.9rem] text-white/85">
                <span className="min-w-0 truncate">{r.label}</span>
                <b className="shrink-0 text-white">{r.count}</b>
              </span>
              <span className="h-1.5 rounded-full bg-white/10">
                <span className={`block h-1.5 rounded-full ${bar}`} style={{ width: `${(r.count / max) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[0.9rem] text-white/55">{T.team.none}</p>
      )}
    </section>
  );
}
