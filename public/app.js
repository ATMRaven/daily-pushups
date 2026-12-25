import { AVATAR_LIST, renderAvatarSvg } from './modules/avatars.js';
import {
  apiFetch, getToken, setToken, enqueueAndSyncRep, flushRepQueue,
  getQueuedRepsForDay, getClientTimezone, algiersNowInfo, START_UTC, DAY_MS, TOTAL_DAYS,
} from './modules/api.js';
import { CameraModal } from './modules/camera-modal.js';
import { OnboardingFlow } from './modules/onboarding.js';
import { ensureServiceWorker, enableNotifications, syncLocalReminders, showInAppNotification } from './modules/notifications.js';
import { backNavigation } from './modules/back-navigation.js';

const YEAR_GOAL = (TOTAL_DAYS * (TOTAL_DAYS + 1)) / 2; // 66,795
const RING_CIRCUMFERENCE = 2 * Math.PI * 96;
const MILESTONES = [
  { day: 100, label: '100/day' },
  { day: 141, label: '10k total' },
  { day: 200, label: '200/day' },
  { day: 258, label: '33k · ½' },
  { day: 300, label: '300/day' },
  { day: 365, label: '66,795' },
];

const fmtInt = new Intl.NumberFormat('en-US');
const fmtDateShort = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const fmtDateFull = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const fmtMonth = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });

const cumulative = (d) => (d <= 0 ? 0 : (d * (d + 1)) / 2);
const dateForDay = (d) => new Date(START_UTC + (d - 1) * DAY_MS);
const pad2 = (n) => String(n).padStart(2, '0');
const padDay = (n) => (n < 100 ? String(n).padStart(2, '0') : String(n));

const el = {
  todayDateLabel: document.getElementById('todayDateLabel'),
  midnightCountdown: document.getElementById('midnightCountdown'),
  soundToggle: document.getElementById('soundToggle'),
  soundIconOn: document.getElementById('soundIconOn'),
  soundIconOff: document.getElementById('soundIconOff'),
  profileBtn: document.getElementById('profileBtn'),
  heroCard: document.getElementById('heroCard'),
  dayLabel: document.getElementById('dayLabel'),
  streakValue: document.getElementById('streakValue'),
  dialProgress: document.getElementById('dialProgress'),
  dialPulse: document.getElementById('dialPulse'),
  heroKicker: document.getElementById('heroKicker'),
  todayTarget: document.getElementById('todayTarget'),
  todayUnit: document.getElementById('todayUnit'),
  openCamBtn: document.getElementById('openCamBtn'),
  openCamLabel: document.getElementById('openCamLabel'),
  completeBtn: document.getElementById('completeBtn'),
  completeLabel: document.getElementById('completeLabel'),
  tomorrowPreview: document.getElementById('tomorrowPreview'),
  afterTodayHint: document.getElementById('afterTodayHint'),
  pastRangeLabel: document.getElementById('pastRangeLabel'),
  pastTotal: document.getElementById('pastTotal'),
  pastBarFill: document.getElementById('pastBarFill'),
  pastFormulaLabel: document.getElementById('pastFormulaLabel'),
  pastAvgLabel: document.getElementById('pastAvgLabel'),
  totalCard: document.getElementById('totalCard'),
  totalDelta: document.getElementById('totalDelta'),
  grandTotal: document.getElementById('grandTotal'),
  totalBarFill: document.getElementById('totalBarFill'),
  yearPctLabel: document.getElementById('yearPctLabel'),
  dayPctValue: document.getElementById('dayPctValue'),
  daysLeftValue: document.getElementById('daysLeftValue'),
  squadTitle: document.getElementById('squadTitle'),
  squadSummary: document.getElementById('squadSummary'),
  squadCodeBtn: document.getElementById('squadCodeBtn'),
  squadCodeText: document.getElementById('squadCodeText'),
  squadManageBtn: document.getElementById('squadManageBtn'),
  squadTabs: document.getElementById('squadTabs'),
  squadList: document.getElementById('squadList'),
  matrixSummary: document.getElementById('matrixSummary'),
  matrixScroll: document.getElementById('matrixScroll'),
  monthRow: document.getElementById('monthRow'),
  matrixGrid: document.getElementById('matrixGrid'),
  inspDay: document.getElementById('inspDay'),
  inspDate: document.getElementById('inspDate'),
  inspReps: document.getElementById('inspReps'),
  inspCum: document.getElementById('inspCum'),
  inspStatus: document.getElementById('inspStatus'),
  curveSvg: document.getElementById('curveSvg'),
  curveDayLabel: document.getElementById('curveDayLabel'),
  curveValueLabel: document.getElementById('curveValueLabel'),
  milestoneRow: document.getElementById('milestoneRow'),
  sheetOverlay: document.getElementById('sheetOverlay'),
  sheetBackdrop: document.getElementById('sheetBackdrop'),
  sheetCard: document.getElementById('sheetCard'),
  toast: document.getElementById('toast'),
};

