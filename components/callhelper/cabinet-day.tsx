"use client";

import { useEffect, useState } from "react";

import { cabinetApi, card, h2, label, minutes, mmss, num, scoreTone } from "@/components/callhelper/cabinet-kit";
import { LockedTeaser } from "@/components/callhelper/cabinet-locked";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";
import type { DayCall, DayOperator, DayStats } from "@/lib/callhelper/stats";

/**
 * Развёрнутый день графика (владелец, 29.11.2026: «при нажатии на день была
 * развёрнутая статистика по дню… качество звонка у сотрудников (на каждого
 * отдельно, сколько записалось из разговора, сколько отпали)… что хотели бы
 * видеть операторы, а что руководитель»).
 *
 * «Руководителю»: итог дня, воронка по этапам, часы, сотрудники в таблице,
 * возражения с исходом, все звонки. «Операторам»: карточка на каждого — что
 * получается, что поправить завтра, лучший и слабый звонок, возражения.
 */
export function CabinetDay({ day, onClose }: { day: string; onClose: () => void }) {
  const [data, setData] = useState<{ day: DayStats; locked: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<"leader" | "operators">("leader");

  useEffect(() => {
    let stop = false;
    setData(null);
    setFailed(false);
    cabinetApi("GET", `/stats/day?date=${day}`).then(
      (r) => !stop && setData(r as unknown as { day: DayStats; locked: boolean }),
      () => !stop && setFailed(true),
    );
    return () => {
      stop = true;
    };
  }, [day]);

  const title = new Date(`${day}T12:00:00+03:00`).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Moscow" });

  return (
    <section className={`${card} grid min-w-0 gap-5 border-green/40 [&>*]:min-w-0`} aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={`${h2} first-letter:uppercase`}>{title}</h2>
        <div className="flex items-center gap-2">
          <div className="flex gap-1 rounded-full border border-line p-1" role="tablist">
            {(["leader", "operators"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`rounded-full px-3.5 py-1.5 text-[0.84rem] font-semibold ${view === v ? "bg-green/20 text-white" : "text-white/60 hover:text-white"}`}
              >
                {v === "leader" ? T.day.leader : T.day.operators}
              </button>
            ))}
          </div>
          <button type="button" onClick={onClose} aria-label={T.day.close} className="grid h-9 w-9 place-items-center rounded-full border border-line text-white/70 hover:text-white">
            ×
          </button>
        </div>
      </div>

      {failed ? <p className="text-[#ff9b8a]">{T.errors.failed}</p> : null}
      {!data && !failed ? <p className="text-white/60">{T.day.loading}</p> : null}
      {data && !data.day.calls ? <p className="text-white/65">{T.day.empty}</p> : null}
      {data && data.day.calls ? (
        <>
          {view === "leader" ? <Leader d={data.day} locked={data.locked} /> : <Operators d={data.day} locked={data.locked} />}
          {data.locked ? <LockedTeaser title={T.lockedBlocks.dayTitle} text={view === "leader" ? T.lockedBlocks.dayLeader : T.lockedBlocks.dayOperator} /> : null}
        </>
      ) : null}
    </section>
  );
}

const pct = (v: number | null) => (v === null ? "·" : `${v}%`);
const time = (iso: string) => new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });

function Stat({ title, value, tone, sub }: { title: string; value: string; tone?: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line bg-ink/40 p-3">
      <p className="text-[0.7rem] uppercase tracking-[0.12em] text-white/45">{title}</p>
      <p className={`mt-1 font-display text-[1.5rem] font-extrabold ${tone ?? "text-white"}`}>{value}</p>
      {sub ? <p className="text-[0.78rem] text-white/50">{sub}</p> : null}
    </div>
  );
}

