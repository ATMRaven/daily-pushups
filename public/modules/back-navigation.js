/**
 * Native Back Navigation Module for Capacitor Android (Pure ES Module)
 *
 * Implements Rule B:
 * 1. Native keyboard dismissal first (if visible).
 * 2. LIFO overlay handler stack (modals, dialogs, popovers).
 * 3. Optional navigation adapter step-back (or home fallback when launched directly).
 * 4. Home screen double-back within 2000ms to exit with toast prompt.
 * 5. Safe no-op on web browsers.
 */

class BackNavigationManager {
  constructor() {
    this.handlerStack = [];
    this.lastBackPressTime = 0;
    this.exitWindowMs = 2000;
    this.toastMessage = 'Press back again to exit';
    this.customToast = null;
    this.onExitCallback = null;
    this.navigationAdapter = null;
    this.isBackBlocked = false;
    this.isKeyboardVisible = false;
    this.appListenerHandle = null;
    this.keyboardShowHandle = null;
    this.keyboardHideHandle = null;
    this.isInitialized = false;
  }

  isNative() {
    return Boolean(
      typeof window !== 'undefined' &&
      window.Capacitor &&
      typeof window.Capacitor.isNativePlatform === 'function' &&
      window.Capacitor.isNativePlatform()
    );
  }

  init(options = {}) {
    if (!this.isNative() || this.isInitialized) return;

    this.exitWindowMs = options.exitWindowMs ?? 2000;
    this.toastMessage = options.toastMessage ?? 'Press back again to exit';
    this.customToast = options.showToast ?? null;
    this.onExitCallback = options.onExit ?? null;
    this.navigationAdapter = options.navigationAdapter ?? null;

    const plugins = window.Capacitor.Plugins || {};

    if (plugins.Keyboard && typeof plugins.Keyboard.addListener === 'function') {
      try {
        Promise.resolve(
          plugins.Keyboard.addListener('keyboardWillShow', () => {
            this.isKeyboardVisible = true;
          })
        ).then((h) => { this.keyboardShowHandle = h; }).catch(() => {});
        Promise.resolve(
          plugins.Keyboard.addListener('keyboardWillHide', () => {
            this.isKeyboardVisible = false;
          })
        ).then((h) => { this.keyboardHideHandle = h; }).catch(() => {});
      } catch {
        // Optional plugin
      }
    }

    if (plugins.App && typeof plugins.App.addListener === 'function') {
      Promise.resolve(
        plugins.App.addListener('backButton', async () => {
          await this.handleBackButton();
        })
      ).then((handle) => {
        this.appListenerHandle = handle;
        this.isInitialized = true;
      }).catch(() => {});
    }
  }

  /**
   * Register an overlay/modal handler onto the LIFO stack.
   * Returns an unregister function.
   */
  registerHandler(handler, priority = 0) {
    const id = `bh_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    this.handlerStack.push({ id, handler, priority });
    this.handlerStack.sort((a, b) => a.priority - b.priority);
    return () => this.unregisterHandler(id);
  }

  unregisterHandler(id) {
    const idx = this.handlerStack.findIndex((item) => item.id === id);
    if (idx !== -1) this.handlerStack.splice(idx, 1);
  }

  setBackBlocked(blocked) {
    this.isBackBlocked = Boolean(blocked);
  }

  async handleBackButton() {
    if (this.isBackBlocked) return;

    const plugins = (window.Capacitor && window.Capacitor.Plugins) || {};

    // 1A. Dismiss active keyboard first
    if (this.isKeyboardVisible) {
      try {
        if (plugins.Keyboard && typeof plugins.Keyboard.hide === 'function') {
          await plugins.Keyboard.hide();
        } else if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        this.isKeyboardVisible = false;
        return;
      } catch {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
          return;
        }
      }
    }

    // 1B. LIFO overlay stack (highest priority & most recently added first)
    while (this.handlerStack.length > 0) {
      const top = this.handlerStack.pop();
      if (!top) break;
      try {
        const handled = await top.handler();
        if (handled) return;
      } catch (err) {
        console.error('Back handler error:', err);
      }
    }

    // 2. Navigation adapter (inner screens / tabs)
    if (this.navigationAdapter) {
      if (
        this.navigationAdapter.isTabScreen &&
        this.navigationAdapter.isTabScreen() &&
        this.navigationAdapter.isHomeTab &&
        !this.navigationAdapter.isHomeTab() &&
        this.navigationAdapter.switchToHomeTab
      ) {
        this.navigationAdapter.switchToHomeTab();
        return;
      }

      if (!this.navigationAdapter.isHomeScreen()) {
        if (this.navigationAdapter.canGoBack()) {
          this.navigationAdapter.goBack();
        } else {
          this.navigationAdapter.goToHome();
        }
        return;
      }
    } else if (window.history.length > 1 && window.location.pathname !== '/' && window.location.pathname !== '') {
      window.history.back();
      return;
    }

    // 3. Home screen double-back exit
    const now = Date.now();
    if (now - this.lastBackPressTime < this.exitWindowMs) {
      if (this.onExitCallback) this.onExitCallback();
      if (plugins.App && typeof plugins.App.exitApp === 'function') {
        plugins.App.exitApp();
      }
    } else {
      this.lastBackPressTime = now;
      this.displayExitToast(this.toastMessage);
    }
  }

  displayExitToast(message) {
    if (this.customToast) {
      this.customToast(message);
      return;
    }
    const existing = document.getElementById('native-back-exit-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'native-back-exit-toast';
    toast.textContent = message;
    toast.style.cssText = `
      position: fixed;
      bottom: calc(28px + env(safe-area-inset-bottom, 16px));
      left: 50%;
      transform: translateX(-50%);
      background: #141413;
      color: #F5F2EC;
      padding: 10px 18px;
      border-radius: 999px;
      font-family: "Inter", -apple-system, sans-serif;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 8px 24px rgba(20, 20, 19, 0.25);
      z-index: 999999;
      pointer-events: none;
      opacity: 0;
      transition: opacity 180ms cubic-bezier(0.16, 1, 0.3, 1);
    `;
    document.body.appendChild(toast);
    requestAnimationFrame(() => { toast.style.opacity = '1'; });
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 220);
    }, this.exitWindowMs);
  }
}

export const backNavigation = new BackNavigationManager();
