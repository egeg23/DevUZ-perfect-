"use client";

import { useState } from "react";

import { CabinetDay } from "@/components/callhelper/cabinet-day";
import { card, day, h2, label, minutes, mmss, num, rubs, scoreTone, type StatsReply } from "@/components/callhelper/cabinet-kit";
import { LockedTeaser } from "@/components/callhelper/cabinet-locked";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";

/**
 * «Обзор» кабинета: тариф и минуты, главные числа периода к прошлому,
 * звонки по дням, возражения, где звонки останавливаются и главные ошибки.
 * Только `transform` и `opacity` в движении нет вовсе: экран рабочий.
 */
export function CabinetOverview({ data, days, setDays }: { data: StatsReply; days: number; setDays: (d: number) => void }) {
  const { stats: s, balance: b, locked } = data;
  const [open, setOpen] = useState<string | null>(null);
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
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi title={T.overview.calls} value={num(s.calls)} delta={delta(s.calls, s.prev.calls)} />
            <Kpi title={T.overview.talk} value={num(minutes(s.seconds))} delta={delta(s.seconds, s.prev.seconds)} />
            <Kpi title={T.overview.avg} value={mmss(s.avgSeconds)} />
            <Kpi
              title={T.overview.score}
              value={s.score === null ? "·" : `${s.score}`}
              tone={scoreTone(s.score)}
              delta={s.score !== null && s.prev.score !== null ? s.score - s.prev.score : null}
              hint={T.overview.scoreHint}
            />
          </div>

          {locked ? <LockedTeaser title={T.lockedBlocks.qualityTitle} text={T.lockedBlocks.quality} rows={2} /> : (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Kpi title={T.overview.stages} value={pct(s.stagesRate)} small />
              <Kpi title={T.overview.record} value={pct(s.recordRate)} tone={s.recordRate !== null && s.recordRate < 90 ? "text-[#ff9b8a]" : undefined} small />
              <Kpi title={T.overview.bannedCalls} value={num(s.bannedCalls)} tone={s.bannedCalls ? "text-gold" : undefined} small />
              <Kpi title={T.overview.mustCalls} value={num(s.mustMissedCalls)} tone={s.mustMissedCalls ? "text-gold" : undefined} small />
            </div>
          )}

          <section className={card}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className={label}>{T.overview.chart}</p>
              <p className="text-[0.78rem] text-white/45">{T.day.hint}</p>
            </div>
            <Bars data={s.byDay} picked={open} onPick={(d) => setOpen(open === d ? null : d)} />
          </section>

          {open ? <CabinetDay day={open} onClose={() => setOpen(null)} /> : null}

          {locked ? (
            <LockedTeaser title={`${T.overview.errors} · ${T.overview.objections} · ${T.overview.stuck}`} text={T.lockedBlocks.lists} />
          ) : (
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

const pct = (v: number | null) => (v === null ? "·" : `${v}%`);
function delta(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}

function Kpi({ title, value, delta: d, tone, hint, small }: { title: string; value: string; delta?: number | null; tone?: string; hint?: string; small?: boolean }) {
  return (
    <div className={card} title={hint}>
      <p className={label}>{title}</p>
      <p className={`mt-1.5 font-display font-extrabold ${small ? "text-[1.6rem]" : "text-[2rem]"} ${tone ?? "text-white"}`}>{value}</p>
      {d !== undefined && d !== null ? (
        <p className={`mt-0.5 text-[0.8rem] ${d >= 0 ? "text-green" : "text-[#ff9b8a]"}`}>
          {d >= 0 ? "▲" : "▼"} {Math.abs(d)}
          {title === T.overview.score ? "" : "%"} {T.overview.vsPrev}
        </p>
      ) : null}
    </div>
  );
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