let muted = false;
try { muted = localStorage.getItem('plusone_muted_v2') === '1'; } catch {}

let appData = {
  user: null,
  today: { ...algiersNowInfo(), dayNum: algiersNowInfo().todayDay, repsSaved: 0, targetReps: algiersNowInfo().todayDay, completed: false },
  streak: 0,
  dailyLogs: [],
  reminders: { enabled: true, times: ['10:00', '19:00'] },
  groups: [],
  vapidPublicKey: null,
};

let todayDay = algiersNowInfo().todayDay;
let serverOffsetMs = 0;
let activeGroupIdx = 0;
let selectedDay = todayDay;
let toastTimer = null;
let audioCtx = null;
let unregisterSheetBack = null;
const matrixCells = new Map();

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('is-visible'), 2200);
}

function playCelebration() {
  if (muted) return;
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const t = audioCtx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.06);
      g.gain.setValueAtTime(0.001, t + i * 0.06);
      g.gain.linearRampToValueAtTime(0.11, t + i * 0.06 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.35);
      osc.connect(g).connect(audioCtx.destination);
      osc.start(t + i * 0.06);
      osc.stop(t + i * 0.06 + 0.38);
    });
  } catch {}
}

function getLogsMap() {
  const m = new Map();
  for (const l of appData.dailyLogs || []) m.set(l.dayNum, l);
  return m;
}

function effectiveTodaySaved() {
  const base = appData.today?.dayNum === todayDay ? (appData.today.repsSaved || 0) : 0;
  const queued = getQueuedRepsForDay(todayDay);
  return Math.min(todayDay, base + queued);
}

function isDayDone(d, map = getLogsMap()) {
  if (d === todayDay) return Boolean(appData.today?.completed);
  return Boolean(map.get(d)?.completed);
}

function openSheet(html) {
  el.sheetCard.innerHTML = html;
  el.sheetOverlay.classList.remove('is-hidden');
  document.body.classList.add('modal-open');
  if (unregisterSheetBack) unregisterSheetBack();
  unregisterSheetBack = backNavigation.registerHandler(() => {
    closeSheet();
    return true;
  }, 10);
}

function closeSheet() {
  el.sheetOverlay.classList.add('is-hidden');
  document.body.classList.remove('modal-open');
  if (unregisterSheetBack) {
    unregisterSheetBack();
    unregisterSheetBack = null;
  }
}

el.sheetBackdrop.addEventListener('click', closeSheet);

const cameraModal = new CameraModal({
  isMuted: () => muted,
  onRep: async (newSavedCount) => {
    appData.today = {
      ...appData.today,
      dayNum: todayDay,
      targetReps: todayDay,
      repsSaved: Math.max(appData.today?.repsSaved || 0, newSavedCount),
    };
    renderAll();
    const res = await enqueueAndSyncRep(todayDay, 1);
    if (res?.today) {
      appData.today = { ...appData.today, ...res.today };
      renderAll();
    }
  },
  onTargetReached: () => {
    showToast('Tap Complete to lock in today!');
  },
});

const onboarding = new OnboardingFlow({
  onComplete: (sessionData) => {
    applyServerData(sessionData);
    renderAll();
    showToast(`Welcome, ${sessionData.user?.username || 'athlete'}!`);
    pollNudges();
  },
});

