"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import {
  ApiError,
  cabinetApi,
  card,
  cta,
  errorKey,
  field,
  ghost,
  h2,
  label,
  returnFromUrl,
  type Account,
  type Billing,
  type Call,
  type ErrorKey,
  type Me,
  type Payment,
  type Script,
  type StatsReply,
} from "@/components/callhelper/cabinet-kit";
import { isDemo, isDemoLogin, setDemo } from "@/components/callhelper/cabinet-demo";
import { UPGRADE_EVENT } from "@/components/callhelper/cabinet-locked";
import { CabinetOverview } from "@/components/callhelper/cabinet-overview";
import { CabinetBilling, CabinetCalls, CabinetScripts } from "@/components/callhelper/cabinet-parts";
import { CabinetOperators } from "@/components/callhelper/cabinet-operators";
import { CabinetFindings } from "@/components/callhelper/cabinet-findings";
import { CabinetTeam } from "@/components/callhelper/cabinet-team";
import { CabinetUsers } from "@/components/callhelper/cabinet-users";
import { ROLE_NAMES, canEditScripts, canManageOperators, isOwner, tabsFor } from "@/lib/callhelper/roles";
import { CabinetCrm, CabinetExport, CabinetRecording, CabinetRecordings } from "@/components/callhelper/cabinet-export";
import { taxLabel } from "@/lib/callhelper/countries";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";
import { CALLHELPER_DPA_LINK, dpaHref } from "@/content/callhelper-dpa";
import { CALLHELPER_EXT_STORE } from "@/content/callhelper-extension";
import { company } from "@/content/company";

/**
 * Личный кабинет колл-центра DevUz CallHelper (владелец, 29.11.2026: «вся
 * статистика по звонкам для руководителя, главные ошибки по сотрудникам и
 * тд. Баланс, оставшиеся минуты, ну короче, максимал но красиво и понятно»).
 *
 * Вход — почтой и паролем руководителя, пока их нет — ключом колл-центра
 * (/api/callhelper/login). Дальше ходит в тот же API v1 с кукой сессии:
 * ключ в памяти браузера не лежит.
 * Вкладки: обзор, сотрудники, звонки, сценарии, оплата, настройки.
 */

type Tab = keyof typeof T.tabs;
type Niche = { key: string; name: string; group: string; why: string };
type PayState = { id: string; status: keyof typeof T.pay.status };

