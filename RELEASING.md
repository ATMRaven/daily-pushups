# Releasing `+1 Push-Ups` for Android

All Android APKs are compiled, verified, and signed exclusively on **GitHub Actions** (never locally).

- **App ID:** `com.atmraven.dailypushups` (immutable)
- **Web URL:** https://daily-pushups.atmr.workers.dev
- **Repository:** https://github.com/ATMRaven/daily-pushups

## One-Command Release

```bash
npm run release:android -- patch   # 1.0.0 -> 1.0.1
npm run release:android -- minor   # 1.0.1 -> 1.1.0
npm run release:android -- major   # 1.1.0 -> 2.0.0
```

This bumps `package.json`, commits and tags `vX.Y.Z`, pushes to GitHub, and watches the CI workflow build, verify the certificate fingerprint, publish `daily-pushups-<version>.apk`, `daily-pushups-latest.apk`, and `latest.json`.

## Required GitHub Secrets & Variables

| Type | Name |
| --- | --- |
| Secret | `ANDROID_KEYSTORE_BASE64` |
| Secret | `ANDROID_KEYSTORE_PASSWORD` |
| Secret | `ANDROID_KEY_ALIAS` |
| Secret | `ANDROID_KEY_PASSWORD` |
| Variable | `ANDROID_CERT_SHA256` |

## Keystore Backup

A local backup copy of `release.keystore` is saved outside git at `C:\Users\acer nitro\Documents\Android_Keystores\daily-pushups\release.keystore`. Never lose it—future in-app updates require the exact same signing key and `appId`.

## In-App Updates

Installed APKs check `https://github.com/ATMRaven/daily-pushups/releases/latest/download/latest.json` on launch, resume (throttled to 1 hour), and via the footer **Updates** button. Downloads stream natively with SHA-256 verification and hand off directly to Android's package installer via `FileProvider`.
