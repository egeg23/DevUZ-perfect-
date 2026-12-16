import { wants } from "@/lib/admin/notify-prefs";
import { after } from "next/server";

import { record } from "@/lib/admin/audit";
import { sendBroadcasts } from "@/lib/admin/broadcast-store";
import { sendUserBroadcasts } from "@/lib/admin/bot-users-store";
import { preparePortionsInBackground, runPortions } from "@/lib/admin/portion-store";
import { feedStreams } from "@/lib/admin/stream-store";
import { broadcastDuePrototypes } from "@/lib/admin/prototype-claim-store";
import { runTaskSweep } from "@/lib/admin/task-store";
import { sendTeamNews } from "@/lib/admin/team-news";
import { sendMorningGreetings } from "@/lib/admin/morning-store";
import { runLeadTidy } from "@/lib/admin/lead-tidy-store";
import { runNoShowWeek } from "@/lib/admin/sales-stages-store";
import { refreshXp } from "@/lib/admin/levels-store";
import { runSilence } from "@/lib/admin/silence-store";
import { sendStaffReport } from "@/lib/admin/staff-report-store";
import { sendBotSubsReport } from "@/lib/admin/bot-subs-report-store";
import { deliverFriendGifts } from "@/lib/partners/friend-store";
import { checkCallhelperPayments, tellOwnerInvoices } from "@/lib/callhelper/billing-store";
import { sweepRecordings } from "@/lib/callhelper/rec-storage-store";
import { checkYandexBalance } from "@/lib/callhelper/yandex-balance-store";
import { checkClauderyPayments } from "@/lib/claudery/store";
import { checkSellerAiPayments } from "@/lib/seller-ai/shop-store";
import { sendHelperStats } from "@/lib/admin/helper-stats-store";
import { sendNoTelegram } from "@/lib/admin/no-telegram-store";
import { sendInstantOpenNote } from "@/lib/proto/instant/announce-store";
import { sendStaffWeek } from "@/lib/admin/staff-week-store";
import { runTraceMonth } from "@/lib/proto/trace-month-store";
import { sendNightReplies } from "@/lib/admin/night-replies-store";
import { sendPendingJobs } from "@/lib/careers/store";
import { sendNightInbox } from "@/lib/qualify/bot-inbox-store";
import { sendClientOutbox } from "@/lib/admin/client-outbox";
import { runMockupOffers } from "@/lib/admin/mockup-offer-run";
import { sendOfferDigest } from "@/lib/admin/mockup-offer-bot";
import { runProtoAutoClose } from "@/lib/proto/auto-close-store";
import { noteScanFinds, scanDatabase } from "@/lib/admin/mockup-scan-store";
import { sendBloggerInvites, sendInviteSummary } from "@/lib/admin/blogger-invite-store";
import { processPlaces, runDailySearches } from "@/lib/maps/store";
import { runFollowups } from "@/lib/admin/outreach-followup";
import { noteAutopilotTrouble, runAutopilot, sendAutopilotReport } from "@/lib/admin/autopilot-store";
import { leadSearchPass } from "@/lib/admin/lead-search-store";
import { refreshUxSnapshot } from "@/lib/analytics/ux-snapshot";
import { settleTurnoverDue } from "@/lib/partners/autopay";
import { pingPriorityLeads } from "@/lib/partners/priority-lead";
import { expireClients } from "@/lib/partners/store";
import { advanceQueues, redeliverLostCards } from "@/lib/admin/lead-queue-store";
import { DELIVERY_GIVE_UP } from "@/lib/admin/ownership";
import { recordFailure, recordSuccess } from "@/lib/admin/sweep-health";
import { runCoach } from "@/lib/admin/coach-store";
import { sweepOrders } from "@/lib/admin/order-sweep-run";
import { runTalks } from "@/lib/admin/outreach-talk-run";
import { runBossAsks } from "@/lib/admin/sales-after-reply-store";
import { runReviews } from "@/lib/talk/review-run";
import { runRazborShift } from "@/lib/razbor/shift-run";
import { runTenderShift } from "@/lib/razbor/tender-run";
import { runForeignPass } from "@/lib/razbor/foreign-run";
import { writeWantedLetters } from "@/lib/admin/letter-later";
import { runForeignBackfill, runMarketingArticles } from "@/lib/marketing/articles-run";
import { runOutsidePosts } from "@/lib/outside/run";
import { sendShiftReports, warnAboutSilentShifts } from "@/lib/admin/shift-reports";
import { sendScoutDigest } from "@/lib/scout/digest";
import { promoteStrongSignals } from "@/lib/scout/promote";
import { purgeExpiredSignals, resendUnnotifiedSignals } from "@/lib/scout/store";
import { readAllSources } from "@/lib/scout/tender-sources";
import { runTenderScan } from "@/lib/scout/tender-store";
import { esc, sendWithButtons, telegramReachable } from "@/lib/qualify/telegram";
import { serviceClient } from "@/lib/supabase";
import { banSweep } from "@/lib/admin/account-ban-sweep";
import { runAdsPass } from "@/lib/ads/run";
import { runDailyReports as runAiStaffReports } from "@/lib/ai-staff/report";
import { refreshInstagramTokens } from "@/lib/ai-staff/instagram";
import { bloggerPass } from "@/lib/bloggers/run";
import { refreshStudioToken } from "@/lib/bloggers/direct";
import { runTelegramAgent } from "@/lib/bloggers/tg-agent";
import { secretOk } from "@/lib/secret-ok";
import { pruneBell } from "@/lib/admin/bell-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Отправка созревших напоминаний.
 *
 * Дёргается таймером systemd с самого сервера, поэтому защищено не кукой, а
 * общим секретом в заголовке. Секрет не задан — endpoint отвечает отказом
 * всем подряд, включая таймер. Обратный порядок («нет секрета — пускаем
 * всех») выглядит удобнее ровно до того дня, когда переменная не доедет до
 * контейнера, и адрес окажется открыт наружу.
 *
 * За один проход отправляется не больше пачки: если база накопила тысячу
 * просроченных напоминаний, вывалить их разом в личку менеджеру — верный
 * способ добиться, чтобы он выключил уведомления от бота совсем.
 */
