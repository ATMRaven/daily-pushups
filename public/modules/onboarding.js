/**
 * Animated Onboarding & v2.0 Launch Intro (+1 Push-Ups)
 * 4 crisp steps:
 *   1. Welcome / What's New in v2.0 (animated emblem + highlights)
 *   2. Account (Username + 4-digit PIN + 12 custom SVG avatars; toggle Sign In)
 *   3. Squad (Create group with 6-char code OR Join by code OR Skip)
 *   4. Daily Reminders (pick notification count + times + enable push/local alarms)
 */

import { AVATAR_LIST, renderAvatarSvg } from './avatars.js';
import { apiFetch, setToken, getClientTimezone, readV1CompletedDays, algiersNowInfo } from './api.js';
import { enableNotifications, syncLocalReminders } from './notifications.js';

export class OnboardingFlow {
  constructor({ onComplete }) {
    this.onComplete = onComplete;
    this.step = 0;
    this.authMode = 'register'; // 'register' | 'login'
    this.selectedAvatar = 'apex';
    this.reminderCount = 2;
    this.reminderTimes = ['10:00', '19:00'];
    this.vapidPublicKey = null;
    this.sessionData = null;
    this.root = null;
  }

  async open({ vapidPublicKey = null } = {}) {
    this.vapidPublicKey = vapidPublicKey;
    const { todayDay } = algiersNowInfo();
    this.todayDay = todayDay;
    this.migratedDays = readV1CompletedDays(todayDay);

    if (!this.root) this._mount();
    this.step = 0;
    this._renderStep();
    this.root.classList.remove('is-hidden');
    document.body.classList.add('modal-open');
  }

  close() {
    if (this.root) this.root.classList.add('is-hidden');
    document.body.classList.remove('modal-open');
  }

  _mount() {
    const root = document.createElement('div');
    root.id = 'onboardingOverlay';
    root.className = 'ob-overlay is-hidden';
    root.innerHTML = `
      <div class="ob-backdrop" aria-hidden="true"></div>
      <div class="ob-shell">
        <div class="ob-dots" id="obDots" aria-hidden="true">
          <i class="is-active"></i><i></i><i></i><i></i>
        </div>
        <div class="ob-stage" id="obStage"></div>
      </div>
    `;
    document.body.appendChild(root);
    this.root = root;
    this.dots = root.querySelectorAll('#obDots i');
    this.stage = root.querySelector('#obStage');
  }

  _setStep(next) {
    this.step = next;
    this.dots.forEach((d, i) => d.classList.toggle('is-active', i <= next));
    this._renderStep();
  }

  _renderStep() {
    if (this.step === 0) return this._renderIntro();
    if (this.step === 1) return this._renderAuth();
    if (this.step === 2) return this._renderGroup();
    if (this.step === 3) return this._renderReminders();
  }

  _renderIntro() {
    const streakNote = this.migratedDays.length
      ? `<div class="ob-migrate-pill">Continuing from Day ${this.todayDay} · ${this.migratedDays.length} past day${this.migratedDays.length === 1 ? '' : 's'} preserved</div>`
      : `<div class="ob-migrate-pill">Day ${this.todayDay} · Algerian Reset Clock (UTC+1)</div>`;

    this.stage.innerHTML = `
      <div class="ob-card ob-anim-in">
        <div class="ob-hero-emblem" aria-hidden="true">
          <svg class="ob-ring-svg" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="52" class="ob-ring-track"/>
            <circle cx="60" cy="60" r="52" class="ob-ring-sweep"/>
          </svg>
          <span class="ob-emblem-core">+1</span>
        </div>
        <div class="ob-kicker">UPDATE 2.0</div>
        <h1 class="ob-title">No shortcuts.<br/>Just real reps.</h1>
        ${streakNote}
        <div class="ob-features">
          <div class="ob-feat">
            <span class="ob-feat-ico">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
            </span>
            <div><strong>Camera-Verified</strong><span>Every push-up is tracked on-device and saved. No manual taps.</span></div>
          </div>
          <div class="ob-feat">
            <span class="ob-feat-ico">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            </span>
            <div><strong>Friend Squads</strong><span>Share a 6-character code. See who’s done and who’s slacking.</span></div>
          </div>
          <div class="ob-feat">
            <span class="ob-feat-ico">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
            </span>
            <div><strong>Smart Nudges</strong><span>Custom daily alerts + tap a friend to remind them.</span></div>
          </div>
        </div>
        <button type="button" class="ob-btn-primary" id="obNext0">Get Started</button>
      </div>
    `;
    this.stage.querySelector('#obNext0').addEventListener('click', () => this._setStep(1));
  }

