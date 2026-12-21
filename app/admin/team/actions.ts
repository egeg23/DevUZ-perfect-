"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requestIp, requireAdmin, requireRole } from "@/lib/admin/guard";
import { isGrade, parsePercent } from "@/lib/admin/finance";
import { isPolishTeam, accessFromForm, editsStaff, hiredRoles, isAssignable, tunesLeadKinds, tunesNotices } from "@/lib/admin/roles";
import { offFromForm, setLeadKinds, setNotices } from "@/lib/admin/notify-prefs";
import { leadOffFromForm } from "@/lib/admin/lead-kinds";
import { syncBotMenu } from "@/lib/qualify/menu";
import {
  claimManager,
  disableStaff,
  inviteStaff,
  listTeam,
  resendInvite,
  setStaffGrade,
  setStaffHead,
  setLeadUnlimited,
  setReportsOff,
  setSections,
  setStaffRole,
  setTouchPlan,
  staffDetailsFrom,
  updateStaffDetails,
  type TeamResult,
} from "@/lib/admin/team";
import { parseTouchPlan, type TouchPlanError } from "@/lib/admin/touch-plan";

/**
 * Каждое действие само проверяет права.
 *
 * Не «страница уже под requireAdmin, значит и так не вызовут»: server action
 * — это обычный POST на адрес страницы, и отправить его можно откуда угодно,
 * минуя всякий интерфейс. Проверка на странице закрывает кнопку, а не
 * действие.
 */

/**
 * Ответ — кодом в адресе (`?r=`), текст к нему берёт страница из
 * content/admin-panel/team.ts на языке того, кто нажал. Кроме причин из
 * lib/admin/team.ts, здесь свои: ошибки поля плана и ставки.
 */
type FormError = { ok: false; reason: TouchPlanError | "rate_invalid" };

function back(result: TeamResult | FormError): never {
  const code = result.ok ? (result.note ?? "ok") : result.reason;
  const invite = result.ok && result.invite ? `&i=${result.invite}` : "";
  // Итог отключения — числами в адресе: страница соберёт из них строку.
  const o = result.ok && result.offboarding;
  const offboarded = o
    ? `&o=${[o.leads, o.talks, o.pool, o.team, o.reminders, o.transfers, o.cards].join("-")}`
    : "";
  const detached = result.ok && result.detached ? `&t=${result.detached}` : "";
  redirect(`/admin/team?r=${code}${invite}${offboarded}${detached}`);
}

export async function addStaff(formData: FormData) {
  // Заводить людей вправе и руководитель проектов — но только менеджеров.
  const actor = await requireRole("admin", "head");

  // Telegram присылает id числом, но из формы приходит строка, которую
  // печатал человек. Number() на "12 345" молча даёт NaN, а на "1e9" —
  // число, которое в bigint не влезет по смыслу, хотя влезет по типу.
  const raw = String(formData.get("telegram_id") ?? "").trim();
  const telegramId = /^\d{1,19}$/.test(raw) ? Number(raw) : Number.NaN;

  // Админом через форму не стать: всё, что не head, — менеджер. А
  // руководителю и head недоступен: разрешённый список приносит hiredRoles,
  // и проверяется он здесь, а не только в разметке формы — форму отправляют
  // и мимо страницы.
  const roleRaw = String(formData.get("role") ?? "manager");
  const wanted = isAssignable(roleRaw) ? roleRaw : "manager";
  const allowed = hiredRoles(actor.role);
  if (!allowed.includes(wanted)) back({ ok: false, reason: "forbidden" });
  const role = wanted;

  const result = await inviteStaff(
    {
      telegramId,
      displayName: String(formData.get("display_name") ?? ""),
      username: String(formData.get("username") ?? ""),
      role,
    },
    actor,
    await requestIp(),
  );
  // Новому сотруднику /login должен появиться в меню сразу, а не после
  // следующей выкатки. Меню — не повод ронять заведение.
  if (result.ok && !isPolishTeam(actor)) await syncBotMenu().catch(() => undefined);
  back(result);
}

