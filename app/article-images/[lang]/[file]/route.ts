import { diagrams } from "@/content/article-diagrams";
import { renderDiagram } from "@/lib/marketing/render-diagram";

// Все допустимые адреса известны до выхода статьи. Роботу отдаём готовый PNG.
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return [...diagrams.keys()].map((path) => {
    const [, , lang, file] = path.split("/");
    return { lang, file };
  });
}

export async function GET(_req: Request, { params }: { params: Promise<{ lang: string; file: string }> }) {
  const { lang, file } = await params;
  const diagram = diagrams.get(`/article-images/${lang}/${file}`);
  return diagram ? renderDiagram(diagram) : new Response(null, { status: 404 });
}
