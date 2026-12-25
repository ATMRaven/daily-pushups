/**
 * Zero-Cheat Camera Push-Up Counter Modal (+1 Push-Ups v2.0)
 *
 * Strictly minimal interface:
 *   - Close button
 *   - Model selector: 5.5 MB (Lite) / 9.0 MB (Full)
 *   - Switch camera (front / rear)
 * Zero +1/-1 buttons, zero sliders, zero admin controls.
 * Strict biomechanical gates (knees, cobra/hips-pinned, hip sag, straight arms,
 * shallow depth, walking posture, phone stillness) are permanently locked ON.
 */

import { PushupCounter } from './pose-counter.js';
import { getSavedModel, setSavedModel } from './api.js';
import { backNavigation } from './back-navigation.js';

const MP_VERSION = '1.5.0';
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const VISION_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
const MODEL_URLS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
};

const POSE_EDGES = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
];

const HIDE_GUIDE_KEY = 'plusone_hide_cam_guide_v1';

export class CameraModal {
  constructor({ onRep, onTargetReached, isMuted }) {
    this.onRep = onRep;
    this.onTargetReached = onTargetReached;
    this.isMuted = isMuted || (() => false);

    this.counter = new PushupCounter({
      mode: 'auto',
      strictForm: true,
      requirePosture: true,
      allowIncline: true,
    });

    this.visionModule = null;
    this.poseLandmarker = null;
    this.loadedModel = null;
    this.selectedModel = getSavedModel();
    this.facingMode = 'user';
    this.mediaStream = null;
    this.rafId = null;
    this.running = false;
    this.wakeLock = null;
    this.lastVideoTime = -1;
    this.lastMpTs = 0;
    this.audioCtx = null;

    this.phoneMoving = false;
    this.motionSamples = [];
    this.lastAccelVec = null;
    this.lastMotionTs = 0;
    this.motionAttached = false;

    this.savedReps = 0;
    this.targetReps = 1;
    this.unregisterBack = null;
    this.toastTimer = null;
    this.flashTimer = null;
    this._boundMotion = this._handleMotion.bind(this);

    this._mountDom();
  }

