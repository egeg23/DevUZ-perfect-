import { NextResponse, type NextRequest } from "next/server";

import { tokenKey } from "@/lib/ads/crypto";
import { BOX_OAUTH, boxTicket } from "@/lib/callhelper/box-oauth";
import { blockHref } from "@/lib/callhelper/owner-tabs";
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
    const ticket = provider === "google" && key && boxTicket(key, url.searchParams, request.cookies.get(BOX_OAUTH.state)?.value);
    const response = NextResponse.redirect(siteUrl + (ticket ? BOX_OAUTH.finish : blockHref("box", { box: "failed" })), 303);
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    const flags = { httpOnly: true, secure: true, sameSite: "lax" as const };
    response.cookies.set(BOX_OAUTH.state, "", { ...flags, path: BOX_OAUTH.callback, maxAge: 0 });
    if (ticket) response.cookies.set(BOX_OAUTH.ticket, ticket, { ...flags, path: BOX_OAUTH.finish, maxAge: BOX_OAUTH.seconds });
    return response;
  }
  const go = (result: string) => Response.redirect(siteUrl + (state?.kind === "devuz" ? blockHref("storage", { storage: result }) : `/ru/callhelper/cabinet?storage=${result}`), 303);
  if (provider !== "google" && provider !== "yandex") return go("failed");
  if (!state) return go("expired");
  const code = url.searchParams.get("code");
  if (!code) return go("denied");
  return go(await finishLink(provider, state, code));
}
