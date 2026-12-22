import { LOGIN_TRIES, loginOf, sessionCookie, sessionCookieGone, sessionFromCookie } from "@/lib/callhelper/account";
import { loginWithKey, loginWithPassword, logout } from "@/lib/callhelper/account-store";
import { keyLooksRight } from "@/lib/callhelper/orgs";
import { clientIp, rateLimit } from "@/lib/qualify/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Вход в кабинет CallHelper (account.ts): почтой или номером телефона и паролем или, пока пароля
 * нет, ключом колл-центра. В ответ — кука сессии, сам ключ в браузере не
 * хранится. DELETE — выход.
 */
const NO_STORE = { "Cache-Control": "no-store" };
const secureOf = (request: Request) => !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.get("host") ?? "");

export async function POST(request: Request) {
  const ip = clientIp(request);
  if (!rateLimit(`ch-login-ip:${ip}`, { limit: LOGIN_TRIES * 3, windowMs: 10 * 60_000 }).ok) {
    return Response.json({ error: "rate" }, { status: 429, headers: NO_STORE });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400, headers: NO_STORE });
  }
  const key = typeof body?.key === "string" ? body.key.trim() : "";
  let result;
  if (key) {
    if (!keyLooksRight(key)) return Response.json({ error: "wrong" }, { status: 401, headers: NO_STORE });
    result = await loginWithKey(key);
  } else {
    const login = loginOf(body?.login);
    if (!login || typeof body?.password !== "string") return Response.json({ error: "wrong" }, { status: 401, headers: NO_STORE });
    if (!rateLimit(`ch-login:${login}`, { limit: LOGIN_TRIES, windowMs: 10 * 60_000 }).ok) {
      return Response.json({ error: "rate" }, { status: 429, headers: NO_STORE });
    }
    result = await loginWithPassword(login, body.password);
  }
  if ("error" in result) {
    const status = result.error === "down" ? 503 : result.error === "wrong" ? 401 : 403;
    return Response.json({ error: result.error }, { status, headers: NO_STORE });
  }
  return Response.json({ ok: true }, { headers: { ...NO_STORE, "Set-Cookie": sessionCookie(result.token, secureOf(request)) } });
}

export async function DELETE(request: Request) {
  const token = sessionFromCookie(request.headers.get("cookie"));
  if (token) await logout(token);
  return Response.json({ ok: true }, { headers: { ...NO_STORE, "Set-Cookie": sessionCookieGone(secureOf(request)) } });
}
