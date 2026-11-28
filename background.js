(() => {
  'use strict';

  // Toolbar icon reflects the per-tab playback state reported by bridge.js.
  // Color = a target video is actually playing with the extension enabled; gray = everything else.
  // Only the "storage" permission is used: no "tabs" / host permissions are needed,
  // because sender.tab.id is provided to messages from our own content scripts.
  const MESSAGE_TYPE = 'SET_ICON_STATE';

  const COLOR_ICON = {
    16: 'icons/icon-color-16.png',
    48: 'icons/icon-color-48.png',
    128: 'icons/icon-color-128.png'
  };

  const GRAY_ICON = {
    16: 'icons/icon-gray-16.png',
    48: 'icons/icon-gray-48.png',
    128: 'icons/icon-gray-128.png'
  };

  function setTabIcon(tabId, active) {
    if (typeof tabId !== 'number' || tabId < 0) return;
    chrome.action.setIcon({ tabId, path: active ? COLOR_ICON : GRAY_ICON }).catch(() => {
      // Tab may have been closed in the meantime; nothing to do.
    });
  }

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (!message || message.type !== MESSAGE_TYPE) return;
    if (!sender.tab || sender.frameId !== 0) return; // top-level YouTube frame only
    setTabIcon(sender.tab.id, message.active === true);
  });

  // When a tab starts loading a new document, fall back to the gray icon.
  // If the new page is YouTube, bridge.js reports its state again right after.
  // (onUpdated is available without the "tabs" permission; URL fields are simply omitted.)
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'loading') {
      setTabIcon(tabId, false);
    }
  });
})();
