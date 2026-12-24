"use client";

import { useState } from "react";

import type { ArticleLeadCopy } from "@/content/article-lead";
import { checkContact } from "@/lib/contact-input";
import { readRef } from "@/lib/partners/client";
import type { Locale } from "@/lib/i18n";
import { currentPage, readVisit } from "@/lib/visit/client";
import { goal } from "@/lib/visit/goal";

type State = "idle" | "sending" | "sent" | "failed";

/** Одно поле и кнопка. Дорога заявки — та же, что у формы на главной (/api/lead). */
export function ArticleLeadForm({ locale, copy, message, telegramUrl }: { locale: Locale; copy: ArticleLeadCopy; message: string; telegramUrl: string }) {
  const [state, setState] = useState<State>("idle");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending") return;
    if (!checkContact(event.currentTarget, locale)) return;
    const data = new FormData(event.currentTarget);
    setState("sending");
    try {
      const response = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact: data.get("contact"),
          message,
          // `website` у /api/lead — ловушка: её заполняет только робот.
          website: data.get("url"),
          locale,
          ref: readRef(),
          page: currentPage(),
          from: readVisit(),
        }),
      });
      if (!response.ok) throw new Error("failed");
      goal("lead_form");
      setState("sent");
    } catch {
      setState("failed");
    }
  }

  if (state === "sent") {
    return (
      <p role="status" className="mt-4 text-base font-semibold text-green">
        {copy.sent}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="mt-4">
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <input
          name="contact"
          required
          maxLength={200}
          autoComplete="tel"
          placeholder={copy.contact}
          aria-label={copy.contact}
          className="min-h-12 w-full min-w-0 flex-1 rounded-xl border border-line bg-ink px-4 text-base text-text placeholder:text-muted focus:border-green focus:outline-none focus-visible:ring-2 focus-visible:ring-green/50"
        />
        <input name="url" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px opacity-0" />
        <button
          type="submit"
          disabled={state === "sending"}
          className="min-h-12 shrink-0 rounded-xl bg-green px-6 text-base font-semibold text-ink transition-colors hover:bg-white disabled:opacity-60"
        >
          {state === "sending" ? copy.sending : copy.send}
        </button>
      </div>
      {state === "failed" ? (
        <p role="alert" className="mt-3 text-sm text-text">
          {copy.failed}{" "}
          <a href={telegramUrl} target="_blank" rel="noopener noreferrer" className="text-green underline underline-offset-4">
            Telegram
          </a>
        </p>
      ) : null}
    </form>
  );
}

/** Открывает окно чата сайта (components/chat/chat-widget.tsx слушает `devuz:prefill`). */
export function ChatButton({ label, className }: { label: string; className?: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("devuz:prefill", { detail: "" }))} className={className}>
      {label}
    </button>
  );
}
