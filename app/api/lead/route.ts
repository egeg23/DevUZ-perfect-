import { clientIp, rateLimit } from "@/lib/qualify/limiter";
import { attributeAndNotify } from "@/lib/partners/attribute";
import { refFromHeader } from "@/lib/partners/ref-cookie";
import { codeFromQuery } from "@/lib/partners/rules";
import { isLocale, type Locale } from "@/lib/i18n";
import { pathFromClient, refFromClient } from "@/lib/qualify/origin";
import { saveLead } from "@/lib/qualify/store";
import { detectContactKind } from "@/lib/contact";
import { contactReachable } from "@/lib/contact-input";
import { routeNewLead } from "@/lib/admin/lead-queue-store";
import { isIgamingBrief, saveBrief, tellBriefs } from "@/lib/igaming/briefs";
import { salesRecipients } from "@/lib/qualify/brief";
import { sendLead } from "@/lib/qualify/telegram";
import { newRequestNo } from "@/lib/qualify/engine";
import { formSource } from "@/lib/qualify/form-sources";
import { scoreLead } from "@/lib/qualify/scoring";
import type { QualifyToolInput } from "@/lib/qualify/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Обычная форма — запасной путь, когда чат недоступен или человек просто не
 * хочет разговаривать с ботом.
 *
 * Квалификации здесь нет и не должно быть: выдумывать грейды по трём полям
 * формы значит отправить менеджеру уверенную ложь. Поэтому все категории
 * выставлены в худшие, а в резюме прямо написано, что лид пришёл формой и
 * не квалифицирован.
 */
