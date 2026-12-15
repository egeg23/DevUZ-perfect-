import { bearerOf, verifyGithubOidc } from "@/lib/admin/github-oidc";
import { SY_OIDC, syRelayToken } from "@/lib/syanie/relay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Пропуск сервера «Сияния Севера» к пересылке Telegram. Только задаче «Сайт
 * Сияние Севера: сервер клиники» с main (пропуск GitHub): она кладёт его в
 * .env сервера клиники (DEVUZ_RELAY_TOKEN).
 */
export async function POST(request: Request) {
  const oidc = bearerOf(request.headers.get("authorization"));
  if (!oidc) return Response.json({ ok: false, why: "forbidden" }, { status: 403 });
  const check = await verifyGithubOidc(oidc, SY_OIDC);
  if (!check.ok) {
    console.error("syanie-relay: пропуск GitHub не принят", check.why);
    return Response.json({ ok: false, why: "forbidden" }, { status: 403 });
  }
  const token = syRelayToken();
  if (!token) return Response.json({ ok: false, why: "no_base" }, { status: 503 });
  return Response.json({ ok: true, token });
}
