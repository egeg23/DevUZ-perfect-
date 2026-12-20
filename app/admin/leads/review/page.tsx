import Link from "next/link";
import { redirect } from "next/navigation";

import { AdminShell } from "@/components/admin/shell";
import { reviewDict } from "@/content/admin-panel/crm-review";
import { reviewOffice, REVIEW_LINK, REVIEW_PAGE } from "@/lib/admin/crm-review";
import { reviewData } from "@/lib/admin/crm-review-store";
import { requireSection } from "@/lib/admin/guard";
import { pick } from "@/lib/admin/i18n";

export const dynamic = "force-dynamic";

export default async function LeadReviewPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const staff = await requireSection("/admin");
  const scope = reviewOffice(staff);
  if (!scope) redirect("/admin");
  const t = pick(reviewDict, staff.panel_locale);
  const n = Number((await searchParams).page);
  const page = Number.isSafeInteger(n) && n > 0 && n < 10000 ? n : 1;
  const data = await reviewData(staff, new Date(), page).catch(() => null);
  const manual = data?.manual;
  const date = (value: string, office: string) => new Intl.DateTimeFormat(staff.panel_locale, {
    dateStyle: "medium", timeZone: office === "pl" ? "Europe/Warsaw" : "Asia/Tashkent",
  }).format(new Date(value));
  const style = "rounded-xl border border-line bg-surface px-4";
  const line = "flex min-h-12 flex-wrap items-center justify-between gap-2 border-t border-line py-3 text-sm hover:text-green focus-visible:outline-green";
  return (
    <AdminShell staff={staff}>
      <main className="mx-auto max-w-3xl space-y-4">
        <Link href="/admin" className="text-sm text-green hover:underline">← {t.back}</Link>
        <h1 className="text-xl font-semibold">{t.title}</h1>
        <p className="text-sm text-muted">{t.help} {scope === "all" ? t.scope : ""}</p>
        {!data || data.partial ? <p role="status" className="text-gold">{t.incomplete}</p> : null}
        {data && (["inactive", "free", "idle", "planned"] as const).map(key => {
          if (scope === "pl" && (key === "idle" || key === "planned")) return null;
          const rows = data.groups[key];
          return (
            <details className={style} key={key} open={rows.length > 0 && rows.length <= 8 && key !== "planned"}>
              <summary className="cursor-pointer py-4 text-sm font-medium">{t[key]} <span className="ml-1 text-gold">{rows.length}</span></summary>
              {rows.map(l => {
                const state = data.movement.get(l.id);
                return (
                  <Link prefetch={false} key={l.id} href={`/admin/leads/${l.id}`} className={line}>
                    <span>{l.priority === "hot" && <span className="mr-2 text-gold">{t.hot}</span>}
                      {l.request_no || l.id.slice(0, 8)} · {l.office === "pl" ? "PL" : "UZ/GE"}
                    </span>
                    <span className="text-xs text-muted">
                      {l.assigned_staff_id && data.names.get(l.assigned_staff_id)}{" "}
                      {key === "planned" && state?.snoozedUntil ? t.until + " " + date(state.snoozedUntil, l.office) : date(state?.movedAt ?? l.created_at, l.office)} →
                    </span>
                  </Link>
                );
              })}
            </details>
          );
        })}
        {manual && (
          <section id="manual" className={style}>
            <h2 className="pt-4 text-sm font-medium">{t.manual} <span className="text-gold">{manual.count}</span></h2>
            <p className="py-3 text-xs text-muted">{t.caution} · {manual.expired}</p>
            {manual.rows.map(row => (
              <Link prefetch={false} className={line} key={row.id} href={`/admin/prospect?open=${row.id}`}>
                <span className="break-all">{row.title}</span>
                <span className={row.owner ? "text-xs text-muted" : "text-xs text-gold"}>{row.owner ?? t.review} · {date(row.since, "uz_ge")} →</span>
              </Link>
            ))}
            <nav className="flex items-center justify-between py-4 text-sm text-green">
              {page > 1 ? <Link href={`${REVIEW_LINK}?page=${page - 1}#manual`}>← {t.prev}</Link> : <span />}
              {page * REVIEW_PAGE < manual.count ? <Link href={`${REVIEW_LINK}?page=${page + 1}#manual`}>{t.next} →</Link> : null}
            </nav>
          </section>
        )}
      </main>
    </AdminShell>
  );
}
