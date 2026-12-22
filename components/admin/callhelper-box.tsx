import { connectBoxDrive } from "@/app/admin/callhelper/actions";
import { SubmitButton } from "@/components/admin/submit-button";
import { callhelperDict } from "@/content/admin-panel/callhelper";
import { pick, type PanelLocale } from "@/lib/admin/i18n";
import { boxProgress } from "@/lib/callhelper/box-archive-store";
import { trainProgress } from "@/lib/callhelper/train-store";

const GOAL = 10_000;

export async function CallHelperBox({ locale, failed }: { locale: PanelLocale; failed: boolean }) {
  const t = pick(callhelperDict, locale);
  const [info, train] = await Promise.all([boxProgress().catch(() => null), trainProgress().catch(() => null)]);
  const hours = Number(info?.ms ?? 0) / 3_600_000;
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  return (
    <section id="box" className="mt-6 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">{t.boxArchive}</h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{t.boxHelp}</p>
      {info && (
        <>
          <p className="mt-4 text-xl font-semibold tabular-nums">{format.format(hours)} / {format.format(GOAL)} {t.boxHour}</p>
          <progress aria-label={t.boxArchive} value={Math.min(hours, GOAL)} max={GOAL} className="h-2 w-full accent-green" />
          <p className="mt-1 text-xs text-muted">{t.boxFiles} {info.files} · {t.boxPending} {info.pending} · {t.boxDeleting} {info.deleting}</p>
        </>
      )}
      {train ? (
        <p className="mt-2 text-xs text-muted">
          {t.trainLine} {train.calls} · {t.trainTexts} {train.texts} · {format.format(train.hours)} {t.boxHour}
        </p>
      ) : null}
      {failed || !info?.ready ? <p role="alert" className="mt-3 text-sm text-gold">{t.boxFailure}</p> : null}
      {info?.ready ? (
        <form action={connectBoxDrive} className="mt-4 flex flex-wrap items-center gap-4">
          {info.root ? <a href={`https://drive.google.com/drive/folders/${info.root}`} className="text-sm text-green underline">{t.boxOpen}</a> : null}
          <SubmitButton tone="quiet" base="rounded-lg px-3 py-2 text-sm">{info.root ? t.boxRenew : t.boxConnect}</SubmitButton>
        </form>
      ) : null}
    </section>
  );
}
