import { agentCopy } from "@/content/agent-copy";
import { BOX_NAME, BOX_PATH, named } from "@/content/box";
import { CALLHELPER_COPY } from "@/content/callhelper";
import { CALLHELPER_API_PATH } from "@/content/callhelper-api";
import { CALLHELPER_AGENT } from "@/content/callhelper-agent";
import { CALLHELPER_ARTICLES, CALLHELPER_ARTICLES_COPY, articleBySlug, articlePath, fillArticle, type ArticleBlock } from "@/content/callhelper-articles";
import { CALLHELPER_EXT_PATH } from "@/content/callhelper-extension";
import { CALLHELPER_CABINET_PATH, CALLHELPER_OFFER_PATH, CALLHELPER_PAGE, CALLHELPER_PAGE_PATH } from "@/content/callhelper-page";
import { CALLHELPER_DPA_PATH } from "@/content/callhelper-dpa";
import { CALLHELPER_PRIVACY_PATH } from "@/content/callhelper-privacy";
import { CAREERS_PATH, careers } from "@/content/careers";
import { caseBySlug, caseDate, casesOnSite, type Case } from "@/content/cases";
import { company, proof } from "@/content/company";
import { getDictionary } from "@/content/dictionaries";
import { homeCopy } from "@/content/home-copy";
import { LEADGEN_COUNTRIES, LEADGEN_PATH, LEADGEN_TARIFFS, rub } from "@/content/leadgen";
import { MARKETING_PATH, channels, marketingCopy } from "@/content/marketing";
import { OFFER_RETURNS_ANCHOR, productTerms } from "@/content/product-terms";
import { productBySlug, products, type Product } from "@/content/products";
import { SELLER_AI_ABOUT, SELLER_AI_ADDONS, SELLER_AI_PLANS } from "@/content/seller-ai-shop";
import { LANDINGS, LANDING_TEXT, landingBySlug, type LandingMeta } from "@/content/service-landings";
import { calcPrice, landingMoney, landingText, weeksRange } from "@/content/service-landings/fill";
import { serviceBySlug, services, type Service } from "@/content/services";
import { QUIET_FROM_HOUR, QUIET_TO_HOUR } from "@/lib/admin/tasks";
import { NICHES } from "@/lib/callhelper/niches";
import { CALLHELPER_SHOP_PATH } from "@/lib/callhelper/billing";
import { CALLHELPER_PACKS, CALLHELPER_TARIFFS, packsText, CALLHELPER_TRIAL, CALLHELPER_WOW } from "@/lib/callhelper/tariffs";
import {
  AGENT_LEAD_PATH,
  AGENT_LOCALES,
  FULL_SEGMENT,
  agentHtmlHref,
  agentMdHref,
} from "@/lib/agent/paths";
import { CLAUDERY_ABOUT } from "@/lib/claudery/scenario";
import { localeLabel, t, tList, type Locale } from "@/lib/i18n";
import { fromPrice } from "@/lib/calculator";
import { priceText } from "@/lib/marketing/estimate";
import { SELLER_AI_SHOP_PATH, SELLER_AI_URL } from "@/lib/seller-ai/shop";
import { absoluteUrl } from "@/lib/seo";

/**
 * Страницы сайта простым текстом — для ИИ-агентов (lib/agent/paths.ts).
 *
 * Тексты, цены и сроки — из тех же мест, что у страницы для людей:
 * content/service-landings (и калькулятор через `calcPrice`), content/services,
 * content/cases, словарь сайта, `company` и `proof`. Своих чисел и обещаний
 * здесь нет: двойник не должен расходиться со страницей.
 */

export type AgentDoc = { title: string; body: string };