  _renderAuth() {
    const isReg = this.authMode === 'register';
    const gridHtml = isReg ? `
      <div class="ob-avatar-head">
        <div class="ob-avatar-preview" id="obAvPreview">${renderAvatarSvg(this.selectedAvatar)}</div>
        <div>
          <div class="ob-field-label">Pick your emblem</div>
          <div class="ob-sub-tiny">12 custom vector icons</div>
        </div>
      </div>
      <div class="ob-avatar-grid" role="radiogroup" aria-label="Choose avatar">
        ${AVATAR_LIST.map((a) => `
          <button type="button" class="ob-av-btn ${a.id === this.selectedAvatar ? 'is-selected' : ''}" data-av="${a.id}" title="${a.name}" aria-label="${a.name}">
            ${a.svg}
          </button>
        `).join('')}
      </div>
    ` : '';

    this.stage.innerHTML = `
      <div class="ob-card ob-anim-in">
        <div class="ob-seg" role="tablist">
          <button type="button" class="ob-seg-btn ${isReg ? 'is-active' : ''}" data-mode="register">Create Account</button>
          <button type="button" class="ob-seg-btn ${!isReg ? 'is-active' : ''}" data-mode="login">Sign In</button>
        </div>
        <h2 class="ob-h2">${isReg ? 'Claim your handle' : 'Welcome back'}</h2>
        ${gridHtml}
        <form id="obAuthForm" class="ob-form" autocomplete="off">
          <label class="ob-label">
            <span>Username</span>
            <input type="text" id="obUser" maxlength="18" placeholder="e.g. aymen" autocomplete="username" required />
          </label>
          <label class="ob-label">
            <span>4-digit PIN</span>
            <input type="password" id="obPin" inputmode="numeric" pattern="\\d{4}" maxlength="4" placeholder="••••" autocomplete="current-password" required />
          </label>
          <div class="ob-error is-hidden" id="obAuthErr"></div>
          <button type="submit" class="ob-btn-primary" id="obAuthSubmit">${isReg ? 'Create & Continue' : 'Sign In'}</button>
        </form>
      </div>
    `;

    this.stage.querySelectorAll('.ob-seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.authMode = b.dataset.mode;
        this._renderAuth();
      });
    });

    this.stage.querySelectorAll('.ob-av-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectedAvatar = b.dataset.av;
        this.stage.querySelectorAll('.ob-av-btn').forEach((x) => x.classList.toggle('is-selected', x === b));
        const prev = this.stage.querySelector('#obAvPreview');
        if (prev) prev.innerHTML = renderAvatarSvg(this.selectedAvatar);
      });
    });

    const form = this.stage.querySelector('#obAuthForm');
    const errEl = this.stage.querySelector('#obAuthErr');
    const submitBtn = this.stage.querySelector('#obAuthSubmit');
    const pinInput = this.stage.querySelector('#obPin');
    pinInput.addEventListener('input', () => {
      pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 4);
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errEl.classList.add('is-hidden');
      const username = this.stage.querySelector('#obUser').value.trim();
      const pin = pinInput.value.trim();
      if (!/^\d{4}$/.test(pin)) {
        errEl.textContent = 'PIN must be exactly 4 digits';
        errEl.classList.remove('is-hidden');
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = isReg ? 'Creating…' : 'Signing in…';
      try {
        const res = await apiFetch(isReg ? '/api/auth/register' : '/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            username,
            pin,
            avatarId: this.selectedAvatar,
            timezone: getClientTimezone(),
            migratedDays: isReg ? this.migratedDays : undefined,
          }),
        });
        setToken(res.token);
        this.sessionData = res;
        if (res.vapidPublicKey) this.vapidPublicKey = res.vapidPublicKey;
        if (!isReg && res.groups?.length) {
          this.close();
          if (this.onComplete) this.onComplete(this.sessionData);
        } else {
          this._setStep(2);
        }
      } catch (err) {
        errEl.textContent = err.message || 'Could not authenticate';
        errEl.classList.remove('is-hidden');
        submitBtn.disabled = false;
        submitBtn.textContent = isReg ? 'Create & Continue' : 'Sign In';
      }
    });
  }

  _renderGroup() {
    this.stage.innerHTML = `
      <div class="ob-card ob-anim-in">
        <div class="ob-kicker">SQUAD</div>
        <h2 class="ob-h2">Train with your crew</h2>
        <p class="ob-desc">Create a group to get a 6-character code, or enter your friend’s code to track daily reps together.</p>

        <div class="ob-group-box">
          <div class="ob-field-label">Create a new group</div>
          <div class="ob-inline">
            <input type="text" id="obGroupName" maxlength="28" placeholder="e.g. Morning Squad" />
            <button type="button" class="ob-btn-inline" id="obCreateGrpBtn">Create</button>
          </div>
        </div>

        <div class="ob-divider"><span>OR</span></div>

        <div class="ob-group-box">
          <div class="ob-field-label">Join with group code</div>
          <div class="ob-inline">
            <input type="text" id="obGroupCode" maxlength="6" placeholder="K7M4RX" class="ob-code-input" />
            <button type="button" class="ob-btn-inline" id="obJoinGrpBtn">Join</button>
          </div>
        </div>

        <div class="ob-error is-hidden" id="obGrpErr"></div>
        <div class="ob-created is-hidden" id="obCreatedBox">
          <span class="ob-sub-tiny">SHARE THIS CODE</span>
          <strong class="ob-code-big" id="obCreatedCode">------</strong>
          <button type="button" class="ob-btn-primary" id="obGrpContinue">Continue</button>
        </div>

        <button type="button" class="ob-link-btn" id="obSkipGrp">Skip for now</button>
      </div>
    `;

    const errEl = this.stage.querySelector('#obGrpErr');
    const codeInput = this.stage.querySelector('#obGroupCode');
    codeInput.addEventListener('input', () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    });

    this.stage.querySelector('#obCreateGrpBtn').addEventListener('click', async () => {
      errEl.classList.add('is-hidden');
      const name = this.stage.querySelector('#obGroupName').value.trim();
      if (name.length < 2) {
        errEl.textContent = 'Enter a group name (2+ characters)';
        errEl.classList.remove('is-hidden');
        return;
      }
      try {
        const res = await apiFetch('/api/groups/create', { method: 'POST', body: JSON.stringify({ name }) });
        this.sessionData.groups = res.groups;
        this.stage.querySelector('#obCreatedCode').textContent = res.code;
        this.stage.querySelector('#obCreatedBox').classList.remove('is-hidden');
        try { await navigator.clipboard.writeText(res.code); } catch {}
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('is-hidden');
      }
    });

    this.stage.querySelector('#obJoinGrpBtn').addEventListener('click', async () => {
      errEl.classList.add('is-hidden');
      const code = codeInput.value.trim();
      if (code.length !== 6) {
        errEl.textContent = 'Enter the 6-character group code';
        errEl.classList.remove('is-hidden');
        return;
      }
      try {
        const res = await apiFetch('/api/groups/join', { method: 'POST', body: JSON.stringify({ code }) });
        this.sessionData.groups = res.groups;
        this._setStep(3);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('is-hidden');
      }
    });

    this.stage.querySelector('#obGrpContinue').addEventListener('click', () => this._setStep(3));
    this.stage.querySelector('#obSkipGrp').addEventListener('click', () => this._setStep(3));
  }

  _renderReminders() {
    const defaults = ['09:00', '14:00', '19:00', '21:30'];
    const times = this.reminderTimes.slice(0, this.reminderCount);
    while (times.length < this.reminderCount) times.push(defaults[times.length] || '20:00');
    this.reminderTimes = times;

    this.stage.innerHTML = `
      <div class="ob-card ob-anim-in">
        <div class="ob-kicker">REMINDERS</div>
        <h2 class="ob-h2">Never miss a day</h2>
        <p class="ob-desc">Alerts pause automatically once you finish today’s push-ups.</p>

        <div class="ob-count-row" role="group" aria-label="Reminders per day">
          ${[1, 2, 3, 4].map((n) => `
            <button type="button" class="ob-cnt-btn ${n === this.reminderCount ? 'is-active' : ''}" data-n="${n}">${n}×/day</button>
          `).join('')}
        </div>

        <div class="ob-times-list">
          ${this.reminderTimes.map((t, i) => `
            <label class="ob-time-row">
              <span>Alert ${i + 1}</span>
              <input type="time" data-idx="${i}" value="${t}" />
            </label>
          `).join('')}
        </div>

        <button type="button" class="ob-btn-primary" id="obFinishBtn">Enable &amp; Start Day ${this.todayDay}</button>
        <button type="button" class="ob-link-btn" id="obSkipRem">Not now</button>
      </div>
    `;

    this.stage.querySelectorAll('.ob-cnt-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.reminderCount = Number(b.dataset.n);
        this._renderReminders();
      });
    });

    this.stage.querySelectorAll('input[type="time"]').forEach((inp) => {
      inp.addEventListener('change', () => {
        this.reminderTimes[Number(inp.dataset.idx)] = inp.value;
      });
    });

    const finish = async (enabled) => {
      if (enabled) {
        await enableNotifications(this.vapidPublicKey);
      }
      try {
        const res = await apiFetch('/api/reminders', {
          method: 'PUT',
          body: JSON.stringify({ enabled, times: this.reminderTimes }),
        });
        this.sessionData.reminders = res.reminders;
        await syncLocalReminders({
          enabled: res.reminders.enabled,
          times: res.reminders.times,
          todayCompleted: Boolean(this.sessionData.today?.completed),
          todayReps: this.sessionData.today?.repsSaved || 0,
          todayTarget: this.sessionData.today?.targetReps || this.todayDay,
        });
      } catch {}
      this.close();
      if (this.onComplete) this.onComplete(this.sessionData);
    };

    this.stage.querySelector('#obFinishBtn').addEventListener('click', () => finish(true));
    this.stage.querySelector('#obSkipRem').addEventListener('click', () => finish(false));
  }
}
