import { protoPagePath } from "@/lib/proto/pages";
import { servePromo } from "@/lib/proto/promo-store";
import { serveProto, unlockProto } from "@/lib/proto/serve";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ token: string; page?: string[] }> };

/** Новый адрес макета. Пароль, черновики, вложенные страницы и журнал общие с /proto. */
export async function GET(request: Request, { params }: Context) {
  const { token, page = [] } = await params;
  if (page.length === 2 && page[0] === "promo") return servePromo(request, token, page[1]);
  const path = page.length ? protoPagePath(page) : "";
  if (path === null) return new Response(null, { status: 404 });
  return serveProto(request, token, path);
}

export async function POST(request: Request, { params }: Context) {
  const { token, page = [] } = await params;
  const path = page.length ? protoPagePath(page) : "";
  if (path === null) return new Response(null, { status: 404 });
  return unlockProto(request, token, path);
}
