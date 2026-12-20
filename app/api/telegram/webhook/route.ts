import { after } from "next/server";
import { withOffice } from "@/lib/admin/office-context";

import { botCopy } from "@/content/bot";
import { buyerBot } from "@/content/buyer-bot";
import { matchLocale, t, type Locale } from "@/lib/i18n";
import { runQualifyTurn } from "@/lib/qualify/engine";
import { botFlood, clipClientText, lastTurns } from "@/lib/qualify/bot-flood";
import {
  claimHandoff,
  forgetSession,
  localeFromToken,
  saveSession,
  sessionFor,
  startSession,
  type BotSession,
} from "@/lib/qualify/handoff";
import { loginCommand } from "@/lib/qualify/commands";
import { handlePartnerCommand, partnerCommand } from "@/lib/partners/bot";
import { CAREERS_PATH, careers } from "@/content/careers";
import { handleJobText, leaveJobMode } from "@/lib/careers/store";
import { FRIEND_START, friendCommand } from "@/lib/partners/friend";
import { handleFriend } from "@/lib/partners/friend-bot";
import { codeFromStart } from "@/lib/partners/rules";
import { countClick, touchChat, touchFor, type TelegramIdentity } from "@/lib/partners/store";
import { BIND_PREFIX, bindBuyer, buyerMessage } from "@/lib/store/buyer";
import { alreadyHandled } from "@/lib/qualify/seen-updates";
import {
  TELEGRAM_GRACE_MS,
  claimMinute,
  minuteClaimed,
  parseTelegramPayload,
  rememberMinuteClaim,
} from "@/lib/qualify/minute";
import { shouldMissPromise } from "@/lib/qualify/promise";
import {
  answerCallback,
  editMessage,
  handledLabel,
  markLeadCards,
  esc,
  markBriefHandled,
  sendForceReply,
  sendContactRequest,
  sendMessage,
  sendPlain,
  sendWithButtons,
  sendWithRows,
  setButtons,
  typingIndicator,
} from "@/lib/qualify/telegram";
import { PROTO_CALLBACK, PROTO_FIRST_MINUTES, protoMovedText, protoTakenLabel, protoTakerText, tashkentClock } from "@/lib/admin/prototype-claim";
import { takePrototype } from "@/lib/admin/prototype-claim-store";
import { serviceClient } from "@/lib/supabase";
import { record } from "@/lib/admin/audit";
import {
  completeReminder,
  setStatus,
  snoozeReminder,
  takeLead,
} from "@/lib/admin/ownership";
import { noteBotSeen } from "@/lib/admin/lead-queue-store";
import { lastBroadcastTo, noteBotUser } from "@/lib/admin/bot-users-store";
import { BROADCAST_NOTE, broadcastTurn } from "@/lib/admin/bot-users";
import { NO_MORE_WAIT, TIDY_CALLBACK, parseTidyCallback } from "@/lib/admin/lead-tidy";
import { answerTidy } from "@/lib/admin/lead-tidy-store";
import { findStaffByTelegram, issueLoginToken, staffByTelegramId, type Staff } from "@/lib/admin/session";
import { INSTANT_CB, INSTANT_START, beginInstant, greetInstant, handleInstantButton, handleInstantText, instantFromAddress, instantOpenFor, looksLikeAddress, type Ctx as InstantCtx } from "@/lib/proto/instant/bot";
import { realDeps as instantDeps } from "@/lib/proto/instant/bot-deps";
import { botLangOf } from "@/lib/proto/instant/store";
import { siteLocaleOf } from "@/lib/proto/instant/types";

/** Человек выбрал в боте арабский: язык ответов модели (владелец, 13.11.2026). */
const ARABIC_NOTE = "Человек выбрал в боте арабский язык. Отвечай только по-арабски (литературный арабский), даже если готовые фразы бота по-английски.";
import {
  APP_CODE_NONE,
  APP_START_NO_REQUEST,
  APP_START_STALE,
  appCodeCommand,
  codeMessage,
  isAppStart,
  requestFromStart,
  startPayloadOf,
} from "@/lib/admin/app-login";
import { issueAppCode, issueLatestAppCode } from "@/lib/admin/app-login-store";
import { absoluteUrl, siteUrl } from "@/lib/seo";
import { linkSignalsToLead, signalsByAuthor } from "@/lib/scout/store";
import { helloTexts } from "@/lib/admin/hello-text-store";
import { closeRows, deliverReplacement, itemButtons, itemText, portionSource, topUpPortion } from "@/lib/admin/portion-store";
import { ASK_PLACEHOLDER, REFUSAL, askText, problemsReply } from "@/lib/admin/bot-text-edit";
import { applyBotEdit, askFor, editAllowed, rememberAsk } from "@/lib/admin/bot-text-edit-store";
import { approves, decideTransfer } from "@/lib/admin/transfers";
import { closeTouch, markSelfContacted, prospectById, queueOutreach, skipProspect } from "@/lib/admin/outreach-store";
import { loadQueueEtas } from "@/lib/admin/outreach-queue";
import { botQueueNote } from "@/lib/admin/queue-eta";
import {
  WRITE_MYSELF_DONE,
  WRITE_MYSELF_NOTE,
  mayWriteMyself,
  writeMyselfLink,
  writeMyselfNote,
} from "@/lib/admin/write-myself";
import { CLOSE_TEXT, isCloseReason } from "@/lib/admin/touch-close";
import { streamCommand } from "@/lib/admin/stream";
import {
  CIRCLE_CALLBACK,
  changesCircle,
  circleBotReply,
  circleChoice,
  circleFromMessage,
  circleNicheButtons,
  circleNicheChoice,
  circleNicheQuestion,
  circleLangButtons,
  circleLangQuestion,
  holdCircle,
  saveCircleFromBot,
  takeCircle,
} from "@/lib/admin/circle-bot";
import { seesTrash } from "@/lib/admin/lead-trash";
import { trashLead } from "@/lib/admin/lead-trash-store";
import { takeOverFromBot } from "@/lib/admin/outreach-talk-store";
import { contactAsk, contactReply, seesContacts } from "@/lib/admin/contact-find";
import { RESET_BOT, resetTokenOf } from "@/lib/callhelper/reset";
import { bindResetChat, finishReset, resetWaits } from "@/lib/callhelper/reset-store";
import { SIGNUP_BOT, signupTokenOf } from "@/lib/callhelper/signup";
import { bindSignupChat, doneText, finishSignup, signupWaits, tellOwnerSignup } from "@/lib/callhelper/signup-store";
import { findContacts } from "@/lib/admin/contact-find-store";
import { answerStaff, claimsStaff, helperLang, notStaffText } from "@/lib/admin/staff-helper";
import { alertStaffClaim, claimedBefore } from "@/lib/admin/staff-helper-store";
import { noteHelperAsk } from "@/lib/admin/helper-stats-store";
import { problemText, receivedText, transcribesVoice, voiceFromMessage, voiceProblem } from "@/lib/admin/voice-notes";
import { queueVoice } from "@/lib/admin/voice-notes-store";
import { answerStream, feedStream, setStream, streamState } from "@/lib/admin/stream-store";
import { actOnTask, afterAct, awaitDate, showTask, taskAwaitingDate, taskById, type ActResult } from "@/lib/admin/task-store";
import { TASK_CALLBACK, datePrompt, dueText, looksLikeDue, moveRows, taskRows } from "@/lib/admin/task-bot";
import { isMove, movedDue, parseDueText, type TaskAction } from "@/lib/admin/tasks";
import { handleAdsLogin } from "@/lib/ads/bot";
import { sectionOn } from "@/lib/admin/section-switch";
import { INVITE_CALLBACK, parseInviteCallback } from "@/lib/admin/blogger-invite";
import { ALREADY_ANSWERED, answerInvite } from "@/lib/admin/blogger-invite-store";
import {
  LEARN_CALLBACK,
  LEARN_OFF_TEXT,
  LEARN_STALE_TEXT,
  answersById,
  answersFit,
  feedbackText,
  learnCommand,
  menuMessage,
  parseLearnCallback,
  questionMessage,
  resultText,
  testTitle,
} from "@/lib/learn/bot";
import { CODE_CALLBACK, parseCodeCallback } from "@/lib/proto/auto-close";
import { mockupCode } from "@/lib/admin/mockups-store";
import { MOCKUP_CALLBACK, OFFER_ROLES, actOnOffer, mockupsCommand, parseMockupCallback, sendOfferList } from "@/lib/admin/mockup-offer-bot";
import { grade, isRight, questionsFor } from "@/lib/learn/quiz";
import { saveAttempt } from "@/lib/learn/store";
import { CIRCLE_NICHE_RU } from "@/lib/admin/sales-after-reply";
import { secretOk } from "@/lib/secret-ok";
import { isCallhelperChat, markCallhelperChat } from "@/lib/qualify/callhelper-chat";
import { humanOf, mediaOf, noteClientText, notifyInbox, relayClientMedia, relayInboxReply, type InboxClient } from "@/lib/qualify/bot-inbox-store";
import { tellLeadOwner } from "@/lib/qualify/lead-owner-notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Разговор с моделью идёт до полуминуты, и всё это время работа живёт уже
 * после отданного ответа. Значение ограничивает именно её, а не время
 * ответа Telegram: ответ уходит сразу.
 */
export const maxDuration = 60;

type TelegramUser = {
  // Числовой id — единственное, что у человека в Telegram не меняется:
  // username он может освободить и занять заново, имя переписать. Вход в
  // панель опознаётся по нему.
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
};
type TelegramChat = { id: number; type: string; title?: string; username?: string };

type Update = {
  /** Номер обновления. У повтора он тот же — по нему повтор и опознаётся. */
  update_id?: number;
  message?: {
    /** Номер сообщения в чате: по нему кружок ждёт кнопки языка (circle-bot, holdCircle). */
    message_id?: number;
    text?: string;
    /** Подпись к фото или файлу — ответ клиенту из «📩 Обращение в бота» (bot-inbox-store). */
    caption?: string;
    /** На что ответили — по нему «✏️ Изменить текст» узнаёт карточку (bot-text-edit). */
    reply_to_message?: { message_id: number };
    /** Когда человек отправил, по часам Telegram — по нему видно, сколько шло обновление. */
    date?: number;
    chat: TelegramChat;
    from?: TelegramUser;
    /** Кружок или видео — так владелец отдаёт кружок для касаний (lib/admin/circle-bot.ts). */
    video_note?: { file_id: string; length?: number; duration?: number; file_size?: number };
    video?: { file_id: string; width?: number; height?: number; duration?: number; mime_type?: string; file_size?: number };
    /** Голосовое, аудио или запись файлом — владелец присылает на расшифровку (lib/admin/voice-notes.ts). */
    voice?: { file_id: string; duration?: number; mime_type?: string; file_size?: number };
    audio?: { file_id: string; duration?: number; mime_type?: string; file_size?: number; title?: string; file_name?: string };
    document?: { file_id: string; mime_type?: string; file_size?: number; file_name?: string };
    /** Фото и стикер от клиента — уходят владельцу и руководителю копией (bot-inbox-store). */
    photo?: { file_id: string }[];
    sticker?: { file_id: string; emoji?: string };
    /** Свой номер кнопкой Telegram — так регистрация CallHelper подтверждает телефон (lib/callhelper/signup.ts). */
    contact?: { phone_number: string; user_id?: number };
  };
  callback_query?: {
    id: string;
    data?: string;
    message?: {
      message_id: number;
      chat: { id: number };
      text?: string;
      /** Клавиатура сообщения — по ней «Порядок в лидах» гасит ряд нажатого лида. */
      reply_markup?: {
        inline_keyboard?: { text: string; callback_data?: string; url?: string; login_url?: { url?: string } }[][];
      };
    };
    from?: TelegramUser;
  };
};

/** Чат отдела продаж — единственное место, где бот показывает служебное. */
function isSalesChat(chatId: number): boolean {
  const configured = process.env.TELEGRAM_SALES_CHAT_ID;
  return Boolean(configured) && String(chatId) === String(configured);
}

/**
 * Вебхук бота.
 *
 * Подлинность запроса проверяется секретом, который Telegram присылает в
 * заголовке. Тот же секрет передаётся при вызове setWebhook — без этой
 * проверки любой, кто узнает адрес вебхука, смог бы менять статусы лидов.
 *
 * Ответ уходит сразу, а работа выполняется после него, и это не
 * оптимизация, а условие работоспособности. Telegram ждёт от вебхука
 * ответа считаные секунды; не дождавшись, он считает доставку неудачной,
 * присылает то же обновление снова, а после нескольких таких промахов
 * перестаёт слать обновления вовсе — на часы. Именно это и случилось:
 * getWebhookInfo показал «Connection timed out», и команды переставали
 * доходить.
 *
 * А ждать здесь есть чего: сообщение клиента поднимает разговор с моделью,
 * то есть десятки секунд. Разбирать его до ответа означало гарантированный
 * таймаут на каждом живом клиенте — и тишину вместо диалога.
 *
 * Цена размена названа честно: об ошибке, случившейся после ответа,
 * Telegram не узнает и повторять доставку не станет. Поэтому всё, что
 * внутри, обязано само дотягивать до конца или внятно падать в логи;
 * потерянное сообщение здесь дешевле, чем замолчавший на час бот.
 */
export async function POST(request: Request) {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
  const provided = request.headers.get("x-telegram-bot-api-secret-token");

  if (!secretOk(provided, expected)) {
    return new Response("forbidden", { status: 403 });
  }

  let update: Update;
  try {
    update = await request.json();
  } catch {
    return new Response("bad request", { status: 400 });
  }

  // Повтор того же обновления — не работа, а подтверждение. Telegram
  // присылает его, не дождавшись 200 вовремя, и без этой проверки каждая
  // такая пересылка выписывала ещё одну одноразовую ссылку входа.
  if (alreadyHandled(update.update_id)) {
    return new Response("ok");
  }

  after(() => route(update));

  return new Response("ok");
}

/**
 * Разбор обновления. Выполняется уже после того, как Telegram получил 200.
 *
 * Всё разведено по типу чата, и это главное правило файла: клиент никогда
 * не должен увидеть ничего служебного. Раньше `/start` в личке рассказывал
 * случайному человеку, что сюда приходят брифы по лидам, и показывал ID
 * чата — то есть первое, что видел потенциальный клиент, была наша
 * внутренняя кухня.
 */
