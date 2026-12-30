import { after } from "next/server";

import { tellManager } from "@/lib/admin/outreach-talk-store";
import { SESSION_COOKIE, TEAM_COOKIE } from "@/lib/admin/return-to";
import { looksLikeAccessToken } from "@/lib/store/access";
import { fromPanel, isPreviewFetch, openedText } from "@/lib/proto/opened";
import { forSearch, protoIndexable } from "@/lib/proto/indexing";
import { isQuietProtoPath, protoContentType, protoRoot } from "@/lib/proto/pages";
import { absoluteUrl } from "@/lib/seo";
import { logView, markOpened, protoPage } from "@/lib/proto/store";
import { PIN_LIMIT, hasPinCookie, pinCookieHeader, pinMatches, pinPage, type PinState } from "@/lib/proto/lock";
import { CODE_LIMIT, codeCookieHeader, readCodeCookie, type CodeKind } from "@/lib/proto/codes";
import { codeAccess, liveProtoCode, noteProtoPinFailure, protoPinBlocked } from "@/lib/proto/code-store";
import { caseCookieHeader, hasCaseCookie, isOpenCase, wantsCasePass } from "@/lib/proto/case-pass";
import { ipFromHeaders, rateLimit } from "@/lib/qualify/limiter";

/**
 * Чем этот браузер открывает макет: постоянный пароль владельца, пароль
 * клиента на сутки, «Открыть» из панели или пропуск кейса — посетитель сайта
 * открыл прототип кнопкой открытого кейса (lib/proto/case-pass). null — ничем.
 */
export async function accessBy(
  cookie: string | null,
  page: { id: string; lock: string | null; closed: boolean },
  token: string,
): Promise<"pin" | CodeKind | "case" | null> {
  if (page.lock && hasPinCookie(cookie, page.id, page.lock)) return "pin";
  const key = readCodeCookie(cookie, page.id);
  const code = key ? ((await codeAccess(page.id, key))?.kind ?? null) : null;
  if (code) return code;
  return isOpenCase(token) && hasCaseCookie(cookie) ? "case" : null;
}

/**
 * Прототип по ссылке — то, что открывает владелец чужого бизнеса.
 *
 * Отдаём готовый html из базы, а не собираем страницу React'ом. Причина не в
 * скорости: прототип — это самостоятельная страница со своей палитрой,
 * своими шрифтами и своим каркасом, и ей нечего делать внутри вёрстки нашего
 * сайта. Владелец должен увидеть свой бизнес, а не нашу студию с его
 * названием в шапке.
 *
 * 404 на чужой токен, а не 403: 403 подтверждает, что прототип существует.
 *
 * Черновики наружу не уходят — это решает `protoPage`, здесь их просто нет.
 *
 * `path` — страница внутри прототипа из нескольких страниц (lib/proto/pages):
 * маршруты app/proto/[token] и app/proto/[token]/[...page] отдают их одним
 * и тем же способом, с тем же журналом показа.
 */
