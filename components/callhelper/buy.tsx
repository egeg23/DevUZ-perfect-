"use client";

import Link from "next/link";
import { useState } from "react";

import { CALLHELPER_PAGE } from "@/content/callhelper-page";
import { company } from "@/content/company";

const B = CALLHELPER_PAGE.buy;
type ErrorKey = keyof typeof B.errors;
type Tariff = { key: string; name: string; rub: number; minutes: number };

const field = "w-full rounded-xl border border-line bg-ink/60 px-4 py-3 text-[0.95rem] text-white placeholder:text-white/40 focus:border-green/60 focus:outline-none";
const rubs = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;

/**
 * «Подключить тариф» без кабинета (владелец, 29.11.2026: «оплата
 * автоматически создавала им кабинет если до сих пор нет»): тариф, данные
 * компании, почта и пароль будущего кабинета → /api/callhelper/buy → СБП.
 * После оплаты кабинет заводится сам, возврат — в кабинет `?buy=<счёт>`.
 * Пока оплата выключена — строка «скоро» и ссылка в Telegram.
 */
export function CallHelperBuy({ on, tariffs, months, offerHref, privacyHref, cabinetHref }: { on: boolean; tariffs: Tariff[]; months: readonly number[]; offerHref: string; privacyHref: string; cabinetHref: string }) {
  const [plan, setPlan] = useState(tariffs[0]?.key ?? "start");
  const [seats, setSeats] = useState(1);
  const [term, setTerm] = useState(months[0] ?? 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const tariff = tariffs.find((t) => t.key === plan) ?? tariffs[0];
  const total = tariff ? tariff.rub * seats * term : 0;

  if (!on) {
    return (
      <p className="max-w-2xl text-[1rem] leading-relaxed text-white/75">
        {B.off}{" "}
        <a href={company.telegramUrl} className="text-green underline-offset-4 hover:underline">
          {B.write}
        </a>
      </p>
    );
  }

  return (
    <form
      className="grid max-w-3xl gap-5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const data = new FormData(event.currentTarget);
        setBusy(true);
        setError(null);
        try {
          const response = await fetch("/api/callhelper/buy", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              plan,
              operators: seats,
              months: term,
              company: data.get("company"),
              inn: data.get("inn"),
              name: data.get("name"),
              phone: data.get("phone"),
              login: data.get("login"),
              password: data.get("password"),
              consent: data.get("consent") === "on",
            }),
          });
          const json = (await response.json().catch(() => ({}))) as { error?: string; payment?: { url?: string } };
          const url = json.payment?.url ?? "";
          if (!response.ok || !/^https:\/\//.test(url)) throw new Error(json.error ?? "failed");
          window.location.assign(url);
        } catch (e) {
          const code = (e as Error).message;
          setError(code in B.errors ? (code as ErrorKey) : "failed");
          setBusy(false);
        }
      }}
    >
      <fieldset className="grid gap-3 md:grid-cols-2">
        <legend className="mb-2 text-[0.84rem] text-white/60">{B.plan}</legend>
        {tariffs.map((t) => (
          <label key={t.key} className={`cursor-pointer rounded-xl border p-4 ${plan === t.key ? "border-green/70 bg-green/10" : "border-line"}`}>
            <input type="radio" name="plan" value={t.key} className="sr-only" checked={plan === t.key} onChange={() => setPlan(t.key)} />
            <b className="text-white">«{t.name}»</b>
            <span className="mt-1 block text-[0.88rem] text-white/65">
              {rubs(t.rub)} {B.perSeat}, {t.minutes.toLocaleString("ru-RU")} {B.minutes}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-[0.84rem] text-white/60">
          {B.seats}
          <input className={field} type="number" min={1} max={500} required value={seats} onChange={(e) => setSeats(Math.min(500, Math.max(1, Number.parseInt(e.target.value, 10) || 1)))} />
        </label>
        <label className="grid gap-1.5 text-[0.84rem] text-white/60">
          {B.months}
          <select className={field} value={term} onChange={(e) => setTerm(Number(e.target.value))}>
            {months.map((m) => (
              <option key={m} value={m}>
                {m} {B.monthsShort}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <input className={field} name="company" required maxLength={160} placeholder={B.company} aria-label={B.company} autoComplete="organization" />
        <input className={field} name="inn" required inputMode="numeric" maxLength={12} placeholder={B.inn} aria-label={B.inn} />
        <input className={field} name="name" maxLength={120} placeholder={B.name} aria-label={B.name} autoComplete="name" />
        <input className={field} name="phone" required type="tel" placeholder={B.phone} aria-label={B.phone} autoComplete="tel" />
        <input className={field} name="login" required type="email" placeholder={B.email} aria-label={B.email} autoComplete="username" />
        <input className={field} name="password" required type="password" minLength={8} placeholder={B.password} aria-label={B.password} autoComplete="new-password" />
      </div>
      <p className="-mt-2 text-[0.8rem] text-white/50">{B.passwordHint}</p>
      <label className="flex items-start gap-3 text-[0.9rem] text-white/75">
        <input type="checkbox" name="consent" className="mt-1 h-4 w-4 accent-green" />
        <span>
          {B.consent}:{" "}
          <Link href={offerHref} className="text-green underline-offset-4 hover:underline">
            оферта
          </Link>
          ,{" "}
          <Link href={privacyHref} className="text-green underline-offset-4 hover:underline">
            политика
          </Link>
        </span>
      </label>
      <p className="text-[1.05rem] text-white">
        {B.total}: <b className="font-display text-[1.5rem]">{rubs(total)}</b>
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy} className="box-cta rounded-full px-6 py-3 text-[0.95rem] font-semibold text-ink disabled:opacity-60">
          {busy ? B.going : B.button}
        </button>
        <span className="text-[0.9rem] text-white/60">
          {B.have}{" "}
          <Link href={cabinetHref} className="text-green underline-offset-4 hover:underline">
            {B.enter}
          </Link>
        </span>
      </div>
      {error ? (
        <p role="alert" className="text-[0.9rem] text-[#ff9b8a]">
          {B.errors[error]}
        </p>
      ) : null}
    </form>
  );
}
