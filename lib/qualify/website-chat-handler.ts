import { refFromHeader } from "@/lib/partners/ref-cookie";
import { appSecret } from "@/lib/secrets";
import { codeFromQuery } from "@/lib/partners/rules";
import { isLocale, type Locale } from "@/lib/i18n";
import { modelTrouble } from "@/lib/model-trouble";
import { WebsiteOpenAiUnavailable, websiteOpenAiConfig } from "@/lib/qualify/openai-website-transport";
import {
  MAX_MESSAGE_CHARS,
  MAX_TURNS,
  runQualifyTurn,
  type TurnEvent,
} from "@/lib/qualify/engine";
import { clientIp, rateLimit } from "@/lib/qualify/limiter";
import { pathFromClient, refFromClient } from "@/lib/qualify/origin";
import { SITE_GRACE_MS, checkClaim, checkPromise, claimMinute, promiseClaim } from "@/lib/qualify/minute";
import { PROMISE_SECONDS, shouldMissPromise } from "@/lib/qualify/promise";
import type { DiscountReason } from "@/lib/promise-terms";
import type { ChatMessage } from "@/lib/qualify/types";

function sse(event: unknown): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/**
 * Сообщений в чат сайта за сутки на всех. Каждое — обращение к модели; дальше чат
 * отвечает `chat_disabled`, и сайт показывает форму, как без ключа.
 */
export const CHAT_DAY_CAP = 1500;