const abs = (path: string) => absoluteUrl(path.replace(/^\//, ""));
const mdUrl = (locale: Locale, segments: readonly string[] = []) => abs(agentMdHref(locale, segments));
const htmlUrl = (locale: Locale, segments: readonly string[] = []) => abs(agentHtmlHref(locale, segments));

/** Текст в ячейку таблицы и в строку списка: без переносов и вертикальной черты. */
function cell(text: string): string {
  return text.replace(/\s*\n+\s*/g, " ").replace(/\|/g, "/").trim();
}

function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  const line = (cells: readonly string[]) => `| ${cells.map(cell).join(" | ")} |`;
  return [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n");
}

function join(parts: readonly (string | null | undefined | false)[]): string {
  return parts.filter(Boolean).join("\n\n");
}

/** Все адреса услуг: страницы под запросы и остальные направления, без повторов. */
export function agentServiceSlugs(): string[] {
  return [...new Set([...LANDINGS.map((l) => l.slug as string), ...services.map((s) => s.slug)])];
}

function otherServices(): Service[] {
  return services.filter((s) => !landingBySlug(s.slug));
}

function servicePrice(service: Service, locale: Locale): string {
  const dict = getDictionary(locale);
  return `${fromPrice(`$${service.priceFromUsd.toLocaleString("en-US")}`, locale)}, ${service.weeksFrom}–${service.weeksTo} ${dict.services.weeks}`;
}

function landingPrice(meta: LandingMeta, locale: Locale): string {
  const ui = LANDING_TEXT[locale].ui;
  const price = calcPrice(meta.calc);
  const money = landingMoney(price.uzs, locale);
  return `${fromPrice(money.main, locale)}${money.sub ? ` (≈ ${money.sub})` : ""}, ${ui.weeks.toLowerCase()} ${weeksRange(price)} ${ui.weeksUnit}`;
}

function contactsBlock(locale: Locale): string {
  const copy = agentCopy[locale];
  const phones = company.phones.map((phone) => {
    const who = "person" in phone ? `, ${t(phone.person, locale)}` : "";
    return `- ${phone.display} (${t(phone.country, locale)}${who})${phone.whatsapp ? ", WhatsApp" : ""}`;
  });
  return join([
    `## ${copy.contacts}`,
    [
      `- ${copy.telegramBot}: ${company.telegramUrl}`,
      ...phones,
      `- ${copy.address}: ${t(company.address.street, locale)}, ${t(company.address.city, locale)}, ${t(company.address.countryName, locale)}`,
      `- ${htmlUrl(locale, ["contact"])}`,
    ].join("\n"),
  ]);
}

function orderBlock(locale: Locale): string {
  const copy = agentCopy[locale];
  const ui = LANDING_TEXT[locale].ui;
  const dict = getDictionary(locale);
  return join([
    `## ${copy.order}`,
    [
      `1. ${ui.mockupTitle}: ${htmlUrl(locale)}#maket`,
      `2. ${copy.orderWrite}: ${company.telegramUrl}`,
      `3. ${dict.contact.phonesTitle}: ${company.phones.map((p) => p.display).join(", ")}`,
    ].join("\n"),
  ]);
}

/** Как агенту оставить заявку за клиента — одним блоком на каждой странице. */
export function agentLeadBlock(locale: Locale): string {
  const copy = agentCopy[locale];
  const values: Record<string, string> = {
    endpoint: abs(AGENT_LEAD_PATH),
    locales: AGENT_LOCALES.join(", "),
    from: String(QUIET_FROM_HOUR),
    to: String(QUIET_TO_HOUR).padStart(2, "0"),
    bot: company.telegramUrl,
  };
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);
  return join([`## ${copy.agentTitle}`, copy.agentSteps.map((step, i) => `${i + 1}. ${fill(step)}`).join("\n")]);
}

function footer(locale: Locale): string {
  return join([orderBlock(locale), contactsBlock(locale), agentLeadBlock(locale)]);
}

function note(locale: Locale, segments: readonly string[]): string {
  return `> ${agentCopy[locale].note.replace("{url}", htmlUrl(locale, segments))}`;
}

function caseLine(item: Case, locale: Locale): string {
  return `- [${item.name}](${mdUrl(locale, ["cases", item.slug])}): ${cell(t(item.category, locale))}. ${cell(t(item.summary, locale))}`;
}

function servicesList(locale: Locale): string {
  const copy = agentCopy[locale];
  const landings = LANDINGS.map((meta) => {
    const text = landingText(meta, locale);
    return `- [${text.title}](${mdUrl(locale, ["services", meta.slug])}): ${landingPrice(meta, locale)}`;
  });
  const rest = otherServices().map(
    (s) => `- [${t(s.title, locale)}](${mdUrl(locale, ["services", s.slug])}): ${servicePrice(s, locale)}. ${cell(t(s.tagline, locale))}`,
  );
  return join([`## ${copy.services}`, landings.join("\n"), rest.length ? `### ${copy.otherServices}` : null, rest.join("\n")]);
}

function factsLine(locale: Locale): string {
  const facts = LANDING_TEXT[locale].ui.facts;
  return [
    `- ${proof.staff} ${facts.staff}`,
    `- ${proof.projects}+ ${facts.projects}`,
    `- ${proof.countries} ${facts.countries}`,
  ].join("\n");
}

/**
 * «Продукты студии»: те же продукты, что на главной для людей. Новый продукт
 * или страница на сайте — строкой здесь (правило владельца, 25.11.2026: «Не
 * забудь добавлять каждую новую страницу или продукт в версию для Ии
 * агентов»). У готовых продуктов ссылка на текстовый двойник, у остальных —
 * простой адрес страницы для людей: двойника у неё нет. Лидогенерация,
 * CallHelper, Seller AI и Claudery — только на русском, как на сайте: по-английски
 * они названы строками (это же видит /llms.txt), другим языкам — ссылка на
 * русскую версию. Цены подписок Seller AI и Claudery живут не в репозитории,
 * поэтому здесь их нет: они на странице.
 */
export function productsBlock(locale: Locale): string {
  const boxDict = getDictionary(locale).box;
  const box = boxDict.hero;
  const lines = [`- ${BOX_NAME}: ${named(box.tagline)} ${named(box.badge)}. ${named(boxDict.os.summary)} ${htmlUrl(locale, [BOX_PATH])}`];
  if (locale === "ru") {
    const test = LEADGEN_TARIFFS[0];
    lines.push(
      `- Лидогенерация со звонком (${htmlUrl("ru", [LEADGEN_PATH])}): находим клиентов и прозваниваем каждого, вы получаете запись разговора или звонок сразу на своего менеджера. ${LEADGEN_COUNTRIES.join(", ")}, по договору. Тестовый прогон ${rub(test.price ?? 0)}: ${test.leads?.[0]}-${test.leads?.[1]} лидов за ${test.term}.`,
    );
    const tariffs = CALLHELPER_TARIFFS.map((x) => `«${x.name}» ${rub(x.rub)} ${CALLHELPER_COPY.per}, ${x.minutes.toLocaleString("ru-RU").replace(/\s/g, " ")} ${CALLHELPER_COPY.minutes}`).join("; ") +
      `; «${CALLHELPER_WOW.name}» ${rub(CALLHELPER_WOW.rub)} ${CALLHELPER_COPY.per}, ${CALLHELPER_WOW.minutes.toLocaleString("ru-RU").replace(/\s/g, " ")} ${CALLHELPER_COPY.minutes}, подсказки с опытом операторов ниши, подключается через поддержку после ${CALLHELPER_WOW.afterMinutes.toLocaleString("ru-RU").replace(/\s/g, " ")} минут разговоров компании`;
    lines.push(
      `- ${CALLHELPER_COPY.title.replace("\u2011", "-")} (${absoluteUrl(`ru/${CALLHELPER_PAGE_PATH}`)}): ${CALLHELPER_COPY.lead.charAt(0).toLowerCase()}${CALLHELPER_COPY.lead.slice(1)} Кому: ${CALLHELPER_COPY.who.join(", ").toLowerCase()}. Тарифы: ${tariffs}; сверх пакета ничего не начисляется; минуты кончились: докупается пакет до конца месяца (${packsText()}); пробный период ${CALLHELPER_TRIAL.days} дня и ${CALLHELPER_TRIAL.minutes} минут на компанию. ${CALLHELPER_COPY.where} ${CALLHELPER_PAGE.where.scriptOnly} ${CALLHELPER_COPY.privacy} Готовые сценарии звонка для ${NICHES.length} ниш (${NICHES.map((n) => n.name.toLowerCase()).join("; ")}) и три режима подсказок: «Наш скрипт» (готовый сценарий ниши), «Автоматический» (сценарий колл-центра, пробелы из ниши), «Ручной» (только сценарий колл-центра). ${CALLHELPER_COPY.open}: ${CALLHELPER_PAGE.signup.lead} Для сервисов набора, телефонии и CRM есть API: ${absoluteUrl(`ru/${CALLHELPER_API_PATH}`)}. Оператору суфлёр ставится расширением для Chrome: ${absoluteUrl(`ru/${CALLHELPER_EXT_PATH}`)}. Страница продукта с регистрацией, пробным периодом и покупкой тарифа: ${absoluteUrl(`ru/${CALLHELPER_PAGE_PATH}`)}; личный кабинет руководителя (статистика звонков, ошибки операторов, минуты, оплата; вход по номеру телефона или почте и паролю, заводится при регистрации или после покупки): ${absoluteUrl(`ru/${CALLHELPER_CABINET_PATH}`)}; оферта и условия обработки данных: ${absoluteUrl(`ru/${CALLHELPER_OFFER_PATH}`)}; политика конфиденциальности сервиса и расширения: ${absoluteUrl(`ru/${CALLHELPER_PRIVACY_PATH}`)}; договор поручения на обработку персональных данных для подписи: ${absoluteUrl(`ru/${CALLHELPER_DPA_PATH}`)}. Статьи: ${CALLHELPER_ARTICLES.map((a) => `«${a.h1}» ${absoluteUrl(`ru/${articlePath(a.slug)}`)}`).join("; ")}`,
    );
    lines.push(
      `- Seller AI (${abs(SELLER_AI_SHOP_PATH)}): ${SELLER_AI_ABOUT} ${SELLER_AI_PLANS.map((p) => `${p.name} (${p.note.charAt(0).toLowerCase()}${p.note.slice(1)})`).join("; ")}. Дополнения: ${SELLER_AI_ADDONS.map((a) => a.name).join(", ")}. Цены на странице. Сам сервис: ${SELLER_AI_URL}`,
      `- Claudery (${abs("/claudery")}): ${CLAUDERY_ABOUT} Список и цены на странице.`,
    );
  } else {
    if (locale === "en") lines.push(...ruProductsInEnglish());
    lines.push(`- ${agentCopy[locale].ruProducts}: ${mdUrl("ru")}`);
  }
  const check = homeCopy[locale].products.audit;
  const marketing = marketingCopy[locale];
  lines.push(
    `- ${check.title}: ${check.text} ${check.free}${check.tail}. ${htmlUrl(locale, ["audit"])}`,
    `- ${marketing.kicker} (${marketing.monthlyCol.toLowerCase()}): ${channels.map((c) => `${t(c.title, locale)} ${priceText(c.monthly, locale)}${c.ads ? ` ${marketing.plusCommission}` : ""}`).join("; ")}. ${htmlUrl(locale, [MARKETING_PATH])}`,
  );
  return join([
    `## ${homeCopy[locale].products.title}`,
    lines.join("\n"),
    `### [${getDictionary(locale).products.title}](${mdUrl(locale, ["products"])})`,
    products.map((p) => productLine(p, locale)).join("\n"),
  ]);
}

/** Продукты, у которых страница только по-русски, — для английского указателя. */
function ruProductsInEnglish(): string[] {
  const test = LEADGEN_TARIFFS[0];
  const en = (n: number) => n.toLocaleString("en-US");
  return [
    `- Lead generation by phone (page in Russian): we find potential customers, call each of them and hand over the call recording or transfer the live call to your manager. Russia, Belarus and Kazakhstan, by contract. Test run ${en(test.price ?? 0)} RUB: ${test.leads?.[0]}-${test.leads?.[1]} qualified leads in ${parseInt(test.term, 10)} weeks. ${htmlUrl("ru", [LEADGEN_PATH])}`,
    `- DevUz CallHelper (in Russian): real-time AI prompter for call center agents, a Chrome extension. ${htmlUrl("ru", [CALLHELPER_PAGE_PATH])}`,
    `- Seller AI subscription (in Russian): AI employees for Wildberries and Ozon sellers. Monthly plans ${SELLER_AI_PLANS.map((p) => p.name).join(", ")}; paid in rubles via SBP, current prices are on the page. ${abs(SELLER_AI_SHOP_PATH)}`,
    `- Claudery (in Russian): a shop of AI service subscriptions paid in rubles via SBP; access is delivered in Telegram, current list and prices are on the page. ${abs("/claudery")}`,
  ];
}

function productMoney(p: Product, locale: Locale): string {
  const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
  return p.priceToUsd ? `${usd(p.priceUsd)}–${usd(p.priceToUsd)}` : fromPrice(usd(p.priceUsd), locale);
}

function productLine(p: Product, locale: Locale): string {
  return `- [${t(p.title, locale)}](${mdUrl(locale, ["products", p.slug])}): ${productMoney(p, locale)}. ${cell(t(p.tagline, locale))}`;
}

function productsDoc(locale: Locale): AgentDoc {
  const d = getDictionary(locale).products;
  return {
    title: d.title,
    body: join([`# ${d.title}`, note(locale, ["products"]), d.lead, products.map((p) => productLine(p, locale)).join("\n"), d.note, footer(locale)]),
  };
}

/** Готовый продукт: тот же порядок и те же слова, что на странице для людей. */
function productDoc(p: Product, locale: Locale): AgentDoc {
  const d = getDictionary(locale).products;
  const terms = productTerms[locale];
  const list = (items: readonly string[]) => items.map((x) => `- ${cell(x)}`).join("\n");
  const title = t(p.title, locale);
  return {
    title,
    body: join([
      `# ${title}`,
      note(locale, ["products", p.slug]),
      t(p.tagline, locale),
      `- ${d.price}: ${productMoney(p, locale)}`,
      t(p.description, locale),
      t(p.savings, locale),
      p.shots?.length ? `## ${d.looks}` : null,
      p.shots?.map((x) => `![${cell(t(x.caption, locale))}](${abs(x.src)})`).join("\n"),
      `## ${d.included}`,
      p.blocks.map((b) => `### ${t(b.title, locale)}\n\n${list(tList(b.items, locale))}`).join("\n\n"),
      `## ${d.tech}`,
      p.tech.join(", "),
      p.monetization && `## ${d.monetization}\n\n${list(tList(p.monetization, locale))}`,
      p.rebuild && `## ${d.rebuild}\n\n${list(tList(p.rebuild, locale))}`,
      `## ${d.readiness}`,
      t(p.readiness, locale),
      `## ${d.buyerProvides}`,
      list(tList(p.buyerProvides, locale)),
      `## ${terms.title}`,
      `${terms.deliveryTitle}: ${terms.delivery}`,
      `${terms.returnsTitle}:\n${list(terms.returns)}`,
      `${terms.link}: ${htmlUrl(locale, ["offer"])}#${OFFER_RETURNS_ANCHOR}`,
      d.note,
      footer(locale),
    ]),
  };
}

function homeDoc(locale: Locale): AgentDoc {
  const copy = agentCopy[locale];
  const dict = getDictionary(locale);
  const ui = LANDING_TEXT[locale].ui;
  const title = `${company.name}: ${t(company.tagline, locale)}`;
  const others = AGENT_LOCALES.filter((l) => l !== locale).map((l) => `- [${localeLabel[l]}](${mdUrl(l)})`);
  return {
    title,
    body: join([
      `# ${title}`,
      note(locale, []),
      t(company.description, locale),
      factsLine(locale),
      servicesList(locale),
      productsBlock(locale),
      `## ${ui.mockupTitle}`,
      `${ui.mockupText}\n\n${htmlUrl(locale)}#maket`,
      `## ${ui.casesTitle}`,
      casesOnSite.slice(0, 12).map((item) => caseLine(item, locale)).join("\n"),
      `[${ui.casesAll}](${mdUrl(locale, ["cases"])})`,
      `## ${dict.faq.title}`,
      dict.faq.items.map((item) => `### ${item.q}\n\n${item.a}`).join("\n\n"),
      `## ${copy.pages}`,
      [
        `- ${mdUrl(locale, ["services"])}`,
        `- ${mdUrl(locale, ["products"])}`,
        `- ${mdUrl(locale, ["cases"])}`,
        `- ${mdUrl(locale, ["contact"])}`,
        `- ${copy.fullFile}: ${mdUrl(locale, [FULL_SEGMENT])}`,
        `- ${copy.articles}: ${htmlUrl(locale, [MARKETING_PATH])}, ${htmlUrl(locale, ["razbor"])}`,
      ].join("\n"),
      `## ${copy.languages}`,
      others.join("\n"),
      footer(locale),
    ]),
  };
}

function servicesDoc(locale: Locale): AgentDoc {
  const dict = getDictionary(locale);
  const title = dict.services.title;
  return {
    title,
    body: join([`# ${title}`, note(locale, ["services"]), dict.services.description, servicesList(locale), footer(locale)]),
  };
}

function landingDoc(meta: LandingMeta, locale: Locale): AgentDoc {
  const ui = LANDING_TEXT[locale].ui;
  const text = landingText(meta, locale);
  const priceOf = (calc: string) => {
    const p = calcPrice(calc);
    const money = landingMoney(p.uzs, locale);
    return { money: `${fromPrice(money.main, locale)}${money.sub ? ` (≈ ${money.sub})` : ""}`, weeks: `${weeksRange(p)} ${ui.weeksUnit}` };
  };
  const head = priceOf(meta.calc);
  const caseItems = meta.cases.map(caseBySlug).filter((c): c is Case => c !== undefined);
  const related = meta.related
    .map((slug) => landingBySlug(slug))
    .filter((m): m is LandingMeta => m !== undefined)
    .map((m) => `- [${landingText(m, locale).title}](${mdUrl(locale, ["services", m.slug])})`);

  return {
    title: text.h1,
    body: join([
      `# ${text.h1}`,
      note(locale, ["services", meta.slug]),
      text.lead,
      `- ${ui.from}: ${head.money}\n- ${ui.weeks}: ${head.weeks}`,
      factsLine(locale),
      `## ${ui.kindsTitle}`,
      text.kinds
        .map((kind, i) => {
          const p = priceOf(meta.kinds[i]?.calc ?? meta.calc);
          return `### ${kind.title}\n\n${kind.text}\n\n- ${ui.colPrice}: ${p.money}\n- ${ui.colTerm}: ${p.weeks}`;
        })
        .join("\n\n"),
      `## ${ui.includedTitle}`,
      text.included.map((line) => `- ${cell(line)}`).join("\n"),
      `## ${ui.stepsTitle}`,
      text.steps.map((step, i) => `${i + 1}. ${step.title} (${step.days}). ${cell(step.text)}`).join("\n"),
      `## ${ui.pricesTitle}`,
      table(
        [ui.colType, ui.colPrice, ui.colTerm],
        text.kinds.map((kind, i) => {
          const p = priceOf(meta.kinds[i]?.calc ?? meta.calc);
          return [kind.title, p.money, p.weeks];
        }),
      ),
      ui.pricesNote,
      `## ${ui.localTitle}`,
      text.local.map((item) => `### ${item.title}\n\n${item.text}`).join("\n\n"),
      `## ${ui.compareTitle}`,
      table(
        ui.compareCols.map((col, i) => (i === 0 && !col ? " " : col)),
        ui.compareRows,
      ),
      caseItems.length ? `## ${ui.casesTitle}` : null,
      caseItems.map((item) => caseLine(item, locale)).join("\n"),
      `## ${ui.faqTitle}`,
      text.faq.map((item) => `### ${item.q}\n\n${item.a}`).join("\n\n"),
      `## ${ui.mockupTitle}`,
      `${ui.mockupText}\n\n${htmlUrl(locale)}#maket`,
      `## ${ui.officeTitle}`,
      ui.officeText,
      related.length ? `## ${ui.relatedTitle}` : null,
      related.join("\n"),
      footer(locale),
    ]),
  };
}

function serviceDoc(service: Service, locale: Locale): AgentDoc {
  const dict = getDictionary(locale);
  const title = t(service.title, locale);
  const factors = service.priceFactors ? tList(service.priceFactors, locale) : [];
  return {
    title,
    body: join([
      `# ${title}`,
      note(locale, ["services", service.slug]),
      t(service.tagline, locale),
      t(service.description, locale),
      `- ${servicePrice(service, locale)}`,
      `## ${dict.services.included}`,
      tList(service.bullets, locale)
        .map((line) => `- ${cell(line)}`)
        .join("\n"),
      factors.length ? `## ${dict.services.priceFactors}` : null,
      factors.map((line) => `- ${cell(line)}`).join("\n"),
      `## ${dict.services.stack}`,
      service.tech.join(", "),
      footer(locale),
    ]),
  };
}

function casesDoc(locale: Locale): AgentDoc {
  const ui = LANDING_TEXT[locale].ui;
  const dict = getDictionary(locale);
  const title = dict.cases.title.replace("{n}", String(proof.projects));
  return {
    title,
    body: join([
      `# ${title}`,
      note(locale, ["cases"]),
      dict.cases.description,
      `## ${ui.casesTitle}`,
      casesOnSite.map((item) => caseLine(item, locale)).join("\n"),
      footer(locale),
    ]),
  };
}

function caseDoc(item: Case, locale: Locale): AgentDoc {
  const copy = agentCopy[locale];
  const dict = getDictionary(locale);
  const title = `${item.name}: ${t(item.category, locale)}`;
  return {
    title,
    body: join([
      `# ${title}`,
      note(locale, ["cases", item.slug]),
      t(item.summary, locale),
      [
        `- ${dict.cases.date}: ${caseDate(item, locale)}`,
        item.url ? `- ${dict.cases.liveSite}: ${item.url}` : null,
        item.tech.length ? `- ${dict.cases.tech}: ${item.tech.join(", ")}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
      `## ${dict.cases.challenge}`,
      t(item.description, locale),
      item.metrics.length ? `## ${copy.result}` : null,
      item.metrics.map((metric) => `- ${metric.value}: ${cell(t(metric.label, locale))}`).join("\n"),
      `## ${dict.cases.sameTitle}`,
      dict.cases.sameText,
      footer(locale),
    ]),
  };
}

function contactDoc(locale: Locale): AgentDoc {
  const copy = agentCopy[locale];
  return {
    title: `${company.name}: ${copy.contacts}`,
    body: join([`# ${company.name}: ${copy.contacts}`, note(locale, ["contact"]), t(company.description, locale), footer(locale)]),
  };
}

/**
 * «Работа у нас»: тот же текст, что на странице. Анкету агент за человека не
 * шлёт (нужно его согласие на обработку данных) — только ссылка на неё.
 */
function careersDoc(locale: Locale): AgentDoc {
  const copy = careers[locale];
  return {
    title: copy.seoTitle,
    body: join([
      `# ${copy.title}`,
      note(locale, [CAREERS_PATH]),
      copy.lead,
      `## ${copy.areasTitle}`,
      copy.areas.map((area) => `- ${area.title}: ${area.text}`).join("\n"),
      copy.note,
      `## ${copy.stepsTitle}`,
      copy.steps.map((step, i) => `${i + 1}. ${step}`).join("\n"),
      `## ${copy.form.title}`,
      `- ${htmlUrl(locale, [CAREERS_PATH])}\n- ${company.telegramUrl}`,
    ]),
  };
}

/* ── DevUz CallHelper: страница продукта и статьи (только по-русски) ───── */

const num = (n: number) => n.toLocaleString("ru-RU").replace(/\s/g, " ");
const chUrl = (path: string) => abs(`/ru/${path}`);
/** Ссылки статьи «[текст](/ru/…)» — полным адресом: двойник читают вне сайта. */
const absLinks = (text: string) => text.replace(/\]\((\/[^)\s]*)\)/g, (_, path: string) => `](${abs(path)})`);

