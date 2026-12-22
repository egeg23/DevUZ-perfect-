import { NextResponse, type NextRequest } from "next/server";

import { currentStaff } from "@/lib/admin/guard";
import { tokenKey } from "@/lib/ads/crypto";
import { finishBoxDrive } from "@/lib/callhelper/box-drive";
import { BOX_OAUTH, ownerCode } from "@/lib/callhelper/box-oauth";
import { blockHref } from "@/lib/callhelper/owner-tabs";
import { siteUrl } from "@/lib/seo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ticket = request.cookies.get(BOX_OAUTH.ticket)?.value;
  const staff = ticket ? await currentStaff() : null;
  const key = staff?.role === "admin" ? await tokenKey() : null;
  const code = key && ownerCode(key, ticket, staff);
  const ok = code && await finishBoxDrive(code).catch(() => false);
  const back = NextResponse.redirect(`${siteUrl}${blockHref("box", { box: ok ? "ok" : "failed" })}`, 303);
  back.headers.set("Cache-Control", "no-store");
  back.headers.set("Referrer-Policy", "no-referrer");
  back.cookies.set(BOX_OAUTH.ticket, "", { httpOnly: true, secure: true, sameSite: "lax", maxAge: 0, path: BOX_OAUTH.finish });
  return back;
}
