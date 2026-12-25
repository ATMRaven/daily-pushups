import { DurableObject } from 'cloudflare:workers';
import { buildPushPayload } from '@block65/webcrypto-web-push';

// Challenge clock: locked strictly to Algerian time (Africa/Algiers, UTC+1, no DST)
const ALGIERS_OFFSET_MS = 3_600_000;
const DAY_MS = 86_400_000;
const START_UTC = Date.UTC(2026, 11, 19); // Day 1 = 2026-12-19, Day 7 = 2026-12-25
const TOTAL_DAYS = 365;
const NUDGE_COOLDOWN_MS = 15 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const VALID_AVATARS = new Set([
  'alpine', 'eclipse', 'wave', 'sunbar', 'owl', 'skull',
  'katana', 'strata', 'bauhaus', 'comet', 'grip', 'serpent',
  // Legacy v2.0 IDs retained for existing accounts
  'apex', 'anvil', 'bolt', 'ronin', 'wolf', 'phoenix',
  'titan', 'pulse', 'falcon', 'helm', 'fang', 'crown',
]);

function algiersNowInfo(nowMs = Date.now()) {
  const shifted = new Date(nowMs + ALGIERS_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate();
  const algiersMidnightUtc = Date.UTC(y, m, d);
  const rawDay = Math.floor((algiersMidnightUtc - START_UTC) / DAY_MS) + 1;
  const todayDay = Math.max(1, Math.min(TOTAL_DAYS, rawDay));
  const nextMidnightRealUtc = algiersMidnightUtc + DAY_MS - ALGIERS_OFFSET_MS;
  const msUntilReset = Math.max(0, nextMidnightRealUtc - nowMs);
  const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { dateStr, rawDay, todayDay, msUntilReset, resetAtIso: new Date(nextMidnightRealUtc).toISOString(), serverNowMs: nowMs };
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomHex(byteLen = 16) {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

function generateGroupCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < 6; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hashPin(pin, saltHex) {
  const enc = new TextEncoder().encode(`plusone-v2:${saltHex}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  return bytesToHex(new Uint8Array(digest));
}

function isAllowedOrigin(origin) {
  if (!origin) return false;
  return (
    origin === 'https://daily-pushups.atmr.workers.dev' ||
    origin === 'https://localhost' ||
    origin === 'http://localhost' ||
    origin === 'capacitor://localhost' ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  );
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allow = isAllowedOrigin(origin) ? origin : 'https://daily-pushups.atmr.workers.dev';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

function jsonResp(request, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(request),
    },
  });
}

function normalizeUsername(raw) {
  const s = String(raw || '').trim();
  if (s.length < 2 || s.length > 18) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(s)) return null;
  return { display: s, lower: s.toLowerCase() };
}

function normalizePin(raw) {
  const s = String(raw || '').trim();
  return /^\d{4}$/.test(s) ? s : null;
}

function normalizeTimes(arr) {
  if (!Array.isArray(arr)) return ['10:00', '18:00', '21:30'];
  const valid = [];
  const seen = new Set();
  for (const t of arr) {
    const s = String(t || '').trim();
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(s) && !seen.has(s)) {
      seen.add(s);
      valid.push(s);
    }
  }
  return valid.sort().slice(0, 6);
}

function computeStreak(doneSet, todayDay) {
  let streak = 0;
  let d = doneSet.has(todayDay) ? todayDay : todayDay - 1;
  while (d >= 1 && doneSet.has(d)) {
    streak++;
    d--;
  }
  return streak;
}

export class PushupsStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          username_lower TEXT NOT NULL UNIQUE,
          pin_hash TEXT NOT NULL,
          pin_salt TEXT NOT NULL,
          avatar_id TEXT NOT NULL DEFAULT 'apex',
          timezone TEXT NOT NULL DEFAULT 'Africa/Algiers',
          created_at TEXT NOT NULL,
          last_seen_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS groups (
          id TEXT PRIMARY KEY,
          code TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          created_by TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS group_members (
          group_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          joined_at TEXT NOT NULL,
          PRIMARY KEY (group_id, user_id)
        );
        CREATE TABLE IF NOT EXISTS daily_logs (
          user_id TEXT NOT NULL,
          day_num INTEGER NOT NULL,
          reps_saved INTEGER NOT NULL DEFAULT 0,
          target_reps INTEGER NOT NULL,
          completed INTEGER NOT NULL DEFAULT 0,
          completed_at TEXT,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (user_id, day_num)
        );
        CREATE TABLE IF NOT EXISTS push_subscriptions (
          endpoint TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          p256dh TEXT NOT NULL,
          auth TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS nudges (
          id TEXT PRIMARY KEY,
          from_user_id TEXT NOT NULL,
          from_username TEXT NOT NULL,
          to_user_id TEXT NOT NULL,
          group_id TEXT,
          day_num INTEGER NOT NULL,
          message TEXT NOT NULL,
          created_ms INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          delivered_at TEXT
        );
        CREATE TABLE IF NOT EXISTS user_reminders (
          user_id TEXT PRIMARY KEY,
          enabled INTEGER NOT NULL DEFAULT 1,
          times_json TEXT NOT NULL DEFAULT '["10:00","18:00","21:30"]',
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_gm_user ON group_members(user_id);
        CREATE INDEX IF NOT EXISTS idx_logs_user ON daily_logs(user_id);
        CREATE INDEX IF NOT EXISTS idx_nudges_to ON nudges(to_user_id, delivered_at);
        CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);
      `);
    });
  }

  _requireUser(token) {
    if (!token || typeof token !== 'string') return null;
    const rows = this.sql.exec(
      `SELECT u.id, u.username, u.avatar_id, u.timezone, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`,
      token
    ).toArray();
    if (!rows.length) return null;
    this.sql.exec('UPDATE users SET last_seen_at = ? WHERE id = ?', new Date().toISOString(), rows[0].id);
    return rows[0];
  }

  _userState(userId, todayDay) {
    const userRow = this.sql.exec(
      'SELECT id, username, avatar_id, timezone, created_at FROM users WHERE id = ?',
      userId
    ).toArray()[0];
    if (!userRow) return null;

    const logs = this.sql.exec(
      'SELECT day_num, reps_saved, target_reps, completed, completed_at, updated_at FROM daily_logs WHERE user_id = ? ORDER BY day_num ASC',
      userId
    ).toArray();

    const remRow = this.sql.exec(
      'SELECT enabled, times_json FROM user_reminders WHERE user_id = ?',
      userId
    ).toArray()[0];
    let times = ['10:00', '18:00', '21:30'];
    if (remRow?.times_json) {
      try { times = normalizeTimes(JSON.parse(remRow.times_json)); } catch {}
    }

    const doneSet = new Set(logs.filter((l) => l.completed === 1).map((l) => l.day_num));
    const todayLog = logs.find((l) => l.day_num === todayDay) || {
      day_num: todayDay,
      reps_saved: 0,
      target_reps: todayDay,
      completed: 0,
      completed_at: null,
    };

    const groups = this._getGroupsForUser(userId, todayDay);
    return {
      user: {
        id: userRow.id,
        username: userRow.username,
        avatarId: userRow.avatar_id,
        timezone: userRow.timezone,
        createdAt: userRow.created_at,
      },
      today: {
        dayNum: todayDay,
        repsSaved: todayLog.reps_saved,
        targetReps: todayDay,
        completed: todayLog.completed === 1,
        completedAt: todayLog.completed_at,
      },
      streak: computeStreak(doneSet, todayDay),
      dailyLogs: logs.map((l) => ({
        dayNum: l.day_num,
        repsSaved: l.reps_saved,
        targetReps: l.target_reps,
        completed: l.completed === 1,
        completedAt: l.completed_at,
      })),
      reminders: {
        enabled: remRow ? remRow.enabled === 1 : true,
        times,
      },
      groups,
    };
  }

  _getGroupsForUser(userId, todayDay) {
    const gRows = this.sql.exec(
      `SELECT g.id, g.code, g.name, g.created_by, g.created_at
       FROM groups g JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = ?
       ORDER BY gm.joined_at ASC`,
      userId
    ).toArray();

    const nowMs = Date.now();
    return gRows.map((g) => {
      const mRows = this.sql.exec(
        `SELECT u.id, u.username, u.avatar_id, u.last_seen_at
         FROM group_members gm JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = ?
         ORDER BY u.username_lower ASC`,
        g.id
      ).toArray();

      const members = mRows.map((m) => {
        const logs = this.sql.exec(
          'SELECT day_num, reps_saved, completed FROM daily_logs WHERE user_id = ?',
          m.id
        ).toArray();
        const doneSet = new Set(logs.filter((l) => l.completed === 1).map((l) => l.day_num));
        const todayLog = logs.find((l) => l.day_num === todayDay);
        const totalReps = logs.reduce((acc, l) => acc + Math.max(l.reps_saved, l.completed === 1 ? l.day_num : 0), 0);
        const lastNudge = this.sql.exec(
          'SELECT created_ms FROM nudges WHERE from_user_id = ? AND to_user_id = ? ORDER BY created_ms DESC LIMIT 1',
          userId, m.id
        ).toArray()[0];
        const cooldownMs = lastNudge ? Math.max(0, NUDGE_COOLDOWN_MS - (nowMs - lastNudge.created_ms)) : 0;
        const completed = todayLog ? todayLog.completed === 1 : false;

        return {
          id: m.id,
          username: m.username,
          avatarId: m.avatar_id,
          isSelf: m.id === userId,
          todayReps: todayLog ? todayLog.reps_saved : 0,
          todayTarget: todayDay,
          completed,
          streak: computeStreak(doneSet, todayDay),
          totalReps,
          daysDone: doneSet.size,
          lastSeenAt: m.last_seen_at,
          canNudge: m.id !== userId && !completed && cooldownMs === 0,
          cooldownSec: Math.ceil(cooldownMs / 1000),
        };
      });

      members.sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? -1 : 1;
        if (b.todayReps !== a.todayReps) return b.todayReps - a.todayReps;
        return b.totalReps - a.totalReps;
      });

      return {
        id: g.id,
        code: g.code,
        name: g.name,
        createdAt: g.created_at,
        memberCount: members.length,
        doneCount: members.filter((m) => m.completed).length,
        members,
      };
    });
  }

  async register({ username, pin, avatarId, timezone, migratedDays }) {
    const u = normalizeUsername(username);
    if (!u) return { error: 'Username must be 2–18 chars (letters, numbers, . _ -)', status: 400 };
    const p = normalizePin(pin);
    if (!p) return { error: 'PIN must be exactly 4 digits', status: 400 };
    const avatar = VALID_AVATARS.has(avatarId) ? avatarId : 'alpine';
    const tz = typeof timezone === 'string' && timezone.length <= 64 ? timezone : 'Africa/Algiers';

    const existing = this.sql.exec('SELECT id FROM users WHERE username_lower = ?', u.lower).toArray();
    if (existing.length) return { error: 'Username already taken — try Sign In instead', status: 409 };

    const { todayDay } = algiersNowInfo();
    const userId = crypto.randomUUID();
    const salt = randomHex(16);
    const pinHash = await hashPin(p, salt);
    const now = new Date().toISOString();

    this.sql.exec(
      `INSERT INTO users (id, username, username_lower, pin_hash, pin_salt, avatar_id, timezone, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      userId, u.display, u.lower, pinHash, salt, avatar, tz, now, now
    );

    // One-time v1 migration: ONLY past completed days (1..todayDay-1) — never today (no cheating!)
    if (Array.isArray(migratedDays)) {
      for (const rawD of migratedDays) {
        const d = Number(rawD);
        if (Number.isInteger(d) && d >= 1 && d < todayDay) {
          this.sql.exec(
            `INSERT OR IGNORE INTO daily_logs (user_id, day_num, reps_saved, target_reps, completed, completed_at, updated_at)
             VALUES (?, ?, ?, ?, 1, ?, ?)`,
            userId, d, d, d, now, now
          );
        }
      }
    }

    this.sql.exec(
      `INSERT OR IGNORE INTO user_reminders (user_id, enabled, times_json, updated_at)
       VALUES (?, 1, '["10:00","18:00","21:30"]', ?)`,
      userId, now
    );

    const token = randomHex(32);
    this.sql.exec('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)', token, userId, now);
    return { status: 201, token, ...this._userState(userId, todayDay), ...algiersNowInfo() };
  }

  async login({ username, pin }) {
    const u = normalizeUsername(username);
    const p = normalizePin(pin);
    if (!u || !p) return { error: 'Enter your username and 4-digit PIN', status: 400 };

    const row = this.sql.exec(
      'SELECT id, pin_hash, pin_salt FROM users WHERE username_lower = ?',
      u.lower
    ).toArray()[0];
    if (!row) return { error: 'Wrong username or PIN', status: 401 };

    const candidate = await hashPin(p, row.pin_salt);
    if (!timingSafeEqualStr(candidate, row.pin_hash)) {
      return { error: 'Wrong username or PIN', status: 401 };
    }

    const token = randomHex(32);
    this.sql.exec('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)', token, row.id, new Date().toISOString());
    const info = algiersNowInfo();
    return { status: 200, token, ...this._userState(row.id, info.todayDay), ...info };
  }

  logout(token) {
    if (token) this.sql.exec('DELETE FROM sessions WHERE token = ?', token);
    return { ok: true };
  }

  getMe(token) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    const info = algiersNowInfo();
    return { status: 200, ...this._userState(user.id, info.todayDay), ...info };
  }

  updateProfile(token, { avatarId, timezone }) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    const nextAvatar = VALID_AVATARS.has(avatarId) ? avatarId : user.avatar_id;
    const nextTz = typeof timezone === 'string' && timezone.trim().length > 0 && timezone.length <= 64
      ? timezone.trim()
      : user.timezone;
    this.sql.exec('UPDATE users SET avatar_id = ?, timezone = ? WHERE id = ?', nextAvatar, nextTz, user.id);
    const info = algiersNowInfo();
    return { status: 200, ...this._userState(user.id, info.todayDay), ...info };
  }

  saveReps(token, { dayNum, addReps }) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    const info = algiersNowInfo();
    const targetDay = info.todayDay;
    if (Number(dayNum) !== targetDay) {
      return { error: `Reps can only be saved for Day ${targetDay} (Algerian time)`, status: 400 };
    }
    const delta = Math.floor(Number(addReps));
    if (!Number.isFinite(delta) || delta < 1 || delta > 5) {
      return { error: 'Invalid rep increment (must be 1–5)', status: 400 };
    }

    const now = new Date().toISOString();
    const cur = this.sql.exec(
      'SELECT reps_saved, completed FROM daily_logs WHERE user_id = ? AND day_num = ?',
      user.id, targetDay
    ).toArray()[0];

    const prevSaved = cur ? cur.reps_saved : 0;
    const nextSaved = Math.min(targetDay, prevSaved + delta);
    const alreadyDone = cur ? cur.completed : 0;

    this.sql.exec(
      `INSERT INTO daily_logs (user_id, day_num, reps_saved, target_reps, completed, completed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, day_num) DO UPDATE SET
         reps_saved = excluded.reps_saved,
         target_reps = excluded.target_reps,
         updated_at = excluded.updated_at`,
      user.id, targetDay, nextSaved, targetDay, alreadyDone, alreadyDone ? now : null, now
    );

    return {
      status: 200,
      today: {
        dayNum: targetDay,
        repsSaved: nextSaved,
        targetReps: targetDay,
        completed: alreadyDone === 1,
      },
      ...info,
    };
  }

  completeToday(token) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    const info = algiersNowInfo();
    const targetDay = info.todayDay;

    const cur = this.sql.exec(
      'SELECT reps_saved, completed FROM daily_logs WHERE user_id = ? AND day_num = ?',
      user.id, targetDay
    ).toArray()[0];

    const saved = cur ? cur.reps_saved : 0;
    if (saved < targetDay) {
      return { error: `Finish ${targetDay - saved} more camera-verified reps first`, status: 400 };
    }

    const now = new Date().toISOString();
    this.sql.exec(
      'UPDATE daily_logs SET completed = 1, completed_at = COALESCE(completed_at, ?), updated_at = ? WHERE user_id = ? AND day_num = ?',
      now, now, user.id, targetDay
    );
    return { status: 200, ...this._userState(user.id, targetDay), ...info };
  }

  createGroup(token, { name }) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    const cleanName = String(name || '').trim().slice(0, 28);
    if (cleanName.length < 2) return { error: 'Group name must be at least 2 characters', status: 400 };

    let code = generateGroupCode();
    for (let i = 0; i < 6; i++) {
      const taken = this.sql.exec('SELECT id FROM groups WHERE code = ?', code).toArray();
      if (!taken.length) break;
      code = generateGroupCode();
    }

    const groupId = crypto.randomUUID();
    const now = new Date().toISOString();
    this.sql.exec(
      'INSERT INTO groups (id, code, name, created_by, created_at) VALUES (?, ?, ?, ?, ?)',
      groupId, code, cleanName, user.id, now
    );
    this.sql.exec(
      'INSERT INTO group_members (group_id, user_id, joined_at) VALUES (?, ?, ?)',
      groupId, user.id, now
    );

    const info = algiersNowInfo();
    return { status: 201, code, groupId, groups: this._getGroupsForUser(user.id, info.todayDay), ...info };
  }

  joinGroup(token, { code }) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    const clean = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 6) return { error: 'Enter a valid 6-character group code', status: 400 };

    const g = this.sql.exec('SELECT id, name, code FROM groups WHERE code = ?', clean).toArray()[0];
    if (!g) return { error: 'Group code not found', status: 404 };

    this.sql.exec(
      'INSERT OR IGNORE INTO group_members (group_id, user_id, joined_at) VALUES (?, ?, ?)',
      g.id, user.id, new Date().toISOString()
    );
    const info = algiersNowInfo();
    return { status: 200, joined: g, groups: this._getGroupsForUser(user.id, info.todayDay), ...info };
  }

  leaveGroup(token, { groupId }) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    this.sql.exec('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', String(groupId || ''), user.id);
    const info = algiersNowInfo();
    return { status: 200, groups: this._getGroupsForUser(user.id, info.todayDay), ...info };
  }

  getGroups(token) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    const info = algiersNowInfo();
    return { status: 200, groups: this._getGroupsForUser(user.id, info.todayDay), ...info };
  }

  saveReminders(token, { enabled, times }) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    const cleanTimes = normalizeTimes(times);
    const en = enabled ? 1 : 0;
    this.sql.exec(
      `INSERT INTO user_reminders (user_id, enabled, times_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         enabled = excluded.enabled,
         times_json = excluded.times_json,
         updated_at = excluded.updated_at`,
      user.id, en, JSON.stringify(cleanTimes), new Date().toISOString()
    );
    return { status: 200, reminders: { enabled: en === 1, times: cleanTimes } };
  }

  savePushSubscription(token, sub) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return { error: 'Invalid push subscription', status: 400 };
    }
    this.sql.exec(
      `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET
         user_id = excluded.user_id,
         p256dh = excluded.p256dh,
         auth = excluded.auth`,
      String(sub.endpoint), user.id, String(sub.keys.p256dh), String(sub.keys.auth), new Date().toISOString()
    );
    return { status: 200, ok: true };
  }

  deletePushSubscription(token, endpoint) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    this.sql.exec('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', String(endpoint || ''), user.id);
    return { status: 200, ok: true };
  }

  removePushEndpoints(endpoints) {
    for (const ep of endpoints) {
      this.sql.exec('DELETE FROM push_subscriptions WHERE endpoint = ?', String(ep));
    }
  }

  sendNudge(token, { toUserId, groupId }) {
    const sender = this._requireUser(token);
    if (!sender) return { error: 'Unauthorized', status: 401 };
    const targetId = String(toUserId || '');
    if (!targetId || targetId === sender.id) return { error: 'Invalid recipient', status: 400 };

    // Confirm sender and recipient share a group
    const shared = this.sql.exec(
      `SELECT a.group_id FROM group_members a
       JOIN group_members b ON b.group_id = a.group_id
       WHERE a.user_id = ? AND b.user_id = ?
       LIMIT 1`,
      sender.id, targetId
    ).toArray();
    if (!shared.length) return { error: 'User is not in your group', status: 403 };

    const info = algiersNowInfo();
    const tLog = this.sql.exec(
      'SELECT reps_saved, completed FROM daily_logs WHERE user_id = ? AND day_num = ?',
      targetId, info.todayDay
    ).toArray()[0];
    if (tLog && tLog.completed === 1) {
      return { error: 'They already crushed today’s push-ups!', status: 400 };
    }

    const nowMs = Date.now();
    const recent = this.sql.exec(
      'SELECT created_ms FROM nudges WHERE from_user_id = ? AND to_user_id = ? ORDER BY created_ms DESC LIMIT 1',
      sender.id, targetId
    ).toArray()[0];
    if (recent && nowMs - recent.created_ms < NUDGE_COOLDOWN_MS) {
      const waitSec = Math.ceil((NUDGE_COOLDOWN_MS - (nowMs - recent.created_ms)) / 1000);
      return { error: `Cooldown active · try again in ${Math.ceil(waitSec / 60)}m`, status: 429, cooldownSec: waitSec };
    }

    const rem = Math.max(1, info.todayDay - (tLog ? tLog.reps_saved : 0));
    const msg = `${sender.username} nudged you: ${rem} push-up${rem === 1 ? '' : 's'} left today!`;
    const id = crypto.randomUUID();
    this.sql.exec(
      `INSERT INTO nudges (id, from_user_id, from_username, to_user_id, group_id, day_num, message, created_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, sender.id, sender.username, targetId, groupId || shared[0].group_id, info.todayDay, msg, nowMs, new Date(nowMs).toISOString()
    );

    const subs = this.sql.exec(
      'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?',
      targetId
    ).toArray();

    return {
      status: 201,
      nudge: { id, message: msg, cooldownSec: Math.ceil(NUDGE_COOLDOWN_MS / 1000) },
      subscriptions: subs.map((s) => ({ endpoint: s.endpoint, expirationTime: null, keys: { p256dh: s.p256dh, auth: s.auth } })),
      title: '+1 Push-Ups Nudge',
      body: msg,
    };
  }

  pollNudges(token) {
    const user = this._requireUser(token);
    if (!user) return { error: 'Unauthorized', status: 401 };
    const rows = this.sql.exec(
      `SELECT id, from_username, message, day_num, created_at
       FROM nudges WHERE to_user_id = ? AND delivered_at IS NULL
       ORDER BY created_ms ASC LIMIT 10`,
      user.id
    ).toArray();
    if (rows.length) {
      const now = new Date().toISOString();
      for (const r of rows) {
        this.sql.exec('UPDATE nudges SET delivered_at = ? WHERE id = ?', now, r.id);
      }
    }
    return { status: 200, nudges: rows };
  }

  // Maintenance / explicit owner-requested completion (NO HTTP endpoint exposed — RPC only!)
  adminMarkDayDone(username, dayNum) {
    const u = normalizeUsername(username);
    if (!u) return { error: 'Invalid username' };
    const row = this.sql.exec('SELECT id, username FROM users WHERE username_lower = ?', u.lower).toArray()[0];
    if (!row) return { error: 'User not found' };
    const d = Math.floor(Number(dayNum));
    if (!Number.isInteger(d) || d < 1 || d > TOTAL_DAYS) return { error: 'Invalid day' };
    const now = new Date().toISOString();
    this.sql.exec(
      `INSERT INTO daily_logs (user_id, day_num, reps_saved, target_reps, completed, completed_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(user_id, day_num) DO UPDATE SET
         reps_saved = MAX(reps_saved, excluded.target_reps),
         completed = 1,
         completed_at = COALESCE(completed_at, excluded.completed_at),
         updated_at = excluded.updated_at`,
      row.id, d, d, d, now, now
    );
    return { ok: true, username: row.username, dayNum: d };
  }
}

function getBearer(request) {
  const h = request.headers.get('Authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
}

async function dispatchWebPushes(env, stub, subscriptions, title, body) {
  if (!subscriptions.length || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  const vapid = {
    subject: env.VAPID_SUBJECT || 'mailto:noreply@daily-pushups.atmr.workers.dev',
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
  };
  const dead = [];
  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        const msg = await buildPushPayload(
          { data: JSON.stringify({ title, body, url: '/' }), options: { ttl: 3600, urgency: 'high' } },
          sub,
          vapid
        );
        const res = await fetch(sub.endpoint, { method: 'POST', headers: msg.headers, body: msg.body });
        if (res.status === 404 || res.status === 410) dead.push(sub.endpoint);
      } catch {
        // Ignore transient endpoint errors
      }
    })
  );
  if (dead.length) {
    await stub.removePushEndpoints(dead);
  }
}