  _mountDom() {
    const root = document.createElement('div');
    root.id = 'camModal';
    root.className = 'cam-modal is-hidden';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Push-up camera counter');
    root.innerHTML = `
      <div class="cam-stage">
        <video id="cmVideo" playsinline autoplay muted poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" class="is-mirrored"></video>
        <canvas id="cmOverlay" class="is-mirrored"></canvas>
        <div class="cam-flash" id="cmFlash" aria-hidden="true"></div>

        <div class="cam-topbar">
          <button type="button" class="cam-icon-btn" id="cmCloseBtn" aria-label="Close camera">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>

          <div class="cam-model-pill" role="group" aria-label="Tracking model">
            <button type="button" class="cam-model-btn" data-model="lite">5.5 MB</button>
            <button type="button" class="cam-model-btn" data-model="full">9.0 MB</button>
          </div>

          <button type="button" class="cam-icon-btn" id="cmFlipBtn" aria-label="Switch camera">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/>
              <path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/>
            </svg>
          </button>
        </div>

        <div class="cam-hud">
          <div class="cam-count-card">
            <span class="cam-count-num" id="cmCount">0</span>
            <span class="cam-count-of">/ <span id="cmTarget">7</span></span>
          </div>
          <span class="cam-alert is-hidden" id="cmAlert"></span>
        </div>

        <div class="cam-loading is-hidden" id="cmLoading">
          <div class="cm-spinner" aria-hidden="true"></div>
          <div id="cmLoadingText">Loading pose model…</div>
        </div>

        <div class="cam-error is-hidden" id="cmError">
          <strong id="cmErrTitle">Camera blocked</strong>
          <p id="cmErrText">Allow camera access to count push-ups.</p>
          <div class="cam-err-btns">
            <button type="button" class="cam-err-btn primary" id="cmRetryBtn">Allow &amp; Retry</button>
            <button type="button" class="cam-err-btn is-hidden" id="cmSettingsBtn">App Settings</button>
          </div>
        </div>

        <div class="cam-guide is-hidden" id="cmGuide" role="dialog" aria-label="Camera setup guide">
          <div class="cg-inner">
            <div class="cg-head">
              <h2>HOW IT WORKS</h2>
              <button type="button" class="cam-icon-btn cg-close" id="cgCloseBtn" aria-label="Close">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
            <div class="cg-panels">
              <figure class="cg-panel">
                <img src="/assets/guide_setup_top.jpg" alt="Prop phone low on the floor facing the mat" />
                <figcaption><span>01</span> Prop phone low</figcaption>
              </figure>
              <figure class="cg-panel">
                <img src="/assets/guide_pushup_bottom.jpg" alt="Do push-ups facing the propped phone with full body visible" />
                <figcaption><span>02</span> Face camera · full body</figcaption>
              </figure>
            </div>
            <div class="cg-actions">
              <button type="button" class="cg-btn-primary" id="cgStartBtn">GOT IT</button>
              <button type="button" class="cg-btn-ghost" id="cgNeverBtn">Don’t show again</button>
            </div>
          </div>
        </div>

        <div class="cam-bottom">
          <div class="cam-hint" id="cmHint">Side or 45° angle works best · strict form ON</div>
          <div class="cam-progress-track">
            <div class="cam-progress-fill" id="cmProgress"></div>
          </div>
          <button type="button" class="cam-finish-btn is-hidden" id="cmFinishBtn">Target reached · Done</button>
        </div>

        <div class="cam-toast" id="cmToast" role="status" aria-live="polite"></div>
      </div>
    `;
    document.body.appendChild(root);

    this.el = {
      root,
      video: root.querySelector('#cmVideo'),
      overlay: root.querySelector('#cmOverlay'),
      flash: root.querySelector('#cmFlash'),
      closeBtn: root.querySelector('#cmCloseBtn'),
      flipBtn: root.querySelector('#cmFlipBtn'),
      modelBtns: root.querySelectorAll('.cam-model-btn'),
      count: root.querySelector('#cmCount'),
      target: root.querySelector('#cmTarget'),
      alert: root.querySelector('#cmAlert'),
      loading: root.querySelector('#cmLoading'),
      loadingText: root.querySelector('#cmLoadingText'),
      errorBox: root.querySelector('#cmError'),
      errTitle: root.querySelector('#cmErrTitle'),
      errText: root.querySelector('#cmErrText'),
      retryBtn: root.querySelector('#cmRetryBtn'),
      settingsBtn: root.querySelector('#cmSettingsBtn'),
      guide: root.querySelector('#cmGuide'),
      cgCloseBtn: root.querySelector('#cgCloseBtn'),
      cgStartBtn: root.querySelector('#cgStartBtn'),
      cgNeverBtn: root.querySelector('#cgNeverBtn'),
      hint: root.querySelector('#cmHint'),
      progress: root.querySelector('#cmProgress'),
      finishBtn: root.querySelector('#cmFinishBtn'),
      toast: root.querySelector('#cmToast'),
    };
    this.ctx = this.el.overlay.getContext('2d');

    this.el.closeBtn.addEventListener('click', () => this.close());
    this.el.cgCloseBtn.addEventListener('click', () => this.close());
    this.el.cgStartBtn.addEventListener('click', () => {
      this.el.guide.classList.add('is-hidden');
      this._bootCameraAfterGuide();
    });
    this.el.cgNeverBtn.addEventListener('click', () => {
      try { localStorage.setItem(HIDE_GUIDE_KEY, '1'); } catch {}
      this.el.guide.classList.add('is-hidden');
      this._bootCameraAfterGuide();
    });
    this.el.retryBtn.addEventListener('click', () => this._initCameraAndModel());
    this.el.settingsBtn.addEventListener('click', () => {
      const nb = window.Capacitor?.Plugins?.NudgeBridge;
      if (nb?.openAppSettings) nb.openAppSettings().catch(() => {});
    });
    this.el.finishBtn.addEventListener('click', () => {
      this.close();
      if (this.onTargetReached) this.onTargetReached();
    });
    this.el.flipBtn.addEventListener('click', async () => {
      this.facingMode = this.facingMode === 'user' ? 'environment' : 'user';
      this._syncMirror();
      this._toast(this.facingMode === 'user' ? 'Front camera' : 'Rear camera');
      if (this.running) await this._startStream();
    });
    this.el.modelBtns.forEach((b) => {
      b.addEventListener('click', async () => {
        const key = b.dataset.model === 'full' ? 'full' : 'lite';
        if (key === this.selectedModel && this.loadedModel === key) return;
        this.selectedModel = key;
        setSavedModel(key);
        this._syncModelBtns();
        if (this.running) await this._ensureModel(key);
      });
    });
    this._syncModelBtns();
  }

