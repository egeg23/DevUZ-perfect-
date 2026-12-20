import { record } from "@/lib/admin/audit";
import { canEdit } from "@/lib/admin/ownership";
import { DEFAULT_TAX_PERCENT, LEADGEN_TAX_PERCENT, isDealKind, type DealKind } from "@/lib/admin/finance";
import { parseQuote, type QuoteInput } from "@/lib/admin/quote";
import type { Staff } from "@/lib/admin/session";
import { teamOf } from "@/lib/admin/team";
import { serviceClient } from "@/lib/supabase";

/**
 * Стадии в том порядке, в каком проект их проходит.
 *
 * Порядок здесь не оформление, а смысл: по нему считается, насколько
 * проект продвинулся, и рисуется полоса в карточке. Обычный массив, не
 * enum — Node запускает наши .ts без компиляции, только срезая типы, и
 * enum единственный из конструкций TypeScript после среза оставил бы код.
 */
export const STAGES = [
  "brief",
  "contract",
  "design",
  "build",
  "review",
  "launch",
  "support",
] as const;

/** Стадии вне линии: проект в них не «продвинулся», а вышел из потока. */
export const TERMINAL_STAGES = ["paused", "done", "cancelled"] as const;

// Строковый тип намеренно: значение приходит из формы, то есть из рук
// кого угодно, и сверяется с этим списком. Узкий литеральный тип заставлял
// бы приводить его до проверки — то есть ровно там, где проверка и нужна.
export const ALL_STAGES: readonly string[] = [...STAGES, ...TERMINAL_STAGES];

export const STAGE_LABEL: Record<string, string> = {
  brief: "бриф",
  contract: "договор",
  design: "дизайн",
  build: "разработка",
  review: "приёмка",
  launch: "запуск",
  support: "поддержка",
  paused: "на паузе",
  done: "закрыт",
  cancelled: "отменён",
};

export type Project = {
  id: string;
  created_at: string;
  title: string;
  client: string | null;
  lead_id: string | null;
  owner_staff_id: string | null;
  owner_name: string | null;
  owner_active?: boolean | null;
  stage: string;
  stage_since: string;
  started_at: string | null;
  deadline: string | null;
  amount_usd: number | null;
  notes: string | null;
  /** Новый клиент или допродажа — от этого зависит ставка менеджера. */
  kind: DealKind;
  tax_percent: number;
  dev_cost_usd: number | null;
  /** Кто привёл клиента (партнёрская программа), процент ему и почему не засчитано. */
  partner_id: string | null;
  partner_percent: number | null;
  partner_void_reason: string | null;
  /** Модель дохода партнёра, зафиксированная при заявке (прибыль / оборот). */
  partner_model: string | null;
  /** Заказ агентства партнёра на субподряде. */
  partner_agency_id: string | null;
  /** Какой выплатой партнёру закрыт проект и по какой ставке копилки (lib/partners/rules.ts). */
  partner_payout_id: string | null;
  partner_bonus_percent: number | null;
  /** Смета менеджера: категория, допы, обещанный срок. Вилка считается из неё. */
  quote: QuoteInput | null;
  /** Кто привёл агентство, чей это проект, — 5% с суммы (ставит loadLedger, lib/partners/rules.ts agencyFinder). */
  agency_finder?: string | null;
  /** «claudery» — оплата из бота Claudery: ведущему 40% с суммы (lib/admin/finance.ts). */
  product: string | null;
};

const COLUMNS =
  "id, created_at, title, client, lead_id, owner_staff_id, stage, stage_since, started_at, deadline, amount_usd, notes, kind, tax_percent, dev_cost_usd, partner_id, partner_percent, partner_void_reason, partner_model, partner_agency_id, partner_payout_id, partner_bonus_percent, quote, product, staff!projects_owner_staff_id_fkey(display_name, is_active)";

