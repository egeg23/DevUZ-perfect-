"use client";

import Link from "next/link";
import { useState } from "react";

import type { CareersCopy } from "@/content/careers";
import type { JobError } from "@/lib/careers/apply";

type State = "idle" | "sending" | "sent" | "failed" | "rate" | Exclude<JobError, "invalid_json">;

const FIELD =
  "w-full rounded-xl border border-line bg-surface px-4 py-3 text-[0.95rem] text-text placeholder:text-faint focus:border-green focus:outline-none";

/**
 * Анкета «Работа у нас». Уходит в /api/careers, а не в общую форму заявок:
 * это не лид, её получают владелец и руководитель (lib/careers). Галочка
 * согласия заранее не отмечена, без неё сервер анкету не примет.
 */
export function CareersForm({
  locale,
  form,
  roles,
  privacyHref,
  aboutMax,
}: {
  locale: string;
  form: CareersCopy["form"];
  roles: { key: string; title: string }[];
  privacyHref: string;
  /** Предел поля «о себе»: тот же, что проверяет сервер. */
  aboutMax: number;
}) {
  const [state, setState] = useState<State>("idle");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending") return;
    const el = event.currentTarget;
    const data = new FormData(el);
    setState("sending");
    try {
      const response = await fetch("/api/careers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          contact: data.get("contact"),
          role: data.get("role"),
          about: data.get("about"),
          link: data.get("link"),
          consent: data.get("consent") === "on",
          website: data.get("website"),
          locale,
        }),
      });
      if (response.status === 429) {
        setState("rate");
        return;
      }
      if (response.status === 400) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        const code = body?.error;
        setState(code && code in form.errors ? (code as keyof typeof form.errors) : "failed");
        return;
      }
      if (!response.ok) throw new Error("failed");
      setState("sent");
      el.reset();
    } catch {
      setState("failed");
    }
  }

  if (state === "sent") {
    return (
      <p className="rounded-2xl border border-green/40 bg-surface px-5 py-5 leading-relaxed text-text" role="status">
        {form.sent}
      </p>
    );
  }

  const problem =
    state === "failed" ? form.failed : state === "rate" ? form.rate : state in form.errors ? form.errors[state as keyof typeof form.errors] : null;

  return (
    <form onSubmit={submit} className="grid gap-3" aria-labelledby="careers-form-title">
      <div className="grid gap-3 sm:grid-cols-2">
        <input className={FIELD} name="name" required minLength={2} maxLength={120} placeholder={form.name} aria-label={form.name} autoComplete="name" />
        <input className={FIELD} name="contact" required maxLength={200} placeholder={form.contact} aria-label={form.contact} />
      </div>
      <select className={FIELD} name="role" aria-label={form.role} defaultValue="">
        <option value="">{form.rolePick}</option>
        {roles.map((role) => (
          <option key={role.key} value={role.key}>
            {role.title}
          </option>
        ))}
      </select>
      <textarea className={`${FIELD} min-h-36 resize-y`} name="about" required maxLength={aboutMax} placeholder={form.about} aria-label={form.about} />
      <input className={FIELD} name="link" maxLength={300} placeholder={form.link} aria-label={form.link} inputMode="url" />
      {/* Ловушка для ботов: человек это поле не видит. */}
      <input className="absolute left-[-9999px] h-0 w-0 opacity-0" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <label className="flex items-start gap-3 text-sm leading-relaxed text-muted">
        <input type="checkbox" name="consent" required className="mt-1 h-4 w-4 shrink-0 accent-green" />
        <span>
          {form.consent}{" "}
          <Link href={privacyHref} className="underline underline-offset-2 hover:text-text">
            {form.privacyLink}
          </Link>
        </span>
      </label>
      <div>
        <button
          type="submit"
          disabled={state === "sending"}
          className="rounded-xl bg-green px-6 py-3 font-semibold text-ink transition hover:opacity-90 disabled:opacity-60"
        >
          {state === "sending" ? form.sending : form.button}
        </button>
      </div>
      {problem ? (
        <p className="text-sm text-gold" role="alert">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
