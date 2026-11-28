(() => {
  'use strict';

  const DATASET_KEY = 'ytMaxQualityConfig';
  const MESSAGE_SOURCE = 'yt-max-quality-bridge';
  const STATE_SOURCE = 'yt-max-quality-content';
  const STATE_POLL_MS = 2000;

  // Ordered from highest to lowest YouTube internal quality identifiers.
  const QUALITY_ORDER = [
    'highres',
    'hd2880',
    'hd2160',
    'hd1440',
    'hd1080',
    'hd720',
    'large',
    'medium',
    'small',
    'tiny'
  ];

  const DEFAULT_CONFIG = {
    enabled: true,
    maxQuality: 'unlimited',
    includeShorts: false
  };

  let currentConfig = readConfigFromDataset() || { ...DEFAULT_CONFIG };
  let settledKey = null;
  let retryTimer = null;
  let retryCount = 0;
  let confirmTimer = null;

  const attachedPlayers = new WeakSet();
  const observedAdPlayers = new WeakSet();

  const MAX_RETRIES = 20;
  const RETRY_DELAY_MS = 250;

  function readConfigFromDataset() {
    const raw = document.documentElement?.dataset?.[DATASET_KEY];
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return {
        enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
        maxQuality: typeof parsed.maxQuality === 'string' && parsed.maxQuality ? parsed.maxQuality : 'unlimited',
        includeShorts: typeof parsed.includeShorts === 'boolean' ? parsed.includeShorts : false
      };
    } catch {
      return null;
    }
  }

  function isShortsPage() {
    return location.pathname.startsWith('/shorts/');
  }

  function getActivePlayer() {
    if (isShortsPage()) {
      const activeReelPlayer = document.querySelector('ytd-reel-video-renderer[is-active] #shorts-player');
      if (activeReelPlayer) return activeReelPlayer;
      return document.getElementById('shorts-player');
    }
    return document.getElementById('movie_player');
  }

  function isAdShowing(player) {
    return (
      player.classList.contains('ad-showing') ||
      player.classList.contains('ad-interrupting')
    );
  }

  function getVideoId(player) {
    try {
      const data = typeof player.getVideoData === 'function' ? player.getVideoData() : null;
      if (data && data.video_id) return data.video_id;
    } catch {
      // Ignore transient player API errors during teardown/init.
    }
    const params = new URLSearchParams(location.search);
    return params.get('v') || location.pathname;
  }

  function pickTargetQuality(availableLevels, maxQuality) {
    const levels = availableLevels.filter((q) => q && q !== 'auto');
    if (levels.length === 0) return null;

    const sorted = [...levels].sort((a, b) => {
      const ia = QUALITY_ORDER.indexOf(a);
      const ib = QUALITY_ORDER.indexOf(b);
      if (ia === -1 && ib === -1) return 0;
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });

    if (!maxQuality || maxQuality === 'unlimited') {
      return sorted[0];
    }

    const capIndex = QUALITY_ORDER.indexOf(maxQuality);
    if (capIndex === -1) {
      return sorted[0];
    }

    const withinCap = sorted.find((q) => {
      const idx = QUALITY_ORDER.indexOf(q);
      return idx !== -1 && idx >= capIndex;
    });

    return withinCap || sorted[sorted.length - 1];
  }

  function clearTimers() {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (confirmTimer !== null) {
      clearTimeout(confirmTimer);
      confirmTimer = null;
    }
  }

  function scheduleRetry() {
    if (retryTimer !== null || retryCount >= MAX_RETRIES) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      retryCount += 1;
      applyQuality();
    }, RETRY_DELAY_MS);
  }

  function attachPlayerHooks(player) {
    if (!attachedPlayers.has(player)) {
      attachedPlayers.add(player);
      try {
        if (typeof player.addEventListener === 'function') {
          player.addEventListener('onStateChange', (state) => {
            // Re-check when unstarted(-1), playing(1), buffering(3), or cued(5).
            if (state === -1 || state === 1 || state === 3 || state === 5) {
              applyQuality();
            }
          });
        }
      } catch {
        // Fallback relies on yt-navigate-finish and retry timers.
      }
    }

    if (!observedAdPlayers.has(player)) {
      observedAdPlayers.add(player);
      const observer = new MutationObserver(() => {
        if (!isAdShowing(player)) {
          applyQuality();
        }
      });
      observer.observe(player, {
        attributes: true,
        attributeFilter: ['class']
      });
    }
  }

  function applyQuality() {
    if (!currentConfig.enabled) return;
    if (isShortsPage() && !currentConfig.includeShorts) return;

    const player = getActivePlayer();
    if (!player) {
      scheduleRetry();
      return;
    }

    attachPlayerHooks(player);

    // Wait until any pre-roll / mid-roll ad finishes before touching quality.
    if (isAdShowing(player)) {
      return;
    }

    if (
      typeof player.getAvailableQualityLevels !== 'function' ||
      typeof player.setPlaybackQualityRange !== 'function'
    ) {
      scheduleRetry();
      return;
    }

    const available = player.getAvailableQualityLevels();
    const target = pickTargetQuality(Array.isArray(available) ? available : [], currentConfig.maxQuality);
    if (!target) {
      scheduleRetry();
      return;
    }

    const videoId = getVideoId(player);
    const applyKey = `${videoId}:${currentConfig.maxQuality}:${currentConfig.includeShorts}`;
    if (settledKey === applyKey) {
      return;
    }

    try {
      player.setPlaybackQualityRange(target, target);
      if (typeof player.setPlaybackQuality === 'function') {
        player.setPlaybackQuality(target);
      }
    } catch {
      scheduleRetry();
      return;
    }

    const playerState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : null;
    const currentQuality = typeof player.getPlaybackQuality === 'function' ? player.getPlaybackQuality() : null;

    // Mark settled once playback is active and quality matches (or after initial confirm),
    // so manual user changes via the gear menu are respected for the rest of the video.
    if (playerState === 1 && currentQuality === target) {
      settledKey = applyKey;
      retryCount = 0;
      clearTimers();
    } else if (confirmTimer === null) {
      confirmTimer = setTimeout(() => {
        confirmTimer = null;
        const latestPlayer = getActivePlayer();
        if (!latestPlayer || isAdShowing(latestPlayer)) return;
        const latestState = typeof latestPlayer.getPlayerState === 'function' ? latestPlayer.getPlayerState() : null;
        if (latestState === 1) {
          try {
            latestPlayer.setPlaybackQualityRange(target, target);
            if (typeof latestPlayer.setPlaybackQuality === 'function') {
              latestPlayer.setPlaybackQuality(target);
            }
          } catch {
            // Ignore transient error.
          }
          settledKey = applyKey;
          retryCount = 0;
        } else {
          scheduleRetry();
        }
      }, 600);
    }
  }

  // ---------------------------------------------------------------------------
  // Toolbar icon state (independent of the quality logic above).
  // "active" = enabled && target video page && no ad && main <video> actually playing.
  // The boolean is posted to bridge.js (ISOLATED world) only when it changes.
  // ---------------------------------------------------------------------------
  let lastActiveSent = null;
  let stateTimer = null;
  const stateHookedPlayers = new WeakSet();

  function isTargetPage() {
    const path = location.pathname;
    if (path === '/watch') return true;
    return path.startsWith('/shorts/') && currentConfig.includeShorts === true;
  }

  function getMainVideo(player) {
    return player.querySelector('video.html5-main-video') || player.querySelector('video');
  }

  function attachStateHooks(player) {
    if (stateHookedPlayers.has(player)) return;
    stateHookedPlayers.add(player);
    try {
      if (typeof player.addEventListener === 'function') {
        player.addEventListener('onStateChange', queueStateUpdate);
      }
    } catch {
      // Media events + polling still cover state changes.
    }
    new MutationObserver(queueStateUpdate).observe(player, {
      attributes: true,
      attributeFilter: ['class']
    });
  }

  function isPlaybackActive() {
    if (!currentConfig.enabled) return false;
    if (!isTargetPage()) return false;
    const player = getActivePlayer();
    if (!player) return false;
    attachStateHooks(player);
    if (isAdShowing(player)) return false;

    const video = getMainVideo(player);
    if (video && !video.paused && !video.ended && video.readyState >= 2) return true;
    try {
      if (typeof player.getPlayerState === 'function' && player.getPlayerState() === 1) return true;
    } catch {
      // Ignore transient player API errors.
    }
    return false;
  }

  function emitState(force) {
    let active = false;
    try {
      active = isPlaybackActive();
    } catch {
      active = false;
    }
    if (!force && active === lastActiveSent) return;
    lastActiveSent = active;
    window.postMessage({ source: STATE_SOURCE, active }, window.location.origin);
  }

  function queueStateUpdate() {
    if (stateTimer !== null) return;
    stateTimer = setTimeout(() => {
      stateTimer = null;
      emitState(false);
    }, 0);
  }

  ['play', 'playing', 'pause', 'ended', 'emptied', 'loadeddata', 'abort', 'waiting'].forEach((type) => {
    // Media events don't bubble, so listen in the capture phase.
    document.addEventListener(type, queueStateUpdate, true);
  });
  ['yt-navigate-start', 'yt-navigate-finish', 'yt-page-data-updated'].forEach((type) => {
    document.addEventListener(type, queueStateUpdate);
  });
  window.addEventListener('popstate', queueStateUpdate);
  window.addEventListener('pageshow', queueStateUpdate);
  // Safety net for transitions that emit no event (e.g. player swapped before hooks attach).
  setInterval(queueStateUpdate, STATE_POLL_MS);

  function resetAndApply() {
    settledKey = null;
    retryCount = 0;
    clearTimers();
    applyQuality();
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (!event.data || event.data.source !== MESSAGE_SOURCE) return;
    if (event.data.type === 'request-state') {
      emitState(true);
      return;
    }
    const next = event.data.config;
    if (!next || typeof next !== 'object') return;

    currentConfig = {
      enabled: typeof next.enabled === 'boolean' ? next.enabled : true,
      maxQuality: typeof next.maxQuality === 'string' && next.maxQuality ? next.maxQuality : 'unlimited',
      includeShorts: typeof next.includeShorts === 'boolean' ? next.includeShorts : false
    };
    resetAndApply();
    queueStateUpdate();
  });

  document.addEventListener('yt-navigate-finish', resetAndApply);
  document.addEventListener('yt-page-data-updated', applyQuality);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', resetAndApply, { once: true });
  } else {
    resetAndApply();
  }

  emitState(true);
})();
