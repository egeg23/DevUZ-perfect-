"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { requestIp, requireAdmin, requireStaff } from "@/lib/admin/guard";
import { orderFromForm } from "@/lib/admin/mockup-order";
import { currentOffice, withOffice, type Office } from "@/lib/admin/office-context";
import { actOnTask, afterAct, afterEdit, createTasks, deliverAssignment, editTask, taskById } from "@/lib/admin/task-store";
import {
  QUICK_DUES,
  isMove,
  messageWindow,
  movedDue,
  parseLocalInput,
  quickDue,
  type QuickDue,
  type TaskAction,
} from "@/lib/admin/tasks";
import { serviceClient } from "@/lib/supabase";
import type { taskNoticeDict } from "@/content/admin-panel/tasks";

/**
 * Действия блока «Задачи» в разделе «Задачи» и на карточке проекта.
 *
 * Итог едет обратно кодом `?t=` в адресе, как у остальных действий панели:
 * после редиректа состояние в памяти теряется, а параметр переживает и
 * перезагрузку. Текст по коду — в словаре (content/admin-panel/tasks.ts).
 * Куда вернуться — поле `back`: раздел «Задачи» или карточка проекта.
 */

type NoticeCode = keyof typeof taskNoticeDict;

const TASKS = "/admin/tasks";

/** На момент отправки ответ уже отдан. Запомним офис из проверенной сессии заранее. */
async function afterInOffice(send: () => Promise<void>): Promise<void> {
  const office = await currentOffice();
  after(() => withOffice(office, send));
}

/** Вернуться можно только в панель: в раздел «Задачи», на страницу задачи или в карточку проекта. */
function backPath(formData: FormData): string {
  const raw = String(formData.get("back") ?? "");
  return /^\/admin\/(projects|tasks)\/[0-9a-f-]{36}$/i.test(raw) ? raw : TASKS;
}

function back(formData: FormData, code: NoticeCode): never {
  const path = backPath(formData);
  revalidatePath(path);
  const keep = path === TASKS ? keepFilters(formData) : "";
  redirect(`${path}?t=${code}${keep}#tasks`);
}

/** Фильтр блока («Группировать», «Проект») переживает нажатие кнопки. */
function keepFilters(formData: FormData): string {
  const out = new URLSearchParams();
  for (const key of ["tg", "tf"]) {
    const value = String(formData.get(key) ?? "");
    if (/^[a-z0-9-]{1,40}$/i.test(value)) out.set(key, value);
  }
  const query = out.toString();
  return query ? `&${query}` : "";
}

const REASON: Record<string, NoticeCode> = {
  title: "title",
  body: "body",
  assignee: "assignee",
  no_assignee: "noAssignee",
  project: "project",
  past: "past",
  far: "far",
  not_yours: "notYours",
  closed: "closed",
  taken: "alreadyTaken",
  changed: "changed",
  gone: "closed",
  offline: "offline",
  failed: "failedTry",
  unchanged: "unchanged",
  mockup: "mockup",
  mockup_client: "mockupClientBad",
  mockup_site: "mockupSiteBad",
};

/** Срок из формы: быстрый вариант, своя дата (по времени офиса) или без срока. */
function dueFrom(formData: FormData, now: Date, office?: Office | null): Date | null | "bad" {
  const kind = String(formData.get("due") ?? "");
  if (kind === "none") return null;
  if ((QUICK_DUES as readonly string[]).includes(kind)) return quickDue(kind as QuickDue, now, office);
  return parseLocalInput(String(formData.get("due_at") ?? ""), office) ?? "bad";
}

export async function createTaskAction(formData: FormData) {
  const staff = await requireStaff();
  const now = new Date();
  const due = dueFrom(formData, now, staff.office);
  if (due === "bad") back(formData, "past");
  const project = String(formData.get("project") ?? "");

  // «Кому» — галочки: одному или нескольким сразу, каждому своя задача.
  const result = await createTasks(
    {
      title: String(formData.get("title") ?? ""),
      body: String(formData.get("body") ?? ""),
      assigneeIds: formData.getAll("assignee").map(String),
      due,
      projectId: project || null,
      order: orderFromForm((name) => (formData.get(name) === null ? null : String(formData.get(name)))),
    },
    staff,
    await requestIp(),
    now,
  );
  if (!result.ok) back(formData, REASON[result.reason] ?? "failedTry");

  const { tasks, missed } = result;
  const many = tasks.length > 1;
  const others = tasks.filter((task) => task.assignee_id !== staff.id);
  // В одной постановке владельца могут быть исполнители из двух офисов.
  // Ночные назначения останутся в очереди до утра своего офиса.
  const ready = others.filter((task) => messageWindow(now, task.office));
  if (ready.length) await afterInOffice(() => deliverAll(ready));
  if (missed) back(formData, "createdPartly");
  if (ready.length === others.length) back(formData, many ? "createdMany" : "created");
  back(formData, many ? "createdManyLater" : "createdLater");
}