async function route(update: Update): Promise<void> {
  const { message, callback_query: query } = update;
  if (message && query) return;
  const personal = message?.chat.type === "private";
  const sender = message?.from?.id ?? query?.from?.id ?? (personal ? message?.chat.id : undefined);
  if (!sender || (personal && sender !== message?.chat.id)) return;

  // Контекст after() не связан с сессией в браузере. Определяем офис
  // по автору, в том числе у старых кнопок из общих чатов.
  const { staff, offline } = await findStaffByTelegram(sender);
  if (offline || (staff && staff.role !== "admin" && !staff.office)) {
    const unavailable = "Не смог проверить доступ. Попробуйте через минуту.";
    if (query) await answerCallback(query.id, unavailable);
    else if (personal) await sendMessage(sender, unavailable, { mirror: false });
    return;
  }
  // У владельца могут быть задачи из обоих офисов. Расширяем контекст
  // только на его личную кнопку/ответ, с проверкой исполнителя в обработчике.
  if (staff?.role === "admin" && staff.office === "all") {
    const [kind, action, id] = (query?.data ?? "").split(":");
    if (query && query.message?.chat.id === sender && kind === TASK_CALLBACK) {
      return withOffice("all", () => handleTaskButton(query, action ?? "", id ?? ""));
    }
    if (query && query.message?.chat.id === sender && kind === "rem" && (action === "done" || action === "snooze")) {
      return withOffice("all", () => handleReminderButton(query, action, id ?? ""));
    }
    if (message && personal && looksLikeDue(message.text) && await withOffice("all", () => handleTaskDate(message))) return;
  }
  if (staff?.office === "pl") {
    return withOffice("pl", () => routePoland(update, sender));
  }

  // У общего бота клиенты, группы и рассылки принадлежат УЗ/ГЕ.
  // Владелец управляет всеми офисами из панели.
  await withOffice("uz_ge", async () => {
    await Promise.all([
      routeSharedBot(update),
      noteBotUser(
        message?.from ?? query?.from,
        message?.chat.type ?? (query?.message?.chat.id === sender ? "private" : undefined),
      ).catch((error) => console.error("пользователи бота:", error)),
    ]);
  });
}

async function routePoland({ message, callback_query: query }: Update, sender: number): Promise<void> {
  // Разрешения перечислены явно: новые команды общего бота, ответы на
  // старые сообщения клиентов и старые кнопки продаж сюда не попадают.
  if (query) {
    const [kind, action, id] = (query.data ?? "").split(":");
    if (query.message?.chat.id === sender && kind === TASK_CALLBACK) {
      // handleTaskButton дополнительно проверяет задачу и исполнителя.
      await handleTaskButton(query, action ?? "", id ?? "");
    } else if (query.message?.chat.id === sender && kind === "rem" && (action === "done" || action === "snooze")) {
      // Та же проверка владельца напоминания в UPDATE, плюс фильтр office=pl.
      await handleReminderButton(query, action, id ?? "");
    } else {
      await answerCallback(query.id, "Откройте свою панель через /login");
    }
    return;
  }
  if (!message || message.chat.type !== "private") return;
  const start = startPayloadOf(message.text);
  if (loginCommand(message.text) || start === "login") {
    await handleStaffLogin(message);
    return;
  }
  if (start !== null && isAppStart(start)) {
    await handleAppCode(message, start);
    return;
  }
  if (appCodeCommand(message.text) && (await handleAppCodeButton(message))) return;
  if (looksLikeDue(message.text) && (await handleTaskDate(message))) return;
  await sendMessage(sender, "Откройте панель Польши командой /login.", { mirror: false });
}

async function routeSharedBot(update: Update): Promise<void> {
  try {
    if (update.message) {
      const chat = update.message.chat;

      // Вход в панель проверяется раньше всего остального: команду шлёт
      // сотрудник из своей лички, а личка сотрудника для остального кода —
      // либо чат отдела продаж, либо обычный клиент. И в том и в другом
      // случае /login разобрали бы неправильно.
      //
      // Приведение регистра обязательно, и это не придирка к стилю:
      // клавиатура телефона сама делает первую букву заглавной, человек
      // отправляет «/Login», и без него команда не совпадает ни с чем —
      // бот молчит, а сотрудник видит, что вход сломался.
      if (chat.type === "private" && loginCommand(update.message.text)) {
        await handleStaffLogin(update.message);
        return;
      }

      // Вход кнопками со страницы входа и из приложения — тоже раньше чата
      // продаж: личка владельца назначена чатом продаж (TELEGRAM_SALES_CHAT_ID),
      // и «/start app-…» там уходил в handleSales — код в приложение не
      // приходил (владелец, 25.10.2026). И отдельная кнопка «🔑 Код для
      // приложения» / /code — код без ссылки, к последнему входу в приложении.
      if (chat.type === "private") {
        const start = startPayloadOf(update.message.text);
        if (start === "login") {
          await handleStaffLogin(update.message);
          return;
        }
        if (start !== null && isAppStart(start)) {
          await handleAppCode(update.message, start);
          return;
        }
        if (appCodeCommand(update.message.text) && (await handleAppCodeButton(update.message))) return;
        // Регистрация колл-центра в CallHelper: /start ch<токен> со страницы продукта и
        // свой номер кнопкой. Раньше чата продаж: владелец проверяет её из своей лички.
        // Восстановление пароля кабинета CallHelper: /start chp<токен> со страницы входа.
        const reset = resetTokenOf(start);
        // Пришёл по CallHelper — его переписка в боте только владельцу (lib/qualify/callhelper-chat.ts).
        if (reset || signupTokenOf(start)) await markCallhelperChat(chat.id).catch(() => undefined);
        if (reset) {
          if (await bindResetChat(reset, chat.id)) await sendContactRequest(chat.id, RESET_BOT.ask, RESET_BOT.button);
          else await sendMessage(chat.id, RESET_BOT.stale, { mirror: false });
          return;
        }
        const signup = signupTokenOf(start);
        if (signup) {
          await handleCallhelperStart(chat.id, signup);
          return;
        }
        if (update.message.contact && (await handleCallhelperContact(chat.id, update.message.from?.id, update.message.contact))) return;
      }

      // Ответ владельца или руководителя на «📩 Обращение в бота» — клиенту
      // от бота студии копией (lib/qualify/bot-inbox-store.ts). Раньше
      // кружка и голосового: ответить клиенту можно и ими. Ответ на другое
      // сообщение бота идёт дальше, как шёл.
      if (chat.type === "private" && update.message.reply_to_message && update.message.message_id) {
        if (await relayInboxReply({ ...update.message, message_id: update.message.message_id })) return;
      }

      // Кружок для касаний: владелец или руководитель пересылает его боту
      // (lib/admin/circle-bot.ts). Видео от остальных идёт дальше, как шло.
      if (chat.type === "private" && circleFromMessage(update.message)) {
        if (await handleCircleUpload(update.message)) return;
      }

      // Голосовое на расшифровку: владелец или руководитель пересылает его
      // боту, текст приходит сюда же (lib/admin/voice-notes.ts). Голос от
      // остальных идёт дальше, как шёл.
      if (chat.type === "private" && voiceFromMessage(update.message)) {
        if (await handleVoice(update.message)) return;
      }

      // «▶️ Получать лиды» / «⏸ Не получать лиды» и /leads — кнопки внизу
      // чата сотрудника. Незнакомцу эти слова ничего не включают: его
      // сообщение идёт дальше, в обычный разговор.
      if (chat.type === "private" && streamCommand(update.message.text)) {
        if (await handleStreamCommand(update.message)) return;
      }

      // «Макеты клиентов»: /mockups — кому ушли макеты и сколько осталось по
      // акции, с кнопками (lib/admin/mockup-offer-bot.ts). Только владельцу
      // и руководителю; у остальных слова идут дальше, как шли.
      if (chat.type === "private" && mockupsCommand(update.message.text)) {
        const staff = update.message.from?.id ? await staffByTelegramId(update.message.from.id) : null;
        if (staff && (OFFER_ROLES as readonly string[]).includes(staff.role)) {
          await sendOfferList(chat.id);
          return;
        }
      }

      // «Обучение»: /learn — курсы и тесты в боте (lib/learn/bot.ts). Только
      // сотруднику; незнакомцу эти слова ничего не открывают.
      if (chat.type === "private" && learnCommand(update.message.text)) {
        if (await handleLearnCommand(update.message)) return;
      }

      // Исправленный текст касания — ответом на просьбу «✏️ Изменить
      // текст». Не на нашу просьбу — текст идёт дальше, как шёл.
      if (chat.type === "private" && update.message.reply_to_message && update.message.text) {
        if (await handleTextEditReply(update.message)) return;
      }

      // «Своя дата» для переноса срока задачи: сотрудник нажал кнопку, и бот
      // ждёт от него «05.10 15:00». Проверяется только то, что похоже на
      // срок: остальной текст идёт дальше, как шёл.
      if (chat.type === "private" && looksLikeDue(update.message.text)) {
        if (await handleTaskDate(update.message)) return;
      }

      // Партнёрская программа — тоже раньше клиентского разговора: /ref и
      // /payout шлёт человек из лички, и для остального кода он клиент.
      const partnerIdentity = identityOf(update.message.from);
      // «Приведи друга — сайт бесплатно» (lib/partners/friend-bot): /friend.
      if (chat.type === "private" && friendCommand(update.message.text) && partnerIdentity) {
        await handleFriend(chat.id, partnerIdentity);
        return;
      }
      if (chat.type === "private" && partnerCommand(update.message.text) && partnerIdentity) {
        await handlePartnerCommand(
          chat.id,
          partnerIdentity,
          update.message.text ?? "",
          localeOf(update.message.from),
        );
        return;
      }

      if (isSalesChat(chat.id)) {
        await handleSales(update.message);
      } else if (chat.type !== "private") {
        // Группа, которая не настроена как отдел продаж. Единственное, что
        // здесь уместно, — отдать ID для настройки: бота в группу добавляют
        // руками, случайно туда не попадают. Разговор с клиентом в группе
        // не ведём никогда.
        await handleGroup(update.message);
      } else if (!(update.message.text ?? "").trim() && mediaOf(update.message)) {
        // Не текст от клиента — владельцу и руководителю копией, не молча мимо.
        await handleClientMedia(update.message);
      } else {
        await handleClient(update.message);
      }
      return;
    }

    if (update.callback_query) {
      // Нажал кнопку — значит, на месте: очередь тёплых лидов днём зовёт
      // сначала таких (lib/admin/lead-queue.ts). Сбой метки кнопку не ломает.
      if (update.callback_query.from?.id) await noteBotSeen(update.callback_query.from.id).catch(() => undefined);
      await handleButton(update.callback_query);
    }
  } catch (error) {
    // Ответ Telegram уже отдан, повтора не будет — значит эта строка и есть
    // единственный след случившегося.
    console.error("telegram webhook", error);
  }
}

/**
 * Голосовое, фото, файл, кружок или стикер от клиента. Первичка такое не
 * разбирает, поэтому раньше оно пропадало молча; теперь — владельцу и
 * руководителю копией (lib/qualify/bot-inbox-store.ts, relayClientMedia).
 * Сотруднику, приславшему не текст мимо своих путей, — как раньше, ничего.
 */
async function handleCallhelperStart(chatId: number, token: string) {
  const bound = await bindSignupChat(token, chatId);
  if (bound === "closed" || bound === "stale") {
    await sendMessage(chatId, SIGNUP_BOT[bound], { mirror: false });
    return;
  }
  await sendContactRequest(chatId, SIGNUP_BOT.ask(esc(bound.company)), SIGNUP_BOT.button);
}

/** Номер пришёл: только если чат ждёт регистрацию CallHelper, иначе контакт идёт дальше, как шёл. */
async function handleCallhelperContact(chatId: number, fromId: number | undefined, contact: { phone_number: string; user_id?: number }): Promise<boolean> {
  if (await resetWaits(chatId)) {
    // Чужой контакт номер не подтверждает; заявка остаётся, можно нажать кнопку ещё раз.
    if (!fromId || contact.user_id !== fromId) {
      await sendMessage(chatId, RESET_BOT.foreign, { mirror: false });
      return true;
    }
    const done = await finishReset(chatId, contact.phone_number);
    // Пароль — секрет: без пуша и колокольчика.
    await sendMessage(chatId, done.ok ? done.text : RESET_BOT[done.reason], { mirror: false });
    return true;
  }
  if (!(await signupWaits(chatId))) return false;
  // Чужой контакт из списка номер не подтверждает.
  if (!fromId || contact.user_id !== fromId) {
    await sendMessage(chatId, SIGNUP_BOT.foreign, { mirror: false });
    return true;
  }
  const done = await finishSignup(chatId, fromId, contact.phone_number);
  if (!done.ok) {
    const text = done.reason === "stale" || done.reason === "closed" || done.reason === "failed" ? SIGNUP_BOT[done.reason] : SIGNUP_BOT.refused(done.reason);
    await sendMessage(chatId, text, { mirror: false });
    return true;
  }
  // Ключ — секрет: без пуша и колокольчика, если регистрируется сотрудник.
  await sendMessage(chatId, doneText(done.key), { mirror: false });
  await tellOwnerSignup(done.company).catch((error) => console.error("callhelper: строка владельцу о регистрации", error));
  return true;
}

async function handleClientMedia(message: NonNullable<Update["message"]>) {
  const media = mediaOf(message);
  if (!media || !message.message_id || !message.from?.id) return;
  if (await staffByTelegramId(message.from.id).catch(() => null)) return;
  // Поток вещей от клиента — не поток копий владельцу и руководителю.
  if (!(await floodPassed(message.chat.id, sessionFor(message.chat.id)?.locale ?? localeOf(message.from)))) return;
  await relayClientMedia({
    client: { chatId: message.chat.id, name: message.from.first_name ?? "", username: message.from.username ?? null },
    messageId: message.message_id,
    media,
    caption: message.caption ?? null,
  }).catch((error: unknown) => console.error("бот: не текст от клиента не переслан", error instanceof Error ? error.message : error));
}

/**
 * Кружок, присланный боту. true — сообщение разобрано: это сотрудник, и он
 * получил ответ. Незнакомцу — false: его видео идёт в обычный разговор.
 */
async function handleCircleUpload(message: NonNullable<Update["message"]>): Promise<boolean> {
  const staff = message.from?.id ? await staffByTelegramId(message.from.id) : null;
  if (!staff) return false;
  const circle = circleFromMessage(message);
  if (!circle) return false;
  if (!changesCircle(staff)) {
    await sendMessage(message.chat.id, "Кружок для касаний меняют владелец и руководитель. Если записали новый — перешлите его им.");
    return true;
  }
  // Язык кружка по видео не узнать — спрашиваем кнопками, кружок ждёт
  // ответа в базе (lib/admin/circle-bot.ts, holdCircle).
  const messageId = message.message_id ?? 0;
  if (!messageId || !(await holdCircle(message.chat.id, messageId, circle))) {
    await sendMessage(message.chat.id, esc(circleBotReply({ ok: false, reason: "save" })));
    return true;
  }
  await sendWithButtons(message.chat.id, esc(circleLangQuestion), circleLangButtons(messageId));
  return true;
}