function callhelperTariffs(): string {
  return [
    ...CALLHELPER_TARIFFS.map((x) => `- «${x.name}»: ${num(x.rub)} ₽ ${CALLHELPER_COPY.per}, ${num(x.minutes)} ${CALLHELPER_COPY.minutes}`),
    `- «${CALLHELPER_WOW.name}» (${CALLHELPER_PAGE.tariffs.wowBadge.toLowerCase()}): ${num(CALLHELPER_WOW.rub)} ₽ ${CALLHELPER_COPY.per}, ${num(CALLHELPER_WOW.minutes)} ${CALLHELPER_COPY.minutes}. ${CALLHELPER_PAGE.tariffs.wowNote(num(CALLHELPER_WOW.afterMinutes))}`,
    `- Сверх пакета ничего не начисляется: минуты кончились, подсказки встают до покупки пакета до конца месяца (${packsText()})`,
    `- ${CALLHELPER_PAGE.tariffs.trial}: ${CALLHELPER_TRIAL.days} дня и ${CALLHELPER_TRIAL.minutes} минут на компанию. ${CALLHELPER_PAGE.tariffs.trialNote}`,
  ].join("\n");
}

function callhelperDoc(): AgentDoc {
  const P = CALLHELPER_PAGE;
  return {
    title: P.metaTitle,
    body: join([
      `# ${P.h1}`,
      note("ru", [CALLHELPER_PAGE_PATH]),
      `${P.sub}. ${CALLHELPER_COPY.lead}`,
      `${CALLHELPER_COPY.open}. ${P.signup.lead} ${absoluteUrl(`ru/${CALLHELPER_PAGE_PATH}`)}#start`,
      `## Кому подходит`,
      CALLHELPER_COPY.who.map((w) => `- ${w}`).join("\n"),
      `## ${P.how.title}`,
      P.how.items.map((x, i) => `${i + 1}. ${x.t}. ${x.d}`).join("\n"),
      `## ${P.fits.title}`,
      `${P.fits.lead} ${P.fits.shift}`,
      `## ${P.rules.title}`,
      [...P.rules.items.map((x) => `- ${x}`), "", P.rules.note].join("\n"),
      `## ${P.niches.title}`,
      [P.niches.lead, NICHES.map((n) => `- ${n.name}`).join("\n"), `${P.niches.modesTitle}:`, P.niches.modes.map((m) => `- ${m.t}. ${m.d}`).join("\n")].join("\n\n"),
      `## ${P.tariffs.title}`,
      callhelperTariffs(),
      `## ${P.where.title}`,
      `${P.where.text}\n\n${P.where.scriptOnly}`,
      `## ${P.data.title}`,
      P.data.items.map((x) => `- ${x}`).join("\n"),
      `## ${P.faq.title}`,
      P.faq.items.map((f) => `### ${f.q}\n${f.a}`).join("\n\n"),
      `## ${CALLHELPER_ARTICLES_COPY.title}`,
      CALLHELPER_ARTICLES.map((a) => `- [${a.h1}](${abs(agentMdHref("ru", [CALLHELPER_PAGE_PATH, "articles", a.slug]))}): ${a.description}`).join("\n"),
      `## Страницы`,
      [
        `- Страница продукта: ${chUrl(CALLHELPER_PAGE_PATH)}`,
        `- Купить тариф: ${abs(CALLHELPER_SHOP_PATH)}`,
        `- Установка расширения для Chrome: ${chUrl(CALLHELPER_EXT_PATH)}`,
        `- Описание API: ${chUrl(CALLHELPER_API_PATH)}`,
        `- Личный кабинет руководителя: ${chUrl(CALLHELPER_CABINET_PATH)}`,
        `- Оферта: ${chUrl(CALLHELPER_OFFER_PATH)}`,
        `- Политика конфиденциальности: ${chUrl(CALLHELPER_PRIVACY_PATH)}`,
        `- Договор поручения на обработку данных (для подписи): ${chUrl(CALLHELPER_DPA_PATH)}`,
        `- Telegram: ${company.telegramUrl}`,
      ].join("\n"),
    ]),
  };
}

