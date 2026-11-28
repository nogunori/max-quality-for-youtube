(() => {
  'use strict';

  const STORAGE_KEY = 'ytMaxQualityConfig';
  const DEFAULT_CONFIG = {
    enabled: true,
    maxQuality: 'unlimited',
    includeShorts: false
  };

  const enabledEl = document.getElementById('enabled');
  const maxQualityEl = document.getElementById('maxQuality');
  const includeShortsEl = document.getElementById('includeShorts');
  const statusEl = document.getElementById('status');

  let statusTimer = null;

  function showStatus(text) {
    statusEl.textContent = text;
    if (statusTimer !== null) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      statusEl.textContent = '';
    }, 1500);
  }

  function load() {
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      const saved = result[STORAGE_KEY] || {};
      const config = {
        enabled: typeof saved.enabled === 'boolean' ? saved.enabled : DEFAULT_CONFIG.enabled,
        maxQuality: typeof saved.maxQuality === 'string' && saved.maxQuality ? saved.maxQuality : DEFAULT_CONFIG.maxQuality,
        includeShorts: typeof saved.includeShorts === 'boolean' ? saved.includeShorts : DEFAULT_CONFIG.includeShorts
      };
      enabledEl.checked = config.enabled;
      maxQualityEl.value = config.maxQuality;
      includeShortsEl.checked = config.includeShorts;
    });
  }

  function save() {
    const config = {
      enabled: enabledEl.checked,
      maxQuality: maxQualityEl.value,
      includeShorts: includeShortsEl.checked
    };
    chrome.storage.local.set({ [STORAGE_KEY]: config }, () => {
      showStatus('保存しました（開いているタブにも即時反映）');
    });
  }

  enabledEl.addEventListener('change', save);
  maxQualityEl.addEventListener('change', save);
  includeShortsEl.addEventListener('change', save);

  load();
})();
