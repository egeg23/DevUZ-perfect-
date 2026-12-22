import { sessionFromCookie } from "@/lib/callhelper/account";
import { handleApi } from "@/lib/callhelper/api";
import { IMPORT_MAX_BYTES } from "@/lib/callhelper/script";
import { apiStoreFor } from "@/lib/callhelper/api-store";
import { regionOpen } from "@/lib/callhelper/regions-store";
import { clientIp, rateLimit } from "@/lib/qualify/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * DevUz CallHelper API v1 (lib/callhelper/api.ts): расширение браузера
 * оператора и чужие программы ходят сюда с ключом колл-центра, поэтому
 * запросы с любых адресов разрешены: доступ решает ключ. Кабинет на нашем
 * сайте ходит с кукой сессии (account.ts): чужой сайт её не пришлёт
 * (SameSite=Lax, а `*` в CORS куки не пускает), а меняющий запрос с кукой
 * принимается только со своего адреса (Origin).
 */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host || new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
};

const MAX_JSON = 200_000;
const MAX_AUDIO = 700_000;
/** Файл сценария (`scripts/import`): до 2 МБ, лишнее отклоняет разбор словами («too_big»). */
const MAX_FILE = IMPORT_MAX_BYTES + 64 * 1024;

async function run(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  // Перебор ключей с одного адреса: неверный ключ тоже стоит запроса в базу.
  const flood = rateLimit(`callhelper-api-ip:${clientIp(request)}`, { limit: 1200, windowMs: 60_000 });
  if (!flood.ok) return Response.json({ error: "rate" }, { status: 429, headers: CORS });

  const { path } = await params;
  const url = new URL(request.url);
  const length = Number(request.headers.get("content-length") ?? 0);
  const maxBody = path?.[0] === "scripts" && path?.[1] === "import" ? MAX_FILE : MAX_AUDIO;
  if (length > maxBody) return Response.json({ error: "too_big" }, { status: 413, headers: CORS });

  const auth = request.headers.get("authorization");
  let session = auth ? null : sessionFromCookie(request.headers.get("cookie"));
  if (session && request.method !== "GET" && !sameOrigin(request)) session = null;

  const reply = await handleApi(
    {
      session,
      method: request.method,
      path,
      query: url.searchParams,
      auth,
      regionOpen: () => regionOpen(request.headers),
      async json() {
        const text = await request.text();
        if (text.length > MAX_JSON) throw new Error("too_big");
        return text ? JSON.parse(text) : {};
      },
      stream: request.body ? () => request.body as unknown as AsyncIterable<Uint8Array> : undefined,
      async bytes() {
        const buf = new Uint8Array(await request.arrayBuffer());
        return buf.byteLength > maxBody ? new Uint8Array(maxBody + 1) : buf;
      },
    },
    apiStoreFor(request.headers),
  );
  // Выгрузка итогов файлом (CSV для Excel): имя файла — латиница и цифры, его собирает код.
  if (reply.file) {
    return new Response(reply.file.text, {
      status: reply.status,
      headers: { ...CORS, "Content-Type": reply.file.type, "Content-Disposition": `attachment; filename="${reply.file.name.replace(/[^A-Za-z0-9._-]/g, "")}"` },
    });
  }
  if (reply.stream) return new Response(ndjson(reply.stream), { status: reply.status, headers: { ...CORS, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" } });
  return Response.json(reply.body, { status: reply.status, headers: CORS });
}

/** Ответ строками JSON: расширение читает их по мере прихода. Клиент ушёл — поток закрывается, распознавание бросается. */
function ndjson(events: AsyncIterable<unknown>): ReadableStream<Uint8Array> {
  const iterator = events[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`));
      } catch {
        controller.close();
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}

export { run as GET, run as POST, run as PUT, run as DELETE };

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
