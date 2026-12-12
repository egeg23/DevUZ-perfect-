import Anthropic from "@anthropic-ai/sdk";

import { company } from "@/content/company";
import type { Locale } from "@/lib/i18n";
import type { DiscountReason } from "@/lib/promise-terms";
import { closingText, refusedText, type ClosingOutcome } from "@/lib/qualify/closing";
import { withTalkContact } from "@/lib/qualify/contact";
import { buildSystemPrompt } from "@/lib/qualify/prompt";
import { scoreLead } from "@/lib/qualify/scoring";
import { attributeAndNotify } from "@/lib/partners/attribute";
import { routeNewLead } from "@/lib/admin/lead-queue-store";
import {
  briefHeading,
  briefRecipients,
  briefSummary,
  briefTotal,
  salesRecipients,
  type Brief,
} from "@/lib/qualify/brief";
import type { LeadOrigin } from "@/lib/qualify/origin";
import { ReplyGuard } from "@/lib/qualify/self-talk";
import { saveLead, updateLead } from "@/lib/qualify/store";
import { sendLead } from "@/lib/qualify/telegram";
import { CALLHELPER_LEAD_HEADING, assignToOwner, owners } from "@/lib/qualify/callhelper-chat";
import { qualifyLeadTool } from "@/lib/qualify/tool";
import type { ChatMessage, QualifyToolInput, ScoredLead } from "@/lib/qualify/types";
import { anthropic } from "@/lib/model-road";
import { effortFor } from "@/lib/model-limits";
import { websiteOpenAiTurn, type WebsiteOpenAiConfig } from "@/lib/qualify/openai-website-transport";
import { recordWebsiteOpenAiUsage } from "@/lib/qualify/openai-website-usage";

// Первая линия — Хайку (владелец, 12.12.2026: «Хайку на первой линии на
// сайте, в чат боте»). Модель меняется переменной ANTHROPIC_MODEL без выкатки.
const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";
/** У Хайку нет серверной подмены при отказе и нет параметра усилия в нашей дороге. */
const IS_HAIKU = /haiku/i.test(MODEL);

/** Запасной канал, который ассистент называет, если доставка не удалась. */
const SUPPORT_TELEGRAM = company.telegram;

/**
 * Потолок на ответ.
 *
 * Короткие реплики обеспечивает промпт, а не этот лимит: платим мы за
 * сгенерированное, а не за потолок, поэтому занижать его нечем оправдать.
 * Раньше здесь стояла тысяча — и это ломало продукт. Реплика в неё влезала,
 * а вызов инструмента квалификации — нет: пятнадцать полей, резюме из
 * восьми пунктов, заготовка первой фразы и два списка. Кириллица к тому же
 * стоит втрое дороже латиницы в токенах. Вызов обрывался на середине, в
 * поля попадали куски служебной разметки, и менеджер получал бриф с мусором
 * вместо имени.
 */
const MAX_TOKENS = 8192;

export const MAX_MESSAGE_CHARS = 2000;
/** Диалог, который не сошёлся за столько реплик, не сойдётся и дальше. */
export const MAX_TURNS = 22;

/**
 * Номер заявки.
 *
 * Дата в начале даёт менеджеру возраст заявки без похода в базу, четыре
 * знака в конце — различимость. Алфавит без нуля, единицы, I и O: номер
 * диктуют по телефону и переписывают руками, а «0» и «O» в моноширинном
 * шрифте различает не каждый.
 */
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function newRequestNo(now = new Date()): string {
  const day = `${String(now.getUTCMonth() + 1).padStart(2, "0")}${String(now.getUTCDate()).padStart(2, "0")}`;
  let tail = "";
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  for (const byte of bytes) tail += ALPHABET[byte % ALPHABET.length];
  return `DZ-${day}-${tail}`;
}

/**
 * Вычищает то, что модель дописать не успела.
 *
 * При обрыве генерации в строковые поля попадают обрывки служебной разметки
 * вызова инструмента. Отправлять их менеджеру нельзя: он увидит вместо имени
 * клиента фрагмент внутреннего формата и решит, что сломан весь бриф.
 * Подозрительное поле лучше очистить — пустое место читается как «не
 * выяснено», а это правда.
 */