const BATCH = 25;

/**
 * Сколько раз пробовать доставить одно напоминание.
 *
 * Пометка «отправлено» ставится только после успеха — иначе первый же сбой
 * Telegram съедал бы напоминание навсегда. Обратная сторона: напоминание,
 * которое доставить нельзя в принципе (менеджер заблокировал бота), при
 * таймере в пять минут пересылалось бы вечно, каждый раз занимая место в
 * пачке из двадцати пяти и вытесняя те, что дошли бы.
 *
 * Пять попыток — это около получаса. Дальше свип перестаёт пробовать, а
 * панель показывает напоминание как недоставленное: молча уронить его в
 * тишину хуже, чем показать человеку, что до него не достучались.
 *
 * Значение живёт в lib/admin/ownership рядом с типом напоминания: карточка
 * должна рисовать «не доставлено» ровно тогда, когда свип сдался, и две
 * несвязанные константы разъехались бы при первой же правке.
 */
const MAX_ATTEMPTS = DELIVERY_GIVE_UP;

/**
 * Проход за раз — один.
 *
 * Таймер зовёт свип каждые пять минут и ждёт ответа минуту. 07.10.2026
 * сервер был занят сборкой, проход не укладывался в минуту, таймер уходил,
 * а проход продолжал работать; через пять минут поверх него начинался
 * следующий, потом ещё один — и каждый новый отнимал процессор у тех, что
 * ещё шли. Так сбой кормил сам себя. Пока один проход не закончил, второй
 * отвечает «занято» и не делает ничего: следующий таймер придёт сам.
 */
let sweeping = false;

export async function POST(request: Request) {
  const expected = process.env.REMINDER_SWEEP_SECRET;
  const provided = request.headers.get("x-devuz-sweep");

  if (!secretOk(provided, expected)) {
    return new Response("forbidden", { status: 403 });
  }

  // 200, а не 409: для таймера это не поломка, и красить его проход
  // «упавшим» незачем — упавшим считается тот, что не ответил вовсе.
  if (sweeping) return Response.json({ ok: false, busy: true, note: "предыдущий проход ещё идёт" });
  sweeping = true;
  try {
    return await sweep();
  } finally {
    sweeping = false;
  }
}

