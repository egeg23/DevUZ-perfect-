import { JOB_DAY_CAP, JOB_IP_LIMIT, parseApply } from "@/lib/careers/apply";
import { saveJob, tellJob } from "@/lib/careers/store";
import { clientIp, rateLimit } from "@/lib/qualify/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Анкета «Работа у нас» с сайта. Не лид: пишется в `stats_snapshots` и уходит
 * владельцу и руководителю в бот (lib/careers). Поле `website` — ловушка для
 * ботов: заполнено — отвечаем «ок» и молчим.
 */
export async function POST(request: Request) {
  const limit = rateLimit(`careers:${clientIp(request)}`, { limit: JOB_IP_LIMIT, windowMs: 10 * 60 * 1000 });
  if (!limit.ok) {
    return Response.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  if (body && typeof body === "object" && String((body as { website?: unknown }).website ?? "").trim()) {
    return Response.json({ ok: true });
  }

  const parsed = parseApply(body);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

  const day = rateLimit("careers:all", { limit: JOB_DAY_CAP, windowMs: 24 * 3600 * 1000 });
  if (!day.ok) return Response.json({ error: "rate_limited" }, { status: 429 });

  const row = await saveJob(parsed.entry);
  if (!row) return Response.json({ error: "save_failed" }, { status: 502 });
  try {
    // Ночью карточка не уходит: её утром дошлёт свип (sendPendingJobs).
    await tellJob(row.key);
  } catch (error) {
    console.error("careers: карточка владельцу", error);
  }
  return Response.json({ ok: true });
}
