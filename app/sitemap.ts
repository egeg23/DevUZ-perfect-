import { articleDiagram } from "@/content/article-diagrams";
import type { MetadataRoute } from "next";

import { cases } from "@/content/cases";
import { BOX_PATH } from "@/content/box";
import { CALLHELPER_API_PATH } from "@/content/callhelper-api";
import { CALLHELPER_ARTICLES, CALLHELPER_ARTICLES_PATH, articleImages, articlePath } from "@/content/callhelper-articles";
import { CALLHELPER_EXT_PATH } from "@/content/callhelper-extension";
import { CALLHELPER_OFFER_PATH, CALLHELPER_PAGE, CALLHELPER_PAGE_PATH } from "@/content/callhelper-page";
import { CALLHELPER_DPA_PATH } from "@/content/callhelper-dpa";
import { CALLHELPER_PRIVACY_PATH } from "@/content/callhelper-privacy";
import { LEADGEN_PATH } from "@/content/leadgen";
import { CAREERS_PATH } from "@/content/careers";
import { FRIEND_PATH } from "@/content/friend-site";
import { MOCKUP_TERMS_PATH } from "@/content/mockup-terms";
import { LANDING_LOCALES, LANDING_PATH } from "@/content/ai-staff/landing";
import { serviceEnabled } from "@/lib/ai-staff/store";
import { MARKETING_PATH } from "@/content/marketing";
import { articleHref, listArticles } from "@/lib/marketing/articles-store";
import type { RazborItem } from "@/content/razbor/items";
import { listRazbors } from "@/lib/razbor/store";
import { RAZBOR_LOCALES } from "@/lib/razbor/routing";
import { products } from "@/content/products";
import { LANDING_SLUGS } from "@/content/service-landings";
import { services } from "@/content/services";
import { hreflang, locales } from "@/lib/i18n";
import { absoluteUrl } from "@/lib/seo";

/**
 * Карта сайта со ссылками на языковые версии.
 *
 * Каждая запись несёт полный набор альтернатив — Google рекомендует
 * дублировать hreflang и в sitemap, а не только в <head>: так связка языковых
 * версий доходит до индекса даже если робот не дошёл до самой страницы.
 */
/**
 * Карта собирается на сервере при каждом запросе, а не на сборке.
 *
 * Разборы и статьи о маркетинге живут в базе. С 07.10.2026 сайт собирается
 * в GitHub (scripts/vps-deploy.sh забирает готовый образ), а там базы нет:
 * карта, собранная на сборке, выходила без единого разбора и статьи, и
 * `revalidate = 3600` чинил её только через час после выкатки — при
 * нескольких выкатках в день поисковик то и дело получал пустую. 10.10.2026
 * в карте было 2 адреса раздела из 38: 36 разборов не было.
 *
 * Запрос к карте — два коротких чтения из базы, а приходят за ней роботы
 * изредка: нагрузки на сервер это не добавляет.
 */
export const dynamic = "force-dynamic";

