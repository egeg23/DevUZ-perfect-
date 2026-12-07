"use client";

import { useEffect, useState } from "react";

import { API, ApiError, cabinetApi, card, cta, field, ghost, h2, label, when, type Call } from "@/components/callhelper/cabinet-kit";
import { demoReply, isDemo } from "@/components/callhelper/cabinet-demo";
import { CALLHELPER_EXPORT_COPY as T } from "@/content/callhelper-export";
import { EXPORT_MAX_DAYS, callsCsv, csvName, type ExportCall } from "@/lib/callhelper/export";
import type { CallSummary } from "@/lib/callhelper/orgs";
import { RECORD_DAYS } from "@/lib/callhelper/rec-storage";

/**
 * Кабинет CallHelper: «Скачать CSV» во вкладке «Звонки» и «Итоги звонков в
 * CRM» в «Настройках» (владелец, 03.12.2026: «Делай все пункты» на выгрузку
 * итогов в amoCRM и Битрикс24 и номер звонка из АТС в итоге).
 */

const failText = (e: unknown) => T.fail[e instanceof ApiError ? e.code : "failed"] ?? T.fail.failed;
const moscowDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

function save(name: string, text: string | Blob) {
  const blob = typeof text === "string" ? new Blob([text], { type: "text/csv;charset=utf-8" }) : text;
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** Демо: тот же файл из вымышленных звонков, без сервера. */
function demoCsv(): string {
  const calls = ((demoReply("GET", "/calls")?.calls as (Call & { external_id?: string | null })[]) ?? []).map(
    (c): ExportCall => ({ startedAt: c.started_at, operator: c.operator, seconds: c.seconds ?? 0, externalId: c.external_id ?? null, summary: (c.summary as CallSummary | null) ?? null }),
  );
  return callsCsv(calls);
}

export function CabinetExport({ trial }: { trial: boolean }) {
  const today = moscowDay(Date.now());
  const [from, setFrom] = useState(moscowDay(Date.now() - 6 * 86400_000));
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const min = moscowDay(Date.now() - 365 * 86400_000);

  async function download() {
    setError(null);
    const span = (Date.parse(to) - Date.parse(from)) / 86400_000 + 1;
    if (!(span >= 1 && span <= EXPORT_MAX_DAYS) || to > today) {
      setError(T.fail.bad_range);
      return;
    }
    if (isDemo()) {
      save(csvName(from, to), demoCsv());
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API}/export?from=${from}&to=${to}`, { credentials: "same-origin" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new ApiError(String(json.error ?? "failed"), res.status);
      }
      save(csvName(from, to), await res.blob());
    } catch (e) {
      setError(failText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${card} grid gap-3`}>
      <h2 className={h2}>{T.csv.title}</h2>
      <p className="text-[0.9rem] leading-relaxed text-white/70">{T.csv.text}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1">
          <span className={label}>{T.csv.from}</span>
          <input type="date" className={field} value={from} min={min} max={today} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="grid gap-1">
          <span className={label}>{T.csv.to}</span>
          <input type="date" className={field} value={to} min={min} max={today} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button type="button" className={cta} disabled={busy} onClick={() => void download()}>
          {busy ? T.csv.busy : T.csv.button}
        </button>
      </div>
      {trial ? <p className="text-[0.82rem] text-white/50">{T.csv.lockedNote}</p> : null}
      {error ? (
        <p role="alert" className="text-[0.9rem] text-[#ff9b8a]">
          {error}
        </p>
      ) : null}
    </section>
  );
}

type Last = { at: string; status: number | null; ok: boolean; error?: string; test?: boolean };
type Crm = { url: string | null; mode: "webhook" | "bitrix24" | null; last: Last | null };

function lastLine(last: Last | null): string {
  if (!last) return T.crm.never;
  const what = last.status !== null ? `код ${last.status}` : (T.crm.errors[last.error ?? ""] ?? "ошибка");
  return `${what} · ${when(last.at)}${last.test ? ` · ${T.crm.test_}` : ""}`;
}

