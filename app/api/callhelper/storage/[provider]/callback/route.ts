import type { NextRequest } from "next/server";

import { currentStaff } from "@/lib/admin/guard";
import { finishBoxDrive } from "@/lib/callhelper/box-drive";
import { tokenKey } from "@/lib/ads/crypto";
import { finishLink, verifyLinkState } from "@/lib/callhelper/rec-storage-store";
import { siteUrl } from "@/lib/seo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Возврат от Google или Яндекса после «Подключить диск» (записи разговоров в
 * облако, rec-storage.ts). Кто просил — в подписанном `state`: диск
 * колл-центра (кабинет) или хранилище DevUz (владелец в панели). Код меняется
 * на ключ, ключ ложится зашифрованным; человек возвращается туда, откуда ушёл.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const provider = (await params).provider;
  const url = new URL(request.url);
  const key = await tokenKey();
  const state = key ? verifyLinkState(url.searchParams.get("state") ?? "", key) : null;
  if (state?.kind === "box") {
    const staff = await currentStaff();
    const code = url.searchParams.get("code");
    const ok = provider === "google" && staff?.role === "admin" && staff.id === state.staffId && code &&
      request.cookies.get("ch_box_state")?.value === url.searchParams.get("state") &&
      await finishBoxDrive(code).catch(() => false);
    return Response.redirect(`${siteUrl}/admin/callhelper?box=${ok ? "ok" : "failed"}#box`, 303);
  }
  const back = state?.kind === "devuz" ? `${siteUrl}/admin/callhelper` : `${siteUrl}/ru/callhelper/cabinet`;
  const go = (result: string) => Response.redirect(`${back}?storage=${result}${state?.kind === "devuz" ? "#storage" : ""}`, 303);
  if (provider !== "google" && provider !== "yandex") return go("failed");
  if (!state) return go("expired");
  const code = url.searchParams.get("code");
  if (!code) return go("denied");
  return go(await finishLink(provider, state, code));
}
