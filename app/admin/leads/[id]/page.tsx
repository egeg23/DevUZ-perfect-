import Link from "next/link";
import { notFound } from "next/navigation";

import {
  addReminder,
  changeStatus,
  finishReminder,
  release,
  trashFromCard,
  askTransfer,
  decideTransferAction,
  revealContactAction,
  revealTranscriptAction,
  saveInnAction,
  savePartnerAction,
  takeOverTalkAction,
  take,
  toggleAutoReminder,
} from "./actions";
import { QuoteCard } from "@/components/admin/quote-card";
import { TrashButton } from "@/components/admin/trash-button";
import { leadSortDict } from "@/content/admin-panel/lead-sort";
import { mayTrash } from "@/lib/admin/lead-trash";
import { AdminShell } from "@/components/admin/shell";
import { LeadTimeline } from "@/components/admin/lead-timeline";
import { ClauderyReply } from "@/components/admin/claudery-reply";
import { clauderyContact } from "@/lib/claudery/conversation";
import { orderNotes, telegramNick } from "@/lib/claudery/dialog";
import { buildTimeline, channelsOf, reminderEvents, stageEvents } from "@/lib/admin/lead-timeline";
import { nextStepOf } from "@/lib/admin/next-step";
import { CLIENT_CLAIMS, type VoidReason } from "@/lib/partners/rules";
import { clientById, partnerById } from "@/lib/partners/store";
import { partnerClientsDict } from "@/content/admin-panel/partner-clients";
import { leadPartyDict } from "@/content/admin-panel/lead-add";
import { PARTY_HOME, partyOf } from "@/lib/admin/lead-party";
import { isPolishTeam, opens } from "@/lib/admin/roles";
import { SubmitButton } from "@/components/admin/submit-button";
import { HelpHint } from "@/components/admin/help-link";
import { helpAnchor } from "@/lib/admin/help";
import { PANEL_INTL, pick, tr, type PanelLocale, type Tr } from "@/lib/admin/i18n";
import {
  cardWhen,
  clauderyReplyDict,
  leadAuthorityDict,
  leadBudgetDict,
  leadCardDict,
  leadContactKindDict,
  leadDiscountDict,
  leadExpertiseDict,
  leadNeedDict,
  leadPriorityDict,
  leadResultDict,
  leadStatusDict,
  leadTimingDict,
  leadTransferStatusDict,
  leadVoidDict,
} from "@/content/admin-panel/lead-card";
import { record } from "@/lib/admin/audit";
import { clock, mayTake } from "@/lib/admin/lead-queue";
import { nightShareFor, queueState } from "@/lib/admin/lead-queue-store";
import { BOT_WRITE_MAX, botChatOf } from "@/lib/qualify/bot-inbox-store";
import { MAX_BODY } from "@/lib/admin/messages";
import { STAFF_REPLY_MAX } from "@/lib/admin/outreach-talk-store";
import { requestIp, requireStaff } from "@/lib/admin/guard";
import { quoteForLead } from "@/lib/admin/quote";
import { STATUSES, leadById } from "@/lib/admin/leads";
import { messagesFor } from "@/lib/admin/messages";
import { talkForLead } from "@/lib/admin/outreach-talk-store";
import {
  DELIVERY_GIVE_UP,
  canEdit,
  canReveal,
  canSeeLead,
  remindersFor,
  revealContact,
  revealTranscript,
} from "@/lib/admin/ownership";
import { contactLink } from "@/lib/contact";
import {
  atTashkent,
  channelName,
  placeOf,
  refOf,
  usernameOf,
  type LeadOrigin,
} from "@/lib/qualify/origin";
import { activeStaff } from "@/lib/admin/team";
import { InterestButton, PricedButton, ShownButton, markResultText } from "@/components/admin/sales-stages";
import { salesStagesDict } from "@/content/admin-panel/sales-stages";
import { STAGES, isUndoStage, seesStagesMoney } from "@/lib/admin/sales-stages";
import { StageUndo } from "@/components/admin/stage-undo";
import { dealForLead } from "@/lib/admin/sales-stages-store";
import { approves, openTransferFor } from "@/lib/admin/transfers";

export const dynamic = "force-dynamic";

/**
 * Подпись по коду из базы на языке панели. Незнакомый код показывается
 * как есть: лучше «B4», чем пустое место.
 */
function label(table: Record<string, Tr>, code: string, locale: PanelLocale): string {
  return Object.hasOwn(table, code) ? tr(table[code], locale) : code;
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-faint">{label}</dt>
      <dd className="mt-1 text-sm">{value || "—"}</dd>
    </div>
  );
}

function summaryLines(summary: Record<string, unknown>): [string, string][] {
  return Object.entries(summary)
    .filter(([, value]) => typeof value === "string" && value.trim())
    .map(([key, value]) => [key, String(value)]);
}

const BUTTON = "rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs transition hover:border-green/40 hover:text-green";

/** Происхождение лида в том виде, в каком его читают общие помощники. */
function lead2origin(lead: {
  source: string;
  tg_username: string | null;
  entry_path: string | null;
  entry_ref: string | null;
}): LeadOrigin {
  return {
    source: lead.source,
    tgUsername: lead.tg_username,
    entryPath: lead.entry_path,
    entryRef: lead.entry_ref,
  };
}