function callhelperArticlesDoc(): AgentDoc {
  const T = CALLHELPER_ARTICLES_COPY;
  return {
    title: T.metaTitle,
    body: join([
      `# ${T.h1}`,
      note("ru", [CALLHELPER_PAGE_PATH, "articles"]),
      T.lead,
      CALLHELPER_ARTICLES.map((a) => `- [${a.h1}](${abs(agentMdHref("ru", [CALLHELPER_PAGE_PATH, "articles", a.slug]))}): ${a.description}`).join("\n"),
      `Продукт: ${abs(agentMdHref("ru", [CALLHELPER_PAGE_PATH]))}`,
    ]),
  };
}

function articleBlockMd(block: ArticleBlock, labels: { before: string; after: string }): string {
  switch (block.kind) {
    case "h2":
      return `## ${block.text}`;
    case "p":
      return absLinks(block.text);
    case "list":
      return block.items.map((x) => `- ${absLinks(x)}`).join("\n");
    case "steps":
      return block.items.map((x, i) => `${i + 1}. **${x.t}.** ${absLinks(x.d)}`).join("\n");
    case "compare":
      return [block.before, block.after]
        .map((side, i) => [`**${i ? labels.after : labels.before}: ${side.title}**`, ...side.points.map((x) => `- ${x}`), `![${side.alt}](${abs(side.img)})`].join("\n"))
        .join("\n\n");
    case "shot":
      return `![${block.alt}](${abs(block.img)})\n${block.caption}`;
    case "table":
      return table(block.head.map((h) => h || " "), block.rows.map((row) => row.map(absLinks)));
    case "say":
      return block.lines.map((l) => `> ${l.who === "client" ? block.client : block.operator}: ${l.text}`).join("\n");
  }
}

