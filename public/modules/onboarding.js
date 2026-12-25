/**
 * Minimalist Animated Launch Intro & Spacious Account Flow (+1 Push-Ups v2.1)
 *
 * Full-bleed obsidian stage, zero card-soup, minimum words, large tactile inputs.
 * Steps:
 *   0. 3-beat kinetic intro (auto-advances / tappable) -> BEGIN | Sign in
 *   1. Username (56px high-contrast input)
 *   2. 4-digit PIN (4 giant 58×68px auto-advancing boxes)
 *   3. Emblem picker (108px preview + spacious 4×3 grid of 12 unique avatars)
 *   4. Squad (Create group or 6-char code)
 *   5. Reminders (1–4×/day minimal time pickers)
 */

import { AVATAR_LIST, AVATAR_MAP, renderAvatarSvg } from './avatars.js';
import { apiFetch, setToken, getClientTimezone, readV1CompletedDays, algiersNowInfo } from './api.js';
import { enableNotifications, syncLocalReminders } from './notifications.js';

export class OnboardingFlow {
  constructor({ onComplete }) {
    this.onComplete = onComplete;
    this.step = 0;
    this.beat = 0;
    this.beatTimer = null;
    this.authMode = 'register'; // 'register' | 'login'
    this.username = '';
    this.pin = '';
    this.selectedAvatar = 'alpine';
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
    this.beat = 0;
    this.authMode = 'register';
    this.username = '';
    this.pin = '';
    this._render();
    this.root.classList.remove('is-hidden');
    document.body.classList.add('modal-open');
  }

  close() {
    clearInterval(this.beatTimer);
    this.beatTimer = null;
    if (this.root) this.root.classList.add('is-hidden');
    document.body.classList.remove('modal-open');
  }

  _mount() {
    const root = document.createElement('div');
    root.id = 'onboardingOverlay';
    root.className = 'ob-fullscreen is-hidden';
    root.innerHTML = `
      <div class="ob-bg-grid" aria-hidden="true"></div>
      <div class="ob-bg-vignette" aria-hidden="true"></div>
      <div class="ob-topbar" id="obTopbar">
        <button type="button" class="ob-back-btn is-hidden" id="obBackBtn" aria-label="Back">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div class="ob-progress" id="obProgress" aria-hidden="true"><i></i></div>
        <span class="ob-top-day" id="obTopDay"></span>
      </div>
      <div class="ob-content" id="obContent"></div>
    `;
    document.body.appendChild(root);
    this.root = root;
    this.backBtn = root.querySelector('#obBackBtn');
    this.progressBar = root.querySelector('#obProgress i');
    this.topDay = root.querySelector('#obTopDay');
    this.content = root.querySelector('#obContent');

    this.backBtn.addEventListener('click', () => {
      if (this.step === 1) return this._go(0);
      if (this.step === 2) return this._go(1);
      if (this.step === 3) return this._go(2);
      if (this.step === 4) return this._go(this.authMode === 'register' ? 3 : 2);
      if (this.step === 5) return this._go(4);
    });
  }

  _go(next) {
    clearInterval(this.beatTimer);
    this.beatTimer = null;
    this.step = next;
    this._render();
  }

  _render() {
    const pct = this.step === 0 ? 0 : Math.min(100, (this.step / 5) * 100);
    this.progressBar.style.width = `${pct}%`;
    this.backBtn.classList.toggle('is-hidden', this.step === 0 || this.step === 4);
    this.topDay.textContent = this.step === 0 ? '' : `D${this.todayDay}`;

    if (this.step === 0) return this._renderIntro();
    if (this.step === 1) return this._renderUsername();
    if (this.step === 2) return this._renderPin();
    if (this.step === 3) return this._renderAvatar();
    if (this.step === 4) return this._renderGroup();
    if (this.step === 5) return this._renderReminders();
  }

