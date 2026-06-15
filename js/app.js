// ── Config ────────────────────────────────────────────────────────────────
const cfg = {
  autoTrigger: false,
  startTime:   '09:00',
  readingMins: 10,
  writingMins: 120,
  noLeaveMins: 15,
  warningMins: 5,
  timeFormat:  '24',
  showSeconds: false,
  fullscreen:  true,
  theme:       'light',
};

// ── Persistent config ──────────────────────────────────────────────────────
const GITHUB_REPO = 'DiamondPie/exam-clock';

function persistCfg() {
  try { localStorage.setItem('examClock_cfg', JSON.stringify(cfg)); } catch (e) {}
}

function loadCfg() {
  try {
    const stored = JSON.parse(localStorage.getItem('examClock_cfg') || 'null');
    if (stored && typeof stored === 'object') Object.assign(cfg, stored);
  } catch (e) {}
}

// ── GitHub last-updated fetch ──────────────────────────────────────────────
const GH_CACHE_KEY = 'examClock_lastUpdated';
const GH_FETCH_KEY = 'examClock_lastFetch';
const GH_TTL_MS    = 60 * 60 * 1000; // 1 hour

function fmtGhDate(iso) {
  if (!iso) return '...';
  return new Date(iso).toLocaleDateString('en-NZ', { year: 'numeric', month: 'short', day: 'numeric' });
}

async function fetchLastUpdated() {
  if (!GITHUB_REPO) return;
  const now = Date.now();
  const lastFetch = parseInt(localStorage.getItem(GH_FETCH_KEY) || '0', 10);
  if (now - lastFetch < GH_TTL_MS) return;
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}`, {
      headers: { Accept: 'application/vnd.github.v3+json' }
    });
    if (!res.ok) return;
    const data = await res.json();
    const pushed = data.pushed_at;
    if (pushed) {
      localStorage.setItem(GH_CACHE_KEY, pushed);
      localStorage.setItem(GH_FETCH_KEY, String(now));
      const el = document.getElementById('lastUpdated');
      if (el) el.textContent = fmtGhDate(pushed);
    }
  } catch (e) {}
}

// ── Idle info ──────────────────────────────────────────────────────────────
const _GH_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 98 96" width="13" height="13" aria-hidden="true" style="vertical-align:-1px;display:inline-block"><path fill="currentColor" d="M48.854 0C21.839 0 0 22 0 49.217c0 21.756 13.993 40.172 33.405 46.69 2.427.49 3.316-1.059 3.316-2.362 0-1.141-.08-5.052-.08-9.127-13.59 2.934-16.42-5.867-16.42-5.867-2.184-5.704-5.42-7.17-5.42-7.17-4.448-3.015.324-3.015.324-3.015 4.934.326 7.523 5.052 7.523 5.052 4.367 7.496 11.404 5.378 14.235 4.074.404-3.178 1.699-5.378 3.074-6.6-10.839-1.141-22.243-5.378-22.243-24.283 0-5.378 1.94-9.778 5.014-13.2-.485-1.222-2.184-6.275.486-13.038 0 0 4.125-1.304 13.426 5.052a46.97 46.97 0 0 1 12.214-1.63c4.125 0 8.33.571 12.213 1.63 9.302-6.356 13.427-5.052 13.427-5.052 2.67 6.763.97 11.816.485 13.038 3.155 3.422 5.015 7.822 5.015 13.2 0 18.905-11.404 23.06-22.324 24.283 1.78 1.548 3.316 4.481 3.316 9.126 0 6.6-.08 11.897-.08 13.526 0 1.304.89 2.853 3.316 2.364 19.412-6.52 33.405-24.935 33.405-46.691C97.707 22 75.788 0 48.854 0z"/></svg>`;

