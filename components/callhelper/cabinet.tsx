"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";
import { company } from "@/content/company";

/**
 * Кабинет колл-центра DevUz CallHelper: вход по ключу, остаток минут,
 * сценарии и итоги звонков. Ходит в тот же API v1, что расширение
 * (lib/callhelper/api.ts); своих прав у страницы нет. Ключ лежит в памяти
 * вкладки (sessionStorage) и пропадает, когда её закрыли.
 */

const API = "/api/callhelper/v1";
const STORE = "ch-cabinet-key";

type Form = { product: string; goal: string; stages: string; objections: string; must: string; banned: string; mode?: string; niche?: string; company?: string };
type Niche = { key: string; name: string; group: string; why: string };
type Mode = keyof typeof T.scripts.modes;
type Script = { id: string; name: string; form: Form };
type Summary = { seconds: number; stages: { name: string; done: boolean }[]; stagesDone: number; objections: string[]; banned: string[]; recordNotice: boolean };
type Call = { id: string; operator: string | null; started_at: string; ended_at: string | null; seconds: number | null; summary: Summary | null; summary_locked?: boolean };
type Billing = { on: boolean; plan: string; operators: number; paid_until: string | null; tariffs: { key: string; name: string; rub: number; minutes: number }[]; months: number[]; over_rub: number };
type PayState = { id: string; status: keyof typeof T.pay.status };
type Me = {
  org: { name: string; plan: keyof typeof T.access.plan; operators: number };
  access: { ok: true; minutes_left: number | null; hours_left: number | null } | { ok: false; reason: string };
  used_minutes: number;
  limits: { scripts: number };
};
type ErrorKey = keyof typeof T.errors;

const EMPTY: Form = { product: "", goal: "", stages: "", objections: "", must: "", banned: "", mode: "auto", niche: "", company: "" };
const FIELDS = ["product", "goal", "stages", "objections", "must", "banned"] as const;
const field = "w-full rounded-xl border border-line bg-ink/60 px-4 py-3 text-[0.95rem] text-white placeholder:text-white/40 focus:border-green/60 focus:outline-none";
const card = "rounded-2xl border border-line bg-surface/60 p-5";
const h2 = "font-display text-[1.35rem] font-bold text-white";
const ghost = "rounded-full border border-white/20 px-4 py-2 text-[0.86rem] font-semibold text-white hover:border-white/50 disabled:opacity-50";
const cta = "box-cta rounded-full px-5 py-2.5 text-[0.9rem] font-semibold text-ink disabled:opacity-60";