function sanitizeToolInput(input: QualifyToolInput, truncated: boolean): QualifyToolInput {
  const broken = (value: unknown): boolean =>
    typeof value === "string" && /<\/?(antml|parameter)|<parameter\s/i.test(value);

  const clean = (value: string | undefined): string =>
    !value || broken(value) ? "" : value;

  const cleanList = (list: string[] | undefined): string[] =>
    (list ?? []).filter((item) => typeof item === "string" && item.trim() && !broken(item));

  const summary = { ...input.summary };
  for (const key of Object.keys(summary) as Array<keyof typeof summary>) {
    summary[key] = clean(summary[key]);
  }

  const notes = [clean(input.notes)];
  if (truncated) {
    // Менеджер должен знать, что картина может быть неполной, — иначе он
    // поедет к клиенту с ложной уверенностью.
    notes.push(
      "⚠️ Квалификация оборвалась на середине: часть полей может быть пустой. Уточните недостающее в первом же сообщении.",
    );
  }

  return {
    ...input,
    contact_name: clean(input.contact_name),
    company: clean(input.company),
    contact_handle: clean(input.contact_handle),
    niche: clean(input.niche),
    summary,
    notes: notes.filter(Boolean).join(" "),
    opening_line: clean(input.opening_line),
    already_told: cleanList(input.already_told),
    avoid_asking: cleanList(input.avoid_asking),
  };
}

/**
 * Недавно отправленные лиды — защита от повторной отправки.
 *
 * Флаг от клиента ловит обычный случай, но не переживает перезагрузку
 * страницы: человек обновит вкладку, продолжит разговор, и менеджер получит
 * второй бриф. Ключ — контакт, потому что именно по нему менеджер и пишет:
 * два брифа с одним контактом означают, что клиенту напишут дважды.
 *
 * Память процесса, как и у лимитера частоты: на нескольких инстансах защита
 * получается мягкой, но дублей от одного посетителя это не пропускает.
 */
const recentLeads = new Map<string, number>();
const DEDUPE_WINDOW_MS = 30 * 60 * 1000;

function isDuplicate(input: QualifyToolInput): boolean {
  const handle = (input.contact_handle || "").trim().toLowerCase();
  if (!handle) return false;

  const now = Date.now();
  const seen = recentLeads.get(handle);
  if (seen && now - seen < DEDUPE_WINDOW_MS) return true;

  recentLeads.set(handle, now);
  if (recentLeads.size > 2000) {
    for (const [key, at] of recentLeads) {
      if (now - at >= DEDUPE_WINDOW_MS) recentLeads.delete(key);
    }
  }
  return false;
}

export type TurnEvent =
  | { type: "refusal" }
  | { type: "qualified"; lead: ScoredLead; requestNo: string; delivered: boolean }
  | { type: "closing_failed" }
  | { type: "error" };

export type TurnResult = {
  qualified: boolean;
  lead?: ScoredLead;
  requestNo?: string;
  delivered?: boolean;
};

