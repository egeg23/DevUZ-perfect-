export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// First rollout is form-only. Neither environment variables nor Compose
// overrides may activate this image. Change only in the separately reviewed
// activation PR after runtime region, API credentials and data approval.
const SITE_CHAT_RELEASE_APPROVED: boolean = false;

export async function POST(request: Request) {
  if (!SITE_CHAT_RELEASE_APPROVED) {
    return Response.json({ error: "chat_disabled" }, { status: 503 });
  }
  const { handleWebsiteChat } = await import("@/lib/qualify/website-chat-handler");
  return handleWebsiteChat(request);
}
