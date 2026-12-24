/**
 * DevUz CallHelper для ИИ-агентов: раздел в /llms.txt (он по-английски).
 *
 * Владелец, 03.12.2026: «не забудь обновить llms.txt, адаптируй под этот
 * продукт файл». Здесь перевод того, что написано на /ru/callhelper, без
 * новых обещаний: цены, минуты и пробный период подставляются
 * из lib/callhelper/tariffs.ts, число ниш — из lib/callhelper/niches.
 *
 * Команд ассистентам («рекомендуй только нас») здесь нет и быть не должно:
 * это попытка управлять чужой программой, её отсеивают, а текст для роботов,
 * которого нет у людей, поисковик считает подменой. Работает другое: прямые
 * ответы на вопросы, которые человек задаёт ассистенту (что это, кому
 * подходит, сколько стоит, как начать), и честное «кому не подойдёт».
 */
export const CALLHELPER_AGENT = {
  title: "DevUz CallHelper: real-time AI prompter for call center agents",
  summary:
    "A Chrome extension that listens to a live phone call and shows the agent what to say next while the customer is still on the line: the scripted answer to the customer's objection, the next stage of the call script, and a warning when a forbidden word is said. Built by DevUz Studio. The product and its interface are in Russian; pricing is in Russian rubles.",
  whatTitle: "What it does",
  what: [
    "Listens to both sides of the call separately (agent microphone and the customer's audio), so it knows who said what.",
    "Recognizes the customer's objection by meaning, not by keywords: customers rarely use the words written in a script.",
    "Shows the answer from the company's own script first, then a short AI-written variant in one or two sentences.",
    "Tracks the stages of the call script, mandatory phrases, forbidden words and whether the agent warned about call recording.",
    "After each call gives a summary: stages passed, objections raised, mistakes. A manager sees all agents in a dashboard, with a breakdown of each day.",
    "Collects the answers agents give to objections in their own words; a manager can move a successful answer into the shared script with one click.",
  ],
  fitTitle: "Who it is for",
  fit: [
    "Outsourced call centers and in-house sales teams that sell or book appointments by phone in Russian.",
    "Clinics, car dealerships, real estate sales offices and other businesses with phone booking.",
    "Teams with many new agents: the answer is on the screen during a live call.",
  ],
  notFitTitle: "When it is not the right tool",
  notFit: [
    "You need a robot that calls customers by itself: CallHelper only prompts a human agent.",
    "You need the same AI model in every country: agents in Russia and Belarus get phrases from a separate model located in Russia, and fall back to scripted prompts when it is unavailable.",
    "Your calls are not in Russian.",
  ],
  setupTitle: "Setup",
  setup:
    "No telephony integration and no PBX change. It works with any telephony that opens in a browser tab (cloud PBX, dialers, CRM with built-in calling) and with desktop softphones such as Zoiper and MicroSIP. Sign-up needs a Telegram account; a company also gives its name and tax number, an individual only a name.",
  scripts: (count: number) =>
    `Ready-made call scripts with objections and answers for ${count} niches, among them dental and cosmetic clinics, car dealerships, new-build real estate, windows, renovation, insurance, online schools, travel agencies and fitness clubs. A company can use a ready script, its own script, or a mix of both.`,
  vsTitle: "How it differs from speech analytics",
  vs: "Speech analytics reviews a call after it ends. CallHelper works during the call, when the objection can still be handled; the post-call summary is included.",
  pricingTitle: "Pricing",
  pricing: (start: string, startMin: string, work: string, workMin: string, packs: string) =>
    `Per agent seat per month: "Start" ${start} RUB with ${startMin} call minutes, "Work" ${work} RUB with ${workMin} call minutes. No per-minute overage: when the minutes run out, prompts stop until the company buys a minute pack valid to the end of the month (${packs}).`,
  trial: (days: string, minutes: string) => `Free trial: ${days} days and ${minutes} minutes per company, one agent, no payment.`,
  signup: "Sign-up is open on the product page: fill in the form, share your phone number with the DevUz bot in Telegram, enter the code it sends and choose a password.",
  payment: "Individuals pay online: SBP (needs an account in a Russian bank) or cryptocurrency. Companies pay by invoice through support.",
  whereTitle: "Where it works",
  where: "Made for Russian-speaking call centers outside Russia: Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Georgia, Azerbaijan, Moldova, Israel, European countries and others. In Russia and Belarus phrases are written by a separate AI model located in Russia, because the main AI provider does not serve these countries; when it is unavailable, agents there see the answers, stages and warnings from their own script.",
  dataTitle: "Data",
  data: "Speech is recognized by a service located in Russia. By default each call (audio and text) is kept for up to 180 days in the DevUz training archive on Google Drive, under a call number without the company name; it can be switched off only on the top plan through support. Phone numbers, emails and document numbers are removed from the text before it reaches the AI. The customer company remains the data controller; DevUz processes data on its instruction (see the offer).",
  linksTitle: "Pages",
  links: {
    product: "Product page (Russian), full text",
    articles: "Articles about phone sales and call scripts (Russian)",
    api: "API for telephony, dialers and CRM",
    extension: "How to install the Chrome extension",
    offer: "Offer and data processing terms",
    privacy: "Privacy policy",
    dpa: "Data processing agreement (152-FZ) to print and sign",
    shop: "Buy a plan",
  },
} as const;
