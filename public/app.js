(() => {
  'use strict';

  // Challenge definition: Day 4 falls on December 22, 2026 => Day 1 = December 19, 2026.
  const START_YEAR = 2026;
  const START_MONTH = 11; // 0-indexed: 11 = December
  const START_DAY = 19;
  const TOTAL_DAYS = 365;
  const YEAR_GOAL = (TOTAL_DAYS * (TOTAL_DAYS + 1)) / 2; // 66,795
  const START_UTC = Date.UTC(START_YEAR, START_MONTH, START_DAY);
  const DAY_MS = 86_400_000;
  const STORAGE_KEY = 'plusone_pushups_v1';
  const RING_CIRCUMFERENCE = 2 * Math.PI * 96; // 603.185789...

  const MILESTONES = [
    { day: 100, label: '100/day' },
    { day: 141, label: '10k total' },
    { day: 200, label: '200/day' },
    { day: 258, label: '33k · ½' },
    { day: 300, label: '300/day' },
    { day: 365, label: '66,795' },
  ];

  // Formatting helpers
  const fmtInt = new Intl.NumberFormat('en-US');
  const fmtDateShort = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const fmtDateFull = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const fmtDateTiny = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const fmtMonth = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    timeZone: 'UTC',
  });

  function localDayUTC(date = new Date()) {
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function dateForDay(dayNum) {
    return new Date(START_UTC + (dayNum - 1) * DAY_MS);
  }

  function rawTodayDayNumber(now = new Date()) {
    return Math.floor((localDayUTC(now) - START_UTC) / DAY_MS) + 1;
  }

  function activeDayNumber(now = new Date()) {
    const raw = rawTodayDayNumber(now);
    return Math.max(1, Math.min(TOTAL_DAYS, raw));
  }

  function cumulative(dayNum) {
    if (dayNum <= 0) return 0;
    return (dayNum * (dayNum + 1)) / 2;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function padDay(n) {
    return n < 100 ? String(n).padStart(2, '0') : String(n);
  }

  // Persistence (safe fallback if storage disabled)
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { doneTodayMap: {}, skippedDays: {}, muted: false };
      const parsed = JSON.parse(raw);
      return {
        doneTodayMap: parsed && typeof parsed.doneTodayMap === 'object' && parsed.doneTodayMap ? parsed.doneTodayMap : {},
        skippedDays: parsed && typeof parsed.skippedDays === 'object' && parsed.skippedDays ? parsed.skippedDays : {},
        muted: Boolean(parsed && parsed.muted),
      };
    } catch {
      return { doneTodayMap: {}, skippedDays: {}, muted: false };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota/privacy-mode errors gracefully
    }
  }

  const state = loadState();
  let todayRaw = rawTodayDayNumber();
  let todayDay = activeDayNumber();
  let selectedDay = todayDay;
  let hoveredCurveDay = todayDay;
  let displayedGrandTotal = null;
  let countAnimId = null;
  let toastTimer = null;
  let audioCtx = null;

  // DOM refs
  const el = {
    todayDateLabel: document.getElementById('todayDateLabel'),
    midnightCountdown: document.getElementById('midnightCountdown'),
    soundToggle: document.getElementById('soundToggle'),
    soundIconOn: document.getElementById('soundIconOn'),
    soundIconOff: document.getElementById('soundIconOff'),
    shareBtn: document.getElementById('shareBtn'),

    heroCard: document.getElementById('heroCard'),
    dayLabel: document.getElementById('dayLabel'),
    streakValue: document.getElementById('streakValue'),
    dialProgress: document.getElementById('dialProgress'),
    dialPulse: document.getElementById('dialPulse'),
    heroKicker: document.getElementById('heroKicker'),
    todayTarget: document.getElementById('todayTarget'),
    todayUnit: document.getElementById('todayUnit'),
    completeBtn: document.getElementById('completeBtn'),
    ctaLabel: document.getElementById('ctaLabel'),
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

    matrixSummary: document.getElementById('matrixSummary'),
    monthRow: document.getElementById('monthRow'),
    matrixGrid: document.getElementById('matrixGrid'),
    matrixScroll: document.getElementById('matrixScroll'),

    inspDay: document.getElementById('inspDay'),
    inspDate: document.getElementById('inspDate'),
    inspReps: document.getElementById('inspReps'),
    inspCum: document.getElementById('inspCum'),
    inspToggle: document.getElementById('inspToggle'),

    curveSvg: document.getElementById('curveSvg'),
    curveDayLabel: document.getElementById('curveDayLabel'),
    curveValueLabel: document.getElementById('curveValueLabel'),
    milestoneRow: document.getElementById('milestoneRow'),

    missedCountLabel: document.getElementById('missedCountLabel'),
    resetBtn: document.getElementById('resetBtn'),
    toast: document.getElementById('toast'),
  };

  // Day completion model:
  // Past days (1 .. todayRaw - 1) default to completed unless explicitly skipped by user.
  // Today (todayRaw) starts pending until user taps "Mark done" (stored in doneTodayMap).
  function isDayDone(dayNum) {
    if (dayNum < 1 || dayNum > TOTAL_DAYS) return false;
    if (dayNum > todayRaw) return false;
    if (dayNum === todayRaw) return Boolean(state.doneTodayMap[dayNum]);
    return !state.skippedDays[dayNum];
  }

  function computeMetrics() {
    let pastReps = 0;
    let pastDoneCount = 0;
    let missedPastCount = 0;
    const pastEnd = Math.min(TOTAL_DAYS, todayRaw - 1);

    for (let d = 1; d <= pastEnd; d++) {
      if (!state.skippedDays[d]) {
        pastReps += d;
        pastDoneCount++;
      } else {
        missedPastCount++;
      }
    }

    const challengeEnded = todayRaw > TOTAL_DAYS;
    const challengeNotStarted = todayRaw < 1;
    const todayDone = !challengeEnded && !challengeNotStarted && Boolean(state.doneTodayMap[todayDay]);
    const totalReps = pastReps + (todayDone ? todayDay : 0);
    const totalDoneDays = pastDoneCount + (todayDone ? 1 : 0);

    // Current consecutive streak counting back from today (if done) or yesterday
    let streak = 0;
    let cursor = challengeEnded ? TOTAL_DAYS : todayDone ? todayDay : todayDay - 1;
    while (cursor >= 1 && isDayDone(cursor)) {
      streak++;
      cursor--;
    }

    return {
      pastEnd,
      pastReps,
      pastDoneCount,
      missedPastCount,
      todayDone,
      totalReps,
      totalDoneDays,
      streak,
      challengeEnded,
      challengeNotStarted,
    };
  }

  // Subtle Web Audio tactile synth (zero external assets)
  function playTone(kind) {
    if (state.muted) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      if (kind === 'done') {
        // Warm ascending fifth chime (C5 -> G5)
        [
          { freq: 523.25, t: 0, dur: 0.24, gain: 0.085 },
          { freq: 783.99, t: 0.075, dur: 0.34, gain: 0.075 },
        ].forEach(({ freq, t, dur, gain }) => {
          const osc = audioCtx.createOscillator();
          const g = audioCtx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + t);
          g.gain.setValueAtTime(0.0001, now + t);
          g.gain.exponentialRampToValueAtTime(gain, now + t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, now + t + dur);
          osc.connect(g);
          g.connect(audioCtx.destination);
          osc.start(now + t);
          osc.stop(now + t + dur + 0.02);
        });
      } else if (kind === 'undo') {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.11);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.055, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.14);
      } else if (kind === 'tick') {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(620, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.022, now + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.04);
      }
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove('is-visible');
    }, 1800);
  }

  function animateGrandTotal(target) {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (displayedGrandTotal === null || prefersReduced || displayedGrandTotal === target) {
      displayedGrandTotal = target;
      el.grandTotal.textContent = fmtInt.format(target);
      return;
    }

    cancelAnimationFrame(countAnimId);
    const startVal = displayedGrandTotal;
    const diff = target - startVal;
    const duration = Math.min(480, Math.max(240, Math.abs(diff) * 14));
    const t0 = performance.now();

    function step(now) {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const current = Math.round(startVal + diff * eased);
      displayedGrandTotal = current;
      el.grandTotal.textContent = fmtInt.format(current);
      if (p < 1) {
        countAnimId = requestAnimationFrame(step);
      } else {
        displayedGrandTotal = target;
      }
    }

    countAnimId = requestAnimationFrame(step);
  }

  function formatYearPct(reps) {
    const pct = (reps / YEAR_GOAL) * 100;
    if (pct === 0) return '0%';
    if (pct < 0.1) return `${pct.toFixed(3)}%`;
    if (pct < 1) return `${pct.toFixed(2)}%`;
    return `${pct.toFixed(1)}%`;
  }

  function triggerCelebration() {
    el.dialPulse.classList.remove('is-pulsing');
    void el.dialPulse.getBoundingClientRect();
    el.dialPulse.classList.add('is-pulsing');

    el.todayTarget.classList.remove('is-popping');
    void el.todayTarget.getBoundingClientRect();
    el.todayTarget.classList.add('is-popping');

    if (navigator.vibrate) {
      try {
        navigator.vibrate(22);
      } catch {
        // Ignore unsupported vibration calls
      }
    }
  }

  // Toggle today's completion
  function toggleToday() {
    if (todayRaw < 1 || todayRaw > TOTAL_DAYS) return;
    const next = !state.doneTodayMap[todayDay];
    if (next) {
      state.doneTodayMap[todayDay] = true;
      delete state.skippedDays[todayDay];
      playTone('done');
      window.plusOneHaptic?.('done');
      triggerCelebration();
    } else {
      delete state.doneTodayMap[todayDay];
      playTone('undo');
      window.plusOneHaptic?.('undo');
    }
    saveState();
    render();
  }

  // Toggle any past day (1 .. todayRaw)
  function toggleDay(dayNum) {
    if (dayNum < 1 || dayNum > TOTAL_DAYS || dayNum > todayRaw) return;
    if (dayNum === todayRaw) {
      toggleToday();
      return;
    }
    if (state.skippedDays[dayNum]) {
      delete state.skippedDays[dayNum];
      playTone('tick');
      window.plusOneHaptic?.('tick');
    } else {
      state.skippedDays[dayNum] = true;
      playTone('undo');
      window.plusOneHaptic?.('undo');
    }
    saveState();
    render();
  }

  // Build 365-day calendar grid once (aligned to Sun..Sat rows)
  const dayCells = new Map();
  const startDow = new Date(START_UTC).getUTCDay(); // Sat = 6 for 2026-12-19

  function buildMatrix() {
    const frag = document.createDocumentFragment();
    const monthFrag = document.createDocumentFragment();

    // Leading spacers to align Day 1 to its weekday row
    for (let i = 0; i < startDow; i++) {
      const spacer = document.createElement('span');
      spacer.className = 'day-spacer';
      spacer.setAttribute('aria-hidden', 'true');
      frag.appendChild(spacer);
    }

    const totalCols = Math.ceil((startDow + TOTAL_DAYS) / 7);
    const monthStarts = new Map();

    for (let d = 1; d <= TOTAL_DAYS; d++) {
      const dt = dateForDay(d);
      const col = Math.floor((startDow + (d - 1)) / 7);
      if (d === 1 || dt.getUTCDate() === 1) {
        if (!monthStarts.has(col)) {
          monthStarts.set(col, fmtMonth.format(dt).toUpperCase());
        }
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-cell';
      btn.setAttribute('role', 'gridcell');
      btn.dataset.day = String(d);
      const label = `Day ${d}, ${fmtDateShort.format(dt)}: ${d} push-ups`;
      btn.setAttribute('aria-label', label);
      btn.title = `${label} · ${fmtInt.format(cumulative(d))} total`;

      btn.addEventListener('click', () => {
        selectedDay = d;
        hoveredCurveDay = d;
        renderInspector();
        updateMatrixSelection();
        updateCurveHover(d);
      });

      btn.addEventListener('pointerenter', () => {
        selectedDay = d;
        renderInspector();
      });

      dayCells.set(d, btn);
      frag.appendChild(btn);
    }

    el.monthRow.style.gridTemplateColumns = `repeat(${totalCols}, minmax(11px, 1fr))`;
    el.matrixGrid.style.gridTemplateColumns = `repeat(${totalCols}, minmax(11px, 1fr))`;

    for (let c = 0; c < totalCols; c++) {
      const m = document.createElement('span');
      m.className = 'month-label';
      m.textContent = monthStarts.get(c) || '';
      monthFrag.appendChild(m);
    }

    el.monthRow.innerHTML = '';
    el.matrixGrid.innerHTML = '';
    el.monthRow.appendChild(monthFrag);
    el.matrixGrid.appendChild(frag);
  }

  function updateMatrixStatuses() {
    for (let d = 1; d <= TOTAL_DAYS; d++) {
      const cell = dayCells.get(d);
      if (!cell) continue;
      if (d === todayRaw) {
        cell.dataset.status = state.doneTodayMap[d] ? 'today-done' : 'today';
      } else if (d < todayRaw) {
        cell.dataset.status = state.skippedDays[d] ? 'missed' : 'done-past';
      } else {
        cell.dataset.status = 'future';
      }
      cell.dataset.selected = d === selectedDay && d !== todayRaw ? 'true' : 'false';
    }
  }

  function updateMatrixSelection() {
    for (const [d, cell] of dayCells.entries()) {
      cell.dataset.selected = d === selectedDay && d !== todayRaw ? 'true' : 'false';
    }
  }

  const CHECK_ICON_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

  function renderInspector() {
    const d = Math.max(1, Math.min(TOTAL_DAYS, selectedDay));
    const dt = dateForDay(d);
    const done = isDayDone(d);
    el.inspDay.textContent = `DAY ${padDay(d)}`;
    el.inspDate.textContent = fmtDateFull.format(dt);
    el.inspReps.textContent = fmtInt.format(d);
    el.inspCum.textContent = fmtInt.format(cumulative(d));

    if (d > todayRaw) {
      const away = d - todayRaw;
      el.inspToggle.disabled = true;
      el.inspToggle.dataset.active = 'false';
      el.inspToggle.textContent = away === 1 ? 'Tomorrow' : `In ${away} days`;
    } else {
      el.inspToggle.disabled = false;
      el.inspToggle.dataset.active = done ? 'true' : 'false';
      el.inspToggle.innerHTML = done
        ? `${CHECK_ICON_SVG}<span>Completed</span>`
        : d === todayRaw
          ? 'Mark done'
          : 'Mark completed';
    }
  }

  // Genuine Cumulative Quadratic Curve (SVG)
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const CURVE = {
    w: 760,
    h: 210,
    padL: 46,
    padR: 18,
    padT: 18,
    padB: 28,
  };
  const plotW = CURVE.w - CURVE.padL - CURVE.padR;
  const plotH = CURVE.h - CURVE.padT - CURVE.padB;

  function curveX(dayNum) {
    return CURVE.padL + ((dayNum - 1) / (TOTAL_DAYS - 1)) * plotW;
  }

  function curveY(val) {
    return CURVE.padT + plotH - (val / YEAR_GOAL) * plotH;
  }

  let curveRefs = null;

  function svgEl(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    return node;
  }

  function buildCurve() {
    el.curveSvg.innerHTML = '';

    // Gradients
    const defs = svgEl('defs');
    const gFuture = svgEl('linearGradient', { id: 'areaFutureGrad', x1: '0', y1: '0', x2: '0', y2: '1' });
    gFuture.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#141413', 'stop-opacity': '0.075' }));
    gFuture.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#141413', 'stop-opacity': '0.005' }));

    const gDone = svgEl('linearGradient', { id: 'areaDoneGrad', x1: '0', y1: '0', x2: '0', y2: '1' });
    gDone.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#0B6E4F', 'stop-opacity': '0.2' }));
    gDone.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#0B6E4F', 'stop-opacity': '0.01' }));

    defs.appendChild(gFuture);
    defs.appendChild(gDone);
    el.curveSvg.appendChild(defs);

    // Y gridlines + authentic ticks
    [0, 20000, 40000, 66795].forEach((val) => {
      const y = curveY(val);
      el.curveSvg.appendChild(svgEl('line', {
        x1: CURVE.padL,
        y1: y,
        x2: CURVE.w - CURVE.padR,
        y2: y,
        class: 'curve-grid-line',
      }));
      const txt = svgEl('text', {
        x: CURVE.padL - 9,
        y: y + 3.5,
        'text-anchor': 'end',
        class: 'curve-axis-label',
      });
      txt.textContent = val === 0 ? '0' : val === 66795 ? '66.8k' : `${val / 1000}k`;
      el.curveSvg.appendChild(txt);
    });

    // X axis labels
    [1, 90, 180, 270, 365].forEach((d) => {
      const x = curveX(d);
      const txt = svgEl('text', {
        x,
        y: CURVE.h - 6,
        'text-anchor': d === 1 ? 'start' : d === 365 ? 'end' : 'middle',
        class: 'curve-axis-label',
      });
      txt.textContent = `D${d}`;
      el.curveSvg.appendChild(txt);
    });

    // Full year path
    const pts = [];
    for (let d = 1; d <= TOTAL_DAYS; d += 2) {
      pts.push([curveX(d), curveY(cumulative(d))]);
    }
    if (TOTAL_DAYS % 2 === 0) pts.push([curveX(TOTAL_DAYS), curveY(YEAR_GOAL)]);
    else pts[pts.length - 1] = [curveX(TOTAL_DAYS), curveY(YEAR_GOAL)];

    const lineD = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const baseY = curveY(0).toFixed(1);
    const areaD = `${lineD} L${curveX(TOTAL_DAYS).toFixed(1)},${baseY} L${curveX(1).toFixed(1)},${baseY} Z`;

    el.curveSvg.appendChild(svgEl('path', { d: areaD, class: 'curve-area-future' }));
    el.curveSvg.appendChild(svgEl('path', { d: lineD, class: 'curve-line-future' }));

    // Active progress path (updated dynamically)
    const doneArea = svgEl('path', { class: 'curve-area-done' });
    const doneLine = svgEl('path', { class: 'curve-line-done' });
    const guide = svgEl('line', { class: 'curve-guide', y1: CURVE.padT, y2: curveY(0) });
    const dot = svgEl('circle', { r: 5.5, class: 'curve-dot' });

    el.curveSvg.appendChild(doneArea);
    el.curveSvg.appendChild(doneLine);
    el.curveSvg.appendChild(guide);
    el.curveSvg.appendChild(dot);

    curveRefs = { doneArea, doneLine, guide, dot };

    // Scrubbing interaction
    function handlePointer(evt) {
      const rect = el.curveSvg.getBoundingClientRect();
      if (!rect.width) return;
      const svgX = ((evt.clientX - rect.left) / rect.width) * CURVE.w;
      const norm = Math.max(0, Math.min(1, (svgX - CURVE.padL) / plotW));
      const d = Math.max(1, Math.min(TOTAL_DAYS, Math.round(norm * (TOTAL_DAYS - 1)) + 1));
      hoveredCurveDay = d;
      selectedDay = d;
      updateCurveHover(d);
      renderInspector();
      updateMatrixSelection();
    }

    el.curveSvg.addEventListener('pointermove', handlePointer);
    el.curveSvg.addEventListener('pointerdown', handlePointer);
    el.curveSvg.addEventListener('pointerleave', () => {
      hoveredCurveDay = todayDay;
      updateCurveHover(todayDay);
    });

    // Milestones strip
    const mFrag = document.createDocumentFragment();
    MILESTONES.forEach((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'milestone-btn';
      b.dataset.day = String(m.day);
      b.innerHTML = `<strong>D${m.day}</strong><span>${m.label}</span>`;
      b.addEventListener('click', () => {
        selectedDay = m.day;
        hoveredCurveDay = m.day;
        renderInspector();
        updateMatrixSelection();
        updateCurveHover(m.day);
        const cell = dayCells.get(m.day);
        if (cell && el.matrixScroll.scrollWidth > el.matrixScroll.clientWidth) {
          cell.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
      });
      mFrag.appendChild(b);
    });
    el.milestoneRow.innerHTML = '';
    el.milestoneRow.appendChild(mFrag);
  }

  function updateCurveProgress(todayDone) {
    if (!curveRefs) return;
    const endD = Math.max(1, Math.min(TOTAL_DAYS, todayRaw > TOTAL_DAYS ? TOTAL_DAYS : todayDone ? todayDay : Math.max(1, todayDay - 1)));
    const pts = [];
    for (let d = 1; d <= endD; d++) {
      pts.push([curveX(d), curveY(cumulative(d))]);
    }
    const baseY = curveY(0).toFixed(1);
    const lineD = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${curveX(endD).toFixed(1)},${baseY} L${curveX(1).toFixed(1)},${baseY} Z`;

    curveRefs.doneLine.setAttribute('d', lineD);
    curveRefs.doneArea.setAttribute('d', areaD);

    el.milestoneRow.querySelectorAll('.milestone-btn').forEach((btn) => {
      const d = Number(btn.dataset.day);
      const reached = todayRaw > d || (todayRaw === d && todayDone);
      btn.classList.toggle('is-reached', reached);
    });

    updateCurveHover(hoveredCurveDay);
  }

  function updateCurveHover(dayNum) {
    if (!curveRefs) return;
    const d = Math.max(1, Math.min(TOTAL_DAYS, dayNum));
    const val = cumulative(d);
    const x = curveX(d);
    const y = curveY(val);
    curveRefs.guide.setAttribute('x1', x.toFixed(1));
    curveRefs.guide.setAttribute('x2', x.toFixed(1));
    curveRefs.dot.setAttribute('cx', x.toFixed(1));
    curveRefs.dot.setAttribute('cy', y.toFixed(1));
    curveRefs.dot.classList.toggle('is-done', isDayDone(d));

    const dt = fmtDateTiny.format(dateForDay(d));
    el.curveDayLabel.textContent = `Day ${d} · ${dt}`;
    el.curveValueLabel.textContent = fmtInt.format(val);
  }

  // Midnight rollover countdown
  function updateCountdown() {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    const diff = Math.max(0, nextMidnight.getTime() - now.getTime());
    const hrs = Math.floor(diff / 3_600_000);
    const mins = Math.floor((diff % 3_600_000) / 60_000);
    const secs = Math.floor((diff % 60_000) / 1000);
    el.midnightCountdown.textContent = `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)}`;

    // Automatic rollover across midnight
    const freshRaw = rawTodayDayNumber(now);
    if (freshRaw !== todayRaw) {
      todayRaw = freshRaw;
      todayDay = activeDayNumber(now);
      selectedDay = todayDay;
      hoveredCurveDay = todayDay;
      displayedGrandTotal = null;
      render();
    }
  }

  function renderSoundToggle() {
    el.soundToggle.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
    el.soundIconOn.classList.toggle('is-hidden', state.muted);
    el.soundIconOff.classList.toggle('is-hidden', !state.muted);
  }

  function render() {
    const now = new Date();
    el.todayDateLabel.textContent = fmtDateShort.format(new Date(localDayUTC(now))).toUpperCase();

    const m = computeMetrics();
    const isDone = m.todayDone;

    el.heroCard.dataset.state = (isDone || m.challengeEnded) ? 'done' : 'pending';
    el.totalCard.dataset.state = (isDone || m.challengeEnded) ? 'done' : 'pending';

    el.dayLabel.textContent = `DAY ${padDay(todayDay)}`;
    el.streakValue.textContent = fmtInt.format(m.streak);

    if (m.challengeNotStarted) {
      const waitDays = 1 - todayRaw;
      el.heroKicker.textContent = 'STARTS IN';
      el.todayTarget.textContent = fmtInt.format(waitDays);
      el.todayUnit.textContent = waitDays === 1 ? 'DAY' : 'DAYS';
      el.completeBtn.disabled = true;
      el.completeBtn.setAttribute('aria-pressed', 'false');
      el.ctaLabel.textContent = 'Dec 19, 2026';
      el.tomorrowPreview.textContent = 'Day 1 · 1';
      el.afterTodayHint.textContent = 'Year · 66,795';
      el.dialProgress.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
    } else if (m.challengeEnded) {
      el.heroKicker.textContent = 'COMPLETE';
      el.todayTarget.textContent = '365';
      el.todayUnit.textContent = 'DAYS DONE';
      el.completeBtn.disabled = true;
      el.completeBtn.setAttribute('aria-pressed', 'true');
      el.ctaLabel.textContent = 'Challenge complete';
      el.tomorrowPreview.textContent = `${fmtInt.format(m.totalReps)} total`;
      el.afterTodayHint.textContent = `Day ${todayRaw}`;
      el.dialProgress.style.strokeDashoffset = '0';
    } else {
      el.heroKicker.textContent = isDone ? 'DONE TODAY' : 'TODAY';
      el.todayTarget.textContent = fmtInt.format(todayDay);
      el.todayUnit.textContent = todayDay === 1 ? 'PUSH-UP' : 'PUSH-UPS';
      el.completeBtn.disabled = false;
      el.completeBtn.setAttribute('aria-pressed', isDone ? 'true' : 'false');
      el.ctaLabel.textContent = isDone ? 'Done' : `Mark ${fmtInt.format(todayDay)} done`;

      const tomorrow = todayDay < TOTAL_DAYS ? `Tomorrow · ${fmtInt.format(todayDay + 1)}` : 'Final day';
      el.tomorrowPreview.textContent = tomorrow;
      el.afterTodayHint.textContent = isDone
        ? `Day ${todayDay} logged`
        : `After today · ${fmtInt.format(m.pastReps + todayDay)}`;

      // Ring reflects today's target progress when done, or subtle day progress sliver when pending
      const ringPct = isDone ? 1 : Math.max(0.035, todayDay / TOTAL_DAYS);
      el.dialProgress.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ringPct));
    }

    // Past days metric
    if (m.pastEnd <= 0) {
      el.pastRangeLabel.textContent = 'D0';
    } else if (m.pastEnd === 1) {
      el.pastRangeLabel.textContent = 'D1';
    } else {
      el.pastRangeLabel.textContent = `D1–D${m.pastEnd}`;
    }
    el.pastTotal.textContent = fmtInt.format(m.pastReps);
    el.pastBarFill.style.width = `${Math.min(100, Math.max(m.pastReps > 0 ? 1.5 : 0, (m.pastReps / YEAR_GOAL) * 100))}%`;
    if (m.pastEnd <= 0) {
      el.pastFormulaLabel.textContent = '0';
      el.pastAvgLabel.textContent = 'Day 1';
    } else {
      const doneList = [];
      for (let d = 1; d <= m.pastEnd; d++) {
        if (!state.skippedDays[d]) doneList.push(d);
      }
      el.pastFormulaLabel.textContent = doneList.length === 0
        ? '0'
        : doneList.length <= 4
          ? doneList.join(' + ')
          : `${doneList.length} days`;
      const avg = doneList.length > 0 ? m.pastReps / doneList.length : 0;
      el.pastAvgLabel.textContent = `Avg ${Number.isInteger(avg) ? avg : avg.toFixed(1)}/d`;
    }

    // Grand total metric (animated smoothly on toggle)
    animateGrandTotal(m.totalReps);
    if (m.challengeEnded) {
      el.totalDelta.textContent = `${m.totalDoneDays}/365`;
    } else if (isDone) {
      el.totalDelta.textContent = `D1–D${todayDay}`;
    } else if (m.challengeNotStarted) {
      el.totalDelta.textContent = 'Soon';
    } else {
      el.totalDelta.textContent = `+${fmtInt.format(todayDay)} → ${fmtInt.format(m.pastReps + todayDay)}`;
    }
    el.totalBarFill.style.width = `${Math.min(100, Math.max(m.totalReps > 0 ? 1.5 : 0, (m.totalReps / YEAR_GOAL) * 100))}%`;
    el.yearPctLabel.textContent = formatYearPct(m.totalReps);

    // Day % & Left
    const daysDonePct = ((todayDay / TOTAL_DAYS) * 100).toFixed(1);
    el.dayPctValue.textContent = m.challengeNotStarted ? '0%' : `${daysDonePct}%`;
    el.daysLeftValue.textContent = m.challengeNotStarted
      ? String(TOTAL_DAYS)
      : String(Math.max(0, TOTAL_DAYS - todayDay));

    // Matrix summary
    const daysLeftMatrix = TOTAL_DAYS - m.totalDoneDays;
    el.matrixSummary.textContent = `${m.totalDoneDays} done · ${daysLeftMatrix} left`;

    // Footer missed / reset affordance (only shown when user has edited local overrides)
    const hasCustom = Object.keys(state.skippedDays).length > 0 || Object.keys(state.doneTodayMap).length > 0;
    if (m.missedPastCount > 0) {
      el.missedCountLabel.textContent = `${m.missedPastCount} missed`;
      el.missedCountLabel.classList.remove('is-hidden');
    } else {
      el.missedCountLabel.classList.add('is-hidden');
    }
    el.resetBtn.classList.toggle('is-hidden', !hasCustom);

    updateMatrixStatuses();
    renderInspector();
    updateCurveProgress(isDone);
    renderSoundToggle();
  }

  // Event bindings
  el.completeBtn.addEventListener('click', toggleToday);
  el.inspToggle.addEventListener('click', () => toggleDay(selectedDay));

  el.soundToggle.addEventListener('click', () => {
    state.muted = !state.muted;
    saveState();
    renderSoundToggle();
    if (!state.muted) playTone('tick');
    showToast(state.muted ? 'Sound off' : 'Sound on');
  });

  el.shareBtn.addEventListener('click', async () => {
    const url = window.plusOneShareUrl || window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link copied');
    } catch {
      const inp = document.createElement('input');
      inp.value = url;
      document.body.appendChild(inp);
      inp.select();
      try {
        document.execCommand('copy');
        showToast('Link copied');
      } catch {
        showToast(url);
      }
      inp.remove();
    }
  });

  el.resetBtn.addEventListener('click', () => {
    state.doneTodayMap = {};
    state.skippedDays = {};
    saveState();
    playTone('undo');
    render();
    showToast('Reset');
  });

  document.addEventListener('keydown', (evt) => {
    const tag = evt.target && evt.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
    if (evt.code === 'Space') {
      evt.preventDefault();
      toggleToday();
    } else if (evt.key.toLowerCase() === 's' && !evt.metaKey && !evt.ctrlKey) {
      el.soundToggle.click();
    } else if (evt.key === 'Escape') {
      selectedDay = todayDay;
      hoveredCurveDay = todayDay;
      renderInspector();
      updateMatrixSelection();
      updateCurveHover(todayDay);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) updateCountdown();
  });

  // Boot
  buildMatrix();
  buildCurve();
  render();
  updateCountdown();
  setInterval(updateCountdown, 1000);
})();