function renderIdleInfo() {
  const container = document.getElementById('idleInfo');
  if (!container) return;
  const cached  = localStorage.getItem(GH_CACHE_KEY);
  const dateStr = fmtGhDate(cached);
  const repoUrl = GITHUB_REPO ? `https://github.com/${GITHUB_REPO}` : '#';
  container.innerHTML =
    `Exam clock by DiamondPie. Last updated at <span id="lastUpdated">${dateStr}</span>.<br>` +
    `The UI is designed after UoA's <a href="https://teachwell.auckland.ac.nz/announcements/november-2024-technology-updates/#exam-clock" target="_blank" rel="noopener">Exam Clock App</a>. ` +
    `Open sourced at <a href="${repoUrl}" target="_blank" rel="noopener">Github ${_GH_ICON}</a>.<br>` +
    `This is NOT UoA's official exam clock app.`;
}

// ── Exam state ────────────────────────────────────────────────────────────
let examRunning   = false;
let examStartedAt = null;
let autoTimer     = null;
let lastPhaseKey  = '';

// ── Pause state ───────────────────────────────────────────────────────────
let isPaused      = false;
let pausedAt      = null;
let totalPausedMs = 0;

// ── Clock init ────────────────────────────────────────────────────────────
(function buildClockFace() {
  const ticks  = document.getElementById('clockTicks');
  const labels = document.getElementById('clockLabels');

  for (let i = 0; i < 60; i++) {
    const ang   = (i / 60) * 2 * Math.PI - Math.PI / 2;
    const isMaj = i % 5 === 0;
    const r1    = isMaj ? 87 : 93;
    const ln    = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    ln.setAttribute('x1', 110 + r1  * Math.cos(ang));
    ln.setAttribute('y1', 110 + r1  * Math.sin(ang));
    ln.setAttribute('x2', 110 + 100 * Math.cos(ang));
    ln.setAttribute('y2', 110 + 100 * Math.sin(ang));
    ln.setAttribute('stroke-width', isMaj ? '2.5' : '1');
    ln.setAttribute('stroke-linecap', 'round');
    ln.setAttribute('class', isMaj ? 'tick-major' : 'tick-minor');
    ticks.appendChild(ln);
  }

  for (let h = 1; h <= 12; h++) {
    const ang = (h / 12) * 2 * Math.PI - Math.PI / 2;
    const tx  = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    tx.setAttribute('x', 110 + 74 * Math.cos(ang));
    tx.setAttribute('y', 110 + 74 * Math.sin(ang));
    tx.setAttribute('text-anchor', 'middle');
    tx.setAttribute('dominant-baseline', 'central');
    tx.setAttribute('font-size', '16');
    tx.setAttribute('font-family', 'system-ui,sans-serif');
    tx.setAttribute('font-weight', '500');
    tx.textContent = h;
    labels.appendChild(tx);
  }
})();

function rotateClock() {
  const now = new Date();
  const h   = now.getHours() % 12;
  const m   = now.getMinutes();
  const s   = now.getSeconds();
  const ms  = now.getMilliseconds();
  const ss  = s + ms / 1000;
  const rot = (id, deg) => document.getElementById(id)
                                   .setAttribute('transform', `rotate(${deg},110,110)`);
  rot('secondHand', (ss / 60) * 360);
  rot('minuteHand', ((m + ss / 60) / 60) * 360);
  rot('hourHand',   ((h + (m + ss / 60) / 60) / 12) * 360);
}

// ── Formatting ────────────────────────────────────────────────────────────
const pad = n => String(n).padStart(2, '0');

