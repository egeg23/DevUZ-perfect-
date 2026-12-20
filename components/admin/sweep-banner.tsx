import { HelpHint } from "@/components/admin/help-link";
import { stageNames, warning } from "@/content/admin-panel/sweep";
import { homeDict } from "@/content/admin-panel/home";
import { helpAnchor } from "@/lib/admin/help";
import { pick, type PanelLocale } from "@/lib/admin/i18n";
import { readHealth, visibleIssues } from "@/lib/admin/sweep-health";
import type { Office } from "@/lib/admin/office-context";

/**
 * Плашка о том, что напоминания не доставляются.
 *
 * Свип умеет сообщить об аварии сам, в чат отдела продаж, — но только про
 * ту, которую он застал: код, который не выполняется, о себе не сообщает.
 * Если таймер не запустился, контейнер лежит или секрет не доехал, свип
 * просто молчит, и молчание неотличимо от «напоминать было нечего».
 *
 * Эту дыру закрывает last_ok_at. Протухшее значение видно глазом на
 * первой же странице панели — и видно тому, кто как раз ждёт напоминания.
 */

/** Свип ходит раз в пять минут; полчаса тишины — это шесть пропусков. */
const STALE_MINUTES = 30;

export async function SweepBanner({ locale, issuesFor }: { locale: PanelLocale; issuesFor?: Office }) {
  // У PL нет доступа к общему снимку. Не подменяем область запроса.
  if (issuesFor === "pl") return null;
  const health = await readHealth();
  // Записи нет вовсе — свип ещё ни разу не отработал после выката. Это не
  // авария: пугать ею в первые пять минут после релиза не за что.
  if (!health) return null;

  const last = health.last_ok_at ? Date.parse(health.last_ok_at) : NaN;
  const minutes = Number.isFinite(last) ? Math.round((Date.now() - last) / 60000) : null;
  const stale = minutes === null || minutes > STALE_MINUTES;

  // На главной руководителя уже есть отдельная красная тревога по таймеру.
  if (issuesFor) {
    const lines = (["uz_ge", "pl"] as const).flatMap((office) => {
      if (issuesFor !== "all" && issuesFor !== office) return [];
      const names = visibleIssues(health.issues, office).map((stage) => stageNames[stage][locale]);
      if (!names.length) return [];
      return [(office === "pl" ? "PL" : "UZ/GE") + " · " + names.join(", ")];
    });
    if (!lines.length) return null;
    return (
      <p role="status" className="mb-6 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-gold">
        <b>{warning[locale]}</b>
        {lines.map((line) => <span className="mt-1 block" key={line}>{line}</span>)}
      </p>
    );
  }
  if (!stale && !health.alerted) return null;

  const t = pick(homeDict, locale);
  return (
    <p className="mb-6 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-gold">
      <b>{t.sweepTitle}</b>{" "}
      {minutes === null ? t.sweepNever : t.sweepAgo(minutes)}
      {health.last_error ? (
        <>
          {" "}
          {t.sweepLastError} <code className="font-mono text-xs">{health.last_error}</code>
        </>
      ) : null}{" "}
      <span className="text-faint">{t.sweepCheck}</span>{" "}
      <HelpHint topic={helpAnchor("/admin", "banner")} label={t.sweepHint} />
    </p>
  );
}
