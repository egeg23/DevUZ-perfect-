// Значок расширения: открыть суфлёр сбоку от вкладки со звонком. Нажатие на
// значок даёт расширению право слушать звук именно этой вкладки.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || tab.id === undefined) return;
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
    await chrome.storage.session.set({ callTab: tab.id });
  } catch (error) {
    console.error("CallHelper: панель не открылась", error);
  }
});

// Горячие клавиши (0.9.0): «начать или завершить звонок» — панели. Нажатие
// сочетания, как и значок, даёт право слушать звук этой вкладки.
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "call-toggle") return;
  try {
    if (tab && tab.id !== undefined) {
      await chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
      await chrome.storage.session.set({ callTab: tab.id });
    }
    await chrome.runtime.sendMessage({ type: "call-toggle" });
  } catch (error) {
    console.error("CallHelper: горячая клавиша не дошла до панели", error);
  }
});
