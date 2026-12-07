import type { NextRequest } from "next/server";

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
  const back = state?.kind === "devuz" ? `${siteUrl}/admin/callhelper` : `${siteUrl}/ru/callhelper/cabinet`;
  const go = (result: string) => Response.redirect(`${back}?storage=${result}${state?.kind === "devuz" ? "#storage" : ""}`, 303);
  if (provider !== "google" && provider !== "yandex") return go("failed");
  if (!state) return go("expired");
  const code = url.searchParams.get("code");
  if (!code) return go("denied");
  return go(await finishLink(provider, state, code));
}
