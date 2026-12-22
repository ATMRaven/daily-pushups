/**
 * In-App Self-Update Manager for Capacitor Android (Pure ES Module)
 *
 * Uses native ApkInstaller plugin (HttpURLConnection + MessageDigest SHA-256 + FileProvider)
 * so update checks and APK downloads bypass WebView CORS and JS base64 memory limits.
 */

import { backNavigation } from './back-navigation.js';

const DEFAULT_MANIFEST_URL = 'https://github.com/ATMRaven/daily-pushups/releases/latest/download/latest.json';
const FALLBACK_API_URL = 'https://api.github.com/repos/ATMRaven/daily-pushups/releases/latest';

export class UpdateManager {
  constructor(config = {}) {
    this.manifestUrl = config.manifestUrl || DEFAULT_MANIFEST_URL;
    this.apiFallbackUrl = config.apiFallbackUrl || FALLBACK_API_URL;
    this.checkIntervalMs = config.checkIntervalMs ?? 60 * 60 * 1000; // 1 hour
    this.showToast = config.showToast || this.defaultToast;
    this.lastCheckTimestamp = 0;
    this.isChecking = false;
    this.isDownloading = false;
  }

  get plugins() {
    return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins) || {};
  }

  isNative() {
    return Boolean(
      typeof window !== 'undefined' &&
      window.Capacitor &&
      typeof window.Capacitor.isNativePlatform === 'function' &&
      window.Capacitor.isNativePlatform()
    );
  }

  async init() {
    if (!this.isNative()) return;

    await this.checkPostUpdateCleanup();
    this.checkForUpdates({ silent: true });

    const { App } = this.plugins;
    if (App && typeof App.addListener === 'function') {
      App.addListener('appStateChange', (state) => {
        if (state && state.isActive) {
          if (Date.now() - this.lastCheckTimestamp > this.checkIntervalMs) {
            this.checkForUpdates({ silent: true });
          }
        }
      });
    }
  }

  async fetchManifestNative() {
    const { ApkInstaller } = this.plugins;
    const bust = `${this.manifestUrl}${this.manifestUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;

    if (ApkInstaller && typeof ApkInstaller.checkManifest === 'function') {
      try {
        const res = await ApkInstaller.checkManifest({ url: bust });
        if (res && res.json) {
          return JSON.parse(res.json);
        }
      } catch {
        // Fall back to CORS-enabled GitHub Releases API
      }
    }

    const apiRes = await fetch(`${this.apiFallbackUrl}?t=${Date.now()}`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (!apiRes.ok) {
      throw new Error(`HTTP ${apiRes.status}`);
    }
    const rel = await apiRes.json();
    const versionName = String(rel.tag_name || '').replace(/^v/, '');
    const parts = versionName.split('.').map((n) => parseInt(n, 10) || 0);
    const versionCode = (parts[0] || 1) * 10000 + (parts[1] || 0) * 100 + (parts[2] || 0);
    const apkAsset = Array.isArray(rel.assets)
      ? rel.assets.find((a) => a.name === 'daily-pushups-latest.apk' || /\.apk$/i.test(a.name))
      : null;
    if (!apkAsset) throw new Error('No APK asset in latest release');

    return {
      versionName,
      versionCode,
      apkUrl: apkAsset.browser_download_url,
      sha256: '',
      sizeBytes: apkAsset.size || 0,
      mandatory: false,
      releaseNotes: rel.body || `Release v${versionName}`,
      publishedAt: rel.published_at || '',
    };
  }

  async checkForUpdates(options = {}) {
    if (!this.isNative() || this.isChecking) return { hasUpdate: false };
    this.isChecking = true;
    this.lastCheckTimestamp = Date.now();

    try {
      const { App } = this.plugins;
      const appInfo = App ? await App.getInfo() : { version: '1.0.0', build: '10000' };
      const currentVersionCode = parseInt(appInfo.build, 10) || 1;
      const currentVersionName = appInfo.version || '1.0.0';

      const manifest = await this.fetchManifestNative();
      const hasUpdate = Number(manifest.versionCode) > currentVersionCode;
      const isMandatory = Boolean(
        manifest.mandatory ||
        (manifest.minSupportedVersionCode && currentVersionCode < manifest.minSupportedVersionCode)
      );

      if (hasUpdate) {
        this.showUpdateModal(manifest, isMandatory);
      } else if (!options.silent) {
        this.showToast(`Up to date · v${currentVersionName}`);
      }

      return { hasUpdate, manifest, currentVersionCode, currentVersionName };
    } catch {
      if (!options.silent) {
        this.showToast('No update found');
      }
      return { hasUpdate: false };
    } finally {
      this.isChecking = false;
    }
  }

  showUpdateModal(manifest, isMandatory) {
    const existing = document.getElementById('native-update-modal');
    if (existing) existing.remove();

    const sizeMb = manifest.sizeBytes ? `${(manifest.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : '';
    const overlay = document.createElement('div');
    overlay.id = 'native-update-modal';
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      background: rgba(20, 20, 19, 0.56);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000000;
      padding: 20px;
      font-family: "Inter", -apple-system, BlinkMacSystemFont, sans-serif;
    `;

    const unregisterBack = backNavigation.registerHandler(() => {
      if (isMandatory) return true;
      if (this.isDownloading) {
        if (window.confirm('Cancel update download?')) {
          this.cancelDownload();
          overlay.remove();
        }
        return true;
      }
      overlay.remove();
      return true;
    }, 100);

    const safeNotes = String(manifest.releaseNotes || 'Bug fixes and improvements.')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    overlay.innerHTML = `
      <div style="
        background: #131315;
        color: #FFFFFF;
        width: 100%;
        max-width: 380px;
        border-radius: 16px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-top: 2px solid #EF233C;
        padding: 22px;
        box-shadow: 0 24px 48px -12px rgba(0, 0, 0, 0.72);
        display: flex;
        flex-direction: column;
        gap: 14px;
      ">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <h3 style="margin:0;font-size:17px;font-weight:700;letter-spacing:-0.01em;">Update ready</h3>
          <span style="font-size:11.5px;font-weight:700;background:rgba(239,35,60,0.16);color:#FF4D5E;padding:3px 9px;border-radius:6px;font-variant-numeric:tabular-nums;">
            v${manifest.versionName}${sizeMb ? ` · ${sizeMb}` : ''}
          </span>
        </div>
        <p style="margin:0;font-size:13.5px;line-height:1.45;color:#C4C4CC;">${safeNotes}</p>
        <div id="upd-prog" style="display:none;flex-direction:column;gap:6px;">
          <div style="width:100%;height:6px;background:#1D1D21;border-radius:3px;overflow:hidden;">
            <div id="upd-bar" style="width:0%;height:100%;background:#EF233C;transition:width 140ms ease-out;"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11.5px;color:#92929C;font-variant-numeric:tabular-nums;">
            <span id="upd-label">Downloading…</span>
            <span id="upd-pct">0%</span>
          </div>
        </div>
        <div id="upd-err" style="display:none;font-size:12.5px;color:#FF4D5E;line-height:1.35;"></div>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:4px;">
          ${!isMandatory ? `<button type="button" id="upd-later" style="height:42px;padding:0 16px;border-radius:9px;border:1px solid rgba(255,255,255,0.16);background:#1D1D21;color:#C4C4CC;font-size:14px;font-weight:600;cursor:pointer;">Later</button>` : ''}
          <button type="button" id="upd-now" style="height:42px;padding:0 18px;border-radius:9px;border:0;background:#DC1C28;color:#FFFFFF;font-size:14px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;cursor:pointer;">Update now</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const btnLater = overlay.querySelector('#upd-later');
    const btnNow = overlay.querySelector('#upd-now');
    const progWrap = overlay.querySelector('#upd-prog');
    const bar = overlay.querySelector('#upd-bar');
    const lbl = overlay.querySelector('#upd-label');
    const pct = overlay.querySelector('#upd-pct');
    const errEl = overlay.querySelector('#upd-err');

    if (btnLater) {
      btnLater.addEventListener('click', () => {
        unregisterBack();
        overlay.remove();
      });
    }

    btnNow.addEventListener('click', async () => {
      btnNow.disabled = true;
      if (btnLater) btnLater.disabled = true;
      errEl.style.display = 'none';
      progWrap.style.display = 'flex';
      bar.style.width = '0%';
      pct.textContent = '0%';
      lbl.textContent = 'Checking permissions…';

      let progressHandle = null;
      const { ApkInstaller, Preferences } = this.plugins;

      try {
        if (!ApkInstaller) throw new Error('Installer plugin unavailable');

        const perm = await ApkInstaller.canRequestPackageInstalls();
        if (!perm || !perm.value) {
          const open = window.confirm('Allow installing updates from +1 Push-Ups in Android Settings?');
          if (open) {
            await ApkInstaller.openInstallPermissionSettings();
            throw new Error('Enable permission in Settings, then tap Retry.');
          }
          throw new Error('Install permission required.');
        }

        this.isDownloading = true;
        backNavigation.setBackBlocked(isMandatory);

        if (Preferences) {
          await Preferences.set({ key: 'PENDING_UPDATE_VERSION', value: String(manifest.versionName) });
        }

        progressHandle = await ApkInstaller.addListener('downloadProgress', (ev) => {
          const p = ev.percent || 0;
          bar.style.width = `${p}%`;
          pct.textContent = `${p}%`;
          const loadedMb = ((ev.loaded || 0) / 1048576).toFixed(1);
          const totalMb = ev.total > 0 ? ((ev.total || 0) / 1048576).toFixed(1) : '?';
          lbl.textContent = `Downloading ${loadedMb} / ${totalMb} MB`;
        });

        this.showToast('Android will ask you to confirm.');
        await ApkInstaller.downloadAndInstall({
          url: manifest.apkUrl,
          sha256: manifest.sha256 || '',
        });

        unregisterBack();
        overlay.remove();
      } catch (err) {
        errEl.style.display = 'block';
        errEl.textContent = err && err.message ? err.message : 'Update failed';
        btnNow.disabled = false;
        btnNow.textContent = 'Retry';
        if (btnLater) btnLater.disabled = false;
      } finally {
        this.isDownloading = false;
        backNavigation.setBackBlocked(false);
        if (progressHandle && typeof progressHandle.remove === 'function') {
          progressHandle.remove().catch(() => {});
        }
      }
    });
  }

  cancelDownload() {
    const { ApkInstaller } = this.plugins;
    if (ApkInstaller && typeof ApkInstaller.cancelDownload === 'function') {
      ApkInstaller.cancelDownload().catch(() => {});
    }
    this.isDownloading = false;
  }

  async checkPostUpdateCleanup() {
    try {
      const { App, Preferences, ApkInstaller } = this.plugins;
      if (ApkInstaller && typeof ApkInstaller.cleanupCachedApk === 'function') {
        await ApkInstaller.cleanupCachedApk().catch(() => {});
      }
      if (Preferences && App) {
        const pending = await Preferences.get({ key: 'PENDING_UPDATE_VERSION' });
        const info = await App.getInfo();
        if (pending && pending.value && info && info.version === pending.value) {
          this.showToast(`Updated to v${info.version}`);
          await Preferences.remove({ key: 'PENDING_UPDATE_VERSION' });
        }
      }
    } catch {
      // Best-effort cleanup
    }
  }

  defaultToast(msg) {
    const el = document.getElementById('toast');
    if (el) {
      el.textContent = msg;
      el.classList.add('is-visible');
      setTimeout(() => el.classList.remove('is-visible'), 2200);
    }
  }
}