export function CallHelperCabinet({ productHref, extensionHref }: { productHref: string; extensionHref: string }) {
  const [me, setMe] = useState<Me | null>(null);
  const [checked, setChecked] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState<StatsReply | null>(null);
  const [scripts, setScripts] = useState<Script[]>([]);
  const [calls, setCalls] = useState<Call[]>([]);
  const [niches, setNiches] = useState<{ groups: Record<string, string>; templates: Niche[] }>({ groups: {}, templates: [] });
  const [billing, setBilling] = useState<Billing | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [account, setAccount] = useState<Account | null>(null);
  const [pay, setPay] = useState<PayState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const go = () => {
      setTab("billing");
      window.scrollTo({ top: 0 });
    };
    window.addEventListener(UPGRADE_EVENT, go);
    return () => window.removeEventListener(UPGRADE_EVENT, go);
  }, []);
  // Возврат после «Подключить диск» (Google или Яндекс): сразу в «Настройки», к записи разговоров.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("storage")) setTab("settings");
  }, []);
  const [busy, setBusy] = useState(false);

  const signedOut = useCallback(() => {
    setMe(null);
    setStats(null);
    setChecked(true);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const m = (await cabinetApi("GET", "/me")) as unknown as Me;
      setMe(m);
      // Права входа: вкладки, которых роли не видно, и запросы к ним не делаем (сервер всё равно ответит 403).
      if (!tabsFor(m.role).includes(tab)) setTab("overview");
      const [s, c, a] = await Promise.all([cabinetApi("GET", "/scripts"), cabinetApi("GET", "/calls?limit=100"), cabinetApi("GET", "/account").catch(() => null)]);
      setScripts((s.scripts as Script[]) ?? []);
      setCalls((c.calls as Call[]) ?? []);
      setAccount((a?.account as Account) ?? null);
      // Второстепенное — отдельно: отказ не мешает остальному.
      cabinetApi("GET", "/templates").then((n) => setNiches({ groups: (n.groups as Record<string, string>) ?? {}, templates: (n.templates as Niche[]) ?? [] }), () => undefined);
      if (isOwner(m.role)) {
        cabinetApi("GET", "/billing").then((b) => setBilling(b as unknown as Billing), () => setBilling(null));
        cabinetApi("GET", "/payments").then((p) => setPayments((p.payments as Payment[]) ?? []), () => setPayments([]));
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) signedOut();
    } finally {
      setChecked(true);
    }
    // Вкладка — только для проверки прав при входе.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedOut]);

  const loadStats = useCallback(async (d: number) => {
    try {
      setStats((await cabinetApi("GET", `/stats?days=${d}`)) as unknown as StatsReply);
    } catch {
      setStats(null);
    }
  }, []);

  // Открыли кабинет: вернулись с покупки без кабинета, иначе — есть ли сессия.
  useEffect(() => {
    const buy = returnFromUrl("buy");
    if (!buy) {
      void loadAll();
      return;
    }
    let stop = false;
    let tries = 0;
    const ask = async () => {
      try {
        const r = (await cabinetApi("GET", `/api/callhelper/buy/${buy}`)) as { payment?: { status: string; signed_in: boolean } };
        if (stop) return;
        const status = r.payment?.status ?? "pending";
        if (status === "paid") {
          setNotice(r.payment?.signed_in ? `${T.bought.paid} ${T.bought.firstKey}` : T.bought.paidLogin);
          void loadAll();
          return;
        }
        if (status === "failed") {
          setNotice(T.bought.failed);
          void loadAll();
          return;
        }
        setNotice(T.bought.pending);
        if (++tries < 36) setTimeout(ask, 5000);
      } catch {
        if (!stop) void loadAll();
      }
    };
    void ask();
    return () => {
      stop = true;
    };
  }, [loadAll]);

  useEffect(() => {
    if (me) void loadStats(days);
  }, [me, days, loadStats]);

  // Вернулись с оплаты из кабинета: спрашиваем счёт, пока банк не ответил (до 3 минут).
  useEffect(() => {
    const id = returnFromUrl("pay");
    if (!me || !id) return;
    let stop = false;
    let tries = 0;
    const ask = async () => {
      try {
        const r = (await cabinetApi("GET", `/billing/${id}`)) as { payment?: { status: PayState["status"] } };
        const status = r.payment?.status ?? "pending";
        if (stop) return;
        setPay({ id, status });
        setTab("billing");
        if (status === "paid") void loadAll();
        if (status === "pending" && ++tries < 36) setTimeout(ask, 5000);
      } catch {
        if (!stop) setPay(null);
      }
    };
    void ask();
    return () => {
      stop = true;
    };
    // Только при первом входе: me меняется после каждой загрузки.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!me]);

  async function exit() {
    await cabinetApi("DELETE", "/api/callhelper/login").catch(() => undefined);
    signedOut();
  }

  async function startPay(choice: { plan: string; operators: number; months: number } | { kind: "pack"; pack: string }) {
    setBusy(true);
    try {
      const r = (await cabinetApi("POST", "/billing", choice)) as { payment?: { url?: string } };
      const url = r.payment?.url ?? "";
      if (!/^https:\/\//.test(url)) throw new Error("pay_failed");
      window.location.assign(url);
    } catch (e) {
      setNotice(T.errors[errorKey((e as Error).message)]);
      setBusy(false);
    }
  }

  if (!checked) return <p className="text-white/60">…</p>;
  if (!me) return <LoginForm productHref={productHref} notice={notice} onDone={loadAll} />;

  const locked = me.via === "key" && !me.login;
  const tabs = tabsFor(me.role);

  return (
    <div className="grid min-w-0 gap-6 [&>*]:min-w-0">
      <header className={`${card} flex flex-wrap items-center justify-between gap-4`}>
        <div className="flex items-center gap-4">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-green/15 font-display text-[1.3rem] font-extrabold text-green">{me.org.name.slice(0, 1).toUpperCase()}</span>
          <div>
            <h2 className={h2}>{me.org.name}</h2>
            <p className="text-[0.88rem] text-white/60">
              «{T.access.plan[me.org.plan] ?? me.org.plan}» · {me.user ? `${me.user.name}, ${ROLE_NAMES[me.role ?? "owner"]}` : (me.login ?? T.key)}
            </p>
          </div>
        </div>
        <button type="button" onClick={() => void exit()} className={ghost}>
          {T.exit}
        </button>
      </header>

      {isDemo() ? (
        <p role="note" className="rounded-2xl border border-gold/40 bg-gold/10 p-4 text-[0.95rem] text-white">
          {T.demo}
        </p>
      ) : null}

      {notice ? (
        <p role="status" className="rounded-2xl border border-green/40 bg-green/10 p-4 text-[0.95rem] text-white">
          {notice}
        </p>
      ) : null}

      {locked ? <SetPassword onDone={loadAll} /> : null}

      {me.must_change_password ? (
        <p role="note" className="rounded-2xl border border-gold/40 bg-gold/10 p-4 text-[0.95rem] text-white">
          {T.settings.tempNotice}
        </p>
      ) : null}

      <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1" aria-label={T.title}>
        {(Object.keys(T.tabs) as Tab[]).filter((t) => tabs.includes(t)).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            aria-current={tab === t ? "page" : undefined}
            className={`shrink-0 rounded-full px-4 py-2 text-[0.9rem] font-semibold ${tab === t ? "bg-green text-ink" : "border border-line text-white/75 hover:text-white"}`}
          >
            {T.tabs[t]}
          </button>
        ))}
      </nav>

      {tab === "overview" ? stats ? <CabinetOverview data={stats} days={days} setDays={setDays} onTeam={() => { setTab("team"); window.scrollTo({ top: 0 }); }} /> : <p className="text-white/60">…</p> : null}
      {tab === "team" ? (
        <div className="grid min-w-0 gap-6 [&>*]:min-w-0">
          {canManageOperators(me.role) ? <CabinetOperators /> : null}
          {stats ? <CabinetTeam data={stats} /> : <p className="text-white/60">…</p>}
        </div>
      ) : null}
      {tab === "findings" ? <CabinetFindings scripts={scripts} reload={loadAll} readOnly={!canEditScripts(me.role)} /> : null}
      {tab === "calls" ? (
        <div className="grid min-w-0 gap-6 [&>*]:min-w-0">
          <CabinetExport trial={me.org.plan === "trial"} />
          <CabinetRecordings />
          <CabinetCalls calls={calls} />
        </div>
      ) : null}
      {tab === "scripts" && canEditScripts(me.role) ? <CabinetScripts scripts={scripts} limit={me.limits.scripts} niches={niches} reload={loadAll} /> : null}
      {tab === "billing" && isOwner(me.role) ? billing ? <CabinetBilling billing={billing} payments={payments} pay={pay} onPay={startPay} busy={busy} account={account} reload={() => void cabinetApi("GET", "/payments").then((p) => setPayments((p.payments as Payment[]) ?? []), () => undefined)} /> : <p className="text-white/60">…</p> : null}
      {tab === "settings" && account ? (
        isOwner(me.role) ? (
          <CabinetSettings account={account} extensionHref={extensionHref} onSaved={loadAll} users={me.via === "session" && !!me.login} selfEmail={me.login} />
        ) : (
          <MySettings account={account} role={me.role ?? "qa"} onSaved={loadAll} />
        )
      ) : null}
    </div>
  );
}

/** «Забыли пароль?»: почта → ссылка в бота студии, где номер телефона подтверждает хозяина кабинета (lib/callhelper/reset.ts). */
function ForgotForm({ onBack }: { onBack: () => void }) {
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [bot, setBot] = useState<string | null>(null);
  return (
    <div className="grid max-w-xl gap-4">
      <form
        className={`${card} grid gap-3`}
        onSubmit={async (event) => {
          event.preventDefault();
          const login = String(new FormData(event.currentTarget).get("login") ?? "");
          setBusy(true);
          setError(null);
          try {
            const reply = await cabinetApi("POST", "/api/callhelper/reset", { login });
            setBot(typeof reply.bot === "string" && reply.bot.startsWith("https://t.me/") ? reply.bot : null);
          } catch (e) {
            setError(errorKey((e as Error).message));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 className="font-display text-[1.2rem] font-bold text-white">{T.login.forgotTitle}</h2>
        <p className="text-[0.9rem] leading-relaxed text-white/65">{T.login.forgotText}</p>
        {bot ? (
          <>
            <a href={bot} target="_blank" rel="noopener noreferrer" className={`${cta} justify-self-start`}>
              {T.login.forgotOpen}
            </a>
            <p role="status" className="text-[0.86rem] leading-relaxed text-white/60">
              {T.login.forgotNext}
            </p>
          </>
        ) : (
          <>
            <input className={field} name="login" type="text" autoCapitalize="none" spellCheck={false} required autoComplete="username" placeholder={T.login.email} aria-label={T.login.email} />
            <button type="submit" disabled={busy} className={`${cta} justify-self-start`}>
              {T.login.forgotButton}
            </button>
          </>
        )}
        {error ? (
          <p role="alert" className="text-[0.9rem] text-[#ff9b8a]">
            {T.errors[error]}
          </p>
        ) : null}
      </form>
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-[0.86rem] text-white/55">
        <button type="button" onClick={onBack} className="underline-offset-4 hover:text-white hover:underline">
          ← {T.login.forgotBack}
        </button>
        <a href={company.telegramUrl} className="underline-offset-4 hover:text-white hover:underline">
          {T.login.forgotHelp}
        </a>
      </p>
      <p className="text-[0.86rem] leading-relaxed text-white/55">{T.login.forgotMember}</p>
    </div>
  );
}

/** Вход: почта и пароль руководителя или ключ колл-центра, пока пароля нет. */
function LoginForm({ productHref, notice, onDone }: { productHref: string; notice: string | null; onDone: () => Promise<void> }) {
  const [mode, setMode] = useState<"password" | "key">("password");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  if (forgot) return <ForgotForm onBack={() => setForgot(false)} />;
  return (
    <div className="grid max-w-xl gap-4">
      {notice ? (
        <p role="status" className="rounded-2xl border border-green/40 bg-green/10 p-4 text-[0.95rem] text-white">
          {notice}
        </p>
      ) : null}
      <div className="flex gap-1 rounded-full border border-line p-1" role="tablist">
        {(["password", "key"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`flex-1 rounded-full px-4 py-2 text-[0.88rem] font-semibold ${mode === m ? "bg-green/20 text-white" : "text-white/60"}`}
          >
            {m === "password" ? T.login.tabPassword : T.login.tabKey}
          </button>
        ))}
      </div>
      <form
        className={`${card} grid gap-3`}
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const body = mode === "key" ? { key: String(data.get("key") ?? "").trim() } : { login: String(data.get("login") ?? ""), password: String(data.get("password") ?? "") };
          setBusy(true);
          setError(null);
          try {
            if (mode === "password" && isDemoLogin(String(data.get("login") ?? ""), String(data.get("password") ?? ""))) setDemo(true);
            else await cabinetApi("POST", "/api/callhelper/login", body);
            await onDone();
          } catch (e) {
            setError(errorKey((e as Error).message));
          } finally {
            setBusy(false);
          }
        }}
      >
        {mode === "password" ? (
          <>
            <input className={field} name="login" type="text" autoCapitalize="none" spellCheck={false} required autoComplete="username" placeholder={T.login.email} aria-label={T.login.email} />
            <input className={field} name="password" type="password" required autoComplete="current-password" placeholder={T.login.password} aria-label={T.login.password} />
          </>
        ) : (
          <>
            <input className={field} name="key" type="password" required autoComplete="off" placeholder={T.login.key} aria-label={T.login.key} />
            <p className="text-[0.82rem] leading-relaxed text-white/50">{T.login.keyHint}</p>
          </>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={busy} className={cta}>
            {T.login.enter}
          </button>
          {mode === "password" ? (
            <button type="button" onClick={() => setForgot(true)} className="text-[0.85rem] text-white/55 underline-offset-4 hover:text-white hover:underline">
              {T.login.forgot}
            </button>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="text-[0.9rem] text-[#ff9b8a]">
            {T.errors[error]}
          </p>
        ) : null}
      </form>
      <p className="text-[0.9rem] text-white/60">
        {T.login.noAccount}{" "}
        <Link href={`${productHref}#buy`} className="text-green underline-offset-4 hover:underline">
          {T.login.buy}
        </Link>{" "}
        ·{" "}
        <Link href={`${productHref}#start`} className="text-green underline-offset-4 hover:underline">
          {T.login.trial}
        </Link>
      </p>
    </div>
  );
}

/** Кабинет открыт ключом: предложить задать почту и пароль руководителя. */
function SetPassword({ onDone }: { onDone: () => Promise<void> }) {
  const [error, setError] = useState<ErrorKey | null>(null);
  return (
    <form
      className="grid gap-3 rounded-2xl border border-gold/40 bg-gold/10 p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setError(null);
        try {
          await cabinetApi("PUT", "/account", { login: data.get("login"), password: data.get("password") });
          await cabinetApi("POST", "/api/callhelper/login", { login: data.get("login"), password: data.get("password") });
          await onDone();
        } catch (e) {
          setError(errorKey((e as Error).message));
        }
      }}
    >
      <b className="text-white">{T.setPassword.title}</b>
      <p className="text-[0.9rem] text-white/75">{T.setPassword.text}</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <input className={field} name="login" type="email" required autoComplete="username" placeholder={T.setPassword.email} aria-label={T.setPassword.email} />
        <input className={field} name="password" type="password" required minLength={8} autoComplete="new-password" placeholder={T.login.password} aria-label={T.login.password} />
        <button type="submit" className={cta}>
          {T.setPassword.button}
        </button>
      </div>
      {error ? <p className="text-[0.9rem] text-[#ff9b8a]">{T.errors[error]}</p> : null}
    </form>
  );
}

/** Логин-номер показываем с плюсом, как он пришёл в бот. */
const loginText = (login: string | null) => (login && /^\d+$/.test(login) ? `+${login}` : login);

/** «Настройки»: данные кабинета, почта и пароль, ключ для операторов. */
function CabinetSettings({ account, extensionHref, onSaved, users, selfEmail }: { account: Account; extensionHref: string; onSaved: () => Promise<void>; users: boolean; selfEmail: string | null }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className={`${card} grid gap-4`}>
        <h2 className={h2}>{T.settings.account}</h2>
        <dl className="grid gap-2 text-[0.92rem]">
          {[
            [T.settings.company, account.company],
            [taxLabel(account.country), account.inn],
            [T.settings.phone, account.phone ? `+${account.phone}` : null],
            [T.settings.email, loginText(account.login)],
          ]
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-line pb-2">
                <dt className="text-white/55">{k}</dt>
                <dd className="text-right text-white">{v}</dd>
              </div>
            ))}
        </dl>
        <Link href={dpaHref(account.company, account.inn)} className="text-[0.9rem] text-green underline-offset-4 hover:underline">
          {CALLHELPER_DPA_LINK}
        </Link>
        {account.login ? (
          <form
            className="grid gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              setMsg(null);
              try {
                await cabinetApi("PUT", "/account", {
                  login: String(data.get("login") ?? "") || undefined,
                  password: String(data.get("password") ?? "") || undefined,
                  current_password: data.get("current_password"),
                });
                form.reset();
                setMsg({ ok: true, text: T.settings.saved });
                await onSaved();
              } catch (e) {
                setMsg({ ok: false, text: T.errors[errorKey((e as Error).message)] });
              }
            }}
          >
            <input className={field} name="login" type="email" autoComplete="username" placeholder={T.settings.newEmail} aria-label={T.settings.newEmail} />
            <input className={field} name="password" type="password" minLength={8} autoComplete="new-password" placeholder={T.settings.newPassword} aria-label={T.settings.newPassword} />
            <input className={field} name="current_password" type="password" required autoComplete="current-password" placeholder={T.settings.currentPassword} aria-label={T.settings.currentPassword} />
            <p className="text-[0.8rem] text-white/50">{T.settings.passwordHint}</p>
            <div>
              <button type="submit" className={cta}>
                {T.settings.save}
              </button>
            </div>
          </form>
        ) : null}
        {msg ? <p className={`text-[0.9rem] ${msg.ok ? "text-green" : "text-[#ff9b8a]"}`}>{msg.text}</p> : null}
      </section>

      <section className={`${card} grid content-start gap-4`}>
        <h2 className={h2}>{T.settings.keyTitle}</h2>
        <p className="text-[0.92rem] leading-relaxed text-white/75">
          {T.settings.keyText} <b className="font-mono text-white">…{account.key_hint}</b>.
        </p>
        {fresh ? (
          <div className="grid gap-2 rounded-xl border border-gold/40 bg-gold/10 p-4">
            <p className={label}>{T.settings.keyShown}</p>
            <code className="break-all font-mono text-[0.9rem] text-white">{fresh}</code>
            <button
              type="button"
              className={`${ghost} justify-self-start`}
              onClick={() => {
                void navigator.clipboard?.writeText(fresh).then(() => setCopied(true));
              }}
            >
              {copied ? T.settings.copied : T.settings.copy}
            </button>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={ghost}
            onClick={async () => {
              if (!window.confirm(T.settings.keyAsk)) return;
              try {
                const r = (await cabinetApi("POST", "/key")) as { key?: string };
                setFresh(r.key ?? null);
                setCopied(false);
                await onSaved();
              } catch (e) {
                setMsg({ ok: false, text: T.errors[errorKey((e as Error).message)] });
              }
            }}
          >
            {T.settings.keyNew}
          </button>
          <Link href={extensionHref} className="self-center text-[0.9rem] text-green underline-offset-4 hover:underline">
            {T.settings.extension}
          </Link>
          {CALLHELPER_EXT_STORE ? (
            <a href={CALLHELPER_EXT_STORE} target="_blank" rel="noopener noreferrer" className="self-center text-[0.9rem] text-green underline-offset-4 hover:underline">
              {T.settings.extensionStore}
            </a>
          ) : null}
        </div>
      </section>

      <CabinetCrm docsHref="/ru/callhelper/api#crm" />
      <CabinetRecording />
      {users ? <CabinetUsers selfEmail={selfEmail} /> : null}
    </div>
  );
}

