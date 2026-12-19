"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { record } from "@/lib/admin/audit";
import { currentStaff, requestIp, requireStaff } from "@/lib/admin/guard";
import { isPolishTeam } from "@/lib/admin/roles";
import { addManualLead } from "@/lib/admin/lead-add";
import { assignAndNotify } from "@/lib/partners/attribute";
import { PANEL_LANG_COOKIE, isPanelLocale } from "@/lib/admin/i18n";
import { SESSION_COOKIE, destroySession, setStaffLocale, setStaffNavClassic } from "@/lib/admin/session";
import { SITE_STAFF_COOKIE, SITE_STAFF_PATH } from "@/lib/admin/return-to";

/**
 * Выход. Сессия удаляется из базы, а не только кука из браузера: иначе
 * значение, снятое с чужого ноутбука до нажатия «выйти», продолжало бы
 * работать все семь суток абсолютного срока.
 */
export async function signOut() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const staff = await currentStaff();

  if (token) await destroySession(token);
  jar.delete({ name: SESSION_COOKIE, path: "/admin" });
  jar.delete({ name: SITE_STAFF_COOKIE, path: SITE_STAFF_PATH });

  await record("logout", { actorStaffId: staff?.id ?? null, ip: await requestIp() });
  redirect("/admin/login");
}

/**
 * Язык панели — себе и только себе.
 *
 * Сотрудник берётся из сессии, а не из формы: поменять язык коллеге нельзя
 * ни кнопкой, ни подделанным запросом. Кука — лишь зеркало для `<html
 * lang>` и страницы входа; решает колонка staff.panel_locale.
 */
export async function setPanelLocale(formData: FormData) {
  const staff = await currentStaff();
  if (!staff) redirect("/admin/login");
  const locale = formData.get("locale");
  if (!isPanelLocale(locale)) return;

  if (locale !== staff.panel_locale && !(await setStaffLocale(staff.id, locale))) return;
  (await cookies()).set(PANEL_LANG_COOKIE, locale, {
    path: "/admin",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 365 * 24 * 3600,
  });
  // Весь каркас: язык меняет и шапку, и страницу, которая сейчас открыта.
  revalidatePath("/admin", "layout");
}

/**
 * Тумблер «Новое меню» в шапке: группы и «Найти раздел» — или меню как
 * раньше, одной строкой. Владелец, 13.10.2026: «сделай возможность оставить
 * как сейчас тумблером». Себе, из сессии — как язык панели.
 */
export async function setNavClassic(formData: FormData) {
  const staff = await currentStaff();
  if (!staff) redirect("/admin/login");
  const classic = formData.get("classic") === "1";
  if (classic === Boolean(staff.nav_classic)) return;
  if (!(await setStaffNavClassic(staff.id, classic))) return;
  revalidatePath("/admin", "layout");
}

/**
 * Добавить лид вручную (lib/admin/lead-add.ts).
 *
 * Добавил — сразу в карточку лида: дальше там звонки, статусы и
 * напоминания. Не вышло — назад к форме с причиной кодом: текст к нему
 * берёт страница из словаря на языке панели.
 */
export async function addLead(formData: FormData) {
  const staff = await requireStaff();
  const text = (key: string) => String(formData.get(key) ?? "");
  const result = await addManualLead(
    staff,
    { name: text("name"), company: text("company"), contact: text("contact"), need: text("need"), from: text("from"), party: text("party"), line: text("line") },
    text("assignee"),
    await requestIp(),
  );
  if (result.ok) {
    // «Промокод или кто привёл»: клиент назвал партнёра — лид его
    // (lib/partners/attribute.ts, assignAndNotify). Итог — в карточке лида.
    const promo = text("promo").trim();
    let pr = "";
    if (promo && !isPolishTeam(staff)) {
      try {
        const assigned = await assignAndNotify(result.id, promo, staff, await requestIp());
        pr = assigned.ok ? (assigned.attribution.reason ? "void" : "ok") : assigned.reason === "offline" ? "failed" : assigned.reason;
      } catch (error) {
        console.error("partners: промокод при добавлении лида", error);
        pr = "failed";
      }
    }
    revalidatePath("/admin");
    redirect(pr ? `/admin/leads/${result.id}?pr=${pr}#partner` : `/admin/leads/${result.id}`);
  }
  redirect(`/admin?add=${result.reason}#add-lead`);
}