function Leader({ d, locked }: { d: DayStats; locked: boolean }) {
  const judged = d.goal + d.dropped;
  const maxHour = Math.max(1, ...d.byHour.map((h) => h.calls));
  const hours = d.byHour.filter((h) => h.hour >= 7 && h.hour <= 22);
  const top = d.funnel[0]?.count || 1;
  return (
    <div className="grid min-w-0 gap-5 [&>*]:min-w-0">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat title={T.day.calls} value={num(d.calls)} sub={`${mmss(d.avgSeconds)} в среднем`} />
        <Stat title={T.day.talk} value={num(minutes(d.seconds))} />
        {!locked ? (
          <>
            <Stat title={T.day.goal} value={num(d.goal)} tone="text-green" sub={judged ? `${d.goalRate}% звонков` : undefined} />
            <Stat title={T.day.dropped} value={num(d.dropped)} tone={d.dropped ? "text-gold" : undefined} />
            <Stat title={T.day.score} value={d.score === null ? "·" : String(d.score)} tone={scoreTone(d.score)} />
            <Stat title={T.day.record} value={pct(d.recordRate)} tone={d.recordRate !== null && d.recordRate < 90 ? "text-[#ff9b8a]" : undefined} />
          </>
        ) : null}
      </div>
      {!locked ? <p className="-mt-2 text-[0.78rem] text-white/45">{T.day.goalHint}</p> : null}

      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        {!locked && d.funnel.length ? (
          <div>
            <p className={label}>{T.day.funnel}</p>
            <p className="mt-1 text-[0.78rem] text-white/45">{T.day.funnelHint}</p>
            <ul className="mt-3 grid gap-2">
              {d.funnel.map((f, i) => (
                <li key={f.label} className="grid gap-1">
                  <span className="flex justify-between gap-3 text-[0.88rem] text-white/85">
                    <span className="min-w-0 truncate">
                      {i + 1}. {f.label}
                    </span>
                    <b className="shrink-0 text-white">
                      {f.count} <span className="font-normal text-white/50">({Math.round((f.count / Math.max(1, d.withSummary)) * 100)}%)</span>
                    </b>
                  </span>
                  <span className="h-2 rounded-full bg-white/10">
                    <span className="block h-2 rounded-full bg-green/70" style={{ width: `${(f.count / top) * 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div>
          <p className={label}>{T.day.hours}</p>
          <div className="mt-3 flex h-32 items-end gap-1">
            {hours.map((h) => (
              <div key={h.hour} className="flex flex-1 flex-col items-center gap-1" title={`${h.hour}:00 · ${h.calls} зв., ${T.day.hoursGoal} ${h.goal}`}>
                <div className="relative w-full rounded-t bg-white/15" style={{ height: `${(h.calls / maxHour) * 100}px` }}>
                  {!locked && h.goal ? <div className="absolute bottom-0 w-full rounded-t bg-green/80" style={{ height: `${(h.goal / maxHour) * 100}px` }} /> : null}
                </div>
                <span className="text-[0.62rem] text-white/40">{h.hour}</span>
              </div>
            ))}
          </div>
          {!locked ? (
            <p className="mt-2 flex items-center gap-2 text-[0.75rem] text-white/50">
              <span className="inline-block h-2 w-3 rounded bg-white/15" /> {T.day.calls.toLowerCase()} <span className="inline-block h-2 w-3 rounded bg-green/80" /> {T.day.hoursGoal}
            </p>
          ) : null}
        </div>
      </div>

      <div>
        <p className={label}>{T.day.people}</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[0.88rem]">
            <thead className="text-[0.72rem] uppercase tracking-[0.1em] text-white/45">
              <tr>
                <th className="py-1.5 pr-3 font-medium">{T.team.name}</th>
                <th className="py-1.5 pr-3 font-medium">{T.day.calls}</th>
                <th className="py-1.5 pr-3 font-medium">{T.day.goal}</th>
                <th className="py-1.5 pr-3 font-medium">{T.day.dropped}</th>
                <th className="py-1.5 pr-3 font-medium">{T.day.score}</th>
                <th className="py-1.5 font-medium">{T.day.record}</th>
              </tr>
            </thead>
            <tbody>
              {d.operators.map((o) => (
                <tr key={o.name} className="border-t border-line align-top">
                  <td className="py-2 pr-3 font-semibold text-white">{o.name}</td>
                  <td className="py-2 pr-3 text-white/85">
                    {o.calls} <span className="text-white/45">· {mmss(o.avgSeconds)}</span>
                  </td>
                  <td className="py-2 pr-3 text-green">{locked ? "·" : `${o.goal} (${pct(o.goalRate)})`}</td>
                  <td className="py-2 pr-3 text-white/85">
                    {locked ? "·" : o.dropped}
                    {o.dropAt[0] ? (
                      <span className="block text-[0.78rem] text-gold">
                        {T.day.stoppedMost} «{o.dropAt[0].label}»
                      </span>
                    ) : null}
                  </td>
                  <td className={`py-2 pr-3 font-bold ${scoreTone(o.score)}`}>{o.score ?? "·"}</td>
                  <td className={`py-2 ${o.recordRate !== null && o.recordRate < 90 ? "text-[#ff9b8a]" : "text-white/85"}`}>{pct(o.recordRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {!locked && d.objections.length ? (
        <div>
          <p className={label}>{T.day.objections}</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {d.objections.map((o) => (
              <li key={o.label} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-[0.88rem]">
                <span className="text-white/85">{o.label}</span>
                <span className="shrink-0 text-white/60">
                  {o.count} · <b className={o.goal / o.count >= 0.5 ? "text-green" : "text-gold"}>{T.day.objectionGoal} {o.goal}</b>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <details className="rounded-xl border border-line p-3">
        <summary className="cursor-pointer text-[0.9rem] font-semibold text-white">
          {T.day.list} ({d.list.length})
        </summary>
        <ul className="mt-3 grid gap-2">
          {d.list.map((c, i) => (
            <CallRow key={`${c.at}${i}`} c={c} />
          ))}
        </ul>
      </details>
    </div>
  );
}

function CallRow({ c }: { c: DayCall }) {
  return (
    <li className="grid gap-1 border-b border-line pb-2 text-[0.86rem] text-white/80 last:border-0 sm:grid-cols-[4rem_9rem_1fr_3.5rem] sm:items-start">
      <span className="text-white/50">{time(c.at)}</span>
      <b className="text-white">{c.operator}</b>
      <span>
        {c.goal === true ? <span className="text-green">{T.day.result.goal}</span> : c.goal === false ? <span className="text-gold">{T.day.result.dropped} «{c.stoppedAt}»</span> : <span className="text-white/45">{T.day.result.none}</span>}
        {c.objections.length ? <span className="text-white/55"> · {c.objections.join(", ")}</span> : null}
        {c.flags.length ? <span className="block text-[0.8rem] text-[#ffb59f]">{c.flags.join(" · ")}</span> : null}
      </span>
      <span className="font-mono text-white/70 sm:text-right">
        {mmss(c.seconds)}
        {c.score !== null ? <span className={`block ${scoreTone(c.score)}`}>{c.score}</span> : null}
      </span>
    </li>
  );
}

function Operators({ d, locked }: { d: DayStats; locked: boolean }) {
  return (
    <ul className="grid gap-4 lg:grid-cols-2">
      {d.operators.map((o) => (
        <OperatorCard key={o.name} o={o} locked={locked} />
      ))}
    </ul>
  );
}

function OperatorCard({ o, locked }: { o: DayOperator; locked: boolean }) {
  const judged = o.goal + o.dropped;
  return (
    <li className="grid content-start gap-4 rounded-2xl border border-line bg-ink/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-green/15 font-display font-bold text-green">{o.name.slice(0, 1).toUpperCase()}</span>
          <b className="text-white">{o.name}</b>
        </span>
        <span className={`font-display text-[1.6rem] font-extrabold ${scoreTone(o.score)}`}>{o.score ?? "·"}</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat title={T.day.calls} value={String(o.calls)} sub={`${minutes(o.seconds)} мин`} />
        <Stat title={T.day.goal} value={locked ? "·" : String(o.goal)} tone="text-green" sub={!locked && judged ? `из ${judged}` : undefined} />
        <Stat title={T.day.dropped} value={locked ? "·" : String(o.dropped)} tone={o.dropped ? "text-gold" : undefined} />
      </div>
      {!locked ? (
        <>
          {o.strengths.length ? (
            <div>
              <p className={label}>{T.day.strengths}</p>
              <ul className="mt-2 grid gap-1 text-[0.88rem] text-green">
                {o.strengths.map((x) => (
                  <li key={x}>✓ {x}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <p className={label}>{T.day.advice}</p>
            {o.advice.length ? (
              <ul className="mt-2 grid gap-1.5 text-[0.88rem] text-white/85">
                {o.advice.map((x) => (
                  <li key={x} className="flex gap-2">
                    <span className="text-gold">→</span>
                    <span>{x}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[0.88rem] text-green">{T.day.noAdvice}</p>
            )}
          </div>
          {o.best || o.worst ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {o.best ? <Pick title={T.day.best} c={o.best} /> : null}
              {o.worst ? <Pick title={T.day.worst} c={o.worst} /> : null}
            </div>
          ) : null}
          {o.objections.length ? (
            <div>
              <p className={label}>{T.day.objections}</p>
              <ul className="mt-2 grid gap-1 text-[0.86rem] text-white/80">
                {o.objections.map((x) => (
                  <li key={x.label} className="flex justify-between gap-3">
                    <span>{x.label}</span>
                    <span className="text-white/55">
                      {x.count} · {T.day.objectionGoal} {x.goal}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}
    </li>
  );
}

function Pick({ title, c }: { title: string; c: DayCall }) {
  return (
    <div className="rounded-xl border border-line p-3 text-[0.85rem]">
      <p className="text-[0.7rem] uppercase tracking-[0.12em] text-white/45">{title}</p>
      <p className="mt-1 text-white">
        {T.day.at} {time(c.at)} · {mmss(c.seconds)} · <b className={scoreTone(c.score)}>{c.score}</b>
      </p>
      <p className="text-white/60">{c.goal ? T.day.result.goal : c.stoppedAt ? `${T.day.result.dropped} «${c.stoppedAt}»` : T.day.result.none}</p>
      {c.flags[0] ? <p className="text-[#ffb59f]">{c.flags[0]}</p> : null}
    </div>
  );
}
