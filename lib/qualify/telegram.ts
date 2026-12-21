import { allowsTelegramChat, leadTargets, salesChat } from "@/lib/admin/office-bot";
import { currentOffice } from "@/lib/admin/office-context";
import { channelLabel, contactLink } from "@/lib/contact";
import { originLines, usernameOf, type LeadOrigin } from "@/lib/qualify/origin";
import type { ScoredLead } from "@/lib/qualify/types";
import { localeLabel } from "@/lib/i18n";
import { noticesOf, rememberNotices, trashChats, type Notice } from "@/lib/qualify/notices";
import { TRASH_BUTTON, trashCallback } from "@/lib/admin/lead-trash";
import { siteUrl } from "@/lib/seo";
import { roadFetch } from "@/lib/egress.mjs";
import { mirrorToPush } from "@/lib/admin/push-mirror";
import { fitsCaption, type MediaKind } from "@/lib/admin/broadcast";

/**
 * Адрес Bot API.
 *
 * Вынесен в переменную окружения ради проверок: поведение бота — что именно
 * он отвечает случайному человеку и что показывает только отделу продаж —
 * иначе не проверить, не написав ему руками. Подменяется на локальный
 * заглушечный сервер в тестах, в проде остаётся адрес по умолчанию.
 */
// `||`, а не `??`: docker-compose передаёт незаданную переменную пустой
// строкой, а пустая строка — не адрес, и `??` её бы пропустил.
const API = `${process.env.TELEGRAM_API_BASE || "https://api.telegram.org"}/bot`;

/**
 * Экранирование под parse_mode: HTML.
 *
 * Кавычка здесь не для красоты: значение попадает и в текст, и в атрибут
 * href. Без неё контакт вида `"Иван" <ivan@mail.ru>` — а это ровно то, что
 * вставляется копированием из почтового клиента — закрывает атрибут раньше
 * времени, Telegram отклоняет сообщение целиком, и лид не доходит вообще.
 */
export function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Ник в Telegram из оставленного контакта — или null, если контакт другой. */
function tgFromContact(lead: {
  contact_handle?: string | null;
  contact_kind?: string | null;
}): string | null {
  const view = contactLink({ contact_handle: lead.contact_handle, contact_kind: lead.contact_kind });
  return view.label.startsWith("@") ? view.label.slice(1) : null;
}

/** Telegram отклоняет сообщения длиннее 4096 символов. */
const TELEGRAM_LIMIT = 4096;

/**
 * Обрезает по границе строки, не разрывая HTML-тег.
 *
 * Оборванный посередине тег Telegram не принимает целиком — то есть попытка
 * сэкономить символы обернулась бы недоставленным лидом. Режем по последнему
 * переводу строки: разметка в брифе не пересекает строки, поэтому такой рез
 * всегда оставляет валидный HTML.
 */
function clampHtml(text: string, limit = TELEGRAM_LIMIT): string {
  if (text.length <= limit) return text;
  const notice = "\n\n<i>…бриф сокращён, полная версия — в базе лидов</i>";
  const cut = text.slice(0, limit - notice.length);
  const boundary = cut.lastIndexOf("\n");
  return (boundary > 0 ? cut.slice(0, boundary) : cut) + notice;
}

/**
 * Насколько лид тёплый — словами, а не грейдом и баллами: «D · 25/100»
 * менеджеру ничего не говорит.
 */
export function plainPriority(lead: ScoredLead): string {
  if (lead.intent === "needs_human") return "👤 <b>Просит живого человека</b> — ответьте сами";
  if (lead.intent === "wants_discount") return "💰 <b>Просит скидку</b>";
  switch (lead.priority) {
    case "hot":
      return "🔥 <b>Горячий</b>: готов обсуждать сейчас";
    case "warm":
      return "🟡 <b>Тёплый</b>: интерес есть, нужно дожать";
    case "nurture":
      return "🌱 <b>Присматривается</b>: не торопится";
    default:
      return "📁 <b>Не интересно</b>";
  }
}