function callhelperArticleDoc(slug: string): AgentDoc | null {
  const found = articleBySlug(slug);
  if (!found) return null;
  const a = fillArticle(found);
  const T = CALLHELPER_ARTICLES_COPY;
  return {
    title: a.title,
    body: join([
      `# ${a.h1}`,
      note("ru", [CALLHELPER_PAGE_PATH, "articles", a.slug]),
      absLinks(a.lead),
      `![${a.cover.alt}](${abs(a.cover.src)})`,
      ...a.blocks.map((b) => articleBlockMd(b, { before: T.before, after: T.after })),
      `## ${T.faq}`,
      a.faq.map((f) => `### ${f.q}\n${absLinks(f.a)}`).join("\n\n"),
      `${a.ctaLead} ${chUrl(CALLHELPER_PAGE_PATH)}`,
    ]),
  };
}

/** Двойники CallHelper: есть только у русской версии. */
export function callhelperSegments(): string[][] {
  return [[CALLHELPER_PAGE_PATH], [CALLHELPER_PAGE_PATH, "articles"], ...CALLHELPER_ARTICLES.map((a) => [CALLHELPER_PAGE_PATH, "articles", a.slug])];
}

/** Раздел CallHelper в /llms.txt: по-английски, те же факты, что на странице продукта. */
export function callhelperLlms(): string {
  const A = CALLHELPER_AGENT;
  const [start, work] = CALLHELPER_TARIFFS;
  const en = (n: number) => n.toLocaleString("en-US");
  const md = (segments: string[]) => abs(agentMdHref("ru", segments));
  return join([
    `## ${A.title}`,
    `> ${A.summary}`,
    `### ${A.whatTitle}`,
    A.what.map((x) => `- ${x}`).join("\n"),
    `### ${A.fitTitle}`,
    A.fit.map((x) => `- ${x}`).join("\n"),
    `### ${A.notFitTitle}`,
    A.notFit.map((x) => `- ${x}`).join("\n"),
    `### ${A.whereTitle}`,
    A.where,
    `### ${A.vsTitle}`,
    A.vs,
    `### ${A.setupTitle}`,
    `${A.setup} ${A.scripts(NICHES.length)}`,
    `### ${A.pricingTitle}`,
    [
      `- ${A.pricing(en(start.rub), en(start.minutes), en(work.rub), en(work.minutes), CALLHELPER_PACKS.map((p) => `${en(p.minutes)} min for ${en(p.rub)} RUB`).join(", "))}`,
      `- ${A.trial(String(CALLHELPER_TRIAL.days), String(CALLHELPER_TRIAL.minutes))}`,
      `- ${A.payment}`,
      `- ${A.signup}`,
    ].join("\n"),
    `### ${A.dataTitle}`,
    A.data,
    `### ${A.linksTitle}`,
    [
      `- [${A.links.product}](${md([CALLHELPER_PAGE_PATH])})`,
      `- [${A.links.articles}](${md([CALLHELPER_PAGE_PATH, "articles"])})`,
      ...CALLHELPER_ARTICLES.map((a) => `- [${a.h1}](${md([CALLHELPER_PAGE_PATH, "articles", a.slug])})`),
      `- ${A.links.api}: ${chUrl(CALLHELPER_API_PATH)}`,
      `- ${A.links.extension}: ${chUrl(CALLHELPER_EXT_PATH)}`,
      `- ${A.links.shop}: ${abs(CALLHELPER_SHOP_PATH)}`,
      `- ${A.links.offer}: ${chUrl(CALLHELPER_OFFER_PATH)}`,
      `- ${A.links.privacy}: ${chUrl(CALLHELPER_PRIVACY_PATH)}`,
      `- ${A.links.dpa}: ${chUrl(CALLHELPER_DPA_PATH)}`,
    ].join("\n"),
  ]);
}

