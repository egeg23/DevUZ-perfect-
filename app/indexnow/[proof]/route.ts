import { isValidKey } from "@/lib/indexnow";

// Compose передаёт ключ при запуске контейнера. Статическая сборка навсегда
// запоминала 404, хотя процесс уже отправлял поисковикам уведомления.
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ proof: string }> }) {
  const { proof } = await params;
  const key = process.env.INDEXNOW_KEY?.trim() ?? "";
  const headers = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };
  return isValidKey(key) && proof === key
    ? new Response(key, { headers })
    : new Response("not configured", { status: 404, headers });
}
