import { AdminShell } from "@/components/admin/shell";
import { CallHelperBalance } from "@/components/admin/callhelper-balance";
import { CallHelperDesk } from "@/components/admin/callhelper-desk";
import { CallHelperKeys } from "@/components/admin/callhelper-keys";
import { CallHelperInvoices } from "@/components/admin/callhelper-invoices";
import { CallHelperOrgs } from "@/components/admin/callhelper-orgs";
import { CallHelperExtErrors } from "@/components/admin/callhelper-ext-errors";
import { CallHelperStats } from "@/components/admin/callhelper-stats";
import { CallHelperWaitlist } from "@/components/admin/callhelper-waitlist";
import { requireSection } from "@/lib/admin/guard";
import { CallHelperSignupSwitch } from "@/components/admin/callhelper-signup-switch";
import { signupOpen } from "@/lib/callhelper/signup-store";
import { listBankInvoices } from "@/lib/callhelper/billing-store";
import { listOrgs } from "@/lib/callhelper/orgs-admin";
import { loadExtErrors } from "@/lib/callhelper/ext-errors-store";
import { loadOwnerStats } from "@/lib/callhelper/owner-stats-store";
import { sttState } from "@/lib/callhelper/stt-keys";
import { listWait } from "@/lib/callhelper/waitlist-store";
import { billingState, loadSnapshot } from "@/lib/callhelper/yandex-balance-store";

export const dynamic = "force-dynamic";

const ORG_RESULTS = new Set(["saved", "bad", "failed", "wow_locked"]);
const INV_RESULTS = new Set(["paid", "cancelled", "bad", "failed"]);
const RESULTS = new Set(["ok", "bad-key", "bad-folder", "key", "folder", "down", "failed", "empty"]);
const BAL_RESULTS = new Set(["ok", "fresh", "bad-account", "bad-key", "key", "access", "account", "down", "failed", "empty"]);

/**
 * DevUz CallHelper — суфлёр для операторов колл-центра.
 *
 * Владелец, 25.11.2026: «Давай сделаем ИИ суфлёра для колл-центров…», на
 * план — «Делаем, название: DevUz CallHelper». Первый шаг: суфлёр по тексту
 * разговора и сценарий звонка; голос, кабинет колл-центра и подписка —
 * следующими шагами (CLAUDE.md, «DevUz CallHelper»). Раздел пока только у
 * владельца; лист ожидания и ключ распознавания речи — блоками под суфлёром,
 * тоже только ему.
 */
export default async function CallHelperPage({ searchParams }: { searchParams: Promise<{ k?: string; o?: string; b?: string; i?: string }> }) {
  const staff = await requireSection("/admin/callhelper");
  const { k, o, b, i } = await searchParams;
  const owner = staff.role === "admin";
  const [state, wait, orgs, open, stats, extErrors, billing, balance, invoices] = owner
    ? await Promise.all([sttState(), listWait(), listOrgs(), signupOpen(), loadOwnerStats(), loadExtErrors(), billingState(), loadSnapshot(), listBankInvoices()])
    : [null, [], [], false, null, [], null, null, []];
  return (
    <AdminShell staff={staff}>
      {owner ? <CallHelperStats locale={staff.panel_locale} stats={stats} /> : null}
      {owner ? <CallHelperExtErrors locale={staff.panel_locale} rows={extErrors} /> : null}
      <CallHelperDesk />
      {owner ? <CallHelperOrgs rows={orgs} result={o && ORG_RESULTS.has(o) ? o : null} docsHref="/ru/callhelper/api" extHref="/ru/callhelper/extension" /> : null}
      {owner ? <CallHelperInvoices rows={invoices} result={i && INV_RESULTS.has(i) ? i : null} /> : null}
      {owner ? <CallHelperSignupSwitch locale={staff.panel_locale} open={open} /> : null}
      {owner ? <CallHelperWaitlist locale={staff.panel_locale} rows={wait} /> : null}
      {owner && state ? <CallHelperKeys locale={staff.panel_locale} state={state} result={k && RESULTS.has(k) ? k : null} /> : null}
      {owner && billing ? <CallHelperBalance locale={staff.panel_locale} state={billing} snap={balance} result={b && BAL_RESULTS.has(b) ? b : null} /> : null}
    </AdminShell>
  );
}
