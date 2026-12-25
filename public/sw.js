// +1 Push-Ups Service Worker — Pure Cloudflare Web Push + MediaPipe Model Cache
const MODEL_CACHE = 'plusone-mediapipe-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('plusone-mediapipe-') && k !== MODEL_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Cache MediaPipe WASM & model binaries once downloaded (instant offline camera loads)
self.addEventListener('fetch', (event) => {
  const url = event.request.url;
  const isMediaPipe =
    url.includes('cdn.jsdelivr.net/npm/@mediapipe/tasks-vision') ||
    url.includes('storage.googleapis.com/mediapipe-models/pose_landmarker/');
  if (!isMediaPipe) return;

  event.respondWith(
    caches.open(MODEL_CACHE).then(async (cache) => {
      const hit = await cache.match(event.request);
      if (hit) return hit;
      const res = await fetch(event.request);
      if (res && res.ok) {
        cache.put(event.request, res.clone());
      }
      return res;
    })
  );
});

// Web Push (pure Cloudflare VAPID — zero Firebase!)
self.addEventListener('push', (event) => {
  let payload = { title: '+1 Push-Ups', body: 'Time for today’s reps!', url: '/' };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    if (event.data) payload.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || '+1 Push-Ups', {
      body: payload.body || 'Time for today’s reps!',
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      tag: 'plusone-nudge',
      renotify: true,
      vibrate: [120, 60, 120],
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if (c.url.includes(self.location.origin) && 'focus' in c) {
          return c.focus();
        }
      }
      return self.clients.openWindow ? self.clients.openWindow(targetUrl) : null;
    })
  );
});
