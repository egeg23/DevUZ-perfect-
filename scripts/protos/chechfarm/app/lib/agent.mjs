/* llms.txt — указатель сайта для ИИ-агентов (ChatGPT, Claude, Perplexity),
   которые читают сайт за человека. Владелец, 28.11.2026: «Обязательно делаем
   сайтмап и llms.txt, пусть робот сам проходит». Собирается при запросе из
   того же, что показывает сайт: опубликованные продукты на английском
   (core.live("en")), регистрационные удостоверения, логотипы партнёров,
   оптовики, контакты из панели. Своих чисел, цен и обещаний нет. */
import { CERTS, CERT_DIR } from "./certs.mjs";
import { DISTRIBUTORS, CHAINS } from "./distributors.mjs";

export const AGENT_LANGS = [["ru", "Russian"], ["uz", "Uzbek"], ["en", "English"], ["ar", "Arabic"]];
export const AGENT_PAGES = [
  ["", "Home", "what CZECHFARM does, the brand launch path, mission, partners"],
  ["about", "About", "company history since 2011, philosophy, strategic assets, BHAG and KPI goals"],
  ["products", "Products", "the product portfolio by therapeutic area and registration certificates"],
  ["partners", "Partners", "turnkey brand launch for manufacturers, steps, request form"],
  ["investors", "Investors", "BHAG, KPI goals to 2035, investor request"],
  ["news", "News", "company news"],
  ["contacts", "Contacts", "contact form and company contacts"],
  ["privacy", "Privacy", "personal data policy"],
];
export const AREA_EN = {
  neuro: "Neurology and pain", cardio: "Heart, vessels and metabolism", uro: "Urology and men’s health",
  women: "Women’s health and reproduction", endo: "Endocrinology and bones", care: "Liver, sleep and children",
};

const one = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
/* Markdown-ссылка без сюрпризов: текст без скобок, адрес — только наш. */
const md = (t) => one(t).replace(/[[\]]/g, "");

/**
 * @param {{ url: string, products?: Array<Record<string, any>>, contacts?: Record<string, string>, logos?: Array<{name: string}>, articles?: Array<{title: string, url: string}> }} o
 */
export function llmsText({ url, products = [], contacts = {}, logos = [], articles = [] }) {
  const base = String(url || "").replace(/\/$/, "");
  const page = (l, p) => `${base}/${l === "ru" ? "" : l + "/"}${p}`;
  const out = [];
  out.push("# CZECHFARM");
  out.push("");
  out.push("> CZECHFARM (CZECHFARM ALLIANCE) launches pharma brands turnkey for companies entering the market of Uzbekistan: brand, marketing and points of sale are already in place. Medicines of partner manufacturers from Turkey, South Korea, Cyprus, Spain, Georgia, the USA and other countries reach pharmacies in Uzbekistan through CZECHFARM.");
  out.push("");
  out.push("The site is available in Russian (main), Uzbek, English and Arabic. Product information does not replace a doctor’s consultation; the dosing regimen is set by a doctor.");
  out.push("");
  out.push("## Pages");
  out.push("");
  for (const [p, name, what] of AGENT_PAGES) out.push(`- [${name}](${page("en", p)}): ${what}`);
  out.push("");
  out.push("Same pages in other languages:");
  out.push("");
  for (const [l, name] of AGENT_LANGS) if (l !== "en") out.push(`- ${name}: ${AGENT_PAGES.map(([p, n]) => `[${n}](${page(l, p)})`).join(", ")}`);
  out.push("");
  const list = products.filter((p) => p && p.name);
  if (list.length) {
    out.push(`## Products (${list.length})`);
    out.push("");
    out.push(`Full catalogue with search and pack photos: ${page("en", "products")}`);
    const by = new Map();
    for (const p of list) { const a = AREA_EN[p.area] || one(p.dir) || "Other"; if (!by.has(a)) by.set(a, []); by.get(a).push(p); }
    for (const [area, items] of by) {
      out.push("");
      out.push(`### ${area}`);
      out.push("");
      for (const p of items) {
        const bits = [one(p.inn), one(p.form), one(p.pack)].filter(Boolean).join("; ");
        const rc = /^\/protos\/chechfarm\/certs\/[\w-]+\.pdf$/.test(String(p.rc || "")) ? ` — [registration certificate](${base}${p.rc})` : "";
        out.push(`- ${md(p.name)}${p.rx === "rx" ? " (prescription only)" : ""}${bits ? `: ${bits}` : ""}${rc}`);
      }
    }
    out.push("");
  }
  const arts = articles.filter((a) => a && a.title && /^\/[\w/-]+$/.test(String(a.url || "")));
  if (arts.length) {
    out.push("## Articles");
    out.push("");
    for (const a of arts) out.push(`- [${md(a.title)}](${base}${a.url})`);
    out.push("");
  }
  out.push("## Registration certificates");
  out.push("");
  out.push("Registration certificates and permits of the Ministry of Health of Uzbekistan (PDF):");
  out.push("");
  for (const c of CERTS) out.push(`- [${md(c.name[1])}](${base}${CERT_DIR}/${c.file}.pdf)`);
  out.push("");
  out.push("## Partners");
  out.push("");
  if (logos.length) out.push(`Manufacturers and partners: ${logos.map((x) => one(x.name)).filter(Boolean).join(", ")}.`, "");
  out.push(`Pharmacy chains: ${CHAINS.map((c) => c[2]).join(", ")}.`, "");
  out.push(`Wholesalers: ${DISTRIBUTORS.join(", ")}.`, "");
  out.push("## Contact");
  out.push("");
  const c = Object.fromEntries(Object.entries(contacts || {}).map(([k, v]) => [k, one(v)]));
  if (c.phone) out.push(`- Phone: ${c.phone}`);
  if (c.email) out.push(`- Email: ${c.email}`);
  if (c.address) out.push(`- Address: ${c.address}`);
  out.push(`- Contact form: ${page("en", "contacts")}#form`);
  out.push(`- Launch a brand with CZECHFARM (manufacturers): ${page("en", "partners")}#form`);
  out.push("");
  out.push(`Sitemap: ${base}/sitemap.xml`);
  return out.join("\n") + "\n";
}
