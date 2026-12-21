import { NextResponse, type NextRequest } from "next/server";

import {
  NEXT_COOKIE,
  NEXT_TTL_SECONDS,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  SITE_STAFF_COOKIE,
  SITE_STAFF_PATH,
  TEAM_COOKIE,
  TEAM_MAX_AGE_SECONDS,
  wantedPath,
} from "@/lib/admin/return-to";
import { adLocale, defaultLocale, isAdClick, isLocale, locales, matchLocale } from "@/lib/i18n";
import { AGENT_MD_ROUTE, agentMdHref, agentPath, wantsMarkdown } from "@/lib/agent/paths";
import { REF_COOKIE, REF_COOKIE_OPTIONS, formatRef, parseRef } from "@/lib/partners/ref-cookie";

const COOKIE = "NEXT_LOCALE";

/** Заголовок, которым локаль из пути доезжает до страницы 404. */
export const LOCALE_HEADER = "x-devuz-locale";

/**
 * Разделы сайта под языком — папки `app/[locale]`. Только адрес без языка,
 * который ведёт в один из них (или главная), уезжает на языковой. Любой
 * другой — сразу 404 со своим кодом: раньше `/что-угодно` отвечал 307 на
 * `/ru/что-угодно` и только там 404, и проверки сайта видели «страница
 * ошибки отвечает редиректом» (sitechecker, 19.10.2026). Новый раздел —
 * строка здесь; тест сверяет список с папками.
 */
export const LOCALE_SECTIONS = [
  "about",
  "ai-sotrudnik",
  "audit",
  "box",
  "calculator",
  "callhelper",
  "careers",
  "cases",
  "contact",
  "contract",
  "friend",
  "google-app",
  "leadgen",
  "licence",
  "marketing",
  "mockup-terms",
  "offer",
  "order",
  "partners",
  "privacy",
  "products",
  "razbor",
  "services",
] as const;

const SECTION_SET = new Set<string>(LOCALE_SECTIONS);

/**
 * Панель: ничего не решаем про доступ — это делает guard на самой странице,
 * с проверкой сессии в базе. Здесь запоминаем только намерение.
 *
 * Куки достаточно: у того, кто открыл ссылку из Telegram, её просто нет —
 * встроенный браузер мессенджера держит свои куки отдельно от обычного, и
 * именно поэтому владелец каждый раз упирался во вход, хотя «только что
 * заходил».
 */
function admin(request: NextRequest, pathname: string) {
  const response = NextResponse.next();
  const session = request.cookies.get(SESSION_COOKIE)?.value;
  if (session) {
    // Вход держится до «Выйти» (владелец, 29.10.2026): срок куки отсчитываем
    // от последнего открытия панели, а не от входа. Годна ли сама сессия,
    // решает база — здесь только не даём браузеру забыть куку раньше неё.
    response.cookies.set(SESSION_COOKIE, session, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/admin",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    response.cookies.set(TEAM_COOKIE, "1", {
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: TEAM_MAX_AGE_SECONDS,
    });
    // Окно «Собрать макет» узнаёт сотрудника по этой копии (lib/admin/return-to.ts).
    response.cookies.set(SITE_STAFF_COOKIE, session, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: SITE_STAFF_PATH,
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return response;
  }

  const wanted = wantedPath(pathname);
  if (wanted) {
    response.cookies.set(NEXT_COOKIE, wanted, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/admin",
      maxAge: NEXT_TTL_SECONDS,
    });
  }
  return response;
}

/**
 * Каждая страница живёт под префиксом локали — иначе не построить корректный
 * hreflang, а без него мультиязычный сайт в выдаче конкурирует сам с собой.
 *
 * Порядок определения языка: явный выбор пользователя → Accept-Language
 * браузера → русский.
 *
 * Куку здесь не пишем — ни на одной ветке. Раньше писали, и это давало
 * неприятный эффект: достаточно было один раз открыть ссылку с русским
 * префиксом — из поиска, из чужой пересылки, — и англоязычный посетитель
 * оказывался прижат к русскому навсегда. Заголовок Accept-Language после
 * этого не спрашивался уже никогда, и чат встречал человека приветствием на
 * чужом языке. Отличить «нажал переключатель» от «пришёл по ссылке» на
 * стороне сервера нечем: и то и другое — обычный GET на /ru/....
 *
 * Поэтому запись куки перенесена туда, где выбор действительно происходит, —
 * в сам переключатель языка. Нет куки — значит человек ничего не выбирал, и
 * язык определяется по браузеру, каждый раз заново.
 */
