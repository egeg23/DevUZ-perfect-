import { dropBriefAction } from "@/app/admin/inbox/actions";
import { HelpHint } from "@/components/admin/help-link";
import { SubmitButton } from "@/components/admin/submit-button";
import { inboxDict } from "@/content/admin-panel/inbox";
import { helpAnchor } from "@/lib/admin/help";
import { pick, type PanelLocale } from "@/lib/admin/i18n";
import type { StoredBrief } from "@/lib/igaming/briefs";

/** Заявки с devuz.work — внизу «Входящих», только владельцу (lib/igaming/briefs). */
export function IgamingBriefs({ locale, rows }: { locale: PanelLocale; rows: StoredBrief[] }) {
  const t = pick(inboxDict, locale);
  const when = new Intl.DateTimeFormat(locale === "uz" ? "uz-Latn" : locale, {
    timeZone: "Asia/Tashkent",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <section id="devuz-work" className="mt-6 scroll-mt-24 rounded-xl border border-line bg-surface px-5 py-5">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        {t.briefsTitle}
        {rows.length ? <span className="text-sm font-normal text-faint">{rows.length}</span> : null}
        <HelpHint topic={helpAnchor("/admin/inbox", "devuz-work")} />
      </h2>
      <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-faint">{t.briefsIntro}</p>
      {rows.length === 0 ? <p className="mt-3 text-sm text-faint">{t.briefsEmpty}</p> : null}
      <ul className="mt-3 space-y-3">
        {rows.map((row) => (
          <li key={row.key} className="rounded-xl border border-line px-4 py-3">
            <p className="flex flex-wrap items-baseline gap-x-3">
              <span className="font-semibold">{row.company || "—"}</span>
              <span className="text-xs text-faint">{when.format(new Date(row.at))}</span>
            </p>
            <p className="mt-1.5 break-words text-sm">
              <span className="text-faint">{t.briefContact} </span>
              <span className="font-medium">{row.contact}</span>
            </p>
            <p className="mt-1.5 max-w-3xl whitespace-pre-line break-words text-sm leading-relaxed text-muted">{row.message}</p>
            <form action={dropBriefAction} className="mt-3">
              <input type="hidden" name="brief" value={row.key} />
              <SubmitButton pendingLabel={t.briefDropping} base="rounded-lg px-3 py-1.5 text-xs" tone="quiet">
                {t.briefDrop}
              </SubmitButton>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