function diagramImages(locale: string, slug: string) {
  const diagram = articleDiagram(locale, slug);
  return diagram ? [absoluteUrl(diagram.src)] : undefined;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Разборы теперь живут в базе: ночная смена публикует их без выкатки, и
  // sitemap, собранный из файла, не узнал бы о них до следующего деплоя —
  // то есть ровно та страница, ради которой раздел и существует, осталась
  // бы невидимой для поиска.
  const razbors = (
    await Promise.all(RAZBOR_LOCALES.map((locale) => listRazbors(locale)))
  ).flat();

  // Статьи о маркетинге — тоже из базы, по две в день, и тоже только на
  // русском и узбекском: отдельным списком, как разборы.
  const articles = await listArticles("ru");

  const paths = [
    { path: "", priority: 1, changeFrequency: "weekly" as const },
    { path: "services", priority: 0.9, changeFrequency: "monthly" as const },
    // Маркетинг — на всех языках; под ним статьи, которые выходят каждый
    // день, поэтому и перечитывать страницу стоит чаще остальных.
    { path: MARKETING_PATH, priority: 0.9, changeFrequency: "daily" as const },
    { path: "calculator", priority: 0.9, changeFrequency: "monthly" as const },
    // DevUz Box: промо-страница коробки, на всех языках сайта.
    { path: BOX_PATH, priority: 0.8, changeFrequency: "monthly" as const },
    // Аудитор — вход для холодного трафика: по запросам вида «проверить
    // сайт» приходят те, у кого уже что-то не так, а это готовый разговор.
    { path: "audit", priority: 0.9, changeFrequency: "monthly" as const },
    { path: "products", priority: 0.9, changeFrequency: "monthly" as const },
    { path: "cases", priority: 0.9, changeFrequency: "monthly" as const },
    { path: "about", priority: 0.7, changeFrequency: "monthly" as const },
    { path: "partners", priority: 0.6, changeFrequency: "monthly" as const },
    // Презентации партнёрам: программа, условия агентств, о студии.
    { path: "partners/deck/program", priority: 0.4, changeFrequency: "monthly" as const },
    { path: "partners/deck/agency", priority: 0.4, changeFrequency: "monthly" as const },
    { path: "partners/deck/studio", priority: 0.4, changeFrequency: "monthly" as const },
    { path: "contact", priority: 0.8, changeFrequency: "monthly" as const },
    { path: "privacy", priority: 0.3, changeFrequency: "yearly" as const },
    // Оферта и лицензия индексируются намеренно: покупатель ищет их до
    // покупки, и находить он должен наш документ, а не чужой пересказ.
    { path: "offer", priority: 0.3, changeFrequency: "yearly" as const },
    { path: "licence", priority: 0.3, changeFrequency: "yearly" as const },
    // О приложении DevUz Studio для Google (Home page экрана согласия OAuth).
    { path: "google-app", priority: 0.2, changeFrequency: "yearly" as const },
    // Условия на макеты — тоже: клиент, получивший прототип, должен находить
    // их по названию студии.
    { path: MOCKUP_TERMS_PATH, priority: 0.3, changeFrequency: "yearly" as const },
    { path: FRIEND_PATH, priority: 0.5, changeFrequency: "monthly" as const },
    // «Работа у нас»: анкета для тех, кто хочет работать в студии.
    { path: CAREERS_PATH, priority: 0.4, changeFrequency: "monthly" as const },
    ...services.map((s) => ({
      path: `services/${s.slug}`,
      priority: (LANDING_SLUGS as readonly string[]).includes(s.slug) ? 0.95 : 0.8,
      changeFrequency: "monthly" as const,
    })),
    // Страницы под запросы (content/service-landings), которых нет среди
    // услуг, — вход из поиска по «интернет-магазин», «лендинг» и соседним.
    ...LANDING_SLUGS.filter((slug) => !services.some((s) => s.slug === slug)).map((slug) => ({
      path: `services/${slug}`,
      priority: 0.95,
      changeFrequency: "monthly" as const,
    })),
    ...products.map((p) => ({
      path: `products/${p.slug}`,
      priority: 0.8,
      changeFrequency: "monthly" as const,
    })),
    ...cases.map((c) => ({
      path: `cases/${c.slug}`,
      priority: 0.7,
      changeFrequency: "yearly" as const,
    })),
  ];

  const lastModified = newestDate(razbors);

  /**
   * Разборы идут отдельным списком, а не через общий цикл по языкам.
   *
   * Они существуют на русском и узбекском (разные запросы, а не перевод
   * одного) и с 10.10.2026 — на английском, как только сервер напишет эту
   * версию. Пустить их через общий цикл значит пообещать Google китайскую,
   * украинскую и польскую версии, которых нет, — и получить 404 на каждый
   * разбор.
   */
  const razborEntries: MetadataRoute.Sitemap = [
    // Сам раздел — на языках разборов: русском, узбекском и английском.
    ...RAZBOR_LOCALES.map((locale) => ({
      url: absoluteUrl(`${locale}/razbor`),
      lastModified,
      changeFrequency: "daily" as const,
      priority: 0.9,
      alternates: { languages: razborLanguages() },
    })),
    ...razbors.map((item) => ({
      url: absoluteUrl(`${item.locale}/razbor/${item.slug}`),
      // Разбор описывает состояние сайта на дату снимка и потом не
      // меняется: звать робота перечитывать его каждый день незачем.
      lastModified: new Date(item.publishedAt),
      changeFrequency: "yearly" as const,
      priority: 0.8,
      images: diagramImages(item.locale, item.slug),
      alternates: { languages: razborItemLanguages(item) },
    })),
  ];

  /**
   * Статья живёт по одному адресу на каждом своём языке: ru и uz всегда,
   * en и pl — где они написаны. Связка — только между ними.
   */
  const articleEntries: MetadataRoute.Sitemap = articles.flatMap((article) => {
    const languages: Record<string, string> = {};
    for (const locale of article.locales) {
      languages[hreflang[locale]] = absoluteUrl(articleHref(locale, article.slug));
    }
    languages["x-default"] = absoluteUrl(articleHref("ru", article.slug));
    return article.locales.map((locale) => ({
      url: absoluteUrl(articleHref(locale, article.slug)),
      lastModified: new Date(article.publishedAt),
      images: diagramImages(locale, article.slug),
      changeFrequency: "yearly" as const,
      priority: 0.6,
      alternates: { languages },
    }));
  });

  // Страница ИИ-сотрудников — только на русском и узбекском и только пока
  // сервис включён: выключенный отвечает 404, и в карте ему не место.
  const aiStaff: MetadataRoute.Sitemap = (await serviceEnabled().catch(() => false))
    ? LANDING_LOCALES.map((locale) => ({
        url: absoluteUrl(`${locale}/${LANDING_PATH}`),
        changeFrequency: "monthly" as const,
        priority: 0.7,
        alternates: {
          languages: Object.fromEntries(LANDING_LOCALES.map((l) => [hreflang[l], absoluteUrl(`${l}/${LANDING_PATH}`)])),
        },
      }))
    : [];

  // Лидогенерация — только по-русски (Россия, Беларусь, Казахстан).
  const leadgen: MetadataRoute.Sitemap = [
    { url: absoluteUrl(`ru/${LEADGEN_PATH}`), changeFrequency: "monthly", priority: 0.85 },
    {
      url: absoluteUrl(`ru/${CALLHELPER_PAGE_PATH}`),
      changeFrequency: "monthly",
      priority: 0.85,
      // Снимки «что видит оператор» и «что видит руководитель»: в поиск по картинкам.
      images: [...CALLHELPER_PAGE.shots.op, ...CALLHELPER_PAGE.shots.lead].map((x) => absoluteUrl(`callhelper/how/${x.img}.webp`)),
    },
    { url: absoluteUrl(`ru/${CALLHELPER_OFFER_PATH}`), changeFrequency: "yearly", priority: 0.3 },
    { url: absoluteUrl(`ru/${CALLHELPER_PRIVACY_PATH}`), changeFrequency: "yearly", priority: 0.3 },
    { url: absoluteUrl(`ru/${CALLHELPER_DPA_PATH}`), changeFrequency: "yearly", priority: 0.3 },
    { url: absoluteUrl(`ru/${CALLHELPER_API_PATH}`), changeFrequency: "monthly", priority: 0.5 },
    { url: absoluteUrl(`ru/${CALLHELPER_EXT_PATH}`), changeFrequency: "monthly", priority: 0.5 },
    // Статьи CallHelper: список с обложками и каждая статья со всеми своими
    // картинками (обложка, «было», «стало», снимки экрана).
    {
      url: absoluteUrl(`ru/${CALLHELPER_ARTICLES_PATH}`),
      changeFrequency: "weekly",
      priority: 0.7,
      images: CALLHELPER_ARTICLES.map((a) => absoluteUrl(a.cover.src.slice(1))),
    },
    ...CALLHELPER_ARTICLES.map((a) => ({
      url: absoluteUrl(`ru/${articlePath(a.slug)}`),
      lastModified: new Date(a.updated),
      changeFrequency: "monthly" as const,
      priority: 0.8,
      images: articleImages(a).map((img) => absoluteUrl(img.src.slice(1))),
    })),
  ];

  // Магазин Claudery: витрина и документы, только по-русски. Страницы заказа
  // по личной ссылке в карту не идут.
  const claudery: MetadataRoute.Sitemap = [
    { url: absoluteUrl("claudery"), changeFrequency: "weekly", priority: 0.6 },
    { url: absoluteUrl("claudery/callhelper"), changeFrequency: "monthly", priority: 0.6 },
    { url: absoluteUrl("claudery/seller-ai"), changeFrequency: "monthly", priority: 0.6 },
    { url: absoluteUrl("claudery/offer"), changeFrequency: "yearly", priority: 0.2 },
    { url: absoluteUrl("claudery/terms"), changeFrequency: "yearly", priority: 0.2 },
    { url: absoluteUrl("claudery/privacy"), changeFrequency: "yearly", priority: 0.2 },
  ];

  return [...leadgen, ...claudery, ...aiStaff, ...razborEntries, ...articleEntries, ...paths.flatMap((entry) =>
    locales.map((locale) => {
      const languages: Record<string, string> = {};
      for (const alt of locales) {
        languages[hreflang[alt]] = absoluteUrl(
          entry.path ? `${alt}/${entry.path}` : alt,
        );
      }
      // x-default стоит и в <head>, но в sitemap его не было — а Google
      // сверяет оба источника и неполную связку молча игнорирует. Ведёт на
      // русскую версию: это язык основного потока клиентов из Узбекистана.
      languages["x-default"] = absoluteUrl(entry.path ? `ru/${entry.path}` : "ru");

      return {
        url: absoluteUrl(entry.path ? `${locale}/${entry.path}` : locale),
        changeFrequency: entry.changeFrequency,
        priority: entry.priority,
        alternates: { languages },
      };
    }),
  )];
}

