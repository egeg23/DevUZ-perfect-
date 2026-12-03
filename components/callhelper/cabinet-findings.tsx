"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError, cabinetApi, card, cta, errorKey, field, ghost, h2, label, num, when, type Script } from "@/components/callhelper/cabinet-kit";
import { UPGRADE_EVENT } from "@/components/callhelper/cabinet-locked";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";

type Reply = { id: string; text: string; operator: string | null; booked: boolean; stage: string | null; at: string };
type Finding = { objection: string; calls: number; booked: number; scriptAnswer: string | null; operators: { name: string; calls: number; booked: number }[]; replies: Reply[] };
type Data = { locked: boolean; days: number; learning?: boolean; findings: Finding[] };

const share = (part: number, all: number) => (all ? `${Math.round((part / all) * 100)}%` : "·");

/**
 * «Находки» (владелец, 30.11.2026: «систему самообучения на ответов опытных
 * операторов… Живое общение вместо банального впариванря скрипта»): на каждое
 * возражение — что отвечает сценарий, что отвечают операторы своими словами и
 * сколько таких звонков дошло до цели. «В сценарий» ставит ответ оператора
 * ответом сценария: его увидят все. Считает сервер, модели здесь нет.
 */
export function CabinetFindings({ scripts, reload, readOnly = false }: { scripts: Script[]; reload: () => void | Promise<void>; readOnly?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [scriptId, setScriptId] = useState<string>(scripts[0]?.id ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picked = scriptId || scripts[0]?.id || "";

  const load = useCallback(async (id: string) => {
    try {
      setData((await cabinetApi("GET", `/findings${id ? `?script_id=${id}` : ""}`)) as unknown as Data);
    } catch {
      setData({ locked: false, days: 90, findings: [] });
    }
  }, []);
  useEffect(() => {
    void load(picked);
  }, [load, picked]);

  const apply = async (reply: Reply) => {
    if (!picked || !window.confirm(T.findings.confirm)) return;
    setBusy(reply.id);
    setError(null);
    try {
      await cabinetApi("POST", `/findings/${reply.id}/apply`, { script_id: picked });
      setDone(reply.id);
      await reload();
      await load(picked);
    } catch (e) {
      setError(T.errors[errorKey(e instanceof ApiError ? e.code : undefined)]);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="grid gap-4">
      <div>
        <h2 className={h2}>{T.findings.title}</h2>
        <p className="mt-1 max-w-[70ch] text-[0.9rem] text-white/60">{T.findings.lead}</p>
        <p className="mt-1 max-w-[70ch] text-[0.82rem] text-white/45">{T.findings.how}</p>
      </div>
      {!data ? <p className="text-white/60">…</p> : null}
      {data?.locked ? (
        <div data-locked className="grid gap-3 rounded-2xl border border-gold/40 bg-gold/[0.07] p-5">
          <p className="text-[0.95rem] text-white/85">🔒 {T.findings.locked}</p>
          <div>
            <button type="button" className={cta} onClick={() => window.dispatchEvent(new Event(UPGRADE_EVENT))}>
              {T.findings.lockedCta}
            </button>
          </div>
        </div>
      ) : null}
      {data && !data.locked ? (
        <>
          {data.learning === false ? <p className={`${card} text-[0.9rem] text-gold`}>{T.findings.off}</p> : null}
          {scripts.length > 1 ? (
            <label className="grid max-w-sm gap-1.5">
              <span className={label}>{T.findings.pick}</span>
              <select className={field} value={picked} onChange={(e) => setScriptId(e.target.value)}>
                {scripts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {error ? <p role="alert" className="text-[0.9rem] text-[#ff9b8a]">{error}</p> : null}
          {!data.findings.length ? <p className={`${card} text-[0.95rem] text-white/70`}>{T.findings.empty}</p> : null}
          <ul className="grid gap-4">
            {data.findings.map((f) => (
              <li key={f.objection} className={`${card} grid gap-4`}>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <h3 className="font-display text-[1.15rem] font-bold text-white">«{f.objection}»</h3>
                  <p className="flex gap-5 text-[0.86rem] text-white/60">
                    <span>
                      {T.findings.calls}: <b className="text-white">{num(f.calls)}</b>
                    </span>
                    <span>
                      {T.findings.booked}: <b className="text-green">{share(f.booked, f.calls)}</b>
                    </span>
                    <span className="hidden text-white/40 sm:inline">{T.findings.period.replace("{days}", String(data.days))}</span>
                  </p>
                </div>
                <div className="grid gap-4 md:grid-cols-[1fr_1.6fr]">
                  <div className="grid content-start gap-4">
                    <div>
                      <p className={label}>{T.findings.script}</p>
                      <p className="mt-2 text-[0.9rem] text-white/70">{f.scriptAnswer ?? T.findings.noScript}</p>
                    </div>
                    <div>
                      <p className={label}>{T.findings.who}</p>
                      <ul className="mt-2 grid gap-1.5 text-[0.9rem] text-white/85">
                        {f.operators.slice(0, 6).map((o) => (
                          <li key={o.name} className="flex justify-between gap-3">
                            <span className="min-w-0 truncate">{o.name}</span>
                            <span className="shrink-0 text-white/60">
                              {num(o.booked)} / {num(o.calls)} · <b className="text-green">{share(o.booked, o.calls)}</b>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <div>
                    <p className={label}>{T.findings.own}</p>
                    {!f.replies.length ? <p className="mt-2 text-[0.9rem] text-white/55">{T.findings.noOwn}</p> : null}
                    <ul className="mt-2 grid gap-3">
                      {f.replies.map((r) => (
                        <li key={r.id} className={`rounded-xl border p-4 ${r.booked ? "border-green/35 bg-green/[0.06]" : "border-line"}`}>
                          <p className="text-[0.98rem] leading-relaxed text-white">{r.text}</p>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-[0.8rem] text-white/50">
                              {r.operator ?? "·"} · {when(r.at)} · <span className={r.booked ? "text-green" : ""}>{r.booked ? T.findings.goal : T.findings.noGoal}</span>
                            </p>
                            {done === r.id ? (
                              <span className="text-[0.86rem] font-semibold text-green">✓ {T.findings.applied}</span>
                            ) : readOnly ? null : (
                              <button type="button" className={ghost} disabled={busy !== null || !picked} onClick={() => void apply(r)}>
                                {T.findings.apply}
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