/**
 * Голосовое, присланное боту. true — разобрано: владелец или руководитель
 * получил ответ, голос в очереди на расшифровку. Остальным — false: их
 * сообщение идёт дальше, как шло.
 */
async function handleVoice(message: NonNullable<Update["message"]>): Promise<boolean> {
  const staff = message.from?.id ? await staffByTelegramId(message.from.id) : null;
  const voice = voiceFromMessage(message);
  if (!staff || !voice || !transcribesVoice(staff)) return false;
  const problem = voiceProblem(voice);
  if (problem) {
    await sendMessage(message.chat.id, esc(problemText(problem)));
    return true;
  }
  const queued = message.message_id ? await queueVoice(staff, message.chat.id, message.message_id, voice) : false;
  await sendMessage(message.chat.id, esc(queued ? receivedText(voice) : problemText("save")));
  return true;
}

/**
 * Нажата кнопка языка под присланным кружком: сохраняем его русским или
 * узбекским. Кружок забирается из ожидания один раз — второе нажатие
 * ничего не сохраняет.
 */
async function handleCircleLang(query: NonNullable<Update["callback_query"]>, parts: string[]): Promise<void> {
  const chatId = query.message?.chat.id;
  // Кнопка-статус «✅ Русский» под уже сохранённым кружком.
  if (parts[1] === "done") {
    await answerCallback(query.id, "Кружок уже сохранён");
    return;
  }
  const langOnly = circleChoice(parts);
  const choice = circleNicheChoice(parts);
  const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
  if (chatId === undefined || !(choice || langOnly) || !staff || !changesCircle(staff)) {
    await answerCallback(query.id, "Недоступно");
    return;
  }
  // Язык выбран — теперь ниша (17.10.2026): кружок ждёт в базе дальше.
  if (!choice && langOnly) {
    await answerCallback(query.id, "Теперь ниша");
    if (query.message?.message_id) {
      await setButtons(chatId, query.message.message_id, circleNicheButtons(langOnly.lang, langOnly.messageId));
    }
    await sendMessage(chatId, esc(circleNicheQuestion));
    return;
  }
  if (!choice) return;
  const circle = await takeCircle(chatId, choice.messageId);
  if (!circle) {
    await answerCallback(query.id, "Этот кружок уже сохранён или устарел — перешлите его ещё раз");
    return;
  }
  await answerCallback(query.id, "Сохраняю…");
  const label = `${choice.lang === "uz" ? "🇺🇿 O‘zbekcha" : "🇷🇺 Русский"} · ${CIRCLE_NICHE_RU[choice.niche]}`;
  if (query.message?.message_id) {
    await setButtons(chatId, query.message.message_id, [[{ text: `${label} — сохраняю…`, callback_data: `${CIRCLE_CALLBACK}:done` }]]);
  }
  const result = await saveCircleFromBot(circle, staff, choice.lang, choice.niche);
  if (query.message?.message_id) {
    await setButtons(chatId, query.message.message_id, [
      [{ text: result.ok ? `✅ ${label}` : `⚠️ ${label} — не сохранён`, callback_data: `${CIRCLE_CALLBACK}:done` }],
    ]);
  }
  await sendMessage(chatId, esc(circleBotReply(result, choice.lang, choice.niche)));
}

/** Личность для партнёрской программы: без числового id её нет. */
function identityOf(from: TelegramUser | undefined): TelegramIdentity | null {
  if (!from || typeof from.id !== "number") return null;
  return { id: from.id, username: from.username, first_name: from.first_name, last_name: from.last_name };
}

/** Язык клиента: из настроек его Telegram, дальше — по умолчанию русский. */
function localeOf(from?: TelegramUser): Locale {
  return matchLocale(from?.language_code ?? null);
}

/**
 * Кто собирает «Макет в боте» (lib/proto/instant/bot): язык — выбранный в боте
 * кнопкой (один из пяти), до выбора — узбекский для узбекского Telegram,
 * иначе русский; сотрудник — без лимита.
 */
async function instantCtx(chatId: number, from: TelegramUser | undefined, locale: Locale): Promise<InstantCtx> {
  const staff = from?.id ? await staffByTelegramId(from.id).catch(() => null) : null;
  return {
    chatId,
    tgId: from?.id ?? chatId,
    username: from?.username ?? null,
    locale: (await botLangOf(chatId).catch(() => null)) ?? (locale === "uz" ? "uz" : "ru"),
    staffId: staff?.id ?? null,
    role: staff?.role ?? null,
  };
}

/** Контакт, по которому менеджер напишет в ответ. */
function handleOf(from: TelegramUser | undefined, chatId: number): string {
  if (from?.username) return `@${from.username}`;
  // Без username написать первым нельзя — Telegram это запрещает. Менеджер
  // должен знать об этом до того, как попробует.
  return `id ${chatId} (username не задан — ответить можно только в этом чате)`;
}

// ───────────────────────────────────────────────────────────────────────────
// Вход в панель
// ───────────────────────────────────────────────────────────────────────────

/**
 * Команда /login: бот выдаёт одноразовую ссылку в панель.
 *
 * Пароля нет и не будет. У команды из нескольких человек пароль
 * заканчивается одинаково — общим паролем в закреплённом сообщении, который
 * уходит вместе с первым уволившимся. Telegram уже знает, кто пишет, и
 * знает это надёжнее любого пароля: чтобы притвориться менеджером, нужен
 * его аккаунт, а не подсмотренная строка.
 *
 * Незнакомцу отвечаем тем же текстом, что и клиенту на неизвестную команду.
 * Ответ «вас нет в списке сотрудников» превратил бы бота в способ проверять
 * гипотезы о том, кто в студии работает.
 */
async function handleStaffLogin(message: NonNullable<Update["message"]>) {
  const chat = message.chat;
  const telegramId = message.from?.id ?? chat.id;
  const locale = localeOf(message.from);

  const { staff, offline } = await findStaffByTelegram(telegramId);
  // База не ответила — это не «чужой». Ответ «нет такой команды» в сбой
  // 07.10.2026 выглядел для владельца как сломанный вход. Постороннему этот
  // ответ ничего не открывает: в базу за ним никто не заглядывал.
  if (offline) {
    await sendMessage(chat.id, "Не смог проверить вход: база сейчас не отвечает. Попробуйте через минуту.");
    return;
  }
  if (!staff) {
    await sendMessage(chat.id, botCopy(locale).unknown);
    return;
  }

  const token = await issueLoginToken(staff.id);
  if (!token) {
    await sendMessage(
      chat.id,
      "Не смог выдать ссылку — база сейчас недоступна. Попробуйте через минуту.",
    );
    return;
  }

  // Сколько шло обновление от Telegram до нас: по этой цифре в журнале видно,
  // где тормозит — доставка или мы.
  const lagS = message.date ? Math.max(0, Math.round(Date.now() / 1000 - message.date)) : null;
  await record("login.requested", {
    actorStaffId: staff.id,
    meta: { via: "telegram", lag_s: lagS },
  });

  // Ссылка уходит без превью (sendMessage выключает его для всех сообщений):
  // строя превью, Telegram сам открыл бы адрес и сжёг одноразовый токен
  // раньше человека. Второй рубеж — сама страница: обмен токена на сессию
  // происходит только по нажатию кнопки, то есть POST-ом.
  // Кнопка и ссылка рядом, и это не дублирование.
  //
  // Кнопка — вход в одно нажатие: Telegram сам подтверждает, кто её нажал
  // (см. app/admin/enter). Ссылка под ней — тот же вход для случая, когда
  // кнопка не работает: домен бота ещё не привязан в BotFather или клиент
  // Telegram слишком старый. Отнимать рабочий путь ради нового нельзя.
  await sendWithButtons(
    chat.id,
    [
      "<b>Вход в панель</b>",
      "",
      "Нажмите кнопку — Telegram подтвердит, что это вы, и панель откроется сразу.",
      "",
      `Не сработало — вот обычная ссылка, одноразовая и на 15 минут:\n${siteUrl}/admin/login?t=${token}`,
    ].join("\n"),
    [{ text: "🔓 Открыть панель", panel: "/admin" }],
  );
}

/**
 * Код входа в приложение панели (lib/admin/app-login.ts). Ссылку с ключом
 * попытки открывает приложение; код получает тот, кто её нажал, если он
 * сотрудник. Постороннему — тот же ответ, что на неизвестную команду.
 * Сообщение с кодом в пуш не зеркалится: код на экране блокировки — это
 * вход для любого, кто держит телефон.
 */
async function handleAppCode(message: NonNullable<Update["message"]>, payload: string) {
  const chat = message.chat;
  if (chat.type !== "private") return;
  const { staff, offline } = await findStaffByTelegram(message.from?.id ?? chat.id);
  if (offline) {
    await sendMessage(chat.id, "Не смог проверить вход: база сейчас не отвечает. Попробуйте через минуту.");
    return;
  }
  if (!staff) {
    await sendMessage(chat.id, botCopy(localeOf(message.from)).unknown);
    return;
  }
  const requestId = requestFromStart(payload);
  if (!requestId) {
    await sendMessage(chat.id, APP_START_NO_REQUEST);
    return;
  }
  const code = await issueAppCode(requestId, staff.id);
  if (!code) {
    await sendMessage(chat.id, APP_START_STALE);
    return;
  }
  await record("login.requested", { actorStaffId: staff.id, meta: { via: "app_code" } });
  await sendMessage(chat.id, codeMessage(code), { mirror: false });
}

/**
 * «🔑 Код для приложения» и /code: код к последнему входу, начатому в
 * приложении (lib/admin/app-login-store.ts → issueLatestAppCode). true —
 * это сотрудник и он получил ответ; незнакомцу — false, его слова идут в
 * обычный разговор.
 */
async function handleAppCodeButton(message: NonNullable<Update["message"]>): Promise<boolean> {
  const chat = message.chat;
  const { staff, offline } = await findStaffByTelegram(message.from?.id ?? chat.id);
  if (offline) {
    await sendMessage(chat.id, "Не смог проверить вход: база сейчас не отвечает. Попробуйте через минуту.");
    return true;
  }
  if (!staff) return false;
  const code = await issueLatestAppCode(staff.id);
  if (!code) {
    await sendMessage(chat.id, APP_CODE_NONE);
    return true;
  }
  await record("login.requested", { actorStaffId: staff.id, meta: { via: "app_code_button" } });
  await sendMessage(chat.id, codeMessage(code), { mirror: false });
  return true;
}

// ───────────────────────────────────────────────────────────────────────────
// Поток «Получать лиды»
// ───────────────────────────────────────────────────────────────────────────

/**
 * Включить или выключить поток. true — сообщение разобрано; false — это не
 * сотрудник, и сообщение уходит в обычный разговор.
 *
 * Включение сразу доливает поток (lib/admin/stream-store → feedStream):
 * первая компания приходит, пока человек ещё в чате, а не через пять минут
 * со свипом.
 */
async function handleStreamCommand(message: NonNullable<Update["message"]>): Promise<boolean> {
  const command = streamCommand(message.text);
  const staff = message.from?.id ? await staffByTelegramId(message.from.id) : null;
  if (!command || !staff) return false;

  const on = command === "toggle" ? !(await streamState(staff.id)).on : command === "on";
  const result = await setStream(staff, on);
  if (!result.ok) {
    await sendMessage(
      message.chat.id,
      result.why === "role"
        ? "Поток — для менеджеров и руководителей: компании из пула приходят тем, кто получает порцию дня."
        : "Не получилось — база сейчас недоступна. Попробуйте через минуту.",
    );
    return true;
  }
  await answerStream(message.chat.id, on);
  if (on) await feedStream(staff.id);
  return true;
}

// ───────────────────────────────────────────────────────────────────────────
// Обучение
// ───────────────────────────────────────────────────────────────────────────

/**
 * Можно ли сотруднику проходить тесты в боте. Владельцу — всегда: он
 * проверяет раздел до того, как включить его команде. Остальным — только
 * когда обучение включено (lib/admin/section-switch.ts).
 */
async function learnAllowed(staff: Staff): Promise<boolean> {
  return staff.role === "admin" || (await sectionOn("/admin/learn"));
}

/** /learn — список тестов. false — это не сотрудник: его сообщение идёт дальше. */
async function handleLearnCommand(message: NonNullable<Update["message"]>): Promise<boolean> {
  const staff = message.from?.id ? await staffByTelegramId(message.from.id) : null;
  if (!staff) return false;
  if (!(await learnAllowed(staff))) {
    await sendMessage(message.chat.id, esc(LEARN_OFF_TEXT));
    return true;
  }
  const menu = menuMessage(siteUrl);
  await sendWithRows(message.chat.id, menu.text, menu.rows);
  return true;
}

/**
 * Кнопки теста: «начать» — первый вопрос; ответ — отметка под вопросом
 * (кнопки снимаются), затем следующий вопрос или итог, который пишется в ту
 * же таблицу, что тесты из панели (source: bot).
 */
async function handleLearnButton(query: NonNullable<Update["callback_query"]>, parts: string[]): Promise<void> {
  const chatId = query.message?.chat.id;
  const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
  if (!staff || chatId === undefined) {
    await answerCallback(query.id, "Недоступно");
    return;
  }
  if (!(await learnAllowed(staff))) {
    await answerCallback(query.id, "Обучение пока не включено");
    return;
  }
  const cb = parseLearnCallback(parts);
  if (!cb) {
    await answerCallback(query.id, "Неизвестная команда");
    return;
  }
  const questions = questionsFor(cb.key, staff, "ru");
  if (!questions.length) {
    await answerCallback(query.id, "Для вас в этом тесте нет вопросов");
    return;
  }

  if (cb.kind === "start") {
    await answerCallback(query.id, testTitle(cb.key));
    const first = questionMessage(cb.key, questions, 0, []);
    await sendWithRows(chatId, first.text, first.rows);
    return;
  }

  if (!answersFit(questions, cb.answers)) {
    await answerCallback(query.id, LEARN_STALE_TEXT);
    return;
  }
  const at = cb.answers.length - 1;
  const chosen = cb.answers[at];
  await answerCallback(query.id, isRight(chosen) ? "Верно" : "Неверно");
  const asked = questionMessage(cb.key, questions, at, cb.answers.slice(0, at));
  if (query.message?.message_id) {
    await editMessage(chatId, query.message.message_id, `${asked.text}\n\n${feedbackText(questions[at], chosen, siteUrl)}`, []);
  }

  if (cb.answers.length < questions.length) {
    const next = questionMessage(cb.key, questions, at + 1, cb.answers);
    await sendWithRows(chatId, next.text, next.rows);
    return;
  }

  const result = grade(questions, answersById(questions, cb.answers));
  const saved = await saveAttempt({
    staffId: staff.id,
    course: cb.key,
    score: result.score,
    total: result.total,
    passed: result.passed,
    answers: result.answers,
    // Не источник лида (lead_sources): попытка теста, `as const` — чтобы
    // проверка источников лидов (tests/scout-cleanup) её не путала.
    source: "bot" as const,
  });
  await sendMessage(chatId, resultText(result.score, result.total, result.passed, saved));
}