/** Ответ модели одной строкой и не длиннее 200 знаков: в карточке — суть. */
function oneLine(text: string | null | undefined, max = 200): string {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** Модель пишет «не назван», «неизвестно» — такую строку не показываем. */
function known(text: string | null | undefined): boolean {
  const flat = oneLine(text).toLowerCase();
  return Boolean(flat) && !/^(?:не\s+(?:назван|указан|известн|обсужда|сказа|выяснен|понятн|ясно)|неизвестн|нет\s+данных|—|-|n\/a|unknown)/u.test(flat);
}

/**
 * Бриф по лиду для отдела продаж.
 *
 * Порядок продиктован тем, как его читают: менеджер открывает уведомление на
 * телефоне и должен за несколько секунд понять, стоит ли браться, чего человек
 * хочет и с какой фразы начать. Поэтому канал связи и суть запроса идут
 * первыми, заготовка сообщения — сразу следом, а формальная квалификация
 * уходит вниз: она нужна руководителю для отчёта, а не продавцу перед первым
 * сообщением.
 *
 * Самого контакта и переписки в брифе нет — они за ссылкой на карточку,
 * где их открытие остаётся в журнале. См. комментарий у строки канала.
 */
export function formatLeadBrief(
  lead: ScoredLead,
  requestNo?: string,
  cardUrl?: string | null,
  /** Готовый HTML над брифом: сумма заказа с витрины и кому он адресован. */
  heading?: string,
  /**
   * Откуда, когда и с какой страницы писал человек.
   *
   * Отдельным аргументом, а не полем лида: это факты канала, а не выводы
   * модели. Ник, страницу и время знает тот, кто принял разговор, — и
   * ошибиться в них невозможно, в отличие от всего, что заполняет модель.
   */
  origin?: LeadOrigin & { at?: string | number | Date },
): string {
  const who = [lead.contact_name, lead.company].filter(Boolean).map(esc).join(" · ");

  // Ник берётся сначала от канала (его прислал Telegram), потом — из
  // контакта, если человек назвал его сам. Разбор строки, а не поле от
  // модели: см. contactLink.
  const place: LeadOrigin = { ...origin, tgUsername: origin?.tgUsername ?? tgFromContact(lead) };
  const handle = usernameOf(place);

  // Коротко и простыми словами (владелец, 22.10.2026): «не надо так длинно
  // расписывать — что сказали, BANT и тд. Квалификация лидов не понятна
  // менеджерам». Грейд, баллы, «уже сказано», «не переспрашивать» и разбор
  // по BANT — в карточке лида, здесь только то, что нужно решить: писать ли
  // и с чего начать.
  const s = lead.summary;
  const parts: string[] = [
    ...(heading ? [heading, ""] : []),
    plainPriority(lead),
    // Номер заявки клиент уже услышал в чате: когда он напишет «я по заявке
    // DZ-0821-K4M7», менеджер найдёт её поиском по чату.
    ...(requestNo ? [`🧾 Заявка <code>${esc(requestNo)}</code>`] : []),
    "",
    `👤 ${who || "имя не названо"}`,
    // Канал и ник — да, телефон и почта — нет: общий чат читают все и
    // навсегда, а раскрытие контакта в карточке оставляет след в журнале.
    // Ник в Telegram человек и так показывает каждому, кому пишет.
    `💬 ${esc(channelLabel(lead))}${handle ? ` · ${esc(handle)}` : ""} · контакт открывается в карточке`,
    ...originLines(place, origin?.at ?? Date.now()).map((line, i) => `${i === 0 ? "🕒" : "📍"} ${esc(line)}`),
    // Ссылки текстом нет (владелец, 28.11.2026: «после нажатия на карточка:
    // контакт и переписка сразу попадал в панель, без подтверждения… он
    // просит авторизоваться постоянно»). Ссылку в тексте Telegram не
    // подписывает, и браузер телефона без сессии уводил на вход. Подписывает
    // он только кнопку под сообщением (CARD_BUTTON, login_url) — она и
    // входит сама. Строка говорит, где она.
    ...(cardUrl ? [`🔓 Контакт и переписка — кнопкой «${CARD_BUTTON}» ниже`] : []),
    "",
    `<b>Что хочет:</b> ${esc(oneLine(s.request) || "не сказал")}`,
    ...(known(s.budget) ? [`<b>Бюджет:</b> ${esc(oneLine(s.budget))}`] : []),
    ...(known(s.timing) ? [`<b>Когда нужно:</b> ${esc(oneLine(s.timing))}`] : []),
  ];

  if (lead.opening_line?.trim()) {
    // Моноширинным: в Telegram такой текст копируется одним нажатием.
    parts.push("", "<b>Можно начать так:</b>", `<code>${esc(lead.opening_line.trim())}</code>`);
  }

  return clampHtml(parts.join("\n"));
}

/**
 * Сколько ждём ответа Bot API на один вызов.
 *
 * Без предела зависший вызов держал бы работу после ответа Telegram столько,
 * сколько живёт TCP-соединение через прокси, — минуты. Ссылка входа,
 * которую сотрудник ждёт прямо сейчас, столько ждать не может: лучше
 * оборвать и повторить один раз, чем молчать.
 */
const CALL_TIMEOUT_MS = 15_000;

/**
 * Ответ Bot API так, как он нужен вызывающему: дошло или нет, и если нет —
 * что именно сказал Telegram.
 *
 * Описание нужно ровно одному месту — кнопке входа в панель: отличить
 * «домен бота не привязан» от «сеть моргнула» можно только по тексту
 * ошибки, а не по факту неудачи. `description` пуст, когда ответа не было
 * вовсе (таймаут, прокси, оборванное соединение).
 */
type CallResult = {
  ok: boolean;
  description: string | null;
  /**
   * Номер отправленного сообщения, если это была отправка.
   *
   * Нужен карточке лида: она уходит всей команде, и чтобы после взятия
   * переписать кнопки у всех, надо знать, где лежит каждая копия.
   */
  messageId: number | null;
};

async function callRaw(method: string, payload: unknown): Promise<CallResult> {
  const { chat_id, from_chat_id } = payload as { chat_id?: string | number; from_chat_id?: string | number };
  if ((chat_id !== undefined && !(await allowsTelegramChat(chat_id))) ||
    (from_chat_id !== undefined && !(await allowsTelegramChat(from_chat_id)))) {
    return { ok: false, description: null, messageId: null };
  }
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, description: null, messageId: null };

  // Вторая попытка — только если первая оборвалась, не получив ответа:
  // сеть, прокси, таймаут. Ответ с ошибкой от Telegram не повторяем — он
  // будет тем же. Дорогу — через прокси или напрямую — выбирает roadFetch
  // (lib/egress.mjs): умер прокси — сообщения идут в обход него.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await roadFetch(`${API}${token}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      if (!response.ok) {
        const body = await response.text();
        console.error("telegram", method, response.status, body);
        return { ok: false, description: body, messageId: null };
      }
      // Тело читаем только ради номера сообщения: не разобралось — отправка
      // от этого не перестала быть удачной.
      const data = (await response.json().catch(() => null)) as { result?: { message_id?: unknown } } | null;
      const id = data?.result?.message_id;
      return { ok: true, description: null, messageId: typeof id === "number" ? id : null };
    } catch (error) {
      console.error("telegram", method, `попытка ${attempt}`, error);
      if (attempt === 2) return { ok: false, description: null, messageId: null };
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  return { ok: false, description: null, messageId: null };
}

async function call(method: string, payload: unknown): Promise<boolean> {
  return (await callRaw(method, payload)).ok;
}

/**
 * Отвечает ли Telegram вообще — getMe, самый дешёвый вызов.
 *
 * Нужен, чтобы отличить «этот человек заблокировал бота» от «до Telegram
 * нет дороги». 25–26 сентября сервер сутки не мог достучаться до Telegram,
 * и свип засчитывал каждую неудачу напоминанию: пять попыток — и оно
 * брошено, хотя вина была не его. Любой ответ Telegram, даже ошибка, —
 * это дорога, которая есть.
 */
export async function telegramReachable(): Promise<boolean> {
  const result = await callRaw("getMe", {});
  return result.ok || result.description !== null;
}

/** Команда для меню бота: имя без слэша и короткое описание. */
export type BotCommand = { command: string; description: string };

/**
 * Меню команд. Без scope — для всех личек, с scope { type: "chat", chat_id }
 * — только для одного чата: так сотрудники видят /login, а клиенты нет.
 */
export async function setMyCommands(
  commands: BotCommand[],
  options: { scope?: { type: "chat"; chat_id: number }; language_code?: string } = {},
): Promise<boolean> {
  if ((await currentOffice()) === "pl") return false;
  return call("setMyCommands", { commands, ...options });
}

export async function deleteMyCommands(scope: { type: "chat"; chat_id: number }): Promise<boolean> {
  if ((await currentOffice()) === "pl") return false;
  return call("deleteMyCommands", { scope });
}

/**
 * Ответ метода целиком — для get-методов, которым нужен сам результат.
 * Не ответил или ответил ошибкой — null: вызывающий решает, что делать.
 */
