import { ImageResponse } from "next/og";
import type { Diagram } from "@/content/article-diagrams";

const glyph = {
  search: "M5 10a6 6 0 1 0 12 0a6 6 0 1 0-12 0M15 15l6 6",
  browser: "M2 4h20v16H2zM2 9h20M6 6.5h.2M9 6.5h.2M6 13h7M6 16h4",
  post: "M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8h.1",
  send: "M2 10l20-8-7 20-4-9zM11 13L22 2",
  chat: "M3 4h18v13H10l-6 4v-4H3zM7 9h10M7 12h6",
  list: "M5 2h14v20H5zM9 7h6M9 12h6M9 17h4",
  check: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 12l3 3 6-7",
  calendar: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M9 15l2 2 4-4",
  pin: "M5 10a7 7 0 1 1 14 0q0 4-7 12-7-8-7-12M10 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  cart: "M2 3h3l3 13h11l3-10H6M9 20h.2M18 20h.2",
  plan: "M2 4h20v16H2zM10 4v16M10 12h7M20 12h2M6 4v5",
  wrench: "M15 3a6 6 0 0 0-5 8L3 18l3 3 7-7a6 6 0 0 0 8-7l-4 4-4-4 4-4z",
  book: "M2 4q6-1 10 2 4-3 10-2v15q-6-1-10 2-4-3-10-2zM12 6v15",
  chart: "M3 3v18h18M8 16v-4M13 16V6M18 16V9",
  health: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
  split: "M2 12h4q4 0 4-4t4-4h7m-4-3 4 3-4 3M6 12q4 0 4 4t4 4h7m-4-3 4 3-4 3",
};
const entry: Record<string, string> = { sayt: glyph.browser, yandex: glyph.search, google: glyph.search, telegram: glyph.send, instagram: glyph.post };
const focus: Record<string, string> = {
  "stroitelnoy-kompanii": glyph.plan, "agentstva-nedvizhimosti": glyph.plan, avtoservisa: glyph.wrench,
  "internet-magazina": glyph.cart, "magazina-odezhdy": glyph.cart, "chastnoy-shkoly": glyph.book,
  "uchebnogo-centra": glyph.book, stomatologii: glyph.health, medcentra: glyph.health, kofeyni: glyph.pin,
  "logisticheskoy-kompanii": glyph.pin, "salona-krasoty": glyph.post, otelya: glyph.calendar, dashboard: glyph.chart,
  "ab-test": glyph.split, "otchet-po-ohvatam": glyph.chart, "fitnes-kluba": glyph.calendar,
};

export function renderDiagram({ title, key, steps, label }: Diagram) {
  const [kind, topic, channel] = key.split(":");
  const accent = kind === "tender" ? "#ffb666" : channel === "google" || kind === "case" ? "#a5afff"
    : channel === "instagram" || channel === "yandex" ? "#ff997b" : channel === "telegram" ? "#76d7ff" : "#7ff0bc";
  const icons = [entry[channel] ?? glyph.chat, focus[topic] ?? glyph.list, glyph.check];
  const formula = topic === "stoimost-zayavki-i-klienta";
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", background: "#0c1a25", width: "100%", height: "100%", color: "#f6f7ee", padding: "52px 60px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 28, color: accent }}>
        <span style={{ letterSpacing: 4 }}>{label.toUpperCase()}</span><span>DevUz Studio</span>
      </div>
      <div style={{ display: "flex", fontSize: title.length > 21 ? 68 : 78, letterSpacing: -2, marginTop: 16 }}>{title}</div>
      <div style={{ display: "flex", width: 1140, marginLeft: -30, marginTop: 52 }}>
        {steps.map((step, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 380 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 166, height: 166, background: i === 2 ? accent : "#182f3e", borderRadius: 100, border: "2px solid " + accent }}>
              <svg width="86" height="86" viewBox="0 0 24 24">
                <path d={icons[i]} fill="none" stroke={i === 2 ? "#0c1a25" : accent} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            {i < 2 && <div style={{ position: "absolute", left: 299, top: 60, display: "flex" }}>
              <svg width="162" height="46" viewBox="0 0 162 46">
                <path d={formula ? (i ? "M60 14h42M60 32h42" : "M60 23h42M81 5v1M81 40v1") : "M2 23h154M137 5l19 18-19 18"} fill="none" stroke={accent} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>}
            <div style={{ display: "flex", justifyContent: "center", textAlign: "center", width: 354, fontSize: 38, lineHeight: 1.12, marginTop: 26 }}>{step}</div>
          </div>
        ))}
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
}
