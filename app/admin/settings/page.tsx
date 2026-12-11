import Link from "next/link";

import { AdminShell } from "@/components/admin/shell";
import { AppPush } from "@/components/admin/app-push";
import { LocaleSwitch } from "@/components/admin/locale-switch";
import { NavToggle } from "@/components/admin/nav-menu";
import { MarketsTourAgain } from "@/components/admin/markets-tour";
import { TourAgain } from "@/components/admin/panel-tour";
import { LeadKindsForm, leadKindsSummary } from "@/components/admin/lead-kinds-form";
import { leadKindsDict } from "@/content/admin-panel/lead-kinds";
import { settingsDict } from "@/content/admin-panel/settings";
import { requireSection } from "@/lib/admin/guard";
import { pick, type Picked } from "@/lib/admin/i18n";
import { NOTICES, kindsFor, notifyOffOf, offSummary, wants } from "@/lib/admin/notify-prefs";
import { inQueue } from "@/lib/admin/lead-queue";
import { opens } from "@/lib/admin/roles";
import { TOUCH_NICHES, nicheOffCount, wantsNiche } from "@/lib/admin/touch-niches";
import { circleNicheNames } from "@/content/admin-panel/accounts";
import { settingsFor, type SettingLink } from "@/lib/admin/settings";
import { ReserveKey } from "@/components/admin/reserve-key";
import { reserveKeyState } from "@/lib/llm/reserve-keys";
import { currentProvider } from "@/lib/model-road";
import { saveMyLeadKinds, saveMyNiches, saveMyNotices } from "./actions";

export const dynamic = "force-dynamic";

const BOX = "rounded-xl border border-line px-5 py-4";
const BUTTON =
  "rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs transition hover:border-green/40 hover:text-green";
const ROW = "flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-t border-line py-3 first:border-t-0 first:pt-0 last:pb-0";