export type TurnOptions = {
  history: ChatMessage[];
  locale: Locale;
  /** Откуда пришёл разговор — попадает в базу лидов. */
  source: string;
  /** Only app/api/chat may opt in; all other channels retain their existing client. */
  websiteOpenAi?: WebsiteOpenAiConfig;
  /** Бриф по этому диалогу уже ушёл: второй отправлять нельзя. */
  alreadyQualified: boolean;
  /**
   * Скидка 30% уже у клиента: гарантия двадцати секунд не сработала
   * (`promise`) или он написал в первую минуту (`minute`).
   *
   * Это меняет поведение модели: обычно ей запрещено обсуждать скидки, но
   * здесь скидка — уже свершившийся факт, и делать вид, что её нет, значит
   * заставить клиента доказывать своё право на неё.
   */
  discount?: DiscountReason | null;
  /**
   * Скидка, которая может появиться посреди хода: таймер гарантии двадцати
   * секунд выдал подпись, пока модель ещё думает. Читается в момент, когда
   * заявка сохраняется; главнее `discount`.
   */
  discountNow?: () => DiscountReason | null;
  /** Добавка к системному промпту под конкретный канал. */
  channelNote?: string;
  /**
   * По чьей ссылке пришёл клиент — код партнёра и, для бота, Telegram id
   * клиента и чат, чтобы снять касание после привязки. Привязка идёт после
   * сохранения лида и его не роняет.
   */
  /** at — когда человек пришёл по ссылке (секунды, из куки), если известно. */
  attribution?: { code: string | null; at?: number | null; telegramId?: number | null; chatId?: number | null };
  /**
   * Бриф с витрины, по которому идёт разговор.
   *
   * Меняет три вещи: ассистент знает состав и цену заказа и не спрашивает
   * их заново; квалификация дописывается в лид с тем же номером заявки, а
   * не заводит второй; и уходит она тем же адресатам, что и бриф, — заказ
   * дороже порога владелец получает один, без общего чата.
   */
  brief?: Brief;
  /**
   * Разговор идёт по лиду, который уже заведён и уже за кем-то закреплён.
   *
   * Так приходит первичка по холодному касанию: лид создан в тот момент,
   * когда менеджер нажал «Отправить», и с тех пор принадлежит ему.
   * Квалификация дописывается в этот лид по номеру заявки — завести второй
   * значило бы отвязать разговор от человека, за которым он закреплён, и
   * ровно это владелец запретил: «лид фиксируется за тем, кто нажал кнопку».
   *
   * Уведомление тоже уходит не в общий чат отдела, а тем, кто здесь назван:
   * объявлять команде о чужом разговоре незачем.
   */
  existing?: { requestNo: string; notify: Array<string | number>; heading?: string };
  /**
   * Разговор о CallHelper (lib/qualify/callhelper-chat.ts): владелец,
   * 03.12.2026, «их могу видеть только я». Новый лид закрепляется за
   * владельцем, карточка — только ему, мимо очереди менеджеров.
   */
  ownerOnly?: boolean;
  /**
   * Факты о том, откуда человек пишет: ник от Telegram, страница сайта,
   * первый переход.
   *
   * Заполняет канал, а не модель. Раньше ник добирался до лида только
   * через просьбу в системном промпте («подставь в contact_handle ровно
   * это значение») — то есть в девяти случаях из десяти. Десятый — лид, по
   * которому менеджеру некуда написать, хотя бот всё это время знал ник.
   */
  origin?: LeadOrigin;
  onText: (chunk: string) => void;
  onEvent?: (event: TurnEvent) => void;
};

/**
 * Одна реплика ассистента — от запроса к модели до отправленного брифа.
 *
 * Логика одна на два канала: сайт отдаёт текст потоком в SSE, бот собирает
 * его и шлёт одним сообщением. Разница только в том, что делает `onText`,
 * поэтому и разошлись здесь именно колбэки, а не две копии одного
 * двухпроходного разговора с инструментом.
 */
export type TurnDependencies = {
  anthropic: typeof anthropic;
  websiteOpenAiTurn: typeof websiteOpenAiTurn;
  recordWebsiteOpenAiUsage: typeof recordWebsiteOpenAiUsage;
  updateLead: typeof updateLead;
  saveLead: typeof saveLead;
  attributeAndNotify: typeof attributeAndNotify;
  owners: typeof owners;
  assignToOwner: typeof assignToOwner;
  sendLead: typeof sendLead;
  briefRecipients: typeof briefRecipients;
  routeNewLead: typeof routeNewLead;
  salesRecipients: typeof salesRecipients;
};

const productionTurnDependencies: TurnDependencies = {
  anthropic,
  websiteOpenAiTurn,
  recordWebsiteOpenAiUsage,
  updateLead,
  saveLead,
  attributeAndNotify,
  owners,
  assignToOwner,
  sendLead,
  briefRecipients,
  routeNewLead,
  salesRecipients,
};

// Server-side dependency seam for synthetic integration tests. Never populated
// from a request body; normal callers always use the existing real functions.
export async function runQualifyTurn(options: TurnOptions, deps: TurnDependencies = productionTurnDependencies): Promise<TurnResult> {
  /**
   * Всё, что модель говорит клиенту, проходит через фильтр.
   *
   * Правило «не обсуждай, на чём ты работаешь» стоит в промпте, и обычно
   * его хватает. Но промпт — это просьба, а просьба исполняется не всегда;
   * не исполнилась она ровно один раз, и этот раз уехал клиенту. Машина
   * ошибается реже: см. lib/qualify/self-talk.ts.
   *
   * Фильтр один на всю реплику, включая её продолжение после инструмента,
   * и обязательно закрывается — иначе придержанный хвост ответа не дойдёт
   * до человека. Отсюда try/finally вокруг всего хода.
   */
  const guard = new ReplyGuard(options.locale, options.onText);
  try {
    return await qualifyTurn({ ...options, onText: (chunk) => guard.push(chunk) }, deps);
  } finally {
    guard.end();
  }
}