function shape(row: Record<string, unknown>): Project {
  // Связанная запись приходит объектом или массивом — PostgREST выводит
  // кардинальность сам. Разбираем оба вида: иначе имя ответственного молча
  // превращается в прочерк при первом же изменении схемы.
  const joined = row.staff as unknown;
  const owner = (Array.isArray(joined) ? joined[0] : joined) as
    | { display_name?: string; is_active?: boolean }
    | null
    | undefined;

  return {
    id: row.id as string,
    created_at: row.created_at as string,
    title: row.title as string,
    client: (row.client as string | null) ?? null,
    lead_id: (row.lead_id as string | null) ?? null,
    owner_staff_id: (row.owner_staff_id as string | null) ?? null,
    owner_name: owner?.display_name ?? null,
    owner_active: owner?.is_active ?? null,
    stage: row.stage as string,
    stage_since: row.stage_since as string,
    started_at: (row.started_at as string | null) ?? null,
    deadline: (row.deadline as string | null) ?? null,
    amount_usd: (row.amount_usd as number | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    kind: isDealKind(String(row.kind ?? "")) ? (row.kind as DealKind) : "new",
    tax_percent: (row.tax_percent as number | null) ?? DEFAULT_TAX_PERCENT,
    dev_cost_usd: (row.dev_cost_usd as number | null) ?? null,
    partner_id: (row.partner_id as string | null) ?? null,
    partner_percent: (row.partner_percent as number | null) ?? null,
    partner_void_reason: (row.partner_void_reason as string | null) ?? null,
    partner_model: (row.partner_model as string | null) ?? null,
    partner_agency_id: (row.partner_agency_id as string | null) ?? null,
    partner_payout_id: (row.partner_payout_id as string | null) ?? null,
    partner_bonus_percent: (row.partner_bonus_percent as number | null) ?? null,
    quote: parseQuote(row.quote),
    product: (row.product as string | null) ?? null,
  };
}

/**
 * Насколько проект прошёл линию стадий, в долях.
 *
 * Стадии вне линии дают null, а не ноль и не сто: «на паузе» — это не
 * начало и не конец, и рисовать по нему полосу значит сказать неправду в
 * обе стороны сразу.
 */
export function stageProgress(stage: string): number | null {
  const index = (STAGES as readonly string[]).indexOf(stage);
  if (index === -1) return null;
  return Math.round(((index + 1) / STAGES.length) * 100);
}

/** Сколько дней проект стоит на текущей стадии. */
export function daysOnStage(stageSince: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(stageSince).getTime()) / 86_400_000));
}

export async function listProjects(includeClosed = false): Promise<Project[]> {
  const db = serviceClient();
  if (!db) return [];

  let query = db.from("projects").select(COLUMNS).order("created_at", { ascending: false });
  if (!includeClosed) {
    query = query.not("stage", "in", "(done,cancelled)");
  }

  const { data, error } = await query.limit(300);
  if (error) {
    console.error("admin: не прочитал проекты", error.message);
    return [];
  }
  return (data ?? []).map((row) => shape(row as Record<string, unknown>));
}

export async function projectById(id: string): Promise<Project | null> {
  const db = serviceClient();
  if (!db) return null;

  const { data, error } = await db.from("projects").select(COLUMNS).eq("id", id).maybeSingle();
  if (error || !data) return null;
  return shape(data as Record<string, unknown>);
}

/**
 * Кто правит «Данные проекта»: название, клиента, срок, заметки.
 *
 * Ведущий проекта, его руководитель и владелец. Раньше — любой сотрудник в
 * любом проекте: заметки чужого проекта мог переписать человек, который к
 * нему отношения не имеет, и узнать об этом можно было только по журналу.
 */
export function canEditProjectData(
  staff: { id: string; role: string },
  ownerStaffId: string | null,
  team: readonly string[],
): boolean {
  if (staff.role === "admin") return true;
  if (ownerStaffId && ownerStaffId === staff.id) return true;
  return staff.role === "head" && Boolean(ownerStaffId) && team.includes(ownerStaffId!);
}

/** Может ли человек вести проект: действующий сотрудник. */
async function activeStaff(id: string): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const { data } = await db.from("staff").select("id").eq("id", id).eq("is_active", true).maybeSingle();
  return Boolean(data);
}