/**
 * «Настройки» — всё, что настраивают, одной страницей (lib/admin/settings.ts).
 * Своё — переключатели прямо здесь, теми же действиями, что в шапке и на
 * «Главной». Касаний и команды — ссылками туда, где они живут, только то,
 * что человеку в руках и открыто галочками.
 */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await requireSection("/admin/settings");
  const params = await searchParams;
  const reserveResult = typeof params.r === "string" ? params.r.slice(0, 20) : null;
  // «Запасная модель» — только владельцу (lib/llm/reserve-keys.ts).
  const reserve = staff.role === "admin" ? await reserveKeyState().catch(() => null) : null;
  const locale = staff.panel_locale;
  const t = pick(settingsDict, locale);
  const lk = pick(leadKindsDict, locale);
  const names = pick(circleNicheNames, locale);
  const off = await notifyOffOf(staff.id);
  const links = settingsFor(staff);
  const touch = links.filter((l) => l.group === "touch");
  const team = links.filter((l) => l.group === "team");

  const linkRow = (link: SettingLink) => (
    <li key={link.id} className={ROW}>
      <div className="min-w-0 max-w-xl">
        <p className="text-sm text-text">{t[`t_${link.id}`]}</p>
        <p className="mt-0.5 text-xs leading-snug text-faint">{t[`n_${link.id}`]}</p>
      </div>
      <Link href={link.href} className="shrink-0 text-sm text-green hover:underline">
        {t.open}
      </Link>
    </li>
  );

  return (
    <AdminShell staff={staff}>
      <h1 className="text-lg font-semibold">{t.title}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">{t.lead}</p>

      <section id="mine" className={`mt-5 ${BOX}`}>
        <h2 className="text-sm font-semibold">{t.mine}</h2>
        <p className="mt-0.5 text-xs text-faint">{t.mineNote}</p>
        <ul className="mt-3">
          <li className={ROW}>
            <div className="min-w-0 max-w-xl">
              <p className="text-sm text-text">{t.langTitle}</p>
              <p className="mt-0.5 text-xs leading-snug text-faint">{t.langNote}</p>
            </div>
            <LocaleSwitch />
          </li>
          <li className={ROW}>
            <div className="min-w-0 max-w-xl">
              <p className="text-sm text-text">{t.menuTitle}</p>
              <p className="mt-0.5 text-xs leading-snug text-faint">{t.menuNote}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <NavToggle classic={Boolean(staff.nav_classic)} />
              {/* Знакомство с новой панелью — ещё раз (components/admin/panel-tour.tsx). */}
              {staff.nav_classic ? null : <TourAgain />}
              {/* Обучение по «Рынкам» (components/admin/markets-tour.tsx). */}
              {opens(staff, "/admin/markets") ? <MarketsTourAgain /> : null}
            </div>
          </li>
          <li className={ROW}>
            <div className="min-w-0 max-w-xl">
              <p className="text-sm text-text">{t.phoneTitle}</p>
              <p className="mt-0.5 text-xs leading-snug text-faint">{t.phoneNote}</p>
            </div>
            <AppPush variant="row" />
          </li>
          {/* Владелец, 09.12.2026: «галочку поставил - приходит, не
              поставил - бот не присылает. Чтобы каждый настраивал все под
              себя» — себе каждый, прямо здесь (lib/admin/notify-prefs.ts). */}
          <li id="bot" className={ROW}>
            <div className="min-w-0 max-w-xl">
              <p className="text-sm text-text">{t.botTitle}</p>
              <p className="mt-0.5 text-xs leading-snug text-faint">
                {off === undefined ? t.botUnknown : `${t.botSummary(offSummary(off, staff.role, locale))} ${t.botNote}`}
              </p>
              {off === undefined ? null : (
                <form action={saveMyNotices} className="mt-2">
                  <ul className="flex flex-col gap-2">
                    {kindsFor(staff.role).map((kind) => (
                      <li key={kind}>
                        <label className="flex cursor-pointer items-start gap-2 text-xs">
                          <input
                            type="checkbox"
                            name="on"
                            value={kind}
                            defaultChecked={wants(off, kind)}
                            className="mt-0.5 accent-green"
                          />
                          <span>
                            <span className="text-text">{NOTICES[kind].title[locale]}</span>
                            <span className="block leading-snug text-faint">{t.botWithout(NOTICES[kind].off[locale])}</span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  {kindsFor(staff.role).includes("queue") ? (
                    <p className="mt-3 text-xs leading-snug text-faint">{t.botQueueWarn}</p>
                  ) : null}
                  <p className="mt-2 text-xs leading-snug text-faint">{t.botAlways}</p>
                  <button type="submit" className={`${BUTTON} mt-3`}>
                    {t.save}
                  </button>
                </form>
              )}
            </div>
          </li>
          {/* Ниши порции дня и потока — себе каждый (lib/admin/touch-niches.ts). */}
          {inQueue(staff.role) ? (
            <li id="niches" className={ROW}>
              <div className="min-w-0 max-w-xl">
                <p className="text-sm text-text">{t.nicheTitle}</p>
                <p className="mt-0.5 text-xs leading-snug text-faint">
                  {off === undefined ? t.botUnknown : `${nicheLine(off, t)} ${t.nicheNote}`}
                </p>
                {off === undefined ? null : (
                  <form action={saveMyNiches} className="mt-2">
                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {TOUCH_NICHES.map((niche) => (
                        <li key={niche}>
                          <label className="flex cursor-pointer items-start gap-2 text-xs">
                            <input
                              type="checkbox"
                              name="on"
                              value={niche}
                              defaultChecked={wantsNiche(off, niche)}
                              className="mt-0.5 accent-green"
                            />
                            <span className="text-text">{niche === "general" ? t.nicheOther : names[niche]}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    <button type="submit" className={`${BUTTON} mt-3`}>
                      {t.save}
                    </button>
                  </form>
                )}
              </div>
            </li>
          ) : null}
          {/* Владелец, 13.11.2026: «сотрудник мог выбирать, какие
              уведомления по лидам ему шлет бот… Пусть будет возможность
              самим настроить» — себе каждый (lib/admin/lead-kinds.ts). */}
          <li id="leads" className={ROW}>
            <div className="min-w-0 max-w-xl">
              <p className="text-sm text-text">{lk.title}</p>
              <p className="mt-0.5 text-xs leading-snug text-faint">
                {off === undefined ? lk.unknown : `${leadKindsSummary(off, locale)}. ${lk.note}`}
              </p>
              {off === undefined ? null : (
                <LeadKindsForm staffId={staff.id} off={off} locale={locale} action={saveMyLeadKinds} />
              )}
            </div>
          </li>
        </ul>
      </section>

      {reserve ? <ReserveKey locale={locale} state={reserve} now={currentProvider()} result={reserveResult} /> : null}

      {touch.length ? (
        <section id="touch" className={`mt-4 ${BOX}`}>
          <h2 className="text-sm font-semibold">{t.touch}</h2>
          <ul className="mt-3">{touch.map(linkRow)}</ul>
        </section>
      ) : null}

      {team.length ? (
        <section id="team" className={`mt-4 ${BOX}`}>
          <h2 className="text-sm font-semibold">{t.team}</h2>
          <ul className="mt-3">{team.map(linkRow)}</ul>
        </section>
      ) : null}
    </AdminShell>
  );
}

/** «Сейчас: все ниши» / «7 из 15» / «ни одной» — строкой над галочками ниш. */
function nicheLine(off: readonly string[] | null, t: Picked<typeof settingsDict>): string {
  const muted = nicheOffCount(off);
  if (!muted) return t.nicheAll;
  if (muted === TOUCH_NICHES.length) return t.nicheNone;
  return t.nicheSome(TOUCH_NICHES.length - muted, TOUCH_NICHES.length);
}