async function qualifyTurn(options: TurnOptions, deps: TurnDependencies): Promise<TurnResult> {
  const { history, locale, source, alreadyQualified, onText, onEvent } = options;
  const emit = (event: TurnEvent) => onEvent?.(event);

  // Метка расхода — по каналу: сайт, бот и переписка касаний идут одним движком.
  const openAi = source === "chat" ? options.websiteOpenAi : undefined;
  const client = openAi ? null : deps.anthropic(`qualify-${source}`);
  const runPass: RunPass = async (body, onText) => {
    if (openAi) {
      // The website transport validates the completed message before qualification.
      return await deps.websiteOpenAiTurn(openAi, body, onText, undefined, undefined, deps.recordWebsiteOpenAiUsage) as unknown as Anthropic.Beta.BetaMessage;
    }
    if (!client) throw new Error("qualify: missing model client");
    // Both passes build the original Anthropic request shape; the transport seam
    // uses a provider-neutral record. Narrow only at this SDK boundary.
    const stream = client.beta.messages.stream(body as unknown as Parameters<typeof client.beta.messages.stream>[0]);
    stream.on("text", onText);
    return stream.finalMessage();
  };

  // Ответ модели может складываться из двух запросов подряд. Между ними
  // нужен разрыв абзаца, иначе фразы склеиваются без пробела и выглядят
  // как сбой вёрстки: «…под вашу ситуацию.Ваш запрос уже у менеджера».
  let emittedText = false;
  const pushText = (value: string) => {
    onText(value);
    if (value.trim()) emittedText = true;
  };

  // Разрыв вставляется один раз на продолжение, а не на каждую порцию
  // текста: поток приходит десятками мелких кусков, и общий флаг здесь
  // не годится — он поднимается обратно первым же куском.
  const continuation = () => {
    let inserted = false;
    return (value: string) => {
      if (!inserted) {
        inserted = true;
        if (emittedText && value.trim()) onText("\n\n");
      }
      pushText(value);
    };
  };

  // Общая часть промпта — одна на всех клиентов этого языка, приписка —
  // своя у каждого разговора (касание, скидка, бриф). Раньше обе шли одним
  // блоком с кэшем на конце: приписка у каждого клиента своя, и кэш каждый
  // раз записывался заново (дороже обычного входа на четверть) и ни разу не
  // читался. 22–23.10.2026 так ушло $5,74 из $6,19 переписки касаний за
  // сутки. Теперь кэш стоит на общей части — её читают все разговоры.
  const baseText = buildSystemPrompt(locale);
  const noteText = [options.channelNote, discountNote(options.discount), briefNote(options.brief)]
    .filter(Boolean)
    .join("\n\n");

  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const shared = {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    // Общий системный промпт неизменен между разговорами, поэтому
    // кэшируется: это самая тяжёлая часть запроса. Приписка разговора — после
    // него и без кэша.
    system: [
      {
        type: "text" as const,
        text: baseText,
        cache_control: { type: "ephemeral" as const },
      },
      ...(noteText ? [{ type: "text" as const, text: noteText }] : []),
    ],
    tools: [qualifyLeadTool as unknown as Anthropic.Beta.BetaToolUnion],
    // Разговор с посетителем не требует глубоких размышлений, а вот
    // задержка в нём видна сразу — отсюда пониженный уровень усилий.
    ...effortFor(MODEL, "low"),
    // Если запрос упрётся в отказ классификатора, ответ доиграет
    // резервная модель, а не оборвётся посреди диалога с клиентом. У Хайку
    // серверной подмены нет — параметр она не примет.
    ...(IS_HAIKU
      ? {}
      : { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const }),
  };

  const firstMessage = await runPass({ ...shared, messages }, pushText);

  if (firstMessage.stop_reason === "refusal") {
    emit({ type: "refusal" });
    return { qualified: false };
  }

  const toolUse = firstMessage.content.find(
    (block): block is Anthropic.Beta.BetaToolUseBlock =>
      block.type === "tool_use" && block.name === qualifyLeadTool.name,
  );

  if (!toolUse) return { qualified: false };

  // Модель иногда вызывает инструмент повторно — например, когда
  // следующая реплика клиента почти дублирует предыдущую. Отправить
  // второй бриф по тому же человеку хуже, чем не отправить ничего:
  // двое менеджеров возьмут одного клиента и напишут ему оба.
  if (alreadyQualified || isDuplicate(toolUse.input as QualifyToolInput)) {
    await secondPass({
      runPass,
      shared: openAi ? { ...shared, tool_choice: { type: "none" } } : shared,
      messages,
      firstMessage,
      toolUseId: toolUse.id,
      onText: continuation(),
      onFailure: () => emit({ type: "closing_failed" }),
      toolResult: "Этот лид уже передан менеджеру ранее в этом же разговоре. Повторно ничего не отправляй. Просто подтверди коротко, что запрос у менеджера, и при необходимости ответь на вопрос клиента.",
    });
    return { qualified: true };
  }

  // Обрыв по лимиту токенов означает, что аргументы инструмента
  // дописаны не полностью. Строгая схема тут не спасает: она следит за
  // формой, а не за тем, что генерация доехала до конца.
  const truncated = firstMessage.stop_reason === "max_tokens";
  if (truncated) console.error("qualify_lead обрезан по max_tokens", { locale, source });

  // Номер заявки у брифа с витрины уже есть — клиент его видел, менеджер
  // его получил. Второй номер на того же человека только запутает обоих.
  const brief = options.brief;
  const requestNo = options.existing?.requestNo ?? brief?.requestNo ?? newRequestNo();
  const lead = scoreLead(
    withBrief(
      withDiscount(withTalkContact(sanitizeToolInput(toolUse.input as QualifyToolInput, truncated), history), options.discountNow?.() ?? options.discount),
      brief,
    ),
    locale,
  );

  // Сохранение и отправка не должны ронять диалог: если Supabase или
  // Telegram недоступны, посетитель всё равно получит внятный ответ,
  // а ошибка уйдёт в логи.
  let leadId: string | null = null;
  try {
    // Лид от брифа уже в базе — дописываем в него. Не нашёлся (база лежала,
    // когда бриф приходил) — заводим под тем же номером.
    if (brief?.requestNo) leadId = await deps.updateLead(brief.requestNo, lead, history, options.origin);
    if (options.existing) {
      // Лид касания дописывается всегда и никогда не заводится заново.
      // Не нашёлся — значит его удалили руками, пока шёл разговор; новый
      // на его месте оказался бы ничей, а это хуже пропавшей квалификации.
      leadId = await deps.updateLead(options.existing.requestNo, lead, history, options.origin);
      if (!leadId) console.error("касания: лид по заявке не нашёлся", options.existing.requestNo);
    } else if (!leadId) {
      leadId = await deps.saveLead(lead, history, source, {
        requestNo,
        discount: options.discountNow?.() ?? options.discount,
        origin: options.origin,
      });
    }
  } catch {
    // Provider errors may embed the submitted lead or request payload.
    console.error("saveLead", { source });
  }

  // Без кода тоже: заказ может прийти от агентства партнёра — его узнают по
  // контакту и компании, а не по ссылке.
  if (leadId) {
    try {
      // «промокод AZIZ» в словах клиента засчитывается, если ссылки не было.
      const said = history
        .filter((m) => m.role === "user")
        .map((m) => m.content)
        .join("\n");
      await deps.attributeAndNotify(leadId, options.attribution ?? { code: null }, { ...lead, said });
    } catch {
      console.error("partners: привязка лида", { source });
    }
  }

  // Отказ («не интересно») — никому не рассылаем: владелец, 23.10.2026,
  // «Не спамь отказами. Только заинтересованные рассылкой же отправляются».
  // Лид сохраняется (saveLead кладёт его закрытым), отказ считается на
  // «Главной»; касание закрывает outreach-talk-run (closeRefused).
  const refused = lead.priority === "archive";
  let delivered = false;
  try {
    if (refused) {
      // ни карточки, ни очереди
    } else if (options.ownerOnly && !options.existing) {
      const list = await deps.owners();
      if (leadId && list[0]) await deps.assignToOwner(leadId, list[0]);
      delivered = await deps.sendLead(lead, leadId ?? "unsaved", requestNo, {
        to: list.map((o) => o.chat),
        heading: CALLHELPER_LEAD_HEADING,
        origin: { ...options.origin, source },
      });
    } else if (options.existing) {
      delivered = await deps.sendLead(lead, leadId ?? "unsaved", requestNo, {
        to: options.existing.notify,
        heading: options.existing.heading,
        origin: { ...options.origin, source },
      });
    } else if (brief) {
      const route = await deps.briefRecipients(brief.totalUsd);
      const heading = briefHeading(brief, route, "qualified");
      // Крупный заказ — только владельцу, мимо очереди: его и раньше видел
      // он один. Остальные — через очередь, как любой тёплый лид.
      delivered = route.ownerOnly
        ? await deps.sendLead(lead, leadId ?? "unsaved", requestNo, {
            to: route.chatIds,
            heading,
            origin: { ...options.origin, source },
          })
        : await deps.routeNewLead({
            leadId: leadId ?? "unsaved",
            lead,
            requestNo,
            heading,
            origin: { ...options.origin, source },
            fallback: route.chatIds,
          });
    } else {
      // Через очередь: лид предлагается тому, у кого за месяц меньше всех, и
      // только он может взять его в ближайшие полчаса. Очереди вести некому —
      // всей команде, как раньше.
      delivered = await deps.routeNewLead({
        leadId: leadId ?? "unsaved",
        lead,
        requestNo,
        origin: { ...options.origin, source },
        fallback: await deps.salesRecipients(),
      });
    }
  } catch {
    console.error("sendLead", { source });
  }

  // Лид потерян, только если не сработало ни одно из двух: в базе его
  // найдут даже без уведомления, а уведомление дойдёт даже без базы.
  const lost = !refused && !delivered && !leadId;
  if (lost) {
    console.error("lead lost: neither stored nor delivered", {
      grade: lead.grade,
      source,
    });
  }

  emit({ type: "qualified", lead, requestNo, delivered: !lost });

  // Последняя фраза — готовым текстом, без второго запроса к модели: всё её
  // содержание — исход доставки и номер заявки — задаёт код (lib/qualify/closing.ts).
  // Исход фактический: «передал менеджеру», когда доставка не удалась, —
  // это отпустить клиента в уверенности, что им займутся, и потерять молча.
  const outcome: ClosingOutcome = lost ? "lost" : delivered ? "delivered" : "saved";
  continuation()(refused ? refusedText(locale) : closingText({ locale, source, outcome, requestNo, telegram: SUPPORT_TELEGRAM }));

  return { qualified: true, lead, requestNo, delivered: !lost };
}