function applyServerData(data) {
  if (!data) return;
  if (data.serverNowMs) serverOffsetMs = data.serverNowMs - Date.now();
  if (data.todayDay) todayDay = data.todayDay;
  if (data.user) appData.user = data.user;
  if (data.today) appData.today = data.today;
  if (typeof data.streak === 'number') appData.streak = data.streak;
  if (Array.isArray(data.dailyLogs)) appData.dailyLogs = data.dailyLogs;
  if (data.reminders) appData.reminders = data.reminders;
  if (Array.isArray(data.groups)) appData.groups = data.groups;
  if (data.vapidPublicKey) appData.vapidPublicKey = data.vapidPublicKey;

  if (appData.user?.avatarId) {
    el.profileBtn.innerHTML = renderAvatarSvg(appData.user.avatarId);
  }
  syncLocalReminders({
    enabled: appData.reminders.enabled,
    times: appData.reminders.times,
    todayCompleted: Boolean(appData.today?.completed),
    todayReps: effectiveTodaySaved(),
    todayTarget: todayDay,
  });
}

function renderCountdown() {
  const info = algiersNowInfo(Date.now() + serverOffsetMs);
  const s = Math.floor(info.msUntilReset / 1000);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  el.midnightCountdown.textContent = `DZ ${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`;

  if (info.todayDay !== todayDay) {
    todayDay = info.todayDay;
    selectedDay = todayDay;
    refreshFromServer();
  }
}

function renderHeroAndStats() {
  const map = getLogsMap();
  const saved = effectiveTodaySaved();
  const done = Boolean(appData.today?.completed);
  const readyToComplete = !done && saved >= todayDay;

  el.todayDateLabel.textContent = fmtDateShort.format(dateForDay(todayDay)).toUpperCase();
  el.dayLabel.textContent = `DAY ${padDay(todayDay)}`;
  el.streakValue.textContent = String(appData.streak || 0);
  el.todayTarget.textContent = String(todayDay);
  el.heroCard.dataset.state = done ? 'done' : readyToComplete ? 'ready' : 'pending';
  el.totalCard.dataset.state = done ? 'done' : 'pending';

  const progressRatio = done ? 1 : Math.min(1, saved / Math.max(1, todayDay));
  el.dialProgress.style.strokeDasharray = String(RING_CIRCUMFERENCE);
  el.dialProgress.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - progressRatio));

  if (done) {
    el.heroKicker.textContent = 'COMPLETED';
    el.todayUnit.textContent = `${todayDay} / ${todayDay} DONE`;
    el.openCamBtn.classList.add('is-hidden');
    el.completeBtn.classList.remove('is-hidden');
    el.completeBtn.disabled = true;
    el.completeBtn.classList.add('is-done');
    el.completeLabel.textContent = `Day ${padDay(todayDay)} locked in`;
  } else if (readyToComplete) {
    el.heroKicker.textContent = 'TARGET HIT';
    el.todayUnit.textContent = `${saved} / ${todayDay} SAVED`;
    el.openCamBtn.classList.add('is-hidden');
    el.completeBtn.classList.remove('is-hidden');
    el.completeBtn.disabled = false;
    el.completeBtn.classList.remove('is-done');
    el.completeLabel.textContent = `I’ve done all ${todayDay} push-ups`;
  } else {
    el.heroKicker.textContent = 'TODAY';
    el.todayUnit.textContent = `${saved} / ${todayDay} SAVED`;
    el.openCamBtn.classList.remove('is-hidden');
    el.openCamLabel.textContent = saved > 0 ? `Resume camera · ${saved} / ${todayDay}` : `Start camera · ${todayDay} reps`;
    el.completeBtn.classList.remove('is-hidden');
    el.completeBtn.disabled = true;
    el.completeBtn.classList.remove('is-done');
    el.completeLabel.textContent = `Locked · ${todayDay - saved} left`;
  }

  const nextDay = Math.min(TOTAL_DAYS, todayDay + 1);
  el.tomorrowPreview.textContent = `Tomorrow · ${nextDay}`;
  el.afterTodayHint.textContent = `Day ${todayDay} cum. · ${fmtInt.format(cumulative(todayDay))}`;

  let pastSum = 0;
  let pastDoneCount = 0;
  for (let d = 1; d < todayDay; d++) {
    const l = map.get(d);
    if (l?.completed) { pastSum += d; pastDoneCount++; }
    else if (l?.repsSaved) pastSum += l.repsSaved;
  }
  const grandTotal = pastSum + (done ? todayDay : saved);
  const pastMax = cumulative(todayDay - 1);

  el.pastRangeLabel.textContent = todayDay > 1 ? `D1–D${todayDay - 1}` : 'DAY 1';
  el.pastTotal.textContent = fmtInt.format(pastSum);
  el.pastBarFill.style.width = `${pastMax > 0 ? Math.min(100, (pastSum / pastMax) * 100) : 0}%`;
  el.pastFormulaLabel.textContent = `${pastDoneCount}/${Math.max(0, todayDay - 1)} days`;
  el.pastAvgLabel.textContent = `Avg ${todayDay > 1 ? Math.round(pastSum / (todayDay - 1)) : 0}/d`;

  el.grandTotal.textContent = fmtInt.format(grandTotal);
  el.totalDelta.textContent = done ? `+${todayDay} ✓` : `+${Math.max(0, todayDay - saved)} left`;
  el.totalBarFill.style.width = `${Math.max(0.5, (grandTotal / YEAR_GOAL) * 100)}%`;
  el.yearPctLabel.textContent = `${((grandTotal / YEAR_GOAL) * 100).toFixed(2)}%`;

  el.dayPctValue.textContent = `${((todayDay / TOTAL_DAYS) * 100).toFixed(1)}%`;
  el.daysLeftValue.textContent = String(TOTAL_DAYS - todayDay);

  let totalDaysDone = done ? 1 : 0;
  for (let d = 1; d < todayDay; d++) if (map.get(d)?.completed) totalDaysDone++;
  el.matrixSummary.textContent = `${totalDaysDone} done · ${TOTAL_DAYS - totalDaysDone} left`;
}

