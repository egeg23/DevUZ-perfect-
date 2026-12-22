import { AdminShell } from "@/components/admin/shell";
import { CallHelperBox } from "@/components/admin/callhelper-box";
import { CallHelperBalance } from "@/components/admin/callhelper-balance";
import { CallHelperDesk } from "@/components/admin/callhelper-desk";
import { CallHelperKeys } from "@/components/admin/callhelper-keys";
import { CallHelperStorage } from "@/components/admin/callhelper-storage";
import { YANDEX_ID, devuzDisk, devuzUsage } from "@/lib/callhelper/rec-storage-store";
import { appSecret } from "@/lib/secrets";
import { CallHelperInvoices } from "@/components/admin/callhelper-invoices";
import { CallHelperClients } from "@/components/admin/callhelper-clients";
import { CallHelperTabs } from "@/components/admin/callhelper-tabs";
import { clientsSummary } from "@/lib/callhelper/clients";
import { loadClients } from "@/lib/callhelper/clients-store";
import { ownerTab } from "@/lib/callhelper/owner-tabs";
import { CallHelperOrgs } from "@/components/admin/callhelper-orgs";
import { CallHelperExtErrors } from "@/components/admin/callhelper-ext-errors";
import { CallHelperStats } from "@/components/admin/callhelper-stats";
import { CallHelperWaitlist } from "@/components/admin/callhelper-waitlist";
import { requireSection } from "@/lib/admin/guard";
import type { PanelLocale } from "@/lib/admin/i18n";
import { CallHelperSignupSwitch } from "@/components/admin/callhelper-signup-switch";
import { CallHelperRegions } from "@/components/admin/callhelper-regions";
import { closedRegions } from "@/lib/callhelper/regions-store";
import { yandexAiState } from "@/lib/callhelper/yandex-ai";
import { signupOpen } from "@/lib/callhelper/signup-store";
import { listBankInvoices } from "@/lib/callhelper/billing-store";
import { listOrgs } from "@/lib/callhelper/orgs-admin";
import { loadExtErrors } from "@/lib/callhelper/ext-errors-store";
import { loadOwnerStats } from "@/lib/callhelper/owner-stats-store";
import { sttState } from "@/lib/callhelper/stt-keys";
import { listWait } from "@/lib/callhelper/waitlist-store";
import { billingState, loadSnapshot } from "@/lib/callhelper/yandex-balance-store";

export const dynamic = "force-dynamic";

type Results = { k?: string; o?: string; b?: string; i?: string; d?: string; storage?: string; box?: string; r?: string };

const ORG_RESULTS = new Set(["saved", "bad", "failed", "wow_locked", "box_locked"]);
const INV_RESULTS = new Set(["paid", "cancelled", "bad", "failed"]);
const RESULTS = new Set(["ok", "bad-key", "bad-folder", "key", "folder", "down", "failed", "empty"]);
const DISK_RESULTS = new Set(["saved", "bad", "nokeys", "dropped", "ok", "denied", "expired", "keys", "failed", "folder"]);
const BAL_RESULTS = new Set(["ok", "fresh", "bad-account", "bad-key", "key", "access", "account", "down", "failed", "empty"]);

/** Итог действия из адреса: только известный код. */
const known = (codes: ReadonlySet<string>, value: string | undefined) => (value && codes.has(value) ? value : null);

/**
 * DevUz CallHelper — суфлёр для операторов колл-центра.
 *
 * Владелец, 25.11.2026: «Давай сделаем ИИ суфлёра для колл-центров…», на
 * план — «Делаем, название: DevUz CallHelper». 22.12.2026: «Мне не нравится
 * что в админке опять идет длинная страница где все блоки. Разнеси их по
 * типам» — владельцу вкладки (lib/callhelper/owner-tabs.ts), данные грузятся
 * только для открытой. Кому раздел открыт галочкой, тот видит один суфлёр.
 */
export default async function CallHelperPage({ searchParams }: { searchParams: Promise<Results & { tab?: string }> }) {
  const staff = await requireSection("/admin/callhelper");
  const { tab: raw, ...results } = await searchParams;
  const owner = staff.role === "admin";
  const tab = ownerTab(raw);
  return (
    <AdminShell staff={staff}>
      {owner ? <CallHelperTabs tab={tab} /> : null}
      {!owner || tab === "desk" ? <CallHelperDesk /> : null}
      {owner && tab === "clients" ? <Clients /> : null}
      {owner && tab === "plans" ? <Plans locale={staff.panel_locale} results={results} /> : null}
      {owner && tab === "stats" ? <Stats locale={staff.panel_locale} /> : null}
      {owner && tab === "records" ? <Records locale={staff.panel_locale} results={results} /> : null}
      {owner && tab === "settings" ? <Settings locale={staff.panel_locale} results={results} /> : null}
    </AdminShell>
  );
}

async function Clients() {
  const now = new Date();
  const rows = await loadClients(now);
  return <CallHelperClients rows={rows} summary={rows ? clientsSummary(rows, now) : null} />;
}

async function Plans({ locale, results }: { locale: PanelLocale; results: Results }) {
  const [orgs, invoices, wait] = await Promise.all([listOrgs(), listBankInvoices(), listWait()]);
  return (
    <>
      <CallHelperOrgs rows={orgs} result={known(ORG_RESULTS, results.o)} docsHref="/ru/callhelper/api" extHref="/ru/callhelper/extension" />
      <CallHelperInvoices rows={invoices} orgs={orgs.map((r) => ({ id: r.id, name: r.name }))} result={known(INV_RESULTS, results.i)} />
      {wait.length ? <CallHelperWaitlist locale={locale} rows={wait} /> : null}
    </>
  );
}

async function Stats({ locale }: { locale: PanelLocale }) {
  const [stats, extErrors] = await Promise.all([loadOwnerStats(), loadExtErrors()]);
  return (
    <>
      <CallHelperStats locale={locale} stats={stats} />
      <CallHelperExtErrors locale={locale} rows={extErrors} />
    </>
  );
}

async function Records({ locale, results }: { locale: PanelLocale; results: Results }) {
  const [keys, disk, usage] = await Promise.all([appSecret(YANDEX_ID).then(Boolean), devuzDisk().catch(() => null), devuzUsage()]);
  return (
    <>
      <CallHelperBox locale={locale} failed={results.box === "failed"} />
      <CallHelperStorage locale={locale} keys={keys} disk={disk} usage={usage} result={known(DISK_RESULTS, results.d ?? results.storage)} />
    </>
  );
}

async function Settings({ locale, results }: { locale: PanelLocale; results: Results }) {
  const [open, closed, ai, stt, billing, balance] = await Promise.all([signupOpen(), closedRegions(), yandexAiState(), sttState(), billingState(), loadSnapshot()]);
  const region = results.r;
  return (
    <>
      <CallHelperSignupSwitch locale={locale} open={open} />
      <CallHelperRegions locale={locale} closed={closed} ai={ai} result={region === "saved" || region === "failed" ? region : null} />
      <CallHelperKeys locale={locale} state={stt} result={known(RESULTS, results.k)} />
      {billing ? <CallHelperBalance locale={locale} state={billing} snap={balance} result={known(BAL_RESULTS, results.b)} /> : null}
    </>
  );
}