/**
 * Второй проход после инструмента — только для повторного вызова, когда лид
 * уже у менеджера: там клиент мог спросить что-то ещё, и ответить ему может
 * только модель. Первый вызов закрывается шаблоном (lib/qualify/closing.ts).
 *
 * Заявка на этот момент уже у менеджера. Показывать посетителю ошибку значит
 * сообщить, что всё сломалось, когда сломалась лишь прощальная фраза, —
 * человек уйдёт и напишет второй раз или не напишет вовсе.
 */
type RunPass = (body: Record<string, unknown>, onText: (value: string) => void) => Promise<Anthropic.Beta.BetaMessage>;

async function secondPass({
  runPass,
  shared,
  messages,
  firstMessage,
  toolUseId,
  onText,
  onFailure,
  toolResult,
}: {
  runPass: RunPass;
  shared: Record<string, unknown>;
  messages: Anthropic.Beta.BetaMessageParam[];
  firstMessage: Anthropic.Beta.BetaMessage;
  toolUseId: string;
  onText: (value: string) => void;
  onFailure: () => void;
  toolResult: string;
}): Promise<void> {
  try {
    await runPass({
      ...shared,
      messages: [
        ...messages,
        { role: "assistant", content: firstMessage.content },
        {
          role: "user",
          content: [{ type: "tool_result" as const, tool_use_id: toolUseId, content: toolResult }],
        },
      ],
    }, onText);
  } catch (error) {
    console.error("closing message", error);
    onFailure();
  }
}