// ───────────────────────────────────────────────────────────────────────────
// Клиент
// ───────────────────────────────────────────────────────────────────────────

/**
 * Приветствие холодного старта (владелец, 11.11.2026: «фишка с макетом
 * прямо в боте… стала прям основой при первом обращении клиента»): новому
 * человеку — «пришлите сайт или Instagram, соберём макет» с кнопками
 * «Собрать макет» и «У меня другой вопрос». С 12.11.2026 поток открыт всем
 * (MOCKUP_BOT_OPEN); при откате — прежнее приветствие всем, кроме admin и head. Разговор,
 * который уже идёт, новым приветствием не перебиваем.
 */
async function welcome(chatId: number, from: TelegramUser | undefined, locale: Locale, existing: ReturnType<typeof sessionFor>) {
  if (!existing?.transcript.length && (await greetInstant(await instantCtx(chatId, from, locale), instantDeps()))) return;
  if (!existing) startSession(chatId, locale);
  await sendMessage(chatId, botCopy(locale).welcome);
}

async function handleClient(message: NonNullable<Update["message"]>) {
  const chat = message.chat;
  const text = (message.text ?? "").trim();

  // Язык уже начатого разговора сильнее языка интерфейса Telegram. Человек
  // мог прийти с английской версии сайта, имея русский Telegram: отвечать
  // ему по-русски только потому, что так подписаны кнопки в его мессенджере,
  // — значит посреди разговора сменить язык без спроса.
  const existing = sessionFor(chat.id);
  // Язык, выбранный кнопкой в боте, главнее языка приложения Telegram и
  // переживает выкатку (сессия — в памяти, выбор — в базе).
  const chosen = existing ? null : await botLangOf(chat.id).catch(() => null);
  const locale = existing?.locale ?? (chosen ? siteLocaleOf(chosen) : localeOf(message.from));
  const copy = botCopy(locale);

  if (text.startsWith("/start")) {
    const payload = text.slice("/start".length).trim();

    // Привязка заказа проверяется раньше передачи диалога с сайта: у
    // payload теперь два вида, и различает их префикс. Без этой развилки
    // код привязки ушёл бы в resumeFromSite как токен разговора и там
    // молча не нашёлся бы — покупатель нажал бы кнопку и не получил ничего.
    if (payload.startsWith(BIND_PREFIX)) {
      const order = await bindBuyer(payload.slice(BIND_PREFIX.length), chat.id);
      await sendMessage(
        chat.id,
        order
          ? buyerMessage("bound", order.locale, {
              requestNo: order.requestNo,
              productSlug: order.productSlug,
            })
          : t(buyerBot.unknownCode, locale),
      );
      return;
    }

    // Ссылка партнёра: код запоминается за чатом до первой заявки, а сам
    // разговор начинается как обычный холодный старт.
    // Кнопка «Получить ссылку» на странице программы ведёт сюда с payload
    // «partner»: это тот же /ref, только с сайта.
    const identity = identityOf(message.from);
    // Кнопка «🎁 Приведи друга» после макета и на странице программы на сайте.
    if (payload === FRIEND_START && identity) {
      await handleFriend(chat.id, identity);
      return;
    }
    if (payload === "partner" && identity) {
      await handlePartnerCommand(chat.id, identity, "/ref", locale);
      return;
    }

    // «Войти через Telegram» в кабинете партнёра на сайте ведёт сюда: бот
    // заводит партнёра, если его ещё нет, и присылает одноразовую ссылку.
    if (payload === "cabinet" && identity) {
      await handlePartnerCommand(chat.id, identity, "/cabinet", locale);
      return;
    }

    // «Войти через Telegram» в кабинете автопилота рекламы (/ads): ссылка —
    // только участнику кабинета; постороннему — как на неизвестную команду.
    if (payload === "ads" && identity && (await handleAdsLogin(chat.id, identity.id))) return;

    // Кнопка «Получить ссылку в Telegram» со страницы входа ведёт сюда.
    // Сотруднику остаётся нажать, а не искать чат и набирать команду;
    // постороннему ответ такой же, как на любую неизвестную команду, —
    // проверять по боту, кто работает в студии, нельзя.
    if (payload === "login") {
      await handleStaffLogin(message);
      return;
    }

    // «Макет в боте»: ссылка t.me/<бот>?start=maket с сайта и из рекламы.
    // Поток закрыт (откат MOCKUP_BOT_OPEN) — остальным обычный холодный старт.
    if (payload === INSTANT_START) {
      const ictx = await instantCtx(chat.id, message.from, locale);
      if (instantOpenFor(ictx)) {
        await beginInstant(ictx, instantDeps());
        return;
      }
      if (!existing) startSession(chat.id, locale);
      await sendMessage(chat.id, copy.welcome);
      return;
    }

    // «Получить код в боте» из установленного приложения панели: код
    // приходит сотруднику, нажавшему ссылку, — и только в личку.
    if (isAppStart(payload)) {
      await handleAppCode(message, payload);
      return;
    }

    // Ссылка с сайта, пока шёл таймер первой минуты. Окно проверяется здесь,
    // по подписи и времени, а закрепление ложится в базу за чатом: сессия
    // бота живёт в памяти и выкатку не переживает, а скидка должна.
    const minute = parseTelegramPayload(payload);
    if (minute) {
      await startFromMinute(chat.id, minute, existing, locale);
      return;
    }

    const refCode = codeFromStart(payload);
    if (refCode) {
      await touchChat(chat.id, refCode);
      // Переход в бота — такой же переход, как на сайт: партнёр видит его в
      // кабинете. Один человек — один раз в день, как и везде.
      await countClick(refCode, "bot", `tg:${chat.id}|${new Date().toISOString().slice(0, 10)}`).catch(
        () => false,
      );
      await welcome(chat.id, message.from, locale, existing);
      return;
    }

    if (payload) {
      // Вход по ссылке с сайта зовёт модель — тот же лимит, что у текста.
      if (!(await floodPassed(chat.id, locale))) return;
      await resumeFromSite(chat.id, payload, message.from, locale);
      return;
    }
    console.log("handoff: /start без токена — холодный старт", { chatId: chat.id });
    await welcome(chat.id, message.from, locale, existing);
    return;
  }

  if (text.startsWith("/help")) {
    await sendMessage(chat.id, copy.help);
    return;
  }

  // Режим первичной настройки. Пока чат отдела продаж не назначен, ID нужно
  // откуда-то взять: после установки вебхука getUpdates перестаёт отдавать
  // обновления, и другого способа не остаётся. Как только переменная задана,
  // команда снова становится обычной неизвестной — случайный посетитель ID
  // уже не увидит.
  if (text.startsWith("/id") && !process.env.TELEGRAM_SALES_CHAT_ID) {
    await sendMessage(
      chat.id,
      [
        "<b>DevUz Studio</b>",
        "",
        `<b>ID этого чата:</b> <code>${chat.id}</code>`,
        "",
        "Впишите его в <code>TELEGRAM_SALES_CHAT_ID</code> и перезапустите сайт — сюда начнут приходить брифы.",
      ].join("\n"),
    );
    return;
  }

  if (text.startsWith("/reset")) {
    // Сбрасывается переписка, а не язык: «начать заново» — про содержание
    // разговора, а не про то, на каком языке его вести.
    forgetSession(chat.id);
    leaveJobMode(chat.id);
    startSession(chat.id, locale);
    await sendMessage(chat.id, copy.reset);
    return;
  }

  // «Макет в боте» командой: /maket (и /mockup), по-узбекски — та же.
  // Поток закрыт (откат MOCKUP_BOT_OPEN) — остальным это неизвестная команда.
  if (/^\/(maket|mockup)(@\w+)?$/i.test(text)) {
    const ictx = await instantCtx(chat.id, message.from, locale);
    if (instantOpenFor(ictx)) {
      await beginInstant(ictx, instantDeps());
      return;
    }
  }

  if (text.startsWith("/")) {
    await sendMessage(chat.id, copy.unknown);
    return;
  }

  if (!text) return;

  // Идёт «Макет в боте» — адрес сайта и ответы без сайта разбирает его поток,
  // и сотруднику тоже: он проверяет, как это выглядит у клиента.
  if (await handleInstantText(chat.id, () => instantCtx(chat.id, message.from, locale), text, instantDeps())) return;

  // Новый человек сразу прислал адрес сайта или Instagram — собираем макет.
  // Разговор, который уже идёт, адресом в сообщении не перебиваем.
  if (!existing?.transcript.length && looksLikeAddress(text) && (await instantFromAddress(await instantCtx(chat.id, message.from, locale), text, instantDeps()))) return;

  // Сотрудник пишет боту обычный текст — помощник, а не первичка; называет
  // себя сотрудником, а в «Команде» его нет — короткий ответ и строка
  // владельцу, но не лид (lib/admin/staff-helper.ts). Команды, кнопки,
  // кружки и голосовые разобраны выше и сюда не доходят.
  if (await handleStaffText(message, text)) return;

  // Предел потока: дальше — модель первички и «📩 Обращение в бота»
  // владельцу и руководителю на каждое сообщение (lib/qualify/bot-flood.ts).
  if (!(await floodPassed(chat.id, locale))) return;

  // Человек хочет работать в студии, а не заказывает: отклик — владельцу и
  // руководителю, первичке его не отдаём (она расспросит его как клиента и
  // запишет отказом). Следующие его сообщения дописываются к отклику
  // (lib/careers/store.ts).
  if (
    await handleJobText(
      {
        chat: chat.id,
        username: message.from?.username ?? null,
        name: [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" "),
        text: clipClientText(text),
        locale,
        cold: !existing,
      },
      {
        reply: (words) => sendMessage(chat.id, words),
        texts: { first: careers[locale].bot.first(absoluteUrl(`${locale}/${CAREERS_PATH}`)), more: careers[locale].bot.more },
        humanHolds: async () => (await humanOf(chat.id)) !== null,
      },
    ).catch((error) => {
      console.error("careers: отклик из бота", error);
      return false;
    })
  )
    return;

  const session = sessionFor(chat.id) ?? startSession(chat.id, locale);

  // Скидка за первую минуту лежит в базе за чатом. Сессия в памяти могла
  // потеряться при выкатке — тогда разговор начинается заново, и скидку
  // нужно поднять оттуда, иначе заявка уйдёт менеджеру без неё.
  if (!session.discount && session.transcript.length === 0 && (await minuteClaimed(chat.id))) {
    session.discount = "minute";
  }

  // Перелив. Человек мог задать свой вопрос в публичном чате раньше, чем
  // написал нам, — и тогда первая линия уже знает, о чём речь, и не
  // начинает с нуля. Ищем только на холодном старте: в продолжающемся
  // разговоре контекст и так есть, а лишний запрос в базу на каждой
  // реплике оплачивается задержкой ответа.
  const scoutNote =
    session.transcript.length === 0 ? await scoutContext(message.from?.id) : null;

  await respond(chat.id, session, message.from, clipClientText(text), { scoutNote });
}

/**
 * Клиент пишет не чаще предела. false — модель не зовём и никому ничего не
 * пересылаем; клиенту один раз за окно — короткая просьба подождать.
 */
async function floodPassed(chatId: number, locale: Locale): Promise<boolean> {
  const verdict = botFlood(chatId);
  if (verdict === "ok") return true;
  if (verdict === "tell") {
    console.log("бот: предел сообщений чата", { chatId });
    await sendMessage(chatId, botCopy(locale).slowDown);
  }
  return false;
}

/**
 * Помощник сотруднику и «я ваш сотрудник» (владелец, 22.10.2026).
 *
 * Сотрудник — только по базе: активный, с привязанным Telegram. Ему —
 * ответ помощника о работе. Не сотрудник, который пишет «я ваш менеджер,
 * меня взяли», внутреннего не получает: просьба добавить его в «Команду» и
 * строка владельцу и руководителю. Первичку с ним не ведём: он не клиент, и
 * в очередь тёплых лидов он не идёт. База не ответила — как было: первичка.
 */
async function handleStaffText(message: NonNullable<Update["message"]>, text: string): Promise<boolean> {
  const from = message.from;
  const chatId = message.chat.id;
  if (!from?.id) return false;

  const { staff, offline } = await findStaffByTelegram(from.id);
  if (staff) {
    // «Напомни контакт Adar» от владельца или руководителя — поиск по базе,
    // а не модель: помощник в базу не ходит (lib/admin/contact-find.ts).
    // Менеджеру — помощник, как было: контакт чужого лида ему не открыт.
    const ask = seesContacts(staff.role) ? contactAsk(text) : null;
    if (ask) {
      const hits = await findContacts(staff, ask).catch((error) => {
        console.error("контакт в боте", error);
        return null;
      });
      await sendMessage(
        chatId,
        hits ? contactReply(ask, hits, siteUrl, esc) : "Базу сейчас не прочитать. Попробуйте через минуту или найдите клиента в панели через Ctrl+K.",
        { mirror: false },
      );
      return true;
    }
    const stopTyping = typingIndicator(chatId);
    try {
      const answer = await answerStaff({ staff, text });
      stopTyping();
      // Счёт вопросов — в вечернюю сводку владельцу и руководителю
      // (lib/admin/helper-stats.ts). Без ожидания: ответ важнее счёта.
      void noteHelperAsk(staff.id).catch((error) => console.error("помощник: счёт", error));
      // Пушем не дублируем: человек сам сидит в этом чате и ждёт ответа.
      await sendMessage(chatId, esc(answer.text), { mirror: false });
    } catch (error) {
      stopTyping();
      console.error("staff-helper", error);
    }
    return true;
  }
  if (offline) return false;

  const claims = claimsStaff(text);
  const existing = sessionFor(chatId);
  const known =
    claims ||
    existing?.staffClaim === true ||
    (!existing?.transcript.length && (await claimedBefore(from.id).catch(() => false)));
  if (!known) return false;

  const session = existing ?? startSession(chatId, localeOf(from));
  session.staffClaim = true;
  saveSession(chatId, session);
  await sendMessage(chatId, esc(notStaffText(helperLang(text))));
  if (claims) await alertStaffClaim({ id: from.id, username: from.username, first_name: from.first_name }).catch((error) => console.error("staff-helper: строка владельцу", error));
  return true;
}

/**
 * Что мы знаем о человеке из публичных чатов.
 *
 * Возвращает пометку для системного промпта или null. Формулировка
 * важнее содержания: модели прямо запрещено показывать, откуда взялось
 * знание. «Я видел ваше сообщение в чате» — это то, после чего разговор
 * заканчивается, каким бы точным ни было попадание.
 */
