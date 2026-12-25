/**
 * Pure Push-Up Counter & Biomechanical Form Engine (Zero DOM / MediaPipe deps)
 *
 * Empirically calibrated against 25 real multi-angle YouTube clips:
 *   - Strict push-ups (side, front floor-level, 45° diagonal, wide, diamond, incline)
 *   - Cheats & non-strict reps (knee push-ups, cobra / McKenzie stomach press-ups,
 *     scapular shrugs, shoulder taps, mountain climbers, plank holds, walking,
 *     air squats, jumping jacks)
 *
 * Three modes:
 *   - 'auto'  (Default): Adaptive mid-shoulder vertical peak-valley tracker with
 *              strict biomechanical rep-quality verification (knee angle, hip-follow
 *              ratio, torso swing, hip sag, elbow bend swing, and scale-invariant depth).
 *   - 'floor': Under-chest flat phone facing straight up (proximity scale blend
 *              of shoulder span + ear/eye span with outlier guard & anti-bob).
 *   - 'side':  Strict biomechanical shoulder->elbow->wrist angle with optional
 *              shoulder->hip->ankle alignment check.
 */

export const LM = {
  NOSE: 0,
  LEFT_EYE: 2,
  RIGHT_EYE: 5,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
};

export const REJECT_LABELS = {
  KNEES: 'NO REP · KNEES',
  HIPS_PINNED: 'NO REP · HIPS PINNED',
  HIP_SAG: 'NO REP · HIP SAG',
  STRAIGHT_ARMS: 'NO REP · BEND ARMS',
  SHALLOW: 'NO REP · SHALLOW',
  BAD_FORM: 'NO REP · FORM',
  TOO_FAST: 'NO REP · TOO FAST',
  CUT: 'CUT IGNORED',
};