export async function serveProto(request: Request, token: string, path = ""): Promise<Response> {
  if (!looksLikeAccessToken(token)) return new Response(null, { status: 404 });

  const root = protoRoot(request);
  const page = await protoPage(token, path, root);
  if (!page) return new Response(null, { status: 404 });

  // Кнопка открытого кейса на сайте студии (`?from=case`): пропуск кейса и
  // тот же адрес без хвоста. Пароль, выданный клиенту, такого посетителя не
  // останавливает (владелец, 24.10.2026).
  if (root === "proto" && isOpenCase(token) && wantsCasePass(new URL(request.url))) {
    const self = `/${root}/${token}${path ? `/${path}` : ""}`;
    return new Response(null, {
      status: 303,
      headers: { Location: self, "Set-Cookie": caseCookieHeader(token), "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive" },
    });
  }

  // Пароль на макет: постоянный пароль владельца (lib/proto/lock) или пароль
  // на сутки из раздела «Макеты» (lib/proto/codes). Без верного — форма, а
  // не макет, и в журнал показа ничего не пишется.
  const cookie = request.headers.get("cookie");
  const access = await accessBy(cookie, page, token);
  if ((page.lock || page.closed) && !access) return pinResponse("ask");

  // Отметка об открытии не задерживает ответ: человеку страница нужна сейчас.
  // Превью мессенджера и наши собственные открытия из панели не считаются —
  // см. lib/proto/opened. Первое настоящее открытие прототипа из касания —
  // строка тому, кто касание ведёт.
  // Манифест, service worker и офлайн-страницу запрашивает телефон, а не
  // человек: в журнал показа они не идут (lib/proto/pages).
  // «Открыть» из панели (доступ команды) — тоже свой человек, не клиент.
  // Посетитель кейса — гость сайта студии: журнал показа — про клиента.
  // Сессия панели живёт только на /admin, поэтому своих на странице макета
  // узнаём по метке команды: наш просмотр не запускает срок клиента.
  const countable = !isQuietProtoPath(path) && access !== "team" && access !== "case";
  if (countable && !isPreviewFetch(request.headers.get("user-agent")) && !fromPanel(cookie, SESSION_COOKIE) && !fromPanel(cookie, TEAM_COOKIE)) {
    // Журнал показа — доказательство, что клиент видел макет (условия,
    // раздел 5). Адрес — тем же способом, что у ограничителя запросов.
    const ip = ipFromHeaders(request.headers);
    const userAgent = request.headers.get("user-agent");
    const referer = request.headers.get("referer");
    after(async () => {
      try {
        await logView(page.id, { ip, userAgent, referer, path });
        const seen = await markOpened(page.id);
        if (seen?.first && seen.prospectId) await tellManager(seen.prospectId, openedText(seen.name));
      } catch (error) {
        console.error("прототип: открытие не записалось", error instanceof Error ? error.message : error);
      }
    });
  }

  // Поисковику — только макет, который отдаётся без пароля (lib/proto/indexing):
  // страницу, открытую паролем или пропуском, видит один человек.
  const type = protoContentType(path);
  const indexed = root === "proto" && protoIndexable({ path, locked: Boolean(page.lock || page.closed), html: type.startsWith("text/html") && !isQuietProtoPath(path), search: page.search });
  const html = indexed ? forSearch(page.html, absoluteUrl(`proto/${token}${path ? `/${path}` : ""}`)) : page.html;

  return new Response(html, {
    headers: {
      "Content-Type": type,
      /*
       * Закрытая страница: noindex стоит и в ней самой, и здесь. Мета-тег не
       * спасает, если ссылку утащил агрегатор и отдаёт её содержимое у себя;
       * заголовок действует и на такой случай, и на поисковик, который до
       * html не дочитал.
       */
      ...(indexed ? {} : { "X-Robots-Tag": "noindex, nofollow, noarchive" }),
      // Прототип пересобирается, а ссылка остаётся прежней: закешированная
      // старая версия означала бы, что клиент смотрит на вчерашнюю правку.
      "Cache-Control": "no-store, max-age=0",
      "Referrer-Policy": "no-referrer",
    },
  });
}

const PIN_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
};

function pinResponse(state: PinState): Response {
  return new Response(pinPage(state), { status: state === "ask" ? 200 : 401, headers: PIN_HEADERS });
}

/**
 * Ввод пароля с формы (POST на тот же адрес). Верный — кука на 30 дней и
 * переход на ту же страницу обычным GET; неверный — форма с ошибкой.
 * Попытки ограничены по адресу: четыре цифры перебираются быстро.
 */
export async function unlockProto(request: Request, token: string, path = ""): Promise<Response> {
  if (!looksLikeAccessToken(token)) return new Response(null, { status: 404 });
  const root = protoRoot(request);
  const page = await protoPage(token, path, root);
  if (!page) return new Response(null, { status: 404 });
  const self = `/${root}/${token}${path ? `/${path}` : ""}`;
  if (!page.lock && !page.closed) return new Response(null, { status: 303, headers: { Location: self } });

  const ip = ipFromHeaders(request.headers);
  if (!rateLimit(`proto-pin:${ip}`, PIN_LIMIT).ok) return pinResponse("limit");
  // Пароль на сутки — пять цифр, и перебирать их можно с разных адресов:
  // поэтому ещё и предел на сам макет (lib/proto/codes).
  if (!rateLimit(`proto-pin-all:${page.id}`, CODE_LIMIT).ok) return pinResponse("limit");
  // И по базе: память обнуляется с каждой выкаткой (миграция 0170).
  if (await protoPinBlocked(page.id)) return pinResponse("limit");

  let pin = "";
  try {
    const form = await request.formData();
    pin = String(form.get("pin") ?? "").slice(0, 32);
  } catch {
    return pinResponse("wrong");
  }
  if (page.lock && pinMatches(page.id, page.lock, pin)) {
    return new Response(null, {
      status: 303,
      headers: { Location: self, "Set-Cookie": pinCookieHeader(page.id, page.lock, token, root), "Cache-Control": "no-store" },
    });
  }

  // Пароль на сутки: доступ кончается вместе с ним — кука живёт до той же минуты.
  const live = await liveProtoCode(page.id, pin);
  if (!live) {
    await noteProtoPinFailure(page.id);
    return pinResponse("wrong");
  }
  const set = codeCookieHeader({ protoId: page.id, token, root, codeId: live.id, codeHash: live.codeHash, expiresAt: live.expiresAt });
  return new Response(null, { status: 303, headers: { Location: self, "Set-Cookie": set, "Cache-Control": "no-store" } });
}