async function scoutContext(telegramId: number | undefined): Promise<string | null> {
  if (!telegramId) return null;

  const signals = await signalsByAuthor(telegramId);
  if (!signals.length) return null;

  return [
    "## Что уже известно",
    "",
    "Этот человек раньше публично описывал свою задачу. Коротко, его словами:",
    "",
    ...signals.map((signal) => `- ${signal.excerpt}`),
    "",
    "Как этим пользоваться:",
    "",
    "- Не спрашивай то, что здесь уже сказано. Уточняй следующее по списку.",
    "- Никогда не говори, где ты это узнал, и не намекай на это. Ни «я видел ваше сообщение», ни «вы писали в чате», ни «мне известно, что». Человек не давал нам этих слов и не ждёт, что мы их храним; показать это — значит закончить разговор.",
    "- Если сказанное здесь расходится с тем, что он пишет сейчас, верь тому, что он пишет сейчас: задача могла измениться, а могла быть и не его.",
  ].join("\n");
}

/**
 * Продолжение разговора, начатого на сайте.
 *
 * Токен приходит первым же нажатием «Старт», поэтому человеку не нужно
 * ничего печатать: он видит продолжение той же беседы, а не новое знакомство.
 */
async function resumeFromSite(
  chatId: number,
  token: string,
  from: TelegramUser | undefined,
  fallbackLocale: Locale,
) {
  const session = claimHandoff(token, chatId);
  // По этой строке в логах видно, чем кончилась передача: заявленный токен
  // подхватился или протух. Без неё «почему-то не продолжается» превращается
  // в гадание.
  console.log("handoff:", session ? "подхвачен" : "не найден", { token, chatId });

  if (!session) {
    // Токен одноразовый и живёт час: протух — начинаем как с новым человеком,
    // но без «здравствуйте, чем помочь», а с признанием, что контекст потерян.
    // Язык при этом берём из самого токена: переписку восстановить нельзя, а
    // язык, на котором человек с нами говорил, известен и без неё.
    const locale = localeFromToken(token) ?? fallbackLocale;
    startSession(chatId, locale);
    await sendMessage(chatId, botCopy(locale).resumeLost);
    return;
  }

  const copy = botCopy(session.locale);

  // Человек пришёл на сайт по ссылке партнёра — партнёр переезжает в бота
  // вместе с разговором. Уже запомненный код не перебиваем: первый побеждает.
  if (session.ref && !(await touchFor(chatId))) await touchChat(chatId, session.ref);

  // Скидку за первую минуту закрепили на сайте — теперь она и за чатом.
  if (session.discount === "minute") await rememberMinuteClaim(chatId);

  if (session.qualified && session.requestNo) {
    // Разговор на сайте дошёл до конца: бриф уже у менеджера. Второй раз его
    // отправлять нельзя, а человеку нужен номер, за который можно держаться.
    session.resumed = true;
    saveSession(chatId, session);
    await sendMessage(chatId, copy.alreadySent(session.requestNo));
    return;
  }

  if (session.brief && !session.transcript.length) {
    // Разговора на сайте не было — был бриф. Приветствие не общее, а по
    // заказу: ассистент знает состав и сумму и с них начинает. Пометка в
    // истории — что человек сделал, а не что сказал.
    await respond(chatId, session, from, copy.briefMarker, { brief: true });
    return;
  }

  if (!session.transcript.length) {
    await sendMessage(chatId, copy.welcome);
    return;
  }

  // Реплика, описывающая то, что человек сделал: он не писал текст, он нажал
  // кнопку. В расшифровке для менеджера это читается ровно так же.
  const marker = copy.resumeMarker;

  // Если разговор оборвался на реплике клиента, дописываем пометку к ней, а
  // не отдельным ходом: две подряд реплики от user модель принимает, но в
  // расшифровке для менеджера это выглядит так, будто человек написал дважды.
  const last = session.transcript[session.transcript.length - 1];
  if (last?.role === "user") {
    session.transcript = [
      ...session.transcript.slice(0, -1),
      { role: "user", content: `${last.content}\n\n${marker}` },
    ];
    await respondToLast(chatId, session, from);
    return;
  }

  await respond(chatId, session, from, marker, { resuming: true });
}

/**
 * Пришёл по ссылке с сайта, пока шёл таймер первой минуты.
 *
 * Нажатие «Старт» и есть его первое сообщение нам: Telegram так его и
 * отправляет. Успел — скидка закреплена за чатом, и первое сообщение бота
 * говорит об этом вместо обычного приветствия с обещанием двадцати секунд.
 * Не успел — обычное приветствие с честной строкой, что минута вышла.
 */
async function startFromMinute(
  chatId: number,
  minute: { token: string; locale: Locale | null },
  existing: BotSession | null,
  fallbackLocale: Locale,
) {
  const locale = existing?.locale ?? minute.locale ?? fallbackLocale;
  const copy = botCopy(locale);
  const claimed = (await claimMinute(minute.token, TELEGRAM_GRACE_MS)) !== null;
  console.log("минута:", claimed ? "скидка закреплена в боте" : "окно вышло или не наше", { chatId });

  const session = existing ?? startSession(chatId, locale);
  if (claimed) {
    await rememberMinuteClaim(chatId);
    // Скидка одна: если её уже дала гарантия двадцати секунд, причина остаётся та.
    if (!session.discount) session.discount = "minute";
    saveSession(chatId, session);
  }

  // Посреди разговора приветствие лишнее — хватит строки про скидку.
  if (existing?.transcript.length) {
    if (claimed) await sendMessage(chatId, copy.minuteWon.split("\n\n")[1]);
    return;
  }
  await sendMessage(chatId, claimed ? copy.minuteWon : copy.minuteLate);
}

/**
 * Ответ на реплику, которая уже лежит в истории.
 *
 * Нужен, когда добавлять новый ход нельзя: последним в переписке и так стоит
 * сообщение клиента, к которому мы только дописали пометку о переходе.
 */
async function respondToLast(
  chatId: number,
  session: BotSession,
  from: TelegramUser | undefined,
) {
  const tail = session.transcript[session.transcript.length - 1];
  const trimmed: BotSession = { ...session, transcript: session.transcript.slice(0, -1) };
  await respond(chatId, trimmed, from, tail.content, { resuming: true });
}

/** Одна реплика ассистента в личке клиента. */
async function respond(
  chatId: number,
  session: BotSession,
  from: TelegramUser | undefined,
  text: string,
  options: { resuming?: boolean; brief?: boolean; scoutNote?: string | null } = {},
) {
  const copy = botCopy(session.locale);
  // Клиент отвечает на рассылку «Пользователям бота»: её текст — репликой
  // студии перед его словами (lib/admin/bot-users.ts → broadcastTurn), иначе
  // на «Да» модель знакомится заново. Продолжение разговора с сайта — нет.
  const broadcast = options.resuming
    ? null
    : broadcastTurn(session.transcript, session.updatedAt ?? null, await lastBroadcastTo(chatId).catch(() => null), Date.now());
  if (broadcast) session.transcript = [...session.transcript, { role: "assistant" as const, content: broadcast }];
  const history = [...session.transcript, { role: "user" as const, content: text }];
  const client = { chatId, name: from?.first_name ?? "", username: from?.username ?? null };
  void noteClientText(chatId, text).catch(() => undefined);

  // Разговор ведёт человек: он ответил клиенту из «📩 Обращение в бота».
  // Модель молчит, слова клиента — владельцу и руководителю
  // (lib/qualify/bot-inbox-store.ts).
  const human = await humanOf(chatId).catch(() => null);
  // Разговор о CallHelper — обращение и лид только владельцу (lib/qualify/callhelper-chat.ts).
  const callhelper = await isCallhelperChat(
    chatId,
    history.filter((m) => m.role === "user").map((m) => m.content),
  ).catch(() => false);
  if (human) {
    session.transcript = history;
    saveSession(chatId, session);
    const notified = await notifyInbox({ client, text, botReply: null, human, callhelper }).catch(() => new Set<number>());
    void tellLeadOwner({ username: from?.username ?? null, text, turns: [{ role: "user", content: text }], skipChats: notified, ownerOnly: callhelper }).catch(
      () => undefined,
    );
    return;
  }

  // Гарантия двадцати секунд действует и здесь, но только на первой реплике
  // холодного разговора: продолжение с сайта уже получило свой отсчёт там.
  const hold =
    !session.discount && !session.fromSite && session.transcript.length === 0
      ? shouldMissPromise()
      : 0;

  const stopTyping = typingIndicator(chatId);
  let reply = "";

  try {
    if (hold > 0) {
      await new Promise((resolve) => setTimeout(resolve, hold));
      session.discount = "promise";
      await sendMessage(chatId, copy.discount);
    }

    const result = await runQualifyTurn({
      // Модели — последние MAX_TURNS реплик, как в чате на сайте: вся
      // переписка за неделю на каждое сообщение — это деньги, а не контекст.
      history: lastTurns(history),
      locale: session.locale,
      source: "telegram",
      alreadyQualified: session.qualified,
      discount: session.discount,
      // По чьей ссылке пришёл клиент в бота — касание снимается после привязки.
      attribution: { code: await touchFor(chatId), telegramId: from?.id ?? null, chatId },
      // Ник — от Telegram, а не от модели. Просьба в системном промпте
      // «подставь contact_handle ровно это значение» исполняется почти
      // всегда, и это «почти» и есть лид, по которому менеджеру некуда
      // написать.
      origin: { tgUsername: from?.username ?? null },
      // Бриф с витрины едет в каждую реплику разговора, а не только в
      // первую: модель без него не знает ни состава заказа, ни того, что
      // квалификацию надо дописать в ту же заявку.
      brief: session.brief,
      ownerOnly: callhelper,
      channelNote: [
        channelNote(from, chatId, options.resuming === true, options.brief === true),
        options.scoutNote,
        broadcast ? BROADCAST_NOTE : null,
        // Арабского словаря у первички нет (сессия идёт по-английски), язык
        // человек выбрал кнопкой в начале бота — отвечаем на нём.
        (await botLangOf(chatId).catch(() => null)) === "ar" ? ARABIC_NOTE : null,
      ]
        .filter(Boolean)
        .join("\n\n"),
      // Поток здесь не нужен: Telegram показывает сообщение целиком, а
      // редактировать его на каждом токене — это гонка правок и мигающий
      // текст у клиента. Собираем ответ и отправляем один раз.
      onText: (chunk) => {
        reply += chunk;
      },
    });

    if (result.qualified) {
      session.qualified = true;
      session.requestNo = result.requestNo ?? session.requestNo;

      // Перелив закрывается здесь. Без этой отметки скаут неизмерим:
      // сигналы копятся, лиды приходят, а связи между ними нет — и на
      // вопрос «сколько сделок принёс холодный поиск» ответить нечем.
      await linkSignalsToLead(from?.id, result.requestNo);
    }
  } catch (error) {
    console.error("bot turn", error);
    stopTyping();
    await modelSilent(chatId, session, history, client, text, callhelper);
    return;
  }

  stopTyping();

  if (!reply.trim()) {
    console.error("bot turn: модель вернула пустой ответ");
    await modelSilent(chatId, session, history, client, text, callhelper);
    return;
  }
  await sendPlain(chatId, reply);
  history.push({ role: "assistant", content: reply.trim() });

  // Каждое обращение — владельцу и руководителю, с ответом из Telegram
  // (lib/qualify/bot-inbox-store.ts). Лид уже взят — слова клиента его
  // хозяину, переписка — в карточку (lib/qualify/lead-owner-notify.ts);
  // кому уже ушло обращение, второй строки не шлём. Клиенту уже ответили.
  // Новое — до того, как сессия получит всю историю: в карточку только дописываем.
  const fresh = history.slice(session.transcript.length);
  void notifyInbox({ client, text, botReply: reply.trim() || null, human: null, callhelper })
    .catch(() => new Set<number>())
    .then((notified) => tellLeadOwner({ username: from?.username ?? null, text, turns: fresh, skipChats: notified, ownerOnly: callhelper }))
    .catch((error: unknown) => {
      console.error("бот: хозяину лида не ушло", error instanceof Error ? error.message : error);
    });

  session.transcript = history;
  session.resumed = true;
  saveSession(chatId, session);
}

/**
 * Модель не ответила: кончились деньги на шлюзе, лежит прокси, пустой ответ.
 *
 * 26.10.2026 прокси proxy6 умер, ProxyAPI остался без денег, и клиентка в
 * 12:07 и 12:08 («нам нужен свой интернет-магазин») дважды получила «Напишите
 * ещё раз — обычно со второго всё проходит», а до владельца и руководителя
 * её слова не дошли вовсе: обращение уходило только после ответа модели.
 *
 * Теперь клиенту — честное «передали менеджеру» (один раз подряд), слова —
 * владельцу и руководителю «📩 Обращением в бота» с пометкой: ответ на него
 * уходит клиенту, модель после этого молчит, как после любого ответа
 * человека. Переписка сохраняется: вернётся модель — продолжит с ней.
 */
async function modelSilent(
  chatId: number,
  session: BotSession,
  history: BotSession["transcript"],
  client: InboxClient,
  text: string,
  callhelper = false,
) {
  const copy = botCopy(session.locale);
  const last = session.transcript[session.transcript.length - 1];
  if (!(last?.role === "assistant" && last.content === copy.later)) {
    await sendMessage(chatId, copy.later);
    history.push({ role: "assistant", content: copy.later });
  }
  const fresh = history.slice(session.transcript.length);
  void notifyInbox({ client, text, botReply: null, human: null, modelDown: true, callhelper })
    .catch(() => new Set<number>())
    .then((notified) => tellLeadOwner({ username: client.username, text, turns: fresh, skipChats: notified, ownerOnly: callhelper }))
    .catch((error: unknown) => {
      console.error("бот: обращение без ответа модели не ушло", error instanceof Error ? error.message : error);
    });
  session.transcript = history;
  saveSession(chatId, session);
}