async function parseJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const stub = env.STORE.getByName('global');
    const token = getBearer(request);
    const p = url.pathname;

    try {
      if (p === '/api/geo' && request.method === 'GET') {
        return jsonResp(request, {
          timezone: request.cf?.timezone || 'Africa/Algiers',
          country: request.cf?.country || 'DZ',
          vapidPublicKey: env.VAPID_PUBLIC_KEY || null,
          ...algiersNowInfo(),
        });
      }

      if (p === '/api/auth/register' && request.method === 'POST') {
        const body = await parseJson(request);
        if (!body) return jsonResp(request, { error: 'Invalid JSON' }, 400);
        const res = await stub.register(body);
        return jsonResp(request, { ...res, vapidPublicKey: env.VAPID_PUBLIC_KEY || null }, res.status || 200);
      }

      if (p === '/api/auth/login' && request.method === 'POST') {
        const body = await parseJson(request);
        if (!body) return jsonResp(request, { error: 'Invalid JSON' }, 400);
        const res = await stub.login(body);
        return jsonResp(request, { ...res, vapidPublicKey: env.VAPID_PUBLIC_KEY || null }, res.status || 200);
      }

      if (p === '/api/auth/logout' && request.method === 'POST') {
        await stub.logout(token);
        return jsonResp(request, { ok: true });
      }

      if (p === '/api/me' && request.method === 'GET') {
        const res = await stub.getMe(token);
        return jsonResp(request, { ...res, vapidPublicKey: env.VAPID_PUBLIC_KEY || null }, res.status || 200);
      }

      if (p === '/api/me' && request.method === 'PATCH') {
        const body = await parseJson(request);
        if (!body) return jsonResp(request, { error: 'Invalid JSON' }, 400);
        const res = await stub.updateProfile(token, body);
        return jsonResp(request, res, res.status || 200);
      }

      if (p === '/api/reps/save' && request.method === 'POST') {
        const body = await parseJson(request);
        if (!body) return jsonResp(request, { error: 'Invalid JSON' }, 400);
        const res = await stub.saveReps(token, body);
        return jsonResp(request, res, res.status || 200);
      }

      if (p === '/api/reps/complete' && request.method === 'POST') {
        const res = await stub.completeToday(token);
        return jsonResp(request, res, res.status || 200);
      }

      if (p === '/api/groups' && request.method === 'GET') {
        const res = await stub.getGroups(token);
        return jsonResp(request, res, res.status || 200);
      }

      if (p === '/api/groups/create' && request.method === 'POST') {
        const body = await parseJson(request);
        if (!body) return jsonResp(request, { error: 'Invalid JSON' }, 400);
        const res = await stub.createGroup(token, body);
        return jsonResp(request, res, res.status || 200);
      }

      if (p === '/api/groups/join' && request.method === 'POST') {
        const body = await parseJson(request);
        if (!body) return jsonResp(request, { error: 'Invalid JSON' }, 400);
        const res = await stub.joinGroup(token, body);
        return jsonResp(request, res, res.status || 200);
      }

      if (p === '/api/groups/leave' && request.method === 'POST') {
        const body = await parseJson(request);
        if (!body) return jsonResp(request, { error: 'Invalid JSON' }, 400);
        const res = await stub.leaveGroup(token, body);
        return jsonResp(request, res, res.status || 200);
      }

      if (p === '/api/reminders' && request.method === 'PUT') {
        const body = await parseJson(request);
        if (!body) return jsonResp(request, { error: 'Invalid JSON' }, 400);
        const res = await stub.saveReminders(token, body);
        return jsonResp(request, res, res.status || 200);
      }

      if (p === '/api/push/subscribe' && request.method === 'POST') {
        const body = await parseJson(request);
        if (!body) return jsonResp(request, { error: 'Invalid JSON' }, 400);
        const res = await stub.savePushSubscription(token, body);
        return jsonResp(request, res, res.status || 200);
      }

      if (p === '/api/push/subscribe' && request.method === 'DELETE') {
        const body = await parseJson(request);
        const res = await stub.deletePushSubscription(token, body?.endpoint);
        return jsonResp(request, res, res.status || 200);
      }

      if (p === '/api/nudges/send' && request.method === 'POST') {
        const body = await parseJson(request);
        if (!body) return jsonResp(request, { error: 'Invalid JSON' }, 400);
        const res = await stub.sendNudge(token, body);
        if (res.status === 201 && res.subscriptions?.length) {
          ctx.waitUntil(dispatchWebPushes(env, stub, res.subscriptions, res.title, res.body));
        }
        const safe = { ...res };
        delete safe.subscriptions;
        return jsonResp(request, safe, res.status || 200);
      }

      if (p === '/api/nudges/poll' && request.method === 'GET') {
        const res = await stub.pollNudges(token);
        return jsonResp(request, res, res.status || 200);
      }

      return jsonResp(request, { error: 'Not found' }, 404);
    } catch (err) {
      console.error(JSON.stringify({ msg: 'API error', path: p, err: String(err?.message || err) }));
      return jsonResp(request, { error: 'Server error' }, 500);
    }
  },
};
