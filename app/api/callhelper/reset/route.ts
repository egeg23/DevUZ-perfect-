import { company } from "@/content/company";
import { normLogin } from "@/lib/callhelper/account";
import { RESET_IP_LIMIT, RESET_LOGIN_LIMIT, RESET_START } from "@/lib/callhelper/reset";
import { startReset } from "@/lib/callhelper/reset-store";
import { clientIp, rateLimit } from "@/lib/qualify/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * «Забыли пароль?» кабинета CallHelper (lib/callhelper/reset.ts). Здесь
 * только заявка: в ответ ссылка в бота студии, пароль меняется там, после
 * того как номер из Telegram совпал с номером кабинета. Ответ одинаков для
 * любой почты: по нему не узнать, есть ли такой кабинет.
 */
export async function POST(request: Request) {
  const ip = clientIp(request);
  if (!rateLimit(`ch-reset-ip:${ip}`, { limit: RESET_IP_LIMIT, windowMs: 10 * 60_000 }).ok) {
    return Response.json({ error: "rate" }, { status: 429, headers: NO_STORE });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400, headers: NO_STORE });
  }
  const login = normLogin(body?.login);
  if (!login) return Response.json({ error: "bad_login" }, { status: 400, headers: NO_STORE });
  if (!rateLimit(`ch-reset:${login}`, { limit: RESET_LOGIN_LIMIT, windowMs: 60 * 60_000 }).ok) {
    return Response.json({ error: "rate" }, { status: 429, headers: NO_STORE });
  }
  const token = await startReset(login);
  if (!token) return Response.json({ error: "down" }, { status: 503, headers: NO_STORE });
  return Response.json({ ok: true, bot: `${company.telegramUrl}?start=${RESET_START}${token}` }, { headers: NO_STORE });
}
