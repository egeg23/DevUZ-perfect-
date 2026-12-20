import type { NextConfig } from "next";
import { createHash } from "node:crypto";

/**
 * Откуда приходят снимки разборов.
 *
 * Они лежат в публичном бакете Supabase, а не в репозитории: их снимает
 * отдельный проход с браузером, и класть по четыре картинки на разбор в git
 * значило бы растить образ на каждую ночную смену. next/image чужие хосты
 * без спроса не оптимизирует — иначе любой желающий гонял бы через наш
 * сервер свои картинки, — поэтому хост перечислен явно.
 */
function shotHost(): NonNullable<NextConfig["images"]>["remotePatterns"] {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return [];
  try {
    const { hostname } = new URL(url);
    return [{ protocol: "https", hostname, pathname: "/storage/v1/object/public/**" }];
  } catch {
    return [];
  }
}

/**
 * Постоянные id серверных действий — от одной сборки к другой.
 *
 * Next солит id каждого server action ключом сборки, а ключ без этой
 * переменной случаен. Значит, после каждой выкатки все кнопки панели
 * получали новые id, и первое нажатие на странице, открытой до выкатки,
 * отвечало 404 «Server action not found». 10.10.2026 так владелец получил
 * 404 в «Рекламе»: пять выкаток за час, страница открыта посреди них.
 *
 * Ключ не секрет и секретом быть не может: образ в ghcr публичный, и всё,
 * что вшито в сборку, читается из него. Им шифруются только замыкания
 * действий (inline "use server" и .bind), а их в коде нет — действия
 * берут всё из формы и сами проверяют, кто нажал. Держит тест
 * tests/deploy-chain.test.ts.
 */
process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY ||= createHash("sha256").update("devuz-server-actions-v1").digest("base64");

