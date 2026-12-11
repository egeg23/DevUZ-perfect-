import { recheckReserveKey, saveReserveKey } from "@/app/admin/settings/actions";
import { SubmitButton } from "@/components/admin/submit-button";
import { settingsDict } from "@/content/admin-panel/settings";
import { pick, type PanelLocale } from "@/lib/admin/i18n";
import type { ReserveState } from "@/lib/llm/reserve";

const FIELD = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-text focus:border-green/60 focus:outline-none";

/**
 * «Запасная модель (OpenAI)» в «Настройках» — только владельцу.
 * Значение ключа на страницу не попадает: только «задано / пусто», кто
 * сейчас отвечает первым (lib/model-road.ts → currentProvider) и итог
 * последней проверки из адреса (?r=…).
 */
export function ReserveKey({
  locale,
  state,
  now,
  result,
}: {
  locale: PanelLocale;
  state: { key: boolean; main: "claude" | "openai"; envKey: boolean };
  now: ReserveState;
  result: string | null;
}) {
  const t = pick(settingsDict, locale);
  const message = result ? t.reserveResult(result) : "";
  const live = now.until > Date.now();
  const why = live && now.why === "closed" ? t.reserveWhyClosed : live && now.why ? t.reserveWhyBusy : "";
  const first = now.first === "openai" ? "OpenAI" : "Claude";
  return (
    <section id="reserve" className="mt-4 rounded-xl border border-line px-5 py-4">
      <h2 className="text-sm font-semibold">{t.reserveTitle}</h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.reserveLead}</p>
      <p className="mt-2 text-xs text-text">{t.reserveNow(first, why)}</p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-muted">
        <li>{t.reserveStep1}</li>
        <li>{t.reserveStep2}</li>
        <li>{t.reserveStep3}</li>
      </ol>
      {message ? (
        <p data-result={result === "ok" ? "ok" : "warn"} className={`mt-3 text-sm ${result === "ok" ? "text-green" : "text-gold"}`}>
          {message}
        </p>
      ) : null}
      <form action={saveReserveKey} className="mt-3 grid max-w-2xl gap-3">
        <label className="text-xs font-medium text-text">
          {t.reserveKey} ·{" "}
          <span className={state.key ? "text-green" : "text-muted"}>
            {state.envKey ? t.reserveEnv : state.key ? t.reserveSet : t.reserveEmpty}
          </span>
          <input name="key" type="password" autoComplete="off" spellCheck={false} maxLength={400} className={`${FIELD} mt-1`} />
        </label>
        <fieldset className="text-xs">
          <legend className="font-medium text-text">{t.reserveMain}</legend>
          {(["claude", "openai"] as const).map((main) => (
            <label key={main} className="mt-1.5 flex cursor-pointer items-start gap-2">
              <input type="radio" name="main" value={main} defaultChecked={state.main === main} className="mt-0.5 accent-green" />
              <span className="text-text">{main === "claude" ? t.reserveMainClaude : t.reserveMainOpenai}</span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-3">
          <SubmitButton base="rounded-lg px-3 py-1.5 text-sm font-medium" pendingLabel={t.reserveWait}>
            {t.reserveSave}
          </SubmitButton>
          {state.key ? (
            <SubmitButton base="rounded-lg px-3 py-1.5 text-sm" tone="quiet" formAction={recheckReserveKey} pendingLabel={t.reserveWait}>
              {t.reserveRecheck}
            </SubmitButton>
          ) : null}
        </div>
      </form>
    </section>
  );
}
