"use client";

import { useState } from "react";

import { CALLHELPER_PAGE } from "@/content/callhelper-page";
import type { PayMethod } from "@/lib/callhelper/billing";
import type { Party } from "@/lib/callhelper/party";

import css from "../shop.module.css";

const B = CALLHELPER_PAGE.buy;
type ErrorKey = keyof typeof B.errors;
type Tariff = { key: string; name: string; rub: number; minutes: number };

const rubs = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;

/**
 * Покупка подписки CallHelper в магазине Claudery: тариф, места, срок, имя,
 * почта и пароль будущего кабинета → /api/callhelper/buy → СБП или крипта
 * Platega. Кабинет заводится, когда Platega подтвердила оплату. Компания и ИП
 * платят через поддержку (владелец, 22.12.2026): им кнопка в Telegram с
 * готовым текстом заказа.
 */
export function ShopBuy({ tariffs, months, offerHref, privacyHref, cabinetHref, supportHref }: { tariffs: Tariff[]; months: readonly number[]; offerHref: string; privacyHref: string; cabinetHref: string; supportHref: string }) {
  const [plan, setPlan] = useState(tariffs[0]?.key ?? "start");
  const [seats, setSeats] = useState(1);
  const [term, setTerm] = useState(months[0] ?? 1);
  const [party, setParty] = useState<Party>("person");
  const [method, setMethod] = useState<PayMethod>("sbp");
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
              party,
              method,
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
        <legend>{B.party}</legend>
        {(["person", "company"] as const).map((k) => (
          <label key={k} className={party === k ? css.planOn : css.plan}>
            <input type="radio" name="party" value={k} checked={party === k} onChange={() => setParty(k)} />
            <b>{B[k]}</b>
            <span>{k === "person" ? B.personHint : B.companyHint}</span>
          </label>
        ))}
      </fieldset>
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
      </div>
      <p className={css.total}>
        {B.total}: <b>{rubs(total)}</b>
      </p>
      {party === "company" ? (
        <>
          <p className={css.hint}>{B.companyText}</p>
          <a className={css.buy} href={`${supportHref}?text=${encodeURIComponent(B.companyAsk(tariff?.name ?? "", seats, term))}`} target="_blank" rel="noopener">
            {B.companyButton}
          </a>
        </>
      ) : (
        <>
          <fieldset className={css.plans}>
            <legend>{B.method}</legend>
            {(["sbp", "crypto"] as const).map((k) => (
              <label key={k} className={method === k ? css.planOn : css.plan}>
                <input type="radio" name="method" value={k} checked={method === k} onChange={() => setMethod(k)} />
                <b>{B.methods[k].t}</b>
                <span>{B.methods[k].d}</span>
              </label>
            ))}
          </fieldset>
          <div className={css.fields}>
            <label>
              {B.name}
              <input name="name" required minLength={2} maxLength={120} autoComplete="name" />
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
          <label className={css.consent}>
            <input type="checkbox" name="consent" />
            <span>
              {B.consent}: <a href={offerHref}>оферта</a>, <a href={privacyHref}>политика</a>
            </span>
          </label>
          <button type="submit" disabled={busy} className={css.buy}>
            {busy ? B.going : B.button}
          </button>
        </>
      )}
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