async function sweep(): Promise<Response> {
  const db = serviceClient();
  if (!db) {
    // Здоровье писать некуда — база и есть то, что недоступно. Отвечаем
    // честно, а таймер придёт через пять минут.
    return Response.json({ ok: false, error: "no-db" }, { status: 503 });
  }

  const now = new Date().toISOString();
  const { data, error } = await db
    .from("lead_reminders")
    .select("id, lead_id, staff_id, due_at, note, kind, attempts")
    .lte("due_at", now)
    .is("sent_at", null)
    .is("done_at", null)
    .is("cancelled_at", null)
    .lt("attempts", MAX_ATTEMPTS)
    .order("due_at", { ascending: true })
    .limit(BATCH);

  if (error) {
    console.error("reminders: не прочитал очередь", error.message);
    await recordFailure(`чтение очереди: ${error.message}`);
    return Response.json({ ok: false, error: "read" }, { status: 500 });
  }

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const reminder of data ?? []) {
    const [staff, lead] = await Promise.all([
      db
        .from("staff")
        .select("telegram_user_id, is_active, notify_off")
        .eq("id", reminder.staff_id as string)
        .maybeSingle(),
      db
        .from("leads")
        .select("request_no, company, contact_name, status")
        .eq("id", reminder.lead_id as string)
        .maybeSingle(),
    ]);

    // Сотрудник отключён — напоминание гасим, а не копим: слать в личку
    // человеку, у которого уже нет доступа к панели, незачем.
    if (!staff.data?.is_active) {
      await db
        .from("lead_reminders")
        .update({ cancelled_at: now })
        .eq("id", reminder.id as string);
      skipped += 1;
      continue;
    }

    // Галочка «Напоминания по лидам» снята: напоминание считаем отданным —
    // оно видно в карточке лида, — но в личку не шлём. Не копим: иначе
    // включённая обратно галочка обрушила бы на человека всё накопленное.
    if (!wants(staff.data.notify_off as string[] | null, "reminders")) {
      await db
        .from("lead_reminders")
        .update({ sent_at: new Date().toISOString() })
        .eq("id", reminder.id as string);
      skipped += 1;
      continue;
    }

    const who =
      (lead.data?.company as string | null) ||
      (lead.data?.contact_name as string | null) ||
      "без названия";
    const number = (lead.data?.request_no as string | null) ?? String(reminder.lead_id).slice(0, 8);

    // Кнопки прямо под напоминанием: разбирать его человек должен там, где
    // он его читает. «Открой панель, найди лид, отметь готово» — три
    // действия вместо одного, и после третьего раза их перестают делать.
    const ok = await sendWithButtons(
      staff.data.telegram_user_id as number,
      [
        "<b>Напоминание по лиду</b>",
        "",
        `<b>${esc(number)}</b> — ${esc(who)}`,
        reminder.note ? esc(String(reminder.note)) : "",
      ]
        .filter(Boolean)
        .join("\n"),
      [
        // «Открыть» — вход в карточку, а не просто ссылка: напоминание
        // читают с телефона, а браузер внутри Telegram держит свои куки
        // отдельно, и обычная ссылка каждый раз приводила на вход.
        { text: "Открыть", panel: `/admin/leads/${reminder.lead_id}` },
        { text: "+2 часа", callback_data: `rem:snooze:${reminder.id}` },
        { text: "Готово", callback_data: `rem:done:${reminder.id}` },
      ],
    );

    // Пометка «отправлено» ставится только после успеха. Иначе первый же
    // сбой Telegram молча съедал бы напоминание навсегда.
    if (!ok) {
      // До Telegram нет дороги вообще — напоминание не виновато, и попытку
      // ему не засчитываем: 26 сентября так были брошены два напоминания
      // после пяти проходов, пока сервер сутки не видел Telegram. Остальным
      // в этом проходе не дойти тем более.
      if (!(await telegramReachable())) {
        failed += 1;
        break;
      }
      await db
        .from("lead_reminders")
        .update({
          attempts: ((reminder.attempts as number | null) ?? 0) + 1,
          last_attempt_at: new Date().toISOString(),
        })
        .eq("id", reminder.id as string);
      failed += 1;
      continue;
    }

    await db
      .from("lead_reminders")
      .update({ sent_at: new Date().toISOString() })
      .eq("id", reminder.id as string);

    await record("reminder.sent", {
      actorStaffId: reminder.staff_id as string,
      targetType: "lead",
      targetId: reminder.lead_id as string,
      meta: { kind: reminder.kind, due_at: reminder.due_at },
    });

    sent += 1;
  }

  // Очередь на тёплые лиды — раньше всего тяжёлого ниже. Полчаса на лид —
  // это обещание, и если проход застрянет на смене разборов, лид простоит у
  // того, чьё время вышло, лишние минуты.
  const queue = await advanceQueues(new Date());
  if (queue.errors.length) console.error("очередь лидов:", queue.errors.join("; "));

  // Карточки, которые не дошли ни до кого, — досылаются, когда Telegram
  // снова отвечает. 25 сентября горячий лид с формы сутки пролежал ничьим:
  // карточка ушла в сбой связи, а повторять её было некому.
  const lost = await redeliverLostCards(new Date());
  if (lost.errors.length) console.error("досылка карточек:", lost.errors.join("; "));

  // Сильные сигналы скаута — в ту же очередь, сразу за ней: пост в чате
  // живёт часы, и ждать ему дольше пяти минут незачем.
  const scout = await promoteStrongSignals(new Date());
  if (scout.errors.length) console.error("сигналы скаута:", scout.errors.join("; "));

  // Порция дня касаний: раздача в 07:00, в личку с 09:00, отчёт в 18:00.
  // Письма к ней готовятся после ответа таймеру: обход сайта и модель — до
  // минуты на компанию, а таймер ждёт ответа шестьдесят секунд.
  // Автопоиск по картам: поиск раз в день с 06:00 — до раздачи порций, —
  // проверка найденных сайтов понемногу, после ответа таймеру.
  // Задачи команды: досылка того, что поставили ночью, и напоминания —
  // не взяли за 30 минут, час до срока, просрочено. Вне рабочего времени
  // проход ничего не делает — всё дождётся утра.
  const tasks = await runTaskSweep(new Date()).catch((error) => ({ assigned: 0, steps: 0, nudges: 0, errors: [String(error)] }));
  if (tasks.errors.length) console.error("задачи:", tasks.errors.join("; "));

  const maps = await runDailySearches(new Date());
  const portions = await runPortions(new Date());
  // Акция 48 часов после макета: условия клиенту, напоминания в 13:00 и за
  // 2 часа, конец срока; в 13:00 — список макетов владельцу и руководителю
  // (lib/admin/mockup-offer-run, mockup-offer-bot). В 09:00 и 15:00 — скан
  // базы на ссылки макетов, которые прошли мимо записи, и итог скана
  // владельцу, если что-то нашлось (lib/admin/mockup-scan-store).
  after(async () => {
    await scanDatabase(new Date()).catch((error) => console.error("скан макетов:", error));
    await runMockupOffers(new Date()).catch((error) => console.error("акция по макету:", error));
    await noteScanFinds(new Date()).catch((error) => console.error("скан макетов, итог:", error));
    await sendOfferDigest(new Date()).catch((error) => console.error("макеты клиентов, список:", error));
  });
  // Макет открыт 24 часа, потом — по паролю (lib/proto/auto-close): правилом,
  // без модели; тому, кто отправлял, — строка с кнопкой пароля.
  after(async () => {
    await runProtoAutoClose(new Date()).catch((error) => console.error("макеты, 24 часа:", error));
  });
  // Вечерний отчёт по сотрудникам — владельцу и руководителям, после того
  // как порция дня закрыта (lib/admin/staff-report-store).
  after(async () => {
    await sendStaffReport(new Date()).catch((error) => console.error("отчёт по сотрудникам:", error));
    // Кто сколько спросил помощника в боте — каждый день с 18:00
    // (lib/admin/helper-stats-store).
    await sendHelperStats(new Date()).catch((error) => console.error("помощник, сводка:", error));
    // Письма без Telegram — менеджеру утром по будням: WhatsApp или звонок
    // (lib/admin/no-telegram-store).
    await sendNoTelegram(new Date()).catch((error) => console.error("письма без телеграма:", error));
    // «Макет в боте открыт всем» — один раз каждому сотруднику
    // (lib/proto/instant/announce-store), днём.
    await sendInstantOpenNote(new Date()).catch((error) => console.error("макет в боте, уведомление:", error));
    // Подписчики бота за день — с 20:00 (lib/admin/bot-subs-report-store).
    await sendBotSubsReport(new Date()).catch((error) => console.error("подписчики бота, сводка:", error));
    // «Приведи друга»: друг оплатил — пригласившему сайт, владельцу и
    // руководителю строка, задача тому, кто вёл его лид; ночью — утром
    // (lib/partners/friend-store).
    await deliverFriendGifts(new Date()).catch((error) => console.error("приведи друга, подарки:", error));
    // Claudery: оплату счетов спрашиваем у Platega сами — уведомления её
    // магазина смотрят на AI-юриста (lib/claudery/store.ts).
    await checkClauderyPayments(new Date()).catch((error) => console.error("claudery, оплаты:", error));
    await checkCallhelperPayments(new Date()).catch((error) => console.error("callhelper, оплаты:", error));
    // Записи в хранилище DevUz: удалить те, у которых вышел срок хранения колл-центра.
    await sweepRecordings(new Date()).catch((error) => console.error("callhelper, срок записей:", error));
    // Счёт юрлица попросили ночью — строка владельцу утром (lib/callhelper/billing-store).
    await tellOwnerInvoices(new Date()).catch((error) => console.error("callhelper, счета юрлиц:", error));
    // Остаток Яндекс Облака раз в день, днём; денег на 3 дня — строка владельцу
    // (lib/callhelper/yandex-balance-store).
    await checkYandexBalance(new Date()).catch((error) => console.error("callhelper, баланс Яндекса:", error));
    // Seller AI: оплата в магазине Claudery — спросить Platega и сказать Seller AI (lib/seller-ai/shop-store.ts).
    await checkSellerAiPayments(new Date()).catch((error) => console.error("seller-ai, оплаты:", error));
  });
  after(async () => {
    // Дожим касаний — первым: он ограничен рабочими часами и тремя
    // сообщениями за проход, и ждать его за проверкой сайтов незачем.
    const followups = await runFollowups(new Date()).catch((error) => ({ queued: 0, errors: [String(error)] }));
    if (followups.errors.length) console.error("дожим:", followups.errors.join("; "));
    await processPlaces(new Date()).catch((error) => console.error("карты:", error));
    await preparePortionsInBackground(new Date()).catch((error) => console.error("порция:", error));
    // Поток «Получать лиды» — после порции: пока утренняя порция не ушла,
    // он и так ждёт. Письма к нему пишутся тут же, по одному.
    await feedStreams(new Date()).catch((error) => console.error("поток:", error));
  });

  // Объявления команде — отдельно от тяжёлого выше: они короткие, и ждать
  // за подготовкой писем им незачем. Каждому — один раз (lib/admin/team-news).
  // «Хотят прототип»: автор касания не взял за полчаса — всей команде.
  after(async () => {
    await broadcastDuePrototypes(new Date()).catch((error) => console.error("прототип:", error));
  });
  after(async () => {
    await sendTeamNews(new Date()).catch((error) => console.error("объявления:", error));
  });
  // Рассылки с «Главной»: назначенные на время и недошедшие с прошлого
  // прохода — каждому один раз, ночью только с галочкой (lib/admin/broadcast-store).
  after(async () => {
    await sendBroadcasts(new Date()).catch((error) => console.error("рассылка:", error));
    // Пользователям бота — порциями, не быстрее 25 в секунду.
    await sendUserBroadcasts(new Date()).catch((error) => console.error("рассылка пользователям:", error));
  });
  // «Доброе утро» сотрудникам по имени — каждый день с 09:00, каждому один
  // раз (lib/admin/morning-store).
  after(async () => {
    await sendMorningGreetings(new Date()).catch((error) => console.error("доброе утро:", error));
  });
  // Порядок в лидах: в 10:00 — вопрос по лидам «в работе» без движения,
  // забытые 21+ день — в «проиграли» (lib/admin/lead-tidy-store).
  after(async () => {
    await runLeadTidy(new Date()).catch((error) => console.error("порядок в лидах:", error));
  });
  // Сигнал о молчании: в 12:00 — тому, у кого за день ни касаний, ни
  // панели, в 15:00 — руководителям, кто молчит (lib/admin/silence-store).
  after(async () => {
    await runSilence(new Date()).catch((error) => console.error("молчание:", error));
  });
  // Понедельник 10:00 — руководителям и владельцу: кто за прошлую неделю не
  // показал клиенту ни одного макета (lib/admin/sales-stages-store).
  after(async () => {
    await runNoShowWeek(new Date()).catch((error) => console.error("показы макетов, неделя:", error));
  });
  // Файлы клиенту от бота студии (смета, КП картинками и PDF) — из базы, по
  // слову человека, без ночного окна (lib/admin/client-outbox).
  after(async () => {
    await sendClientOutbox().catch((error) => console.error("файлы клиенту:", error));
  });
  // С 08:00 — ответы клиентов за ночь одной сводкой тому, кто ведёт касание:
  // ночью строк нет (lib/admin/night-replies-store).
  after(async () => {
    await sendNightReplies(new Date()).catch((error) => console.error("ответы за ночь:", error));
    // Кто писал боту ночью — владельцу и руководителю, с «Ответить»
    // (lib/qualify/bot-inbox-store).
    await sendNightInbox(new Date()).catch((error) => console.error("обращения в бота за ночь:", error));
    // Отклики «Работа у нас», пришедшие ночью, — владельцу и руководителю
    // (lib/careers/store).
    await sendPendingJobs(new Date()).catch((error) => console.error("отклики на работу:", error));
  });
  // Понедельник 10:00 — владельцу и руководителю недельный отчёт по
  // сотрудникам с рекомендациями (lib/admin/staff-week-store).
  after(async () => {
    await sendStaffWeek(new Date()).catch((error) => console.error("сотрудники за неделю:", error));
  });
  // Раз в месяц — сайты клиентов, которым делали макет: нет ли там нашего
  // (lib/proto/trace-month-store). По три сайта за проход, отчёт —
  // владельцу и руководителю.
  after(async () => {
    await runTraceMonth(new Date()).catch((error) => console.error("сайты клиентов за месяц:", error));
  });
  // Колокольчик в шапке (lib/admin/bell-store): строки старше 30 дней — из
  // базы, не чаще раза в час (pruneBell помнит, когда чистил).
  after(async () => {
    await pruneBell(new Date()).catch((error) => console.error("колокольчик, чистка:", error));
  });
  // Уровни менеджеров — снимок очков раз в час (lib/admin/levels-store):
  // «Главная» читает одну строку, а не всю историю.
  after(async () => {
    await refreshXp(new Date()).catch((error) => console.error("уровни:", error));
  });
  // Приглашение «Работа с блогерами» с кнопками и итог владельцу в 18:00
  // (lib/admin/blogger-invite-store). Каждому — один раз, не ночью.
  after(async () => {
    await sendBloggerInvites(new Date()).catch((error) => console.error("приглашение:", error));
    await sendInviteSummary(new Date()).catch((error) => console.error("приглашение, итог:", error));
  });
  // Автопрогон касаний — своей очередью: до двух писем за проход, каждое до
  // минуты (проверка сайта по факту, модель), и ждать порцию и поток ему
  // незачем, как и им его (lib/admin/autopilot-store).
  after(async () => {
    const autopilot = await runAutopilot(new Date()).catch((error) => ({ queued: 0, dropped: [], errors: [String(error)] }));
    if (autopilot.errors.length) {
      console.error("автопрогон:", autopilot.errors.join("; "));
      await noteAutopilotTrouble(autopilot.errors).catch(() => undefined);
    }
    await sendAutopilotReport(new Date()).catch((error) => console.error("автопрогон, отчёт:", error));
  });
  // Снимок поведения посетителей из Метрики — раз в сутки
  // (lib/analytics/ux-snapshot.ts): где люди уходят и дошли ли до заявки.
  after(async () => {
    await refreshUxSnapshot(new Date()).catch((error) => console.error("снимок Метрики:", error));
  });
  // Рабочий аккаунт ограничен Telegram, ограничение продлено или снято —
  // всей команде в бот (lib/admin/account-ban-sweep.ts). Проверяет скаут
  // раз в час через @SpamBot; здесь — только кому и что сказать.
  after(async () => {
    await banSweep(Date.now()).catch((error) => console.error("ограничения аккаунтов:", error));
  });
  // Автопилот рекламы (lib/ads/run.ts): до трёх рекламных кабинетов за
  // проход, каждый раз в сутки, и недельный отчёт в понедельник. Флаг
  // ADS_AUTOPILOT выключен — один запрос к хранилищу секретов.
  after(async () => {
    const ads = await runAdsPass(new Date()).catch((error) => ({ synced: [{ error: String(error) }], reports: 0 }));
    const failed = ads.synced.filter((s) => s.error);
    if (failed.length) console.error("автопилот рекламы:", failed.map((s) => s.error).join("; "));
  });
  // ИИ-сотрудники: итоги дня владельцам клиентов в 19:00 по Ташкенту
  // (lib/ai-staff/report.ts). Сервис выключен или бота нет — один запрос.
  after(async () => {
    await runAiStaffReports(new Date()).catch((error) => console.error("ИИ-сотрудники, отчёт дня:", error));
    // Токены Instagram живут 60 дней — продлеваем за 15 дней до конца.
    // Нет приложения Meta в секретах — ни одного запроса.
    await refreshInstagramTokens(new Date()).catch((error) => console.error("ИИ-сотрудники, токены Instagram:", error));
  });
  // ИИ-сотрудник «Блогеры» (lib/bloggers/run.ts): оценить до трёх найденных
  // и, если очередь пуста, один поиск Firecrawl из своей дневной доли.
  // Агент выключен в панели — один запрос к настройкам.
  after(async () => {
    // Ответы блогерам в Telegram — первыми: человек ждёт ответа.
    const talks = await runTelegramAgent(new Date()).catch((error) => ({ errors: [String(error)] }));
    if (talks.errors.length) console.error("блогеры, переписка:", talks.errors.join("; "));
    const bloggers = await bloggerPass(new Date()).catch((error) => ({ errors: [String(error)] }));
    if (bloggers.errors.length) console.error("блогеры:", bloggers.errors.join("; "));
    // Токен Direct студии живёт 60 дней — продлеваем за 15 дней до конца.
    await refreshStudioToken(new Date()).catch((error) => console.error("блогеры, токен Instagram:", error));
  });
  // Поиск лидов через Firecrawl — своей очередью: до двух кредитов за проход
  // из дневного лимита (lib/firecrawl.ts), на контакты тех, кому писать
  // некуда, или на новые компании (lib/admin/lead-search.ts).
  after(async () => {
    const search = await leadSearchPass(new Date()).catch((error) => ({ errors: [String(error)] }));
    if (search.errors.length) console.error("поиск лидов:", search.errors.join("; "));
  });

  // Уборка просроченных сигналов скаута едет здесь же, а не отдельным
  // таймером. Своего расписания ей не нужно — она дешёвая и работает по
  // частичному индексу, — а лишний юнит systemd это лишняя вещь, которую
  // однажды забудут включить на новом сервере.
  const purged = await purgeExpiredSignals();

  // Досылка сигналов, которые Telegram не принял с первого раза. Тоже
  // здесь: своего расписания ей не нужно, а окно в сутки и предел попыток
  // не дают ей превратиться в рассылку.
  const resent = await resendUnnotifiedSignals();

  // Утренняя сводка скаута — тоже здесь, по той же причине: ей не нужен
  // свой таймер, ей нужен кто-то, кто ходит регулярно и посмотрит на часы.
  const digest = await sendScoutDigest();

  // Заявки на покупку — по той же причине здесь. Заявка, забытая без
  // счёта, и оплаченный заказ, которому нечего отдать, — это деньги, и
  // узнавать о них от самого покупателя значит узнавать слишком поздно.
  const orders = await sweepOrders();

  // Партнёры. Выплата с оборота заводится при записи платежа; здесь —
  // страховка, если та запись не дошла до конца (упал Telegram, оборвался
  // запрос). Дубля не будет: одна выплата на проект держится базой.
  // И закрепления клиентов, у которых вышел срок, — в «истекло», чтобы
  // компанию снова можно было закрепить.
  const partnerPayouts = await settleTurnoverDue().catch((error) => {
    console.error("партнёры, автовыплаты:", error);
    return 0;
  });
  const partnerClientsExpired = await expireClients(new Date()).catch(() => 0);
  // Ничьи лиды от партнёра — напомнить команде, пока кто-нибудь не возьмёт
  // (lib/partners/priority-lead.ts): каждые 15 минут в рабочее время.
  const partnerLeadPings = await pingPriorityLeads(new Date()).catch((error) => {
    console.error("партнёры, напоминания о лидах:", error);
    return 0;
  });

  // Рекомендации — здесь же: в понедельник утром недельные, каждое утро
  // дневные. Сам решает, пора ли; в остальные проходы возвращается сразу.
  const coach = await runCoach(new Date());
  if (coach.errors.length) console.error("coach:", coach.errors.join("; "));

  // Первичка по касаниям: клиент ответил на наше письмо — отвечает модель.
  // Здесь же, а не отдельным таймером: разговор не срочный, пять минут
  // задержки ему только на пользу, а лишний процесс на сервере — нет.
  const talks = await runTalks();
  if (talks.errors.length) console.error("касания:", talks.errors.join("; "));

  // «Руководитель успел посмотреть?» — один раз, через 2 дня после «передам
  // руководству», в рабочее время (lib/admin/sales-after-reply-store.ts).
  await runBossAsks().catch((error) => console.error("вопрос про руководителя:", error));

  // Надзиратель: разбор переписок, которые успокоились час назад и дольше.
  // После ответов, а не до: разговор, которому свип только что написал,
  // разбирать рано — он ещё идёт.
  const reviews = await runReviews();
  if (reviews.errors.length) console.error("разборы переписок:", reviews.errors.join("; "));

  // Ночная смена разборов. Переехала сюда с плановой сессии: у той не было
  // ни базы, ни репозитория, ни ключа модели, и три ночи подряд она
  // отрабатывала по полчаса, не оставляя следа. Сама решает, пора ли —
  // раз в сутки, в восемь утра по Ташкенту.
  //
  // После ответа таймеру: двенадцать сайтов с обходом и две статьи моделью —
  // это десять-пятнадцать минут, а таймер ждёт шестьдесят секунд. 22
  // сентября проходы в 08:05, 08:10 и 08:15 упали по таймауту, и отчёты
  // плановых смен ниже в эти минуты не уходили.
  after(async () => {
    const razbor = await runRazborShift(new Date()).catch((error) => ({ errors: [String(error)] }));
    if (razbor.errors.length) console.error("разборы:", razbor.errors.join("; "));
  });

  // Тендерный разбор недели: одна статья про ТЗ IT-закупки раз в неделю, в
  // тот же пул «Разборов» и тоже сразу на сайт. Сама решает, пора ли; свои
  // отметки, чтобы не спутать её отчёт с ежедневной сменой.
  after(async () => {
    const tender = await runTenderShift(new Date()).catch((error) => ({ errors: [String(error)] }));
    if (tender.errors.length) console.error("тендерный разбор:", tender.errors.join("; "));
  });

  // Письма автопрогона после ответа на «Здравствуйте» (LETTER_AFTER_REPLY):
  // скаут отметил, на каком языке ответили, — модель пишет здесь, в процессе
  // сайта. Нечего писать — один запрос в базу.
  after(async () => {
    const later = await writeWantedLetters(new Date()).catch((error) => {
      console.error("письма после ответа:", error);
      return null;
    });
    if (later?.handedOver) console.warn("письма после ответа: не написались, разговор человеку —", later.handedOver);
  });

  // Английские и польские версии разборов: по одному опубликованному
  // разбору на язык за проход, из его русской статьи (владелец, 10.10.2026:
  // «На английском давай тоже делать, там 404», «А в польской версии статей
  // вообще, русские показываются»). Нечего переводить — запрос в базу.
  after(async () => {
    const foreign = await runForeignPass(new Date()).catch((error) => ({ errors: [String(error)], failed: [] as string[] }));
    if (foreign.errors.length) console.error("разборы на других языках:", foreign.errors.join("; "));
    if (foreign.failed.length) console.warn("разборы на других языках не вышли:", foreign.failed.join("; "));
  });

  // Статьи о маркетинге: две в день, в 10:00 и 16:00 по Ташкенту, сразу на
  // сайт. Сама решает, пора ли; вызов модели — после ответа таймеру.
  after(async () => {
    const articles = await runMarketingArticles(new Date()).catch((error) => ({ errors: [String(error)] }));
    if (articles.errors.length) console.error("статьи о маркетинге:", articles.errors.join("; "));
  });

  // Английская и польская версии старых статей о маркетинге: по одной статье
  // за проход, до шести в день, днём (runForeignBackfill). Новая статья
  // получает их сразу в своём слоте.
  after(async () => {
    const backfill = await runForeignBackfill(new Date()).catch((error) => ({ errors: [String(error)], written: [], slug: null }));
    if (backfill.errors.length) console.warn("статьи о маркетинге en/pl не вышли:", backfill.errors.join("; "));
  });

  // Тендеры скаута: раз в 30 минут — открытые списки лотов etender и xarid
  // UZEX, наши (сайт, приложение, бот, ИС) — в scout_tenders и строкой в канал
  // скаута (lib/scout/tender-store.ts). После ответа таймеру: площадки
  // отвечают по 1–4 секунды, а страниц и карточек за проход — десяток.
  after(async () => {
    const tenders = await runTenderScan(new Date(), () => readAllSources(new Date())).catch((error) => ({ errors: [String(error)] }));
    if (tenders.errors.length) console.error("тендеры:", tenders.errors.join("; "));
  });

  // Статьи на площадках (vc.ru, Дзен, Tenchat): черновики раз в неделю, днём;
  // на каждом проходе — проверка одной-двух опубликованных (lib/outside/run.ts).
  after(async () => {
    const outside = await runOutsidePosts(new Date()).catch((error) => ({ errors: [String(error)] }));
    if (outside.errors.length) console.error("статьи на площадках:", outside.errors.join("; "));
  });

  // Отчёты плановых смен — владельцу. У смены нет токена бота, у свипа есть.
  // Сторож молчания идёт ПЕРЕД отправкой: тревога, поднятая сейчас, уходит
  // этим же проходом, а не через пять минут следующим.
  const silent = await warnAboutSilentShifts(new Date());
  const shifts = await sendShiftReports();

  // Проход считается неудачным, только если не дошло вообще ничего из
  // того, что пробовали. Одно недоставленное письмо при двадцати
  // доставленных — это заблокировавший бота менеджер, а не авария, и
  // будить владельца из-за него нельзя: разбуженный впустую перестаёт
  // читать эти сообщения к третьему разу.
  const attempted = sent + failed;
  if (attempted > 0 && sent === 0) {
    await recordFailure(`Telegram не принял ни одного из ${failed} напоминаний`);
  } else {
    await recordSuccess();
  }

  return Response.json({
    queue,
    lost,
    scout,
    maps,
    portions,
    tasks,
    coach,
    shifts,
    silent,
    talks,
    reviews,
    partnerPayouts,
    partnerClientsExpired,
    partnerLeadPings,
    ok: true,
    sent,
    skipped,
    failed,
    purged,
    resent,
    digest,
    orders,
    queued: (data ?? []).length,
  });
}
