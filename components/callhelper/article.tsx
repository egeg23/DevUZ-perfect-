import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import type { ArticleBlock } from "@/content/callhelper-articles";

/**
 * Блоки статьи CallHelper (content/callhelper-articles.ts). Текст — простая
 * разметка: `**жирный**` и `[ссылка](/ru/...)`, ссылки только на свой сайт.
 * Серверный компонент: скриптов у статьи нет.
 */
const TOKEN = /(\*\*[^*]+\*\*|\[[^\]]+\]\(\/[^)\s]*\))/g;

export function inline(text: string): ReactNode[] {
  return text.split(TOKEN).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <b key={i} className="font-semibold text-white">{part.slice(2, -2)}</b>;
    const link = /^\[([^\]]+)\]\((\/[^)\s]*)\)$/.exec(part);
    if (link) return <Link key={i} href={link[2]} className="text-green underline decoration-green/40 underline-offset-4 transition-colors hover:decoration-green">{link[1]}</Link>;
    return part;
  });
}

/** Текст без разметки: описания, разметка для поисковиков, версия для агентов. */
export function plain(text: string): string {
  return text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\(\/[^)\s]*\)/g, "$1");
}

function Side({ tone, label, side }: { tone: "before" | "after"; label: string; side: { img: string; alt: string; title: string; points: readonly string[] } }) {
  const after = tone === "after";
  return (
    <figure className={`overflow-hidden rounded-2xl border ${after ? "border-green/45 bg-green/[0.05]" : "border-line bg-surface/60"}`}>
      <div className="relative">
        <Image src={side.img} alt={side.alt} width={1200} height={800} sizes="(min-width: 768px) 420px, 100vw" className="block h-auto w-full" />
        <span className={`absolute left-3 top-3 rounded-full px-3 py-1 font-mono text-[0.68rem] uppercase tracking-[0.2em] ${after ? "bg-green text-ink" : "bg-ink/80 text-white"}`}>{label}</span>
      </div>
      <figcaption className="p-5">
        <b className="block text-[1.02rem] text-white">{side.title}</b>
        <ul className="mt-3 grid gap-2">
          {side.points.map((point) => (
            <li key={point} className="flex gap-2.5 text-[0.93rem] leading-snug text-white/75">
              <span aria-hidden="true" className={`mt-0.5 shrink-0 ${after ? "text-green" : "text-white/40"}`}>{after ? "✓" : "×"}</span>
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}

export function ArticleBlocks({ blocks, labels }: { blocks: readonly ArticleBlock[]; labels: { before: string; after: string } }) {
  return (
    <>
      {blocks.map((block, i) => {
        switch (block.kind) {
          case "h2":
            return <h2 key={i} id={block.id} className="mt-12 scroll-mt-28 font-display text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold leading-tight text-white">{block.text}</h2>;
          case "p":
            return <p key={i} className="mt-5 text-[1.04rem] leading-relaxed text-white/80">{inline(block.text)}</p>;
          case "list":
            return (
              <ul key={i} className="mt-5 grid gap-2.5">
                {block.items.map((item) => (
                  <li key={item} className="flex gap-3 text-[1.02rem] leading-relaxed text-white/80">
                    <span aria-hidden="true" className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-green" />
                    <span>{inline(item)}</span>
                  </li>
                ))}
              </ul>
            );
          case "steps":
            return (
              <ol key={i} className="mt-6 grid gap-3">
                {block.items.map((step, n) => (
                  <li key={step.t} className="flex gap-4 rounded-2xl border border-line bg-surface/60 p-4">
                    <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full border border-green/50 font-mono text-[0.85rem] text-green">{n + 1}</span>
                    <span>
                      <b className="text-white">{step.t}</b>
                      <span className="mt-1 block text-[0.95rem] leading-relaxed text-white/75">{inline(step.d)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            );
          case "compare":
            return (
              <div key={i} className="mt-7">
                <div className="grid gap-4 md:grid-cols-2">
                  <Side tone="before" label={labels.before} side={block.before} />
                  <Side tone="after" label={labels.after} side={block.after} />
                </div>
                {block.note ? <p className="mt-3 text-[0.82rem] leading-relaxed text-white/50">{block.note}</p> : null}
              </div>
            );
          case "shot":
            return (
              <figure key={i} className="mt-7 overflow-hidden rounded-2xl border border-line bg-surface/60">
                {/* Снимок панели оператора вертикальный: во всю ширину он занял бы два экрана. */}
                <Image src={block.img} alt={block.alt} width={block.width} height={block.height} sizes={block.height > block.width ? "380px" : "(min-width: 768px) 720px, 100vw"} className={`block h-auto w-full ${block.height > block.width ? "mx-auto max-w-[380px]" : ""}`} />
                <figcaption className="px-5 py-3 text-[0.88rem] leading-relaxed text-white/60">{block.caption}</figcaption>
              </figure>
            );
          case "table":
            return (
              <div key={i} className="mt-6">
                {/* Телефон: строка таблицы карточкой, иначе третий столбец уезжает за экран. */}
                <div className="grid gap-3 md:hidden">
                  {block.rows.map((row) => (
                    <div key={row[0]} className="rounded-2xl border border-line bg-surface/60 p-4">
                      <b className="text-[1rem] text-white">{row[0]}</b>
                      <dl className="mt-2 grid gap-2">
                        {row.slice(1).map((cell, c) => (
                          <div key={c}>
                            <dt className="font-mono text-[0.62rem] uppercase tracking-[0.18em] text-white/45">{block.head[c + 1]}</dt>
                            <dd className="mt-0.5 text-[0.95rem] leading-snug text-white/80">{inline(cell)}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-x-auto rounded-2xl border border-line md:block">
                  <table className="w-full border-collapse text-left text-[0.93rem]">
                    <thead>
                      <tr className="bg-surface">
                        {block.head.map((cell, c) => (
                          <th key={c} scope="col" className="px-4 py-3 font-semibold text-white">{cell}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {block.rows.map((row) => (
                        <tr key={row[0]} className="border-t border-line align-top">
                          {row.map((cell, c) => (
                            <td key={c} className={`px-4 py-3 leading-snug ${c === 0 ? "text-white" : "text-white/75"}`}>{inline(cell)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          case "say":
            return (
              <div key={i} className="mt-6 grid gap-3">
                {block.lines.map((line) => (
                  <div key={line.text} className={`max-w-[92%] rounded-2xl px-4 py-3 text-[0.98rem] leading-relaxed ${line.who === "client" ? "border border-line bg-surface/70 text-white/80" : "ml-auto border border-green/40 bg-green/[0.07] text-white"}`}>
                    <span className="block font-mono text-[0.62rem] uppercase tracking-[0.2em] text-white/45">{line.who === "client" ? block.client : block.operator}</span>
                    {line.text}
                  </div>
                ))}
              </div>
            );
          default:
            return null;
        }
      })}
    </>
  );
}