function renderSquad() {
  const groups = appData.groups || [];
  if (!groups.length) {
    el.squadTitle.textContent = 'SQUAD';
    el.squadSummary.textContent = 'No group yet';
    el.squadCodeBtn.classList.add('is-hidden');
    el.squadTabs.classList.add('is-hidden');
    el.squadList.innerHTML = `
      <div class="squad-empty">
        <p>Create a group or enter a friend’s 6-character code to track daily push-ups together.</p>
        <button type="button" class="sq-cta-btn" id="emptyJoinGrpBtn">Create or Join Group</button>
      </div>
    `;
    el.squadList.querySelector('#emptyJoinGrpBtn').addEventListener('click', openGroupsSheet);
    return;
  }

  if (activeGroupIdx >= groups.length) activeGroupIdx = 0;
  const g = groups[activeGroupIdx];
  el.squadTitle.textContent = g.name.toUpperCase();
  el.squadSummary.textContent = `${g.doneCount}/${g.memberCount} done today`;
  el.squadCodeText.textContent = g.code;
  el.squadCodeBtn.classList.remove('is-hidden');

  if (groups.length > 1) {
    el.squadTabs.classList.remove('is-hidden');
    el.squadTabs.innerHTML = groups.map((gr, idx) => `
      <button type="button" class="sq-tab ${idx === activeGroupIdx ? 'is-active' : ''}" data-idx="${idx}">${gr.name}</button>
    `).join('');
    el.squadTabs.querySelectorAll('.sq-tab').forEach((b) => {
      b.addEventListener('click', () => {
        activeGroupIdx = Number(b.dataset.idx);
        renderSquad();
      });
    });
  } else {
    el.squadTabs.classList.add('is-hidden');
  }

  el.squadList.innerHTML = g.members.map((m) => {
    const pct = m.completed ? 100 : Math.min(100, Math.round((m.todayReps / Math.max(1, m.todayTarget)) * 100));
    return `
      <button type="button" class="sq-member ${m.completed ? 'is-done' : ''}" data-uid="${m.id}">
        <span class="sq-avatar">${renderAvatarSvg(m.avatarId)}</span>
        <span class="sq-info">
          <span class="sq-name-row">
            <strong>${escapeHtml(m.username)}${m.isSelf ? ' <em class="sq-you">YOU</em>' : ''}</strong>
            <span class="sq-status ${m.completed ? 'done' : ''}">${m.completed ? 'DONE' : `${m.todayReps}/${m.todayTarget}`}</span>
          </span>
          <span class="sq-bar"><i style="width:${pct}%"></i></span>
          <span class="sq-sub">${m.streak}d streak · ${fmtInt.format(m.totalReps)} total${!m.isSelf && !m.completed ? ' · Tap to nudge' : ''}</span>
        </span>
      </button>
    `;
  }).join('');

  el.squadList.querySelectorAll('.sq-member').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = g.members.find((x) => x.id === btn.dataset.uid);
      if (!m) return;
      if (m.isSelf) openProfileSheet();
      else openMemberSheet(m, g);
    });
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function openMemberSheet(m, g) {
  const canNudge = !m.completed && m.cooldownSec <= 0;
  const nudgeLabel = m.completed
    ? `Already done today`
    : m.cooldownSec > 0
      ? `Nudged · wait ${Math.ceil(m.cooldownSec / 60)}m`
      : `Send nudge to ${m.username}`;

  openSheet(`
    <div class="sheet-head">
      <div class="sheet-avatar-lg">${renderAvatarSvg(m.avatarId)}</div>
      <div class="sheet-title-col">
        <h3>${escapeHtml(m.username)}</h3>
        <span class="sheet-sub">${escapeHtml(g.name)}</span>
      </div>
      <button type="button" class="icon-btn" id="shClose" aria-label="Close">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
    <div class="sheet-stats">
      <div><span>TODAY</span><strong>${m.todayReps} / ${m.todayTarget}</strong></div>
      <div><span>STREAK</span><strong>${m.streak}d</strong></div>
      <div><span>TOTAL</span><strong>${fmtInt.format(m.totalReps)}</strong></div>
    </div>
    <button type="button" class="cta-btn ${canNudge ? '' : 'is-disabled'}" id="shNudgeBtn" ${canNudge ? '' : 'disabled'}>
      ${escapeHtml(nudgeLabel)}
    </button>
  `);
  el.sheetCard.querySelector('#shClose').addEventListener('click', closeSheet);
  const nb = el.sheetCard.querySelector('#shNudgeBtn');
  if (nb && canNudge) {
    nb.addEventListener('click', async () => {
      nb.disabled = true;
      nb.textContent = 'Sending nudge…';
      try {
        await apiFetch('/api/nudges/send', {
          method: 'POST',
          body: JSON.stringify({ toUserId: m.id, groupId: g.id }),
        });
        showToast(`Nudge sent to ${m.username}!`);
        closeSheet();
        refreshGroupsOnly();
      } catch (err) {
        showToast(err.message);
        nb.textContent = err.message;
      }
    });
  }
}

