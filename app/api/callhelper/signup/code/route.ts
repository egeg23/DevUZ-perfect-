import { passwordProblem, sessionCookie } from "@/lib/callhelper/account";
import { cleanCode, signupToken } from "@/lib/callhelper/signup";
import { confirmSignup } from "@/lib/callhelper/signup-store";
import { clientIp, rateLimit } from "@/lib/qualify/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const secureOf = (request: Request) => !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.get("host") ?? "");

/**
 * Последний шаг регистрации CallHelper (lib/callhelper/signup.ts): код из
 * бота и свой пароль → кабинет с логином-номером, ключ для расширения один
 * раз и сессия кукой. Пароль проверяется до кода: слабый пароль попытку не тратит.
 */
export async function POST(request: Request) {
  const fail = (error: string, status: number) => Response.json({ error }, { status, headers: NO_STORE });
  if (!rateLimit(`callhelper-code:${clientIp(request)}`, { limit: 20, windowMs: 10 * 60_000 }).ok) return fail("rate_limited", 429);
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return fail("invalid_json", 400);
  }
  const token = signupToken(body.token);
  if (!token) return fail("stale", 400);
  const code = cleanCode(body.code);
  if (!code) return fail("code", 400);
  const password = String(body.password ?? "");
  const weak = passwordProblem(password);
  if (weak) return fail(weak, 400);

  const done = await confirmSignup(token, code, password);
  if (!done.ok) return fail(done.reason, done.reason === "failed" ? 502 : done.reason === "closed" ? 403 : 400);
  return Response.json(
    { ok: true, key: done.key, login: `+${done.phone}`, entered: Boolean(done.session) },
    { headers: { ...NO_STORE, ...(done.session ? { "Set-Cookie": sessionCookie(done.session, secureOf(request)) } : {}) } },
  );
}
