/**
 * API & Offline Rep-Queue Client (+1 Push-Ups v2.0)
 * Automatically targets https://daily-pushups.atmr.workers.dev inside Capacitor APK
 * and relative /api/* on web deployments.
 */

const PROD_ORIGIN = 'https://daily-pushups.atmr.workers.dev';
const TOKEN_KEY = 'plusone_token_v2';
const QUEUE_KEY = 'plusone_rep_queue_v2';
const MODEL_KEY = 'plusone_cam_model_v2';
const V1_KEY = 'plusone_pushups_v1';

export function isNativeApp() {
  return Boolean(
    typeof window !== 'undefined' &&
    window.Capacitor &&
    typeof window.Capacitor.isNativePlatform === 'function' &&
    window.Capacitor.isNativePlatform()
  );
}

export function getApiBase() {
  if (isNativeApp()) return PROD_ORIGIN;
  return '';
}

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
  // Sync token to native Android background nudge poller (zero Firebase!)
  const bridge = isNativeApp() ? window.Capacitor?.Plugins?.NudgeBridge : null;
  if (bridge) {
    if (token) bridge.configure({ apiUrl: PROD_ORIGIN, token }).catch(() => {});
    else bridge.clear().catch(() => {});
  }
}

export function getSavedModel() {
  try {
    const v = localStorage.getItem(MODEL_KEY);
    return v === 'full' ? 'full' : 'lite';
  } catch { return 'lite'; }
}

export function setSavedModel(key) {
  try { localStorage.setItem(MODEL_KEY, key === 'full' ? 'full' : 'lite'); } catch {}
}

export function readV1CompletedDays(todayDay) {
  try {
    const raw = localStorage.getItem(V1_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const map = parsed?.doneTodayMap || {};
    return Object.keys(map)
      .filter((k) => Boolean(map[k]))
      .map((k) => Number(k))
      .filter((d) => Number.isInteger(d) && d >= 1 && d < todayDay)
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

function loadQueue() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function saveQueue(arr) {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(arr)); } catch {}
}

export function getQueuedRepsForDay(dayNum) {
  return loadQueue().filter((q) => q.dayNum === dayNum).reduce((s, q) => s + q.addReps, 0);
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(`${getApiBase()}${path}`, { ...options, headers });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function enqueueAndSyncRep(dayNum, addReps = 1) {
  const q = loadQueue();
  q.push({ dayNum, addReps, ts: Date.now() });
  saveQueue(q);
  return flushRepQueue();
}

let flushing = false;
export async function flushRepQueue() {
  if (flushing || !getToken()) return null;
  flushing = true;
  let lastResp = null;
  try {
    while (true) {
      const q = loadQueue();
      if (!q.length) break;
      const head = q[0];
      // Batch consecutive reps for the same day up to 5 per request
      let batchCount = 0;
      let take = 0;
      while (take < q.length && q[take].dayNum === head.dayNum && batchCount + q[take].addReps <= 5) {
        batchCount += q[take].addReps;
        take++;
      }
      if (batchCount <= 0) break;
      try {
        lastResp = await apiFetch('/api/reps/save', {
          method: 'POST',
          body: JSON.stringify({ dayNum: head.dayNum, addReps: batchCount }),
        });
        const remaining = loadQueue().slice(take);
        saveQueue(remaining);
      } catch (err) {
        if (err.status === 400 || err.status === 401) {
          // Drop stale day entries so queue never stalls across midnight
          if (err.status === 400) {
            const remaining = loadQueue().filter((x) => x.dayNum !== head.dayNum);
            saveQueue(remaining);
            continue;
          }
        }
        break; // Offline / transient -> keep queued safely
      }
    }
    return lastResp;
  } finally {
    flushing = false;
  }
}

export function getClientTimezone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Algiers'; }
  catch { return 'Africa/Algiers'; }
}

// Strict Algerian Time (UTC+1, zero DST) helper mirroring server
export const ALGIERS_OFFSET_MS = 3_600_000;
export const DAY_MS = 86_400_000;
export const START_UTC = Date.UTC(2026, 11, 19);
export const TOTAL_DAYS = 365;

export function algiersNowInfo(nowMs = Date.now()) {
  const shifted = new Date(nowMs + ALGIERS_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate();
  const midUtc = Date.UTC(y, m, d);
  const rawDay = Math.floor((midUtc - START_UTC) / DAY_MS) + 1;
  const todayDay = Math.max(1, Math.min(TOTAL_DAYS, rawDay));
  const nextMidRealUtc = midUtc + DAY_MS - ALGIERS_OFFSET_MS;
  return {
    todayDay,
    rawDay,
    msUntilReset: Math.max(0, nextMidRealUtc - nowMs),
    dateStr: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
  };
}
