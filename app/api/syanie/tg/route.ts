import { bearerOf } from "@/lib/admin/github-oidc";
import { secretOk } from "@/lib/secret-ok";
import { SY_RELAY_MAX_BYTES, syRelayRequestOf, syRelayToken } from "@/lib/syanie/relay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Bot API для сайта «Сияние Севера»: с сервера клиники в России Telegram не
 * отвечает, поэтому запрос идёт сюда и отсюда в Telegram (lib/syanie/relay.ts).
 * Пропуск — DEVUZ_RELAY_TOKEN их сервера. Ответ Telegram — как есть.
 * Содержимое (заявки пациентов) не пишем ни в журнал, ни в базу.
 */
export async function POST(request: Request) {
  if (!secretOk(bearerOf(request.headers.get("authorization")), syRelayToken())) {
    return Response.json({ ok: false, description: "forbidden" }, { status: 403 });
  }
  const text = await request.text();
  if (text.length > SY_RELAY_MAX_BYTES) return Response.json({ ok: false, description: "too_big" }, { status: 413 });
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return Response.json({ ok: false, description: "bad_json" }, { status: 400 }); }
  const req = syRelayRequestOf(raw);
  if (typeof req === "string") return Response.json({ ok: false, description: `bad_${req}` }, { status: 400 });
  try {
    const r = await fetch(`https://api.telegram.org/bot${req.token}/${req.method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(15_000),
    });
    const body = await r.text();
    return new Response(body, { status: r.status, headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error("syanie-tg: Telegram не ответил", (e as Error)?.name);
    return Response.json({ ok: false, description: "telegram_unreachable" }, { status: 502 });
  }
}