async function callResult<T>(method: string, payload: unknown): Promise<T | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  try {
    const response = await roadFetch(`${API}${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error("telegram", method, response.status, await response.text());
      return null;
    }
    const data = (await response.json().catch(() => null)) as { result?: T } | null;
    return data?.result ?? null;
  } catch (error) {
    console.error("telegram", method, error);
    return null;
  }
}

/**
 * Get-метод Bot API целиком (getMe, getChat, getChatMember) — для проверки
 * канала студии в «Статьях на площадках» (lib/outside/tgchannel.ts).
 */
export async function botApiResult<T>(method: "getMe" | "getChat" | "getChatMember", payload: unknown): Promise<T | null> {
  return callResult<T>(method, payload);
}

/**
 * Пост в канал студии (@username): не личка сотрудника, поэтому ни в пуш, ни
 * в колокольчик не зеркалится. Превью ссылки — первой нашей ссылки поста.
 * Номер поста или текст ошибки Telegram.
 */
export async function postToChannel(channel: string, html: string, previewUrl: string | null): Promise<{ id: number } | { error: string }> {
  if ((await currentOffice()) === "pl") return { error: "Общий канал недоступен для этого офиса" };
  const result = await callRaw("sendMessage", {
    chat_id: channel,
    text: html,
    parse_mode: "HTML",
    link_preview_options: previewUrl ? { url: previewUrl, prefer_large_media: true } : { is_disabled: true },
  });
  if (result.ok && result.messageId) return { id: result.messageId };
  if (!process.env.TELEGRAM_BOT_TOKEN) return { error: "у сервера нет ключа бота студии" };
  let reason = "Telegram не опубликовал пост";
  try {
    const d = JSON.parse(result.description ?? "") as { description?: unknown };
    if (typeof d.description === "string") reason = `Telegram: ${d.description.slice(0, 160)}`;
  } catch {}
  return { error: reason };
}

/** Имя, описание и короткое описание бота — для одного языка или по умолчанию. */
export type BotProfileField = "name" | "description" | "short_description";

const PROFILE_METHOD: Record<BotProfileField, string> = {
  name: "MyName",
  description: "MyDescription",
  short_description: "MyShortDescription",
};


/** Больше этого Bot API файл не отдаёт: getFile отвечает «file is too big». */
export const BOT_FILE_MAX_BYTES = 20 * 1024 * 1024;

const FILE_API = `${process.env.TELEGRAM_API_BASE || "https://api.telegram.org"}/file/bot`;

/**
 * Скачать файл, который прислали боту: getFile, затем сам файл. Больше
 * `maxBytes` или не скачалось — null. Дорога та же, что у сообщений
 * (roadFetch): через прокси или напрямую.
 */
export async function downloadBotFile(fileId: string, maxBytes = BOT_FILE_MAX_BYTES): Promise<Uint8Array | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const file = await callResult<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
  if (!file?.file_path || (file.file_size ?? 0) > maxBytes) return null;
  try {
    const response = await roadFetch(`${FILE_API}${token}/${file.file_path}`, { signal: AbortSignal.timeout(90_000) });
    if (!response.ok) {
      console.error("telegram", "file", response.status);
      return null;
    }
    const data = new Uint8Array(await response.arrayBuffer());
    return data.byteLength > 0 && data.byteLength <= maxBytes ? data : null;
  } catch (error) {
    console.error("telegram", "file", error);
    return null;
  }
}
/**
 * Файл документом — например, памятка PDF принявшему приглашение
 * (lib/admin/blogger-invite-store.ts). Загрузкой, а не ссылкой: памятка
 * внутренняя и публичного адреса у неё нет.
 */
export async function sendDocument(
  chatId: number | string,
  file: Uint8Array<ArrayBuffer>,
  filename: string,
  caption?: string,
): Promise<boolean> {
  if (!(await allowsTelegramChat(chatId))) return false;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("document", new Blob([file], { type: "application/pdf" }), filename);
  if (caption) {
    form.append("caption", caption);
    form.append("parse_mode", "HTML");
  }
  try {
    const response = await roadFetch(`${API}${token}/sendDocument`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS * 4),
    });
    if (!response.ok) console.error("telegram", "sendDocument", response.status, await response.text());
    return response.ok;
  } catch (error) {
    console.error("telegram", "sendDocument", error);
    return false;
  }
}

/** Что стоит сейчас. null — Telegram не ответил: тогда и менять не берёмся. */
export async function getMyProfileField(field: BotProfileField, languageCode?: string): Promise<string | null> {
  const result = await callResult<Record<string, string>>(
    `get${PROFILE_METHOD[field]}`,
    languageCode ? { language_code: languageCode } : {},
  );
  return result ? (result[field] ?? "") : null;
}

export async function setMyProfileField(field: BotProfileField, value: string, languageCode?: string): Promise<boolean> {
  if ((await currentOffice()) === "pl") return false;
  return call(`set${PROFILE_METHOD[field]}`, { [field]: value, ...(languageCode ? { language_code: languageCode } : {}) });
}

/**
 * Аватар бота. Telegram берёт только JPG и только новой загрузкой — каждый
 * вызов добавляет фото в историю профиля, поэтому зовётся он один раз на
 * версию картинки (lib/qualify/profile.ts).
 */
export async function setMyProfilePhoto(jpeg: Uint8Array<ArrayBuffer>): Promise<boolean> {
  if ((await currentOffice()) === "pl") return false;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  const form = new FormData();
  form.append("photo", JSON.stringify({ type: "static", photo: "attach://avatar" }));
  form.append("avatar", new Blob([jpeg], { type: "image/jpeg" }), "avatar.jpg");
  try {
    const response = await roadFetch(`${API}${token}/setMyProfilePhoto`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS * 2),
    });
    if (!response.ok) console.error("telegram", "setMyProfilePhoto", response.status, await response.text());
    return response.ok;
  } catch (error) {
    console.error("telegram", "setMyProfilePhoto", error);
    return false;
  }
}

/**
 * Картинка с подписью по адресу. Подпись — до 1024 знаков (предел Telegram).
 *
 * Адрес Telegram скачивает сам, со своих серверов, — до нашего сервера в
 * России он доходит не всегда: 13.10.2026 скриншот меню команде так и не
 * ушёл. Картинку со своего сервера слать загрузкой — sendPhotoFile.
 */
export async function sendPhoto(chatId: number | string, photoUrl: string, caption: string): Promise<boolean> {
  if (!(await allowsTelegramChat(chatId))) return false;
  mirrorToPush(chatId, caption);
  return call("sendPhoto", { chat_id: chatId, photo: photoUrl, caption, parse_mode: "HTML" });
}

/**
 * Картинка с подписью загрузкой — например, скриншот в объявлении команде
 * (lib/admin/team-news.ts). Файл уходит той же дорогой, что и всё к
 * Telegram (roadFetch), и Telegram не нужно ничего у нас скачивать.
 */
export async function sendPhotoFile(
  chatId: number | string,
  file: Uint8Array<ArrayBuffer>,
  filename: string,
  caption: string,
): Promise<boolean> {
  if (!(await allowsTelegramChat(chatId))) return false;
  // Пушем — только подпись: картинку человек откроет в Telegram.
  mirrorToPush(chatId, caption);
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("photo", new Blob([file], { type: filename.endsWith(".png") ? "image/png" : "image/jpeg" }), filename);
  form.append("caption", caption);
  form.append("parse_mode", "HTML");
  try {
    const response = await roadFetch(`${API}${token}/sendPhoto`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS * 4),
    });
    if (!response.ok) console.error("telegram", "sendPhoto", response.status, await response.text());
    return response.ok;
  } catch (error) {
    console.error("telegram", "sendPhoto", error);
    return false;
  }
}

/**
 * Сообщение рассылки — с исходом, а не да/нет: «blocked» (403 — человек
 * заблокировал бота или удалил аккаунт) больше не повторяем, «failed» —
 * повторим следующим проходом (lib/admin/bot-users.ts).
 */
export async function sendBroadcastMessage(
  chatId: number,
  text: string,
  media: { kind: MediaKind; fileId: string } | null = null,
): Promise<"sent" | "blocked" | "failed"> {
  const outcome = (r: CallResult) => (r.ok ? "sent" : /"error_code"\s*:\s*403/.test(r.description ?? "") ? "blocked" : "failed");
  const textCall = () =>
    callRaw("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  if (!media) return outcome(await textCall());

  // Вложение уходит по file_id: Telegram уже хранит файл, ничего не грузим
  // заново. Текст влезает подписью — одним сообщением; длиннее 1024 знаков —
  // подпись пустая, текст следом отдельным сообщением.
  const caption = text.trim() && fitsCaption(text) ? text : "";
  const first = outcome(
    await callRaw(MEDIA_METHOD[media.kind], {
      chat_id: chatId,
      [MEDIA_FIELD[media.kind]]: media.fileId,
      ...(caption ? { caption, parse_mode: "HTML" } : {}),
    }),
  );
  if (first !== "sent" || caption || !text.trim()) return first;
  // Вложение дошло — рассылка доставлена: сбой хвоста не повод слать заново.
  if (!(await textCall()).ok) console.error("telegram рассылка: текст после вложения не ушёл", chatId);
  return "sent";
}

const MEDIA_METHOD: Record<MediaKind, string> = {
  photo: "sendPhoto",
  animation: "sendAnimation",
  video: "sendVideo",
  document: "sendDocument",
};
const MEDIA_FIELD: Record<MediaKind, string> = { photo: "photo", animation: "animation", video: "video", document: "document" };

/**
 * Загрузить вложение рассылки в Telegram — один раз, автору в личку с
 * подписью: он видит, как придёт, а мы получаем file_id, по которому
 * рассылка шлёт файл всем. Пуша нет: это служебная копия. Не вышло — null.
 */
export async function uploadBroadcastMedia(
  chatId: number,
  file: { bytes: Uint8Array<ArrayBuffer>; name: string; type: string },
  kind: MediaKind,
  caption: string,
): Promise<string | null> {
  if (!(await allowsTelegramChat(chatId))) return null;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append(MEDIA_FIELD[kind], new Blob([file.bytes], { type: file.type || "application/octet-stream" }), file.name);
  if (caption) {
    form.append("caption", caption);
    form.append("parse_mode", "HTML");
  }
  try {
    const response = await roadFetch(`${API}${token}/${MEDIA_METHOD[kind]}`, {
      method: "POST",
      body: form,
      // Двадцать мегабайт из Ташкента — не мгновенно.
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS * 12),
    });
    if (!response.ok) {
      console.error("telegram", MEDIA_METHOD[kind], response.status, await response.text());
      return null;
    }
    const data = (await response.json().catch(() => null)) as { result?: Record<string, unknown> } | null;
    return fileIdOf(data?.result, kind);
  } catch (error) {
    console.error("telegram", MEDIA_METHOD[kind], error);
    return null;
  }
}

/**
 * file_id из ответа Telegram: у фото — самый крупный размер, у остального —
 * своё поле. GIF Telegram иногда возвращает документом — берём и его.
 */
export function fileIdOf(result: Record<string, unknown> | undefined, kind: MediaKind): string | null {
  if (!result) return null;
  if (kind === "photo") {
    const sizes = Array.isArray(result.photo) ? (result.photo as { file_id?: unknown }[]) : [];
    const id = sizes.at(-1)?.file_id;
    return typeof id === "string" ? id : null;
  }
  for (const field of [MEDIA_FIELD[kind], "document", "animation", "video"]) {
    const id = (result[field] as { file_id?: unknown } | undefined)?.file_id;
    if (typeof id === "string") return id;
  }
  return null;
}

/**
 * Сообщение сотруднику уходит ещё и пушем в приложение панели
 * (lib/admin/push-mirror.ts) — в фоне, Telegram его не ждёт. `mirror: false`
 * — то, чему в пуше не место: код входа в само приложение.
 */
export async function sendMessage(
  chatId: number | string,
  text: string,
  options: { mirror?: boolean } = {},
): Promise<boolean> {
  if (!(await allowsTelegramChat(chatId))) return false;
  if (options.mirror !== false) mirrorToPush(chatId, text);
  // Длиннее предела Telegram отклоняет сообщение целиком: 19.10.2026 так
  // молча не дошёл отчёт «Сотрудники за день» — 13 человек и новая строка
  // ступеней продажи дали больше 4096 знаков. Длинное уходит частями.
  const [first, ...rest] = splitHtmlMessage(text);
  const send = (part: string) =>
    call("sendMessage", {
      chat_id: chatId,
      text: part,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    });
  if (!(await send(first))) return false;
  // Первая часть дошла — сообщение доставлено: вызывающий не пошлёт его
  // заново и не повторит уже ушедшее. Сбой хвоста — в лог.
  for (const part of rest) {
    if (!(await send(part))) console.error("telegram sendMessage: часть длинного сообщения не ушла", chatId);
  }
  return true;
}

/** С запасом от 4096: предел считается по тексту без разметки, а мы режем вместе с ней. */
export const MESSAGE_PART_LIMIT = 4000;

/**
 * Длинный HTML — на части не длиннее `limit`, по переводам строки.
 *
 * Рез не разрывает тег: точка реза — только там, где все открытые теги
 * закрыты. Из таких — сначала перед строкой без отступа (начало блока:
 * человек в отчёте, раздел), потом любая. Негде резать — текст как был:
 * Telegram откажет, как и раньше, но разметку мы не сломаем.
 */
export function splitHtmlMessage(text: string, limit = MESSAGE_PART_LIMIT): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    const cut = cutAt(rest, limit);
    if (cut <= 0) break;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut + 1).replace(/^\n+/, "");
  }
  if (rest.trim() || !parts.length) parts.push(rest);
  return parts;
}

const TAG = /<(\/?)([a-z][a-z-]*)\b[^>]*>/gi;

function tagsClosed(html: string): boolean {
  let depth = 0;
  for (const match of html.matchAll(TAG)) depth += match[1] ? -1 : 1;
  return depth === 0;
}

function cutAt(text: string, limit: number): number {
  let any = -1;
  for (let i = text.lastIndexOf("\n", limit); i > 0; i = text.lastIndexOf("\n", i - 1)) {
    if (!tagsClosed(text.slice(0, i))) continue;
    if (any < 0) any = i;
    // Начало блока — если до него набралось хотя бы полчасти: иначе
    // крошечная первая часть и всё остальное следом.
    if (i < limit / 2) break;
    if (!/^[ \t]/.test(text.slice(i + 1, i + 2))) return i;
  }
  return any;
}

/**
 * Кнопка под сообщением: ссылка, действие с полезной нагрузкой — или вход
 * в панель.
 *
 * `panel` — это путь внутри панели, а не готовый адрес: во что он
 * превратится, решается в момент отправки. Подробности — у `panelRow`.
 */
export type Button = { text: string } & (
  | { url: string }
  | { callback_data: string }
  | { panel: string }
);

/**
 * Работает ли кнопка входа: null — ещё не пробовали, false — Telegram её
 * не принимает.
 *
 * Кнопку login_url Bot API принимает только у бота, которому в BotFather
 * привязан домен (/setdomain). Пока это не сделано, сообщение с такой
 * кнопкой отклоняется **целиком** — то есть бриф по лиду не дошёл бы
 * вовсе. Ради удобства входа терять лиды нельзя, поэтому отказ
 * обрабатывается: кнопка превращается в обычную ссылку, сообщение уходит
 * повторно, а сюда записывается «больше не пробовать».
 *
 * Память живёт до перезапуска процесса. Так и задумано: домен привяжут —
 * ближайшая выкатка включит кнопки обратно сама, без переменных окружения
 * и без похода в код.
 */
let loginButtonWorks: boolean | null = null;

/** Адрес, по которому Telegram подпишет вход и приведёт человека. */
export function enterUrl(path: string): string {
  const clean = path.replace(/^\/admin\/?/, "").replace(/^\/+/, "");
  return clean ? `${siteUrl}/admin/enter/${clean}` : `${siteUrl}/admin/enter`;
}

/**
 * Превратить кнопки в то, что понимает Bot API.
 *
 * `login_url` — если домен привязан: Telegram спросит подтверждение один
 * раз на домен и дальше будет открывать панель сразу, дописав к адресу
 * подписанное «кто нажал». Иначе — обычная ссылка на ту же страницу: она
 * приведёт на вход, как и раньше, но ничего не сломает.
 */
function forTelegram(rows: Button[][]): unknown[][] {
  const login = loginButtonWorks !== false;
  return rows.map((row) =>
    row.map((button) =>
      "panel" in button
        ? login
          ? { text: button.text, login_url: { url: enterUrl(button.panel) } }
          : { text: button.text, url: `${siteUrl}${button.panel}` }
        : button,
    ),
  );
}

/** Есть ли в раскладке кнопка входа — значит, есть чем деградировать. */
function hasPanel(rows: Button[][]): boolean {
  return rows.some((row) => row.some((button) => "panel" in button));
}

/** Отказ Telegram про сам чат, а не про содержимое сообщения. */
function chatUnreachable(description: string): boolean {
  return /can't initiate conversation|chat not found|bot was blocked|user is deactivated|bot can't send messages|have no rights/i.test(
    description,
  );
}

/**
 * Очередь задач повторяет временные сбои. Зеркалируем один раз после
 * доставки, либо сразу при отключённом боте / недоступном личном чате.
 * null — повторить, "panel" — только панель и push, число — Telegram.
 * В задачах только callback-кнопки, без login_url.
 */
export async function sendTaskNotice(chatId: number, text: string, rows: Button[][] = []): Promise<number | "panel" | null> {
  if (!Number.isSafeInteger(chatId) || chatId <= 0 || !(await allowsTelegramChat(chatId))) return null;
  const result = await callRaw("sendMessage", {
    chat_id: chatId, text, parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    ...(rows.length ? { reply_markup: { inline_keyboard: forTelegram(rows) } } : {}),
  });
  if (!result.ok && process.env.TELEGRAM_BOT_TOKEN && !chatUnreachable(result.description ?? "")) return null;
  mirrorToPush(chatId, text, rows);
  return result.ok ? (result.messageId ?? 0) : "panel";
}

/**
 * Отправить сообщение с кнопками, переживая непривязанный домен.
 *
 * Повтор без кнопки делается только тогда, когда Telegram **ответил**
 * ошибкой. Оборванное соединение оставляет `loginButtonWorks` как есть:
 * иначе одна моргнувшая сеть выключала бы вход по кнопке до следующей
 * выкатки.
 *
 * Возвращает номер сообщения: `null` — не дошло, `0` — дошло, но Telegram
 * номер не назвал. Отличать эти два случая нужно карточке лида: дошедшая
 * копия без номера — это всё ещё доставленный лид.
 */
async function postRows(
  chatId: number | string,
  text: string,
  rows: Button[][],
  extra: Record<string, unknown> = {},
): Promise<number | null> {
  if (!(await allowsTelegramChat(chatId))) return null;
  // Пушем — один раз на сообщение, до отправки и без ожидания: повтор без
  // кнопки входа ниже — это то же сообщение.
  mirrorToPush(chatId, text, rows, { silent: extra.disable_notification === true });
  const payload = () => ({
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: forTelegram(rows) },
    ...extra,
  });

  const first = await callRaw("sendMessage", payload());
  if (first.ok) {
    if (loginButtonWorks === null && hasPanel(rows)) loginButtonWorks = true;
    return first.messageId ?? 0;
  }
  if (loginButtonWorks === false || !hasPanel(rows) || !first.description) return null;

  /**
   * Недоступный чат — это не сломанная кнопка.
   *
   * Стало важным, когда карточка лида поехала не в один чат, а всей команде:
   * тому, кто боту ни разу не писал, Bot API отказывает всегда, и без этой
   * проверки первый же такой сотрудник навсегда переводил кнопку входа в
   * запасной режим — для всех и до перезапуска, — а в лог ложилась неправда
   * про непривязанный домен.
   */
  if (chatUnreachable(first.description)) return null;

  loginButtonWorks = false;
  console.error(
    "telegram: кнопку входа не приняли — привяжите домен боту (BotFather → /setdomain → devuz.studio). Отправляю обычной ссылкой.",
  );
  const second = await callRaw("sendMessage", payload());
  return second.ok ? (second.messageId ?? 0) : null;
}

/**
 * То же, но с номером сообщения: `null` — не дошло. Нужен там, где кнопки
 * потом меняются у всех адресатов разом — например, у просьбы о передаче
 * лида после того, как её решили.
 */
export async function sendRowsForId(
  chatId: number | string,
  text: string,
  rows: Button[][],
): Promise<number | null> {
  return postRows(chatId, text, rows);
}

/**
 * Сообщение с номером, без кнопок: по номеру бот потом узнаёт, на что ему
 * ответили (обращения в бота, lib/qualify/bot-inbox-store.ts). null — не дошло.
 */
export async function sendForId(chatId: number | string, text: string): Promise<number | null> {
  if (!(await allowsTelegramChat(chatId))) return null;
  mirrorToPush(chatId, text);
  const result = await callRaw("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
  });
  return result.ok ? (result.messageId ?? 0) : null;
}

/**
 * Копия сообщения из одного чата в другой — от имени бота, без «переслано
 * от»: текст, фото, файл, голосовое как есть. Ответ сотрудника клиенту
 * (lib/qualify/bot-inbox-store.ts).
 */
export async function copyMessage(toChat: number | string, fromChat: number | string, messageId: number): Promise<boolean> {
  return call("copyMessage", { chat_id: toChat, from_chat_id: fromChat, message_id: messageId });
}

/** То же, но с номером копии: по нему бот потом узнаёт, на что сотрудник ответил. null — не дошло. */
export async function copyMessageForId(
  toChat: number | string,
  fromChat: number | string,
  messageId: number,
): Promise<number | null> {
  const result = await callRaw("copyMessage", { chat_id: toChat, from_chat_id: fromChat, message_id: messageId });
  return result.ok ? (result.messageId ?? 0) : null;
}

/**
 * Просьба ответить: Telegram сам открывает ответ на это сообщение
 * (force_reply), и по номеру просьбы бот потом узнаёт, к чему ответ, —
 * «✏️ Изменить текст» под карточкой касания (lib/admin/bot-text-edit.ts).
 * Номер сообщения или null — не дошло.
 */
export async function sendForceReply(
  chatId: number | string,
  text: string,
  placeholder: string,
): Promise<number | null> {
  const result = await callRaw("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: { force_reply: true, input_field_placeholder: placeholder.slice(0, 64) },
  });
  return result.ok ? (result.messageId ?? 0) : null;
}

/** Сообщение с несколькими рядами кнопок — например, позиция порции дня. */
export async function sendWithRows(
  chatId: number | string,
  text: string,
  rows: Button[][],
  extra: Record<string, unknown> = {},
): Promise<boolean> {
  return (await postRows(chatId, text, rows, extra)) !== null;
}

/**
 * То же сообщение, но с рядом кнопок.
 *
 * Ради напоминаний: разбирать их человек должен там, где он их читает.
 * Напоминание без кнопок означает «открой панель, найди лид, нажми
 * готово» — три действия вместо одного, и после третьего раза их
 * перестают делать вовсе.
 */
export async function sendWithButtons(
  chatId: number | string,
  text: string,
  buttons: Button[],
): Promise<boolean> {
  return sendWithRows(chatId, text, [buttons]);
}

/**
 * Отправляет бриф в чат отдела продаж.
 *
 * Возвращает false, а не бросает: если Telegram недоступен, посетитель не
 * должен увидеть ошибку — лид уже сохранён в базе, и менеджер его не потеряет.
 *
 * `to` переопределяет адресатов: бриф с витрины дороже порога уходит только
 * владельцу, а не в общий чат (см. lib/qualify/brief.ts). Несколько чатов —
 * несколько сообщений; доставлено, если дошло хотя бы одно.
 */
export async function sendLead(
  lead: ScoredLead,
  leadId: string,
  requestNo?: string,
  options: {
    to?: Array<string | number>;
    heading?: string;
    origin?: LeadOrigin & { at?: string | number | Date };
  } = {},
): Promise<boolean> {
  // Явно пустой список — запрет отправки, в том числе в общий чат.
  const requested = options.to === undefined ? [await salesChat()] : options.to.map(String);
  const targets = await leadTargets(leadId, requested);
  if (!targets.length) return false;

  // "unsaved" приходит, когда лид не записался в базу: ссылка на карточку
  // тогда ведёт в никуда, и честнее её не давать вовсе.
  const cardUrl = leadId && leadId !== "unsaved" ? `${siteUrl}/admin/leads/${leadId}` : null;

  // Архивным лидам уведомление приходит беззвучно: горячие теряются в потоке
  // отказов, если каждый отказ тоже звенит.
  const silent = lead.priority === "nurture" || lead.priority === "archive";

  const text = formatLeadBrief(lead, requestNo, cardUrl, options.heading, options.origin);

  // «🗑 Мусор» — только в личке владельца и руководителя (lead-trash.ts).
  const trash = cardUrl ? await trashChats(targets) : new Set<string>();

  /**
   * Всем сразу, а не по очереди.
   *
   * Пока адресат был один, разницы не было. Теперь их по числу команды — и
   * разговор с клиентом ждёт доставки, прежде чем бот скажет «передал
   * менеджеру». По очереди это секунда-три в обычный день и минуты, если
   * Telegram подвис: каждый вызов ждёт до пятнадцати секунд и повторяется.
   *
   * Общее у отправок одно — флаг кнопки входа, — и гонка за ним безвредна:
   * он решает только, как собрать кнопку, а каждая отправка при отказе
   * кнопки сама повторяется в запасном виде.
   */
  const results = await Promise.all(
    targets.map((chatId) =>
      postRows(chatId, text, leadRows(leadId, Boolean(cardUrl), trash.has(String(chatId))), {
        disable_notification: silent,
      }),
    ),
  );
  const sent = results.some((id) => id !== null);

  // Где легли копии — чтобы потом, когда лид возьмут, погасить кнопки у
  // всех, а не только у нажавшего. Копии без номера запомнить нечем: это
  // доставленный лид, но его кнопки погаснут только у того, кто нажмёт.
  if (cardUrl) {
    await rememberNotices(
      leadId,
      targets.flatMap((chatId, i) => {
        const id = results[i];
        return id ? [{ chatId: String(chatId), messageId: id }] : [];
      }),
    );
  }

  // Стенограмма вторым сообщением сюда больше не уходит. Она читается в
  // карточке, где видно, кто её открывал: переписка — это всё, что человек
  // рассказал о своих деньгах, сроках и недовольстве прошлым подрядчиком,
  // и место такому тексту не в чате, откуда его нельзя ни отозвать, ни
  // потом узнать, кто его прочитал. Аргумент «нужен контекст» закрывается
  // ссылкой на карточку в самом брифе.
  return sent;
}

/**
 * Ответ ассистента клиенту в Telegram.
 *
 * Текст пишет модель, то есть в нём может оказаться что угодно — от угловых
 * скобок в имени тега до амперсанда в названии компании. При parse_mode HTML
 * Telegram отклоняет всё сообщение целиком, а не портит разметку: без
 * экранирования клиент получил бы молчание вместо ответа.
 *
 * Длинные ответы режутся по границе абзаца и уходят несколькими сообщениями:
 * обрезать реплику менеджера на полуслове хуже, чем прислать две.
 */
/**
 * Сообщение с HTML-виджетом (Bot API 10.4, sendWidget): только личка с ботом.
 * Виджет статичный, без запросов к боту: состояние пишет только бот
 * (editWidgetData). Подпись — запасной путь для приложения без виджетов, она
 * меняется вместе с шагами (editCaption). Зеркало пуша — как у остальных
 * сообщений: клиенту оно не идёт, только личке сотрудника.
 * Номер сообщения или null: метода нет, код не принят — шлите обычным текстом.
 */
export async function sendWidget(
  chatId: number | string,
  input: { html: string; chatData: string; caption: string },
): Promise<number | null> {
  if (!(await allowsTelegramChat(chatId))) return null;
  mirrorToPush(chatId, input.caption);
  const result = await callRaw("sendWidget", {
    chat_id: chatId,
    html: input.html,
    chat_data: input.chatData,
    caption: input.caption,
    parse_mode: "HTML",
  });
  return result.ok ? (result.messageId ?? 0) : null;
}

/** Новое состояние виджета: виджет перерисуется сам. */
export async function editWidgetData(chatId: number | string, messageId: number, chatData: string): Promise<boolean> {
  return call("editMessageWidgetData", { chat_id: chatId, message_id: messageId, chat_data: chatData });
}

/** Подпись сообщения с виджетом, фото или файлом. */
export async function editCaption(chatId: number | string, messageId: number, caption: string): Promise<boolean> {
  return call("editMessageCaption", { chat_id: chatId, message_id: messageId, caption, parse_mode: "HTML" });
}

/** Переписать текст сообщения без кнопок (статус сборки, когда виджета нет). */
export async function editText(chatId: number | string, messageId: number, text: string): Promise<boolean> {
  return call("editMessageText", { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
}

export async function sendPlain(chatId: number | string, text: string): Promise<boolean> {
  const chunks = splitForTelegram(text.trim());
  let ok = true;
  for (const chunk of chunks) {
    ok = (await sendMessage(chatId, esc(chunk))) && ok;
  }
  return ok;
}

function splitForTelegram(text: string, limit = 3500): string[] {
  if (text.length <= limit) return [text];

  const chunks: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    const window = rest.slice(0, limit);
    // Ищем границу по абзацу, затем по предложению, и только потом рвём как
    // есть: у модели реплики короткие, так что до последнего варианта дело
    // доходить не должно.
    const cut =
      Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf("\n")) > limit * 0.4
        ? Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf("\n"))
        : window.lastIndexOf(". ") > limit * 0.4
          ? window.lastIndexOf(". ") + 1
          : limit;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/**
 * «Печатает…» в шапке чата.
 *
 * Telegram гасит индикатор через пять секунд, поэтому для долгого ответа его
 * приходится повторять. Без него пауза в несколько секунд читается как
 * «бот не работает», и человек пишет второе сообщение поверх первого.
 */
export function typingIndicator(chatId: number | string): () => void {
  const ping = () => void call("sendChatAction", { chat_id: chatId, action: "typing" });
  ping();
  const timer = setInterval(ping, 4000);
  return () => clearInterval(timer);
}

export async function answerCallback(id: string, text: string): Promise<void> {
  await call("answerCallbackQuery", { callback_query_id: id, text });
}

/**
 * Кнопки под карточкой лида.
 *
 * Первый ряд — вход в карточку одним нажатием. Ссылка на карточку в тексте
 * остаётся: у того, кто уже сидит в панели, она открывается сразу. А у того,
 * кто читает уведомление с телефона, браузер внутри Telegram держит свои
 * куки отдельно, и обычная ссылка всегда приводила его на страницу входа.
 * Эта кнопка — тот же вход, но Telegram подтверждает, кто нажал, сам: см.
 * app/admin/enter.
 *
 * Отдельной функцией, потому что собирают её двое: отправка карточки и
 * возврат кнопок, когда лида отпустили обратно.
 */
/**
 * Кнопка входа в карточку лида — та, что открывает панель без входа.
 *
 * Остаётся под карточкой и после «Взять» и «Отклонить»: раньше надпись «В
 * работе у …» заменяла все кнопки, и взявшему оставалась только ссылка, а
 * по ней панель просила войти.
 */
export const CARD_BUTTON = "🔓 Карточка: контакт и переписка";

function cardRow(leadId: string): Button[] {
  return [{ text: CARD_BUTTON, panel: `/admin/leads/${leadId}` }];
}

function leadRows(leadId: string, withCard: boolean, trash = false): Button[][] {
  return [
    ...(withCard ? [cardRow(leadId)] : []),
    [
      { text: "✅ Взять в работу", callback_data: `take:${leadId}` },
      { text: "🗄 Отклонить", callback_data: `drop:${leadId}` },
    ],
    ...(trash ? [[{ text: TRASH_BUTTON, callback_data: trashCallback(leadId) }]] : []),
  ];
}

/**
 * Надпись вместо кнопок, когда лид разобран.
 *
 * Одна на Telegram и на панель: лида берут и там и там, и две разные
 * формулировки одного и того же события на соседних копиях карточки читались
 * бы как два разных события.
 */
export function handledLabel(
  action: "take" | "drop",
  staff: { username: string | null; display_name: string },
): string {
  const who = staff.username ? `@${staff.username}` : staff.display_name;
  return action === "take" ? `✅ В работе у ${who}` : `🗄 Отклонён — ${who}`;
}

/**
 * Переписать кнопки у всех копий карточки лида.
 *
 * Карточка уходит всей команде, каждому в личку. Раньше надпись «В работе у
 * …» появлялась только у того, кто нажал: остальные видели живые кнопки у
 * уже занятого лида и узнавали, что он занят, только нажав — а иногда уже
 * начав писать клиенту.
 *
 * `status` — что написать вместо кнопок; `null` — вернуть кнопки обратно:
 * лида отпустили, и он снова свободен.
 *
 * `except` — копия, которую уже переписал сам колбэк нажатия. Править её
 * второй раз тем же текстом Telegram не даёт: отвечает «сообщение не
 * изменилось», и в лог ложилась бы ошибка на каждое взятие.
 *
 * Правки идут разом, как и отправка, и ни одна не роняет остальные: копию
 * могли удалить, чат — закрыть, и это не повод оставлять живые кнопки у
 * всех прочих.
 */
export async function markLeadCards(
  leadId: string,
  status: string | null,
  except?: { chatId: number | string; messageId: number },
): Promise<void> {
  await editLeadCards(await noticesOf(leadId), leadId, status, except);
}

/** То же, но по уже известным копиям — без похода в базу. */
export async function editLeadCards(
  notices: readonly Notice[],
  leadId: string,
  status: string | null,
  except?: { chatId: number | string; messageId: number },
  /** Лид удалён — карточки больше нет, и кнопке в неё вести некуда. */
  card = true,
): Promise<void> {
  const allowed = new Set(await leadTargets(leadId, notices.map((n) => n.chatId)));
  notices = notices.filter((n) => allowed.has(n.chatId));
  if (!notices.length) return;
  const done: Button[][] | null = status
    ? [[{ text: status, callback_data: "noop" }], ...(card ? [cardRow(leadId)] : [])]
    : null;
  // Кнопки вернулись (лида отпустили) — «🗑 Мусор» снова только у владельца
  // и руководителя.
  const trash = done ? new Set<string>() : await trashChats(notices.map((n) => n.chatId));

  await Promise.all(
    notices
      .filter((n) => !(except && n.chatId === String(except.chatId) && n.messageId === except.messageId))
      .map((n) =>
        call("editMessageReplyMarkup", {
          chat_id: n.chatId,
          message_id: n.messageId,
          reply_markup: { inline_keyboard: forTelegram(done ?? leadRows(leadId, true, trash.has(n.chatId))) },
        }),
      ),
  );
}

/**
 * Забрать карточки лидов из лички отключённого сотрудника.
 *
 * Удалить бот может только своё сообщение не старше 48 часов — так устроен
 * Telegram. У более старых снимаются кнопки: текст остаётся, но ни взять, ни
 * открыть по нему ничего уже нельзя. Возвращает, сколько удалено совсем.
 *
 * Пачками по двадцать: у уволенного могут лежать сотни карточек, и разом они
 * упёрлись бы в ограничение Telegram на частоту запросов.
 */
export async function withdrawCards(notices: readonly Notice[]): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < notices.length; i += 20) {
    const batch = notices.slice(i, i + 20);
    const results = await Promise.all(
      batch.map(async (n) => {
        if (await call("deleteMessage", { chat_id: n.chatId, message_id: n.messageId })) return true;
        await call("editMessageReplyMarkup", {
          chat_id: n.chatId,
          message_id: n.messageId,
          reply_markup: { inline_keyboard: [] },
        });
        return false;
      }),
    );
    deleted += results.filter(Boolean).length;
  }
  return deleted;
}

/**
 * Отмечает бриф как разобранный, переписывая только кнопки под ним.
 *
 * Соблазн был дописать статус в текст через editMessageText, но Telegram
 * отдаёт в колбэке `message.text` уже без разметки: ссылка на контакт,
 * жирные заголовки и блок с заготовкой фразы превратились бы в плоский
 * текст — то есть кнопка «Взять в работу» ломала бы ровно тот бриф, ради
 * которого её нажали. Правка клавиатуры оставляет сообщение нетронутым.
 */
/**
 * Заменить кнопки под уже отправленным сообщением — например, после
 * «Написал сам» под карточкой касания встают «Клиент отказался» и
 * «Игнорирует».
 */
export async function setButtons(chatId: number | string, messageId: number, rows: Button[][]): Promise<boolean> {
  return call("editMessageReplyMarkup", {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: forTelegram(rows) },
  });
}

/**
 * Переписать уже отправленное сообщение целиком — текст и кнопки.
 *
 * Только когда текст собирается заново из данных, а не берётся из колбэка
 * (почему — выше, у setButtons). Так переписывается карточка задачи после
 * переноса срока: в ней стоит «Срок: …», и одни новые кнопки оставляли под
 * ними старую дату.
 */
export async function editMessage(
  chatId: number | string,
  messageId: number,
  text: string,
  rows: Button[][],
): Promise<boolean> {
  return call("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: forTelegram(rows) },
  });
}

/**
 * Кнопка «поделиться своим номером» внизу чата: Telegram сам передаёт номер
 * аккаунта, вводить его не нужно. Так регистрация CallHelper подтверждает
 * телефон без SMS (lib/callhelper/signup.ts). Без пуша: это разговор с
 * клиентом, а не уведомление команде.
 */
export async function sendContactRequest(chatId: number | string, text: string, label: string): Promise<boolean> {
  return call("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: { keyboard: [[{ text: label, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
  });
}

/**
 * Сообщение с постоянной клавиатурой внизу чата — кнопки, которые остаются
 * под полем ввода, а не под одним сообщением. Нажатие присылает боту текст
 * кнопки обычным сообщением. Так устроены «▶️ Получать лиды» и
 * «⏸ Не получать лиды».
 */
export async function sendKeyboard(chatId: number | string, text: string, keys: string[][]): Promise<boolean> {
  if (!(await allowsTelegramChat(chatId))) return false;
  mirrorToPush(chatId, text);
  return call("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: {
      keyboard: keys.map((row) => row.map((key) => ({ text: key }))),
      resize_keyboard: true,
      is_persistent: true,
    },
  });
}

export async function markBriefHandled(
  chatId: number | string,
  messageId: number,
  status: string,
  /** Карточка лида: кнопка входа в неё остаётся под надписью. */
  leadId?: string,
): Promise<void> {
  const rows: Button[][] = [[{ text: status, callback_data: "noop" }], ...(leadId ? [cardRow(leadId)] : [])];
  await call("editMessageReplyMarkup", {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: forTelegram(rows) },
  });
}