export const DEFAULT_CONFIG = {
  mode: 'auto',           // 'auto' | 'floor' | 'side'
  smoothingAlpha: 0.65,   // Snappy EMA (keeps fast reps intact while calming jitter)
  minVisibility: 0.42,
  minRepMs: 220,          // Allows rapid sets (~2 reps/sec) while rejecting single-frame glitches
  maxRepMs: 7000,         // Resets stuck DOWN holds across rests/cuts
  latchFrames: 2,         // Consecutive frames required in floor/side modes

  // Auto (universal vertical shoulder-Y peak-valley)
  autoMinDrop: 0.08,      // Min vertical shoulder travel (fraction of frame height, 0.08 = 8%)
  requirePosture: true,   // Reject standing / walking / squats / jumping jacks
  allowIncline: true,     // Allow steep 45°-70° incline push-ups when body+legs are rigidly straight
  maxTorsoDeg: 45,        // Floor push-up torso tilt from horizontal
  maxInclineDeg: 70,      // Max bar/bench incline angle when kneeA >= 155 & bodyA >= 158
  maxFrontDyRatio: 0.95,  // Straight-on front push-up vertical foreshortening (dy / shoulderSpan)

  // Strict biomechanical form gates (rejects knee reps, stomach/cobra press-ups, shrugs, half-reps)
  strictForm: true,
  minKneeAngle: 136,      // Hip-knee-ankle: strict 141°-177° vs knee push-ups 79°-123°
  minHipFollow: 0.25,     // dy_hip / dy_shoulder: strict 0.43-0.92 vs cobra/stomach -0.26..0.04
  maxHipFollow: 1.22,     // Rejects camera cuts where hips jump more than shoulders (1.30-1.52)
  maxTorsoSwing: 44,      // Degrees of torso tilt swing within 1 rep: strict 12°-37° vs cobra 55°-99°
  maxHipSagRatio: 0.12,   // Max downward hip sag relative to sh-ank length (side views)
  minElbowSwing: 38,      // Degrees of elbow flexion change: strict 41°-125° vs scapular shrug 25°-30°
  minDropOverTorso: 0.35, // Scale-invariant depth: strict 0.59-1.78
  minDropOverShW: 0.50,   // Scale-invariant front depth: strict 1.00-1.33 vs shrug 0.26-0.40
  maxRawDrop: 0.62,       // Rejects full-screen teleport / camera cut swings

  // Floor (phone flat face-up under chest — scale expansion)
  frontRangePct: 0.40,
  frontBottomDepth: 0.70,
  frontTopDepth: 0.28,
  antiBobGuard: true,

  // Side (strict elbow angle)
  sideTopAngle: 150,
  sideBottomAngle: 100,
  checkBodyLine: true,
  minBodyAngle: 130,
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function normPt(lm, aspect) {
  return {
    x: lm.x * aspect,
    y: lm.y,
    rawX: lm.x,
    rawY: lm.y,
    v: typeof lm.visibility === 'number' ? lm.visibility : 1,
  };
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function percentile(arr, p) {
  if (!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  const pos = (s.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return lo === hi ? s[lo] : (s[lo] + s[hi]) / 2;
}

export function angleDeg(a, b, c) {
  const ux = a.x - b.x;
  const uy = a.y - b.y;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const mag = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (mag < 1e-6) return NaN;
  const cos = clamp((ux * vx + uy * vy) / mag, -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

export class PushupCounter {
  constructor(config = {}) {
    this.cfg = { ...DEFAULT_CONFIG, ...config };
    this.reset();
  }

  updateConfig(partial = {}) {
    const modeChanged = partial.mode && partial.mode !== this.cfg.mode;
    this.cfg = { ...this.cfg, ...partial };
    if (modeChanged) this.resetTracking();
  }

  reset() {
    this.count = 0;
    this.rejectedCount = 0;
    this.rejectedByReason = {};
    this.repLog = [];
    this.clearCalibration();
    this.resetTracking();
  }

  resetTracking() {
    this.phase = 'IDLE'; // 'IDLE' | 'UP' | 'DOWN'
    this.smoothed = null;
    this.topRef = null;
    this.peakTop = null;
    this.valleyBot = null;
    this.lastValidY = null;
    this.ratioShToHead = 2.65;
    this.upStreak = 0;
    this.downStreak = 0;
    this.repStartMs = null;
    this.peakDepth = 0;
    this.minBodyInRep = 180;
    this.headBobActive = false;
    this.lastEvent = null;
    this.warmupSamples = [];
    this.badPostureStreak = 0;
    this._topSnap = null;
    this._repBuf = [];
  }

  clearCalibration() {
    this.calTop = null;
    this.calBottom = null;
    this.calibrationSamples = [];
    this.calibrationStage = null;
  }

  setCalibration(topVal, bottomVal) {
    if (Number.isFinite(topVal) && Number.isFinite(bottomVal) && Math.abs(bottomVal - topVal) > 1e-4) {
      this.calTop = topVal;
      this.calBottom = bottomVal;
      this.topRef = topVal;
    }
  }

  beginCalibrationSample(stage) {
    this.calibrationStage = stage;
    this.calibrationSamples = [];
  }

  finishCalibrationSample(stage) {
    const samples = this.calibrationSamples.slice().sort((a, b) => a - b);
    this.calibrationStage = null;
    this.calibrationSamples = [];
    if (samples.length < 3) return null;
    const mid = Math.floor(samples.length / 2);
    const med = samples.length % 2 === 1 ? samples[mid] : (samples[mid - 1] + samples[mid]) / 2;
    if (stage === 'top') this.calTop = med;
    if (stage === 'bottom') this.calBottom = med;
    return med;
  }

  /**
   * Extract per-frame biomechanical snapshot used by both posture gate and
   * rep-quality verification (knee push-ups, cobra/stomach press-ups,
   * hip sag, scapular shrugs, shallow half-reps, camera cuts).
   */
  extractSnapshot(landmarks, aspect) {
    const vMin = 0.35;
    const lSh = normPt(landmarks[LM.LEFT_SHOULDER], aspect);
    const rSh = normPt(landmarks[LM.RIGHT_SHOULDER], aspect);
    const lEl = normPt(landmarks[LM.LEFT_ELBOW], aspect);
    const rEl = normPt(landmarks[LM.RIGHT_ELBOW], aspect);
    const lWr = normPt(landmarks[LM.LEFT_WRIST], aspect);
    const rWr = normPt(landmarks[LM.RIGHT_WRIST], aspect);
    const lHip = normPt(landmarks[LM.LEFT_HIP], aspect);
    const rHip = normPt(landmarks[LM.RIGHT_HIP], aspect);
    const lKn = normPt(landmarks[LM.LEFT_KNEE], aspect);
    const rKn = normPt(landmarks[LM.RIGHT_KNEE], aspect);
    const lAn = normPt(landmarks[LM.LEFT_ANKLE], aspect);
    const rAn = normPt(landmarks[LM.RIGHT_ANKLE], aspect);

    const bestPair = (a, b) => {
      if (a.v >= vMin && b.v >= vMin) {
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, rawY: (a.rawY + b.rawY) / 2, v: Math.min(a.v, b.v) };
      }
      return a.v >= b.v ? (a.v >= vMin ? a : null) : (b.v >= vMin ? b : null);
    };

    const sh = bestPair(lSh, rSh);
    const hip = bestPair(lHip, rHip);
    const kn = bestPair(lKn, rKn);
    const an = bestPair(lAn, rAn);
    const wr = bestPair(lWr, rWr);
    const shW = (lSh.v >= vMin && rSh.v >= vMin) ? dist(lSh, rSh) : null;

    // Pick higher-visibility full side for joint angles (prevents left/right mixing)
    const lScore = lSh.v + lHip.v + lKn.v + lAn.v;
    const rScore = rSh.v + rHip.v + rKn.v + rAn.v;
    const s = lScore >= rScore
      ? { sh: lSh, el: lEl, wr: lWr, hip: lHip, kn: lKn, an: lAn }
      : { sh: rSh, el: rEl, wr: rWr, hip: rHip, kn: rKn, an: rAn };

    // Also pick best arm independently for elbow swing (handles 45° front views)
    const lArmScore = lSh.v + lEl.v + lWr.v;
    const rArmScore = rSh.v + rEl.v + rWr.v;
    const arm = lArmScore >= rArmScore ? { sh: lSh, el: lEl, wr: lWr } : { sh: rSh, el: rEl, wr: rWr };

    const bodyA = (s.sh.v >= vMin && s.hip.v >= vMin && s.an.v >= vMin) ? angleDeg(s.sh, s.hip, s.an) : null;
    const kneeA = (s.hip.v >= vMin && s.kn.v >= vMin && s.an.v >= vMin) ? angleDeg(s.hip, s.kn, s.an) : null;
    const elbowA = (arm.sh.v >= vMin && arm.el.v >= vMin && arm.wr.v >= vMin) ? angleDeg(arm.sh, arm.el, arm.wr) : null;

    const torsoDeg = (sh && hip) ? (Math.atan2(hip.rawY - sh.rawY, Math.abs(hip.x - sh.x)) * 180) / Math.PI : null;
    const torsoLen = (sh && hip) ? dist(sh, hip) : null;
    const dyRatio = (sh && hip && shW && shW >= 0.04) ? (hip.rawY - sh.rawY) / shW : null;

    // Signed downward hip sag relative to shoulder->ankle line (>0 = hips sagging/cobra arch)
    let hipSagRatio = null;
    if (s.sh.v >= vMin && s.hip.v >= vMin && s.an.v >= vMin && Math.abs(s.an.x - s.sh.x) > 0.05) {
      const t = (s.hip.x - s.sh.x) / (s.an.x - s.sh.x);
      const lineY = s.sh.rawY + (s.an.rawY - s.sh.rawY) * t;
      const bodyLen = Math.max(0.05, dist(s.sh, s.an));
      hipSagRatio = (s.hip.rawY - lineY) / bodyLen;
    }

    return {
      shY: sh?.rawY ?? null,
      hipY: hip?.rawY ?? null,
      wrY: wr?.rawY ?? null,
      shW,
      torsoLen,
      torsoDeg,
      dyRatio,
      bodyA: Number.isFinite(bodyA) ? bodyA : null,
      kneeA: Number.isFinite(kneeA) ? kneeA : null,
      elbowA: Number.isFinite(elbowA) ? elbowA : null,
      hipSagRatio: Number.isFinite(hipSagRatio) ? hipSagRatio : null,
      hipVis: hip?.v ?? 0,
      knVis: kn?.v ?? 0,
      anVis: an?.v ?? 0,
      wrVis: wr?.v ?? 0,
    };
  }

  /**
   * Posture check: distinguishes push-up stance (horizontal torso, straight-on
   * foreshortened front, OR rigid-plank incline bar/bench push-up) from upright
   * standing, walking, air squats, and jumping jacks.
   */
  evaluatePosture(landmarks, aspect, snap = null) {
    const minV = this.cfg.minVisibility;
    const lSh = normPt(landmarks[LM.LEFT_SHOULDER], aspect);
    const rSh = normPt(landmarks[LM.RIGHT_SHOULDER], aspect);
    const lHip = normPt(landmarks[LM.LEFT_HIP], aspect);
    const rHip = normPt(landmarks[LM.RIGHT_HIP], aspect);
    const lWr = normPt(landmarks[LM.LEFT_WRIST], aspect);
    const rWr = normPt(landmarks[LM.RIGHT_WRIST], aspect);

    const shOk = Math.min(lSh.v, rSh.v) >= minV;
    const shX = shOk ? (lSh.x + rSh.x) / 2 : (lSh.v >= rSh.v ? lSh.x : rSh.x);
    const shY = shOk ? (lSh.rawY + rSh.rawY) / 2 : (lSh.v >= rSh.v ? lSh.rawY : rSh.rawY);
    const shW = shOk ? dist(lSh, rSh) : null;

    const lHipOk = lHip.v >= minV;
    const rHipOk = rHip.v >= minV;
    const wrOk = lWr.v >= minV || rWr.v >= minV;
    const wrY = (lWr.v >= minV && rWr.v >= minV) ? (lWr.rawY + rWr.rawY) / 2 : (lWr.v >= rWr.v ? lWr.rawY : rWr.rawY);

    if (lHipOk || rHipOk) {
      const hX = lHipOk && rHipOk ? (lHip.x + rHip.x) / 2 : (lHipOk ? lHip.x : rHip.x);
      const hY = lHipOk && rHipOk ? (lHip.rawY + rHip.rawY) / 2 : (lHipOk ? lHip.rawY : rHip.rawY);
      const dy = hY - shY;
      const dx = Math.abs(hX - shX);
      const torsoDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const dyRatio = shW && shW >= 0.04 ? dy / shW : null;

      const horizontal = torsoDeg <= this.cfg.maxTorsoDeg;
      const foreshortenedFront = dyRatio !== null && dyRatio <= this.cfg.maxFrontDyRatio;

      // Steep elevated bar / bench incline push-up (50°-70°): only allowed when
      // legs are straight, body line is rigid plank, and hands are below shoulders.
      // Walking/jumping jacks sit at 83°-90°; squats collapse kneeA < 120° & bodyA < 150°.
      const inclinePlank = Boolean(
        this.cfg.allowIncline &&
        snap &&
        torsoDeg > this.cfg.maxTorsoDeg &&
        torsoDeg <= this.cfg.maxInclineDeg &&
        wrOk && wrY > shY + 0.05 &&
        snap.kneeA !== null && snap.kneeA >= 155 &&
        snap.bodyA !== null && snap.bodyA >= 158
      );

      const ok = horizontal || foreshortenedFront || inclinePlank;
      return { ok, torsoDeg, dyRatio, incline: inclinePlank, reason: ok ? null : 'NOT_IN_PLANK' };
    }

    // Hips off-frame (e.g., close-up selfie walking OR very tight floor shot):
    // In a tight push-up shot, hands/wrists sit below shoulder line.
    if (!wrOk) {
      return { ok: false, torsoDeg: null, dyRatio: null, incline: false, reason: 'NOT_IN_PLANK' };
    }
    const ok = wrY > shY + 0.03;
    return { ok, torsoDeg: null, dyRatio: null, incline: false, reason: ok ? null : 'NOT_IN_PLANK' };
  }

  /**
   * Evaluate a completed rep buffer against empirical biomechanical rules.
   * Returns { ok: true, metrics } or { ok: false, reason, metrics }.
   */
  evaluateRepQuality(buf, durationMs, shDrop) {
    const metrics = {};
    if (!buf || buf.length < 2) return { ok: true, metrics };

    const validSh = buf.filter(s => s.shY !== null);
    if (!validSh.length) return { ok: true, metrics };

    const topSnap = validSh.reduce((a, b) => a.shY <= b.shY ? a : b, validSh[0]);
    const botIdx = validSh.reduce((best, s, i) => s.shY >= validSh[best].shY ? i : best, 0);
    const botSnap = validSh[botIdx];
    const actualDrop = Math.max(shDrop || 0, botSnap.shY - topSnap.shY);

    const anVisMed = percentile(buf.map(s => s.anVis), 0.5) ?? 0;
    const hipVisMed = percentile(buf.map(s => s.hipVis), 0.5) ?? 0;
    const dyRatioMed = percentile(buf.map(s => s.dyRatio).filter(v => v !== null), 0.5);
    const torsoLenMed = percentile(buf.map(s => s.torsoLen).filter(v => v !== null), 0.5);
    const shWMed = percentile(buf.map(s => s.shW).filter(v => v !== null), 0.5);

    const isFrontView = (dyRatioMed !== null && dyRatioMed <= 0.45 && anVisMed < 0.38) || hipVisMed < 0.38;
    const shOverTorso = (shWMed !== null && torsoLenMed !== null && torsoLenMed > 0.04) ? shWMed / torsoLenMed : null;
    const isSideish = !isFrontView && (shOverTorso === null || shOverTorso < 0.65);

    const elbows = buf.map(s => s.elbowA).filter(v => v !== null);
    const elSwing = elbows.length >= 4 ? (percentile(elbows, 0.95) - percentile(elbows, 0.05)) : (elbows.length >= 3 ? Math.max(...elbows) - Math.min(...elbows) : null);
    const knees = buf.map(s => s.kneeA).filter(v => v !== null);
    const kneeMed = percentile(knees, 0.5);
    // Check last 2 lockout frames of the rep (catches knee push-ups that start in plank & finish on knees
    // while ignoring 1-2 frame ankle jitter at the bottom of a strict rep like 02_side_view #1)
    const endKnees = buf.slice(-2).map(s => s.kneeA).filter(v => v !== null);
    const endKneeMed = endKnees.length >= 1 ? percentile(endKnees, 0.5) : null;
    const bodies = buf.map(s => s.bodyA).filter(v => v !== null);
    const bodyP15 = percentile(bodies, 0.15);
    const sags = buf.map(s => s.hipSagRatio).filter(v => v !== null);
    const sagP85 = percentile(sags, 0.85);
    const torsos = buf.filter(s => s.hipVis >= 0.38 && s.torsoDeg !== null).map(s => s.torsoDeg);
    const torsoSwing = torsos.length >= 4 ? (percentile(torsos, 0.90) - percentile(torsos, 0.10)) : (torsos.length >= 3 ? Math.max(...torsos) - Math.min(...torsos) : null);
    const hipFollow = (actualDrop > 0.02 && topSnap.hipY !== null && botSnap.hipY !== null)
      ? (botSnap.hipY - topSnap.hipY) / actualDrop
      : null;
    const dropOverTorso = (torsoLenMed !== null && torsoLenMed > 0.04) ? actualDrop / torsoLenMed : null;
    const dropOverShW = (shWMed !== null && shWMed > 0.04) ? actualDrop / shWMed : null;

    Object.assign(metrics, {
      isFrontView,
      shDrop: Number(actualDrop.toFixed(3)),
      hipFollow: hipFollow !== null ? Number(hipFollow.toFixed(2)) : null,
      kneeMed: kneeMed !== null ? Math.round(kneeMed) : null,
      endKneeMed: endKneeMed !== null ? Math.round(endKneeMed) : null,
      bodyMin: bodyP15 !== null ? Math.round(bodyP15) : null,
      sagMax: sagP85 !== null ? Number(sagP85.toFixed(2)) : null,
      torsoSwing: torsoSwing !== null ? Math.round(torsoSwing) : null,
      elSwing: elSwing !== null ? Math.round(elSwing) : null,
      dropOverTorso: dropOverTorso !== null ? Number(dropOverTorso.toFixed(2)) : null,
      dropOverShW: dropOverShW !== null ? Number(dropOverShW.toFixed(2)) : null,
    });

    // 1. Camera cut / teleport guard (always active, not just strictForm)
    if (actualDrop > this.cfg.maxRawDrop) {
      return { ok: false, reason: 'CUT', metrics };
    }
    if (!isFrontView && hipFollow !== null && hipFollow > this.cfg.maxHipFollow) {
      return { ok: false, reason: 'CUT', metrics };
    }

    if (!this.cfg.strictForm) {
      return { ok: true, metrics };
    }

    // 2. Scale-invariant depth check (prevents close-up bobbing & scapular shrugs)
    if (isFrontView) {
      if (dropOverShW !== null && dropOverShW < this.cfg.minDropOverShW) {
        return { ok: false, reason: 'SHALLOW', metrics };
      }
    } else {
      if (dropOverTorso !== null && dropOverTorso < this.cfg.minDropOverTorso) {
        return { ok: false, reason: 'SHALLOW', metrics };
      }
      if (dropOverShW !== null && dropOverShW < this.cfg.minDropOverShW) {
        return { ok: false, reason: 'SHALLOW', metrics };
      }
    }

    // 3. Elbow bend swing check (kills scapular push-ups / straight-arm shrugs)
    if (durationMs >= 450 && elSwing !== null && elSwing < this.cfg.minElbowSwing) {
      return { ok: false, reason: 'STRAIGHT_ARMS', metrics };
    }

    // 4. Knee push-up gate (side/diagonal/incline with ankles visible)
    if (!isFrontView && knees.length >= 3) {
      if ((kneeMed !== null && kneeMed < this.cfg.minKneeAngle) ||
          (endKneeMed !== null && endKneeMed < this.cfg.minKneeAngle)) {
        return { ok: false, reason: 'KNEES', metrics };
      }
    }

    // 5. Stomach / Cobra / McKenzie press-up gate (hips pinned on floor)
    if (!isFrontView && hipFollow !== null && hipFollow < this.cfg.minHipFollow) {
      return { ok: false, reason: 'HIPS_PINNED', metrics };
    }
    if (!isFrontView && torsoSwing !== null && torsoSwing > this.cfg.maxTorsoSwing) {
      return { ok: false, reason: 'HIPS_PINNED', metrics };
    }

    // 6. Hip sag / cobra arch gate (side profile where perspective distortion is low; p85/p15 ignores 1-frame spikes)
    if (isSideish && this.cfg.checkBodyLine && sagP85 !== null && sagP85 > this.cfg.maxHipSagRatio) {
      return { ok: false, reason: 'HIP_SAG', metrics };
    }
    if (isSideish && this.cfg.checkBodyLine && bodyP15 !== null && bodyP15 < this.cfg.minBodyAngle) {
      return { ok: false, reason: 'HIP_SAG', metrics };
    }

    return { ok: true, metrics };
  }

  extractBodyAngle(landmarks, aspect) {
    const minV = this.cfg.minVisibility;
    const lSh = normPt(landmarks[LM.LEFT_SHOULDER], aspect);
    const lHip = normPt(landmarks[LM.LEFT_HIP], aspect);
    const lAnk = normPt(landmarks[LM.LEFT_ANKLE], aspect);
    const rSh = normPt(landmarks[LM.RIGHT_SHOULDER], aspect);
    const rHip = normPt(landmarks[LM.RIGHT_HIP], aspect);
    const rAnk = normPt(landmarks[LM.RIGHT_ANKLE], aspect);

    const lOk = Math.min(lSh.v, lHip.v, lAnk.v) >= minV;
    const rOk = Math.min(rSh.v, rHip.v, rAnk.v) >= minV;
    if (!lOk && !rOk) return null;

    const useL = lOk && (!rOk || (lSh.v + lHip.v + lAnk.v) >= (rSh.v + rHip.v + rAnk.v));
    const b = useL ? angleDeg(lSh, lHip, lAnk) : angleDeg(rSh, rHip, rAnk);
    return Number.isFinite(b) ? b : null;
  }

  extractSignal(landmarks, aspect = 1) {
    if (!landmarks || landmarks.length < 29) {
      return { valid: false, reason: 'NO_POSE', visibility: 0 };
    }
    const minV = this.cfg.minVisibility;

    if (this.cfg.mode === 'auto') {
      const lSh = normPt(landmarks[LM.LEFT_SHOULDER], aspect);
      const rSh = normPt(landmarks[LM.RIGHT_SHOULDER], aspect);
      const lOk = lSh.v >= minV && lSh.rawY >= 0.02 && lSh.rawY <= 0.98;
      const rOk = rSh.v >= minV && rSh.rawY >= 0.02 && rSh.rawY <= 0.98;
      if (!lOk && !rOk) {
        return { valid: false, reason: 'OUT_OF_FRAME', visibility: Math.max(lSh.v, rSh.v) };
      }

      const shY = lOk && rOk ? (lSh.rawY + rSh.rawY) / 2 : (lOk ? lSh.rawY : rSh.rawY);
      const vis = lOk && rOk ? (lSh.v + rSh.v) / 2 : (lOk ? lSh.v : rSh.v);
      const bodyAngle = this.extractBodyAngle(landmarks, aspect);

      return {
        valid: true,
        raw: shY,
        side: lOk && rOk ? 'SH-Y' : (lOk ? 'L-SH' : 'R-SH'),
        visibility: vis,
        bodyAngle,
        headBob: false,
        activeJoints: [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_ELBOW, LM.RIGHT_ELBOW, LM.LEFT_WRIST, LM.RIGHT_WRIST],
      };
    }

    if (this.cfg.mode === 'side') {
      const lSh = normPt(landmarks[LM.LEFT_SHOULDER], aspect);
      const lEl = normPt(landmarks[LM.LEFT_ELBOW], aspect);
      const lWr = normPt(landmarks[LM.LEFT_WRIST], aspect);
      const rSh = normPt(landmarks[LM.RIGHT_SHOULDER], aspect);
      const rEl = normPt(landmarks[LM.RIGHT_ELBOW], aspect);
      const rWr = normPt(landmarks[LM.RIGHT_WRIST], aspect);

      const lOk = Math.min(lSh.v, lEl.v, lWr.v) >= minV;
      const rOk = Math.min(rSh.v, rEl.v, rWr.v) >= minV;
      if (!lOk && !rOk) {
        return { valid: false, reason: 'OUT_OF_FRAME', visibility: Math.max(Math.min(lSh.v, lEl.v, lWr.v), Math.min(rSh.v, rEl.v, rWr.v)) };
      }

      const lScore = lSh.v + lEl.v + lWr.v;
      const rScore = rSh.v + rEl.v + rWr.v;
      const useL = lOk && (!rOk || lScore >= rScore);
      const elbowAngle = useL ? angleDeg(lSh, lEl, lWr) : angleDeg(rSh, rEl, rWr);
      const bodyAngle = this.extractBodyAngle(landmarks, aspect);

      return {
        valid: Number.isFinite(elbowAngle),
        reason: Number.isFinite(elbowAngle) ? null : 'OUT_OF_FRAME',
        raw: elbowAngle,
        side: useL ? 'L-ARM' : 'R-ARM',
        visibility: useL ? lScore / 3 : rScore / 3,
        bodyAngle,
        headBob: false,
        activeJoints: useL ? [LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST] : [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
      };
    }

    // FLOOR MODE: chest/head proximity scale expansion (phone flat face-up under chest)
    const lSh = normPt(landmarks[LM.LEFT_SHOULDER], aspect);
    const rSh = normPt(landmarks[LM.RIGHT_SHOULDER], aspect);
    const lEar = normPt(landmarks[LM.LEFT_EAR], aspect);
    const rEar = normPt(landmarks[LM.RIGHT_EAR], aspect);
    const lEye = normPt(landmarks[LM.LEFT_EYE], aspect);
    const rEye = normPt(landmarks[LM.RIGHT_EYE], aspect);

    const shOk = Math.min(lSh.v, rSh.v) >= minV;
    const shSpan = shOk ? dist(lSh, rSh) : null;
    const earOk = Math.min(lEar.v, rEar.v) >= minV;
    const eyeOk = Math.min(lEye.v, rEye.v) >= minV;
    const headRaw = (earOk ? dist(lEar, rEar) : null) ?? (eyeOk ? dist(lEye, rEye) * 2.25 : null);
    const headVis = earOk ? Math.min(lEar.v, rEar.v) : eyeOk ? Math.min(lEye.v, rEye.v) : 0;

    if (shSpan === null && headRaw === null) {
      return {
        valid: false,
        reason: 'OUT_OF_FRAME',
        visibility: Math.max(Math.min(lSh.v, rSh.v), headVis),
      };
    }

    if (shSpan !== null && headRaw !== null && headRaw > 0.025) {
      const instRatio = shSpan / headRaw;
      if (instRatio > 1.4 && instRatio < 4.5) {
        this.ratioShToHead = this.ratioShToHead * 0.94 + instRatio * 0.06;
      }
    }

    const headNormalized = headRaw !== null ? headRaw * this.ratioShToHead : null;
    let raw;
    let headBob = false;

    if (shSpan !== null && headNormalized !== null) {
      if (this.cfg.antiBobGuard && this.topRef && this.topRef > 0.08) {
        const shExp = (shSpan - this.topRef) / this.topRef;
        const hdExp = (headNormalized - this.topRef) / this.topRef;
        if (hdExp - shExp > 0.22 && shExp < 0.14) {
          headBob = true;
          raw = shSpan;
        } else {
          raw = 0.72 * shSpan + 0.28 * headNormalized;
        }
      } else {
        raw = 0.72 * shSpan + 0.28 * headNormalized;
      }
    } else if (shSpan !== null) {
      raw = shSpan;
    } else {
      raw = headNormalized;
    }

    return {
      valid: true,
      raw,
      side: shSpan !== null ? (headNormalized !== null ? 'SH+HD' : 'SH') : 'HD',
      visibility: shSpan !== null ? Math.min(lSh.v, rSh.v) : headVis,
      bodyAngle: null,
      headBob,
      activeJoints: shSpan !== null
        ? [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_EAR, LM.RIGHT_EAR]
        : [LM.LEFT_EAR, LM.RIGHT_EAR, LM.LEFT_EYE, LM.RIGHT_EYE, LM.NOSE],
    };
  }

  update(landmarks, nowMs, aspect = 1) {
    const sig = this.extractSignal(landmarks, aspect);
    if (!sig.valid) {
      this.headBobActive = false;
      return {
        valid: false,
        reason: sig.reason,
        visibility: sig.visibility,
        phase: this.phase,
        count: this.count,
        rejectedCount: this.rejectedCount,
        depth: 0,
        raw: null,
        smoothed: this.smoothed,
        bodyAngle: null,
        kneeAngle: null,
        headBob: false,
        formOk: true,
        event: null,
        eventData: null,
        activeJoints: [],
      };
    }

    const snap = this.extractSnapshot(landmarks, aspect);
    let event = null;
    let eventData = null;
    let formOk = true;
    let depth = 0;

    if (this.cfg.checkBodyLine && sig.bodyAngle !== null) {
      formOk = sig.bodyAngle >= this.cfg.minBodyAngle;
    }

    // Posture gate (prevents walking, standing, air squats, jumping jacks from counting)
    // Bypassed only in explicit 'floor' (straight-up under chest) mode where hips & wrists may be occluded.
    const posture = (this.cfg.requirePosture && this.cfg.mode !== 'floor')
      ? this.evaluatePosture(landmarks, aspect, snap)
      : { ok: true, torsoDeg: snap.torsoDeg, dyRatio: snap.dyRatio, incline: false, reason: null };

    if (!posture.ok) {
      this.badPostureStreak++;
      if (this.badPostureStreak >= 2) {
        this.phase = 'IDLE';
        this.peakTop = null;
        this.valleyBot = null;
        this.repStartMs = null;
        this.upStreak = 0;
        this.downStreak = 0;
        this._topSnap = null;
        this._repBuf = [];
      }
      return {
        valid: true,
        reason: 'NOT_IN_PLANK',
        postureOk: false,
        torsoDeg: posture.torsoDeg,
        dyRatio: posture.dyRatio,
        source: sig.side,
        visibility: sig.visibility,
        phase: 'IDLE',
        count: this.count,
        rejectedCount: this.rejectedCount,
        depth: 0,
        raw: sig.raw,
        smoothed: this.smoothed,
        topRef: this.topRef ?? this.peakTop,
        calActive: this.calTop !== null && this.calBottom !== null,
        bodyAngle: sig.bodyAngle,
        kneeAngle: snap.kneeA,
        headBob: false,
        formOk: true,
        event: null,
        eventData: null,
        activeJoints: sig.activeJoints,
      };
    }
    this.badPostureStreak = 0;

    // ------------------------------------------------------------
    // MODE: AUTO (Adaptive vertical shoulder-Y peak-valley tracker)
    // ------------------------------------------------------------
    if (this.cfg.mode === 'auto') {
      const y = sig.raw;
      // Camera cut / teleport guard (>30% frame jump in 1 frame)
      if (this.lastValidY !== null && Math.abs(y - this.lastValidY) > 0.30) {
        this.smoothed = y;
        this.peakTop = y;
        this.valleyBot = y;
        this.phase = 'UP';
        this.repStartMs = null;
        this.lastValidY = y;
        this._topSnap = snap;
        this._repBuf = [snap];
        return {
          valid: true,
          reason: null,
          source: 'CUT',
          visibility: sig.visibility,
          phase: this.phase,
          count: this.count,
          rejectedCount: this.rejectedCount,
          depth: 0,
          raw: y,
          smoothed: y,
          topRef: y,
          calActive: false,
          bodyAngle: sig.bodyAngle,
          kneeAngle: snap.kneeA,
          postureOk: true,
          torsoDeg: posture.torsoDeg,
          dyRatio: posture.dyRatio,
          headBob: false,
          formOk,
          event: null,
          eventData: null,
          activeJoints: sig.activeJoints,
        };
      }

      this.lastValidY = y;
      const a = clamp(this.cfg.smoothingAlpha, 0.15, 0.90);
      this.smoothed = this.smoothed === null ? y : this.smoothed * (1 - a) + y * a;
      const sm = this.smoothed;
      const minDrop = clamp(this.cfg.autoMinDrop, 0.04, 0.30);

      if (this.phase === 'IDLE') {
        this.peakTop = sm;
        this.valleyBot = sm;
        this.phase = 'UP';
        this._topSnap = snap;
        this._repBuf = [snap];
      } else if (this.phase === 'UP') {
        if (sm <= this.peakTop) {
          this.peakTop = sm;
          this._topSnap = snap;
          this._repBuf = [snap];
        } else {
          this._repBuf.push(snap);
          if (this._repBuf.length > 60) this._repBuf.shift();
        }
        const drop = sm - this.peakTop;
        depth = clamp(drop / Math.max(0.08, minDrop * 1.4), 0, 1.25);
        if (drop >= minDrop) {
          this.phase = 'DOWN';
          this.valleyBot = sm;
          this.repStartMs = nowMs;
          this.peakDepth = depth;
          this.minBodyInRep = sig.bodyAngle ?? 180;
          if (!this._repBuf.length && this._topSnap) this._repBuf.push(this._topSnap);
          event = 'bottom';
          eventData = { depth };
        }
      } else if (this.phase === 'DOWN') {
        this._repBuf.push(snap);
        if (this._repBuf.length > 180) this._repBuf.shift();
        if (sm > this.valleyBot) this.valleyBot = sm;
        if (sig.bodyAngle !== null) {
          this.minBodyInRep = Math.min(this.minBodyInRep, sig.bodyAngle);
        }
        const elapsed = this.repStartMs !== null ? nowMs - this.repStartMs : 0;
        if (elapsed > this.cfg.maxRepMs) {
          this.phase = 'UP';
          this.peakTop = sm;
          this.valleyBot = sm;
          this.repStartMs = null;
          this._topSnap = snap;
          this._repBuf = [snap];
        } else {
          const drop = this.valleyBot - this.peakTop;
          const rise = this.valleyBot - sm;
          const needRise = Math.max(minDrop * 0.72, Math.min(drop * 0.52, 0.16));
          depth = clamp((sm - this.peakTop) / Math.max(0.08, drop), 0, 1.25);
          this.peakDepth = Math.max(this.peakDepth, clamp(drop / (minDrop * 1.4), 0, 1.25));

          if (rise >= needRise) {
            const durationMs = Math.round(elapsed);
            const quality = this.evaluateRepQuality(this._repBuf, durationMs, drop);
            const repFormOk = quality.ok;
            this.phase = 'UP';
            this.peakTop = sm;
            this.valleyBot = sm;
            this.repStartMs = null;
            this._topSnap = snap;
            this._repBuf = [snap];

            const out = this.recordRepAttempt(durationMs, this.peakDepth, repFormOk, quality);
            event = out.event;
            eventData = out.eventData;
          }
        }
      }

      this.lastEvent = event ? { type: event, ...eventData } : this.lastEvent;
      return {
        valid: true,
        reason: null,
        source: posture.incline ? 'INCLINE' : sig.side,
        visibility: sig.visibility,
        phase: this.phase,
        count: this.count,
        rejectedCount: this.rejectedCount,
        depth,
        raw: y,
        smoothed: sm,
        topRef: this.peakTop,
        calActive: false,
        bodyAngle: sig.bodyAngle,
        kneeAngle: snap.kneeA,
        postureOk: true,
        torsoDeg: posture.torsoDeg,
        dyRatio: posture.dyRatio,
        headBob: false,
        formOk,
        event,
        eventData,
        activeJoints: sig.activeJoints,
      };
    }

    // ------------------------------------------------------------
    // MODES: FLOOR (scale expansion) & SIDE (elbow angle)
    // ------------------------------------------------------------
    const a = clamp(this.cfg.smoothingAlpha, 0.12, 0.85);
    this.smoothed = this.smoothed === null ? sig.raw : this.smoothed * (1 - a) + sig.raw * a;
    this.headBobActive = Boolean(sig.headBob);

    if (this.calibrationStage) {
      this.calibrationSamples.push(this.smoothed);
    }

    let atTop = false;
    let atBottom = false;

    if (this.cfg.mode === 'side') {
      const topA = this.cfg.sideTopAngle;
      const botA = this.cfg.sideBottomAngle;
      const span = Math.max(15, topA - botA);
      depth = clamp((topA - this.smoothed) / span, 0, 1.25);
      atTop = this.smoothed >= topA;
      atBottom = this.smoothed <= botA;
    } else {
      const hasCal = this.calTop !== null && this.calBottom !== null && this.calBottom > this.calTop * 1.08;
      if (hasCal) {
        depth = clamp((this.smoothed - this.calTop) / (this.calBottom - this.calTop), 0, 1.25);
        atTop = depth <= this.cfg.frontTopDepth;
        atBottom = depth >= this.cfg.frontBottomDepth;
      } else {
        if (this.topRef === null) {
          if (this.smoothed >= 0.08) {
            this.warmupSamples.push(this.smoothed);
            if (this.warmupSamples.length >= 6) {
              const sorted = this.warmupSamples.slice().sort((x, y) => x - y);
              this.topRef = sorted[Math.floor(sorted.length * 0.45)];
            } else {
              this.topRef = this.smoothed;
            }
          } else {
            this.topRef = 0.08;
          }
        } else if (this.phase !== 'DOWN' && this.smoothed >= 0.08) {
          if (this.smoothed < this.topRef) {
            this.topRef = this.topRef * 0.90 + this.smoothed * 0.10;
          } else if (this.smoothed < this.topRef * (1 + this.cfg.frontRangePct * 0.22)) {
            this.topRef = this.topRef * 0.985 + this.smoothed * 0.015;
          }
        }

        const expansion = (this.smoothed - this.topRef) / Math.max(0.08, this.topRef);
        depth = clamp(expansion / Math.max(0.12, this.cfg.frontRangePct), 0, 1.25);
        atTop = depth <= this.cfg.frontTopDepth;
        atBottom = depth >= this.cfg.frontBottomDepth;
      }
    }

    if (this.phase === 'DOWN' && sig.bodyAngle !== null) {
      this.minBodyInRep = Math.min(this.minBodyInRep, sig.bodyAngle);
    }

    const need = Math.max(1, this.cfg.latchFrames);
    if (atTop) {
      this.upStreak++;
      this.downStreak = 0;
    } else if (atBottom) {
      this.downStreak++;
      this.upStreak = 0;
    } else {
      this.upStreak = 0;
      this.downStreak = 0;
    }

    if (this.phase === 'IDLE') {
      if (atTop || depth < 0.45) {
        this.phase = 'UP';
        this.upStreak = 0;
        this._repBuf = [snap];
      }
    } else if (this.phase === 'UP') {
      this._repBuf.push(snap);
      if (this._repBuf.length > 40) this._repBuf.shift();
      if (this.downStreak >= need) {
        this.phase = 'DOWN';
        this.repStartMs = nowMs;
        this.peakDepth = depth;
        this.minBodyInRep = sig.bodyAngle ?? 180;
        this.downStreak = 0;
        event = 'bottom';
        eventData = { depth };
      }
    } else if (this.phase === 'DOWN') {
      this._repBuf.push(snap);
      if (this._repBuf.length > 180) this._repBuf.shift();
      this.peakDepth = Math.max(this.peakDepth, depth);
      const elapsed = this.repStartMs !== null ? nowMs - this.repStartMs : 0;
      if (elapsed > this.cfg.maxRepMs) {
        this.phase = 'UP';
        this.upStreak = 0;
        this.repStartMs = null;
        this._repBuf = [snap];
      } else if (this.upStreak >= need) {
        const durationMs = Math.round(elapsed);
        const quality = this.cfg.mode === 'side'
          ? this.evaluateRepQuality(this._repBuf, durationMs, 0)
          : { ok: true, metrics: {} };
        const repFormOk = quality.ok && (!this.cfg.checkBodyLine || this.cfg.mode !== 'side' || this.minBodyInRep >= this.cfg.minBodyAngle);
        this.phase = 'UP';
        this.upStreak = 0;
        this.repStartMs = null;
        this._repBuf = [snap];
        const out = this.recordRepAttempt(durationMs, this.peakDepth, repFormOk, quality);
        event = out.event;
        eventData = out.eventData;
      }
    }

    this.lastEvent = event ? { type: event, ...eventData } : this.lastEvent;
    return {
      valid: true,
      reason: null,
      source: sig.side,
      visibility: sig.visibility,
      phase: this.phase,
      count: this.count,
      rejectedCount: this.rejectedCount,
      depth,
      raw: sig.raw,
      smoothed: this.smoothed,
      topRef: this.calTop ?? this.topRef,
      calActive: this.calTop !== null && this.calBottom !== null,
      bodyAngle: sig.bodyAngle,
      kneeAngle: snap.kneeA,
      postureOk: true,
      torsoDeg: posture.torsoDeg,
      dyRatio: posture.dyRatio,
      headBob: sig.headBob,
      formOk,
      event,
      eventData,
      activeJoints: sig.activeJoints,
    };
  }

  recordRepAttempt(durationMs, peakDepth, repFormOk, quality = { ok: true, metrics: {} }) {
    if (durationMs < this.cfg.minRepMs) {
      return this.logRejection('TOO_FAST', durationMs, peakDepth, quality.metrics);
    }
    if (!quality.ok) {
      return this.logRejection(quality.reason || 'BAD_FORM', durationMs, peakDepth, quality.metrics);
    }
    if (this.cfg.strictForm && !repFormOk) {
      return this.logRejection('BAD_FORM', durationMs, peakDepth, {
        ...quality.metrics,
        minBodyAngle: Math.round(this.minBodyInRep),
      });
    }
    this.count++;
    const entry = {
      rep: this.count,
      ts: new Date().toISOString(),
      durationMs,
      peakDepthPct: Math.round(clamp(peakDepth, 0, 1.25) * 100),
      formOk: repFormOk,
      mode: this.cfg.mode,
      metrics: quality.metrics,
    };
    this.repLog.push(entry);
    if (this.repLog.length > 60) this.repLog.shift();
    return { event: 'rep', eventData: entry };
  }

  logRejection(reason, durationMs, peakDepth, metrics = {}) {
    this.rejectedCount++;
    this.rejectedByReason[reason] = (this.rejectedByReason[reason] || 0) + 1;
    const entry = {
      rejected: true,
      reason,
      label: REJECT_LABELS[reason] || 'NO REP',
      ts: new Date().toISOString(),
      durationMs,
      peakDepthPct: Math.round(clamp(peakDepth, 0, 1.25) * 100),
      mode: this.cfg.mode,
      metrics,
    };
    this.repLog.push(entry);
    if (this.repLog.length > 60) this.repLog.shift();
    return { event: 'rejected', eventData: entry };
  }
}