function openProfileSheet() {
  if (!appData.user) return;
  const curAv = appData.user.avatarId;
  const rem = appData.reminders || { enabled: true, times: ['10:00', '19:00'] };

  openSheet(`
    <div class="sheet-head">
      <div class="sheet-avatar-lg" id="shMyAv">${renderAvatarSvg(curAv)}</div>
      <div class="sheet-title-col">
        <h3>${escapeHtml(appData.user.username)}</h3>
        <span class="sheet-sub">${escapeHtml(getClientTimezone())} · Reset: Algeria UTC+1</span>
      </div>
      <button type="button" class="icon-btn" id="shClose" aria-label="Close">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>

    <div class="sheet-section">
      <span class="sheet-label">EMBLEM</span>
      <div class="ob-avatar-grid compact">
        ${AVATAR_LIST.map((a) => `
          <button type="button" class="ob-av-btn ${a.id === curAv ? 'is-selected' : ''}" data-av="${a.id}" title="${a.name}">
            ${a.svg}
          </button>
        `).join('')}
      </div>
    </div>

    <div class="sheet-section">
      <div class="sheet-row-between">
        <span class="sheet-label">DAILY REMINDERS</span>
        <label class="switch-inline"><input type="checkbox" id="shRemEnabled" ${rem.enabled ? 'checked' : ''} /><span>On</span></label>
      </div>
      <div class="ob-count-row" id="shRemCntRow">
        ${[1, 2, 3, 4].map((n) => `<button type="button" class="ob-cnt-btn ${n === rem.times.length ? 'is-active' : ''}" data-n="${n}">${n}×/d</button>`).join('')}
      </div>
      <div class="ob-times-list" id="shRemTimes"></div>
      <button type="button" class="sq-cta-btn" id="shSaveRemBtn">Save reminders</button>
    </div>

    <div class="sheet-footer-row">
      <button type="button" class="text-btn" id="shManageGroups">Manage groups</button>
      <button type="button" class="text-btn danger" id="shLogoutBtn">Sign out</button>
    </div>
  `);

  el.sheetCard.querySelector('#shClose').addEventListener('click', closeSheet);
  el.sheetCard.querySelector('#shManageGroups').addEventListener('click', openGroupsSheet);
  el.sheetCard.querySelector('#shLogoutBtn').addEventListener('click', async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setToken('');
    closeSheet();
    onboarding.open({ vapidPublicKey: appData.vapidPublicKey });
  });

  el.sheetCard.querySelectorAll('.ob-av-btn').forEach((b) => {
    b.addEventListener('click', async () => {
      const av = b.dataset.av;
      el.sheetCard.querySelectorAll('.ob-av-btn').forEach((x) => x.classList.toggle('is-selected', x === b));
      el.sheetCard.querySelector('#shMyAv').innerHTML = renderAvatarSvg(av);
      try {
        const res = await apiFetch('/api/me', { method: 'PATCH', body: JSON.stringify({ avatarId: av, timezone: getClientTimezone() }) });
        applyServerData(res);
        renderAll();
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  let times = rem.times.slice();
  const drawTimes = () => {
    el.sheetCard.querySelector('#shRemTimes').innerHTML = times.map((t, i) => `
      <label class="ob-time-row"><span>Alert ${i + 1}</span><input type="time" data-idx="${i}" value="${t}" /></label>
    `).join('');
    el.sheetCard.querySelectorAll('#shRemTimes input').forEach((inp) => {
      inp.addEventListener('change', () => { times[Number(inp.dataset.idx)] = inp.value; });
    });
  };
  drawTimes();

  el.sheetCard.querySelectorAll('#shRemCntRow .ob-cnt-btn').forEach((b) => {
    b.addEventListener('click', () => {
      const n = Number(b.dataset.n);
      const defs = ['09:00', '14:00', '19:00', '21:30'];
      times = times.slice(0, n);
      while (times.length < n) times.push(defs[times.length] || '20:00');
      el.sheetCard.querySelectorAll('#shRemCntRow .ob-cnt-btn').forEach((x) => x.classList.toggle('is-active', x === b));
      drawTimes();
    });
  });

  el.sheetCard.querySelector('#shSaveRemBtn').addEventListener('click', async () => {
    const enabled = el.sheetCard.querySelector('#shRemEnabled').checked;
    if (enabled) await enableNotifications(appData.vapidPublicKey);
    try {
      const res = await apiFetch('/api/reminders', { method: 'PUT', body: JSON.stringify({ enabled, times }) });
      appData.reminders = res.reminders;
      await syncLocalReminders({
        enabled: res.reminders.enabled,
        times: res.reminders.times,
        todayCompleted: Boolean(appData.today?.completed),
        todayReps: effectiveTodaySaved(),
        todayTarget: todayDay,
      });
      showToast(enabled ? 'Reminders saved!' : 'Reminders muted');
      closeSheet();
    } catch (err) {
      showToast(err.message);
    }
  });
}

function openGroupsSheet() {
  const groups = appData.groups || [];
  openSheet(`
    <div class="sheet-head">
      <div class="sheet-title-col"><h3>Groups</h3><span class="sheet-sub">Create or join with a 6-char code</span></div>
      <button type="button" class="icon-btn" id="shClose" aria-label="Close">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>

    <div class="ob-group-box">
      <div class="ob-field-label">Create group</div>
      <div class="ob-inline">
        <input type="text" id="sgName" maxlength="28" placeholder="Squad name" />
        <button type="button" class="ob-btn-inline" id="sgCreateBtn">Create</button>
      </div>
    </div>

    <div class="ob-group-box">
      <div class="ob-field-label">Join by code</div>
      <div class="ob-inline">
        <input type="text" id="sgCode" maxlength="6" placeholder="K7M4RX" class="ob-code-input" />
        <button type="button" class="ob-btn-inline" id="sgJoinBtn">Join</button>
      </div>
    </div>

    ${groups.length ? `
      <div class="sheet-section">
        <span class="sheet-label">YOUR GROUPS</span>
        ${groups.map((g) => `
          <div class="sg-row">
            <div><strong>${escapeHtml(g.name)}</strong><span class="sg-code">${g.code}</span></div>
            <button type="button" class="text-btn danger" data-leave="${g.id}">Leave</button>
          </div>
        `).join('')}
      </div>
    ` : ''}
  `);

  el.sheetCard.querySelector('#shClose').addEventListener('click', closeSheet);
  const codeInp = el.sheetCard.querySelector('#sgCode');
  codeInp.addEventListener('input', () => { codeInp.value = codeInp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); });

  el.sheetCard.querySelector('#sgCreateBtn').addEventListener('click', async () => {
    const name = el.sheetCard.querySelector('#sgName').value.trim();
    if (name.length < 2) return showToast('Enter a group name');
    try {
      const res = await apiFetch('/api/groups/create', { method: 'POST', body: JSON.stringify({ name }) });
      appData.groups = res.groups;
      activeGroupIdx = Math.max(0, res.groups.length - 1);
      try { await navigator.clipboard.writeText(res.code); } catch {}
      showToast(`Created! Code ${res.code} copied`);
      renderSquad();
      closeSheet();
    } catch (err) { showToast(err.message); }
  });

  el.sheetCard.querySelector('#sgJoinBtn').addEventListener('click', async () => {
    try {
      const res = await apiFetch('/api/groups/join', { method: 'POST', body: JSON.stringify({ code: codeInp.value.trim() }) });
      appData.groups = res.groups;
      activeGroupIdx = Math.max(0, res.groups.length - 1);
      showToast(`Joined ${res.joined.name}!`);
      renderSquad();
      closeSheet();
    } catch (err) { showToast(err.message); }
  });

  el.sheetCard.querySelectorAll('[data-leave]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        const res = await apiFetch('/api/groups/leave', { method: 'POST', body: JSON.stringify({ groupId: b.dataset.leave }) });
        appData.groups = res.groups;
        activeGroupIdx = 0;
        renderSquad();
        openGroupsSheet();
      } catch (err) { showToast(err.message); }
    });
  });
}