/** Все двойники языка по порядку: главная, услуги, готовые продукты, кейсы, контакты, работа. */
export function agentSegments(): string[][] {
  return [
    [],
    ["services"],
    ...agentServiceSlugs().map((slug) => ["services", slug]),
    ["products"],
    ...products.map((p) => ["products", p.slug]),
    ["cases"],
    ...casesOnSite.map((item) => ["cases", item.slug]),
    ["contact"],
    [CAREERS_PATH],
  ];
}

/** Срезает общий хвост (заказ, контакты, заявка агента): в общем файле он один. */
function withoutFooter(body: string, locale: Locale): string {
  const tail = footer(locale);
  return body.endsWith(tail) ? body.slice(0, -tail.length).trimEnd() : body;
}

function fullDoc(locale: Locale): AgentDoc {
  const copy = agentCopy[locale];
  const parts = [...agentSegments(), ...(locale === "ru" ? callhelperSegments() : [])]
    .map((segments) => pageDoc(locale, segments))
    .filter((doc): doc is AgentDoc => doc !== null)
    .map((doc) => withoutFooter(doc.body, locale));
  // Английский файл (/llms-full.txt) страниц CallHelper не несёт: продукт
  // русский. Вместо них тот же раздел, что в /llms.txt.
  if (locale === "en") parts.push(callhelperLlms());
  return {
    title: `${company.name}: ${copy.fullFile}`,
    body: [...parts, footer(locale)].join("\n\n---\n\n"),
  };
}