/**
 * Языковые версии одного разбора — только те, что открываются: английской
 * нет, пока сервер её не написал. x-default — русская версия.
 */
function razborItemLanguages(item: RazborItem): Record<string, string> | undefined {
  if (!item.alts.length) return undefined;
  const all = [{ locale: item.locale, slug: item.slug }, ...item.alts];
  const languages: Record<string, string> = {};
  for (const version of all) {
    languages[hreflang[version.locale]] = absoluteUrl(`${version.locale}/razbor/${version.slug}`);
  }
  const ru = all.find((version) => version.locale === "ru");
  if (ru) languages["x-default"] = absoluteUrl(`ru/razbor/${ru.slug}`);
  return languages;
}

/** Языковые альтернативы самого раздела: только те, где он есть. */
function razborLanguages(): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of RAZBOR_LOCALES) {
    languages[hreflang[locale]] = absoluteUrl(`${locale}/razbor`);
  }
  languages["x-default"] = absoluteUrl("ru/razbor");
  return languages;
}

/**
 * Дата раздела разборов — день последнего разбора. Обычным страницам дату не
 * ставим: «сейчас» на каждом запросе карты — неправда, и поисковики перестают
 * верить датам вообще, а у разборов и статей они настоящие (разбор трафика,
 * 13.11.2026).
 */
function newestDate(items: ReadonlyArray<{ publishedAt: string }>): Date | undefined {
  const newest = items.reduce((max, item) => Math.max(max, Date.parse(item.publishedAt) || 0), 0);
  return newest ? new Date(newest) : undefined;
}