  _syncModelBtns() {
    this.el.modelBtns.forEach((b) => {
      const active = b.dataset.model === this.selectedModel;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  _syncMirror() {
    const mirror = this.facingMode === 'user';
    this.el.video.classList.toggle('is-mirrored', mirror);
    this.el.overlay.classList.toggle('is-mirrored', mirror);
  }

  _toast(msg) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.add('is-visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('is-visible'), 1700);
  }

  _flash(kind) {
    this.el.flash.classList.remove('is-bottom', 'is-rep');
    void this.el.flash.offsetWidth;
    this.el.flash.classList.add(kind === 'rep' ? 'is-rep' : 'is-bottom');
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => this.el.flash.classList.remove('is-bottom', 'is-rep'), 200);
  }

  _beep(kind, num) {
    if (this.isMuted()) return;
    try {
      if (!this.audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.audioCtx = new AC();
      }
      if (this.audioCtx?.state === 'suspended') this.audioCtx.resume().catch(() => {});
      if (this.audioCtx) {
        const t = this.audioCtx.currentTime;
        const osc = this.audioCtx.createOscillator();
        const g = this.audioCtx.createGain();
        if (kind === 'rep') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(523.25, t);
          osc.frequency.exponentialRampToValueAtTime(783.99, t + 0.09);
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.14, t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
        } else if (kind === 'rejected') {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(190, t);
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.08, t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        } else {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(340, t);
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.06, t + 0.01);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        }
        osc.connect(g).connect(this.audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.22);
      }
      if (kind === 'rep') {
        const spoken = num >= this.targetReps ? `${num}! Done!` : String(num);
        const nb = window.Capacitor?.isNativePlatform?.() ? window.Capacitor?.Plugins?.NudgeBridge : null;
        if (nb?.speak) {
          nb.speak({ text: spoken }).catch(() => {});
        } else if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(spoken);
          u.rate = 1.2;
          u.pitch = 1.0;
          window.speechSynthesis.speak(u);
        }
      }
    } catch {}
  }

  _nextTs(t) {
    const rounded = Math.max(Math.round(t), this.lastMpTs + 1);
    this.lastMpTs = rounded;
    return rounded;
  }

  _handleMotion(e) {
    const now = performance.now();
    let mag = 0;
    if (e.acceleration && e.acceleration.x !== null) {
      mag = Math.hypot(e.acceleration.x || 0, e.acceleration.y || 0, e.acceleration.z || 0);
    } else if (e.accelerationIncludingGravity && e.accelerationIncludingGravity.x !== null) {
      const gx = e.accelerationIncludingGravity.x || 0;
      const gy = e.accelerationIncludingGravity.y || 0;
      const gz = e.accelerationIncludingGravity.z || 0;
      if (this.lastAccelVec) {
        mag = Math.hypot(gx - this.lastAccelVec.x, gy - this.lastAccelVec.y, gz - this.lastAccelVec.z);
      }
      this.lastAccelVec = { x: gx, y: gy, z: gz };
    } else {
      return;
    }
    this.motionSamples.push({ t: now, mag });
    while (this.motionSamples.length && now - this.motionSamples[0].t > 550) this.motionSamples.shift();
    const peak = this.motionSamples.reduce((m, s) => Math.max(m, s.mag), 0);
    if (peak > 1.1) {
      this.phoneMoving = true;
      this.lastMotionTs = now;
    } else if (now - this.lastMotionTs > 650) {
      this.phoneMoving = false;
    }
  }

  async _attachMotion() {
    if (this.motionAttached || typeof DeviceMotionEvent === 'undefined') return;
    try {
      if (typeof DeviceMotionEvent.requestPermission === 'function') {
        const perm = await DeviceMotionEvent.requestPermission();
        if (perm !== 'granted') return;
      }
      window.addEventListener('devicemotion', this._boundMotion, { passive: true });
      this.motionAttached = true;
    } catch {}
  }

  async _ensureModel(key) {
    if (this.poseLandmarker && this.loadedModel === key) return this.poseLandmarker;
    this.el.loading.classList.remove('is-hidden');
    this.el.loadingText.textContent = key === 'full' ? 'Loading 9.0 MB model…' : 'Loading 5.5 MB model…';
    try {
      if (!this.visionModule) {
        this.visionModule = await import(/* @vite-ignore */ VISION_BUNDLE);
      }
      const { FilesetResolver, PoseLandmarker } = this.visionModule;
      const vision = await FilesetResolver.forVisionTasks(WASM_URL);
      if (this.poseLandmarker) {
        try { this.poseLandmarker.close(); } catch {}
        this.poseLandmarker = null;
      }
      const baseOptions = { modelAssetPath: MODEL_URLS[key] };
      try {
        this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { ...baseOptions, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.45,
          minPosePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
      } catch {
        this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { ...baseOptions, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
        });
      }
      this.loadedModel = key;
      return this.poseLandmarker;
    } finally {
      this.el.loading.classList.add('is-hidden');
    }
  }

  async _startStream() {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Camera API unavailable in this browser');
    }
    const attempts = [
      { video: { facingMode: { ideal: this.facingMode }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
      { video: { facingMode: this.facingMode }, audio: false },
      { video: true, audio: false },
    ];
    let stream = null;
    let lastErr = null;
    for (const constraints of attempts) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (err) {
        lastErr = err;
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') break;
      }
    }
    if (!stream) throw lastErr || new Error('Could not open camera');
    this.mediaStream = stream;
    this.el.video.srcObject = stream;
    await this.el.video.play();
    this.lastVideoTime = -1;
  }

  _showError(title, text, showSettings = false) {
    this.el.errTitle.textContent = title;
    this.el.errText.textContent = text;
    this.el.settingsBtn.classList.toggle('is-hidden', !showSettings);
    this.el.errorBox.classList.remove('is-hidden');
  }

  async _initCameraAndModel() {
    this.el.errorBox.classList.add('is-hidden');
    const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
    const nb = isNative ? window.Capacitor?.Plugins?.NudgeBridge : null;
    try {
      if (nb?.ensureCameraPermission) {
        const perm = await nb.ensureCameraPermission();
        if (!perm?.granted) {
          this._showError(
            'Camera permission required',
            'Tap Allow & Retry, or enable Camera in App Settings if permanently denied.',
            true
          );
          return;
        }
      }
      await this._attachMotion();
      await this._startStream();
      await this._ensureModel(this.selectedModel);
      if ('wakeLock' in navigator) {
        this.wakeLock = await navigator.wakeLock.request('screen').catch(() => null);
      }
      this.running = true;
      this._tick();
    } catch (err) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      this._showError(
        denied ? 'Camera permission denied' : 'Camera unavailable',
        denied
          ? 'Allow camera access to count push-ups.'
          : `${err?.name || 'Error'}: ${err?.message || err}`,
        isNative && denied
      );
    }
  }

  _drawSkeleton(landmarks, res) {
    const vw = this.el.video.videoWidth || this.el.overlay.width;
    const vh = this.el.video.videoHeight || this.el.overlay.height;
    if (!vw || !vh) return;
    if (this.el.overlay.width !== vw || this.el.overlay.height !== vh) {
      this.el.overlay.width = vw;
      this.el.overlay.height = vh;
    }
    this.ctx.clearRect(0, 0, vw, vh);
    if (!landmarks) return;
    const minV = 0.42;
    this.ctx.lineWidth = Math.max(2, Math.round(vw / 240));
    this.ctx.strokeStyle = res?.phase === 'DOWN' ? '#EF233C' : 'rgba(255,255,255,0.82)';
    this.ctx.lineCap = 'round';
    for (const [i, j] of POSE_EDGES) {
      const a = landmarks[i];
      const b = landmarks[j];
      if (!a || !b || (a.visibility ?? 1) < minV || (b.visibility ?? 1) < minV) continue;
      this.ctx.beginPath();
      this.ctx.moveTo(a.x * vw, a.y * vh);
      this.ctx.lineTo(b.x * vw, b.y * vh);
      this.ctx.stroke();
    }
  }

  _syncCountUi() {
    this.el.count.textContent = String(this.savedReps);
    this.el.target.textContent = String(this.targetReps);
    const pct = Math.min(100, Math.round((this.savedReps / Math.max(1, this.targetReps)) * 100));
    this.el.progress.style.width = `${pct}%`;
    const reached = this.savedReps >= this.targetReps;
    this.el.finishBtn.classList.toggle('is-hidden', !reached);
    this.el.hint.classList.toggle('is-hidden', reached);
  }

  _tick() {
    if (!this.running) return;
    const v = this.el.video;
    if (this.poseLandmarker && v.readyState >= 2 && v.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = v.currentTime;
      const now = performance.now();
      const aspect = v.videoHeight ? v.videoWidth / v.videoHeight : 1;
      const out = this.poseLandmarker.detectForVideo(v, this._nextTs(now));
      const lms = out?.landmarks?.[0] || null;

      if (this.phoneMoving) {
        this.counter.resetTracking();
        this.el.alert.textContent = 'PHONE MOVING';
        this.el.alert.classList.remove('is-hidden');
        this._drawSkeleton(lms, null);
      } else {
        const res = this.counter.update(lms, now, aspect);
        this._drawSkeleton(lms, res);

        let alert = '';
        if (!res.valid) alert = res.reason === 'NO_POSE' ? 'NO POSE' : 'STEP BACK';
        else if (res.postureOk === false) alert = 'GET IN PLANK';
        else if (!res.formOk) alert = 'HIP SAG';

        this.el.alert.textContent = alert;
        this.el.alert.classList.toggle('is-hidden', !alert);

        if (res.event === 'bottom') {
          this._flash('bottom');
          this._beep('bottom');
        } else if (res.event === 'rep') {
          this._flash('rep');
          this.savedReps = Math.min(this.targetReps, this.savedReps + 1);
          this._syncCountUi();
          this.el.count.classList.remove('pop');
          void this.el.count.offsetWidth;
          this.el.count.classList.add('pop');
          this._beep('rep', this.savedReps);
          if (window.plusOneHaptic) window.plusOneHaptic(this.savedReps >= this.targetReps ? 'done' : 'select');
          if (this.onRep) this.onRep(this.savedReps);
          if (this.savedReps === this.targetReps) {
            this._toast('Daily target reached!');
          }
        } else if (res.event === 'rejected') {
          this._beep('rejected');
          if (window.plusOneHaptic) window.plusOneHaptic('undo');
          this._toast(res.eventData?.label || 'NO REP');
        }
      }
    }
    this.rafId = requestAnimationFrame(() => this._tick());
  }

  async open({ savedReps, targetReps }) {
    this.savedReps = Math.max(0, savedReps || 0);
    this.targetReps = Math.max(1, targetReps || 1);
    this.counter.reset();
    this._syncMirror();
    this._syncModelBtns();
    this._syncCountUi();
    this.el.root.classList.remove('is-hidden');
    document.body.classList.add('modal-open');

    this.unregisterBack = backNavigation.registerHandler(() => {
      this.close();
      return true;
    }, 20);

    let hideGuide = false;
    try { hideGuide = localStorage.getItem(HIDE_GUIDE_KEY) === '1'; } catch {}
    if (!hideGuide) {
      this.el.guide.classList.remove('is-hidden');
      return;
    }
    await this._bootCameraAfterGuide();
  }

  async _bootCameraAfterGuide() {
    // Warm up native Android TextToSpeech + AudioContext immediately on open gesture
    try {
      if (!this.audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.audioCtx = new AC();
      }
      if (this.audioCtx?.state === 'suspended') this.audioCtx.resume().catch(() => {});
      const nb = window.Capacitor?.isNativePlatform?.() ? window.Capacitor?.Plugins?.NudgeBridge : null;
      if (nb?.warmupTts) nb.warmupTts().catch(() => {});
    } catch {}
    await this._initCameraAndModel();
  }

  close() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    if (this.unregisterBack) {
      this.unregisterBack();
      this.unregisterBack = null;
    }
    if (this.wakeLock) {
      try { this.wakeLock.release().catch(() => {}); } catch {}
      this.wakeLock = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    this.el.video.pause();
    this.el.video.srcObject = null;
    this.ctx.clearRect(0, 0, this.el.overlay.width, this.el.overlay.height);
    if (this.motionAttached) {
      window.removeEventListener('devicemotion', this._boundMotion);
      this.motionAttached = false;
    }
    this.el.guide.classList.add('is-hidden');
    this.el.root.classList.add('is-hidden');
    document.body.classList.remove('modal-open');
  }
}
