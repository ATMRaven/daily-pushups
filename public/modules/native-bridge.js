/**
 * Capacitor Native Bridge — wires StatusBar, SplashScreen, Haptics, Network,
 * Browser external links, BackNavigation (Rule B), and in-app UpdateManager.
 * Safe no-op in regular web browsers.
 */

import { backNavigation } from './back-navigation.js';
import { UpdateManager } from './update-manager.js';
import '../components/download-app.js';

const LIVE_WEB_URL = 'https://daily-pushups.atmr.workers.dev/';

function isNative() {
  return Boolean(
    typeof window !== 'undefined' &&
    window.Capacitor &&
    typeof window.Capacitor.isNativePlatform === 'function' &&
    window.Capacitor.isNativePlatform()
  );
}

const native = isNative();
const plugins = native ? (window.Capacitor.Plugins || {}) : {};

// Expose shared URL + haptics for app.js
window.plusOneShareUrl = native ? LIVE_WEB_URL : null;
window.plusOneHaptic = (kind) => {
  if (!native || !plugins.Haptics) return;
  try {
    if (kind === 'done') {
      plugins.Haptics.notification({ type: 'SUCCESS' }).catch(() => {});
    } else if (kind === 'undo') {
      plugins.Haptics.impact({ style: 'LIGHT' }).catch(() => {});
    } else {
      plugins.Haptics.selectionStart().catch(() => {});
    }
  } catch {
    // Ignore unsupported haptics
  }
};

if (native) {
  document.documentElement.classList.add('is-native-app');

  // Status bar matching bone-paper light theme (#F5F2EC)
  if (plugins.StatusBar) {
    plugins.StatusBar.setStyle({ style: 'LIGHT' }).catch(() => {});
    plugins.StatusBar.setBackgroundColor({ color: '#F5F2EC' }).catch(() => {});
  }

  // Hide splash cleanly once DOM & fonts settle
  const hideSplash = () => {
    if (plugins.SplashScreen && typeof plugins.SplashScreen.hide === 'function') {
      plugins.SplashScreen.hide({ fadeOutDuration: 220 }).catch(() => {});
    }
  };
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 900))]).then(hideSplash);
  } else {
    setTimeout(hideSplash, 250);
  }

  // Native back navigation (Rule B)
  backNavigation.init({
    exitWindowMs: 2000,
    toastMessage: 'Press back again to exit',
  });

  // In-app self-updater
  const updater = new UpdateManager();
  updater.init();

  document.addEventListener('check-for-updates', () => {
    updater.checkForUpdates({ silent: false, force: true });
  });

  // Open external links in system browser (never APK updates)
  if (plugins.Browser && typeof plugins.Browser.open === 'function') {
    document.addEventListener('click', (evt) => {
      const a = evt.target && evt.target.closest ? evt.target.closest('a[href]') : null;
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href) && !/\.apk(\?|$)/i.test(href)) {
        try {
          const parsed = new URL(href);
          if (parsed.hostname !== 'localhost') {
            evt.preventDefault();
            plugins.Browser.open({ url: href }).catch(() => {});
          }
        } catch {
          // Ignore malformed URLs
        }
      }
    });
  }

  // Offline indicator (non-blocking pill)
  if (plugins.Network && typeof plugins.Network.getStatus === 'function') {
    const showOfflineBanner = (offline) => {
      let badge = document.getElementById('offline-pill');
      if (offline) {
        if (!badge) {
          badge = document.createElement('div');
          badge.id = 'offline-pill';
          badge.textContent = 'Offline · local mode';
          badge.style.cssText = `
            position: fixed;
            top: calc(10px + env(safe-area-inset-top, 0px));
            left: 50%;
            transform: translateX(-50%);
            background: #141413;
            color: #F5F2EC;
            font-size: 11px;
            font-weight: 600;
            padding: 5px 12px;
            border-radius: 999px;
            z-index: 900;
            pointer-events: none;
          `;
          document.body.appendChild(badge);
        }
      } else if (badge) {
        badge.remove();
      }
    };

    plugins.Network.getStatus().then((s) => showOfflineBanner(!s.connected)).catch(() => {});
    plugins.Network.addListener('networkStatusChange', (s) => showOfflineBanner(!s.connected)).catch(() => {});
  }
}
