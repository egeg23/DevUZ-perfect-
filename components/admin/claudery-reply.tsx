"use client";

import { useRef, useState } from "react";
import { revealTranscriptAction, writeClauderyAction } from "@/app/admin/leads/[id]/actions";
import { usePanelDict } from "@/components/admin/panel-locale";
import { clauderyReplyDict, leadCardDict } from "@/content/admin-panel/lead-card";
import type { ReplyStatus } from "@/lib/claudery/dialog";

/** Черновик для покупателя не связан с полем внутренней заметки. */
export function ClauderyReply({ leadId }: { leadId: string }) {
  const t = usePanelDict(clauderyReplyDict);
  const card = usePanelDict(leadCardDict);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [reply, setReply] = useState<ReplyStatus | null>(null);
  const refusal = typeof reply === "object" ? reply : null;
  const status = typeof reply === "string" ? reply : refusal?.outcome;
  const paused = status === "unconfirmed" || status === "botBlocked" || status === "accountInactive" ||
    status === "startNeeded" || status === "chatNotFound";
  const sending = useRef(false);
  const draft = useRef("");
  async function send() {
    if (sending.current || !text.trim() || paused) return;
    sending.current = true;
    setPending(true);
    setReply(null);
    try {
      draft.current ||= crypto.randomUUID();
      const result = await writeClauderyAction(leadId, text, draft.current);
      if (result === "sent" || result === "sentUnlogged") setText("");
      if ((typeof result === "string" ? result : result.outcome) !== "unconfirmed") draft.current = "";
      setReply(result);
    } catch {
      setReply("unconfirmed");
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  return (
    <details className="mt-3 max-w-xl">
      <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-lg border border-green/50 bg-green/10 px-4 text-sm font-semibold text-green hover:bg-green/15">
        {t.write}
      </summary>
      <label className="mt-3 block text-sm text-muted">
        {t.hint}
        <textarea
          className="mt-2 block w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-base text-text focus:border-green"
          value={text} rows={3} maxLength={3500} disabled={pending} placeholder={card.replyPlaceholder}
          onChange={(e) => { setText(e.target.value); setReply(null); draft.current = ""; }}
        />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending || !text.trim() || paused} onClick={send}
          className="min-h-11 rounded-lg bg-green px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50">
          {pending ? card.replySending : t.send}
        </button>
        <form action={revealTranscriptAction}>
          <input type="hidden" name="lead" value={leadId} />
          <input type="hidden" name="contact" value="1" />
          <button type="submit" className="min-h-11 rounded-lg px-2 text-sm text-muted underline underline-offset-4" disabled={pending}>
            {card.showTranscript}
          </button>
        </form>
      </div>
      {status && <p role="status" className={`mt-2 text-sm ${status === "sent" ? "text-green" : "text-gold"}`}>
        {t[status]}
        {refusal?.retryAfter && <> {t.waitSeconds(refusal.retryAfter)}</>}
        {refusal?.code && (status === "telegramRejected" || status === "telegramDenied" || status === "unconfirmed") &&
          <> (Telegram {refusal.code})</>}
      </p>}
    </details>
  );
}
