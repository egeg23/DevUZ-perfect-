export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Открыт владельцем 13.12.2026: «Восстанови все функции которые работали
// через апи». Что отвечает — решает handler: разрешённый OpenAI, иначе Claude
// по секрету SITE_CHAT_MODEL, иначе 503 и форма заявки.
const SITE_CHAT_RELEASE_APPROVED: boolean = true;

export async function POST(request: Request) {
  if (!SITE_CHAT_RELEASE_APPROVED) {
    return Response.json({ error: "chat_disabled" }, { status: 503 });
  }
  const { handleWebsiteChat } = await import("@/lib/qualify/website-chat-handler");
  return handleWebsiteChat(request);
}