/** «Настройки» у входа сотрудника (старший смены, контроль качества): кто вошёл, права и смена своего пароля. */
function MySettings({ account, role, onSaved }: { account: Account; role: keyof typeof ROLE_NAMES; onSaved: () => Promise<void> }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <section className={`${card} grid max-w-xl gap-4`}>
      <h2 className={h2}>{T.settings.me}</h2>
      <dl className="grid gap-2 text-[0.92rem]">
        {[
          [T.settings.company, account.company],
          [T.settings.myName, account.name ?? account.owner_name],
          [T.settings.email, account.login],
          [T.settings.myRole, ROLE_NAMES[role]],
        ]
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-line pb-2">
              <dt className="text-white/55">{k}</dt>
              <dd className="break-all text-right text-white">{v}</dd>
            </div>
          ))}
      </dl>
      <form
        className="grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          setMsg(null);
          try {
            await cabinetApi("PUT", "/account", { password: String(data.get("password") ?? ""), current_password: data.get("current_password") });
            form.reset();
            setMsg({ ok: true, text: T.settings.saved });
            await onSaved();
          } catch (e) {
            setMsg({ ok: false, text: T.errors[errorKey((e as Error).message)] });
          }
        }}
      >
        <b className="text-white">{T.settings.myPassword}</b>
        <input className={field} name="password" type="password" required minLength={8} autoComplete="new-password" placeholder={T.settings.newPassword} aria-label={T.settings.newPassword} />
        <input className={field} name="current_password" type="password" required autoComplete="current-password" placeholder={T.settings.currentPassword} aria-label={T.settings.currentPassword} />
        <p className="text-[0.8rem] text-white/50">{T.settings.passwordHint}</p>
        <div>
          <button type="submit" className={cta}>
            {T.settings.save}
          </button>
        </div>
      </form>
      {msg ? <p className={`text-[0.9rem] ${msg.ok ? "text-green" : "text-[#ff9b8a]"}`}>{msg.text}</p> : null}
    </section>
  );
}