export function CabinetCrm({ docsHref }: { docsHref: string }) {
  const [crm, setCrm] = useState<Crm | null>(null);
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    cabinetApi("GET", "/crm").then(
      (r) => {
        const c = (r.crm as Crm) ?? { url: null, mode: null, last: null };
        setCrm(c);
        setUrl(c.url ?? "");
      },
      () => setCrm({ url: null, mode: null, last: null }),
    );
  }, []);

  async function put(next: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = (await cabinetApi("PUT", "/crm", { url: next })) as { crm?: { url: string | null; mode: Crm["mode"]; secret: string | null } };
      setCrm({ url: r.crm?.url ?? null, mode: r.crm?.mode ?? null, last: null });
      setSecret(r.crm?.secret ?? null);
      setCopied(false);
      setMsg({ ok: true, text: next ? T.crm.saved : T.crm.removed });
    } catch (e) {
      setMsg({ ok: false, text: failText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setMsg(null);
    try {
      const r = (await cabinetApi("POST", "/crm/test")) as { last?: Last };
      if (r.last) setCrm((c) => (c ? { ...c, last: r.last! } : c));
    } catch (e) {
      setMsg({ ok: false, text: failText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${card} grid content-start gap-4 lg:col-span-2`}>
      <h2 className={h2}>{T.crm.title}</h2>
      <p className="text-[0.92rem] leading-relaxed text-white/75">{T.crm.text}</p>
      <form
        className="grid gap-3 sm:grid-cols-[1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          void put(url.trim());
        }}
      >
        <input className={field} type="url" inputMode="url" spellCheck={false} autoComplete="off" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={T.crm.placeholder} aria-label={T.crm.title} />
        <button type="submit" className={cta} disabled={busy || !url.trim()}>
          {T.crm.save}
        </button>
      </form>
      {crm?.url ? (
        <div className="grid gap-2 text-[0.88rem] text-white/70">
          <p>
            {crm.mode === "bitrix24" ? T.crm.modeBitrix : T.crm.modeWebhook} · {T.crm.lastTitle}: <span className={crm.last ? (crm.last.ok ? "text-green" : "text-[#ff9b8a]") : "text-white/55"}>{lastLine(crm.last)}</span>
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={ghost} disabled={busy} onClick={() => void test()}>
              {T.crm.test}
            </button>
            <button
              type="button"
              className={ghost}
              disabled={busy}
              onClick={() => {
                if (window.confirm(T.crm.removeAsk)) {
                  setUrl("");
                  void put("");
                }
              }}
            >
              {T.crm.remove}
            </button>
          </div>
        </div>
      ) : null}
      {secret ? (
        <div className="grid gap-2 rounded-xl border border-gold/40 bg-gold/10 p-4">
          <p className={label}>{T.crm.secretShown}</p>
          <code className="break-all font-mono text-[0.85rem] text-white">{secret}</code>
          <button type="button" className={`${ghost} justify-self-start`} onClick={() => void navigator.clipboard?.writeText(secret).then(() => setCopied(true))}>
            {copied ? T.crm.copied : T.crm.copy}
          </button>
        </div>
      ) : null}
      {msg ? <p className={`text-[0.9rem] ${msg.ok ? "text-green" : "text-[#ff9b8a]"}`}>{msg.text}</p> : null}
      <ul className="grid gap-1.5 text-[0.84rem] leading-relaxed text-white/55">
        <li>{T.crm.bitrix}</li>
        <li>{T.crm.amo}</li>
      </ul>
      <a href={docsHref} className="text-[0.88rem] text-green underline-offset-4 hover:underline">
        {T.crm.docs}
      </a>
    </section>
  );
}

/**
 * «Запись разговоров на компьютере оператора» в «Настройках» (владелец,
 * 04.12.2026: «Запись разговора бы сделать чтобы сохранялся на компьютер
 * локально у пользователя. Мы не храним данные»). Галочка на всю компанию:
 * файл пишет расширение у оператора, к нам звук не приходит.
 */
type RecState = {
  on: boolean;
  target: "local" | "gdrive" | "ydisk" | "devuz";
  days: number;
  devuz_accepted: boolean;
  devuz_ready: boolean;
  cloud: boolean;
  link: { provider: "google" | "yandex"; account: string | null } | null;
};
const TARGETS = ["local", "gdrive", "ydisk", "devuz"] as const;
const PROVIDER = { gdrive: "google", ydisk: "yandex" } as Record<string, "google" | "yandex">;

/**
 * «Запись разговоров» в «Настройках»: включить и выбрать, куда класть
 * (компьютер оператора, диск компании или хранилище DevUz; владелец,
 * 07.12.2026: «Оба варианта»). Только хозяину кабинета.
 */
export function CabinetRecording() {
  const [st, setSt] = useState<RecState | null>(null);
  const [pick, setPick] = useState<RecState["target"]>("local");
  const [accept, setAccept] = useState(false);
  const [days, setDays] = useState(90);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const take = (r: Record<string, unknown>) => {
    const next = r as unknown as RecState;
    setSt(next);
    setPick(next.target ?? "local");
    setDays(next.days ?? 90);
  };

  useEffect(() => {
    cabinetApi("GET", "/recording").then(take, () => setSt({ on: false, target: "local", days: 90, devuz_accepted: false, devuz_ready: false, cloud: false, link: null }));
    const back = new URLSearchParams(window.location.search).get("storage");
    if (back) setMsg({ ok: back === "ok", text: T.record.back[back] ?? T.record.back.failed });
  }, []);

  async function save(on: boolean) {
    setBusy(true);
    setMsg(null);
    try {
      const body: Record<string, unknown> = { on, target: pick };
      if (pick === "devuz") {
        body.days = days;
        if (accept) body.accept_devuz = true;
      }
      take(await cabinetApi("PUT", "/recording", body));
      setMsg({ ok: true, text: T.record.saved });
    } catch (e) {
      setMsg({ ok: false, text: failText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function connect(provider: "google" | "yandex") {
    setBusy(true);
    setMsg(null);
    try {
      const r = await cabinetApi("POST", "/recording/connect", { provider });
      window.location.assign(String(r.url));
    } catch (e) {
      setMsg({ ok: false, text: failText(e) });
      setBusy(false);
    }
  }

  async function unlink() {
    setBusy(true);
    setMsg(null);
    try {
      await cabinetApi("DELETE", "/recording/link");
      take(await cabinetApi("GET", "/recording"));
      setMsg({ ok: true, text: T.record.saved });
    } catch (e) {
      setMsg({ ok: false, text: failText(e) });
    } finally {
      setBusy(false);
    }
  }

  const provider = PROVIDER[pick];
  const linked = provider && st?.link?.provider === provider;
  const blocked = (provider && !linked) || (pick === "devuz" && (!st?.devuz_ready || (!st.devuz_accepted && !accept)));
  const choices = TARGETS.filter((t) => t === "local" || st?.cloud);

  return (
    <section className={`${card} grid content-start gap-4 lg:col-span-2`}>
      <h2 className={h2}>{T.record.title}</h2>
      <p className="text-[0.92rem] leading-relaxed text-white/75">{T.record.text}</p>
      {choices.length > 1 ? (
        <fieldset className="grid gap-2">
          <legend className={label}>{T.record.whereTitle}</legend>
          {choices.map((t) => (
            <label key={t} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${pick === t ? "border-green/60 bg-green/5" : "border-white/10"}`}>
              <input type="radio" name="rec-where" className="mt-1" checked={pick === t} onChange={() => setPick(t)} disabled={busy || st === null} />
              <span className="grid gap-0.5">
                <span className="text-[0.95rem] font-medium">{T.record.where[t].name}</span>
                <span className="text-[0.84rem] leading-relaxed text-white/60">{T.record.where[t].hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {provider ? (
        <div className="grid gap-2">
          {linked ? (
            <p className="text-[0.9rem] text-green">{T.record.linked(provider, st?.link?.account ?? "")}</p>
          ) : (
            <p className="text-[0.88rem] text-white/70">{T.record.needLink}</p>
          )}
          <div className="flex flex-wrap gap-3">
            {!linked ? (
              <button type="button" className={cta} disabled={busy} onClick={() => void connect(provider)}>
                {T.record.connect(provider)}
              </button>
            ) : (
              <button type="button" className={ghost} disabled={busy} onClick={() => void unlink()}>
                {T.record.unlink}
              </button>
            )}
          </div>
        </div>
      ) : null}
      {pick === "devuz" ? (
        st?.devuz_ready ? (
          <div className="grid gap-3">
            <label className="grid max-w-xs gap-1">
              <span className={label}>{T.record.days}</span>
              <select className={field} value={days} onChange={(e) => setDays(Number(e.target.value))} disabled={busy}>
                {RECORD_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {T.record.daysOf(d)}
                  </option>
                ))}
              </select>
            </label>
            {!st.devuz_accepted ? (
              <label className="flex gap-3 text-[0.88rem] leading-relaxed text-white/75">
                <input type="checkbox" className="mt-1" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
                <span>
                  {T.record.accept}{" "}
                  <a href="/ru/callhelper/dpa" target="_blank" rel="noopener noreferrer" className="text-green underline-offset-4 hover:underline">
                    {T.record.acceptLink}
                  </a>
                </span>
              </label>
            ) : null}
          </div>
        ) : (
          <p className="text-[0.88rem] text-[#ff9b8a]">{T.record.devuzOff}</p>
        )
      ) : null}
      <div className="flex flex-wrap items-center gap-3" role="group" aria-label={T.record.title}>
        <button type="button" className={st?.on ? cta : ghost} aria-pressed={st?.on === true} disabled={busy || st === null || Boolean(blocked)} onClick={() => void save(true)}>
          {T.record.on}
        </button>
        <button type="button" className={st?.on === false ? cta : ghost} aria-pressed={st?.on === false} disabled={busy || st === null} onClick={() => void save(false)}>
          {T.record.off}
        </button>
      </div>
      {st !== null ? <p className="text-[0.88rem] text-white/70">{st.on ? `${T.record.stateOn} ${T.record.where[st.target]?.name ?? ""}.` : T.record.stateOff}</p> : null}
      {msg ? <p className={`text-[0.9rem] ${msg.ok ? "text-green" : "text-[#ff9b8a]"}`}>{msg.text}</p> : null}
      <ul className="grid gap-1.5 text-[0.84rem] leading-relaxed text-white/55">
        {T.record.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </section>
  );
}

type RecRow = { id: string; operator: string | null; name: string; kind: "audio" | "text"; size: number | null; created_at: string; delete_after: string };
const DAY = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Moscow" });
const mb = (n: number | null) => (n ? `${(n / 1024 / 1024).toFixed(1)} МБ` : "");

/** «Записи разговоров в хранилище DevUz» во вкладке «Звонки»: послушать и скачать. Нет записей — блока нет. */
export function CabinetRecordings() {
  const [rows, setRows] = useState<RecRow[] | null>(null);
  const [days, setDays] = useState(30);
  const [playing, setPlaying] = useState<{ id: string; url: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    cabinetApi("GET", `/recordings?days=${days}`).then(
      (r) => setRows((r.recordings as RecRow[]) ?? []),
      () => setRows([]),
    );
  }, [days]);

  async function open(row: RecRow, play: boolean) {
    setErr(null);
    try {
      const r = await cabinetApi("GET", `/recordings/${row.id}`);
      const url = String(r.url);
      if (play) setPlaying({ id: row.id, url });
      else window.open(url, "_blank", "noopener");
    } catch (e) {
      setErr(failText(e));
    }
  }

  if (!rows || (!rows.length && days === 30)) return null;
  return (
    <section className={`${card} grid content-start gap-3`}>
      <h2 className={h2}>{T.recordings.title}</h2>
      {!rows.length ? <p className="text-white/60">{T.recordings.empty}</p> : null}
      <ul className="grid gap-2">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-2 rounded-xl border border-white/10 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[0.9rem]">
              <span className="min-w-0 break-all">
                {r.kind === "text" ? `${T.recordings.text}: ` : ""}
                {r.name}
              </span>
              <span className="text-[0.8rem] text-white/50">
                {when(r.created_at)}
                {r.operator ? ` · ${r.operator}` : ""} · {mb(r.size)} · {T.recordings.until(DAY.format(new Date(r.delete_after)))}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {r.kind === "audio" ? (
                <button type="button" className={ghost} onClick={() => void open(r, true)}>
                  {T.recordings.listen}
                </button>
              ) : null}
              <button type="button" className={ghost} onClick={() => void open(r, false)}>
                {T.recordings.download}
              </button>
            </div>
            {playing?.id === r.id ? <audio controls autoPlay src={playing.url} className="w-full" /> : null}
          </li>
        ))}
      </ul>
      {err ? <p className="text-[0.9rem] text-[#ff9b8a]">{err}</p> : null}
      {days === 30 ? (
        <button type="button" className={ghost} onClick={() => setDays(90)}>
          {T.recordings.more}
        </button>
      ) : null}
    </section>
  );
}