function fmtDur(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function fmtRelTime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}:${pad(m)}`;
}

function setPhaseTimer(sec) {
  const el = document.getElementById('phaseTimer');
  el.textContent = fmtDur(sec);
  el.style.minWidth = Math.ceil(sec) >= 3600 ? '6.5ch' : '5ch';
}

// ── Elapsed time (accounts for pauses) ───────────────────────────────────
function getElapsedSec() {
  if (!examStartedAt) return 0;
  const currentPausedMs = isPaused && pausedAt ? Date.now() - pausedAt : 0;
  return (Date.now() - examStartedAt.getTime() - totalPausedMs - currentPausedMs) / 1000;
}

// ── Progress helpers ──────────────────────────────────────────────────────
function setProgress(pct, instant) {
  const fill = document.getElementById('progressFill');
  if (instant) {
    fill.style.transition = 'none';
    fill.getBoundingClientRect();
  }
  fill.style.width = Math.min(100, Math.max(0, pct)) + '%';
  if (instant) requestAnimationFrame(() => { fill.style.transition = 'width 0.1s ease-in-out'; });
}

function clearProgress() {
  setProgress(0, true);
  document.getElementById('progressTicks').innerHTML = '';
}

// ── Progress tick marks ───────────────────────────────────────────────────
function buildProgressTicks(totalSec, threeOnly = false) {
  const container = document.getElementById('progressTicks');
  container.innerHTML = '';

  const ticks = threeOnly
    ? [
        { sec: 0,            type: 'end', topLabel: 'Start'  },
        { sec: totalSec / 2, type: 'mid', topLabel: ''       },
        { sec: totalSec,     type: 'end', topLabel: 'Finish' },
      ]
    : [
        { sec: 0,                type: 'end',   topLabel: 'Start'  },
        { sec: totalSec / 6,     type: 'minor', topLabel: ''       },
        { sec: totalSec / 3,     type: 'minor', topLabel: ''       },
        { sec: totalSec / 2,     type: 'mid',   topLabel: ''       },
        { sec: totalSec * 2 / 3, type: 'minor', topLabel: ''       },
        { sec: totalSec * 5 / 6, type: 'minor', topLabel: ''       },
        { sec: totalSec,         type: 'end',   topLabel: 'Finish' },
      ];

  ticks.forEach(({ sec, type, topLabel }, idx) => {
    const isFirst = idx === 0;
    const isLast  = idx === ticks.length - 1;
    const pct     = (sec / totalSec) * 100;
    const isMid   = type === 'mid';

    const item = document.createElement('div');
    item.className = 'tick-item' + (isFirst ? ' tick-first' : isLast ? ' tick-last' : '');
    item.style.left = pct + '%';

    const top = document.createElement('div');
    top.className = 'tick-label-top';
    top.textContent = topLabel;

    const time = document.createElement('div');
    time.className = 'tick-label-time' + (isMid ? ' tick-time-bold' : '');
    time.textContent = fmtRelTime(Math.round(sec));

    const line = document.createElement('div');
    line.className = 'tick-line tick-line-' + type;

    item.appendChild(top);
    item.appendChild(time);
    item.appendChild(line);
    container.appendChild(item);
  });
}

// ── Theme ─────────────────────────────────────────────────────────────────
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
}

// ── Top-right button visibility ───────────────────────────────────────────
function setExamControls(visible) {
  const pause = document.getElementById('pauseBtn');
  const reset = document.getElementById('resetBtn');
  pause.style.display = visible ? '' : 'none';
  reset.style.display = visible ? '' : 'none';
  pause.disabled = !visible;
  reset.disabled = !visible;
}

// ── Config modal ──────────────────────────────────────────────────────────
function openConfig() {
  const set = (id, v) => { document.getElementById(id)[
    typeof v === 'boolean' ? 'checked' : 'value'] = v; };
  set('cfgAutoTrigger', cfg.autoTrigger);
  set('cfgStartTime',   cfg.startTime);
  set('cfgReadingMins', cfg.readingMins);
  set('cfgWritingMins', cfg.writingMins);
  set('cfgNoLeaveMins', cfg.noLeaveMins);
  set('cfgWarningMins', cfg.warningMins);
  set('cfgTimeFormat',  cfg.timeFormat);
  set('cfgShowSeconds', cfg.showSeconds);
  set('cfgFullscreen',  cfg.fullscreen);
  set('cfgTheme',       cfg.theme);
  document.getElementById('configModal').classList.add('open');
}

function closeConfig() {
  document.getElementById('configModal').classList.remove('open');
}

function onOverlayClick(e) {
  if (e.target === document.getElementById('configModal')) closeConfig();
}

function saveConfig() {
  const num  = (id, def = 0) => Math.max(0, parseInt(document.getElementById(id).value) || def);
  const bool = id => document.getElementById(id).checked;
  cfg.autoTrigger = bool('cfgAutoTrigger');
  cfg.startTime   = document.getElementById('cfgStartTime').value || '09:00';
  cfg.readingMins = num('cfgReadingMins');
  cfg.writingMins = Math.max(1, num('cfgWritingMins', 120));
  cfg.noLeaveMins = num('cfgNoLeaveMins');
  cfg.warningMins = num('cfgWarningMins');
  cfg.timeFormat  = document.getElementById('cfgTimeFormat').value;
  cfg.showSeconds = bool('cfgShowSeconds');
  cfg.fullscreen  = bool('cfgFullscreen');
  cfg.theme       = document.getElementById('cfgTheme').value;
  applyTheme(cfg.theme);
  persistCfg();
  closeConfig();
  scheduleAutoTrigger();
  if (!examRunning) {
    showIdle();
    tick();
    if (cfg.autoTrigger && cfg.fullscreen && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }
}

// ── Auto trigger ──────────────────────────────────────────────────────────
function scheduleAutoTrigger() {
  if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
  if (!cfg.autoTrigger || examRunning) return;
  const now = new Date();
  const [H, M] = (cfg.startTime || '09:00').split(':').map(Number);
  const t = new Date(now);
  t.setHours(H, M, 0, 0);
  if (t <= now) t.setDate(t.getDate() + 1);
  autoTimer = setTimeout(() => { if (!examRunning) startExam(); }, t - now);
}

// ── Exam control ──────────────────────────────────────────────────────────
function handleStart() {
  if (!examRunning) startExam(); else endExam();
}

function handlePause() {
  if (!examRunning) return;
  if (isPaused) {
    totalPausedMs += Date.now() - pausedAt;
    pausedAt = null;
    isPaused = false;
    document.getElementById('pauseBtn').textContent = 'Pause';
  } else {
    pausedAt = Date.now();
    isPaused = true;
    document.getElementById('pauseBtn').textContent = 'Resume';
  }
}

function handleReset() {
  endExam();
}

function showIdle() {
  document.getElementById('progressSection').style.display = 'none';
  document.getElementById('phaseTimer').style.display = 'none';
  document.getElementById('phaseText').innerHTML =
    '<img src="logo.webp" alt="Exam Clock" style="height:20vh;width:auto;vertical-align:middle;">';
  document.getElementById('phaseLabel').classList.remove('warning');
  document.getElementById('leaveLabel').textContent =
    'Click Config to adjust settings, then Start Exam to begin.';
  document.getElementById('leaveLabel').classList.remove('restricted');
  document.getElementById('headerPhase').textContent = '';
  document.getElementById('buttonRow').style.display = '';
  document.getElementById('idleInfo').style.display = '';
  renderIdleInfo();
  setExamControls(false);
}

function startExam() {
  if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
  examRunning   = true;
  examStartedAt = new Date();
  lastPhaseKey  = '';
  isPaused      = false;
  pausedAt      = null;
  totalPausedMs = 0;
  document.getElementById('progressSection').style.display = '';
  document.getElementById('phaseTimer').style.display = '';
  document.getElementById('phaseText').textContent = '';
  document.getElementById('leaveLabel').textContent = '';
  document.getElementById('leaveLabel').classList.remove('restricted');
  document.getElementById('startBtn').textContent = 'Finish Exam';
  document.getElementById('buttonRow').style.display = 'none';
  document.getElementById('idleInfo').style.display = 'none';
  document.body.classList.add('exam-running');
  setExamControls(true);
  if (cfg.fullscreen && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  tick();
}

function endExam() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  examRunning   = false;
  examStartedAt = null;
  lastPhaseKey  = '';
  isPaused      = false;
  pausedAt      = null;
  totalPausedMs = 0;
  document.getElementById('startBtn').textContent = 'Start Exam';
  document.getElementById('pauseBtn').textContent = 'Pause';
  document.body.classList.remove('exam-running');
  clearProgress();
  showIdle();
  scheduleAutoTrigger();
}

// ── Main tick ─────────────────────────────────────────────────────────────
function tick() {
  const now = new Date();

  if (!examRunning) {
    if (cfg.autoTrigger && autoTimer) {
      const [H, M] = (cfg.startTime || '09:00').split(':').map(Number);
      const t = new Date(now);
      t.setHours(H, M, 0, 0);
      if (t <= now) t.setDate(t.getDate() + 1);
      const diff = Math.ceil((t - now) / 1000);
      document.getElementById('leaveLabel').textContent = `... will start in ${fmtDur(diff)}`;
    }
    return;
  }

  const elS    = getElapsedSec();
  const readS  = cfg.readingMins * 60;
  const writeS = cfg.writingMins * 60;
  const totalS = readS + writeS;

  if (elS >= totalS) { endExam(); return; }

  const inWriting = elS >= readS;
  const phaseKey  = inWriting ? 'w' : 'r';
  const newPhase  = phaseKey !== lastPhaseKey;
  lastPhaseKey    = phaseKey;

  if (!inWriting) {
    // ── Reading ──────────────────────────────────────────────────────────
    const pct = (elS / readS) * 100;
    const rem = readS - elS;

    if (newPhase) {
      buildProgressTicks(readS, true);
      document.getElementById('headerPhase').textContent = 'Reading Time';
    }
    setProgress(pct, newPhase);

    const pl = document.getElementById('phaseLabel');
    document.getElementById('phaseText').textContent = 'Reading Time Remaining: ';
    setPhaseTimer(rem);
    pl.classList.remove('warning');
    document.getElementById('leaveLabel').textContent =
      'Students may not leave the classroom during reading time.';
    document.getElementById('leaveLabel').classList.add('restricted');

  } else {
    // ── Writing ──────────────────────────────────────────────────────────
    const wEl  = elS - readS;
    const wRem = writeS - wEl;
    const pct  = (wEl / writeS) * 100;

    if (newPhase) {
      buildProgressTicks(writeS);
      document.getElementById('headerPhase').textContent = 'Writing Time';
    }
    setProgress(pct, newPhase);

    const noLk      = cfg.noLeaveMins * 60;
    const warnS     = cfg.warningMins  * 60;
    const firstLock = wEl  < noLk;
    const lastLock  = wRem <= noLk && noLk > 0;
    const canLeave  = !firstLock && !lastLock;

    const pl = document.getElementById('phaseLabel');
    document.getElementById('phaseText').textContent = 'Writing Time Remaining: ';
    setPhaseTimer(wRem);
    pl.classList.toggle('warning', warnS > 0 && wRem <= warnS);

    const leaveEl = document.getElementById('leaveLabel');
    if (canLeave) {
      leaveEl.textContent = 'Students may hand in their assignment paper and leave the exam room.';
      leaveEl.classList.remove('restricted');
    } else {
      leaveEl.textContent = firstLock
        ? `You may NOT leave the room at this time. Please remain seated and raise your hand if you need to use the restroom.`
        : `You may NOT leave the room at this time. Please remain seated and raise your hand if you need to use the restroom.`;
      leaveEl.classList.add('restricted');
    }
  }
}

// ── Bootstrap ─────────────────────────────────────────────────────────────
loadCfg();
applyTheme(cfg.theme);

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeConfig(); });

let _clockSec = -1;
function clockFrame() {
  const sec = Math.floor(Date.now() / 1000);
  if (sec !== _clockSec) {
    _clockSec = sec;
    rotateClock();
  }
  requestAnimationFrame(clockFrame);
}
requestAnimationFrame(clockFrame);

setInterval(tick, 100);

showIdle();
scheduleAutoTrigger();
fetchLastUpdated();
