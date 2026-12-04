// Отчёт о сбое нам и строка «вышла новая версия». Здесь нет ни браузера, ни
// сети: только сборка отчёта и сравнение версий. Это проверяет тест
// (tests/callhelper-ext-errors.test.ts).
//
// Владелец, 03.12.2026: «Делай все пункты» на «мы не видим поломок у
// клиентов» и «кто ставил архивом, сидит на старой версии».
//
// В отчёт не идёт ничего из разговора: ни слов, ни звука, ни адреса вкладки,
// ни имени оператора. Вид сбоя, короткий код, ответ браузера (до 160 знаков,
// адреса вырезаны), версия расширения, браузер и откуда звук.

import { rawOf } from "./capture-help.mjs";

export const EXT_PAGE = "https://devuz.studio/ru/callhelper/extension";
export const KINDS = ["audio", "mic", "login", "live", "api", "record"];

/** Браузер коротко: «Google Chrome 131», «YaBrowser 25», «Microsoft Edge 131». */
export function browserOf(nav) {
  const brands = nav?.userAgentData?.brands;
  if (Array.isArray(brands)) {
    const real = brands.find((b) => b && typeof b.brand === "string" && !/not.?a.?brand|chromium/i.test(b.brand));
    const any = real || brands.find((b) => b && /chromium/i.test(b.brand || ""));
    if (any) return `${any.brand} ${String(any.version || "").split(".")[0]}`.trim().slice(0, 40);
  }
  const ua = String(nav?.userAgent || "");
  // У производных браузеров в строке есть и «Chrome/…»: их имя ищем первым.
  for (const [token, name] of [["YaBrowser", "YaBrowser"], ["Edg", "Microsoft Edge"], ["OPR", "Opera"], ["Chrome", "Chrome"]]) {
    const m = new RegExp(`${token}/(\\d+)`).exec(ua);
    if (m) return `${name} ${m[1]}`;
  }
  return "";
}

const cleanCode = (code) => (/^[a-z0-9_]{1,40}$/.test(String(code || "")) ? String(code) : "other");

const cut = (text) =>
  String(text || "")
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[адрес]")
    .slice(0, 160);

/** Тело POST /ext-errors. */
export function extReport({ kind, code, error, version, browser, source }) {
  return {
    kind: KINDS.includes(kind) ? kind : "api",
    code: cleanCode(code),
    browser_raw: cut(error ? rawOf(error) : ""),
    ext_version: String(version || "").slice(0, 20),
    browser: String(browser || "").slice(0, 40),
    source: source === "system" ? "system" : "tab",
  };
}

/** Код ошибки API для отчёта: ответ сервера или «http_404». */
export function apiCode(error) {
  if (error?.code) return cleanCode(error.code);
  const m = /^http_(\d{3})$/.exec(String(error?.message || ""));
  return m ? `http_${m[1]}` : "network";
}

/** a новее b: «0.8.0» и «0.7.12». Не число — не новее. */
export function newer(a, b) {
  const pa = String(a || "").split(".").map(Number);
  const pb = String(b || "").split(".").map(Number);
  if (!a || !b || pa.some((n) => !Number.isFinite(n)) || pb.some((n) => !Number.isFinite(n))) return false;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

/**
 * Строка о новой версии или "" (версия та же). fromStore: расширение из
 * магазина Chrome (у манифеста есть update_url), его браузер обновит сам.
 */
export function versionNotice(latest, current, fromStore) {
  if (!newer(latest, current)) return "";
  return fromStore
    ? "Вышла новая версия расширения. Chrome обновит расширение сам в ближайшие часы."
    : "Вышла новая версия расширения. Скачайте архив заново на странице установки и замените папку.";
}
