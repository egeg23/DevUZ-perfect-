import { SY_HOOK_MAX_BYTES, SY_HOOK_TARGET, hookSecretOk } from "@/lib/syanie/relay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SECRET = "x-telegram-bot-api-secret-token";

/**
 * Обновления бота «Сияния Севера»: Telegram шлёт их сюда, мы — на сайт клиники
 * (адрес задан в коде, не в запросе). Секрет вебхука сверяет сам сайт клиники;
 * ответ клиники — Telegram, чтобы при сбое он повторил.
 */
export async function POST(request: Request) {
  const secret = request.headers.get(SECRET);
  if (!hookSecretOk(secret)) return Response.json({ ok: false }, { status: 403 });
  const text = await request.text();
  if (text.length > SY_HOOK_MAX_BYTES) return Response.json({ ok: false }, { status: 413 });
  try {
    const r = await fetch(SY_HOOK_TARGET, {
      method: "POST",
      headers: { "Content-Type": "application/json", [SECRET]: secret as string },
      body: text,
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
    return Response.json({ ok: r.ok }, { status: r.ok ? 200 : r.status === 403 ? 403 : 502 });
  } catch (e) {
    console.error("syanie-tg-hook: сайт клиники не ответил", (e as Error)?.name);
    return Response.json({ ok: false }, { status: 502 });
  }
}
