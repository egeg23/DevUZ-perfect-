"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { CALLHELPER_PAGE } from "@/content/callhelper-page";
import type { Party } from "@/lib/callhelper/party";
import { goal } from "@/lib/visit/goal";

const S = CALLHELPER_PAGE.signup;
type ErrorKey = keyof typeof S.errors;

const field = "w-full rounded-xl border border-line bg-ink/60 px-4 py-3 text-[0.95rem] text-white placeholder:text-white/40 focus:border-green/60 focus:outline-none";
const cta = "box-cta inline-flex w-fit items-center rounded-full px-6 py-3 text-[0.95rem] font-semibold text-ink disabled:opacity-60";

async function send(url: string, body: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new Error(String(json.error ?? "failed"));
  return json;
}

const errorOf = (e: unknown): ErrorKey => ((e as Error).message in S.errors ? ((e as Error).message as ErrorKey) : "failed");

/**
 * Регистрация колл-центра на странице CallHelper (lib/callhelper/signup.ts):
 * физлицо или компания → бот студии: номер кнопкой и код → код и пароль здесь →
 * кабинет открыт, ключ для расширения показан один раз. Вкладка закрылась:
 * бот даёт ссылку `?code=<токен>`, она открывает сразу шаг с кодом.
 */
export function CallHelperSignup({ offerHref, privacyHref, cabinetHref, extensionHref }: { offerHref: string; privacyHref: string; cabinetHref: string; extensionHref: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [party, setParty] = useState<Party>("person");
  const [step, setStep] = useState<{ token: string; bot: string | null } | null>(null);
  const [done, setDone] = useState<{ key: string; login: string; entered: boolean } | null>(null);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("code");
    if (token && /^[a-z0-9]{24}$/.test(token)) setStep({ token, bot: null });
  }, []);

  async function run(event: React.FormEvent<HTMLFormElement>, work: (data: FormData) => Promise<void>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work(new FormData(event.currentTarget));
    } catch (e) {
      setError(errorOf(e));
    } finally {
      setBusy(false);
    }
  }

  const trouble = error ? (
    <p role="alert" className="text-[0.9rem] text-[#ff9b8a]">
      {S.errors[error]}
    </p>
  ) : null;

  if (done) {
    return (
      <div role="status" className="grid content-start gap-4">
        <h3 className="font-display text-[1.2rem] font-bold text-white">{S.doneTitle}</h3>
        <p className="text-[0.95rem] leading-relaxed text-white/80">
          {S.doneLogin} <b className="whitespace-nowrap text-white">{done.login}</b>
        </p>
        <div className="grid gap-2 rounded-xl border border-gold/40 bg-gold/10 p-4">
          <p className="text-[0.86rem] text-white/75">{S.doneKey}</p>
          <code className="break-all font-mono text-[0.9rem] text-white">{done.key}</code>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href={extensionHref} className={cta}>
            {S.doneExtension}
          </Link>
          <a href={cabinetHref} className="inline-flex items-center rounded-full border border-white/20 px-6 py-3 text-[0.95rem] font-semibold text-white hover:border-white/50">
            {S.doneCabinet}
          </a>
        </div>
      </div>
    );
  }

  if (step) {
    return (
      <form
        className="grid content-start gap-3"
        onSubmit={(event) =>
          run(event, async (data) => {
            const r = await send("/api/callhelper/signup/code", { token: step.token, code: data.get("code"), password: data.get("password") });
            goal("lead_form");
            setDone({ key: String(r.key ?? ""), login: String(r.login ?? ""), entered: r.entered === true });
          })
        }
      >
        {step.bot ? (
          <>
            <p className="text-[1rem] leading-relaxed text-white/85">{S.next}</p>
            <a href={step.bot} target="_blank" rel="noopener" className={cta}>
              {S.open}
            </a>
          </>
        ) : null}
        <label className="mt-2 grid gap-1.5 text-[0.86rem] text-white/70">
          {S.code}
          <input className={`${field} font-mono tracking-[0.3em]`} name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="000000" />
        </label>
        <label className="grid gap-1.5 text-[0.86rem] text-white/70">
          {S.password}
          <input className={field} name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" />
          <span className="text-[0.8rem] text-white/50">{S.passwordHint}</span>
        </label>
        <button type="submit" disabled={busy} className={`${cta} mt-1`}>
          {busy ? S.sending : S.confirm}
        </button>
        {trouble}
      </form>
    );
  }

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) =>
        run(event, async (data) => {
          const r = await send("/api/callhelper/signup", {
            party,
            company: data.get("company"),
            inn: data.get("inn"),
            name: data.get("name"),
            consent: data.get("consent") === "on",
            website: data.get("website"),
          });
          if (typeof r.token !== "string" || typeof r.bot !== "string") throw new Error("failed");
          setStep({ token: r.token, bot: r.bot });
        })
      }
    >
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">{S.party}</legend>
        {(["person", "company"] as const).map((k) => (
          <label key={k} className={`cursor-pointer rounded-xl border px-4 py-3 text-center text-[0.95rem] font-semibold focus-within:border-green ${party === k ? "border-green/70 bg-green/10 text-white" : "border-line text-white/70 hover:text-white"}`}>
            <input type="radio" name="party" value={k} checked={party === k} onChange={() => setParty(k)} className="sr-only" />
            {S[k]}
          </label>
        ))}
      </fieldset>
      {party === "company" ? (
        <>
          <input className={field} name="company" required minLength={2} maxLength={160} placeholder={S.companyName} aria-label={S.companyName} autoComplete="organization" />
          <div>
            <input className={field} name="inn" required maxLength={24} placeholder={S.inn} aria-label={S.inn} />
            <p className="mt-1.5 text-[0.8rem] text-white/50">{S.innHint}</p>
          </div>
        </>
      ) : null}
      <input className={field} name="name" required={party === "person"} minLength={2} maxLength={80} placeholder={S.name} aria-label={S.name} autoComplete="name" />
      {/* Ловушка для ботов: человек это поле не видит. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 opacity-0" />
      <label className="flex items-start gap-3 text-[0.86rem] leading-snug text-white/75">
        <input type="checkbox" name="consent" required className="mt-0.5 h-4 w-4 flex-none accent-[#22f0a0]" />
        <span>
          {S.consent}.{" "}
          <Link href={offerHref} target="_blank" className="text-green underline-offset-4 hover:underline">
            Оферта
          </Link>
          ,{" "}
          <Link href={privacyHref} target="_blank" className="text-green underline-offset-4 hover:underline">
            политика конфиденциальности
          </Link>
        </span>
      </label>
      <button type="submit" disabled={busy} className={`${cta} mt-1`}>
        {busy ? S.sending : S.button}
      </button>
      {trouble}
      <p className="text-[0.82rem] leading-relaxed text-white/55">
        {S.where}{" "}
        <a href="#countries" className="text-green underline-offset-4 hover:underline">
          {S.whereMore}
        </a>
      </p>
    </form>
  );
}