  _renderIntro() {
    const beats = [
      {
        visual: `
          <div class="ob-kinetic-ring">
            <svg viewBox="0 0 220 220" aria-hidden="true">
              <circle cx="110" cy="110" r="96" class="ok-track"/>
              <circle cx="110" cy="110" r="96" class="ok-sweep"/>
            </svg>
            <div class="ok-center">
              <span class="ok-num" id="obOdometer">1</span>
              <span class="ok-sub">/ 365</span>
            </div>
          </div>`,
        headline: 'EVERY DAY.',
      },
      {
        visual: `
          <div class="ob-kinetic-pose">
            <svg viewBox="0 0 260 160" aria-hidden="true">
              <line x1="20" y1="132" x2="240" y2="132" class="ok-floor"/>
              <g class="ok-body-anim">
                <line x1="48" y1="96" x2="188" y2="54" class="ok-plank"/>
                <circle cx="204" cy="48" r="10" class="ok-head"/>
                <line x1="184" y1="56" x2="184" y2="132" class="ok-arm"/>
              </g>
              <line x1="226" y1="42" x2="226" y2="106" class="ok-arrow"/>
              <polyline points="219,98 226,108 233,98" class="ok-arrow"/>
            </svg>
          </div>`,
        headline: 'REAL REPS ONLY.',
      },
      {
        visual: `
          <div class="ob-kinetic-squad">
            <span class="ok-sq-node n1">${renderAvatarSvg('alpine')}</span>
            <span class="ok-sq-node n2">${renderAvatarSvg('wave')}</span>
            <span class="ok-sq-node n3">${renderAvatarSvg('owl')}</span>
            <span class="ok-sq-node n4">${renderAvatarSvg('skull')}</span>
            <span class="ok-sq-pulse" aria-hidden="true"></span>
          </div>`,
        headline: 'NO EXCUSES.',
      },
    ];

    const drawBeat = () => {
      const b = beats[this.beat];
      this.content.innerHTML = `
        <div class="ob-intro-wrap">
          <div class="ob-intro-visual ob-stage-in">${b.visual}</div>
          <div class="ob-intro-copy ob-stage-in">
            <div class="ob-beat-dots" role="tablist">
              ${beats.map((_, i) => `<button type="button" class="ob-dot ${i === this.beat ? 'is-active' : ''}" data-beat="${i}" aria-label="Slide ${i + 1}"></button>`).join('')}
            </div>
            <h1 class="ob-monument">${b.headline}</h1>
            ${this.migratedDays.length ? `<div class="ob-meta-pill">DAY ${this.todayDay} · ${this.migratedDays.length} SAVED</div>` : `<div class="ob-meta-pill">DAY ${this.todayDay} OF 365</div>`}
          </div>
          <div class="ob-intro-cta">
            <button type="button" class="ob-cta-lg" id="obBeginBtn">BEGIN</button>
            <button type="button" class="ob-ghost-link" id="obSignInLink">Have an account? Sign in</button>
          </div>
        </div>
      `;

      if (this.beat === 0) {
        const odo = this.content.querySelector('#obOdometer');
        let v = 1;
        const t0 = performance.now();
        const anim = (now) => {
          const p = Math.min(1, (now - t0) / 1400);
          const eased = 1 - Math.pow(1 - p, 3);
          v = Math.round(1 + eased * 364);
          if (odo) odo.textContent = String(v);
          if (p < 1 && this.step === 0 && this.beat === 0) requestAnimationFrame(anim);
        };
        requestAnimationFrame(anim);
      }

      this.content.querySelectorAll('.ob-dot').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.beat = Number(btn.dataset.beat);
          drawBeat();
        });
      });
      this.content.querySelector('#obBeginBtn').addEventListener('click', () => {
        this.authMode = 'register';
        this._go(1);
      });
      this.content.querySelector('#obSignInLink').addEventListener('click', () => {
        this.authMode = 'login';
        this._go(1);
      });
    };

    drawBeat();
    this.beatTimer = setInterval(() => {
      if (this.step !== 0) return;
      this.beat = (this.beat + 1) % beats.length;
      drawBeat();
    }, 3400);
  }

  _renderUsername() {
    const isReg = this.authMode === 'register';
    this.content.innerHTML = `
      <div class="ob-step-wrap ob-stage-in">
        <div class="ob-switch-line">
          <button type="button" class="${isReg ? 'is-active' : ''}" data-m="register">New</button>
          <button type="button" class="${!isReg ? 'is-active' : ''}" data-m="login">Sign in</button>
        </div>

        <div class="ob-step-body">
          <h2 class="ob-q">${isReg ? 'Pick a username.' : 'Your username.'}</h2>
          <div class="ob-input-lg-wrap">
            <span class="ob-at" aria-hidden="true">@</span>
            <input type="text" id="obUserInp" class="ob-input-lg" maxlength="18" autocomplete="username" autocapitalize="none" spellcheck="false" value="${this.username}" placeholder="username" />
          </div>
          <div class="ob-err is-hidden" id="obErr"></div>
        </div>

        <div class="ob-step-foot">
          <button type="button" class="ob-cta-lg" id="obUserNext">CONTINUE</button>
        </div>
      </div>
    `;

    this.content.querySelectorAll('.ob-switch-line button').forEach((b) => {
      b.addEventListener('click', () => {
        this.authMode = b.dataset.m;
        this._renderUsername();
      });
    });

    const inp = this.content.querySelector('#obUserInp');
    const err = this.content.querySelector('#obErr');
    setTimeout(() => inp.focus(), 120);

    const submit = () => {
      const val = inp.value.trim();
      if (val.length < 2 || !/^[a-zA-Z0-9._-]+$/.test(val)) {
        err.textContent = '2–18 chars · letters, numbers, . _ -';
        err.classList.remove('is-hidden');
        inp.focus();
        return;
      }
      this.username = val;
      this._go(2);
    };
    this.content.querySelector('#obUserNext').addEventListener('click', submit);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  }

  _renderPin() {
    const isReg = this.authMode === 'register';
    this.content.innerHTML = `
      <div class="ob-step-wrap ob-stage-in">
        <div class="ob-step-head-chip">@${this.username}</div>
        <div class="ob-step-body">
          <h2 class="ob-q">${isReg ? 'Set a 4-digit PIN.' : 'Enter your PIN.'}</h2>
          <div class="ob-pin-row" role="group" aria-label="4-digit PIN">
            <input class="ob-pin-box" type="password" inputmode="numeric" maxlength="1" aria-label="PIN digit 1" />
            <input class="ob-pin-box" type="password" inputmode="numeric" maxlength="1" aria-label="PIN digit 2" />
            <input class="ob-pin-box" type="password" inputmode="numeric" maxlength="1" aria-label="PIN digit 3" />
            <input class="ob-pin-box" type="password" inputmode="numeric" maxlength="1" aria-label="PIN digit 4" />
          </div>
          <div class="ob-err is-hidden" id="obErr"></div>
        </div>
        <div class="ob-step-foot">
          <button type="button" class="ob-cta-lg" id="obPinNext">${isReg ? 'CONTINUE' : 'SIGN IN'}</button>
        </div>
      </div>
    `;

    const boxes = Array.from(this.content.querySelectorAll('.ob-pin-box'));
    const err = this.content.querySelector('#obErr');
    const nextBtn = this.content.querySelector('#obPinNext');

    boxes.forEach((box, idx) => {
      box.value = this.pin[idx] || '';
      box.addEventListener('input', () => {
        const clean = box.value.replace(/\D/g, '');
        if (clean.length > 1) {
          clean.slice(0, 4).split('').forEach((ch, j) => {
            if (boxes[j]) boxes[j].value = ch;
          });
          boxes[Math.min(3, clean.length - 1)].focus();
        } else {
          box.value = clean;
          if (clean && idx < 3) boxes[idx + 1].focus();
        }
        err.classList.add('is-hidden');
        this.pin = boxes.map((b) => b.value).join('');
      });
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !box.value && idx > 0) boxes[idx - 1].focus();
        if (e.key === 'Enter') proceed();
      });
    });
    setTimeout(() => boxes[0].focus(), 120);

    const proceed = async () => {
      const pin = boxes.map((b) => b.value).join('');
      if (!/^\d{4}$/.test(pin)) {
        err.textContent = 'Enter all 4 digits';
        err.classList.remove('is-hidden');
        return;
      }
      this.pin = pin;
      if (isReg) {
        this._go(3);
        return;
      }
      nextBtn.disabled = true;
      nextBtn.textContent = 'SIGNING IN…';
      try {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username: this.username, pin: this.pin }),
        });
        setToken(res.token);
        this.sessionData = res;
        if (res.vapidPublicKey) this.vapidPublicKey = res.vapidPublicKey;
        if (res.groups?.length) {
          this.close();
          if (this.onComplete) this.onComplete(this.sessionData);
        } else {
          this._go(4);
        }
      } catch (e) {
        err.textContent = e.message || 'Wrong username or PIN';
        err.classList.remove('is-hidden');
        nextBtn.disabled = false;
        nextBtn.textContent = 'SIGN IN';
        boxes.forEach((b) => { b.value = ''; });
        boxes[0].focus();
      }
    };

    nextBtn.addEventListener('click', proceed);
  }

  _renderAvatar() {
    const cur = AVATAR_MAP[this.selectedAvatar] || AVATAR_LIST[0];
    this.content.innerHTML = `
      <div class="ob-step-wrap ob-stage-in">
        <div class="ob-av-hero">
          <div class="ob-av-big" id="obAvBig">${cur.svg}</div>
          <span class="ob-av-name" id="obAvName">${cur.name.toUpperCase()}</span>
        </div>

        <div class="ob-av-grid-lg" role="radiogroup" aria-label="Choose avatar">
          ${AVATAR_LIST.map((a) => `
            <button type="button" class="ob-av-tile ${a.id === this.selectedAvatar ? 'is-selected' : ''}" data-av="${a.id}" aria-label="${a.name}">
              ${a.svg}
            </button>
          `).join('')}
        </div>

        <div class="ob-err is-hidden" id="obErr"></div>
        <div class="ob-step-foot">
          <button type="button" class="ob-cta-lg" id="obCreateBtn">CREATE ACCOUNT</button>
        </div>
      </div>
    `;

    const big = this.content.querySelector('#obAvBig');
    const nameEl = this.content.querySelector('#obAvName');
    const err = this.content.querySelector('#obErr');
    const createBtn = this.content.querySelector('#obCreateBtn');

    this.content.querySelectorAll('.ob-av-tile').forEach((tile) => {
      tile.addEventListener('click', () => {
        this.selectedAvatar = tile.dataset.av;
        this.content.querySelectorAll('.ob-av-tile').forEach((x) => x.classList.toggle('is-selected', x === tile));
        big.innerHTML = renderAvatarSvg(this.selectedAvatar);
        big.classList.remove('pop');
        void big.offsetWidth;
        big.classList.add('pop');
        nameEl.textContent = (AVATAR_MAP[this.selectedAvatar]?.name || '').toUpperCase();
      });
    });

    createBtn.addEventListener('click', async () => {
      err.classList.add('is-hidden');
      createBtn.disabled = true;
      createBtn.textContent = 'CREATING…';
      try {
        const res = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            username: this.username,
            pin: this.pin,
            avatarId: this.selectedAvatar,
            timezone: getClientTimezone(),
            migratedDays: this.migratedDays,
          }),
        });
        setToken(res.token);
        this.sessionData = res;
        if (res.vapidPublicKey) this.vapidPublicKey = res.vapidPublicKey;
        this._go(4);
      } catch (e) {
        err.textContent = e.message || 'Could not create account';
        err.classList.remove('is-hidden');
        createBtn.disabled = false;
        createBtn.textContent = 'CREATE ACCOUNT';
        if (e.status === 409) {
          setTimeout(() => this._go(1), 900);
        }
      }
    });
  }

  _renderGroup() {
    this.content.innerHTML = `
      <div class="ob-step-wrap ob-stage-in">
        <div class="ob-step-body ob-gap-lg">
          <h2 class="ob-q">Squad up.</h2>

          <div class="ob-field-block">
            <span class="ob-micro">CREATE</span>
            <div class="ob-row-input">
              <input type="text" id="obGrpName" class="ob-input-md" maxlength="28" placeholder="Squad name" />
              <button type="button" class="ob-pill-btn" id="obCreateGrp">GO</button>
            </div>
          </div>

          <div class="ob-field-block">
            <span class="ob-micro">JOIN BY CODE</span>
            <div class="ob-row-input">
              <input type="text" id="obGrpCode" class="ob-input-md ob-code" maxlength="6" placeholder="K7M4RX" />
              <button type="button" class="ob-pill-btn" id="obJoinGrp">JOIN</button>
            </div>
          </div>

          <div class="ob-err is-hidden" id="obErr"></div>
          <div class="ob-code-reveal is-hidden" id="obCodeBox">
            <span class="ob-micro">CODE COPIED</span>
            <strong id="obCodeVal">------</strong>
            <button type="button" class="ob-cta-lg" id="obGrpDone">CONTINUE</button>
          </div>
        </div>

        <div class="ob-step-foot">
          <button type="button" class="ob-ghost-link" id="obSkipGrp">Skip</button>
        </div>
      </div>
    `;

    const err = this.content.querySelector('#obErr');
    const codeInp = this.content.querySelector('#obGrpCode');
    codeInp.addEventListener('input', () => {
      codeInp.value = codeInp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    });

    this.content.querySelector('#obCreateGrp').addEventListener('click', async () => {
      err.classList.add('is-hidden');
      const name = this.content.querySelector('#obGrpName').value.trim();
      if (name.length < 2) {
        err.textContent = 'Enter a squad name';
        err.classList.remove('is-hidden');
        return;
      }
      try {
        const res = await apiFetch('/api/groups/create', { method: 'POST', body: JSON.stringify({ name }) });
        this.sessionData.groups = res.groups;
        this.content.querySelector('#obCodeVal').textContent = res.code;
        this.content.querySelector('#obCodeBox').classList.remove('is-hidden');
        try { await navigator.clipboard.writeText(res.code); } catch {}
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('is-hidden');
      }
    });

    this.content.querySelector('#obJoinGrp').addEventListener('click', async () => {
      err.classList.add('is-hidden');
      if (codeInp.value.length !== 6) {
        err.textContent = 'Enter 6 characters';
        err.classList.remove('is-hidden');
        return;
      }
      try {
        const res = await apiFetch('/api/groups/join', { method: 'POST', body: JSON.stringify({ code: codeInp.value }) });
        this.sessionData.groups = res.groups;
        this._go(5);
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('is-hidden');
      }
    });

    this.content.querySelector('#obGrpDone').addEventListener('click', () => this._go(5));
    this.content.querySelector('#obSkipGrp').addEventListener('click', () => this._go(5));
  }

  _renderReminders() {
    const defaults = ['09:00', '14:00', '19:00', '21:30'];
    const times = this.reminderTimes.slice(0, this.reminderCount);
    while (times.length < this.reminderCount) times.push(defaults[times.length] || '20:00');
    this.reminderTimes = times;

    this.content.innerHTML = `
      <div class="ob-step-wrap ob-stage-in">
        <div class="ob-step-body ob-gap-lg">
          <h2 class="ob-q">Daily alerts.</h2>
          <div class="ob-freq-row">
            ${[1, 2, 3, 4].map((n) => `
              <button type="button" class="ob-freq-btn ${n === this.reminderCount ? 'is-active' : ''}" data-n="${n}">${n}×</button>
            `).join('')}
          </div>
          <div class="ob-times-stack">
            ${this.reminderTimes.map((t, i) => `
              <label class="ob-time-lg">
                <span>${i + 1}</span>
                <input type="time" data-idx="${i}" value="${t}" />
              </label>
            `).join('')}
          </div>
        </div>
        <div class="ob-step-foot">
          <button type="button" class="ob-cta-lg" id="obRemSave">START DAY ${this.todayDay}</button>
          <button type="button" class="ob-ghost-link" id="obRemSkip">Not now</button>
        </div>
      </div>
    `;

    this.content.querySelectorAll('.ob-freq-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.reminderCount = Number(b.dataset.n);
        this._renderReminders();
      });
    });
    this.content.querySelectorAll('input[type="time"]').forEach((inp) => {
      inp.addEventListener('change', () => { this.reminderTimes[Number(inp.dataset.idx)] = inp.value; });
    });

    const finish = async (enabled) => {
      if (enabled) await enableNotifications(this.vapidPublicKey);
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

    this.content.querySelector('#obRemSave').addEventListener('click', () => finish(true));
    this.content.querySelector('#obRemSkip').addEventListener('click', () => finish(false));
  }
}