/**
 * Пришёл по ссылке партнёра (`?ref=КОД` на любой странице) — кука на 30
 * дней. Владелец: «когда клиент заходит по реф-ссылке, мы записываем куки и
 * подкидываем куки к этому клиенту». Первый побеждает: живая кука другого
 * партнёра не перезаписывается. Короткая ссылка /r/… ставит ту же куку сама.
 */
function rememberRef(request: NextRequest, response: NextResponse): NextResponse {
  const raw = request.nextUrl.searchParams.get("ref");
  if (!raw) return response;
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,24}$/.test(code)) return response;
  if (parseRef(request.cookies.get(REF_COOKIE)?.value)) return response;
  response.cookies.set(REF_COOKIE, formatRef(code), {
    ...REF_COOKIE_OPTIONS,
    secure: process.env.NODE_ENV === "production",
  });
  return response;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Панель — единственная часть сайта вне языковых префиксов. Она не
  // индексируется, не имеет hreflang и работает на одном языке, поэтому
  // редирект /admin → /ru/admin здесь не помогает, а ломает: страница по
  // такому адресу не существует.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return admin(request, pathname);
  }

  // Короткие ссылки партнёров — маршрут вне языков (app/r/[slug]). Язык
  // решится на странице, куда ссылка ведёт: редирект оттуда снова пройдёт
  // через middleware.
  if (pathname.startsWith("/r/")) return NextResponse.next();

  // Файлы промо-материалов (app/media/promo/[id]) — тоже вне языков: это
  // ролик, а не страница, и редирект на /ru/media/… вёл бы в 404.
  if (pathname.startsWith("/media/")) return NextResponse.next();

  // Прототипы по ссылке (app/proto/[token]) — тоже вне языков: язык у
  // прототипа свой, внутри страницы. Без этого исключения ссылка, которую
  // менеджер отправил клиенту, уезжала редиректом на /ru/proto/… — в 404.
  if (pathname.startsWith("/proto/")) return NextResponse.next();
  // Только полный клиентский токен. Обычные /cases/<slug> остаются на сайте студии.
  if (/^\/cases\/[A-Za-z0-9_-]{43}(?:\/|$)/.test(pathname)) return NextResponse.next();

  // Файлы макетов из public (/protos/…) — тоже: куски промо-ролика .ts
  // (lib/proto/promo) иначе уезжали редиректом на /ru/protos/….
  if (pathname.startsWith("/protos/")) return NextResponse.next();

  // Сайт клиента, который временно живёт у нас (app/maximova). Он русский
  // и уедет на свой домен целиком — языковой префикс студии ему не нужен.
  if (pathname === "/maximova" || pathname.startsWith("/maximova/")) return NextResponse.next();

  // Кабинет автопилота рекламы (app/ads) — свой язык (ru/uz) у кабинета
  // агентства, языковой префикс сайта ему не нужен.
  if (pathname === "/ads" || pathname.startsWith("/ads/")) return NextResponse.next();

  // Кабинет клиента ИИ-сотрудников (app/cabinet) — тоже вне языков: язык у
  // него свой, переключателем RU / UZ, а вход и доступ проверяет сама
  // страница (lib/ai-staff/auth.ts).
  if (pathname === "/cabinet" || pathname.startsWith("/cabinet/")) return NextResponse.next();

  // Страницы бота Claudery (app/claudery: оферта) — русские, вне языков сайта.
  if (pathname === "/claudery" || pathname.startsWith("/claudery/")) return NextResponse.next();

  // Версия для ИИ-агентов (lib/agent/paths.ts): страница с `.md` на конце
  // или та же страница с `Accept: text/markdown` — текстовый двойник из
  // app/agent-md. Адрес у клиента остаётся прежним.
  const agent = agentPath(pathname);
  if (agent && (agent.md || wantsMarkdown(request.headers.get("accept")))) {
    const target = request.nextUrl.clone();
    target.pathname = `${AGENT_MD_ROUTE}/${[agent.locale, ...agent.segments].join("/")}`;
    target.search = "";
    return NextResponse.rewrite(target);
  }

  const hasLocale = locales.some(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`),
  );

  if (hasLocale) {
    // Локаль едет дальше заголовком запроса. Нужна она ровно одному месту —
    // странице 404: она рендерится вне контекста параметров маршрута, и
    // узнать из неё, на каком языке человек ходил по сайту, больше неоткуда.
    // Без этого китаец, попавший на битую ссылку, получал русскую страницу.
    const headers = new Headers(request.headers);
    headers.set(LOCALE_HEADER, pathname.split("/")[1]);
    // Агенту, который читает обычную страницу, — где лежит её текстовая версия.
    if (agent) {
      const response = NextResponse.next({ request: { headers } });
      response.headers.set(
        "Link",
        `<${agentMdHref(agent.locale, agent.segments)}>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"; type="text/markdown"`,
      );
      return rememberRef(request, response);
    }
    return rememberRef(request, NextResponse.next({ request: { headers } }));
  }

  // Клик по рекламе без выбранного языка — русский или узбекский (adLocale):
  // английский телефон не значит английского читателя.
  const saved = request.cookies.get(COOKIE)?.value;
  const accept = request.headers.get("accept-language");
  const locale = isLocale(saved)
    ? saved
    : isAdClick(request.nextUrl.searchParams)
      ? adLocale(accept)
      : matchLocale(accept);

  // Адрес не из разделов сайта — 404 здесь же, на языке посетителя, без
  // редиректа в 404 под языком. Подмена, а не пропуск: пропущенный
  // `/что-угодно` попадал в `[locale]` как язык «что-угодно», и вместо нашей
  // страницы 404 Next отдавал голую страницу ошибки. Под языком маршрута для
  // него нет — и отвечает наша страница «не найдено» с кодом 404.
  if (pathname !== "/" && !SECTION_SET.has(pathname.split("/")[1] ?? "")) {
    const target = locale ?? defaultLocale;
    const headers = new Headers(request.headers);
    headers.set(LOCALE_HEADER, target);
    const missing = request.nextUrl.clone();
    missing.pathname = `/${target}${pathname}`;
    return NextResponse.rewrite(missing, { request: { headers } });
  }

  const url = request.nextUrl.clone();
  url.pathname = `/${locale ?? defaultLocale}${pathname === "/" ? "" : pathname}`;

  // 307, а не 308: язык зависит от пользователя, и постоянный редирект
  // закэшировался бы у поисковика вместе с чужой локалью.
  return NextResponse.redirect(url, 307);
}

export const config = {
  // Пропускаем статику, API и файлы, которые должны отдаваться из корня:
  // robots.txt, sitemap.xml и ключ IndexNow не имеют языковой версии.
  //
  // html здесь тоже не случайно. Поисковики подтверждают права на сайт
  // файлом в корне — `yandex_<код>.html`, а Google при отказе от DNS
  // предлагает `google<код>.html`. Без этого исключения такой файл уезжает
  // в языковой редирект на /ru/yandex_<код>.html, где его нет, и робот
  // видит 404 вместо подтверждения. Проверяется это уже после того, как
  // код вставлен в панель вебмастера, — то есть в самый неудобный момент.
  //
  // Шрифты тоже: макет IntalimStudents грузит свой Onest из
  // /protos/intalim/*.woff2, и с редиректом на /ru/… шрифт не доезжал.
  // Скрипты и ролики — так же: макет архбюро грузит GSAP и видео первого
  // экрана из /protos/arhbyuro/*.js и *.mp4.
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|gif|webp|avif|svg|ico|txt|xml|html|webmanifest|woff2|woff|ttf|js|mp4|webm|glb|zip|xlsx)).*)",
  ],
};
