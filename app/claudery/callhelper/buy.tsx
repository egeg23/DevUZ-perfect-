"use client";

import { useState } from "react";

import { CALLHELPER_PAGE } from "@/content/callhelper-page";
import { CALL_COUNTRIES, countryOf, taxLabel } from "@/lib/callhelper/countries";

import css from "../shop.module.css";

const B = CALLHELPER_PAGE.buy;
type ErrorKey = keyof typeof B.errors;
type Tariff = { key: string; name: string; rub: number; minutes: number };

const rubs = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;

/**
 * Покупка подписки CallHelper в магазине Claudery: тариф, места, срок, данные
 * компании, почта и пароль будущего кабинета → /api/callhelper/buy → СБП
 * Platega. Кабинет заводится, когда Platega подтвердила оплату.
 */
export function ShopBuy({ tariffs, months, offerHref, privacyHref, cabinetHref }: { tariffs: Tariff[]; months: readonly number[]; offerHref: string; privacyHref: string; cabinetHref: string }) {
  const [plan, setPlan] = useState(tariffs[0]?.key ?? "start");
  const [seats, setSeats] = useState(1);
  const [term, setTerm] = useState(months[0] ?? 1);
  const [country, setCountry] = useState("KZ");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const tariff = tariffs.find((t) => t.key === plan) ?? tariffs[0];
  const total = tariff ? tariff.rub * seats * term : 0;

  return (
    <form
      className={css.form}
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
              country,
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
      <fieldset className={css.plans}>
        <legend>{B.plan}</legend>
        {tariffs.map((t) => (
          <label key={t.key} className={plan === t.key ? css.planOn : css.plan}>
            <input type="radio" name="plan" value={t.key} checked={plan === t.key} onChange={() => setPlan(t.key)} />
            <b>«{t.name}»</b>
            <span>
              {rubs(t.rub)} {B.perSeat}, {t.minutes.toLocaleString("ru-RU")} {B.minutes}
            </span>
          </label>
        ))}
      </fieldset>
      <div className={css.fields}>
        <label>
          {B.seats}
          <input type="number" min={1} max={500} required value={seats} onChange={(e) => setSeats(Math.min(500, Math.max(1, Number.parseInt(e.target.value, 10) || 1)))} />
        </label>
        <label>
          {B.months}
          <select value={term} onChange={(e) => setTerm(Number(e.target.value))}>
            {months.map((m) => (
              <option key={m} value={m}>
                {m} {B.monthsShort}
              </option>
            ))}
          </select>
        </label>
        <label>
          {B.company}
          <input name="company" required maxLength={160} autoComplete="organization" />
        </label>
        <label>
          {B.country}
          <select value={country} onChange={(e) => setCountry(e.target.value)}>
            {CALL_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {taxLabel(country)}
          <input name="inn" required maxLength={24} />
        </label>
        <label>
          {B.name}
          <input name="name" maxLength={120} autoComplete="name" />
        </label>
        <label>
          {B.phone}
          <input name="phone" required type="tel" autoComplete="tel" />
        </label>
        <label>
          {B.email}
          <input name="login" required type="email" autoComplete="username" />
        </label>
        <label>
          {B.password}
          <input name="password" required type="password" minLength={8} autoComplete="new-password" />
        </label>
      </div>
      <p className={css.hint}>{B.passwordHint}</p>
      {countryOf(country)?.ai ? null : <p className={css.hint}>{CALLHELPER_PAGE.where.scriptOnly}</p>}
      <label className={css.consent}>
        <input type="checkbox" name="consent" />
        <span>
          {B.consent}: <a href={offerHref}>оферта</a>, <a href={privacyHref}>политика</a>
        </span>
      </label>
      <p className={css.total}>
        {B.total}: <b>{rubs(total)}</b>
      </p>
      <button type="submit" disabled={busy} className={css.buy}>
        {busy ? B.going : B.button}
      </button>
      <p className={css.hint}>
        {B.have} <a href={cabinetHref}>{B.enter}</a>
      </p>
      {error ? (
        <p role="alert" className={css.err}>
          {B.errors[error]}
        </p>
      ) : null}
    </form>
  );
}
