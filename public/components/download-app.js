/**
 * <download-app> Web Component — Tailored for +1's bone-paper Swiss editorial palette.
 *
 * - Inside native Capacitor Android app: hides web download CTA; renders compact
 *   "vX.Y.Z · Updates" trigger wired to `check-for-updates` event.
 * - On Android browsers: renders direct "Android APK" download pill.
 * - On Desktop browsers: renders compact download pill + interactive QR popover.
 * - On iOS browsers: renders quiet "Android APK" text note or collapses cleanly.
 */

const REPO_API = 'https://api.github.com/repos/ATMRaven/daily-pushups/releases/latest';
const FALLBACK_URL = 'https://github.com/ATMRaven/daily-pushups/releases/latest/download/daily-pushups-latest.apk';

class DownloadAppElement extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.release = null;
    this.nativeVersion = null;
    this.isNative = this.checkIsNative();
  }

  checkIsNative() {
    try {
      return Boolean(
        typeof window !== 'undefined' &&
        window.Capacitor &&
        typeof window.Capacitor.isNativePlatform === 'function' &&
        window.Capacitor.isNativePlatform()
      );
    } catch {
      return false;
    }
  }

  connectedCallback() {
    this.render();
    if (this.isNative) {
      this.loadNativeVersion();
    } else {
      this.fetchRelease();
    }
  }

  async loadNativeVersion() {
    try {
      const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (App && typeof App.getInfo === 'function') {
        const info = await App.getInfo();
        this.nativeVersion = info && info.version ? `v${info.version}` : null;
        this.render();
      }
    } catch {
      // Ignore
    }
  }

  async fetchRelease() {
    const apiUrl = this.getAttribute('api-url') || REPO_API;
    try {
      const res = await fetch(apiUrl, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      const asset = Array.isArray(data.assets)
        ? data.assets.find((a) => a.name === 'daily-pushups-latest.apk' || /\.apk$/i.test(a.name))
        : null;
      if (!asset) return;
      this.release = {
        version: data.tag_name || '',
        url: asset.browser_download_url || FALLBACK_URL,
        sizeMb: asset.size ? `${(asset.size / (1024 * 1024)).toFixed(1)} MB` : '',
      };
      this.render();
    } catch {
      // Gracefully keep fallback disabled if no release published yet
    }
  }

  detectOS() {
    const ua = navigator.userAgent || '';
    if (/android/i.test(ua)) return 'android';
    if (/iPad|iPhone|iPod/.test(ua)) return 'ios';
    return 'desktop';
  }

  render() {
    const sharedStyles = `
      :host {
        display: inline-flex;
        align-items: center;
        font-family: "Inter", -apple-system, BlinkMacSystemFont, sans-serif;
      }
      .pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 28px;
        padding: 0 10px;
        border-radius: 6px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: #131315;
        color: #FFFFFF;
        font-size: 11px;
        font-weight: 600;
        text-decoration: none;
        white-space: nowrap;
        flex-shrink: 0;
        cursor: pointer;
        font-variant-numeric: tabular-nums;
        transition: background-color 160ms ease, border-color 160ms ease;
      }
      .pill:hover {
        background: #1D1D21;
        border-color: rgba(239, 35, 60, 0.55);
      }
      .pill:focus-visible {
        outline: 2px solid #EF233C;
        outline-offset: 2px;
      }
      .meta {
        color: #92929C;
        font-weight: 500;
      }
      .wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .qr-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border-radius: 6px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: #131315;
        color: #C4C4CC;
        cursor: pointer;
        padding: 0;
      }
      .qr-btn:hover {
        background: #1D1D21;
        border-color: rgba(239, 35, 60, 0.55);
        color: #FFFFFF;
      }
      .qr-pop {
        display: none;
        position: absolute;
        bottom: calc(100% + 10px);
        right: 0;
        background: #131315;
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 12px;
        padding: 12px;
        box-shadow: 0 18px 40px -12px rgba(0, 0, 0, 0.8);
        text-align: center;
        z-index: 50;
      }
      .qr-wrap:hover .qr-pop,
      .qr-wrap:focus-within .qr-pop {
        display: block;
      }
      .qr-pop img {
        width: 132px;
        height: 132px;
        display: block;
        border-radius: 6px;
        background: #FFFFFF;
        padding: 4px;
      }
      .qr-note {
        margin-top: 7px;
        font-size: 10.5px;
        font-weight: 600;
        color: #C4C4CC;
        white-space: nowrap;
      }
      .ios-note {
        font-size: 11px;
        color: #92929C;
      }
    `;

    // Inside native Android app: never show website download CTA; show compact update check
    if (this.isNative) {
      this.shadowRoot.innerHTML = `
        <style>${sharedStyles}</style>
        <button type="button" class="pill" id="upd-check-btn">
          <span>${this.nativeVersion || 'App'}</span>
          <span class="meta">· Updates</span>
        </button>
      `;
      const btn = this.shadowRoot.querySelector('#upd-check-btn');
      if (btn) {
        btn.addEventListener('click', () => {
          this.dispatchEvent(new CustomEvent('check-for-updates', { bubbles: true, composed: true }));
        });
      }
      return;
    }

    // Hide cleanly in browser until a live GitHub release APK exists
    if (!this.release) {
      this.shadowRoot.innerHTML = '';
      return;
    }

    const os = this.detectOS();
    const meta = [this.release.version, this.release.sizeMb].filter(Boolean).join(' · ');

    if (os === 'ios') {
      this.shadowRoot.innerHTML = `<style>${sharedStyles}</style><span class="ios-note">Android APK ${this.release.version}</span>`;
      return;
    }

    const downloadSvg = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;

    if (os === 'android') {
      this.shadowRoot.innerHTML = `
        <style>${sharedStyles}</style>
        <a class="pill" href="${this.release.url}" download>
          ${downloadSvg}
          <span>Get App</span>
          ${meta ? `<span class="meta">${meta}</span>` : ''}
        </a>
      `;
      return;
    }

    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=4&data=${encodeURIComponent(this.release.url)}`;
    const qrSvg = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>`;

    this.shadowRoot.innerHTML = `
      <style>${sharedStyles}</style>
      <div class="wrap">
        <a class="pill" href="${this.release.url}" download>
          ${downloadSvg}
          <span>Android APK</span>
          ${meta ? `<span class="meta">${meta}</span>` : ''}
        </a>
        <div class="qr-wrap">
          <button type="button" class="qr-btn" aria-label="Show QR code for Android APK">${qrSvg}</button>
          <div class="qr-pop">
            <img src="${qrUrl}" alt="Scan to download Android APK" loading="lazy" />
            <div class="qr-note">Scan to install</div>
          </div>
        </div>
      </div>
    `;
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('download-app')) {
  customElements.define('download-app', DownloadAppElement);
}
