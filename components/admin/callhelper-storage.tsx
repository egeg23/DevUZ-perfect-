import { connectDevuzDisk, dropDevuzDisk, saveDiskKeys } from "@/app/admin/callhelper/actions";
import { SubmitButton } from "@/components/admin/submit-button";
import { callhelperDict } from "@/content/admin-panel/callhelper";
import { pick, type PanelLocale } from "@/lib/admin/i18n";
import { DISK_WARN_SHARE } from "@/lib/callhelper/rec-storage";

const FIELD = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-text focus:border-green/60 focus:outline-none";
const gb = (bytes: number) => `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(bytes / 1024 ** 3)} ГБ`;

/**
 * «Хранилище записей разговоров» в разделе CallHelper — только владельцу
 * (владелец, 07.12.2026: «Либо на нашем Яндекс.Облаке… либо… на Google диск»,
 * на выбор — «Оба варианта»). Ключи на страницу не попадают: «задано / пусто».
 */
export function CallHelperStorage({
  locale,
  keys,
  disk,
  usage,
  result,
}: {
  locale: PanelLocale;
  keys: boolean;
  disk: { account: string | null; total: number; used: number } | null;
  usage: { files: number; bytes: number };
  result: string | null;
}) {
  const t = pick(callhelperDict, locale);
  const good = result === "saved" || result === "ok" || result === "dropped";
  const full = disk && disk.total > 0 && disk.used / disk.total > DISK_WARN_SHARE;
  return (
    <section id="storage" className="mt-6 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{t.diskTitle}</h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.diskLead}</p>
      <div className="mt-3 grid gap-1 text-xs">
        <div>
          {t.diskKeys} · <span className={keys ? "text-green" : "text-muted"}>{keys ? t.sttSet : t.sttEmpty}</span>
        </div>
        <div>
          {t.diskDevuz} · <span className={disk ? "text-green" : "text-muted"}>{disk ? t.diskOn(disk.account ?? "", gb(disk.used), gb(disk.total)) : t.diskOff}</span>
        </div>
        <div className="text-muted">{t.diskStored(usage.files, gb(usage.bytes))}</div>
        {full ? <p className="text-gold">{t.diskFull}</p> : null}
      </div>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-muted [overflow-wrap:anywhere]">
        <li>{t.diskStep1}</li>
        <li>{t.diskStep2}</li>
        <li>{t.diskStep3}</li>
      </ol>
      {result ? (
        <p data-result={good ? "ok" : "warn"} className={`mt-3 text-sm ${good ? "text-green" : "text-gold"}`}>
          {t.diskResult(result)}
        </p>
      ) : null}
      <form action={saveDiskKeys} className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-text">
          {t.diskId}
          <input name="client_id" autoComplete="off" spellCheck={false} maxLength={64} className={`${FIELD} mt-1`} />
        </label>
        <label className="text-xs font-medium text-text">
          {t.diskSecret}
          <input name="client_secret" type="password" autoComplete="off" spellCheck={false} maxLength={64} className={`${FIELD} mt-1`} />
        </label>
        <div className="flex flex-wrap gap-3 sm:col-span-2">
          <SubmitButton base="rounded-lg px-3 py-1.5 text-sm font-medium" pendingLabel={t.sttWait}>
            {t.diskSave}
          </SubmitButton>
          {keys ? (
            <SubmitButton base="rounded-lg px-3 py-1.5 text-sm" tone="quiet" formAction={connectDevuzDisk} pendingLabel={t.sttWait}>
              {t.diskConnect}
            </SubmitButton>
          ) : null}
          {disk ? (
            <SubmitButton base="rounded-lg px-3 py-1.5 text-sm" tone="quiet" formAction={dropDevuzDisk} pendingLabel={t.sttWait}>
              {t.diskDrop}
            </SubmitButton>
          ) : null}
        </div>
      </form>
    </section>
  );
}
