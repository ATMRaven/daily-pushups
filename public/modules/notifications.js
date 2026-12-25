/**
 * Unified Notifications Manager (Zero Firebase!)
 * - Android APK: @capacitor/local-notifications (daily reminders auto-cancelled when today is done)
 *                + native NudgeBridge 15-min background AlarmManager poller for friend nudges.
 * - Web / PWA:   Pure Cloudflare Web Push (VAPID via /sw.js) for instant background friend nudges.
 */

import { isNativeApp, apiFetch, algiersNowInfo } from './api.js';

const CHANNEL_ID = 'plusone-reminders';
const REMINDER_BASE_ID = 7100;

function base64UrlToUint8Array(base64Url) {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

export async function ensureServiceWorker() {
  if (isNativeApp() || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

export async function enableNotifications(vapidPublicKey) {
  if (isNativeApp()) {
    const ln = window.Capacitor?.Plugins?.LocalNotifications;
    if (!ln) return false;
    try {
      const perm = await ln.requestPermissions();
      const granted = perm?.display === 'granted';
      if (granted && ln.createChannel) {
        await ln.createChannel({
          id: CHANNEL_ID,
          name: 'Daily Push-Up Reminders',
          description: 'Scheduled reminders and friend nudges',
          importance: 4,
          visibility: 1,
          vibration: true,
        }).catch(() => {});
      }
      return granted;
    } catch {
      return false;
    }
  }

  // Web / PWA: standard Notification + pure Cloudflare Web Push (VAPID)
  if (typeof Notification === 'undefined') return false;
  try {
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm !== 'granted') return false;
    if (vapidPublicKey && 'PushManager' in window) {
      const reg = await ensureServiceWorker();
      if (reg) {
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: base64UrlToUint8Array(vapidPublicKey),
          });
        }
        await apiFetch('/api/push/subscribe', {
          method: 'POST',
          body: JSON.stringify(sub.toJSON()),
        }).catch(() => {});
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function syncLocalReminders({ enabled, times, todayCompleted, todayReps, todayTarget }) {
  if (!isNativeApp()) return;
  const ln = window.Capacitor?.Plugins?.LocalNotifications;
  if (!ln) return;
  try {
    // Clear previous reminder IDs (7100..7129)
    const pending = await ln.getPending().catch(() => ({ notifications: [] }));
    const ours = (pending?.notifications || []).filter((n) => n.id >= REMINDER_BASE_ID && n.id < REMINDER_BASE_ID + 40);
    if (ours.length) {
      await ln.cancel({ notifications: ours.map((n) => ({ id: n.id })) }).catch(() => {});
    }
    if (!enabled || !Array.isArray(times) || !times.length) return;

    const perm = await ln.checkPermissions().catch(() => ({ display: 'prompt' }));
    if (perm?.display !== 'granted') return;

    const now = new Date();
    const { todayDay } = algiersNowInfo();
    const notifications = [];
    let id = REMINDER_BASE_ID;

    // Schedule next 3 days explicitly so completing today skips ONLY today's remaining times!
    for (let dayOffset = 0; dayOffset < 3; dayOffset++) {
      const dayNum = Math.min(365, todayDay + dayOffset);
      if (dayOffset === 0 && todayCompleted) continue;

      for (const t of times.slice(0, 6)) {
        const [hh, mm] = t.split(':').map(Number);
        const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hh, mm, 0, 0);
        if (at.getTime() <= now.getTime() + 5000) continue;

        const left = dayOffset === 0 ? Math.max(1, todayTarget - todayReps) : dayNum;
        notifications.push({
          id: id++,
          title: `Day ${dayNum} · ${left} push-up${left === 1 ? '' : 's'} left`,
          body: 'Open the camera and lock in today’s reps.',
          channelId: CHANNEL_ID,
          smallIcon: 'ic_stat_plusone',
          iconColor: '#EF233C',
          schedule: { at, allowWhileIdle: true },
        });
      }
    }

    if (notifications.length) {
      await ln.schedule({ notifications });
    }
  } catch {
    // Graceful no-op if alarm permissions are restricted
  }
}

export function showInAppNotification(title, body) {
  if (!isNativeApp() && typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
    try { new Notification(title, { body, icon: '/favicon.svg' }); } catch {}
  }
}