function buildMatrix() {
  const frag = document.createDocumentFragment();
  const months = new Map();
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    const col = Math.floor((d - 1) / 7);
    const dt = dateForDay(d);
    const mk = `${dt.getUTCFullYear()}-${dt.getUTCMonth()}`;
    if (!months.has(mk)) months.set(mk, { col, label: fmtMonth.format(dt) });
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'matrix-cell';
    cell.dataset.day = String(d);
    cell.setAttribute('aria-label', `Day ${d}`);
    cell.addEventListener('click', () => {
      selectedDay = d;
      updateInspector();
      updateMatrixStates();
    });
    frag.appendChild(cell);
    matrixCells.set(d, cell);
  }
  el.matrixGrid.innerHTML = '';
  el.matrixGrid.appendChild(frag);
  el.monthRow.innerHTML = Array.from(months.values()).map((m) => `<span style="grid-column:${m.col + 1}">${m.label}</span>`).join('');
}

function updateMatrixStates() {
  const map = getLogsMap();
  for (let d = 1; d <= TOTAL_DAYS; d++) {
    const cell = matrixCells.get(d);
    if (!cell) continue;
    const done = isDayDone(d, map);
    cell.classList.toggle('is-done', done);
    cell.classList.toggle('is-today', d === todayDay);
    cell.classList.toggle('is-future', d > todayDay);
    cell.classList.toggle('is-selected', d === selectedDay);
  }
}

