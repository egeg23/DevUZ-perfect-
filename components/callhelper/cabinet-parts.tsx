"use client";

import { useRef, useState } from "react";

import {
  cabinetApi,
  cabinetUpload,
  card,
  cta,
  day,
  errorKey,
  field,
  ghost,
  h2,
  mmss,
  rubs,
  when,
  type Account,
  type Billing,
  type Call,
  type ErrorKey,
  type Form,
  type Payment,
  type Script,
} from "@/components/callhelper/cabinet-kit";
import { CALL_COUNTRIES, taxLabel } from "@/lib/callhelper/countries";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";
import { CALLHELPER_EXPORT_COPY as X } from "@/content/callhelper-export";
import { company } from "@/content/company";
import { OUTCOME_WORDS } from "@/lib/callhelper/export";
import { IMPORT_ACCEPT, IMPORT_MAX_BYTES } from "@/lib/callhelper/script";

/** Части кабинета CallHelper: сценарии, звонки, оплата с историей. */

type Niche = { key: string; name: string; group: string; why: string };
type Mode = keyof typeof T.scripts.modes;
type PayState = { id: string; status: keyof typeof T.pay.status };

const EMPTY: Form = { product: "", goal: "", stages: "", objections: "", must: "", banned: "", mode: "auto", niche: "", company: "", site: "", about: "" };
const FIELDS = ["product", "goal", "stages", "objections", "must", "banned"] as const;