function pageDoc(locale: Locale, segments: readonly string[]): AgentDoc | null {
  const [head, slug] = segments;
  if (head === undefined) return homeDoc(locale);
  if (head === CALLHELPER_PAGE_PATH) {
    // Продукт только по-русски: другим языкам двойника нет.
    if (locale !== "ru") return null;
    if (slug === undefined) return callhelperDoc();
    if (slug !== "articles") return null;
    return segments[2] === undefined ? callhelperArticlesDoc() : callhelperArticleDoc(segments[2]);
  }
  if (head === "contact" && slug === undefined) return contactDoc(locale);
  if (head === CAREERS_PATH && slug === undefined) return careersDoc(locale);
  if (head === "services") {
    if (slug === undefined) return servicesDoc(locale);
    const landing = landingBySlug(slug);
    if (landing) return landingDoc(landing, locale);
    const service = serviceBySlug(slug);
    return service ? serviceDoc(service, locale) : null;
  }
  if (head === "products") {
    if (slug === undefined) return productsDoc(locale);
    const product = productBySlug(slug);
    return product ? productDoc(product, locale) : null;
  }
  if (head === "cases") {
    if (slug === undefined) return casesDoc(locale);
    const item = caseBySlug(slug);
    return item ? caseDoc(item, locale) : null;
  }
  return null;
}

