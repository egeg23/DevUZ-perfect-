"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requestIp, requireSection } from "@/lib/admin/guard";
import { publishTenchatNow, publishVcruNow, savePostizKey, saveTenchatKey, saveTgChannel, saveVcruLogin, saveVkKey } from "@/lib/outside/auto-store";
import { markPublished, setPublisher, skipPost } from "@/lib/outside/store";

/** Результат — `?r=` на странице раздела; экран остаётся на месте (KeepPlace). */
function back(result: string): never {
  revalidatePath("/admin/outside");
  redirect(`/admin/outside?r=${encodeURIComponent(result)}`);
}

/** «Опубликовал» — любой, кому открыт раздел; ссылка — только с адреса этой площадки. */
export async function publishOutsideAction(formData: FormData) {
  const staff = await requireSection("/admin/outside");
  back(await markPublished(staff, String(formData.get("post") ?? ""), String(formData.get("url") ?? ""), await requestIp()));
}

/** «Пропустить» — черновик не нужен, площадке на следующей неделе новый. */
export async function skipOutsideAction(formData: FormData) {
  const staff = await requireSection("/admin/outside");
  back(await skipPost(staff, String(formData.get("post") ?? ""), await requestIp()));
}

/** «Кто публикует» — руководитель и владелец (проверка в setPublisher). */
export async function publisherOutsideAction(formData: FormData) {
  const staff = await requireSection("/admin/outside");
  const chosen = String(formData.get("publisher") ?? "").trim();
  back(await setPublisher(staff, chosen || null, await requestIp()));
}

/** «Сохранить и проверить» ключ Postiz — руководитель и владелец (проверка в savePostizKey). */
export async function postizKeyOutsideAction(formData: FormData) {
  const staff = await requireSection("/admin/outside");
  const result = await savePostizKey(staff, String(formData.get("key") ?? ""), await requestIp());
  back(result === "ok" ? "keyok" : result === "bad" ? "keybad" : result);
}

/** «Сохранить и проверить» канал Telegram — руководитель и владелец (проверка в saveTgChannel). */
export async function tgChannelOutsideAction(formData: FormData) {
  const staff = await requireSection("/admin/outside");
  const result = await saveTgChannel(staff, String(formData.get("channel") ?? ""), await requestIp());
  back(result === "ok" ? "tgok" : result === "bad" ? "tgbad" : result);
}

/** «Сохранить и проверить» ключ сообщества ВКонтакте — руководитель и владелец (проверка в saveVkKey). */
export async function vkKeyOutsideAction(formData: FormData) {
  const staff = await requireSection("/admin/outside");
  const result = await saveVkKey(staff, String(formData.get("key") ?? ""), await requestIp());
  back(result === "ok" ? "vkok" : result === "bad" ? "vkbad" : result);
}

/** «Сохранить и проверить» вход vc.ru — руководитель и владелец (проверка в saveVcruLogin). */
export async function vcruLoginOutsideAction(formData: FormData) {
  const staff = await requireSection("/admin/outside");
  const result = await saveVcruLogin(staff, String(formData.get("email") ?? ""), String(formData.get("password") ?? ""), await requestIp());
  back(result === "ok" ? "vcruloginok" : result === "bad" ? "vcruloginbad" : result);
}

/** «Опубликовать на vc.ru» у черновика — любой, кому открыт раздел (проверка в publishVcruNow). */
export async function vcruPublishOutsideAction(formData: FormData) {
  const staff = await requireSection("/admin/outside");
  back(await publishVcruNow(staff, String(formData.get("post") ?? ""), await requestIp()));
}

/** «Сохранить и проверить» ключ сессии Tenchat — руководитель и владелец (проверка в saveTenchatKey). */
export async function tenchatKeyOutsideAction(formData: FormData) {
  const staff = await requireSection("/admin/outside");
  const result = await saveTenchatKey(staff, String(formData.get("key") ?? ""), await requestIp());
  back(result === "ok" ? "tenchatkeyok" : result === "bad" ? "tenchatkeybad" : result);
}

/** «Опубликовать в Tenchat» у черновика — любой, кому открыт раздел (проверка в publishTenchatNow). */
export async function tenchatPublishOutsideAction(formData: FormData) {
  const staff = await requireSection("/admin/outside");
  back(await publishTenchatNow(staff, String(formData.get("post") ?? ""), await requestIp()));
}