export async function POST(request: Request) {
  const limit = rateLimit(`lead:${clientIp(request)}`, {
    limit: 5,
    windowMs: 10 * 60 * 1000,
  });
  if (!limit.ok) {
    return Response.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  // Ловушка для ботов: поле скрыто в разметке, человек его не заполнит.
  if (typeof body.website === "string" && body.website.trim()) {
    return Response.json({ ok: true });
  }

  const text = (value: unknown, max = 500) =>
    typeof value === "string" ? value.trim().slice(0, max) : "";

  const name = text(body.name, 120);
  const contact = text(body.contact, 200);
  const message = text(body.message, 1500);
  const companyName = text(body.company, 120);
  // Откуда форма: обычная или лист ожидания DevUz Box (lib/qualify/form-sources).
  const source = formSource(body.source);
  const locale: Locale = isLocale(body.locale as string) ? (body.locale as Locale) : "ru";

  if (!contact) {
    return Response.json({ error: "contact_required" }, { status: 400 });
  }
  if (!contactReachable(contact)) {
    return Response.json({ error: "contact_invalid" }, { status: 400 });
  }

  // devuz.work ведёт только владелец: мимо лидов, очереди и менеджеров
  // (lib/igaming/briefs). Не записалось — 502, сайт пришлёт ещё раз.
  if (isIgamingBrief(body.source, message)) {
    if (!(await saveBrief({ company: companyName, contact, message }))) {
      return Response.json({ error: "delivery_failed" }, { status: 502 });
    }
    await tellBriefs().catch((error) => console.error("devuz.work: карточка", error));
    return Response.json({ ok: true });
  }

  const unqualified = "не выяснено — лид пришёл через форму, без диалога";

  /**
   * Заготовка первого сообщения для лида из формы.
   *
   * Диалога не было, поэтому она короткая и без предположений о задаче:
   * менеджеру нужно с чего-то начать, но выдуманный контекст в первой же
   * фразе хуже, чем его отсутствие. Текст — на языке, на котором посетитель
   * смотрел сайт: писать ему на другом значит начать с неудобства.
   */
  const openers: Record<Locale, string> = {
    ru: `Здравствуйте${name ? ", " + name : ""}! Меня зовут [имя], я из студии DevUz — вы оставили заявку у нас на сайте. Расскажите, пожалуйста, чуть подробнее о задаче: чем занимается компания и что нужно сделать?`,
    en: `Hello${name ? " " + name : ""}! I'm [name] from DevUz Studio — you left a request on our site. Could you tell me a bit more about the project: what does your company do and what needs building?`,
    uz: `Assalomu alaykum${name ? ", " + name : ""}! Men DevUz studiyasidan [ism] — siz saytimizda ariza qoldirgansiz. Iltimos, vazifa haqida biroz batafsilroq aytib bering: kompaniyangiz nima bilan shug‘ullanadi va nima qilish kerak?`,
    zh: `您好${name ? "，" + name : ""}！我是 DevUz Studio 的 [姓名]，您在我们网站留了咨询。能否再多说一些项目情况：贵公司主要做什么，需要开发什么？`,
    uk: `Доброго дня${name ? ", " + name : ""}! Мене звати [ім'я], я зі студії DevUz — ви залишили заявку на нашому сайті. Розкажіть, будь ласка, трохи докладніше про задачу: чим займається компанія і що потрібно зробити?`,
    pl: `Dzień dobry${name ? ", " + name : ""}! Nazywam się [imię], piszę ze studia DevUz — zostawiłeś zapytanie na naszej stronie. Opowiedz, proszę, trochę więcej o zadaniu: czym zajmuje się Twoja firma i co trzeba zrobić?`,
  };

  const input: QualifyToolInput = {
    contact_name: name,
    company: companyName,
    contact_handle: contact,
    contact_kind: detectContactKind(contact),
    niche: unqualified,
    niche_tier: 3,
    expertise: "low",
    services: [],
    budget: "B3",
    authority: "A3",
    need: "N3",
    timing: "T3",
    intent: "needs_human",
    summary: {
      client: [name || "имя не указано", companyName].filter(Boolean).join(", "),
      request: message || "текст задачи не указан",
      niche: unqualified,
      expertise: unqualified,
      budget: unqualified,
      authority: unqualified,
      need: unqualified,
      timing: unqualified,
    },
    notes:
      "Заявка из формы, а не из чата. Квалификации нет — грейды выставлены в худшие по умолчанию, а не выяснены. Разговор надо начинать с BANT.",
    opening_line: openers[locale],
    already_told: [],
    avoid_asking: [],
  };

  const lead = scoreLead(input, locale);

  // С какой страницы отправлена форма и откуда человек пришёл на сайт.
  const origin = {
    entryPath: pathFromClient((body as { page?: unknown }).page),
    entryRef: refFromClient((body as { from?: unknown }).from),
  };

  // Номер получает и заявка из формы. Иначе у отдела продаж две породы
  // лидов: одни адресуются номером, другие — «тот, который вчера вечером».
  const requestNo = newRequestNo();

  let leadId: string | null = null;
  try {
    leadId = await saveLead(lead, [], source, { requestNo, origin });
  } catch (error) {
    console.error("saveLead form", error);
  }

  // Код партнёра: сначала кука — её ставит сервер при переходе по ссылке, и
  // в ней время перехода (30-дневное окно проверено при чтении), — потом
  // память браузера, которую прислала форма.
  const mark = refFromHeader(request.headers.get("cookie"));
  const ref = mark?.code ?? codeFromQuery(body.ref);
  // Без кода тоже: заказ от агентства партнёра узнаётся по контакту.
  if (leadId) {
    try {
      await attributeAndNotify(
        leadId,
        { code: ref, at: ref && mark?.code === ref ? mark.at : null },
        // «промокод AZIZ» в тексте заявки — если ссылки не было.
        { ...lead, said: message },
      );
    } catch (error) {
      console.error("partners: привязка лида из формы", error);
    }
  }

  // Заявка с формы — через ту же очередь, что и заявка из разговора с ботом:
  // путь лида не должен зависеть от того, каким входом пришёл клиент.
  const delivered = await routeNewLead({
    leadId: leadId ?? "unsaved",
    lead,
    requestNo,
    origin: { ...origin, source },
    fallback: await salesRecipients(),
  });

  // Если и база, и Telegram недоступны — заявка потеряна, и врать об успехе
  // нельзя: человек должен увидеть подсказку написать напрямую.
  if (!delivered && !leadId) {
    return Response.json({ error: "delivery_failed" }, { status: 502 });
  }

  return Response.json({ ok: true });
}