export async function createProject(
  staff: Staff,
  fields: {
    title: string;
    client?: string | null;
    leadId?: string | null;
    ownerStaffId?: string | null;
    amountUsd?: number | null;
    deadline?: string | null;
  },
  ip: string,
): Promise<string | null> {
  const db = serviceClient();
  if (!db) return null;

  const title = fields.title.trim().slice(0, 200);
  if (!title) return null;

  // Ведущего выбирает только владелец: ведущий получает начисление, и
  // сотрудник не должен записывать проект на другого. Сам владелец
  // начислений не получает — поэтому при создании он выбирает, кто ведёт.
  let owner = staff.id;
  if (fields.ownerStaffId && fields.ownerStaffId !== staff.id) {
    if (staff.role !== "admin" || !(await activeStaff(fields.ownerStaffId))) return null;
    owner = fields.ownerStaffId;
  }

  // Проект из лида наследует партнёра: клиент пришёл по ссылке, и это факт
  // о клиенте, а не о заявке. Аннулированная привязка не наследуется.
  // С ним едут модель дохода, зафиксированная при заявке, и агентство, если
  // заказ пришёл от агентства партнёра, и закрепление — если от клиента,
  // которого партнёр закрепил вручную.
  let partnerId: string | null = null;
  let partnerModel: string | null = null;
  let partnerAgencyId: string | null = null;
  let partnerClientId: string | null = null;
  // Проект из лида лидогенерации — свой продукт и налог 7% (lib/admin/finance.ts,
  // LEADGEN_MANAGER_PERCENT): так «Финансы» сразу считают 20% ведущему.
  let leadgen = false;
  if (fields.leadId) {
    const { data: lead } = await db
      .from("leads")
      .select("partner_id, partner_void_reason, partner_model, partner_agency_id, partner_client_id, assigned_staff_id, source")
      .eq("id", fields.leadId)
      .maybeSingle();
    // Лид из формы — только свой (руководитель и владелец — любой): иначе
    // менеджер заводил проект на чужом лиде и забирал себе его партнёра и
    // продажу.
    if (!lead || !canEdit({ assigned_staff_id: (lead.assigned_staff_id as string | null) ?? null }, staff)) return null;
    // Проект из лида ведёт тот, у кого лид, если ведущий не указан
    // (владелец, 13.10.2026): так продажа записывается на того, кто её
    // довёл, и продажи по людям наконец считаются.
    const leadOwner = (lead?.assigned_staff_id as string | null) ?? null;
    leadgen = lead?.source === "leadgen";
    // Менеджер так проект на другого не запишет: ему — только на себя.
    if (!fields.ownerStaffId && staff.role !== "manager" && leadOwner && leadOwner !== owner && (await activeStaff(leadOwner))) {
      owner = leadOwner;
    }
    if (lead?.partner_id && !lead.partner_void_reason) {
      partnerId = lead.partner_id as string;
      partnerModel = (lead.partner_model as string | null) ?? null;
      partnerAgencyId = (lead.partner_agency_id as string | null) ?? null;
      partnerClientId = (lead.partner_client_id as string | null) ?? null;
    }
  }

  const { data, error } = await db
    .from("projects")
    .insert({
      title,
      client: fields.client?.trim() || null,
      lead_id: fields.leadId || null,
      partner_id: partnerId,
      partner_model: partnerModel,
      partner_agency_id: partnerAgencyId,
      partner_client_id: partnerClientId,
      owner_staff_id: owner,
      amount_usd: fields.amountUsd ?? null,
      deadline: fields.deadline || null,
      started_at: new Date().toISOString().slice(0, 10),
      ...(leadgen ? { product: "leadgen", tax_percent: LEADGEN_TAX_PERCENT } : {}),
    })
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("admin: не создал проект", error?.message);
    return null;
  }

  await record("project.created", {
    actorStaffId: staff.id,
    targetType: "project",
    targetId: data.id as string,
    ip,
    meta: { title, ...(leadgen ? { product: "leadgen" } : {}) },
  });

  return data.id as string;
}

/**
 * Передвинуть стадию.
 *
 * Только админ — так и просили. Стадия это обещание клиенту, а не отметка
 * о самочувствии исполнителя, и переставлять её себе исполнитель не должен.
 *
 * Переход попадает в журнал вместе с тем, откуда и куда: по этим строкам
 * потом видно, где проекты стоят дольше всего, а это самый полезный
 * вопрос про производство.
 */
export async function setStage(
  projectId: string,
  stage: string,
  staff: Staff,
  ip: string,
): Promise<boolean> {
  if (!ALL_STAGES.includes(stage)) return false;
  if (staff.role !== "admin") return false;

  const db = serviceClient();
  if (!db) return false;

  const { data: before } = await db
    .from("projects")
    .select("stage, stage_since")
    .eq("id", projectId)
    .maybeSingle();

  if (!before) return false;
  if (before.stage === stage) return true;

  const { error } = await db
    .from("projects")
    .update({ stage, stage_since: new Date().toISOString() })
    .eq("id", projectId);

  if (error) return false;

  await record("project.stage_changed", {
    actorStaffId: staff.id,
    targetType: "project",
    targetId: projectId,
    ip,
    meta: {
      from: before.stage,
      to: stage,
      days_on_previous: daysOnStage(before.stage_since as string),
    },
  });

  return true;
}

