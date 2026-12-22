import { checkRegionsAi, saveRegions } from "@/app/admin/callhelper/actions";
import { callhelperDict } from "@/content/admin-panel/callhelper";
import { helpAnchor } from "@/lib/admin/help";
import { pick, type PanelLocale } from "@/lib/admin/i18n";
import { openAiCountry, yandexCountry } from "@/lib/callhelper/openai-region";
import { OTHER_REGION, REGIONS, regionName } from "@/lib/callhelper/regions";
import type { YandexAiState } from "@/lib/callhelper/yandex-ai";
import { HelpHint } from "@/components/admin/help-link";

/**
 * «Регионы с доступом» — только владельцу (владелец, 22.12.2026: «Сделай так,
 * чтобы я мог выбрать регионы с доступом. Надо обкатать сначала все, потом
 * вводить ограничения»). У каждой страны видно, кто пишет там фразы.
 */
export function CallHelperRegions({ locale, closed, ai, result }: { locale: PanelLocale; closed: string[]; ai: YandexAiState | null; result: "saved" | "failed" | null }) {
  const t = pick(callhelperDict, locale);
  const name = (code: string) => (code === OTHER_REGION ? t.regOther : regionName(code, locale));
  const by = (code: string) => (code === OTHER_REGION || openAiCountry(code) ? "OpenAI" : yandexCountry(code) && ai?.code === "ok" ? "Yandex" : null);
  const btn = "rounded-lg border border-line px-3 py-2 text-xs font-semibold hover:border-green/60";
  return (
    <section id="regions" className="mt-6 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          {t.regTitle}
          <HelpHint topic={helpAnchor("/admin/callhelper", "regions")} />
        </h2>
        <span className={closed.length ? "text-xs font-semibold text-gold" : "text-xs font-semibold text-green"}>{closed.length ? t.regClosed(closed.map(name).join(", ")) : t.regAll}</span>
      </div>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.regLead}</p>
      {result ? (
        <p data-result={result === "saved" ? "ok" : "warn"} className={`mt-2 text-xs ${result === "saved" ? "text-green" : "text-gold"}`}>
          {result === "saved" ? t.regSaved : t.regFailed}
        </p>
      ) : null}
      <form action={saveRegions} className="mt-3">
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[...REGIONS, OTHER_REGION].map((code) => (
            <li key={code}>
              <label className="flex h-full cursor-pointer items-start gap-2 rounded-xl border border-line px-3 py-2 text-xs has-[:checked]:border-green/50">
                <input type="checkbox" name="open" value={code} defaultChecked={!closed.includes(code)} className="mt-0.5 h-4 w-4 accent-[var(--green)]" />
                <span>
                  <span className="block font-semibold">{name(code)}</span>
                  <span className="text-muted">{by(code) ? t.regBy(by(code)!) : t.regScript}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="submit" className={btn}>{t.regSave}</button>
          {closed.length ? <button type="submit" name="all" value="1" className={btn}>{t.regOpenAll}</button> : null}
        </div>
      </form>
      <h3 className="mt-5 text-xs font-semibold">{t.regAiTitle}</h3>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.regAiLead}</p>
      <form action={checkRegionsAi} className="mt-2 flex flex-wrap items-center gap-3">
        <button type="submit" className={btn}>{t.regCheck}</button>
        <span className={`text-xs ${ai?.code === "ok" ? "text-green" : "text-muted"}`}>{t.regAi(ai?.code ?? "none")}</span>
      </form>
    </section>
  );
}