/** «Сценарии»: список, правка, готовые ниши и режимы. */
export function CabinetScripts({
  scripts,
  limit,
  niches,
  reload,
}: {
  scripts: Script[];
  limit: number;
  niches: { groups: Record<string, string>; templates: Niche[] };
  reload: () => Promise<void>;
}) {
  const [edit, setEdit] = useState<{ id: string | null; name: string; form: Form } | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [readCount, setReadCount] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<{ name: string; stages: number; objections: number; dropped: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /**
   * Сценарий из файла колл-центра: поля встают в форму, сохраняются только
   * по «Сохранить». Пустое в файле не стирает то, что уже вписано.
   */
  async function importFile(file: File) {
    if (!edit) return;
    setError(null);
    setImported(null);
    if (file.size > IMPORT_MAX_BYTES) {
      setError("too_big");
      return;
    }
    setImporting(true);
    try {
      const got = (await cabinetUpload("/scripts/import", file)) as { form?: Partial<Form>; found?: { stages: number; objections: number }; dropped?: string[] };
      const fresh = Object.fromEntries(Object.entries(got.form ?? {}).filter(([k, v]) => (FIELDS as readonly string[]).includes(k) && typeof v === "string" && v.trim())) as Partial<Form>;
      const title = file.name.replace(/\.[a-z0-9]{1,5}$/i, "").slice(0, 120);
      setEdit((cur) => (cur ? { ...cur, name: cur.name || title, form: { ...cur.form, ...fresh } } : cur));
      setImported({ name: file.name, stages: got.found?.stages ?? 0, objections: got.found?.objections ?? 0, dropped: got.dropped ?? [] });
    } catch (e) {
      setError(errorKey((e as Error).message));
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  /** Прочитать сайт компании: факты встают в поле «О компании», сохраняются вместе со сценарием. */
  async function readSite() {
    if (!edit) return;
    setReading(true);
    setError(null);
    setReadCount(null);
    try {
      const got = (await cabinetApi("POST", "/scripts/site", { url: edit.form.site ?? "" })) as { site?: string; about?: string[] };
      const about = got.about ?? [];
      setEdit((cur) => (cur ? { ...cur, form: { ...cur.form, site: got.site || cur.form.site, about: about.join("\n") } } : cur));
      setReadCount(about.length);
    } catch (e) {
      setError(errorKey((e as Error).message));
    } finally {
      setReading(false);
    }
  }

  async function act(run: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await run();
      await reload();
      setEdit(null);
    } catch (e) {
      setError(errorKey((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  return (
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={h2}>{T.scripts.title}</h2>
          {!edit && scripts.length < limit ? (
            <button type="button" className={ghost} onClick={() => { setReadCount(null); setImported(null); setEdit({ id: null, name: "", form: EMPTY }); }}>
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
              void act(() => cabinetApi("PUT", edit.id ? `/scripts/${edit.id}` : "/scripts", { name: edit.name, form: edit.form }));
            }}
          >
            <input className={field} required minLength={2} maxLength={120} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder={T.scripts.name} aria-label={T.scripts.name} />
            <div className="grid gap-1.5 text-[0.84rem] text-white/60">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={ghost} disabled={busy || importing} onClick={() => fileRef.current?.click()}>
                  {importing ? T.scripts.fileLoading : T.scripts.fileLoad}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept={IMPORT_ACCEPT}
                  className="hidden"
                  aria-label={T.scripts.fileLoad}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void importFile(file);
                  }}
                />
              </div>
              <span className="text-[0.82rem] text-white/50">{T.scripts.fileHint}</span>
              {imported ? (
                <div role="status" className="grid gap-1 text-[0.82rem]">
                  <span className="text-green">{T.scripts.fileRead(imported.name, imported.stages, imported.objections)}</span>
                  {imported.dropped.length ? (
                    <>
                      <span className="text-gold">{T.scripts.fileDropped}</span>
                      <ul className="list-disc pl-5 text-white/60">
                        {imported.dropped.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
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
                    const got = (await cabinetApi("GET", `/templates/${edit.form.niche}`)) as { form?: Form; template?: { name: string } };
                    if (got.form) setEdit({ ...edit, name: edit.name || got.template?.name || "Мой сценарий", form: { ...got.form, mode: edit.form.mode, company: edit.form.company, site: edit.form.site, about: edit.form.about } });
                  } catch {
                    setError("failed");
                  }
                }}
              >
                {T.scripts.takeNiche}
              </button>
            ) : null}
            {edit.form.mode === "ours" ? <p className="text-[0.84rem] text-white/55">{T.scripts.oursNote}</p> : null}
            <div className="grid gap-1.5 text-[0.84rem] text-white/60">
              <label htmlFor="ch-site">{T.scripts.site}</label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="ch-site"
                  className={`${field} min-w-0 flex-1`}
                  type="url"
                  inputMode="url"
                  maxLength={200}
                  value={edit.form.site ?? ""}
                  placeholder={T.scripts.sitePlaceholder}
                  onChange={(e) => setEdit({ ...edit, form: { ...edit.form, site: e.target.value } })}
                />
                <button type="button" className={ghost} disabled={busy || reading || !(edit.form.site ?? "").trim()} onClick={() => void readSite()}>
                  {reading ? T.scripts.siteReading : T.scripts.siteRead}
                </button>
              </div>
            </div>
            <label className="grid gap-1.5 text-[0.84rem] text-white/60">
              {T.scripts.about}
              <span className="text-[0.82rem] text-white/50">{T.scripts.aboutHint}</span>
              <textarea
                className={`${field} min-h-[7rem] text-[0.88rem]`}
                rows={6}
                value={edit.form.about ?? ""}
                onChange={(e) => setEdit({ ...edit, form: { ...edit.form, about: e.target.value } })}
              />
              {readCount !== null ? (
                <span role="status" className="text-[0.82rem] text-green">
                  {T.scripts.aboutRead(readCount)}
                </span>
              ) : null}
            </label>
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
                    const example = (await cabinetApi("GET", "/scripts/example")) as { form?: Form };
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
                  <button type="button" className={ghost} onClick={() => { setImported(null); setEdit({ id: s.id, name: s.name, form: { ...EMPTY, ...s.form } }); }}>
                    {T.scripts.edit}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={ghost}
                    onClick={() => {
                      if (window.confirm(T.scripts.removeAsk)) void act(() => cabinetApi("DELETE", `/scripts/${s.id}`));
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
  );
}

/** «Звонки»: последние звонки с итогом. */
export function CabinetCalls({ calls }: { calls: Call[] }) {
  return (
      <section>
        <h2 className={h2}>{T.calls.title}</h2>
        {!calls.length ? (
          <p className="mt-4 text-[0.95rem] text-white/65">{T.calls.empty}</p>
        ) : (
          <>
            <ul className="mt-4 grid gap-2.5">
              {calls.map((c) => {
                const s = c.summary;
                const flags = s ? [...(s.recordNotice ? [] : [T.calls.noNotice]), ...(s.banned.length ? [`${T.calls.banned}: ${s.banned.join(", ")}`] : [])] : [];
                return (
                  <li key={c.id} className={`${card} grid gap-1.5 text-[0.9rem] text-white/75 md:grid-cols-[9rem_1fr_5rem] md:items-start`}>
                    <span className="text-white/55">{when(c.started_at)}</span>
                    <span>
                      <b className="text-white">{c.operator || "без имени"}</b>
                      {c.external_id ? (
                        <span className="ml-2 font-mono text-[0.8rem] text-white/55">
                          {X.externalId}: {c.external_id}
                        </span>
                      ) : null}
                      {c.summary_locked ? <span className="mt-1 block text-white/55">{T.calls.locked}</span> : null}
                      {s ? (
                        <>
                          <span className="mt-1 block">
                            {T.calls.stages}: {s.stagesDone} из {s.stages.length}
                            {s.objections.length ? ` · ${T.calls.objections}: ${s.objections.join(", ")}` : ""}
                            {s.outcome ? ` · ${X.outcome}: ${OUTCOME_WORDS[s.outcome]}` : ""}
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
  );
}

/** «Оплата»: тариф, места и срок, история оплат. */
export function CabinetBilling({
  billing,
  payments,
  pay,
  onPay,
  busy,
  account,
  reload,
}: {
  billing: Billing;
  payments: Payment[];
  pay: PayState | null;
  onPay: (c: { plan: string; operators: number; months: number } | { kind: "pack"; pack: string }) => void;
  busy: boolean;
  account?: Account | null;
  reload?: () => void;
}) {
  const [pick, setPick] = useState<{ plan: string; operators: number; months: number } | null>(null);
  const chosen = pick ?? { plan: billing.plan === "work" ? "work" : "start", operators: Math.max(1, billing.operators), months: 1 };
  return (
    <div className="grid gap-6">
      <PaySection billing={billing} pick={pick} setPick={setPick} pay={pay} busy={busy} onPay={onPay} />
      {billing.on && billing.packs?.length ? <PackSection billing={billing} busy={busy} onPay={onPay} /> : null}
      {billing.on && billing.invoice ? <InvoiceSection billing={billing} chosen={chosen} account={account ?? null} reload={reload} /> : null}
      <section className={card}>
        <h2 className={h2}>{T.history.title}</h2>
        {payments.length ? (
          <ul className="mt-4 grid gap-2">
            {payments.map((p) => (
              <li key={p.id} className="grid gap-1 border-b border-line pb-2 text-[0.9rem] text-white/80 last:border-0 sm:grid-cols-[8rem_1fr_7rem_7rem] sm:items-center">
                <span className="text-white/55">{day(p.created_at)}</span>
                <span>
                  {p.pack_minutes ? (
                    T.packs.history(p.pack_minutes.toLocaleString("ru-RU"))
                  ) : (
                    <>
                      «{(T.access.plan as Record<string, string>)[p.plan] ?? p.plan}», {p.operators} мест, {p.months} мес.
                      {p.paid_until && p.status === "paid" ? <span className="text-white/55"> · {T.history.until} {day(p.paid_until)}</span> : null}
                    </>
                  )}
                  {p.invoice_url ? (
                    <span className="block text-[0.84rem]">
                      <a href={p.invoice_url} target="_blank" rel="noopener" className="text-green underline-offset-4 hover:underline">
                        {T.history.invoice(p.invoice_number ?? "")}
                      </a>
                      {p.act_url ? (
                        <>
                          {" · "}
                          <a href={p.act_url} target="_blank" rel="noopener" className="text-green underline-offset-4 hover:underline">
                            {T.history.act}
                          </a>
                        </>
                      ) : null}
                    </span>
                  ) : null}
                </span>
                <b className="text-white sm:text-right">{rubs(p.amount_rub)}</b>
                <span className={`sm:text-right ${p.status === "paid" ? "text-green" : p.status === "failed" ? "text-[#ff9b8a]" : "text-white/60"}`}>
                  {(T.history.status as Record<string, string>)[p.status] ?? p.status}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[0.95rem] text-white/60">{T.history.empty}</p>
        )}
      </section>
    </div>
  );
}

/**
 * «Оплатить по счёту (для юрлиц)»: реквизиты компании и что оплатить (тариф
 * из формы выше или пакет минут) → счёт с номером, открывается в новой
 * вкладке для печати. Оплату отмечает владелец, когда деньги пришли.
 */
function InvoiceSection({ billing, chosen, account, reload }: { billing: Billing; chosen: { plan: string; operators: number; months: number }; account: Account | null; reload?: () => void }) {
  const [what, setWhat] = useState("tariff");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [made, setMade] = useState<{ number: string; url: string } | null>(null);
  const [country, setCountry] = useState(account?.country ?? "RU");
  const ru = country === "RU";
  const tariff = billing.tariffs.find((t) => t.key === chosen.plan) ?? billing.tariffs[0];
  const packs = billing.packs_allowed ? (billing.packs ?? []) : [];
  const I = T.invoice;
  return (
    <section id="invoice" className={card}>
      <h2 className={h2}>{I.title}</h2>
      <p className="mt-2 text-[0.92rem] leading-relaxed text-white/65">{I.lead}</p>
      <form
        className="mt-4 grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const buyer = Object.fromEntries(["company", "country", "inn", "kpp", "address", "account", "bank", "bik", "email"].map((k) => [k, String(data.get(k) ?? "")]));
          const order = what === "tariff" ? { ...chosen, expected_rub: tariff.rub * chosen.operators * chosen.months } : { kind: "pack", pack: what };
          // Вкладку открываем в самом нажатии: после ответа сервера браузер её заблокирует.
          const tab = window.open("", "_blank");
          setBusy(true);
          setError(null);
          try {
            const r = (await cabinetApi("POST", "/billing", { method: "invoice", buyer, ...order })) as { payment?: { number?: string; invoice_url?: string } };
            const url = r.payment?.invoice_url ?? "";
            if (!url.startsWith("/ru/callhelper/invoice/")) throw new Error("pay_failed");
            setMade({ number: r.payment?.number ?? "", url });
            if (tab) tab.location.href = url;
            reload?.();
          } catch (e) {
            tab?.close();
            setError(errorKey((e as Error).message));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="grid gap-1.5 text-[0.84rem] text-white/60">
          {I.what}
          <select className={field} value={what} onChange={(e) => setWhat(e.target.value)}>
            {tariff ? <option value="tariff">{I.tariff(tariff.name, chosen.operators, chosen.months, rubs(tariff.rub * chosen.operators * chosen.months))}</option> : null}
            {packs.map((p) => (
              <option key={p.key} value={p.key}>
                {I.pack(p.minutes.toLocaleString("ru-RU"), rubs(p.rub))}
              </option>
            ))}
          </select>
          {what === "tariff" ? <span className="text-[0.8rem] text-white/45">{I.tariffHint}</span> : null}
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-[0.84rem] text-white/60 sm:col-span-2">
            {I.company}
            <input className={field} name="company" required minLength={2} maxLength={200} defaultValue={account?.company ?? ""} autoComplete="organization" />
          </label>
          <label className="grid gap-1.5 text-[0.84rem] text-white/60">
            {I.country}
            <select className={field} name="country" value={country} onChange={(e) => setCountry(e.target.value)}>
              {CALL_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-[0.84rem] text-white/60">
            {taxLabel(country)}
            <input className={field} name="inn" required maxLength={24} defaultValue={account?.inn ?? ""} />
          </label>
          {ru ? (
            <label className="grid gap-1.5 text-[0.84rem] text-white/60">
              {I.kpp}
              <input className={field} name="kpp" inputMode="numeric" pattern="\d{9}" maxLength={9} />
            </label>
          ) : null}
          <label className="grid gap-1.5 text-[0.84rem] text-white/60 sm:col-span-2">
            {I.address}
            <input className={field} name="address" required minLength={5} maxLength={300} autoComplete="street-address" />
          </label>
          <label className="grid gap-1.5 text-[0.84rem] text-white/60">
            {ru ? I.account : I.accountAbroad}
            <input className={field} name="account" maxLength={40} />
          </label>
          <label className="grid gap-1.5 text-[0.84rem] text-white/60">
            {ru ? I.bik : I.bikAbroad}
            <input className={field} name="bik" maxLength={12} />
          </label>
          <label className="grid gap-1.5 text-[0.84rem] text-white/60">
            {I.bank}
            <input className={field} name="bank" maxLength={200} />
          </label>
          <label className="grid gap-1.5 text-[0.84rem] text-white/60">
            {I.email}
            <input className={field} name="email" type="email" maxLength={120} defaultValue={account?.login?.includes("@") ? account.login : ""} />
          </label>
        </div>
        {error ? (
          <p role="alert" className="text-[0.9rem] text-[#ff9b8a]">
            {T.errors[error]}
          </p>
        ) : null}
        {made ? (
          <p role="status" className="text-[0.92rem] text-green">
            {I.made(made.number)}{" "}
            <a href={made.url} target="_blank" rel="noopener" className="underline underline-offset-4">
              {I.open}
            </a>
          </p>
        ) : null}
        <div>
          <button type="submit" disabled={busy} className={ghost}>
            {busy ? I.going : I.button}
          </button>
        </div>
      </form>
    </section>
  );
}

/** «Пакеты минут»: докупить минуты до конца месяца, когда кончились минуты тарифа. */
function PackSection({ billing, busy, onPay }: { billing: Billing; busy: boolean; onPay: (c: { kind: "pack"; pack: string }) => void }) {
  return (
    <section id="packs" className={card}>
      <h2 className={h2}>{T.packs.title}</h2>
      <p className="mt-2 text-[0.92rem] leading-relaxed text-white/65">{T.packs.lead}</p>
      {billing.packs_allowed ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {(billing.packs ?? []).map((p) => (
            <div key={p.key} className="grid gap-2 rounded-xl border border-line p-4">
              <b className="font-display text-[1.3rem] text-white">
                {p.minutes.toLocaleString("ru-RU")} <span className="text-[0.9rem] font-semibold text-white/60">{T.packs.minutes}</span>
              </b>
              <span className="text-[0.95rem] text-white/80">{rubs(p.rub)}</span>
              <button type="button" disabled={busy} className={cta} onClick={() => onPay({ kind: "pack", pack: p.key })}>
                {busy ? T.pay.going : T.packs.button}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-[0.92rem] text-white/60">{T.packs.needTariff}</p>
      )}
    </section>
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
  onPay: (choice: { plan: string; operators: number; months: number; expected_rub: number }) => void;
}) {
  const chosen = pick ?? { plan: billing.plan === "work" ? "work" : "start", operators: Math.max(1, billing.operators), months: 1 };
  const tariff = billing.tariffs.find((t) => t.key === chosen.plan) ?? billing.tariffs[0];
  const total = tariff ? tariff.rub * chosen.operators * chosen.months : 0;
  const stillPaid = billing.paid_until && Date.parse(billing.paid_until) > Date.now();
  return (
    <section className={card}>
      <h2 className={h2}>{T.pay.title}</h2>
      {billing.box && billing.box !== "none" ? (
        <p role="status" className={`mt-3 text-sm ${billing.box === "eligible" ? "text-green" : "text-gold"}`}>
          {T.pay.box[billing.box]}
        </p>
      ) : null}
      {pay ? (
        <p role="status" className={`mt-3 text-[0.95rem] ${pay.status === "paid" ? "text-green" : pay.status === "failed" ? "text-[#ff9b8a]" : "text-white/75"}`}>
          {T.pay.status[pay.status]}
        </p>
      ) : null}
      {billing.plan === "wow" ? (
        <p className="mt-3 text-[0.95rem] leading-relaxed text-white/70">
          {T.pay.wow}{" "}
          <a href={company.telegramUrl} className="text-green underline-offset-4 hover:underline">
            {T.pay.write}
          </a>
        </p>
      ) : !billing.on ? (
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
            onPay({ ...chosen, expected_rub: total });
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
            {T.pay.noOver} {T.pay.note}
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