function channelNote(
  from: TelegramUser | undefined,
  chatId: number,
  resuming: boolean,
  brief = false,
): string {
  const contact = handleOf(from, chatId);
  const name = from?.first_name?.trim();

  const lines = [
    "## Канал: Telegram",
    "",
    "Ты отвечаешь в Telegram, а не в чате на сайте. Что меняется:",
    "",
    `- Контакт клиента уже известен: ${contact}. Не спрашивай его и подставь в contact_handle ровно это значение. В avoid_asking добавь «контакт — есть, пишет из Telegram».`,
    name ? `- Его зовут ${name} (так подписан профиль). Обращайся по имени, но если он представится иначе — верь ему, а не профилю.` : null,
    "- Пиши обычным текстом. Никакой разметки: звёздочки, решётки и подчёркивания здесь показываются как есть и выглядят как мусор.",
    "- Одно сообщение — одна мысль, три-четыре предложения. Длинную простыню в мессенджере не читают.",
  ];

  if (brief) {
    lines.push(
      "",
      "Клиент только что открыл бота по ссылке с витрины, где отправил бриф (состав заказа — в разделе про бриф ниже). Переписки до этого не было.",
      "Единственная строка в истории, взятая в квадратные скобки, — служебная пометка о переходе, а не слова клиента. Не отвечай на неё и не делай выводов о языке по ней: язык разговора задан выше.",
    );
  }

  if (resuming) {
    lines.push(
      "",
      "Клиент только что перешёл сюда из чата на сайте — разговор выше вёл ты. Это не новое знакомство: не здоровайся как с незнакомцем и не начинай сначала.",
      "Последняя строка в переписке, взятая в квадратные скобки, — служебная пометка о нажатии кнопки, а не слова клиента. Не отвечай на неё и не делай выводов о языке по ней: язык разговора задан выше.",
      "Одной фразой покажи, что помнишь, о чём речь, и сразу задай следующий вопрос — тот, ответа на который ещё нет. Если для передачи менеджеру не хватает одной-двух деталей, спроси именно их и не растягивай.",
    );
  }

  return lines.filter(Boolean).join("\n");
}

// ───────────────────────────────────────────────────────────────────────────
// Служебное: только в чате отдела продаж и в группах
// ───────────────────────────────────────────────────────────────────────────

async function handleSales(message: NonNullable<Update["message"]>) {
  const text = (message.text ?? "").trim().toLowerCase();
  const chat = message.chat;

  // Вход из общего чата не выдаём никогда: ссылка одноразовая, но она
  // появилась бы на экране у всех, кто в чате. Зато и молчать нельзя —
  // молчание в ответ на команду читается как «бот сломался», и человек
  // идёт не в личку, а к владельцу. Отвечаем только своим: для
  // постороннего команда остаётся без ответа, как и была.
  if (loginCommand(message.text)) {
    const staff = message.from?.id ? await staffByTelegramId(message.from.id) : null;
    if (staff) {
      await sendMessage(
        chat.id,
        "Вход выдаётся только в личке — ссылка одноразовая, и здесь её увидели бы все. Напишите мне <code>/login</code> личным сообщением.",
      );
    }
    return;
  }

  // «Макет в боте» из лички владельца (владелец, 11.11.2026: «Я пытаюсь
  // протестировать бота, но видимо так как я владелец и сотрудник и админ -
  // не могу. Поправь»). Личка владельца — чат продаж, и /maket, ссылка
  // ?start=maket и ответы посреди сборки уходили сюда, мимо потока: бот
  // молчал. Здесь они идут в тот же поток, что у клиента; брифы — как были.
  if (chat.type === "private") {
    const raw = (message.text ?? "").trim();
    const locale = sessionFor(chat.id)?.locale ?? localeOf(message.from);
    const asks = /^\/(maket|mockup)(@\w+)?$/i.test(raw) || startPayloadOf(raw) === INSTANT_START;
    if (asks) {
      const ictx = await instantCtx(chat.id, message.from, locale);
      if (instantOpenFor(ictx)) {
        await beginInstant(ictx, instantDeps());
        return;
      }
    }
    if (raw && !raw.startsWith("/") && (await handleInstantText(chat.id, () => instantCtx(chat.id, message.from, locale), raw, instantDeps()))) return;
  }

  // Переход с сайта в чат отдела продаж. Так бывает ровно в одном случае:
  // владелец проверяет переезд разговора со своего же аккаунта, а его личный
  // чат и назначен чатом отдела продаж. Клиентский диалог здесь не ведётся
  // намеренно — иначе брифы и переписка с клиентами смешались бы в одном
  // окне. Молча показывать служебное сообщение нельзя: выглядит как поломка.
  if (text.startsWith("/start") && text.slice("/start".length).trim()) {
    await sendMessage(
      chat.id,
      [
        "<b>Это чат отдела продаж</b>, а не клиентский диалог.",
        "",
        "Переход с сайта сюда не подхватывается специально: в этом чате живут брифы, и мешать их с перепиской клиентов нельзя.",
        "",
        "Чтобы проверить переезд разговора — откройте ссылку с другого аккаунта Telegram.",
        "",
        `Если хотите вести клиентов из личного чата, перенесите брифы в группу: создайте её, добавьте бота, отправьте там <code>/id</code> и впишите новый ID в <code>TELEGRAM_SALES_CHAT_ID</code>.`,
      ].join("\n"),
    );
    return;
  }

  if (text.startsWith("/start") || text.startsWith("/id")) {
    await sendMessage(
      chat.id,
      [
        "<b>DevUz Studio · бот отдела продаж</b>",
        "",
        "Сюда приходят брифы по лидам: кто написал, что хочет, куда писать в ответ и с какой фразы начать.",
        "",
        `<b>ID этого чата:</b> <code>${chat.id}</code>`,
        "✅ Брифы настроены именно на этот чат — всё готово.",
      ].join("\n"),
    );
    return;
  }

  if (text.startsWith("/help")) {
    await sendMessage(
      chat.id,
      [
        "<b>Команды</b>",
        "",
        "/id — показать ID этого чата",
        "/help — эта справка",
        "",
        "Брифы приходят сюда сами. Под каждым — кнопки «Взять в работу» и «Отклонить»: они помечают лида в базе и показывают остальным, что он уже занят.",
        "",
        "Разговоры с клиентами идут в личках бота и сюда не попадают.",
      ].join("\n"),
    );
    return;
  }

  // Чат продаж — личка владельца (TELEGRAM_SALES_CHAT_ID): брифы приходят
  // сюда же, куда он пишет боту. Обычный текст в нём — помощнику и поиску
  // контакта, как у любого сотрудника; раньше бот здесь молчал (владелец,
  // 24.10.2026: «Я написал боту, нет ответа»). Группа продаж — как была.
  const raw = (message.text ?? "").trim();
  if (chat.type === "private" && raw && !raw.startsWith("/")) await handleStaffText(message, raw);
}

/**
 * Группа, не настроенная как отдел продаж.
 *
 * Отдаём только ID и только на явную команду: без него настроить новый чат
 * нельзя — после установки вебхука getUpdates перестаёт отдавать обновления,
 * и узнать ID неоткуда.
 */
async function handleGroup(message: NonNullable<Update["message"]>) {
  const text = (message.text ?? "").trim().toLowerCase();

  // Та же подсказка, что и в чате продаж, и по той же причине: сотрудник
  // мог перепутать окно. Постороннему — тишина.
  if (loginCommand(message.text)) {
    const staff = message.from?.id ? await staffByTelegramId(message.from.id) : null;
    if (staff) {
      await sendMessage(
        message.chat.id,
        "Вход выдаётся только в личке. Напишите мне <code>/login</code> личным сообщением.",
      );
    }
    return;
  }

  if (!text.startsWith("/id") && !text.startsWith("/start")) return;

  // Если отдел продаж уже настроен, подсказка по настройке никому здесь не
  // нужна: чат отдела продаж один, а эта группа — чужая. Молчим.
  if (process.env.TELEGRAM_SALES_CHAT_ID) return;

  const chat = message.chat;
  await sendMessage(
    chat.id,
    [
      "<b>DevUz Studio</b>",
      "",
      `<b>ID этой группы:</b> <code>${chat.id}</code>`,
      // Название группы задают её участники, а сообщение уходит с parse_mode
      // HTML. Группа с именем «DevUz <Sales>» без экранирования означала бы,
      // что бот молча не отвечает именно на ту команду, которой его настраивают.
      `Группа «${esc(chat.title ?? "без названия")}».`,
      "",
      "Чтобы брифы приходили сюда, впишите этот ID в переменную окружения <code>TELEGRAM_SALES_CHAT_ID</code> и перезапустите сайт.",
    ].join("\n"),
  );
}

/** Кнопки под брифом: закрепить лида за собой или отклонить. */
/**
 * Нажатие кнопки под брифом.
 *
 * Нажавший опознаётся по его числовому id в Telegram и превращается в
 * сотрудника из базы — то же самое, что делает вход в панель. Раньше здесь
 * записывалось имя из профиля: строка, которую человек меняет в настройках
 * за секунду, и по которой нельзя ни спросить с конкретного менеджера, ни
 * связать лида с его карточкой. Хуже того, нажать могли и посторонние: в
 * чат отдела продаж людей добавляют, а вот из брифов их потом не выгоняют.
 *
 * Владение считается тем же кодом, что и в панели (takeLead/setStatus), а
 * не отдельным запросом. Две реализации одного правила разойдутся: гонку
 * за горячим лидом надёжно решает только условие внутри самого update, и
 * дублировать его во втором месте — значит однажды отдать лида двоим.
 *
 * Проверка места нажатия — по действию, а не одна на все кнопки. Раньше
 * здесь стояло общее «только из чата отдела продаж», и это было верно,
 * пока кнопки были одни: они висели под брифом. Кнопки напоминаний живут
 * в личке сотрудника — под общее правило они не попадают ни при каких
 * условиях, и с ним напоминание отвечало бы «Недоступно» своему же
 * адресату.
 */