export async function updateProject(
  projectId: string,
  fields: {
    title?: string;
    client?: string | null;
    ownerStaffId?: string | null;
    amountUsd?: number | null;
    deadline?: string | null;
    notes?: string | null;
  },
  staff: Staff,
  ip: string,
): Promise<"ok" | "forbidden" | "failed"> {
  const db = serviceClient();
  if (!db) return "failed";

  const { data: current } = await db.from("projects").select("owner_staff_id").eq("id", projectId).maybeSingle();
  if (!current) return "failed";
  const ownerId = (current.owner_staff_id as string | null) ?? null;
  const team = staff.role === "head" ? await teamOf(staff.id) : [];
  if (!canEditProjectData(staff, ownerId, team)) return "forbidden";

  const patch: Record<string, unknown> = {};
  if (fields.title !== undefined) {
    const title = fields.title.trim().slice(0, 200);
    if (!title) return "failed";
    patch.title = title;
  }
  if (fields.client !== undefined) patch.client = fields.client?.trim() || null;
  // Сменить ведущего — только владелец: от ведущего зависят начисления.
  if (fields.ownerStaffId !== undefined && fields.ownerStaffId !== ownerId) {
    if (staff.role !== "admin") return "forbidden";
    if (!fields.ownerStaffId || !(await activeStaff(fields.ownerStaffId))) return "failed";
    patch.owner_staff_id = fields.ownerStaffId;
  }
  if (fields.amountUsd !== undefined) patch.amount_usd = fields.amountUsd;
  if (fields.deadline !== undefined) patch.deadline = fields.deadline || null;
  if (fields.notes !== undefined) patch.notes = fields.notes?.slice(0, 4000) || null;

  if (!Object.keys(patch).length) return "ok";

  const { error } = await db.from("projects").update(patch).eq("id", projectId);
  if (error) return "failed";

  await record("project.updated", {
    actorStaffId: staff.id,
    targetType: "project",
    targetId: projectId,
    ip,
    meta: {
      fields: Object.keys(patch),
      ...(patch.owner_staff_id ? { owner: { from: ownerId, to: patch.owner_staff_id } } : {}),
    },
  });

  return "ok";
}

/**
 * Проекты по кругу ответственных — для финансов.
 *
 * Все стадии, включая закрытые: деньги по закрытому проекту никуда не
 * деваются, и баланс менеджера без них врёт. Пустой круг — пустой ответ, а
 * не «все»: руководитель без команды не должен вдруг увидеть всех.
 */
export async function projectsOwnedBy(scope: "all" | readonly string[]): Promise<Project[]> {
  const db = serviceClient();
  if (!db) return [];
  if (scope !== "all" && !scope.length) return [];

  let query = db.from("projects").select(COLUMNS).order("created_at", { ascending: false });
  if (scope !== "all") query = query.in("owner_staff_id", [...scope]);

  const { data, error } = await query.limit(500);
  if (error) {
    console.error("admin: не прочитал проекты для финансов", error.message);
    return [];
  }
  return (data ?? []).map((row) => shape(row as Record<string, unknown>));
}

/** Проекты, которые привели эти партнёры (агентства), — все стадии, как и для финансов. */
export async function projectsOfPartners(partnerIds: readonly string[]): Promise<Project[]> {
  const db = serviceClient();
  if (!db || !partnerIds.length) return [];
  const { data, error } = await db
    .from("projects")
    .select(COLUMNS)
    .in("partner_id", [...partnerIds])
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    console.error("admin: не прочитал проекты агентств", error.message);
    return [];
  }
  return (data ?? []).map((row) => shape(row as Record<string, unknown>));
}

/**
 * Смета в карточке проекта. Правит тот, кто ведёт проект, и владелец;
 * руководитель чужое видит, но не правит — как и деньги.
 */
export async function setProjectQuote(
  projectId: string,
  quote: QuoteInput | null,
  staff: Staff,
  ip: string,
): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;

  const { data: project } = await db
    .from("projects")
    .select("id, owner_staff_id, quote")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) return false;
  if (staff.role !== "admin" && project.owner_staff_id !== staff.id) return false;

  const { error } = await db.from("projects").update({ quote }).eq("id", projectId);
  if (error) return false;

  await record("project.quote_set", {
    actorStaffId: staff.id,
    targetType: "project",
    targetId: projectId,
    ip,
    meta: { from: project.quote ?? null, to: quote },
  });
  return true;
}
