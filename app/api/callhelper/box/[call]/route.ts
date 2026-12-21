import { after } from "next/server";

import { boxRequest, sweepBox } from "@/lib/callhelper/box-archive-store";
import { clientIp, rateLimit } from "@/lib/qualify/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(request: Request, { params }: { params: Promise<{ call: string }> }) {
  if (!rateLimit(`ch-box:${clientIp(request)}`, { limit: 180, windowMs: 60_000 }).ok) return new Response(null, { status: 429 });
  const result = await boxRequest(request, (await params).call).catch(() => Response.json({ state: "offline" }, { status: 503 }));
  if (result.status === 202) after(() => sweepBox().catch(() => console.error("CallHelper Box: очередь недоступна")));
  return result;
}

export { handle as GET, handle as POST, handle as DELETE };
