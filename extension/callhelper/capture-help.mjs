// Почему не открылся звук звонка и что сделать — простыми словами.
//
// Владелец, 03.12.2026, на «Не слышу вкладку со звонком» в Яндекс Браузере
// перед показом клинике: «Сделай чтобы было видно настоящую причину и как
// решить, простым языком». Раньше на любую ошибку было одно и то же. Теперь
// по ответу браузера — причина и шаги, а внизу короткий ответ браузера как
// есть: его можно переслать в поддержку.

const PUZZLE = "если значка не видно, он прячется под значком пазла справа от адресной строки";

const SYSTEM_HINT = "Или выберите в «Где идёт звонок» вариант «В программе на компьютере».";

/** Ответ браузера одной строкой, без лишнего: для поддержки. */
export function rawOf(error) {
  if (!error) return "";
  const name = typeof error.name === "string" && error.name !== "Error" ? error.name : "";
  const message = typeof error.message === "string" ? error.message : typeof error === "string" ? error : "";
  return [name, message].filter(Boolean).join(": ").replace(/\s+/g, " ").trim().slice(0, 160);
}

const withRaw = (text, error) => {
  const raw = rawOf(error);
  return raw ? `${text} (Ответ браузера: ${raw})` : text;
};

/**
 * Звук не открылся. where: "tab" — звонок во вкладке, "system" — в программе
 * на компьютере, "mic" — микрофон оператора.
 */
export function captureHelp(error, where) {
  const msg = `${error?.name || ""} ${error?.message || error || ""}`;
  if (where === "mic") {
    if (/NotFound|DevicesNotFound|Requested device not found/i.test(msg))
      return withRaw("Не нашёл микрофон. Подключите наушники с микрофоном и нажмите кнопку ещё раз.", error);
    if (/NotReadable|TrackStart|Could not start/i.test(msg))
      return withRaw("Микрофон занят другой программой или выключен в Windows. Закройте лишние программы с микрофоном или проверьте «Параметры → Конфиденциальность → Микрофон», потом нажмите кнопку ещё раз.", error);
    return withRaw("Нужен доступ к микрофону. Мы открыли вкладку: разрешите там микрофон и нажмите кнопку ещё раз.", error);
  }
  if (where === "system") {
    if (/no_system_audio/.test(msg))
      return "Звук компьютера не включён. Нажмите кнопку ещё раз, выберите «Весь экран» и отметьте внизу окна «Также поделиться системным звуком».";
    if (/NotAllowed|Permission denied|AbortError/i.test(msg))
      return withRaw("Окно выбора экрана закрыли или не разрешили показ. Нажмите кнопку ещё раз, выберите «Весь экран» и внизу окна отметьте «Также поделиться системным звуком».", error);
    if (/getDisplayMedia|NotSupported|not a function|undefined/i.test(msg))
      return withRaw("Этот браузер не умеет отдавать звук компьютера расширению. Откройте звонок в Google Chrome.", error);
    return withRaw("Звук компьютера не открылся. Нажмите кнопку ещё раз и в окне выберите «Весь экран» с системным звуком.", error);
  }
  if (/no_tab/.test(msg))
    return withRaw(`Не нашёл вкладку со звонком. Перейдите на неё и снова нажмите кнопку. ${SYSTEM_HINT}`, error);
  if (/system_page|Chrome pages cannot be captured|chrome:\/\/|browser:\/\//i.test(msg) && !/not been invoked/i.test(msg))
    return withRaw("Сейчас открыта служебная страница браузера, её слушать нельзя. Перейдите на вкладку, где идёт звонок, и снова нажмите кнопку.", error);
  if (/not been invoked|activeTab|NotAllowed|Permission/i.test(msg))
    return withRaw(`Браузер ещё не разрешил слушать эту вкладку. Перейдите на вкладку со звонком, нажмите там на значок CallHelper вверху браузера (${PUZZLE}) и снова нажмите кнопку. ${SYSTEM_HINT}`, error);
  if (/active stream|already being captured|already captured/i.test(msg))
    return withRaw("Эту вкладку уже слушает что-то другое: другое расширение или CallHelper в другом окне. Закройте его или обновите вкладку со звонком и нажмите кнопку ещё раз.", error);
  if (/tabCapture|getMediaStreamId|not a function|undefined/i.test(msg))
    return withRaw(`Этот браузер не даёт расширениям слушать вкладку. Откройте звонок в Google Chrome. ${SYSTEM_HINT}`, error);
  return withRaw(`Не получилось подключиться к звуку вкладки. Обновите вкладку со звонком, нажмите на ней значок CallHelper и снова нажмите кнопку. ${SYSTEM_HINT}`, error);
}

/**
 * Короткий код того же сбоя для отчёта нам (report.mjs): те же ветки, что у
 * captureHelp, без текста. Сам ответ браузера уходит отдельно, через rawOf.
 */
export function captureCode(error, where) {
  const msg = `${error?.name || ""} ${error?.message || error || ""}`;
  if (where === "mic") {
    if (/NotFound|DevicesNotFound|Requested device not found/i.test(msg)) return "no_mic";
    if (/NotReadable|TrackStart|Could not start/i.test(msg)) return "mic_busy";
    return "mic_denied";
  }
  if (where === "system") {
    if (/no_system_audio/.test(msg)) return "no_system_audio";
    if (/NotAllowed|Permission denied|AbortError/i.test(msg)) return "closed";
    if (/getDisplayMedia|NotSupported|not a function|undefined/i.test(msg)) return "unsupported";
    return "other";
  }
  if (/no_tab/.test(msg)) return "no_tab";
  if (/system_page|Chrome pages cannot be captured|chrome:\/\/|browser:\/\//i.test(msg) && !/not been invoked/i.test(msg)) return "system_page";
  if (/not been invoked|activeTab|NotAllowed|Permission/i.test(msg)) return "not_allowed";
  if (/active stream|already being captured|already captured/i.test(msg)) return "busy";
  if (/tabCapture|getMediaStreamId|not a function|undefined/i.test(msg)) return "unsupported";
  return "other";
}