export async function disable(formData: FormData) {
  // Отключает владелец и руководитель проектов — последний только
  // менеджеров: это проверяет disableStaff по роли того, кого отключают.
  const actor = await requireRole("admin", "head");
  const id = String(formData.get("staff") ?? "");

  const result = await disableStaff(id, actor, await requestIp());
  // Отключённому /login в меню больше не нужен.
  if (result.ok && !isPolishTeam(actor)) await syncBotMenu().catch(() => undefined);
  revalidatePath("/admin/team");
  back(result);
}

export async function changeRole(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("staff") ?? "");
  const roleRaw = String(formData.get("role") ?? "");
  const role = isAssignable(roleRaw) ? roleRaw : "manager";

  const result = await setStaffRole(id, role, admin, await requestIp());
  revalidatePath("/admin/team");
  back(result);
}

export async function resend(formData: FormData) {
  // Переслать приглашение — то же право, что и завести: руководитель
  // проектов набирает менеджеров, значит и ссылку им перевыдаёт сам.
  const actor = await requireRole("admin", "head");
  const id = String(formData.get("staff") ?? "");

  const result = await resendInvite(id, actor, await requestIp());
  revalidatePath("/admin/team");
  back(result);
}

export async function assignHead(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("staff") ?? "");
  // Пустое значение — «без руководителя».
  const headRaw = String(formData.get("head") ?? "").trim();
  const headId = headRaw ? headRaw : null;

  const result = await setStaffHead(id, headId, admin, await requestIp());
  revalidatePath("/admin/team");
  back(result);
}

/**
 * Руководитель берёт менеджера к себе.
 *
 * Только руководитель: владелец закрепляет через `assignHead`, где можно и
 * открепить. Здесь открепить нельзя ничем — кого можно взять, решает
 * `claimManager`: только ничьего менеджера и только себе.
 */
export async function claim(formData: FormData) {
  const head = await requireRole("head");
  const id = String(formData.get("staff") ?? "");

  const result = await claimManager(id, head, await requestIp());
  revalidatePath("/admin/team");
  revalidatePath("/admin");
  revalidatePath("/admin/stats");
  back(result);
}

export async function setGrade(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("staff") ?? "");
  const gradeRaw = String(formData.get("grade") ?? "");
  const grade = isGrade(gradeRaw) ? gradeRaw : "manager";
  // Пустое поле — «по грейду»; всё остальное должно быть целым процентом.
  const rateRaw = String(formData.get("rate") ?? "").trim();
  const rate = rateRaw ? parsePercent(rateRaw) : null;
  if (rateRaw && rate === null) back({ ok: false, reason: "rate_invalid" });

  const result = await setStaffGrade(id, grade, rate, admin, await requestIp());
  revalidatePath("/admin/team");
  back(result);
}

/**
 * Недельный план касаний.
 *
 * `requireRole`, а не `requireAdmin`: план своим людям ставит и руководитель.
 * Кому именно можно — решает `setTouchPlan`: страница закрывает кнопку, а
 * действие закрывает само себя.
 */
export async function setPlan(formData: FormData) {
  const actor = await requireRole("admin", "head");
  const id = String(formData.get("staff") ?? "");
  const parsed = parseTouchPlan(String(formData.get("plan") ?? ""));
  if (!parsed.ok) back({ ok: false, reason: parsed.why });

  const result = await setTouchPlan(id, parsed.plan, actor, await requestIp());
  revalidatePath("/admin/team");
  revalidatePath("/admin/prospect");
  revalidatePath("/admin");
  back(result);
}

/**
 * Обновить меню команд бота руками. Обычно оно обновляется само — при
 * выкатке и при заведении или отключении сотрудника, — но если Telegram в
 * тот момент не ответил, кнопка дешевле, чем ждать следующей выкатки.
 */
export async function refreshMenu() {
  await requireAdmin();
  const result = await syncBotMenu();
  back({ ok: true, note: result.ok ? "menu_ok" : "menu_failed" });
}