async function handleButton(query: NonNullable<Update["callback_query"]>) {
  if (!query.data) return;

  const chatId = query.message?.chat.id;
  const parts = query.data.split(":");

  // «Макет в боте»: «Сайта нет» и выбор ниши — только в своей личке.
  if (parts[0] === INSTANT_CB) {
    if (chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    await answerCallback(query.id, "");
    const locale = sessionFor(chatId)?.locale ?? localeOf(query.from);
    // «У меня другой вопрос» — прежний разговор с первичкой.
    if ((await handleInstantButton(await instantCtx(chatId, query.from, locale), parts, instantDeps())) === "other") {
      if (!sessionFor(chatId)) startSession(chatId, locale);
      await sendMessage(chatId, botCopy(locale).welcome);
    }
    return;
  }

  // Язык присланного кружка: только личка того, кто его прислал.
  if (parts[0] === CIRCLE_CALLBACK) {
    if (chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    await handleCircleLang(query, parts);
    return;
  }

  // Приглашение «Работа с блогерами»: только личка адресата, ответ — один раз
  // (lib/admin/blogger-invite-store).
  if (parts[0] === INVITE_CALLBACK) {
    const cb = parseInviteCallback(parts);
    const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
    if (!cb || !staff || chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    const result = await answerInvite(staff, cb.answer, chatId, query.message?.message_id ?? null);
    await answerCallback(
      query.id,
      result === "saved" ? (cb.answer === "yes" ? "Принято" : "Ответ записан") : result === "already" ? ALREADY_ANSWERED : "Недоступно",
    );
    return;
  }

  // «🔑 Сгенерировать пароль» под строкой «Макет закрылся паролем» (lib/proto/
  // auto-close): пароль на сутки, как в разделе «Макеты», — любому сотруднику,
  // в своей личке.
  if (parts[0] === CODE_CALLBACK) {
    const cb = parseCodeCallback(parts);
    const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
    if (!cb || !staff || chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    const code = await mockupCode(`p:${cb.protoId}`, staff, null);
    if (!code.ok) {
      await answerCallback(query.id, code.reason === "not_found" ? "Макет не найден" : "Пароль не выдался");
      return;
    }
    await answerCallback(query.id, "Пароль выдан");
    await sendMessage(chatId, `🔑 Пароль ${code.code} — до ${code.until}. Текст для клиента:\n\n${esc(code.message)}`);
    return;
  }

  // Кнопки под макетом клиента: «Закрыть паролем», «Утверждён → Егору».
  // Только в личке владельца или руководителя (проверка роли — в actOnOffer).
  if (parts[0] === MOCKUP_CALLBACK) {
    const cb = parseMockupCallback(parts);
    const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
    if (!cb || !staff || chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    const result = await actOnOffer(cb, staff);
    if (!result.ok) {
      await answerCallback(query.id, result.why);
      return;
    }
    await answerCallback(query.id, cb.kind === "approve" ? "Передано в работу" : "Пароль выдан");
    if (result.card && query.message?.message_id) await editMessage(chatId, query.message.message_id, result.card.text, result.card.rows);
    await sendMessage(chatId, result.reply);
    return;
  }

  // «Порядок в лидах»: «Выиграли» / «Проиграли» / «Ещё в работе» под
  // утренним вопросом бота (lib/admin/lead-tidy.ts). Только своя личка.
  if (parts[0] === TIDY_CALLBACK) {
    const cb = parseTidyCallback(parts);
    const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
    if (!cb || !staff || chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    const result = await answerTidy(
      staff,
      cb.answer,
      cb.leadId,
      chatId,
      query.message?.message_id ?? null,
      query.message?.reply_markup?.inline_keyboard ?? null,
    );
    await answerCallback(
      query.id,
      result === "ok"
        ? "Записал"
        : result === "nowait"
          ? NO_MORE_WAIT
          : result === "forbidden"
          ? "Этот лид уже не у вас"
          : result === "gone"
            ? "Лида больше нет"
            : "Не получилось — откройте карточку",
    );
    return;
  }

  // Тесты «Обучения»: только личка того, кто проходит тест.
  if (parts[0] === LEARN_CALLBACK) {
    if (chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    await handleLearnButton(query, parts);
    return;
  }

  // Напоминания: личка сотрудника, и только своя.
  if (parts[0] === "rem") {
    if (chatId === undefined || chatId !== query.from?.id || isSalesChat(chatId)) {
      // Напоминание в общем чате означало бы, что личное дело менеджера
      // читают все, — такого сообщения мы не отправляем, значит и нажатие
      // оттуда пришло не от нас.
      await answerCallback(query.id, "Недоступно");
      return;
    }
    await handleReminderButton(query, parts[1] ?? "", parts[2] ?? "");
    return;
  }

  // Просьба передать лид: решают руководитель и владелец, у себя в личке.
  if (parts[0] === "tr") {
    if (chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    await handleTransferButton(query, parts[1] ?? "", parts[2] ?? "");
    return;
  }

  // «Клиент отказался» / «Игнорирует» и «⏸ Не получать лиды» под
  // карточкой — только в личке: такие сообщения бот шлёт только туда.
  if (parts[0] === "tc" || parts[0] === "ls") {
    if (chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    if (parts[0] === "tc") await handleCloseButton(query, parts[1] ?? "", parts[2] ?? "");
    else await handleStreamButton(query, parts[1] ?? "");
    return;
  }

  // Задачи команды: личка исполнителя, и только его задача — это
  // проверяет actOnTask.
  if (parts[0] === TASK_CALLBACK) {
    if (chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    await handleTaskButton(query, parts[1] ?? "", parts[2] ?? "");
    return;
  }

  // «🛠 Беру прототип»: рассылка уходит каждому в личку, взять может
  // первый нажавший (lib/admin/prototype-claim-store).
  if (parts[0] === PROTO_CALLBACK) {
    if (chatId === undefined || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    await handlePrototypeButton(query, parts[1] ?? "");
    return;
  }

  // «✋ Отвечу сам» под «Ваш лид ответил» (lib/admin/reply-heads-up.ts):
  // модель молчит, её ещё не ушедший ответ снимается. Только в личке.
  if (parts[0] === "tk") {
    const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
    if (!staff || !parts[1] || chatId !== query.from?.id) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    const taken = await takeOverFromBot(parts[1], staff);
    if (!taken.ok) {
      await answerCallback(query.id, taken.reason === "gone" ? "Касания уже нет" : "Это касание ведёт другой человек");
      return;
    }
    await answerCallback(query.id, "Разговор ваш, модель молчит");
    if (query.message) {
      await markBriefHandled(query.message.chat.id, query.message.message_id, "✋ Отвечаете сами");
      const said = `Модель больше не отвечает ${esc(taken.host)}. Ответить клиенту можно прямо в карточке лида — уйдёт с того же аккаунта.`;
      if (taken.leadId) {
        await sendWithButtons(query.message.chat.id, said, [{ text: "Открыть переписку", panel: `/admin/leads/${taken.leadId}#talk` }]);
      } else {
        await sendMessage(query.message.chat.id, said);
      }
    }
    return;
  }

  // Порция дня: тоже личка сотрудника, и тоже только своя.
  if (parts[0] === "tp") {
    if (chatId !== undefined && isSalesChat(chatId)) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    await handlePortionButton(query, parts[1] ?? "", parts[2] ?? "");
    return;
  }

  // Кнопки под карточкой лида — в чате отдела продаж и в личке сотрудника.
  //
  // Раньше здесь было «только чат продаж»: карточки висели там одни. С тех
  // пор карточка приходит каждому в личку, а предложение очереди — «лид
  // ваш на 30 минут» — только в личку, и «Взять в работу» под ним отвечало
  // «Недоступно» самому адресату. Личка — это чат, где id чата совпадает с
  // id нажавшего: туда бот пишет сам, и посторонний в неё не попадёт. Любая
  // другая группа — по-прежнему «Недоступно».
  if (chatId !== undefined && !isSalesChat(chatId) && chatId !== query.from?.id) {
    await answerCallback(query.id, "Недоступно");
    return;
  }

  const [action, leadId] = parts;

  if (action === "noop") {
    // Кнопка-статус под разобранным брифом: нажатие ничего не меняет, но
    // Telegram ждёт ответа, иначе у нажавшего висит «часики».
    await answerCallback(query.id, "Этот лид уже разобран");
    return;
  }

  // «🗑 Мусор» — лид удаляется и уходит из очереди (lib/admin/lead-trash.ts):
  // владелец и руководитель — любой, менеджер — ничей или свой. Права решает
  // trashLead по роли и лиду, а не
  // то, что кнопка нарисована: колбэк можно прислать и руками.
  if (action === "trash") {
    const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
    if (!staff || !seesTrash(staff.role) || !leadId) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    const here = query.message ? { chatId: query.message.chat.id, messageId: query.message.message_id } : undefined;
    const trashed = await trashLead(leadId, staff, here);
    if (!trashed.ok) {
      await answerCallback(
        query.id,
        trashed.reason === "gone"
          ? "Лида уже нет"
          : trashed.reason === "not_yours"
            ? "Лид уже взял другой менеджер — удалить его могут он, руководитель или владелец"
            : "Не удалось удалить — откройте карточку",
      );
      if (trashed.reason === "gone" && here) await setButtons(here.chatId, here.messageId, []);
      return;
    }
    await answerCallback(query.id, "Удалён, из очереди убран");
    if (here) await setButtons(here.chatId, here.messageId, []);
    return;
  }

  if (action !== "take" && action !== "drop") {
    await answerCallback(query.id, "Неизвестная команда");
    return;
  }

  const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
  if (!staff) {
    // Формулировка нарочно не говорит «вас нет в списке сотрудников»: тем же
    // текстом бот отвечает и на неизвестную команду, поэтому кнопка не
    // превращается в способ проверять, кто в студии работает.
    await answerCallback(query.id, "Недоступно");
    return;
  }

  // Адрес нажавшего нам неизвестен: запрос приходит с серверов Telegram, и
  // записать их адрес значило бы соврать в журнале. Пустая строка станет
  // в базе NULL, а откуда пришло действие, скажет meta.via.
  const ip = "";

  try {
    const taken = await takeLead(leadId, staff, ip, "telegram");

    if (!taken.ok && taken.reason === "taken") {
      await answerCallback(query.id, "Лида уже взял кто-то другой");
      return;
    }
    // Очередь: лид сейчас предложен другому, и в его полчаса взять нельзя.
    // Кто именно — не говорим: кнопка не должна становиться способом
    // узнавать, кому достаются лиды, и начинать с этим спор в чате.
    if (!taken.ok && taken.reason === "queued") {
      await answerCallback(query.id, "Не ваша очередь — лид сейчас предложен другому");
      return;
    }
    // Ночной лид: свою равную долю человек уже взял, а на месте коллега, у
    // которого меньше (lib/admin/lead-queue.ts, shareBlocks) — 10 минут его.
    if (!taken.ok && taken.reason === "share") {
      await answerCallback(query.id, "Ваша доля за месяц взята, а на месте коллега, у которого меньше. Через 10 минут, если никто не возьмёт, сможете вы");
      return;
    }
    if (!taken.ok) {
      await answerCallback(query.id, "Не удалось — откройте карточку в панели");
      return;
    }

    // «Отклонить» — это тоже решение по лиду, и у него должен быть автор.
    // Поэтому отклонение идёт через взятие: сперва лид закрепляется за
    // нажавшим, потом закрывается. В журнале остаются обе строки, и на
    // разборе видно, кто именно решил, что этот клиент нам не нужен.
    if (action === "drop") {
      const dropped = await setStatus(leadId, "dropped", staff, ip, "telegram");
      if (!dropped.ok) {
        await answerCallback(query.id, "Взял, но не смог отклонить — откройте карточку");
        return;
      }
    }

    await answerCallback(
      query.id,
      action === "take" ? "Лид закреплён за вами" : "Лид отклонён",
    );

    const label = handledLabel(action === "take" ? "take" : "drop", staff);
    if (query.message) {
      await markBriefHandled(query.message.chat.id, query.message.message_id, label, leadId);
    }
    // Остальные копии — у всей команды. Без этого надпись менялась только у
    // нажавшего, а семеро других видели живые кнопки у занятого лида.
    await markLeadCards(
      leadId,
      label,
      query.message ? { chatId: query.message.chat.id, messageId: query.message.message_id } : undefined,
    );
  } catch (error) {
    console.error("telegram webhook", error);
    await answerCallback(query.id, "Не удалось обновить статус");
  }
}

/**
 * «Подтвердить» / «Отклонить» под просьбой о передаче лида.
 *
 * Право — не то, что сообщение пришло в эту личку: колбэк можно прислать и
 * с чужой полезной нагрузкой. Решает decideTransfer — он сам проверяет роль
 * и пишет решение только поверх открытой просьбы, так что второе нажатие
 * (или нажатие у второго руководителя) решения не удвоит.
 */
async function handleTransferButton(
  query: NonNullable<Update["callback_query"]>,
  action: string,
  transferId: string,
) {
  const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
  if (!staff || !approves(staff.role) || !transferId || (action !== "ok" && action !== "no")) {
    await answerCallback(query.id, "Недоступно");
    return;
  }

  try {
    const decision = action === "ok" ? "approved" : "declined";
    // Адрес нажавшего неизвестен: запрос приходит с серверов Telegram.
    const result = await decideTransfer(transferId, decision, staff, "");
    if (result.ok) {
      await answerCallback(query.id, decision === "approved" ? "Подтверждено — лид передан" : "Отклонено — лид остаётся у прежнего");
      return;
    }
    if (result.reason === "pending") {
      await answerCallback(query.id, "Эту просьбу уже решили");
      if (query.message) await markBriefHandled(query.message.chat.id, query.message.message_id, "Уже решено");
      return;
    }
    await answerCallback(query.id, "Не получилось — откройте лид в панели");
  } catch (error) {
    console.error("telegram webhook: передача лида", error);
    await answerCallback(query.id, "Не получилось — откройте лид в панели");
  }
}

/** На сколько откладывает кнопка «+2 часа». */
const SNOOZE_HOURS = 2;

/**
 * Кнопки под напоминанием: отложить и закрыть.
 *
 * Право проверяется не тем, что сообщение пришло в личку этого человека, —
 * колбэк можно прислать и с чужой полезной нагрузкой. Оно проверяется в
 * самом update: completeReminder и snoozeReminder дописывают условие по
 * staff_id, и чужое напоминание просто не находится.
 */
async function handleReminderButton(
  query: NonNullable<Update["callback_query"]>,
  action: string,
  reminderId: string,
) {
  const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
  if (!staff || !reminderId) {
    await answerCallback(query.id, "Недоступно");
    return;
  }

  // Адрес нажавшего неизвестен: запрос приходит с серверов Telegram.
  const ip = "";

  try {
    if (action === "done") {
      const ok = await completeReminder(reminderId, staff, ip, "telegram");
      await answerCallback(query.id, ok ? "Закрыто" : "Уже закрыто или не ваше");
      if (ok && query.message) {
        await markBriefHandled(query.message.chat.id, query.message.message_id, "✅ Закрыто");
      }
      return;
    }

    if (action === "snooze") {
      const ok = await snoozeReminder(reminderId, staff, SNOOZE_HOURS, ip, "telegram");
      await answerCallback(
        query.id,
        ok ? `Напомню через ${SNOOZE_HOURS} часа` : "Уже закрыто или не ваше",
      );
      if (ok && query.message) {
        await markBriefHandled(
          query.message.chat.id,
          query.message.message_id,
          `🕑 Отложено на ${SNOOZE_HOURS} часа`,
        );
      }
      return;
    }

    await answerCallback(query.id, "Неизвестная команда");
  } catch (error) {
    console.error("telegram webhook", error);
    await answerCallback(query.id, "Не получилось");
  }
}

/**
 * Кнопки под позицией порции дня: отправить через бота, «написал сам»,
 * «не подходит».
 *
 * Только свою порцию и только сегодня: кнопка из вчерашнего сообщения или
 * пересланного чужого ничего не делает. Действия — те же, что в панели, со
 * всеми их проверками: письмо с выдуманной цифрой бот так же не отправит.
 */
async function handlePortionButton(
  query: NonNullable<Update["callback_query"]>,
  action: string,
  prospectId: string,
) {
  const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
  // «✋ Напишу сам — не отправлять» — не только под сегодняшней порцией:
  // письмо, поставленное вчера, может ждать ограниченный аккаунт до завтра,
  // и снять его нужно и тогда. Право — своё письмо, у руководителя и
  // владельца — любое (mayWriteMyself).
  if (staff && prospectId && action === "own") {
    await writeMyselfFromBot(query, staff, prospectId);
    return;
  }
  // «✏️ Изменить текст» — тоже не только сегодня: письмо в очереди и
  // отправленное правятся и завтра. Право проверяет editAllowed.
  if (staff && prospectId && action === "edit") {
    await askTextEdit(query, staff, prospectId);
    return;
  }
  const source = staff && prospectId ? await portionSource(staff.id, prospectId) : null;
  if (!staff || !source) {
    await answerCallback(query.id, "Это не ваша порция на сегодня");
    return;
  }
  const ip = "";
  const done = async (label: string) => {
    await answerCallback(query.id, label);
    if (query.message) await markBriefHandled(query.message.chat.id, query.message.message_id, label);
  };
  // Касание сделано — под карточкой встают «Клиент отказался» и
  // «Игнорирует»: чем кончилось, станет ясно позже, и закрыть касание
  // удобнее всего из той же карточки.
  const touched = async (label: string, queued = false) => {
    await answerCallback(query.id, label);
    if (query.message) await setButtons(query.message.chat.id, query.message.message_id, closeRows(prospectId, label, queued));
  };

  try {
    if (action === "send") {
      const prospect = await prospectById(prospectId);
      const message = prospect?.message?.trim();
      if (!message) {
        await answerCallback(query.id, "Текст ещё не готов — откройте карточку в панели");
        return;
      }
      const result = await queueOutreach(prospectId, message, staff, ip);
      if (!result.ok) {
        // Причина — словами: «кнопка не работает» менеджеры говорят ровно
        // тогда, когда отказ молчаливый.
        await answerCallback(query.id, result.why === "no_way" ? "Писать некуда — нет контакта" : `Не отправлено: ${result.why}`.slice(0, 190));
        return;
      }
      // Когда примерно уйдёт — прямо на кнопке под карточкой: менеджеры
      // переживали, что письмо «в очереди» не уйдёт вовсе (queue-eta.ts).
      const now = Date.now();
      const queued = botQueueNote((await loadQueueEtas(now)).get(prospectId), now);
      await touched(queued.label, true);
      if (queued.note && query.message) await sendMessage(query.message.chat.id, queued.note);
      if (source === "stream") await feedStream(staff.id);
      return;
    }
    if (action === "self") {
      const result = await markSelfContacted(prospectId, staff, "Порция дня: написал сам", ip);
      if (!result.ok) {
        await answerCallback(query.id, result.why.slice(0, 190));
        return;
      }
      await touched("✋ Отмечено: написал сам");
      if (source === "stream") await feedStream(staff.id);
      return;
    }
    if (action === "skip" && source === "stream") {
      // В потоке замен нет — следующая компания приходит и так.
      if (!(await skipProspect(prospectId, "Поток: не подошла", staff))) {
        await answerCallback(query.id, "Эту компанию ведёт другой сотрудник.");
        return;
      }
      await done("✖ Не подошла · следующая придёт");
      await feedStream(staff.id);
      return;
    }
    if (action === "skip") {
      if (!(await skipProspect(prospectId, "Порция дня: не подошла", staff))) {
        await answerCallback(query.id, "Эту компанию ведёт другой сотрудник.");
        return;
      }
      // В счёт порции идут только касания, поэтому на место пропущенной —
      // сразу новая компания. Выдаём до ответа (это быстро), чтобы сказать
      // человеку, будет ли замена; письмо и карточка — после ответа.
      const top = await topUpPortion(staff.id);
      await done(
        top.made.length
          ? "✖ Не подошла · замена ниже"
          : top.empty
            ? "✖ Не подошла · в пуле пусто"
            : top.limit
              ? "✖ Не подошла · замены на сегодня всё"
              : "✖ Не подошла",
      );
      for (const item of top.made) await deliverReplacement(item.rowId);
      return;
    }
    await answerCallback(query.id, "Неизвестная команда");
  } catch (error) {
    console.error("telegram webhook: порция", error);
    await answerCallback(query.id, "Не получилось");
  }
}

/**
 * «✋ Напишу сам — не отправлять» под письмом в очереди
 * (lib/admin/write-myself.ts): бот письмо не отправит, карточка
 * становится «связался сам», а в ответ приходит, кому писать, и текст,
 * который копируется нажатием.
 *
 * Пока карточка лежала, письмо могло уйти — тогда кнопка под ней гаснет и
 * говорит об этом, а не висит до следующего нажатия.
 */
async function writeMyselfFromBot(
  query: NonNullable<Update["callback_query"]>,
  staff: Staff,
  prospectId: string,
) {
  const relabel = async (label: string) => {
    await answerCallback(query.id, label);
    if (query.message) await setButtons(query.message.chat.id, query.message.message_id, closeRows(prospectId, label));
  };
  try {
    const prospect = await prospectById(prospectId);
    if (!prospect) {
      await answerCallback(query.id, "Такой компании в списке уже нет");
      return;
    }
    if (prospect.status !== "sending") {
      await relabel(
        prospect.status === "sent" && prospect.target_kind !== "manual"
          ? "📤 Бот уже отправил это письмо"
          : "✋ Письмо уже не в очереди",
      );
      return;
    }
    if (!mayWriteMyself(prospect, staff)) {
      await answerCallback(query.id, "Это письмо поставил в очередь другой человек — снять его может он, руководитель или владелец");
      return;
    }
    const result = await markSelfContacted(prospectId, staff, WRITE_MYSELF_NOTE, "");
    if (!result.ok) {
      if (result.code === "bot_sent") await relabel("📤 Бот уже отправил это письмо");
      else await answerCallback(query.id, result.why.slice(0, 190));
      return;
    }
    await relabel(WRITE_MYSELF_DONE);
    if (query.message) {
      const link = writeMyselfLink(prospect);
      const note = writeMyselfNote(prospect, esc);
      if (link) await sendWithRows(query.message.chat.id, note, [[link]]);
      else await sendMessage(query.message.chat.id, note);
    }
  } catch (error) {
    console.error("telegram webhook: напишу сам", error);
    await answerCallback(query.id, "Не получилось — откройте карточку в панели");
  }
}

/**
 * «✏️ Изменить текст» (lib/admin/bot-text-edit.ts): бот присылает текущий
 * текст и просит прислать исправленный ответом на это сообщение. Номер
 * просьбы запоминается — по нему ответ найдёт карточку.
 */
async function askTextEdit(query: NonNullable<Update["callback_query"]>, staff: Staff, prospectId: string) {
  try {
    const allowed = await editAllowed(prospectId, staff);
    if (!allowed.ok) {
      await answerCallback(query.id, allowed.why.slice(0, 190));
      return;
    }
    const chat = query.message?.chat.id ?? query.from?.id;
    if (chat === undefined) {
      await answerCallback(query.id, "Недоступно");
      return;
    }
    const id = await sendForceReply(chat, askText(allowed.prospect, esc), ASK_PLACEHOLDER);
    if (!id || !(await rememberAsk(chat, id, prospectId, staff.id))) {
      await answerCallback(query.id, REFUSAL.offline.slice(0, 190));
      return;
    }
    await answerCallback(query.id, "Пришлите исправленный текст ответом");
  } catch (error) {
    console.error("telegram webhook: изменить текст", error);
    await answerCallback(query.id, "Не получилось — откройте карточку в панели");
  }
}

/**
 * Ответ на просьбу «✏️ Изменить текст». true — это была наша просьба и
 * ответ разобран здесь (сохранён или отказ словами); false — ответ на
 * другое сообщение, и текст идёт дальше обычным путём.
 */
async function handleTextEditReply(message: NonNullable<Update["message"]>): Promise<boolean> {
  const replyTo = message.reply_to_message?.message_id;
  if (!replyTo) return false;
  const ask = await askFor(message.chat.id, replyTo);
  if (!ask) return false;
  const staff = message.from?.id ? await staffByTelegramId(message.from.id) : null;
  if (!staff) {
    await sendMessage(message.chat.id, REFUSAL.notYours);
    return true;
  }
  try {
    const result = await applyBotEdit(ask, staff, message.text ?? "");
    if (!result.ok) {
      await sendMessage(message.chat.id, result.problems?.length ? problemsReply(result.problems, esc) : esc(result.why));
      return true;
    }
    const p = result.prospect;
    if (result.stage === "card") {
      await sendWithRows(
        message.chat.id,
        ["✏️ <b>Текст исправлен.</b> Карточка с новым текстом — кнопки те же.", "", itemText(p, "Исправлено", await helloTexts())].join("\n"),
        itemButtons(p),
      );
    } else if (result.stage === "queued") {
      await sendWithRows(
        message.chat.id,
        `✏️ <b>Письмо в очереди исправлено.</b> Бот отправит уже новый текст.\n\n<code>${esc(p.message ?? "")}</code>`,
        closeRows(p.id, "✏️ Исправлено · в очереди", true),
      );
    } else {
      await sendMessage(
        message.chat.id,
        result.waiting
          ? "✏️ <b>Исправление ждёт бота.</b> Письмо уже у клиента — бот поправит его с того же рабочего аккаунта, обычно за минуту. Чем кончилось — видно в карточке в панели."
          : `✏️ <b>Письмо исправлено.</b> Клиенту уйдёт уже новый текст.\n\n<code>${esc(p.message ?? "")}</code>`,
      );
    }
  } catch (error) {
    console.error("telegram webhook: исправленный текст", error);
    await sendMessage(message.chat.id, REFUSAL.offline);
  }
  return true;
}

/**
 * «🙅 Клиент отказался» / «🔇 Игнорирует» под карточкой касания и под
 * ответом клиента.
 *
 * Право и состояние проверяет closeTouch — тот же, что в панели: чужое
 * касание, ещё не отправленное или уже закрытое бот не закроет, а ответит
 * словами почему.
 */
async function handleCloseButton(
  query: NonNullable<Update["callback_query"]>,
  reason: string,
  prospectId: string,
) {
  const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
  if (!staff || !prospectId || !isCloseReason(reason)) {
    await answerCallback(query.id, "Недоступно");
    return;
  }
  try {
    const result = await closeTouch(prospectId, reason, staff, "", "telegram");
    if (!result.ok) {
      await answerCallback(query.id, result.why.slice(0, 190));
      return;
    }
    await answerCallback(query.id, result.leadClosed ? `${CLOSE_TEXT[reason].done}, лид закрыт` : CLOSE_TEXT[reason].done);
    if (query.message) await markBriefHandled(query.message.chat.id, query.message.message_id, CLOSE_TEXT[reason].done);
  } catch (error) {
    console.error("telegram webhook: закрытие касания", error);
    await answerCallback(query.id, "Не получилось — откройте карточку в панели");
  }
}

/** «⏸ Не получать лиды» под карточкой потока — то же, что кнопка внизу чата. */
async function handleStreamButton(query: NonNullable<Update["callback_query"]>, action: string) {
  const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
  if (!staff || action !== "off") {
    await answerCallback(query.id, "Недоступно");
    return;
  }
  const result = await setStream(staff, false);
  if (!result.ok) {
    await answerCallback(query.id, "Не получилось — попробуйте через минуту");
    return;
  }
  await answerCallback(query.id, result.changed ? "Поток выключен" : "Поток уже выключен");
  if (result.changed && query.message) await answerStream(query.message.chat.id, false);
}

// ───────────────────────────────────────────────────────────────────────────
// Задачи команды
// ───────────────────────────────────────────────────────────────────────────

const TASK_REFUSAL: Record<Exclude<ActResult, { ok: true }>["reason"], string> = {
  not_yours: "Это не ваша задача",
  closed: "Задача уже закрыта",
  taken: "Задача уже в работе",
  changed: "Задачу только что изменили — откройте панель",
  gone: "Задачи больше нет",
  past: "Этот срок уже прошёл",
  far: "Срок дальше чем через год",
  offline: "Не получилось — попробуйте через минуту",
  failed: "Не получилось — попробуйте через минуту",
};

const TASK_DONE: Record<TaskAction, string> = {
  take: "Задача в работе",
  done: "Отмечено: сделано",
  failed: "Отмечено: не сделано",
  move: "Срок перенесён",
  cancel: "Задача отменена",
};

/**
 * Кнопки под сообщением о задаче: «Взять в работу», «Сделано», «Не
 * сделано», «Перенести срок» и варианты переноса.
 *
 * Все действия — через actOnTask, с теми же проверками, что в панели:
 * чужую задачу из пересланного сообщения не закрыть. Кнопки переписываются
 * под тем же сообщением, на которое нажали.
 */
async function handleTaskButton(query: NonNullable<Update["callback_query"]>, action: string, taskId: string) {
  const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
  if (!staff || !taskId) {
    await answerCallback(query.id, "Недоступно");
    return;
  }
  const here = query.message ? { chat: query.message.chat.id, messageId: query.message.message_id } : undefined;
  // Надпись «✅ Сделано» под закрытой задачей: нажатие ничего не меняет,
  // но Telegram ждёт ответа, иначе у нажавшего висят «часики».
  if (action === "noop") {
    await answerCallback(query.id, TASK_REFUSAL.closed);
    return;
  }

  try {
    const task = await taskById(taskId);
    if (!task || task.assignee_id !== staff.id) {
      await answerCallback(query.id, task ? TASK_REFUSAL.not_yours : TASK_REFUSAL.gone);
      return;
    }

    // Показать варианты переноса или вернуть прежние кнопки — без записи.
    if (action === "move" || action === "back") {
      if (here) await setButtons(here.chat, here.messageId, action === "move" ? moveRows(task.id) : taskRows(task));
      await answerCallback(query.id, action === "move" ? "Выберите новый срок" : "");
      return;
    }

    if (action === "own") {
      const ok = await awaitDate(task.id, staff.id);
      await answerCallback(query.id, ok ? "Напишите новый срок сообщением" : TASK_REFUSAL.closed);
      if (ok && here) await sendMessage(here.chat, datePrompt(task.office));
      return;
    }

    let kind: TaskAction;
    let newDue: Date | undefined;
    if (action === "take" || action === "done" || action === "failed") {
      kind = action;
    } else if (isMove(action)) {
      kind = "move";
      newDue = movedDue(action, task.due_at ? new Date(task.due_at) : null, new Date(), task.office);
    } else {
      await answerCallback(query.id, "Неизвестная команда");
      return;
    }

    const result = await actOnTask(task.id, staff, kind, { ip: "", via: "telegram", newDue });
    if (!result.ok) {
      await answerCallback(query.id, TASK_REFUSAL[result.reason]);
      return;
    }
    await answerCallback(
      query.id,
      kind === "move" ? `${TASK_DONE.move} на ${dueText(result.task.due_at, result.task.office)}` : TASK_DONE[kind],
    );
    // Карточка целиком, а не только кнопки: после переноса в ней новый срок.
    if (here) await showTask(result.task, here);
    await afterAct(result.task, result.eventId, new Date(), here);
  } catch (error) {
    console.error("telegram webhook: задача", error);
    await answerCallback(query.id, "Не получилось — откройте панель");
  }
}

/**
 * Текст «05.10 15:00» после «Своя дата». true — сообщение разобрано здесь;
 * false — бот срока не ждал, и текст идёт дальше обычным путём.
 */
async function handleTaskDate(message: NonNullable<Update["message"]>): Promise<boolean> {
  const staff = message.from?.id ? await staffByTelegramId(message.from.id) : null;
  if (!staff) return false;
  const task = await taskAwaitingDate(staff.id);
  if (!task) return false;

  const now = new Date();
  const due = parseDueText(message.text ?? "", now, task.office);
  if (!due) {
    await sendMessage(message.chat.id, `Такой даты нет. ${datePrompt(task.office)}`);
    return true;
  }
  const result = await actOnTask(task.id, staff, "move", { ip: "", via: "telegram", newDue: due }, now);
  if (!result.ok) {
    await sendMessage(
      message.chat.id,
      result.reason === "past" || result.reason === "far"
        ? `${TASK_REFUSAL[result.reason]}. ${datePrompt(task.office)}`
        : TASK_REFUSAL[result.reason],
    );
    return true;
  }
  await sendMessage(
    message.chat.id,
    `🕑 Срок задачи «${esc(result.task.title)}» перенесён на <b>${dueText(result.task.due_at, result.task.office)}</b>.`,
  );
  await afterAct(result.task, result.eventId, now);
  return true;
}

/**
 * «🛠 Беру прототип» — кто первый нажал, того и лид.
 *
 * Владелец, 02.10.2026: «после подтверждения, что надо прототип, — сразу
 * уведомление всем в телеграм, и кто успеет взять — того и лид». Взятие
 * атомарное (takePrototype); у всех остальных кнопка сразу гаснет и
 * показывает, кто взял, — иначе второй узнал бы об этом, только нажав.
 */
async function handlePrototypeButton(query: NonNullable<Update["callback_query"]>, prospectId: string) {
  const staff = query.from?.id ? await staffByTelegramId(query.from.id) : null;
  if (!staff || !prospectId) {
    await answerCallback(query.id, "Недоступно");
    return;
  }

  const taken = await takePrototype(prospectId, staff);
  if (!taken.ok) {
    await answerCallback(
      query.id,
      taken.reason === "taken"
        ? `Прототип уже взяли${taken.by ? ` — ${taken.by}` : ""}`
        : taken.reason === "early"
          ? `Первые ${PROTO_FIRST_MINUTES} минут прототип у автора касания`
          : "Не удалось — откройте «Холодные касания» в панели",
    );
    return;
  }

  await answerCallback(query.id, `Прототип ваш — до ${tashkentClock(taken.deadline)}`);

  const label = protoTakenLabel(staff);
  await Promise.all(
    taken.notices.map((n) => setButtons(n.chatId, n.messageId, [[{ text: label, callback_data: "noop" }]])),
  );

  const chat = query.from?.id ?? 0;
  const text = protoTakerText({ host: taken.host, deadline: taken.deadline }, esc);
  if (taken.leadId) {
    await sendWithRows(chat, text, [[{ text: "🔓 Открыть лид", panel: `/admin/leads/${taken.leadId}` }]]);
  } else {
    await sendMessage(chat, text);
  }

  if (taken.previous) {
    const { data: prev } = (await serviceClient()
      ?.from("staff")
      .select("telegram_user_id")
      .eq("id", taken.previous)
      .eq("is_active", true)
      .maybeSingle()) ?? { data: null };
    const prevChat = Number(prev?.telegram_user_id);
    if (Number.isFinite(prevChat) && prevChat !== 0) {
      await sendMessage(prevChat, protoMovedText({ host: taken.host, who: staff.username ? `@${staff.username}` : staff.display_name }, esc));
    }
  }
}