function badRequest(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

/**
 * Чат сайта на Claude (первая линия — Хайку, дорога — `lib/model-road.ts`,
 * сейчас через ProxyAPI). Владелец, 12–13.12.2026: «Хайку на первой линии на
 * сайте, в чат боте», «Восстанови все функции которые работали через апи».
 * Включается секретом `app.SITE_CHAT_MODEL` = claude, без выкатки; разрешённый
 * OpenAI (три SITE_CHAT_OPENAI_*) главнее.
 */
export async function siteChatOnClaude(): Promise<boolean> {
  const value = await appSecret("SITE_CHAT_MODEL").catch(() => null);
  return (value ?? "").trim().toLowerCase() === "claude";
}

export async function handleWebsiteChat(request: Request) {
  const websiteOpenAi = websiteOpenAiConfig();
  if (!websiteOpenAi && !(await siteChatOnClaude())) {
    // Без разрешения OpenAI и без секрета `SITE_CHAT_MODEL` = claude — только
    // штатная форма заявки.
    return Response.json({ error: "chat_disabled" }, { status: 503 });
  }

  const limit = rateLimit(`chat:${clientIp(request)}`, {
    limit: 30,
    windowMs: 10 * 60 * 1000,
  });
  if (!limit.ok) {
    return Response.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }
  let body: {
    messages?: unknown;
    locale?: unknown;
    qualified?: unknown;
    /** Подпись «гарантия двадцати секунд не сработала» (`mp_…`), выданная сервером раньше. */
    promise?: unknown;
    /** Окно первой минуты (`mn_…`), если таймер ещё идёт. */
    minute?: unknown;
    /** Закрепление скидки за первую минуту (`mc_…`), выданное раньше. */
    claim?: unknown;
    ref?: unknown;
    page?: unknown;
    from?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return badRequest("invalid_json");
  }

  const locale: Locale = isLocale(body.locale as string) ? (body.locale as Locale) : "ru";

  // Клиент помечает диалог, по которому бриф уже ушёл. Подделать флаг можно,
  // но выигрыша это не даёт: единственное последствие — собственная заявка
  // не дойдёт до менеджера.
  const alreadyQualified = body.qualified === true;
  // Минута на скидку: закрепление, выданное раньше, или окно, принесённое
  // сейчас. Её проверяет сервер по подписи и времени — слову браузера здесь
  // не верим. Скидку по гарантии двадцати секунд — тоже: только подпись
  // `mp_…`, которую этот же сервер выдал, когда сам не уложился. Флаг
  // `discount: true` из тела запроса больше ничего не значит.
  const heldClaim = await checkClaim(body.claim);
  const newClaim = heldClaim ? null : await claimMinute(body.minute, SITE_GRACE_MS);
  const discount: DiscountReason | null =
    heldClaim || newClaim ? "minute" : (await checkPromise(body.promise)) ? "promise" : null;
  // Код партнёра из адреса, который сайт запомнил: чужой ввод, той же
  // формы, что и код, иначе — нет кода.
  // Сначала кука перехода по ссылке (сервер, 30 дней, со временем), потом
  // память браузера.
  const mark = refFromHeader(request.headers.get("cookie"));
  const ref = mark?.code ?? codeFromQuery(body.ref);
  const refAt = mark?.code === ref ? mark.at : null;
  // Где человек был и откуда пришёл. Чужой ввод, как и всё остальное в
  // теле запроса: подделать можно, но выигрыша это не даёт — испортить
  // получится только собственную заявку.
  const page = pathFromClient(body.page);
  const came = refFromClient(body.from);

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return badRequest("messages_required");
  }
  if (body.messages.length > MAX_TURNS) {
    return badRequest("conversation_too_long", 413);
  }

  const history: ChatMessage[] = [];
  for (const raw of body.messages) {
    const item = raw as Partial<ChatMessage>;
    if (item?.role !== "user" && item?.role !== "assistant") {
      return badRequest("invalid_message_role");
    }
    if (typeof item.content !== "string" || !item.content.trim()) {
      return badRequest("invalid_message_content");
    }
    history.push({ role: item.role, content: item.content.slice(0, MAX_MESSAGE_CHARS) });
  }

  // Предел на всех: перебор адресов обходит лимит по адресу, но не этот.
  // Считаем только запросы, которые дошли до модели: пустое тело его не ест.
  if (!rateLimit("chat:all", { limit: CHAT_DAY_CAP, windowMs: 24 * 3600_000 }).ok) {
    return Response.json({ error: "chat_disabled" }, { status: 503 });
  }

  // Задержка назначается только на первой реплике разговора: обещание
  // касается скорости ответа, а не каждого сообщения подряд.
  const hold = history.length === 1 && !discount ? shouldMissPromise() : 0;
  // Первая реплика без скидки — сервер сам смотрит, уложился ли он.
  const watchPromise = history.length === 1 && !discount;

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let answered = false;
      // Таймер гарантии выдал подпись — заявка этого хода тоже со скидкой.
      let timerPromise = false;
      const push = (event: unknown) => {
        if (!closed) controller.enqueue(encoder.encode(sse(event)));
      };
      // Двадцать секунд прошли, а первого слова нет (держим сами или модель
      // медленная) — гарантия не сработала, и это решает сервер: браузеру
      // уходит подпись `mp_…`, её он предъявит в следующих репликах.
      const promiseTimer = watchPromise
        ? setTimeout(() => {
            if (answered) return;
            void promiseClaim()
              .then((token) => {
                if (!token) return;
                timerPromise = true;
                push({ type: "discount", reason: "promise", claim: token });
              })
              .catch(() => undefined);
          }, PROMISE_SECONDS * 1000)
        : null;
      const finish = () => {
        if (promiseTimer) clearTimeout(promiseTimer);
        closed = true;
        controller.close();
      };

      try {
        // Скидка закреплена этим сообщением — браузер узнаёт об этом первым
        // же событием и хранит закрепление для следующих разговоров.
        if (newClaim) push({ type: "discount", reason: "minute", claim: newClaim });

        if (hold > 0) {
          // Поток открыт, но пуст: клиент в это время ведёт свой отсчёт от
          // момента отправки и показывает, что гарантия не сработала, а
          // закрепляет скидку подпись `mp_…` с таймера выше.
          await new Promise((resolve) => setTimeout(resolve, hold));
        }

        const result = await runQualifyTurn({
          history,
          locale,
          source: "chat",
          websiteOpenAi: websiteOpenAi ?? undefined,
          origin: { entryPath: page, entryRef: came },
          alreadyQualified,
          // Держали первую реплику сами — скидка по гарантии уже в этой заявке.
          discount: discount ?? (hold > 0 ? "promise" : null),
          discountNow: () => discount ?? (hold > 0 || timerPromise ? "promise" : null),
          attribution: { code: ref, at: refAt },
          onText: (value) => {
            if (value.trim()) answered = true;
            push({ type: "text", value });
          },
          onEvent: (event: TurnEvent) => {
            if (event.type === "qualified") {
              push({
                type: "qualified",
                grade: event.lead.grade,
                priority: event.lead.priority,
                requestNo: event.requestNo,
                delivered: event.delivered,
              });
            } else {
              push({ type: event.type });
            }
          },
        });

        push({ type: "done", qualified: result.qualified });
        finish();
      } catch (error) {
        // Модель без денег, без ключа или перегружена — это не поломка
        // сайта, и посетителю о ней знать нечего. Ему нужен запасной путь:
        // тот же, что при выключенном чате, — форма внизу страницы.
        //
        // Цена различия известна: 21 сентября ключ остался без денег, чат
        // отвечал `{"type":"error"}`, и за сутки не пришло ни одного лида.
        // Посетитель уходил с мыслью «у них сайт не работает».
        const trouble = modelTrouble(error);
        if (error instanceof WebsiteOpenAiUnavailable) {
          console.error("chat: website OpenAI unavailable", { status: error.status });
          push({ type: "unavailable" });
        } else if (trouble) {
          console.error("chat: модель недоступна —", trouble.says);
          push({ type: "unavailable" });
        } else {
          console.error("chat", error);
          push({ type: "error" });
        }
        finish();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
