"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requestIp, requireStaff } from "@/lib/admin/global-guard";
import { canSee } from "@/lib/admin/roles";
import { dropJob } from "@/lib/careers/store";
import { dropCandidate, reviewResume } from "@/lib/hiring/store";

/**
 * Разбор резюме доступен нанимающим, и только им.
 *
 * Владелец: «доступен руководителям и мне для использования, не менеджерам».
 * Меню такую вкладку менеджеру не покажет, но меню — это украшение: адрес
 * можно набрать руками, а действие вызвать и вовсе без страницы. Право
 * проверяется здесь, в каждом действии.
 */
async function requireHiring() {
  const staff = await requireStaff();
  if (!canSee(staff.role, "/admin/candidates")) redirect("/admin");
  return staff;
}

/**
 * Причина — кодом: фразу страница берёт из словаря на языке сотрудника.
 * Пояснение (ответ модели, что нашлось в разборе) — отдельным параметром как
 * есть.
 */
function failed(code: string, detail?: string): URLSearchParams {
  const params = new URLSearchParams({ e: code });
  if (detail) params.set("d", detail.slice(0, 300));
  return params;
}

export async function reviewResumeAction(formData: FormData) {
  const staff = await requireHiring();

  const file = formData.get("resume");
  const role = String(formData.get("role") ?? "").trim();

  if (!(file instanceof File) || file.size === 0) {
    redirect("/admin/candidates?e=no_file");
  }
  if (!role) {
    redirect("/admin/candidates?e=no_role");
  }

  const result = await reviewResume({
    bytes: await file.arrayBuffer(),
    role: role.slice(0, 200),
    staff,
    ip: await requestIp(),
  });

  revalidatePath("/admin/candidates");
  redirect(
    result.ok
      ? `/admin/candidates?open=${result.id}#k-${result.id}`
      : `/admin/candidates?${failed(result.why, result.detail)}`,
  );
}

export async function dropCandidateAction(formData: FormData) {
  const staff = await requireHiring();
  await dropCandidate(String(formData.get("candidate") ?? ""), staff, await requestIp());
  revalidatePath("/admin/candidates");
  redirect("/admin/candidates");
}

/** Убрать отклик «Работа у нас» из списка (lib/careers/store.ts). */
export async function dropJobAction(formData: FormData) {
  const staff = await requireHiring();
  await dropJob(String(formData.get("job") ?? ""), staff, await requestIp());
  revalidatePath("/admin/candidates");
  redirect("/admin/candidates#jobs");
}
