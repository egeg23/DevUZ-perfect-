// Окно суфлёра поверх всех окон.
//
// Владелец, 03.12.2026: «сделать версию для виндоус чтобы она работала не с
// браузера и всегда выходила поверх окон», на предложение начать с окна
// поверх всего прямо в расширении — «Давай окно поверх расширения первым
// делом делаем». Chrome с версии 116 открывает такое окно сам (Document
// Picture-in-Picture): оно висит над программой для звонков и CRM, даже
// когда браузер свёрнут. Ставить ничего не нужно.
//
// Окно показывает копию того, что уже нарисовала панель: время звонка,
// возражение, подсказку и предупреждения. Своего состояния у него нет: панель
// меняется, копия обновляется сама. Закрыли окно — суфлёр работает в панели
// как раньше.
import { rawOf } from "./capture-help.mjs";

/** Что из панели переезжает в окно, по порядку. */
export const FLOAT_PARTS = ["timer", "now", "objection", "phrase", "alt", "warn"];
export const FLOAT_SIZE = { width: 400, height: 310 };

/** Умеет ли браузер окно поверх всех окон. */
export function floatSupported(win) {
  return Boolean(win && win.documentPictureInPicture && typeof win.documentPictureInPicture.requestWindow === "function");
}

/** Почему окно не открылось — простыми словами, с ответом браузера для поддержки. */
export function floatHelp(error) {
  const raw = rawOf(error);
  const msg = `${error?.name || ""} ${raw}`;
  let text;
  if (/NotAllowed|activation|gesture/i.test(msg)) text = "Окно открывается только нажатием. Нажмите «Подсказки поверх всех окон» ещё раз.";
  else if (/not supported|NotSupported|undefined|not a function/i.test(msg))
    text = "Этот браузер не умеет окно поверх всех окон. Нужен Google Chrome или Edge версии 116 и новее.";
  else text = "Окно поверх всех окон не открылось. Подсказки по-прежнему здесь, в панели.";
  return raw ? `${text} (Ответ браузера: ${raw})` : text;
}

/** Стили окна: свои, короткие, без чужих файлов. */
export const FLOAT_CSS = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body { background: #03100f; color: #defaf4; font: 15px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; overflow: auto; }
.bar { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #a9cfc9; }
.bar .dot { width: 8px; height: 8px; border-radius: 50%; background: #ff8f7a; }
.bar button { margin-left: auto; border: 1px solid rgb(255 143 122 / 0.5); background: rgb(255 143 122 / 0.14); color: #defaf4; border-radius: 999px; padding: 4px 12px; font: inherit; cursor: pointer; }
[hidden] { display: none !important; }
.tag { margin: 0; font-size: 12px; color: #e9c77f; text-transform: uppercase; letter-spacing: 0.06em; }
.said { margin: 0 0 6px; height: 2.7em; overflow: hidden; font-size: 13px; line-height: 1.35; color: #a9cfc9; }
.phrase { margin: 0; font-size: 19px; line-height: 1.35; font-weight: 600; }
.phrase b, .phrase strong { color: #3fd6c8; }
.alt { margin: 0; font-size: 14px; color: #a9cfc9; }
.warn { margin: 0; padding: 0; list-style: none; font-size: 13px; color: #ff8f7a; }
.warn li { margin-top: 4px; }
`;

/**
 * Открывает окно и держит в нём копию частей панели. win — окно панели,
 * onStop — «Завершить» из окна. Возвращает окно или бросает ошибку браузера.
 */
export async function openFloat(win, { onStop } = {}) {
  const doc = win.document;
  const pip = await win.documentPictureInPicture.requestWindow(FLOAT_SIZE);
  const pdoc = pip.document;
  pdoc.title = "CallHelper";
  const style = pdoc.createElement("style");
  style.textContent = FLOAT_CSS;
  pdoc.head.append(style);

  const bar = pdoc.createElement("div");
  bar.className = "bar";
  const dot = pdoc.createElement("span");
  dot.className = "dot";
  const time = pdoc.createElement("span");
  const stop = pdoc.createElement("button");
  stop.type = "button";
  stop.textContent = "Завершить";
  stop.addEventListener("click", () => onStop?.());
  bar.append(dot, time, stop);
  const body = pdoc.createElement("div");
  pdoc.body.append(bar, body);

  const sync = () => {
    const timer = doc.getElementById("timer");
    time.textContent = timer ? timer.textContent : "";
    const copies = [];
    for (const id of FLOAT_PARTS) {
      if (id === "timer") continue;
      const el = doc.getElementById(id);
      if (el) copies.push(pdoc.importNode(el, true));
    }
    body.replaceChildren(...copies);
    // Завершать можно, пока в панели можно завершить звонок.
    const panelStop = doc.getElementById("stop");
    stop.hidden = !panelStop || panelStop.disabled || Boolean(doc.getElementById("v-call")?.hidden);
  };
  sync();

  const watch = new win.MutationObserver(sync);
  for (const id of [...FLOAT_PARTS, "stop", "v-call"]) {
    const el = doc.getElementById(id);
    if (el) watch.observe(el, { childList: true, subtree: true, characterData: true, attributes: true });
  }
  pip.addEventListener("pagehide", () => watch.disconnect(), { once: true });
  return pip;
}