/** Скидка у клиента — факт для менеджера, а не пометка в переписке. */
const DISCOUNT_FOR_MANAGER: Record<DiscountReason, string> = {
  promise:
    "🎁 Сработала гарантия 20 секунд: клиенту уже подтверждена скидка 30%. Она не обсуждается — просто учтите её в расчёте.",
  minute:
    "🎁 Клиент написал в первую минуту на сайте: за ним закреплена скидка 30%. Она не обсуждается — просто учтите её в расчёте.",
};

function withDiscount(input: QualifyToolInput, discount?: DiscountReason | null): QualifyToolInput {
  if (!discount) return input;
  return {
    ...input,
    notes: [
      DISCOUNT_FOR_MANAGER[discount],
      input.notes,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/** Состав заказа — в заметки менеджеру: он и в брифе, но квалификация читается отдельно. */
function withBrief(input: QualifyToolInput, brief?: Brief): QualifyToolInput {
  if (!brief) return input;
  const contact = [brief.name, brief.contact].filter(Boolean).join(", ");
  return {
    ...input,
    notes: [
      `🧩 Заказ с витрины: ${briefSummary(brief)}`,
      contact ? `Контакт из формы витрины: ${contact}.` : "",
      input.notes,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/**
 * Контекст для ассистента, когда разговор идёт по брифу с витрины.
 *
 * Главное здесь — что ассистент не знакомится и не продаёт: сайт уже
 * выбран и посчитан, бриф уже у менеджера. Его дело — первичка: снять
 * то, чего в конфигураторе нет (сроки, контент, домен, кто решает), и
 * передать менеджеру человека, с которым уже можно говорить о договоре.
 */
function briefNote(brief?: Brief): string | null {
  if (!brief) return null;
  const paid = brief.addons.filter((addon) => !addon.included && addon.priceUsd > 0);
  const no = brief.requestNo ? ` под номером ${brief.requestNo}` : "";

  return `## Контекст: клиент пришёл с витрины, бриф уже отправлен

Клиент только что собрал на нашей витрине сайт. ${briefSummary(brief)}
Бриф с этим составом уже ушёл менеджеру${no}. Не отправляй его заново, не проси описать задачу с нуля и не предлагай другие услуги: задача известна.

Что делать — первичка, чтобы менеджер вошёл в разговор подготовленным:
- Первой репликой поздоровайся по имени (${brief.name ? `клиент представился как ${brief.name}` : "если оно есть в профиле"}), подтверди, что заявка${no} получена, и в одну строку назови состав: пакет «${brief.tier.label}»${paid.length ? ` и ${paid.map((addon) => `«${addon.label}»`).join(", ")}` : ""}, итого ${briefTotal(brief)}. Спроси, всё ли верно.
- Дальше по одному вопросу за раз выясни то, чего в брифе нет: когда хотят стартовать и есть ли дедлайн; есть ли готовые тексты, фотографии и логотип; есть ли домен и хостинг; кто принимает решение по договору; нужны ли ещё языки.
- Бюджет уже известен — ${briefTotal(brief)} по конфигуратору. Не спрашивай его заново; в avoid_asking напиши «бюджет — ${briefTotal(brief)}, собран в конфигураторе». Если клиент хочет дешевле — предложи убрать допники или взять пакет ниже, но новую цену не считай и скидок не обещай: это сделает менеджер.
- Цены с витрины уже названы — их можно повторять. Других цен не называй. Подписка (статьи) считается в месяц и в разовую сумму не входит; по позициям «от» и «по запросу» точную цену назовёт менеджер — не считай её сам.
- Вызови qualify_lead, когда узнал сроки, контент и кто решает, или если клиент просит менеджера, или после четырёх-пяти своих реплик. В summary.request перепиши состав заказа и итог, в already_told — пакет, допники и сумму, в services — что заказывают.`;
}

function discountNote(discount?: DiscountReason | null): string | null {
  if (!discount) return null;
  if (discount === "minute") {
    return `## Скидка уже закреплена

Клиент написал нам в первую минуту на сайте, пока шёл таймер, и сайт уже показал, что скидка 30% на проект закреплена за ним. Это свершившийся факт, а не предмет обсуждения: пункт 2 жёстких ограничений в этой части не действует.

Если клиент спросит о скидке или о таймере — подтверди коротко: «скидка 30% за вами, менеджер учтёт её в расчёте». Сам можешь упомянуть её один раз, к слову, — без извинений: ожидания не было. Не торгуйся, не увеличивай и не уменьшай её, не ставь условий. В summary и notes ничего про скидку писать не нужно, менеджер увидит её отдельной строкой.`;
  }
  return `## Скидка уже подтверждена

Мы не уложились в обещанные двадцать секунд, и сайт уже показал клиенту, что скидка 30% за ним. Это свершившийся факт, а не предмет обсуждения: пункт 2 жёстких ограничений в этой части не действует.

Упомяни скидку один раз, коротко и по-доброму — «извините за ожидание, скидка 30% за вами, менеджер её учтёт» — и возвращайся к задаче. Не торгуйся, не увеличивай и не уменьшай её, не ставь условий. В summary и notes ничего про скидку писать не нужно, менеджер увидит её отдельной строкой.`;
}