async function deliverAll(tasks: readonly { id: string }[]): Promise<void> {
  for (const task of tasks) {
    await deliverAssignment(task.id).catch((error) => console.error("задачи: сообщение исполнителю", error));
  }
}

const DONE_CODE: Record<TaskAction, NoticeCode> = {
  take: "taken",
  done: "done",
  failed: "failed",
  move: "moved",
  cancel: "cancelled",
};

/** «Взять в работу», «Сделано», «Не сделано», «Перенести срок», «Отменить задачу». */
export async function taskAction(formData: FormData) {
  const staff = await requireStaff();
  const now = new Date();
  const id = String(formData.get("task") ?? "");
  const action = String(formData.get("action") ?? "");

  let kind: TaskAction;
  let newDue: Date | undefined;
  if (action === "take" || action === "done" || action === "failed" || action === "cancel") {
    kind = action;
  } else if (isMove(action) || action === "custom") {
    kind = "move";
    if (action === "custom") {
      newDue = parseLocalInput(String(formData.get("due_at") ?? ""), staff.office) ?? undefined;
    } else {
      const task = await taskById(id);
      if (!task) back(formData, "closed");
      newDue = movedDue(action, task.due_at ? new Date(task.due_at) : null, now, staff.office);
    }
    if (!newDue) back(formData, "past");
  } else {
    back(formData, "failedTry");
  }

  const result = await actOnTask(id, staff, kind, { ip: await requestIp(), via: "panel", newDue }, now);
  if (!result.ok) back(formData, REASON[result.reason] ?? "failedTry");

  await afterInOffice(async () => {
    await afterAct(result.task, result.eventId).catch((error) => console.error("задачи: после действия", error));
  });
  back(formData, DONE_CODE[kind]);
}

/**
 * «Изменить» → «Сохранить»: название, описание, проект, исполнитель.
 * Править может только тот, кто поставил (canEdit), — проверяет editTask.
 */
export async function editTaskAction(formData: FormData) {
  const staff = await requireStaff();
  const now = new Date();
  const result = await editTask(
    String(formData.get("task") ?? ""),
    staff,
    {
      title: String(formData.get("title") ?? ""),
      body: String(formData.get("body") ?? ""),
      projectId: String(formData.get("project") ?? "") || null,
      assigneeId: String(formData.get("assignee") ?? ""),
    },
    await requestIp(),
    now,
  );
  if (!result.ok) back(formData, REASON[result.reason] ?? "failedTry");

  await afterInOffice(async () => {
    await afterEdit(result, now).catch((error) => console.error("задачи: после правки", error));
  });
  // Себе бот о задаче не пишет — «передана» тут нечего сообщать.
  if (!result.changes.assignee || result.task.assignee_id === staff.id) back(formData, "edited");
  back(formData, messageWindow(now, result.task.office) ? "editedNew" : "editedNewLater");
}


/** Только владелец. RPC повторно проверяет роли, офис и старую версию под блокировкой. */
export async function recoverTaskAction(formData: FormData) {
  const staff = await requireAdmin();
  if (staff.office !== "all" || (await currentOffice()) !== "all") back(formData, "notYours");
  const task = String(formData.get("task") ?? "");
  const previous = String(formData.get("previous") ?? "");
  const assignee = String(formData.get("assignee") ?? "");
  const version = String(formData.get("version") ?? "");
  if (![task, previous, assignee].every((id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
    || !Number.isFinite(Date.parse(version))) back(formData, "failedTry");

  const db = serviceClient();
  if (!db) back(formData, "offline");
  const { data, error } = await db.rpc("recover_office_task", {
    p_actor: staff.id, p_task: task, p_previous: previous, p_version: version, p_assignee: assignee,
  });
  if (error) back(formData, "failedTry");
  if (data !== true) back(formData, "changed");
  revalidatePath(TASKS);
  back(formData, assignee === staff.id ? "taken" : "recovered");
}