function updateInspector() {
  const d = selectedDay;
  const map = getLogsMap();
  const done = isDayDone(d, map);
  el.inspDay.textContent = `DAY ${padDay(d)}`;
  el.inspDate.textContent = fmtDateFull.format(dateForDay(d));
  el.inspReps.textContent = String(d);
  el.inspCum.textContent = fmtInt.format(cumulative(d));
  el.inspStatus.textContent = done ? 'Done' : d === todayDay ? `${effectiveTodaySaved()}/${todayDay}` : d > todayDay ? 'Upcoming' : 'Missed';
  el.inspStatus.classList.toggle('is-done', done);
}

function buildCurve() {
  const W = 760, H = 210, px = 18, py = 18, pw = W - px * 2, ph = H - py * 2;
  const xy = (d) => [px + ((d - 1) / (TOTAL_DAYS - 1)) * pw, H - py - (cumulative(d) / YEAR_GOAL) * ph];
  const pts = [];
  for (let d = 1; d <= TOTAL_DAYS; d += 4) pts.push(xy(d));
  pts.push(xy(TOTAL_DAYS));
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${(px + pw).toFixed(1)},${(H - py).toFixed(1)} L${px},${(H - py).toFixed(1)} Z`;
  const [tx, ty] = xy(todayDay);
  el.curveSvg.innerHTML = `
    <defs><linearGradient id="cFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#EF233C" stop-opacity="0.28"/><stop offset="100%" stop-color="#EF233C" stop-opacity="0.0"/></linearGradient></defs>
    <path d="${area}" fill="url(#cFill)"/>
    <path d="${line}" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="2"/>
    <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="5" fill="#EF233C" stroke="#FFFFFF" stroke-width="2"/>
  `;
  el.curveDayLabel.textContent = `Day ${todayDay}`;
  el.curveValueLabel.textContent = fmtInt.format(cumulative(todayDay));
  el.milestoneRow.innerHTML = MILESTONES.map((m) => `
    <span class="milestone-chip ${todayDay >= m.day ? 'is-reached' : ''}">D${m.day} · ${m.label}</span>
  `).join('');
}

function renderAll() {
  renderCountdown();
  renderHeroAndStats();
  renderSquad();
  updateMatrixStates();
  updateInspector();
  buildCurve();
}

async function refreshFromServer() {
  if (!getToken()) return;
  try {
    await flushRepQueue();
    const data = await apiFetch('/api/me');
    applyServerData(data);
    renderAll();
  } catch (err) {
    if (err.status === 401) {
      setToken('');
      onboarding.open({ vapidPublicKey: appData.vapidPublicKey });
    }
  }
}

async function refreshGroupsOnly() {
  if (!getToken()) return;
  try {
    const res = await apiFetch('/api/groups');
    appData.groups = res.groups;
    renderSquad();
  } catch {}
}

async function pollNudges() {
  if (!getToken()) return;
  try {
    const res = await apiFetch('/api/nudges/poll');
    for (const n of res.nudges || []) {
      showToast(n.message);
      showInAppNotification('+1 Push-Ups Nudge', n.message);
      if (window.plusOneHaptic) window.plusOneHaptic('done');
    }
  } catch {}
}

// Event bindings
el.openCamBtn.addEventListener('click', () => {
  cameraModal.open({ savedReps: effectiveTodaySaved(), targetReps: todayDay });
});

el.completeBtn.addEventListener('click', async () => {
  if (el.completeBtn.disabled) return;
  el.completeBtn.disabled = true;
  try {
    await flushRepQueue();
    const res = await apiFetch('/api/reps/complete', { method: 'POST' });
    applyServerData(res);
    renderAll();
    playCelebration();
    if (window.plusOneHaptic) window.plusOneHaptic('done');
    showToast(`Day ${todayDay} complete!`);
  } catch (err) {
    showToast(err.message);
    renderHeroAndStats();
  }
});

el.squadCodeBtn.addEventListener('click', async () => {
  const code = el.squadCodeText.textContent;
  try { await navigator.clipboard.writeText(code); } catch {}
  showToast(`Code ${code} copied`);
});
el.squadManageBtn.addEventListener('click', openGroupsSheet);
el.profileBtn.addEventListener('click', () => {
  if (appData.user) openProfileSheet();
  else onboarding.open({ vapidPublicKey: appData.vapidPublicKey });
});

el.soundToggle.addEventListener('click', () => {
  muted = !muted;
  try { localStorage.setItem('plusone_muted_v2', muted ? '1' : '0'); } catch {}
  el.soundToggle.setAttribute('aria-pressed', muted ? 'true' : 'false');
  el.soundIconOn.classList.toggle('is-hidden', muted);
  el.soundIconOff.classList.toggle('is-hidden', !muted);
});
el.soundToggle.setAttribute('aria-pressed', muted ? 'true' : 'false');
el.soundIconOn.classList.toggle('is-hidden', muted);
el.soundIconOff.classList.toggle('is-hidden', !muted);

// Init
buildMatrix();
el.profileBtn.innerHTML = renderAvatarSvg('alpine');
renderAll();
ensureServiceWorker();

setInterval(renderCountdown, 1000);
setInterval(() => { if (!document.hidden && getToken()) { refreshGroupsOnly(); pollNudges(); } }, 20_000);
window.addEventListener('online', () => { refreshFromServer(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && getToken()) { refreshFromServer(); pollNudges(); } });

(async function boot() {
  let geo = null;
  try {
    geo = await apiFetch('/api/geo');
    if (geo.vapidPublicKey) appData.vapidPublicKey = geo.vapidPublicKey;
    if (geo.serverNowMs) serverOffsetMs = geo.serverNowMs - Date.now();
    if (geo.todayDay) todayDay = geo.todayDay;
  } catch {}

  if (!getToken()) {
    onboarding.open({ vapidPublicKey: appData.vapidPublicKey });
    return;
  }
  await refreshFromServer();
  pollNudges();
})();