const config: NextConfig = {
  // Standalone кладёт рядом с приложением только те зависимости, которые
  // реально нужны в рантайме. Образ выходит десятками мегабайт вместо
  // сотен, а на VPS это разница во времени каждого деплоя.
  output: "standalone",
  // Памятка менеджерам по блогерам уходит в боте файлом тому, кто принял
  // приглашение (lib/admin/blogger-invite-store). Её читают с диска, а
  // standalone кладёт рядом с приложением только то, что нашёл в импортах, —
  // без этой строки файла в образе нет и памятка молча не доходит.
  outputFileTracingIncludes: {
    "/api/telegram/webhook": ["./kp/managers-bloggers.pdf"],
    // Файлы клиенту от бота (lib/admin/client-outbox) — с диска, из kp/send/.
    "/api/reminders/sweep": ["./kp/send/**/*"],
    "/api/callhelper/v1/**": ["./lib/callhelper/user-country.mmdb.gz"],
    "/admin/callhelper/suggest": ["./lib/callhelper/user-country.mmdb.gz"],
  },
  // Код читает с диска по пути, вычисленному при работе (файлы клиенту из
  // kp/send, аватар бота, картинки объявлений), и трассировка на всякий
  // случай клала в standalone весь проект. 12.11.2026 так в образ шла вторая
  // копия public (1 ГБ кадров макетов) и снимки docs/: образ — 5,7 ГБ, диск
  // сервера — 3 ГБ свободных. public лежит в образе отдельным слоем на том же
  // месте (/app/public, Dockerfile), docs сервер не читает. Держит
  // tests/deploy-chain.test.ts.
  outputFileTracingExcludes: {
    "**": ["./public/**/*", "./docs/**/*"],
  },
  reactStrictMode: true,
  poweredByHeader: false,
  // Метаданные — в <head> всем, а не потоком в <body>. По умолчанию Next
  // ставит их в head только ботам из своего списка, остальным дописывает
  // в body по ходу ответа. Проверки сайта (sitechecker, 19.10.2026) и не
  // все поисковики и мессенджеры читают body: Open Graph «не находился»,
  // хотя был на странице. Метаданные у нас из словарей и одной строки
  // базы — ждать их нечего.
  htmlLimitedBots: /.*/,
  images: { formats: ["image/avif", "image/webp"], remotePatterns: shotHost() },

  experimental: {
    serverActions: {
      // Скан договора с подписями — это фотографии страниц, до двадцати
      // мегабайт. По умолчанию server action отвергает тело больше мегабайта,
      // то есть лимиты в коде (2 МБ на подпись, 20 на скан) были недостижимы:
      // отказ приходил раньше и не от них. Запас сверх двадцати — на границы
      // и заголовки multipart, они добавляют к телу свои килобайты.
      bodySizeLimit: "22mb",
    },
  },
  // Старые адреса главной (`/index.html`, `/index.php`, и под языком) —
  // постоянным 301 на главную, а не 404 и не 307 в языковой редирект. Их
  // проверяют проверки сайта и до сих пор держат в закладках и каталогах.
  // Здесь, а не в middleware: адреса с .html он не видит (matcher).
  async redirects() {
    return [
      { source: "/index.:ext(html|htm|php)", destination: "/", statusCode: 301 },
      // Список ступеней продажи стал разделом «Ступени продажи» в «Отчётах»
      // (23.10.2026). Запрос с ?stage=&period= Next переносит сам.
      { source: "/admin/hq/stages", destination: "/admin/stages", permanent: false },
      { source: "/:locale(ru|en|uz|zh|uk|pl)/index.:ext(html|htm|php)", destination: "/:locale", statusCode: 301 },
    ];
  },
  async rewrites() {
    // Ключ известен только после запуска контейнера. После статических файлов
    // пробуем допустимое имя, точное совпадение проверяет сам обработчик.
    return [{ source: "/:proof([a-zA-Z0-9-]{8,128}).txt", destination: "/indexnow/:proof" }];
  },
  async headers() {
    // Отдельным списком, чтобы не повторять его для /admin и /admin/:path*.
    const admin = [
      // Закрывает индексацию, ничего не рассказывая о панели — в отличие от
      // строки в robots.txt, которая публична и работает указателем.
      // Мета-тег noindex в layout делает то же самое, но не действует на
      // ответы, которые не HTML: server actions, редиректы, 404.
      { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
      // Панель — это чужие контакты и переписка. no-store запрещает класть
      // их и в кэш браузера: иначе страница лида остаётся на диске рабочего
      // ноутбука и достаётся кнопкой «назад» уже после выхода из панели.
      { key: "Cache-Control", value: "no-store, max-age=0" },
    ];

    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      // Два правила, а не одно: `/admin/:path*` со звёздочкой в Next
      // совпадает и с самим `/admin`, но полагаться на это — значит
      // проверять догадку о матчере каждый раз при обновлении Next.
      { source: "/admin", headers: admin },
      { source: "/admin/:path*", headers: admin },
      // Сайт Дарьи Максимовой, пока он живёт на нашем домене. Когда он
      // переедет на её домен, копия здесь отбирала бы у него выдачу.
      // Мета-тег стоит в app/maximova/layout.tsx; заголовок закрывает и то,
      // что не HTML, — например, её фотографии в Google Картинках.
      { source: "/maximova", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/maximova/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/clients/maximova/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      // Фото врачей и зданий для прототипа Shox International Hospital —
      // снимки с их сайта, в выдаче под нашим доменом им не место.
      { source: "/clients/shox-hospital/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      // Страница заказа: чужие реквизиты и счёт по неугадываемой ссылке.
      // Мета-тег noindex на ней уже стоит, но он не действует на ответы,
      // которые не HTML, и не защищает от кэша браузера на общем ноутбуке.
      //
      // В robots.txt этого пути намеренно нет: Disallow запретил бы краулеру
      // зайти на страницу — а значит и прочитать noindex. Из трёх мер здесь
      // работают ровно эти две.
      {
        source: "/:locale/order/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Cache-Control", value: "no-store, max-age=0" },
        ],
      },
    ];
  },
};

export default config;
