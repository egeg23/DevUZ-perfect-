"use client";

import { useCallback, useEffect, useState } from "react";

import { cabinetApi, card, cta, errorKey, field, ghost, h2, label, when } from "@/components/callhelper/cabinet-kit";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";

type Operator = { id: string; name: string; key_hint: string; active: boolean; on_call: boolean; last_call_at: string | null };

/**
 * Личные ключи операторов (владелец, 30.11.2026: «Давай пофиксим то что ты
 * указал в слабых местах»): руководитель заводит оператора по имени, ключ
 * `cho_…` показывается один раз; отключить или перевыпустить ключ можно одному
 * человеку, остальные звонят дальше. Видно, кто сейчас на звонке.
 */
export function CabinetOperators() {
  const [list, setList] = useState<Operator[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ name: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = (await cabinetApi("GET", "/operators")) as { operators?: Operator[] };
      setList(r.operators ?? []);
    } catch {
      setList([]);
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setMsg(T.errors[errorKey((e as Error).message)]);
    } finally {
      setBusy(false);
    }
  };

  const showKey = (who: string, key: string | undefined) => {
    if (!key) return;
    setFresh({ name: who, key });
    setCopied(false);
  };

  const anyActive = (list ?? []).some((o) => o.active);

  return (
    <section className={`${card} grid gap-4`} data-operators>
      <div>
        <h2 className={h2}>{T.operators.title}</h2>
        <p className="mt-1 text-[0.9rem] text-white/65">{T.operators.lead}</p>
        <p className="mt-1 text-[0.85rem] text-white/50">{anyActive ? T.operators.sharedOff : T.operators.sharedOn}</p>
      </div>

      <form
        className="flex flex-wrap gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const who = name.trim();
          void act(async () => {
            const r = (await cabinetApi("POST", "/operators", { name: who })) as { key?: string; operator?: { name: string } };
            showKey(r.operator?.name ?? who, r.key);
            setName("");
          });
        }}
      >
        <input className={`${field} min-w-0 basis-full sm:max-w-sm sm:flex-1 sm:basis-0`} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={T.operators.name} aria-label={T.operators.name} required />
        <button type="submit" className={cta} disabled={busy || name.trim().length < 2}>
          {T.operators.add}
        </button>
      </form>

      {msg ? <p className="text-[0.9rem] text-[#ff9b8a]">{msg}</p> : null}

      {fresh ? (
        <div className="grid gap-2 rounded-xl border border-gold/40 bg-gold/[0.07] p-4">
          <p className={label}>
            {T.operators.keyShown} {fresh.name}
          </p>
          <code className="break-all font-mono text-[0.9rem] text-white">{fresh.key}</code>
          <p className="text-[0.82rem] text-white/65">{T.operators.keyOnce}</p>
          <button type="button" className={`${ghost} justify-self-start`} onClick={() => void navigator.clipboard?.writeText(fresh.key).then(() => setCopied(true))}>
            {copied ? T.settings.copied : T.settings.copy}
          </button>
        </div>
      ) : null}

      {list === null ? <p className="text-white/50">…</p> : null}
      {list && !list.length ? <p className="text-[0.9rem] text-white/55">{T.operators.empty}</p> : null}
      {list && list.length ? (
        <ul className="grid gap-2">
          {list.map((o) => (
            <li key={o.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 ${o.active ? "" : "opacity-60"}`}>
              <span className="flex min-w-0 items-center gap-3">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${o.on_call ? "bg-green" : o.active ? "bg-white/25" : "bg-[#ff9b8a]/70"}`} aria-hidden="true" />
                <span className="min-w-0">
                  <b className="block truncate text-white">{o.name}</b>
                  <span className="block text-[0.8rem] text-white/55">
                    {!o.active ? T.operators.off : o.on_call ? <span className="text-green">{T.operators.onCall}</span> : o.last_call_at ? `${T.operators.lastCall} ${when(o.last_call_at)}` : T.operators.never}
                    {" · "}
                    {T.operators.keyEnds}
                    {o.key_hint}
                  </span>
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={ghost}
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(T.operators.newKeyAsk)) return;
                    void act(async () => showKey(o.name, ((await cabinetApi("POST", `/operators/${o.id}/key`)) as { key?: string }).key));
                  }}
                >
                  {T.operators.newKey}
                </button>
                <button
                  type="button"
                  className={ghost}
                  disabled={busy}
                  onClick={() => {
                    if (o.active && !window.confirm(T.operators.disableAsk)) return;
                    void act(async () => void (await cabinetApi("POST", `/operators/${o.id}/${o.active ? "off" : "on"}`)));
                  }}
                >
                  {o.active ? T.operators.disable : T.operators.enable}
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