export async function saveNotices(formData: FormData) {
  const actor = await requireRole("admin", "head");
  const id = String(formData.get("staff") ?? "");

  const target = (await listTeam()).find((m) => m.id === id && m.is_active);
  if (!target) back({ ok: false, reason: "gone" });
  // Кому руководитель вправе менять галочки, решает роль цели, а не
  // разметка: форму можно отправить и мимо страницы.
  if (!tunesNotices(actor.role, target.role, target.id === actor.id)) back({ ok: false, reason: "forbidden" });

  const checked = formData.getAll("on").map(String);
  const result = await setNotices(id, offFromForm(checked, target.role), actor, await requestIp());
  revalidatePath("/admin/team");
  back(result.ok ? { ok: true, note: "notices" } : { ok: false, reason: result.reason });
}

/**
 * «Какие лиды присылать» за человека (lib/admin/lead-kinds.ts) — те же, кто
 * ставит галочки бота (tunesLeadKinds); себе — в «Настройках».
 */
export async function saveLeadKinds(formData: FormData) {
  const actor = await requireRole("admin", "head");
  const id = String(formData.get("staff") ?? "");

  const target = (await listTeam()).find((m) => m.id === id && m.is_active);
  if (!target) back({ ok: false, reason: "gone" });
  if (!tunesLeadKinds(actor.role, target.role, target.id === actor.id)) back({ ok: false, reason: "forbidden" });

  const checked = formData.getAll("on").map(String);
  const result = await setLeadKinds(id, leadOffFromForm(checked), actor, await requestIp());
  revalidatePath("/admin/team");
  back(result.ok ? { ok: true, note: "lead_kinds" } : { ok: false, reason: result.reason });
}

/**
 * ФИО, имя в панели, @ и телефон сотрудника. Владелец, 05.10.2026: «менять
 * может руководитель и я». Кому именно — решает роль цели (editsStaff), а не
 * то, нарисована ли форма: её можно отправить и мимо страницы.
 */
export async function saveDetails(formData: FormData) {
  const actor = await requireRole("admin", "head");
  const id = String(formData.get("staff") ?? "");

  const target = (await listTeam()).find((m) => m.id === id && m.is_active);
  if (!target) back({ ok: false, reason: "gone" });
  if (!editsStaff(actor.role, target.role, target.id === actor.id)) back({ ok: false, reason: "forbidden" });

  const text = (key: string) => String(formData.get(key) ?? "");
  const parsed = staffDetailsFrom({
    fullName: text("full_name"),
    displayName: text("display_name"),
    username: text("username"),
    phone: text("phone"),
  });
  if (!parsed.ok) back(parsed);

  const result = await updateStaffDetails(id, parsed.details, actor, await requestIp());
  revalidatePath("/admin/team");
  back(result);
}

/**
 * Какие разделы панели открыты сотруднику (галочки владельца). Владелец,
 * 11.10.2026: «через галочки выдавать права на просмотр каждого раздела
 * сотрудникам». Сохраняется только отличие от роли (accessFromForm).
 */
export async function saveSections(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("staff") ?? "");

  const target = (await listTeam()).find((m) => m.id === id && m.is_active);
  if (!target) back({ ok: false, reason: "gone" });
  if (target.role === "admin") back({ ok: false, reason: "owner" });

  const access = accessFromForm(target.role, formData.getAll("on").map(String));
  const result = await setSections(id, access, actor, await requestIp());
  revalidatePath("/admin/team");
  back(result);
}

/**
 * «Без лимита лидов» — снять или вернуть ночной потолок равной доли
 * (владелец, 23.10.2026). Только владелец: это его решение, кому сколько.
 */
export async function setUnlimited(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("staff") ?? "");
  const on = String(formData.get("on") ?? "") === "1";
  const result = await setLeadUnlimited(id, on, actor, await requestIp());
  revalidatePath("/admin/team");
  back(result);
}

/** «Не в отчётах» — убрать человека из отчётов по сотрудникам или вернуть. Только владелец. */
export async function setReports(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("staff") ?? "");
  const off = String(formData.get("off") ?? "") === "1";
  const result = await setReportsOff(id, off, actor, await requestIp());
  revalidatePath("/admin/team");
  back(result);
}
