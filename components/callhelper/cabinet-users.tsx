"use client";

import { useCallback, useEffect, useState } from "react";

import { cabinetApi, card, cta, errorKey, field, ghost, h2, label, when } from "@/components/callhelper/cabinet-kit";
import { CABINET_ROLES, ROLE_NAMES, type CabinetRole } from "@/lib/callhelper/roles";
import { CALLHELPER_CABINET as T } from "@/content/callhelper-page";

type User = { id: string; name: string; email: string; role: CabinetRole; active: boolean; temp_password: boolean; last_login_at: string | null };

/**
 * «Настройки» → «Входы в кабинет» (владелец, 03.12.2026: «руководителю,
 * старшему смены и контролю качества нужны свои входы с разными правами»):
 * только хозяину кабинета. Завести вход, поменять права, выключить, выдать
 * новый временный пароль; пароль показывается один раз. Права проверяет
 * сервер на каждом адресе (lib/callhelper/roles.ts).
 */
export function CabinetUsers({ selfEmail }: { selfEmail: string | null }) {
  const [list, setList] = useState<User[] | null>(null);
  const [owner, setOwner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ name: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = (await cabinetApi("GET", "/users")) as { users?: User[]; owner?: { email: string | null } };
      setList(r.users ?? []);
      setOwner(r.owner?.email ?? null);
    } catch (e) {
      setList([]);
      setMsg(T.errors[errorKey((e as Error).message)]);
    }
  }, []);

  useEffect(() => {
    void load();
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

  const show = (name: string, password: unknown) => {
    if (typeof password !== "string" || !password) return;
    setFresh({ name, password });
    setCopied(false);
  };

  return (
    <section className={`${card} grid gap-4 lg:col-span-2`} data-users>
      <div>
        <h2 className={h2}>{T.users.title}</h2>
        <p className="mt-1 text-[0.9rem] leading-relaxed text-white/65">{T.users.lead}</p>
        <ul className="mt-2 grid gap-1 text-[0.85rem] text-white/55">
          {CABINET_ROLES.map((r) => (
            <li key={r}>{T.users.roles[r]}</li>
          ))}
        </ul>
      </div>

      <form
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          const name = String(data.get("name") ?? "").trim();
          void act(async () => {
            const r = (await cabinetApi("POST", "/users", { name, email: String(data.get("email") ?? ""), role: String(data.get("role") ?? "") })) as { password?: string; user?: { name: string } };
            show(r.user?.name ?? name, r.password);
            form.reset();
          });
        }}
      >
        <input className={`${field} min-w-0`} name="name" maxLength={120} required placeholder={T.users.name} aria-label={T.users.name} />
        <input className={`${field} min-w-0`} name="email" type="email" required autoComplete="off" placeholder={T.users.email} aria-label={T.users.email} />
        <select className={`${field} min-w-0`} name="role" defaultValue="supervisor" aria-label={T.users.role}>
          {CABINET_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_NAMES[r]}
            </option>
          ))}
        </select>
        <button type="submit" className={cta} disabled={busy}>
          {T.users.add}
        </button>
      </form>

      {msg ? <p className="text-[0.9rem] text-[#ff9b8a]">{msg}</p> : null}

      {fresh ? (
        <div className="grid gap-2 rounded-xl border border-gold/40 bg-gold/[0.07] p-4">
          <p className={label}>
            {T.users.passwordShown} {fresh.name}
          </p>
          <code className="break-all font-mono text-[0.95rem] text-white">{fresh.password}</code>
          <p className="text-[0.82rem] text-white/65">{T.users.passwordOnce}</p>
          <button type="button" className={`${ghost} justify-self-start`} onClick={() => void navigator.clipboard?.writeText(fresh.password).then(() => setCopied(true))}>
            {copied ? T.settings.copied : T.settings.copy}
          </button>
        </div>
      ) : null}

      <ul className="grid gap-2">
        {owner ? (
          <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
            <span className="min-w-0">
              <b className="block truncate text-white">{owner}</b>
              <span className="block text-[0.8rem] text-white/55">
                {T.users.owner} · {ROLE_NAMES.owner}
                {owner === selfEmail ? ` · ${T.users.you}` : ""}
              </span>
            </span>
          </li>
        ) : null}
        {list === null ? <li className="text-white/50">…</li> : null}
        {list && !list.length ? <li className="text-[0.9rem] text-white/55">{T.users.empty}</li> : null}
        {(list ?? []).map((u) => {
          const self = u.email === selfEmail;
          return (
            <li key={u.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 ${u.active ? "" : "opacity-60"}`}>
              <span className="min-w-0">
                <b className="block truncate text-white">{u.name}</b>
                <span className="block break-all text-[0.8rem] text-white/55">
                  {u.email}
                  {" · "}
                  {!u.active ? T.users.off : u.temp_password ? T.users.temp : u.last_login_at ? `${T.users.lastLogin} ${when(u.last_login_at)}` : T.users.never}
                  {self ? ` · ${T.users.you}` : ""}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <select
                  className="rounded-full border border-white/20 bg-ink/60 px-3 py-2 text-[0.86rem] text-white"
                  value={u.role}
                  disabled={busy || self}
                  aria-label={`${T.users.role}: ${u.name}`}
                  onChange={(e) => {
                    const role = e.target.value;
                    void act(async () => void (await cabinetApi("POST", `/users/${u.id}/role`, { role })));
                  }}
                >
                  {CABINET_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_NAMES[r]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={ghost}
                  disabled={busy || self}
                  onClick={() => {
                    if (!window.confirm(T.users.resetAsk)) return;
                    void act(async () => show(u.name, ((await cabinetApi("POST", `/users/${u.id}/password`, {})) as { password?: string }).password));
                  }}
                >
                  {T.users.reset}
                </button>
                <button
                  type="button"
                  className={ghost}
                  disabled={busy || self}
                  onClick={() => {
                    if (u.active && !window.confirm(T.users.disableAsk)) return;
                    void act(async () => void (await cabinetApi("POST", `/users/${u.id}/${u.active ? "off" : "on"}`, {})));
                  }}
                >
                  {u.active ? T.users.disable : T.users.enable}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
