(() => {
  'use strict';

  const STORAGE_KEY = 'ytMaxQualityConfig';
  const DATASET_KEY = 'ytMaxQualityConfig';
  const MESSAGE_SOURCE = 'yt-max-quality-bridge';
  const STATE_SOURCE = 'yt-max-quality-content';
  const ICON_MESSAGE_TYPE = 'SET_ICON_STATE';
  const IS_TOP_FRAME = window.top === window;

  const DEFAULT_CONFIG = {
    enabled: true,
    maxQuality: 'unlimited',
    includeShorts: false
  };

  function normalizeConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_CONFIG.enabled,
      maxQuality: typeof src.maxQuality === 'string' && src.maxQuality ? src.maxQuality : DEFAULT_CONFIG.maxQuality,
      includeShorts: typeof src.includeShorts === 'boolean' ? src.includeShorts : DEFAULT_CONFIG.includeShorts
    };
  }

  function publishConfig(rawConfig) {
    const config = normalizeConfig(rawConfig);
    const root = document.documentElement;
    if (root) {
      root.dataset[DATASET_KEY] = JSON.stringify(config);
    }
    window.postMessage(
      {
        source: MESSAGE_SOURCE,
        config
      },
      window.location.origin
    );
  }

  let lastActive = null;

  // Tell the service worker whether a target video is actively playing on this tab,
  // so it can switch the toolbar icon (color = playing, gray = anything else).
  function reportState(active) {
    if (!IS_TOP_FRAME) return;
    lastActive = active === true;
    try {
      const pending = chrome.runtime.sendMessage({ type: ICON_MESSAGE_TYPE, active: lastActive });
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch (_) {
      // Extension context invalidated (e.g. after reload/update); ignore.
    }
  }

  function reportLastState() {
    if (lastActive !== null) reportState(lastActive);
  }

  // Playback state is computed in the MAIN world (content.js), which can see the player.
  // content.js only posts when the state actually changes.
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== STATE_SOURCE || typeof data.active !== 'boolean') return;
    reportState(data.active);
  });

  // Publish defaults synchronously so MAIN world never starts without a config.
  publishConfig(DEFAULT_CONFIG);

  // Ask content.js for its current state in case it initialized before this listener.
  window.postMessage({ source: MESSAGE_SOURCE, type: 'request-state' }, window.location.origin);

  chrome.storage.local.get([STORAGE_KEY], (result) => {
    if (chrome.runtime.lastError) return;
    publishConfig(result[STORAGE_KEY]);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
    publishConfig(changes[STORAGE_KEY].newValue);
  });

  // Re-report after events where the browser may have reset the tab icon
  // (document load, back/forward cache restore, YouTube SPA navigation).
  window.addEventListener('load', reportLastState);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) reportLastState();
  });
  document.addEventListener('yt-navigate-finish', reportLastState);
})();