/** Двойник страницы. Страницы нет — null (маршрут ответит 404). */
export function agentPage(locale: Locale, segments: readonly string[]): AgentDoc | null {
  if (segments.length === 1 && segments[0] === FULL_SEGMENT) return fullDoc(locale);
  return pageDoc(locale, segments);
}

/**
 * Указатель в корне сайта, `/llms.txt` (формат llmstxt.org): заголовок,
 * короткое описание и ссылки на двойники. По-английски: это общий вход, у
 * каждого языка свой указатель — его главная (`/ru.md`).
 */
export function llmsIndex(): string {
  const locale: Locale = "en";
  const copy = agentCopy[locale];
  const ui = LANDING_TEXT[locale].ui;
  const landings = LANDINGS.map((meta) => {
    const text = landingText(meta, locale);
    return `- [${text.title}](${mdUrl(locale, ["services", meta.slug])}): ${landingPrice(meta, locale)}`;
  });
  const rest = otherServices().map(
    (s) => `- [${t(s.title, locale)}](${mdUrl(locale, ["services", s.slug])}): ${servicePrice(s, locale)}`,
  );
  return (
    join([
      `# ${company.name}`,
      `> ${t(company.description, locale)}`,
      factsLine(locale),
      `## ${copy.languages}`,
      AGENT_LOCALES.map((l) => `- [${localeLabel[l]}](${mdUrl(l)}): ${t(company.tagline, l)}`).join("\n"),
      `## ${copy.services}`,
      [...landings, ...rest].join("\n"),
      `## ${ui.mockupTitle}`,
      `${ui.mockupText}\n\n${htmlUrl(locale)}#maket`,
      productsBlock(locale),
      callhelperLlms(),
      `## ${ui.casesTitle}`,
      [`- [${ui.casesAll}](${mdUrl(locale, ["cases"])})`, ...casesOnSite.slice(0, 8).map((item) => caseLine(item, locale))].join("\n"),
      `## ${copy.contacts}`,
      `- [${copy.contacts}](${mdUrl(locale, ["contact"])})\n- ${copy.telegramBot}: ${company.telegramUrl}`,
      agentLeadBlock(locale),
      "## Optional",
      [
        `- [${copy.fullFile}](${abs("/llms-full.txt")})`,
        ...AGENT_LOCALES.filter((l) => l !== locale).map((l) => `- [${copy.fullFile}: ${localeLabel[l]}](${mdUrl(l, [FULL_SEGMENT])})`),
      ].join("\n"),
    ]) + "\n"
  );
}

/** `/llms-full.txt` — весь сайт по-английски одним файлом. */
export function llmsFull(): string {
  return fullDoc("en").body + "\n";
}