export default async function LeadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ r?: string; contact?: string; transcript?: string; inn?: string; mk?: string; pr?: string }>;
}) {
  const staff = await requireStaff();
  const locale = staff.panel_locale;
  const t = pick(leadCardDict, locale);
  const ct = pick(clauderyReplyDict, locale);
  const sortT = pick(leadSortDict, locale);
  const warsaw = staff.office === "pl"
    ? new Intl.DateTimeFormat(PANEL_INTL[locale], { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : null;
  const when = (iso: string) => warsaw ? warsaw.format(new Date(iso)) : cardWhen(iso, locale);
  const { id } = await params;
  const {
    r: result,
    contact: wantsContact,
    transcript: wantsTranscript,
    inn: innResult,
    mk: markResult,
    pr: promoResult,
  } = await searchParams;

  const lead = await leadById(id);
  if (!lead) notFound();

  const quote = quoteForLead(lead, locale);

  // Кто привёл: менеджеру важно знать про обещанный партнёром бонус и про
  // то, что клиент партнёрский, — на сумму и на тон разговора это влияет.
  const sharedServices = !isPolishTeam(staff);
  const partner = sharedServices && lead.partner_id ? await partnerById(lead.partner_id) : null;
  // Сколько дней прошло от перехода по ссылке до заявки: засчитывается,
  // если не больше 30 (кука живёт столько же).
  const refDays = lead.partner_ref_at
    ? Math.max(0, Math.floor((Date.parse(lead.created_at) - Date.parse(lead.partner_ref_at)) / 86_400_000))
    : null;
  // Клиент, закреплённый партнёром вручную по ИНН: «Клиент партнёра Имя
  // (закреплён 01.10)» — менеджер видит, что это не просто заявка.
  const tc = pick(partnerClientsDict, staff.panel_locale);
  const tpy = pick(leadPartyDict, staff.panel_locale);
  const claim = sharedServices && lead.partner_client_id ? await clientById(lead.partner_client_id) : null;
  const claimLabel =
    partner && claim ? tc.leadClient(partner.name, claim.created_at.slice(5, 10).split("-").reverse().join(".")) : null;
  const partnerLabel = claimLabel
    ? claimLabel
    : partner
    ? `${partner.name} · ${lead.partner_code ?? partner.code}${
        refDays !== null ? ` · ${t.refDays(refDays)}` : ""
      }${
        lead.partner_void_reason
          ? ` · ${t.notCounted(label(leadVoidDict, lead.partner_void_reason as VoidReason, locale))}`
          : ""
      }`
    : lead.partner_code
      ? t.partnerMissing(lead.partner_code)
      : null;

  const ip = await requestIp();
  await record("lead.viewed", {
    actorStaffId: staff.id,
    targetType: "lead",
    targetId: lead.id,
    ip,
  });

  // Чужой взятый лид менеджеру не показывается — ни списком, ни по прямой
  // ссылке: адрес лида легко переслать, и без этой проверки правило
  // держалось бы только на том, что ссылку никто не сохранил.
  // Но и не голым 404: 29.10.2026 Дина держала открытым свободный лид,
  // Эльдар взял его, и каждое её нажатие давало «страница не найдена» —
  // для человека это сломанная панель. Кто взял, не говорим, как и бот.
  if (!canSeeLead(lead, staff)) {
    return (
      <AdminShell staff={staff}>
        <Link href="/admin" className="text-sm text-muted hover:text-text">
          {t.back}
        </Link>
        <p className="mt-4 rounded-xl border border-gold/30 bg-gold/10 px-4 py-2.5 text-sm text-gold">
          {t.takenByOther}
        </p>
      </AdminShell>
    );
  }

  const mine = canEdit(lead, staff);
  // Итог «Промокод или кто привёл» (savePartnerAction → ?pr=).
  const promoText = (code: string): string =>
    ({
      ok: t.promoOk,
      void: t.promoVoid,
      not_found: t.promoNotFound,
      already: t.promoAlready,
      forbidden: t.promoForbidden,
      empty: t.promoEmpty,
    })[code] ?? t.promoFailed;
  // Контакт и переписка свободного лида — только после «Взять себе», и
  // руководителю тоже: он в очереди наравне со всеми. Владелец — вне её.
  const reveals = canReveal(lead, staff);
  const free = !lead.assigned_staff_id;
  const decides = approves(staff.role);

  const [transfer, colleagues, queue] = await Promise.all([
    openTransferFor(lead.id),
    mine || decides ? activeStaff() : Promise.resolve([]),
    free ? queueState(lead.id) : Promise.resolve({ offers: [], openedAt: null, fairShare: false }),
  ]);
  // Ночной лид — с потолком равной доли: тот, кто свою долю уже взял, не
  // должен видеть ник и писать клиенту в обход кнопки. Владельцу и «Без
  // лимита лидов» потолка нет (nightShareFor).
  const share = free && queue.fairShare ? await nightShareFor(staff) : null;

  /**
   * Очередь по свободному лиду — с точки зрения того, кто смотрит.
   *
   * Ник клиента в Telegram на этой странице виден всем, кто видит лид. Пока
   * лид в очереди у другого, это лазейка ровно в обход очереди: увидел ник —
   * написал клиенту сам, не нажимая «Взять». Поэтому ник скрыт от всех, кроме
   * того, чья сейчас очередь, и владельца.
   */
  const turn = mayTake({
    office: staff.office,
    role: staff.role,
    staffId: staff.id,
    offers: queue.offers,
    openedAt: queue.openedAt,
    now: new Date(),
    share,
    waitingSince: queue.openedAt,
  });
  const offer = queue.offers.find((o) => o.outcome === null && Date.parse(o.expiresAt) > Date.now()) ?? null;
  const hideHandle = free && !turn.ok;
  const holderName = offer ? (colleagues.find((c) => c.id === offer.staffId)?.display_name ?? null) : null;
  const canHandOver = (mine && !free) || (decides && !free);

  // Контакт достаётся только по явному действию — и каждое такое
  // получение попадает в журнал отдельной строкой.
  const contact = wantsContact === "1" ? await revealContact(lead.id, staff, ip) : null;
  const isClaudery = lead.source === "claudery";
  const dialog = contact && sharedServices && reveals && isClaudery
    ? await clauderyContact(lead).catch(() => null) : null;
  const idOnly = /^tg:\d+$/.test(contact?.handle?.trim() ?? "");
  const nick = dialog ? dialog.nick : telegramNick(lead.tg_username) ?? telegramNick(contact?.handle);
  const notes = isClaudery ? orderNotes(lead.notes) : lead.notes;

  // Ссылка «написать в один тап» живёт здесь, а не в брифе Telegram, куда
  // она уходила раньше. Смысл её от переезда не изменился: менеджер читает
  // карточку с телефона, и «скопировать ник, открыть поиск, вставить,
  // найти» — четыре действия, на каждом из которых лид ждёт ещё пять минут.
  // Изменилось то, что до неё нужно дойти через раскрытие контакта, а оно
  // записано в журнал.
  const contactView = !contact ? null : isClaudery || idOnly
    ? nick ? contactLink({ contact_handle: nick, contact_kind: "telegram" }) : { label: lead.contact_name || t.client, url: null }
    : contactLink({ contact_handle: contact.handle, contact_kind: contact.kind });
  // Переписка — тем же порядком, что и контакт: только по явному нажатию и
  // только владельцу, каждое чтение отдельной строкой в журнале.
  const transcript =
    wantsTranscript === "1" ? await revealTranscript(lead.id, staff, ip) : null;

  // «Написать клиенту в бот» — только если клиент сам писал боту студии и
  // контакт этому человеку открыт (lib/qualify/bot-inbox-store.ts).
  const botChat = !isClaudery && sharedServices && reveals && lead.tg_username ? await botChatOf(lead.tg_username).catch(() => null) : null;

  const [reminders, messages, talk, deal] = await Promise.all([
    remindersFor(lead.id),
    messagesFor(lead.id),
    // Первичка по касанию: есть только у лидов, которые мы завели сами,
    // написав владельцу сайта первыми.
    sharedServices ? talkForLead(lead.id) : null,
    // Ступени продажи — те же правила, что на «Главной» (lib/admin/sales-stages).
    dealForLead(lead.id).catch(() => null),
  ]);
  const ss = pick(salesStagesDict, locale);
  const marked = markResultText(markResult, ss);
  const open = reminders.filter((item) => !item.done_at);
  const next = nextStepOf(reminders);

  // Лента (lib/admin/lead-timeline): переписка касания — только тому, за кем
  // лид, как было у «Первички по касанию»; напоминания — ему же.
  const talkMine = talk && mine ? talk : null;
  const nameOf = (id: string | null) => (id ? (colleagues.find((c) => c.id === id)?.display_name ?? null) : null);
  const timeline = buildTimeline({
    created: lead.created_at,
    touch: talkMine?.lines ?? [],
    notes: messages.map((m) => ({
      id: m.id,
      at: m.created_at,
      author: m.author_name,
      admin: m.author_role === "admin",
      own: m.author_staff_id === staff.id,
      body: m.body,
      edited: Boolean(m.edited_at),
    })),
    events: [
      ...stageEvents(deal).map((item) =>
        item.type === "event" && item.event.kind === "stage" ? { ...item, event: { ...item.event, by: nameOf(item.event.by) } } : item,
      ),
      ...(mine ? reminderEvents(reminders) : []),
    ],
  });
  // Ответить клиенту с рабочего аккаунта — только своему разговору не «Написал сам».
  const channels = channelsOf({ touch: Boolean(talkMine?.from), bot: Boolean(botChat) });

  return (
    <AdminShell staff={staff}>
      <Link href="/admin" className="text-sm text-muted hover:text-text">
        {t.back}
      </Link>

      {result ? (
        <p
          data-result={result === "ok" || result === "bot_sent" ? "ok" : "warn"}
          className={`mt-4 rounded-xl border px-4 py-2.5 text-sm ${
            result === "ok" || result === "bot_sent"
              ? "border-green/30 bg-green/10 text-green"
              : "border-gold/30 bg-gold/10 text-gold"
          }`}
        >
          {tr(
            Object.hasOwn(leadResultDict, result)
              ? leadResultDict[result as keyof typeof leadResultDict]
              : leadResultDict.failed,
            locale,
          )}
        </p>
      ) : null}

      {/* Очередь — там, где решают, брать ли лид. Кому лид предложен,
          видит только владелец: остальным имя ни к чему, кроме спора. */}
      {free && offer && offer.staffId === staff.id ? (
        <p className="mt-4 rounded-lg border border-green/30 bg-green/5 px-4 py-3 text-sm text-green">
          {t.yourTurn(clock(offer.expiresAt, staff.office ?? "uz_ge"))}{" "}
          <HelpHint topic={helpAnchor("/admin", "queue")} label={t.queueHelp} />
        </p>
      ) : free && offer && staff.role === "admin" ? (
        <p className="mt-4 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm text-muted">
          {t.adminQueue(holderName ?? t.someone, clock(offer.expiresAt, staff.office ?? "uz_ge"))}
        </p>
      ) : hideHandle && !turn.ok && turn.reason === "share" ? (
        <p className="mt-4 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm text-muted">
          {t.shareBanner}
        </p>
      ) : hideHandle ? (
        <p className="mt-4 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm text-muted">
          {t.hiddenBanner}{" "}
          <HelpHint topic={helpAnchor("/admin", "queue")} label={t.queueHelp} />
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="font-mono text-xl">{lead.request_no ?? lead.id.slice(0, 8)}</h1>
        <span className="text-sm text-muted">{when(lead.created_at)}</span>
        <span className="rounded bg-surface-2 px-2 py-0.5 font-mono text-xs text-faint">
          {lead.grade} · {lead.score}
        </span>
        {lead.discount_granted ? (
          <span className="rounded bg-gold/15 px-2 py-0.5 text-xs text-gold">
            {tr(leadDiscountDict[lead.discount_reason ?? "promise"], locale)}
          </span>
        ) : null}
      </div>

      {/* ── Владение ────────────────────────────────────────────────── */}
      <section className="mt-6 rounded-xl border border-line bg-surface px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div>
            <p className="flex items-center gap-2 text-xs uppercase tracking-wider text-faint">
              {t.owner}
              <HelpHint topic={helpAnchor("/admin", "take")} label={t.takeHelp} />
            </p>
            <p className="mt-1 text-sm">
              {lead.assigned_to ?? t.nobody}
              {lead.assigned_at ? (
                <span className="ml-2 text-xs text-faint">{t.since(when(lead.assigned_at))}</span>
              ) : null}
            </p>
          </div>

          <div className="ml-auto flex flex-wrap gap-2">
            {free ? (
              <form action={take}>
                <input type="hidden" name="lead" value={lead.id} />
                <button type="submit" className="rounded-lg bg-green px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-green-dim">
                  {t.take}
                </button>
              </form>
            ) : null}

            {mine && !free ? (
              <form action={release}>
                <input type="hidden" name="lead" value={lead.id} />
                <button type="submit" className={BUTTON}>
                  {t.release}
                </button>
              </form>
            ) : null}

            {/* «🗑 Мусор» — не лид вовсе (спам, проверка): удаляется целиком.
                Менеджеру — ничей и свой (lib/admin/lead-trash.ts, mayTrash). */}
            {mayTrash(staff, { assigned_staff_id: lead.assigned_staff_id ?? null }) ? (
              <TrashButton
                action={trashFromCard}
                leadId={lead.id}
                confirm={sortT.trashConfirm}
                className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-200 transition hover:border-red-400/60"
              >
                {sortT.trash}
              </TrashButton>
            ) : null}
          </div>
        </div>

        {/* ── Передача ────────────────────────────────────────────────
            Менеджер просит, руководитель и владелец решают. Лид не двигается,
            пока решения нет: иначе отказ пришлось бы откатывать, а лид всё
            это время висел бы между двумя людьми. */}
        {transfer ? (
          <div className="mt-4 border-t border-line-soft pt-4">
            <p className="text-xs uppercase tracking-wider text-gold">
              {t.transfer} · {tr(leadTransferStatusDict[transfer.status], locale)}
            </p>
            <p className="mt-1 text-sm">
              {transfer.from_name ?? "—"} → {transfer.to_name ?? "—"}
            </p>
            {transfer.note ? (
              <p className="mt-1 text-xs text-muted">{transfer.note}</p>
            ) : null}
            <p className="mt-1 text-xs text-faint">
              {t.requestedBy(transfer.requested_name ?? "—", when(transfer.created_at))}
            </p>

            {decides ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <form action={decideTransferAction}>
                  <input type="hidden" name="lead" value={lead.id} />
                  <input type="hidden" name="transfer" value={transfer.id} />
                  <input type="hidden" name="decision" value="approved" />
                  <button
                    type="submit"
                    className="rounded-lg bg-green px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-green-dim"
                  >
                    {t.approve}
                  </button>
                </form>
                <form action={decideTransferAction}>
                  <input type="hidden" name="lead" value={lead.id} />
                  <input type="hidden" name="transfer" value={transfer.id} />
                  <input type="hidden" name="decision" value="declined" />
                  <button type="submit" className={BUTTON}>
                    {t.decline}
                  </button>
                </form>
              </div>
            ) : (
              <p className="mt-2 text-xs text-faint">
                {t.waitingDecision}
              </p>
            )}
          </div>
        ) : canHandOver ? (
          <form
            action={askTransfer}
            className="mt-4 flex flex-wrap items-center gap-2 border-t border-line-soft pt-4"
          >
            <input type="hidden" name="lead" value={lead.id} />
            <span className="flex items-center gap-2 text-xs uppercase tracking-wider text-faint">
              {t.handOver}
              <HelpHint topic={helpAnchor("/admin", "transfer")} label={t.transferHelp} />
            </span>
            <select
              name="to"
              required
              defaultValue=""
              className="rounded-lg border border-line bg-ink px-2 py-1.5 text-xs text-text outline-none focus:border-green/50"
            >
              <option value="" disabled>
                {t.toWhom}
              </option>
              {colleagues
                .filter((person) => person.id !== lead.assigned_staff_id)
                .map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.display_name}
                  </option>
                ))}
            </select>
            <input
              name="note"
              maxLength={500}
              placeholder={t.whyHandOver}
              className="w-48 rounded-lg border border-line bg-ink px-2 py-1.5 text-xs text-text outline-none focus:border-green/50"
            />
            <button type="submit" className={BUTTON}>
              {decides ? t.handOver : t.askHandOver}
            </button>
            {decides ? null : (
              <span className="text-xs text-faint">{t.approvedBy}</span>
            )}
          </form>
        ) : null}

        {mine ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line-soft pt-4">
            <span className="text-xs uppercase tracking-wider text-faint">{t.status}</span>
            {/* «Новый» — только у свободного лида: у закреплённого он
                значил бы «новый, но чей-то». Отпустить — «Вернуть в очередь». */}
            {STATUSES.filter((value) => value !== "new" || !lead.assigned_staff_id).map((value) => (
              <form key={value} action={changeStatus}>
                <input type="hidden" name="lead" value={lead.id} />
                <input type="hidden" name="status" value={value} />
                <button
                  type="submit"
                  disabled={lead.status === value}
                  className={`rounded-lg border px-3 py-1.5 text-xs transition ${
                    lead.status === value
                      ? "border-green/40 bg-green/10 text-green"
                      : "border-line bg-surface-2 text-muted hover:text-text"
                  }`}
                >
                  {label(leadStatusDict, value, locale)}
                </button>
              </form>
            ))}
            {lead.status === "lost" && lead.tidy_auto_lost_at ? (
              <p className="w-full text-xs text-gold">{t.autoLost(when(lead.tidy_auto_lost_at))}</p>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* ── Контакт ─────────────────────────────────────────────────── */}
      <section id="client-contact" className="mt-4 scroll-mt-24 rounded-xl border border-line bg-surface px-5 py-4">
        <p className="flex items-center gap-2 text-xs uppercase tracking-wider text-faint">
          {t.contact}
          <HelpHint topic={helpAnchor("/admin", "card")} label={t.contactHelp} />
        </p>

        {contact && contactView ? (
          <>
            {contactView.url ? (
              <a
                href={contactView.url}
                // Внешняя вкладка только для веб-адресов: tel: и mailto:
                // передаются приложению, и пустая вкладка после них — мусор,
                // который менеджер закрывает руками после каждого лида.
                {...(contactView.url.startsWith("http")
                  ? { target: "_blank", rel: "noreferrer noopener" }
                  : {})}
                className="mt-1 inline-flex min-h-11 max-w-full items-center break-all font-mono text-sm text-green underline underline-offset-4 hover:text-white"
              >
                {contactView.label}
              </a>
            ) : (
              <p className="mt-2 break-words text-base font-semibold text-text">
                {isClaudery || contact.handle?.trim() ? contactView.label : t.contactNone}
              </p>
            )}
            {(isClaudery || idOnly) && !nick ? (
              <p className="mt-1 text-sm text-muted">{dialog && !dialog.checked ? ct.unchecked : ct.noNick}</p>
            ) : null}
            {dialog ? <ClauderyReply key={lead.id} leadId={lead.id} /> :
              isClaudery && !nick ? <p className="mt-2 text-sm text-gold">{ct.noChat}</p> : null}
            <p className="mt-1 text-xs text-faint">
              {contact.kind ? label(leadContactKindDict, contact.kind, locale) : t.kindUnknown} ·{" "}
              {t.viewLogged}
            </p>
          </>
        ) : reveals ? (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <form action={revealContactAction}>
              <input type="hidden" name="lead" value={lead.id} />
              <button type="submit" className={BUTTON}>
                {t.showContact}
              </button>
            </form>
            <span className="text-xs text-faint">
              {lead.contact_revealed_at
                ? t.lastOpened(when(lead.contact_revealed_at))
                : t.neverOpened}
            </span>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">
            {free
              ? t.takeForContact
              : t.heldByOther}
          </p>
        )}
      </section>

      {/* ── Ступени продажи ─────────────────────────────────────────── */}
      <section id="stages" className="mt-4 scroll-mt-24 rounded-xl border border-line bg-surface px-5 py-4">
        <p className="flex items-center gap-2 text-xs uppercase tracking-wider text-faint">
          {ss.marksTitle}
          <HelpHint topic={helpAnchor("/admin", "sales-marks")} label={ss.marksTitle} />
        </p>
        {marked ? (
          <p role="status" className={`mt-2 text-sm ${marked.ok ? "text-green" : "text-gold"}`}>
            {marked.text}
          </p>
        ) : null}
        <ol className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
          {STAGES.map((st) => {
            const inner = (
              <>
                {deal?.at[st] ? "✓" : "·"} {ss[st]}
                {deal?.at[st] ? <span className="text-xs text-faint"> — {when(deal.at[st] as string)}</span> : null}
                {st === "priced" && deal?.priceUsd && seesStagesMoney(staff.role) ? (
                  <span className="text-xs text-gold"> · ${deal.priceUsd}</span>
                ) : null}
              </>
            );
            // Пройденную ступень снимают нажатием, если отметилась по ошибке
            // (владелец, 05.11.2026); права — как у отметок (mine).
            return (
              <li key={st} className={deal?.at[st] ? "text-text" : "text-faint"}>
                {mine && deal?.at[st] && isUndoStage(st) ? (
                  <StageUndo
                    stage={st}
                    leadId={lead.id}
                    prospectId={null}
                    back={`/admin/leads/${lead.id}`}
                    confirm={ss.undoConfirm(ss[st])}
                    title={ss.undoTitle}
                    className="-mx-1 inline-flex min-h-9 items-baseline rounded-md px-1 text-left underline decoration-dotted decoration-faint underline-offset-4 transition hover:bg-surface-2"
                  >
                    {inner}
                  </StageUndo>
                ) : (
                  inner
                )}
              </li>
            );
          })}
        </ol>
        {mine ? (
          <div className="mt-3 flex flex-wrap items-start gap-2">
            {!deal?.at.interest ? <InterestButton leadId={lead.id} prospectId={null} back={`/admin/leads/${lead.id}`} s={ss} /> : null}
            <ShownButton leadId={lead.id} prospectId={null} back={`/admin/leads/${lead.id}`} s={ss} />
            <PricedButton leadId={lead.id} prospectId={null} back={`/admin/leads/${lead.id}`} s={ss} />
          </div>
        ) : null}
      </section>

      {/* ── Лента ─────────────────────────────────────────────────────
          Владелец, 25.10.2026: одна лента и одно поле ответа вместо
          «Первички по касанию», «Переписки с клиентом» и «Обсуждения»
          (components/admin/lead-timeline.tsx). Кто что видит — как было у
          каждого блока: переписку касания и напоминания — тот, за кем лид;
          обсуждение и ступени — все; переписку из чата — по кнопке, с
          записью в журнал. Старые ссылки (#talk, #transcript, #thread,
          #botwrite: бот, «Главная») ведут сюда же. */}
      <section id="talk" className="mt-4 scroll-mt-24 rounded-xl border border-line bg-surface px-5 py-4">
        <span id="transcript" className="block scroll-mt-24" aria-hidden />
        <span id="thread" className="block scroll-mt-24" aria-hidden />
        <span id="botwrite" className="block scroll-mt-24" aria-hidden />
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="flex items-center gap-2 text-xs uppercase tracking-wider text-faint">
            {t.timeline}
            <HelpHint topic={helpAnchor("/admin", "timeline")} label={t.timeline} />
          </p>
          {talkMine ? <span className="font-mono text-xs text-blue-soft">{talkMine.host}</span> : null}
          {talkMine ? (
            <span
              className={`ml-auto rounded-full border px-2 py-0.5 text-xs ${
                talkMine.aiHandling ? "border-green/40 bg-green/10 text-green" : "border-gold/40 bg-gold/10 text-gold"
              }`}
            >
              {talkMine.aiHandling ? t.aiAnswers : t.youAnswer(talkMine.handoverReason ?? "")}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-xs text-faint">{t.timelineHint}</p>

        <LeadTimeline
          leadId={lead.id}
          prospectId={talkMine ? talkMine.prospectId : null}
          initial={timeline}
          channels={channels}
          from={talkMine?.from ? t.from(talkMine.from.label, talkMine.from.handle) : null}
          aiHandling={talkMine ? talkMine.aiHandling : false}
          quick={talkMine ? talkMine.quick : []}
          limits={{ touch: STAFF_REPLY_MAX, bot: BOT_WRITE_MAX, note: MAX_BODY }}
          chat={
            transcript ? (
              transcript.length ? (
                <div className="mt-3 rounded-lg border border-line-soft px-3 py-3">
                  <p className="text-xs text-faint">{isClaudery ? "Claudery" : t.chatEarlier}</p>
                  <div className="mt-2 flex flex-col gap-3">
                    {transcript.map((line, i) => (
                      <div
                        key={i}
                        className={
                          line.role === "user"
                            ? "max-w-[85%] self-start rounded-xl rounded-bl-sm bg-surface-2 px-4 py-2.5"
                            : "max-w-[85%] self-end rounded-xl rounded-br-sm border border-line px-4 py-2.5"
                        }
                      >
                        <p className="text-[0.7rem] uppercase tracking-wider text-faint">
                          {line.role === "user" ? t.client : isClaudery ? "Claudery" : t.assistant}
                        </p>
                        {/* whitespace-pre-wrap: человек писал абзацами, и склеенный
                            в одну строку разговор читается вдвое дольше. */}
                        <p className="mt-1 whitespace-pre-wrap text-sm text-text">{line.content}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-faint">{t.viewLogged}</p>
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted">{t.noTranscript}</p>
              )
            ) : reveals ? (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <form action={revealTranscriptAction}>
                  <input type="hidden" name="lead" value={lead.id} />
                  <button type="submit" className={BUTTON}>
                    {t.showTranscript}
                  </button>
                </form>
                <span className="text-xs text-faint">{t.transcriptHint}</span>
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted">{free ? t.takeForTranscript : t.heldByOther}</p>
            )
          }
        />

        {talkMine ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {talkMine.aiHandling ? (
              <>
                <form action={takeOverTalkAction}>
                  <input type="hidden" name="lead" value={lead.id} />
                  <input type="hidden" name="prospect" value={talkMine.prospectId} />
                  <button type="submit" className={BUTTON}>
                    {t.takeOverTalk}
                  </button>
                </form>
                <span className="text-xs text-faint">{t.aiNote}</span>
              </>
            ) : talkMine.target ? (
              <>
                <a
                  href={`https://t.me/${talkMine.target.replace(/^@/, "")}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={BUTTON}
                >
                  {t.openTelegram}
                </a>
                <span className="text-xs text-faint">
                  {talkMine.from ? t.telegramFrom(t.from(talkMine.from.label, talkMine.from.handle)) : t.telegramNote}
                </span>
              </>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* ── Напоминания ─────────────────────────────────────────────── */}
      {mine ? (
        <section className="mt-4 rounded-xl border border-line bg-surface px-5 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <p className="flex items-center gap-2 text-xs uppercase tracking-wider text-faint">
              {t.reminders}
              <HelpHint topic={helpAnchor("/admin", "reminders")} label={t.remindersHelp} />
            </p>
            <form action={toggleAutoReminder} className="ml-auto">
              <input type="hidden" name="lead" value={lead.id} />
              <input type="hidden" name="enabled" value={lead.auto_reminder ? "0" : "1"} />
              <button type="submit" className={BUTTON}>
                {lead.auto_reminder ? t.autoOff : t.autoOn}
              </button>
            </form>
          </div>

          {/* «Следующий шаг» — ближайшее открытое напоминание (lib/admin/next-step.ts). */}
          {next ? (
            <p className={`mt-3 text-sm font-medium ${Date.parse(next.due_at) < Date.now() ? "text-red-300" : "text-text"}`}>
              {t.nextStep(when(next.due_at), next.note)}
            </p>
          ) : lead.status === "taken" ? (
            <p className="mt-3 rounded-lg border border-gold/30 bg-gold/5 px-3 py-2 text-sm text-gold">{t.noNextStep}</p>
          ) : null}
          {open.length ? (
            <ul className="mt-3 space-y-2">
              {open.map((item) => (
                <li
                  key={item.id}
                  className={`flex flex-wrap items-center gap-3 rounded-lg border px-4 py-2.5 text-sm ${
                    item.attempts >= DELIVERY_GIVE_UP
                      ? "border-gold/40 bg-gold/10"
                      : Date.parse(item.due_at) < Date.now() && !item.sent_at
                        ? "border-blue/40 bg-blue/5"
                        : "border-line-soft bg-surface-2"
                  }`}
                >
                  <span className="font-mono text-xs text-blue-soft">{when(item.due_at)}</span>
                  <span className="text-muted">{item.note || t.noNote}</span>
                  {item.kind === "auto" ? (
                    <span className="rounded bg-line px-1.5 py-0.5 text-[11px] text-faint">
                      {t.auto}
                    </span>
                  ) : null}
                  {/* Три разных состояния, и их нельзя сливать. «Отправлено»
                      — дошло. «Просрочено» — время вышло, свип ещё пробует.
                      «Не доставлено» — свип сдался, и об этом нужно знать:
                      напоминание, которое молча не дошло, хуже, чем его
                      отсутствие, потому что человек на него рассчитывал. */}
                  {item.attempts >= DELIVERY_GIVE_UP ? (
                    <span className="text-[11px] font-semibold text-gold">
                      {t.undelivered(item.attempts)}
                    </span>
                  ) : item.sent_at ? (
                    <span className="text-[11px] text-faint">{t.sent}</span>
                  ) : Date.parse(item.due_at) < Date.now() ? (
                    <span className="text-[11px] text-blue-soft">{t.overdue}</span>
                  ) : null}
                  <form action={finishReminder} className="ml-auto">
                    <input type="hidden" name="lead" value={lead.id} />
                    <input type="hidden" name="reminder" value={item.id} />
                    <button type="submit" className="text-xs text-faint transition hover:text-green">
                      {t.done}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">{t.nothingPlanned}</p>
          )}

          <form action={addReminder} className="mt-4 flex flex-wrap items-center gap-2">
            <input type="hidden" name="lead" value={lead.id} />
            <label className="text-xs text-faint" htmlFor="hours">
              {t.remindIn}
            </label>
            <input
              id="hours"
              name="hours"
              type="number"
              min="0.5"
              max="8760"
              step="0.5"
              defaultValue="24"
              className="w-20 rounded-lg border border-line bg-surface-2 px-2 py-1.5 text-sm"
            />
            <span className="text-xs text-faint">{t.hoursUnit}</span>
            <input
              name="note"
              type="text"
              maxLength={300}
              placeholder={t.remindWhat}
              className="min-w-[12rem] flex-1 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-sm"
            />
            {/* Серая и неактивная, пока напоминание записывается: без этого
                нетерпеливое нажатие ставило одно и то же десятки раз. */}
            <SubmitButton pendingLabel={t.setting} base="rounded-lg px-3 py-1.5 text-xs" tone="quiet">
              {t.set}
            </SubmitButton>
          </form>
        </section>
      ) : null}

      {lead.opening_line ? (
        <p className="mt-6 max-w-3xl rounded-xl border border-line bg-surface px-5 py-4 text-sm leading-relaxed">
          {lead.opening_line}
        </p>
      ) : null}

      <dl className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t.who} value={lead.contact_name} />
        <Field label={t.company} value={lead.company} />
        {/* «Кто это»: агентство и блогер приводят клиентов сами — куда их завести (lib/admin/lead-party.ts). */}
        {partyOf(lead.party) !== "client" ? (
          <div data-lead-party>
            <dt className="text-xs uppercase tracking-wider text-faint">{tpy.party}</dt>
            <dd className="mt-1 text-sm">{tpy[partyOf(lead.party) as "agency" | "blogger"]}</dd>
            <dd className="mt-1 text-xs leading-relaxed text-muted">
              {partyOf(lead.party) === "agency" ? tpy.hintAgency : tpy.hintBlogger}{" "}
              {opens(staff, PARTY_HOME[partyOf(lead.party) as "agency" | "blogger"]) ? (
                <Link href={PARTY_HOME[partyOf(lead.party) as "agency" | "blogger"]} className="text-blue-soft hover:underline">
                  {partyOf(lead.party) === "agency" ? tpy.openAgencies : tpy.openPartners} →
                </Link>
              ) : null}
            </dd>
          </div>
        ) : null}
        {/* Ничей лид — поле «Промокод или кто привёл»: клиент назвал промокод
            менеджеру (lib/partners/store.ts, assignLeadPartner). */}
        {!sharedServices ? null : mine && !lead.partner_id ? (
          <div id="partner" className="scroll-mt-24">
            <dt className="text-xs uppercase tracking-wider text-faint">{t.promoLabel}</dt>
            <dd className="mt-1">
              {/* Код без партнёра (ссылка с чужим кодом) — видно, что было. */}
              {partnerLabel ? <p className="mb-1 text-sm text-muted">{partnerLabel}</p> : null}
              <form action={savePartnerAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="lead" value={lead.id} />
                <input
                  name="promo"
                  maxLength={80}
                  placeholder={t.promoPlaceholder}
                  aria-label={t.promoLabel}
                  autoCapitalize="characters"
                  className="w-40 rounded-lg border border-line bg-surface-2 px-3 py-1.5 font-mono text-sm"
                />
                <SubmitButton pendingLabel={t.promoSaving} base="rounded-lg px-3 py-1.5 text-xs" tone="quiet">
                  {t.promoSave}
                </SubmitButton>
              </form>
              <p
                data-result={promoResult ? "warn" : undefined}
                className={`mt-1 text-xs ${promoResult ? "text-gold" : "text-faint"}`}
              >
                {promoResult ? promoText(promoResult) : t.promoHint}
              </p>
            </dd>
          </div>
        ) : (
          <div id="partner" className="scroll-mt-24">
            <dt className="text-xs uppercase tracking-wider text-faint">{t.partner}</dt>
            <dd className="mt-1 text-sm">{partnerLabel || "—"}</dd>
            {promoResult ? (
              <dd
                data-result={promoResult === "ok" ? "ok" : "warn"}
                className={`mt-1 text-xs ${promoResult === "ok" ? "text-green" : "text-gold"}`}
              >
                {promoText(promoResult)}
              </dd>
            ) : null}
          </div>
        )}
        {/* ИНН нужен только закреплению клиентов партнёром, а оно выключено
            (CLIENT_CLAIMS, владелец 05.11.2026): поле — только у лида, где ИНН уже вписан. */}
        {CLIENT_CLAIMS || lead.client_inn ? (
        <div id="inn" className="scroll-mt-24">
          <dt className="text-xs uppercase tracking-wider text-faint">{tc.innLabel}</dt>
          {mine ? (
            <dd className="mt-1">
              <form action={saveInnAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="lead" value={lead.id} />
                <input
                  name="inn"
                  inputMode="numeric"
                  maxLength={15}
                  defaultValue={lead.client_inn ?? ""}
                  placeholder="123456789"
                  aria-label={tc.innLabel}
                  className="w-36 rounded-lg border border-line bg-surface-2 px-3 py-1.5 font-mono text-sm"
                />
                <SubmitButton pendingLabel={tc.innSaving} base="rounded-lg px-3 py-1.5 text-xs" tone="quiet">
                  {tc.innSave}
                </SubmitButton>
              </form>
              <p className={`mt-1 text-xs ${innResult === "bad" || innResult === "forbidden" || innResult === "failed" ? "text-gold" : innResult ? "text-green" : "text-faint"}`}>
                {innResult === "bad"
                  ? tc.innBad
                  : innResult === "forbidden"
                    ? tc.innForbidden
                    : innResult === "client"
                      ? tc.innSavedClient
                      : innResult === "saved"
                        ? tc.innSaved
                        : tc.innHint}
              </p>
            </dd>
          ) : (
            <dd className="mt-1 font-mono text-sm">{lead.client_inn || "—"}</dd>
          )}
        </div>
        ) : null}
        <Field label={t.niche} value={lead.niche} />
        <Field
          label={t.services}
          value={lead.services?.length ? lead.services.join(", ") : null}
        />
        <Field
          label={t.budget}
          value={lead.budget ? label(leadBudgetDict, lead.budget, locale) : null}
        />
        <Field
          label={t.timing}
          value={lead.timing ? label(leadTimingDict, lead.timing, locale) : null}
        />
        <Field
          label={t.authority}
          value={lead.authority ? label(leadAuthorityDict, lead.authority, locale) : null}
        />
        <Field
          label={t.need}
          value={lead.need ? label(leadNeedDict, lead.need, locale) : null}
        />
        <Field
          label={t.expertise}
          value={lead.expertise ? label(leadExpertiseDict, lead.expertise, locale) : null}
        />
        <Field label={t.priority} value={label(leadPriorityDict, lead.priority, locale)} />
        <Field label={t.status} value={label(leadStatusDict, lead.status, locale)} />
        {/*
          «Откуда писал, во сколько, где» — теми же словами, что и в
          уведомлении: менеджер читает бриф в чате, а карточку открывает
          следом, и два разных описания одного и того же места сбивают.
        */}
        <Field label={t.wroteFrom} value={`${channelName(lead.source, locale)} · ${lead.locale}`} />
        <Field label={t.when} value={warsaw ? when(lead.created_at) : atTashkent(lead.created_at, locale)} />
        <Field
          label={t.where}
          value={
            [placeOf(lead2origin(lead), locale), refOf(lead2origin(lead), locale)].filter(Boolean).join(" · ") ||
            null
          }
        />
        <Field
          label={t.tgHandle}
          value={hideHandle ? t.handleHidden : usernameOf(dialog ? { tgUsername: dialog.nick } : lead2origin(lead))}
        />
      </dl>

      {summaryLines(lead.summary).length ? (
        <section className="mt-10">
          <h2 className="text-xs uppercase tracking-wider text-faint">{t.brief}</h2>
          <dl className="mt-3 max-w-3xl space-y-3">
            {summaryLines(lead.summary).map(([key, value]) => (
              <div key={key} className="rounded-xl border border-line bg-surface px-5 py-3">
                <dt className="font-mono text-xs text-faint">{key}</dt>
                <dd className="mt-1 text-sm leading-relaxed">{isClaudery && key === "client" && /^tg:\d+$/.test(value) ? lead.contact_name || t.client : value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {/* Смета считается из брифа сразу, без участия менеджера: новый
          сотрудник видит порог и потолок раньше, чем поднимет трубку. */}
      {quote ? (
        <section className="mt-10 max-w-3xl">
          <h2 className="text-xs uppercase tracking-wider text-faint">{t.quote}</h2>
          <QuoteCard quote={quote} locale={locale} />
        </section>
      ) : null}

      {notes ? (
        <section className="mt-8 max-w-3xl">
          <h2 className="text-xs uppercase tracking-wider text-faint">{t.notes}</h2>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{notes}</p>
        </section>
      ) : null}

      <p className="mt-10 max-w-2xl text-xs leading-relaxed text-faint">
        {t.footer}
      </p>
    </AdminShell>
  );
}