const errorKey = (code: string | undefined): ErrorKey => (code && code in T.errors ? (code as ErrorKey) : "failed");
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const rubs = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;
const day = (iso: string) => new Date(iso).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" });
/** Номер счёта из адреса возврата Platega: `?pay=<uuid>`. */
const payFromUrl = () => {
  try {
    const id = new URLSearchParams(window.location.search).get("pay") ?? "";
    return /^[0-9a-f-]{36}$/i.test(id) ? id : "";
  } catch {
    return "";
  }
};
const when = (iso: string) => new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function CallHelperCabinet({ productHref }: { productHref: string }) {
  const [key, setKey] = useState("");
  const [me, setMe] = useState<Me | null>(null);
  const [scripts, setScripts] = useState<Script[]>([]);
  const [niches, setNiches] = useState<{ groups: Record<string, string>; templates: Niche[] }>({ groups: {}, templates: [] });
  const [calls, setCalls] = useState<Call[]>([]);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ id: string | null; name: string; form: Form } | null>(null);
  const [billing, setBilling] = useState<Billing | null>(null);
  const [pick, setPick] = useState<{ plan: string; operators: number; months: number } | null>(null);
  const [pay, setPay] = useState<PayState | null>(null);

  const api = useCallback(async (k: string, method: string, path: string, body?: unknown) => {
    const response = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${k}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) throw new Error(String(json.error ?? "failed"));
    return json;
  }, []);

  const load = useCallback(
    async (k: string) => {
      setBusy(true);
      setError(null);
      try {
        const [m, s, c] = await Promise.all([api(k, "GET", "/me"), api(k, "GET", "/scripts"), api(k, "GET", "/calls?limit=100")]);
        api(k, "GET", "/templates").then(
          (n) => setNiches({ groups: (n.groups as Record<string, string>) ?? {}, templates: (n.templates as Niche[]) ?? [] }),
          () => undefined,
        );
        setMe(m as unknown as Me);
        setScripts((s.scripts as Script[]) ?? []);
        setCalls((c.calls as Call[]) ?? []);
        setKey(k);
        // Оплата — отдельно: её отказ не мешает работать со сценариями.
        api(k, "GET", "/billing")
          .then((b) => setBilling(b as unknown as Billing))
          .catch(() => setBilling(null));
        try {
          sessionStorage.setItem(STORE, k);
        } catch {
          /* вкладка без памяти: кабинет работает до перезагрузки */
        }
      } catch (e) {
        setMe(null);
        setError(errorKey((e as Error).message));
      } finally {
        setBusy(false);
      }
    },
    [api],
  );

  useEffect(() => {
    let saved = "";
    try {
      saved = sessionStorage.getItem(STORE) ?? "";
    } catch {
      saved = "";
    }
    if (saved) void load(saved);
  }, [load]);

  // Вернулись с оплаты: спрашиваем счёт, пока банк не ответил (до 3 минут).
  useEffect(() => {
    const id = payFromUrl();
    if (!key || !id) return;
    let stop = false;
    let tries = 0;
    const ask = async () => {
      try {
        const r = (await api(key, "GET", `/billing/${id}`)) as { payment?: { status: PayState["status"] } };
        const status = r.payment?.status ?? "pending";
        if (stop) return;
        setPay({ id, status });
        if (status === "paid") void load(key);
        if (status === "pending" && ++tries < 36) setTimeout(ask, 5000);
      } catch {
        if (!stop) setPay(null);
      }
    };
    void ask();
    return () => {
      stop = true;
    };
  }, [key, api, load]);

  function exit() {
    try {
      sessionStorage.removeItem(STORE);
    } catch {
      /* нечего чистить */
    }
    setKey("");
    setMe(null);
    setScripts([]);
    setCalls([]);
    setEdit(null);
    setBilling(null);
    setPay(null);
  }

  async function act(run: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await run();
      await load(key);
      setEdit(null);
    } catch (e) {
      setError(errorKey((e as Error).message));
      setBusy(false);
    }
  }

  async function startPay(choice: { plan: string; operators: number; months: number }) {
    setBusy(true);
    setError(null);
    try {
      const r = (await api(key, "POST", "/billing", choice)) as { payment?: { url?: string } };
      const url = r.payment?.url ?? "";
      if (!/^https:\/\//.test(url)) throw new Error("pay_failed");
      window.location.assign(url);
    } catch (e) {
      setError(errorKey((e as Error).message));
      setBusy(false);
    }
  }

  if (!me) {
    return (
      <form
        className="grid max-w-xl gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const k = String(new FormData(event.currentTarget).get("key") ?? "").trim();
          if (k) void load(k);
        }}
      >
        <input className={field} name="key" type="password" required autoComplete="off" placeholder={T.key} aria-label={T.key} />
        <p className="text-[0.82rem] leading-relaxed text-white/50">{T.keyHint}</p>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={busy} className={cta}>
            {T.enter}
          </button>
          <Link href={`${productHref}#start`} className="text-[0.9rem] text-green underline-offset-4 hover:underline">
            {T.noKey}
          </Link>
        </div>
        {error ? (
          <p role="alert" className="text-[0.9rem] text-[#ff9b8a]">
            {T.errors[error]}
          </p>
        ) : null}
      </form>
    );
  }

  const done = calls.filter((c) => c.summary);
  const byOperator = [...new Set(done.map((c) => c.operator || "без имени"))].map((name) => {
    const own = done.filter((c) => (c.operator || "без имени") === name);
    return {
      name,
      count: own.length,
      minutes: Math.round(own.reduce((sum, c) => sum + (c.summary?.seconds ?? 0), 0) / 60),
      stages: (own.reduce((sum, c) => sum + (c.summary?.stagesDone ?? 0), 0) / own.length).toFixed(1),
    };
  });
  const over = me.access.ok ? null : (T.access.over as Record<string, string>)[me.access.reason] ?? T.errors.failed;

  return (
    <div className="grid gap-10">
      <section className={card}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className={h2}>{me.org.name}</h2>
            <p className="mt-1 text-[0.9rem] text-white/60">
              {T.access.title}: {T.access.plan[me.org.plan] ?? me.org.plan}
            </p>
          </div>
          <button type="button" onClick={exit} className={ghost}>
            {T.exit}
          </button>
        </div>
        {over ? (
          <p role="alert" className="mt-4 text-[0.95rem] text-[#ff9b8a]">
            {over}
          </p>
        ) : null}
        <dl className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            [T.access.seats, String(me.org.operators)],
            [T.access.used, String(me.used_minutes)],
            ...(me.access.ok && me.access.minutes_left !== null ? [[T.access.left, String(me.access.minutes_left)]] : []),
            ...(me.access.ok && me.org.plan === "trial" && me.access.hours_left !== null ? [[T.access.hours, String(me.access.hours_left)]] : []),
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-[0.78rem] uppercase tracking-[0.14em] text-white/45">{label}</dt>
              <dd className="mt-1 font-display text-[1.6rem] font-extrabold text-white">{value}</dd>
            </div>
          ))}
        </dl>
        {me.org.plan === "trial" && me.used_minutes === 0 && !calls.length ? <p className="mt-4 text-[0.88rem] text-white/55">{T.access.notStarted}</p> : null}
        {billing?.paid_until && me.org.plan !== "trial" ? (
          <p className="mt-4 text-[0.9rem] text-white/70">
            {T.access.paidUntil}: <b className="text-white">{day(billing.paid_until)}</b>
          </p>
        ) : null}
      </section>

      {billing ? <PaySection billing={billing} pick={pick} setPick={setPick} pay={pay} busy={busy} onPay={startPay} /> : null}

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={h2}>{T.scripts.title}</h2>
          {!edit && scripts.length < me.limits.scripts ? (
            <button type="button" className={ghost} onClick={() => setEdit({ id: null, name: "", form: EMPTY })}>
              {T.scripts.add}
            </button>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-[0.9rem] text-[#ff9b8a]">
            {T.errors[error]}
          </p>
        ) : null}
        {edit ? (
          <form
            className={`${card} mt-4 grid gap-3`}
            onSubmit={(event) => {
              event.preventDefault();
              void act(() => api(key, "PUT", edit.id ? `/scripts/${edit.id}` : "/scripts", { name: edit.name, form: edit.form }));
            }}
          >
            <input className={field} required minLength={2} maxLength={120} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder={T.scripts.name} aria-label={T.scripts.name} />
            <div className="grid gap-1.5 text-[0.84rem] text-white/60">
              {T.scripts.mode}
              <div className="flex flex-wrap gap-2">
                {(Object.keys(T.scripts.modes) as Mode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEdit({ ...edit, form: { ...edit.form, mode: m } })}
                    className={`rounded-full border px-4 py-2 text-[0.86rem] font-semibold ${(edit.form.mode || "auto") === m ? "border-green bg-green/15 text-white" : "border-white/20 text-white/70 hover:border-white/50"}`}
                  >
                    {T.scripts.modes[m].name}
                  </button>
                ))}
              </div>
              <span className="text-[0.82rem] text-white/50">{T.scripts.modes[(edit.form.mode as Mode) in T.scripts.modes ? (edit.form.mode as Mode) : "auto"].about}</span>
            </div>
            {edit.form.mode !== "manual" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1.5 text-[0.84rem] text-white/60">
                  {T.scripts.niche}
                  <select className={field} value={edit.form.niche ?? ""} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, niche: e.target.value } })}>
                    <option value="">{T.scripts.nicheNone}</option>
                    {Object.entries(niches.groups).map(([group, label]) => (
                      <optgroup key={group} label={label}>
                        {niches.templates
                          .filter((n) => n.group === group)
                          .map((n) => (
                            <option key={n.key} value={n.key}>
                              {n.name}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-[0.84rem] text-white/60">
                  {T.scripts.company}
                  <input className={field} maxLength={80} value={edit.form.company ?? ""} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, company: e.target.value } })} />
                </label>
              </div>
            ) : null}
            {edit.form.niche && edit.form.mode !== "manual" ? (
              <button
                type="button"
                disabled={busy}
                className={`${ghost} justify-self-start`}
                onClick={async () => {
                  try {
                    const got = (await api(key, "GET", `/templates/${edit.form.niche}`)) as { form?: Form; template?: { name: string } };
                    if (got.form) setEdit({ ...edit, name: edit.name || got.template?.name || "Мой сценарий", form: { ...got.form, mode: edit.form.mode, company: edit.form.company } });
                  } catch {
                    setError("failed");
                  }
                }}
              >
                {T.scripts.takeNiche}
              </button>
            ) : null}
            {edit.form.mode === "ours" ? <p className="text-[0.84rem] text-white/55">{T.scripts.oursNote}</p> : null}
            {FIELDS.map((f) => (
              <label key={f} className="grid gap-1.5 text-[0.84rem] text-white/60">
                {T.scripts.fields[f]}
                <textarea
                  className={`${field} min-h-[5.5rem] font-mono text-[0.86rem]`}
                  rows={f === "stages" || f === "objections" ? 6 : 2}
                  value={edit.form[f]}
                  onChange={(e) => setEdit({ ...edit, form: { ...edit.form, [f]: e.target.value } })}
                />
              </label>
            ))}
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={busy} className={cta}>
                {T.scripts.save}
              </button>
              <button
                type="button"
                disabled={busy}
                className={ghost}
                onClick={async () => {
                  try {
                    const example = (await api(key, "GET", "/scripts/example")) as { form?: Form };
                    if (example.form) setEdit({ ...edit, name: edit.name || "Мой сценарий", form: example.form });
                  } catch {
                    setError("failed");
                  }
                }}
              >
                {T.scripts.fromExample}
              </button>
              <button type="button" className={ghost} onClick={() => setEdit(null)}>
                {T.scripts.cancel}
              </button>
            </div>
          </form>
        ) : scripts.length ? (
          <ul className="mt-4 grid gap-3">
            {scripts.map((s) => (
              <li key={s.id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
                <span>
                  <b className="text-white">{s.name}</b>
                  <span className="mt-1 block text-[0.88rem] text-white/60">{s.form.goal || s.form.product}</span>
                </span>
                <span className="flex gap-2">
                  <button type="button" className={ghost} onClick={() => setEdit({ id: s.id, name: s.name, form: { ...EMPTY, ...s.form } })}>
                    {T.scripts.edit}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={ghost}
                    onClick={() => {
                      if (window.confirm(T.scripts.removeAsk)) void act(() => api(key, "DELETE", `/scripts/${s.id}`));
                    }}
                  >
                    {T.scripts.remove}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-[0.95rem] text-white/65">{T.scripts.empty}</p>
        )}
      </section>

      <section>
        <h2 className={h2}>{T.calls.title}</h2>
        {!calls.length ? (
          <p className="mt-4 text-[0.95rem] text-white/65">{T.calls.empty}</p>
        ) : (
          <>
            {byOperator.length ? (
              <ul className="mt-4 grid gap-3 md:grid-cols-3" aria-label={T.calls.byOperator}>
                {byOperator.map((o) => (
                  <li key={o.name} className={card}>
                    <b className="text-white">{o.name}</b>
                    <p className="mt-1 text-[0.88rem] text-white/65">
                      {o.count} {T.calls.callsCount} · {o.minutes} {T.calls.minutes} · {o.stages} {T.calls.avgStages}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
            <ul className="mt-4 grid gap-2.5">
              {calls.map((c) => {
                const s = c.summary;
                const flags = s ? [...(s.recordNotice ? [] : [T.calls.noNotice]), ...(s.banned.length ? [`${T.calls.banned}: ${s.banned.join(", ")}`] : [])] : [];
                return (
                  <li key={c.id} className={`${card} grid gap-1.5 text-[0.9rem] text-white/75 md:grid-cols-[9rem_1fr_5rem] md:items-start`}>
                    <span className="text-white/55">{when(c.started_at)}</span>
                    <span>
                      <b className="text-white">{c.operator || "без имени"}</b>
                      {c.summary_locked ? <span className="mt-1 block text-white/55">{T.calls.locked}</span> : null}
                      {s ? (
                        <>
                          <span className="mt-1 block">
                            {T.calls.stages}: {s.stagesDone} из {s.stages.length}
                            {s.objections.length ? ` · ${T.calls.objections}: ${s.objections.join(", ")}` : ""}
                          </span>
                          {flags.length ? <span className="mt-1 block text-[#ffb59f]">{flags.join(" · ")}</span> : null}
                        </>
                      ) : null}
                    </span>
                    <span className="font-mono text-white/70 md:text-right">{s ? mmss(s.seconds) : c.ended_at ? mmss(c.seconds ?? 0) : T.calls.live}</span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

/** «Оплата тарифа»: выбор тарифа, мест и срока, сумма и переход на СБП Platega. */
function PaySection({
  billing,
  pick,
  setPick,
  pay,
  busy,
  onPay,
}: {
  billing: Billing;
  pick: { plan: string; operators: number; months: number } | null;
  setPick: (p: { plan: string; operators: number; months: number }) => void;
  pay: PayState | null;
  busy: boolean;
  onPay: (choice: { plan: string; operators: number; months: number }) => void;
}) {
  const chosen = pick ?? { plan: billing.plan === "work" ? "work" : "start", operators: Math.max(1, billing.operators), months: 1 };
  const tariff = billing.tariffs.find((t) => t.key === chosen.plan) ?? billing.tariffs[0];
  const total = tariff ? tariff.rub * chosen.operators * chosen.months : 0;
  const stillPaid = billing.paid_until && Date.parse(billing.paid_until) > Date.now();
  return (
    <section className={card}>
      <h2 className={h2}>{T.pay.title}</h2>
      {pay ? (
        <p role="status" className={`mt-3 text-[0.95rem] ${pay.status === "paid" ? "text-green" : pay.status === "failed" ? "text-[#ff9b8a]" : "text-white/75"}`}>
          {T.pay.status[pay.status]}
        </p>
      ) : null}
      {!billing.on ? (
        <p className="mt-3 text-[0.95rem] leading-relaxed text-white/70">
          {T.pay.off}{" "}
          <a href={company.telegramUrl} className="text-green underline-offset-4 hover:underline">
            {T.pay.write}
          </a>
        </p>
      ) : (
        <form
          className="mt-4 grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            onPay(chosen);
          }}
        >
          <fieldset className="grid gap-3 md:grid-cols-2">
            <legend className="mb-2 text-[0.84rem] text-white/60">{T.pay.plan}</legend>
            {billing.tariffs.map((t) => (
              <label key={t.key} className={`cursor-pointer rounded-xl border p-4 ${chosen.plan === t.key ? "border-green/70 bg-green/10" : "border-line"}`}>
                <input type="radio" name="plan" value={t.key} className="sr-only" checked={chosen.plan === t.key} onChange={() => setPick({ ...chosen, plan: t.key })} />
                <b className="text-white">«{t.name}»</b>
                <span className="mt-1 block text-[0.88rem] text-white/65">
                  {rubs(t.rub)} {T.pay.perSeat}, {t.minutes.toLocaleString("ru-RU")} {T.pay.minutes}
                </span>
              </label>
            ))}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-[0.84rem] text-white/60">
              {T.pay.seats}
              <input
                className={field}
                type="number"
                min={1}
                max={500}
                required
                value={chosen.operators}
                onChange={(e) => setPick({ ...chosen, operators: Math.min(500, Math.max(1, Number.parseInt(e.target.value, 10) || 1)) })}
              />
            </label>
            <label className="grid gap-1.5 text-[0.84rem] text-white/60">
              {T.pay.months}
              <select className={field} value={chosen.months} onChange={(e) => setPick({ ...chosen, months: Number(e.target.value) })}>
                {billing.months.map((m) => (
                  <option key={m} value={m}>
                    {m} {T.pay.monthsShort}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-[1.05rem] text-white">
            {T.pay.total}: <b className="font-display text-[1.4rem]">{rubs(total)}</b>
          </p>
          <p className="text-[0.84rem] leading-relaxed text-white/55">
            {stillPaid ? `${T.pay.extend} ` : ""}
            {T.pay.over}: {rubs(billing.over_rub)}. {T.pay.note}
          </p>
          <div>
            <button type="submit" disabled={busy} className={cta}>
              {busy ? T.pay.going : T.pay.button}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
