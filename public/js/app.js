import { YoloPersonDetector } from './detector.js';
import { sound } from './sound.js';
import { sampleCalibrationSignature, sampleCenterPatchColor, rgbToCss, formatMatchReason } from './multizone.js';
import { CompassTracker, headingToCardinal } from './compass.js';
import { matchTargetPlayer } from '/shared/color-math.js';
import { rankPlayers } from '/shared/leaderboard.js';
import { validateScanCandidate } from '/shared/scan-validator.js';
import { buildRoomInviteUrl, parseRoomCodeFromUrl, normalizeRoomCode } from '/shared/invite-link.js';
import { ControlsEditor } from './controls-editor.js';
import { WEAPON_IDS, getWeapon, getKillStreakBanner } from '/shared/weapons.js';
import { P2PRoomTransport } from './p2p-room.js';

// ---------- DOM Elements ----------
const videoEl = document.getElementById('camera');
const canvas = document.getElementById('fxCanvas');
const ctx = canvas.getContext('2d', { alpha: true });
const damageFlash = document.getElementById('damageFlash');
const blasterRig = document.getElementById('blasterRig');
const crosshair = document.getElementById('crosshair');
const hitMarker = document.getElementById('hitMarker');
const lockLabel = document.getElementById('lockLabel');
const killFeed = document.getElementById('killFeed');

const hud = document.getElementById('hud');
const lobbyOverlay = document.getElementById('lobbyOverlay');
const respawnOverlay = document.getElementById('respawnOverlay');
const respawnTitle = document.getElementById('respawnTitle');
const respawnMsg = document.getElementById('respawnMsg');
const respawnActionBtn = document.getElementById('respawnActionBtn');
const statusText = document.getElementById('statusText');

const playerNameInput = document.getElementById('playerName');
const inputSizeSelect = document.getElementById('inputSizeSelect');
const detectModeSelect = document.getElementById('detectModeSelect');
const serverUrlInput = document.getElementById('serverUrlInput');
const summaryVal = document.querySelector('.summary-val');
const roomCodeInput = document.getElementById('roomCodeInput');

const droneModeBtn = document.getElementById('droneModeBtn');
const createRoomBtn = document.getElementById('createRoomBtn');
const joinRoomBtn = document.getElementById('joinRoomBtn');
const soloAiBtn = document.getElementById('soloAiBtn');
const scanOutfitBtn = document.getElementById('scanOutfitBtn');
const scanBtnLabel = document.getElementById('scanBtnLabel');
const scanStatusHint = document.getElementById('scanStatusHint');
const outfitStepCard = document.getElementById('outfitStepCard');
const outfitReqBadge = document.getElementById('outfitReqBadge');
const nameInputWrap = document.querySelector('.name-input-wrap');
const swatchHead = document.getElementById('swatchHead');
const swatchShirt = document.getElementById('swatchShirt');
const swatchPants = document.getElementById('swatchPants');
const calibOverlay = document.getElementById('calibOverlay');
const calibStatus = document.getElementById('calibStatus');
const calibFrame = document.getElementById('calibFrame');
const calibConfirmCard = document.getElementById('calibConfirmCard');
const calibLiveControls = document.getElementById('calibLiveControls');
const prevHead = document.getElementById('prevHead');
const prevShirt = document.getElementById('prevShirt');
const prevPants = document.getElementById('prevPants');
const prevPantsLabel = document.getElementById('prevPantsLabel');
const calibScanPantsBtn = document.getElementById('calibScanPantsBtn');
const calibRescanBtn = document.getElementById('calibRescanBtn');
const calibConfirmBtn = document.getElementById('calibConfirmBtn');
const calibCaptureBtn = document.getElementById('calibCaptureBtn');
const calibCancelBtn = document.getElementById('calibCancelBtn');
const calibFlipBtn = document.getElementById('calibFlipBtn');
const pvpRoster = document.getElementById('pvpRoster');

const playerLabel = document.getElementById('playerLabel');
const hpText = document.getElementById('hpText');
const hpSegmentsEl = document.getElementById('hpSegments');
const roomPill = document.getElementById('roomPill');
const scorePill = document.getElementById('scorePill');
const compassPill = document.getElementById('compassPill');
const perfPill = document.getElementById('perfPill');
const ammoNum = document.getElementById('ammoNum');
const ammoMaxSlash = document.getElementById('ammoMaxSlash');
const weaponCycleBtn = document.getElementById('weaponCycleBtn');
const ammoPipsEl = document.getElementById('ammoPips');
const hitDirArc = document.getElementById('hitDirArc');
const reloadRing = document.getElementById('reloadRing');
const reloadRingProg = document.getElementById('reloadRingProg');
const streakBanner = document.getElementById('streakBanner');
const weaponChips = Array.from(document.querySelectorAll('.weap-chip'));

const fireBtn = document.getElementById('fireBtn');
const fireLeftBtn = document.getElementById('fireLeftBtn');
const reloadBtn = document.getElementById('reloadBtn');
const scopeBtn = document.getElementById('scopeBtn');
const scopeBtnLabel = document.getElementById('scopeBtnLabel');
const scopeVignette = document.getElementById('scopeVignette');
const fireModeBtn = document.getElementById('fireModeBtn');
const fireModeText = document.getElementById('fireModeText');
const medkitBtn = document.getElementById('medkitBtn');
const medkitCount = document.getElementById('medkitCount');
const healProgress = document.getElementById('healProgress');
const healBarFill = document.getElementById('healBarFill');
const healText = document.getElementById('healText');
const compassTapeWrap = document.getElementById('compassTapeWrap');
const compassTape = document.getElementById('compassTape');
const openControlsBtn = document.getElementById('openControlsBtn');
const lbControlsBtn = document.getElementById('lbControlsBtn');
const leaderboardBtn = document.getElementById('leaderboardBtn');
const leaderboardOverlay = document.getElementById('leaderboardOverlay');
const lbRoomTitle = document.getElementById('lbRoomTitle');
const lbRows = document.getElementById('lbRows');
const lbCloseBtn = document.getElementById('lbCloseBtn');
const lbResumeBtn = document.getElementById('lbResumeBtn');
const lbResetBtn = document.getElementById('lbResetBtn');
const lbShareBtn = document.getElementById('lbShareBtn');
const inviteBanner = document.getElementById('inviteBanner');
const inviteTitle = document.getElementById('inviteTitle');
const inviteMeta = document.getElementById('inviteMeta');
const inviteJoinBtn = document.getElementById('inviteJoinBtn');
const inviteDismissBtn = document.getElementById('inviteDismissBtn');
const flipCamBtn = document.getElementById('flipCamBtn');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const timerPill = document.getElementById('timerPill');
const lbRescanBtn = document.getElementById('lbRescanBtn');
const lbTeamBtn = document.getElementById('lbTeamBtn');
const victoryOverlay = document.getElementById('victoryOverlay');
const victoryHeadline = document.getElementById('victoryHeadline');
const victorySub = document.getElementById('victorySub');
const victoryRematchBtn = document.getElementById('victoryRematchBtn');
const victoryLobbyBtn = document.getElementById('victoryLobbyBtn');
const pvpMatchModeSelect = document.getElementById('pvpMatchMode');
const pvpWinKillsSelect = document.getElementById('pvpWinKills');
const mainStartBtn = document.getElementById('mainStartBtn');
const mainStartLabel = document.getElementById('mainStartLabel');
const mainStartSub = document.getElementById('mainStartSub');
const pvpRulesRow = document.getElementById('pvpRulesRow');
const lobbyModeTabs = Array.from(document.querySelectorAll('.gl-mode-tab'));
const lobbySettingsBtn = document.getElementById('lobbySettingsBtn');
const lobbySettingsPanel = document.getElementById('lobbySettingsPanel');
const lobbySettingsClose = document.getElementById('lobbySettingsClose');
const avatarTop = document.getElementById('avatarTop');
const avatarMid = document.getElementById('avatarMid');
const avatarBot = document.getElementById('avatarBot');
const charHeadCrown = document.getElementById('charHeadCrown');
const charShirtBody = document.getElementById('charShirtBody');
const charArmL = document.getElementById('charArmL');
const charArmR = document.getElementById('charArmR');
const charPantsL = document.getElementById('charPantsL');
const charPantsR = document.getElementById('charPantsR');
const charCallsignTag = document.getElementById('charCallsignTag');
const boxesBtn = document.getElementById('boxesBtn');
const muteBtn = document.getElementById('muteBtn');
const soundOnIcon = document.getElementById('soundOnIcon');
const soundOffIcon = document.getElementById('soundOffIcon');
const exitBtn = document.getElementById('exitBtn');

// ---------- Build Segmented HP & Ammo Pips Once ----------
const hpSegNodes = [];
for (let i = 0; i < 10; i++) {
  const seg = document.createElement('div');
  seg.className = 'hp-seg on';
  hpSegmentsEl.appendChild(seg);
  hpSegNodes.push(seg);
}

const ammoPipNodes = [];
for (let i = 0; i < 12; i++) {
  const pip = document.createElement('div');
  pip.className = 'ammo-pip on';
  ammoPipsEl.appendChild(pip);
  ammoPipNodes.push(pip);
}

// ---------- Tiny Optical-Flow Camera Motion Fallback (0.15ms CPU, works even with NO gyroscope!) ----------
const FLOW_W = 24;
const FLOW_H = 18;
const flowCanvas = document.createElement('canvas');
flowCanvas.width = FLOW_W;
flowCanvas.height = FLOW_H;
const flowCtx = flowCanvas.getContext('2d', { willReadFrequently: true });
let prevGray = null;
let flowFrameSkip = 0;

function sampleOpticalFlow(video) {
  if (!video || video.videoWidth === 0) return null;
  flowFrameSkip = (flowFrameSkip + 1) & 1;
  if (flowFrameSkip !== 0) return null;

  flowCtx.drawImage(video, 0, 0, FLOW_W, FLOW_H);
  const data = flowCtx.getImageData(0, 0, FLOW_W, FLOW_H).data;
  const gray = new Uint8Array(FLOW_W * FLOW_H);
  for (let i = 0; i < gray.length; i++) {
    const j = i * 4;
    gray[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  }

  if (!prevGray) {
    prevGray = gray;
    return null;
  }

  // Fast block-matching SAD on center patch to estimate camera pan (dx, dy)
  const margin = 4;
  let bestDx = 0;
  let bestDy = 0;
  let bestSad = Infinity;
  let zeroSad = 0;

  for (let dy = -margin; dy <= margin; dy++) {
    for (let dx = -margin; dx <= margin; dx++) {
      let sad = 0;
      for (let y = margin; y < FLOW_H - margin; y++) {
        const rowA = y * FLOW_W;
        const rowB = (y + dy) * FLOW_W;
        for (let x = margin; x < FLOW_W - margin; x++) {
          sad += Math.abs(prevGray[rowA + x] - gray[rowB + x + dx]);
        }
      }
      if (dx === 0 && dy === 0) zeroSad = sad;
      if (sad < bestSad) {
        bestSad = sad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  prevGray = gray;
  // Require meaningful improvement over zero shift to reject static camera noise
  if (bestSad > zeroSad * 0.92) return { dYaw: 0, dPitch: 0 };
  // If scene shifted left (bestDx < 0), camera panned RIGHT (+dYaw)
  return {
    dYaw: -bestDx * 2.5,
    dPitch: bestDy * 2.5,
  };
}

// ---------- Build PUBG Horizontal Compass Tape Once ----------
const TAPE_STEP_DEG = 15;
const TAPE_CELL_PX = 34;
if (compassTape) {
  const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -180; d <= 540; d += TAPE_STEP_DEG) {
    const norm = ((d % 360) + 360) % 360;
    const span = document.createElement('span');
    span.className = `compass-mark${labels[norm] ? ' cardinal' : ''}`;
    span.textContent = labels[norm] || String(norm);
    compassTape.appendChild(span);
  }
}

function updateCompassTape(deg) {
  if (!compassTape || typeof deg !== 'number' || Number.isNaN(deg)) return;
  const norm = ((deg % 360) + 360) % 360;
  // Index of 0 deg is 12 (-180..0 in steps of 15)
  const indexFloat = (norm + 180) / TAPE_STEP_DEG;
  const offsetPx = -(indexFloat * TAPE_CELL_PX + TAPE_CELL_PX * 0.5);
  compassTape.style.transform = `translate3d(${offsetPx.toFixed(1)}px, 0, 0)`;
}

// ---------- App State ----------
const detector = new YoloPersonDetector({ inputSize: 256, confThreshold: 0.35 });
const controlsEditor = new ControlsEditor();
const compass = new CompassTracker({
  emitIntervalMs: 200,
  onHeading: (headingDeg) => {
    if (compassPill) {
      compassPill.textContent = headingToCardinal(headingDeg);
    }
    updateCompassTape(headingDeg);
    if (state.inGame && state.mode === 'pvp' && state.ws && state.ws.readyState === 1) {
      state.ws.send(JSON.stringify({ type: 'heading_update', headingDeg }));
    }
  },
});

const state = {
  inGame: false,
  mode: 'drones', // 'drones' (60 FPS no-AI) | 'pvp' (YOLO11n) | 'ai_lab' (YOLO11n solo)
  detectMode: 'live',
  facingMode: 'environment',
  showBoxes: true,
  stream: null,

  // Player
  playerId: null,
  playerName: 'Striker',
  weaponId: 'rifle',
  hp: 100,
  maxHp: 100,
  medkits: 1,
  healing: false,
  healStartMs: 0,
  alive: true,
  kills: 0,
  streak: 0,
  wave: 1,
  waveKills: 0,
  ammo: 24,
  maxAmmo: 24,
  reloading: false,
  reloadStartMs: 0,
  reloadDurationMs: 900,
  fireMode: 'AUTO', // 'AUTO' | 'BURST' | 'SINGLE'
  scoped: false,

  // Multiplayer
  ws: null,
  roomCode: null,
  sessionToken: null,
  matchMode: 'ffa',
  winKills: 10,
  remainingSec: 180,
  roomStarted: false,
  teamScores: null,
  myTeam: null,
  matchEnded: false,
  roomPlayers: [],
  mySignature: null,
  pendingPvpAction: null, // { type: 'create' } | { type: 'join', code }
  inRoomRescan: false,
  reconnectTimer: null,

  // Detection & VFX
  lastBoxes: [],
  lockedTarget: null,
  bolts: [],
  shockwaves: [],
  particles: [],
  popups: [],
  recoil: 0,
  swayT: 0,
  hitMarkerTimer: 0,
  lastFireMs: 0,
  firingHeld: false,
  fireInterval: null,

  // FPS meter
  fpsFrames: 0,
  fpsLastMs: performance.now(),
  fpsDisplay: 60,

  // Gimbal-Free 3D Camera Pose (Gyro Rate Integration + Step Walk + Optical Flow Fallback)
  drones: [],
  pose: {
    yaw: 0,          // degrees, increases turning RIGHT
    pitch: 0,        // degrees, increases tilting UP
    x: 0,            // world X (meters)
    z: 0,            // world Z (meters)
    hasGyroRate: false,
    lastMotionMs: 0,
    lastStepMs: 0,
    prevAccelMag: 9.8,
    bound: false,
  },
};

// ---------- Canvas Resize (Cap DPR at 1 for ultra-smooth mobile 60 FPS) ----------
let viewW = window.innerWidth;
let viewH = window.innerHeight;
function resizeCanvas() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = viewW;
  canvas.height = viewH;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// ---------- Helpers ----------
function setStatus(msg) {
  statusText.textContent = msg;
}

function wrapDeg180(deg) {
  return ((deg + 180) % 360 + 360) % 360 - 180;
}

function pushFeed(text, kind = '', badgeText = '') {
  const el = document.createElement('div');
  el.className = `feed-item ${kind}`;
  el.textContent = text;
  if (badgeText) {
    const tag = document.createElement('span');
    tag.className = 'feed-method';
    tag.textContent = badgeText;
    el.appendChild(tag);
  }
  killFeed.prepend(el);
  while (killFeed.children.length > 3) {
    killFeed.lastChild.remove();
  }
  setTimeout(() => el.remove(), 3200);
}

function flashHitMarker(isCrit = false) {
  hitMarker.classList.toggle('crit', isCrit);
  hitMarker.classList.add('show');
  clearTimeout(state.hitMarkerTimer);
  state.hitMarkerTimer = setTimeout(() => hitMarker.classList.remove('show'), 130);
}

function updateHud() {
  playerLabel.textContent = state.playerName.toUpperCase();
  hpText.textContent = String(state.hp);

  const filledSegs = Math.ceil((state.hp / state.maxHp) * 10);
  const isLow = state.hp <= 35;
  for (let i = 0; i < 10; i++) {
    const on = i < filledSegs;
    hpSegNodes[i].classList.toggle('on', on);
    hpSegNodes[i].classList.toggle('low', on && isLow);
  }

  ammoNum.textContent = state.reloading ? '--' : String(state.ammo).padStart(2, '0');
  if (ammoMaxSlash) ammoMaxSlash.textContent = `/ ${state.maxAmmo}`;
  const weap = getWeapon(state.weaponId);
  if (weaponCycleBtn) weaponCycleBtn.textContent = weap.id === 'rifle' ? 'M4' : weap.id === 'sniper' ? 'AWM' : 'S12';
  const filledPips = Math.ceil((state.ammo / Math.max(1, state.maxAmmo)) * 12);
  for (let i = 0; i < 12; i++) {
    ammoPipNodes[i].classList.toggle('on', !state.reloading && i < filledPips);
  }
  damageFlash.classList.toggle('low-hp', state.inGame && state.alive && state.hp > 0 && state.hp <= 30);
  if (medkitCount) medkitCount.textContent = String(state.medkits);
  medkitBtn?.classList.toggle('empty', state.medkits <= 0);
  if (fireModeText) fireModeText.textContent = state.fireMode;

  scorePill.innerHTML = `<strong>${state.kills}</strong> KILLS`;

  if (state.mode === 'pvp' && state.roomCode) {
    roomPill.textContent = `ROOM ${state.roomCode} • ${state.roomPlayers.length}P`;
    updateTimerDisplay();
    renderPvpRoster();
    if (!leaderboardOverlay.classList.contains('hidden')) {
      renderLeaderboard();
    }
  } else if (state.mode === 'drones') {
    roomPill.textContent = `WAVE ${state.wave} • AR`;
    timerPill?.classList.add('hidden');
    pvpRoster.classList.add('hidden');
  } else {
    roomPill.textContent = 'AI TARGET LAB';
    timerPill?.classList.add('hidden');
    pvpRoster.classList.add('hidden');
  }
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function updateTimerDisplay() {
  if (!timerPill || state.mode !== 'pvp' || !state.inGame) {
    timerPill?.classList.add('hidden');
    return;
  }
  timerPill.classList.remove('hidden');
  if (!state.roomStarted) {
    timerPill.textContent = 'WAITING FOR PLAYERS • SHARE LINK';
    timerPill.classList.remove('urgent');
    return;
  }
  const clock = formatClock(state.remainingSec);
  if (state.matchMode === 'teams' && state.teamScores) {
    timerPill.textContent = `RED ${state.teamScores.red} • ${clock} • ${state.teamScores.blue} BLUE`;
  } else {
    timerPill.textContent = `${clock} • FIRST TO ${state.winKills}`;
  }
  timerPill.classList.toggle('urgent', state.remainingSec <= 20);
}

// Local 1-second timer tick between server syncs (paused during pre-match staging)
setInterval(() => {
  if (state.inGame && state.mode === 'pvp' && state.roomStarted && !state.matchEnded && state.remainingSec > 0) {
    state.remainingSec -= 1;
    updateTimerDisplay();
  }
}, 1000);

function renderPvpRoster() {
  const enemies = state.roomPlayers.filter((p) => p.id !== state.playerId);
  if (!state.inGame || state.mode !== 'pvp' || enemies.length === 0) {
    pvpRoster.classList.add('hidden');
    return;
  }
  pvpRoster.classList.remove('hidden');
  pvpRoster.innerHTML = '';
  for (const e of enemies) {
    const row = document.createElement('div');
    row.className = `roster-row${e.alive ? '' : ' dead'}`;

    const swatches = document.createElement('div');
    swatches.className = 'roster-swatches';
    const sig = e.signature || (e.shirtRgb ? { shirt: e.shirtRgb } : null);
    for (const key of ['head', 'shirt', 'pants']) {
      const i = document.createElement('i');
      i.style.background = rgbToCss(sig?.[key]);
      swatches.appendChild(i);
    }

    const nameSpan = document.createElement('span');
    nameSpan.textContent = e.name.toUpperCase();

    const hpSpan = document.createElement('span');
    hpSpan.className = `roster-hp${e.hp <= 35 ? ' low' : ''}`;
    hpSpan.textContent = e.connected === false ? 'OFF' : `${e.hp}`;

    if (e.team) {
      const td = document.createElement('i');
      td.className = `team-dot ${e.team}`;
      row.append(td, swatches, nameSpan, hpSpan);
    } else {
      row.append(swatches, nameSpan, hpSpan);
    }
    pvpRoster.appendChild(row);
  }
}

function renderLeaderboard() {
  lbRoomTitle.textContent = state.roomCode ? `ROOM ${state.roomCode} (${state.roomPlayers.length}P)` : 'ROOM LEADERBOARD';
  const ranked = rankPlayers(state.roomPlayers);
  lbRows.innerHTML = '';

  for (const p of ranked) {
    const isMe = p.id === state.playerId;
    const row = document.createElement('div');
    row.className = `lb-row${isMe ? ' me' : ''}`;

    const rankEl = document.createElement('span');
    rankEl.className = `lb-rank${p.rank <= 3 ? ` r${p.rank}` : ''}`;
    rankEl.textContent = String(p.rank);

    const playerEl = document.createElement('div');
    playerEl.className = 'lb-player';

    const swatches = document.createElement('div');
    swatches.className = 'roster-swatches';
    const sig = p.signature || (p.shirtRgb ? { shirt: p.shirtRgb } : null);
    for (const key of ['head', 'shirt', 'pants']) {
      const dot = document.createElement('i');
      dot.style.background = rgbToCss(sig?.[key]);
      swatches.appendChild(dot);
    }

    const nameEl = document.createElement('span');
    nameEl.className = 'lb-player-name';
    nameEl.textContent = p.name.toUpperCase();
    if (p.team) {
      const td = document.createElement('i');
      td.className = `team-dot ${p.team}`;
      playerEl.append(td, swatches, nameEl);
    } else {
      playerEl.append(swatches, nameEl);
    }

    if (isMe) {
      const youTag = document.createElement('span');
      youTag.className = 'lb-you';
      youTag.textContent = 'YOU';
      playerEl.appendChild(youTag);
    }

    const kEl = document.createElement('span');
    kEl.textContent = String(p.kills);
    const dEl = document.createElement('span');
    dEl.textContent = String(p.deaths);
    const hsEl = document.createElement('span');
    hsEl.className = 'lb-hs';
    hsEl.textContent = String(p.headshots);
    const ptsEl = document.createElement('span');
    ptsEl.className = 'lb-pts';
    ptsEl.textContent = String(p.score);

    row.append(rankEl, playerEl, kEl, dEl, hsEl, ptsEl);
    lbRows.appendChild(row);
  }
}

function openLeaderboard() {
  if (!state.inGame || state.mode !== 'pvp') return;
  stopAutoFire();
  renderLeaderboard();
  leaderboardOverlay.classList.remove('hidden');
}

function closeLeaderboard() {
  leaderboardOverlay.classList.add('hidden');
}

function getMuzzleScreenPos() {
  const rect = blasterRig.getBoundingClientRect();
  if (rect.width > 0) {
    return {
      x: rect.left + rect.width * 0.21,
      y: rect.top + rect.height * 0.16,
    };
  }
  return { x: viewW * 0.58, y: viewH - 120 };
}

// ---------- Camera ----------
async function startCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Camera API unavailable. Open via HTTPS on mobile.');
  }

  // Soft ideal constraints (never hard `max`) with graceful fallback so front cameras never throw OverconstrainedError
  const attempts = [
    {
      audio: false,
      video: {
        facingMode: { ideal: state.facingMode },
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
    },
    { audio: false, video: { facingMode: state.facingMode } },
    { audio: false, video: true },
  ];

  let lastErr = null;
  for (const constraints of attempts) {
    try {
      state.stream = await navigator.mediaDevices.getUserMedia(constraints);
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!state.stream) {
    throw lastErr || new Error('Could not open camera.');
  }

  videoEl.srcObject = state.stream;
  videoEl.classList.toggle('mirrored', state.facingMode === 'user');
  await videoEl.play();
  prevGray = null;
}

// ---------- Screen Wake Lock & Fullscreen (Prevents mobile dimming mid-match) ----------
let wakeLockSentinel = null;
async function requestWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
  } catch {}
}
function releaseWakeLock() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
}

function toggleFullscreen() {
  const docEl = document.documentElement;
  if (!document.fullscreenElement) {
    (docEl.requestFullscreen || docEl.webkitRequestFullscreen)?.call(docEl)?.catch?.(() => {});
  } else {
    (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
  }
}
fullscreenBtn?.addEventListener('click', toggleFullscreen);

// ---------- Gimbal-Free Motion Sensor Engine ----------
function initMotionSensors() {
  const pose = state.pose;
  if (pose.bound) return;
  pose.bound = true;

  const onMotion = (e) => {
    const now = performance.now();
    const dt = pose.lastMotionMs ? Math.min(0.08, (now - pose.lastMotionMs) / 1000) : 0.016;
    pose.lastMotionMs = now;

    // 1. Direct Gyroscope Angular Velocity (ZERO gimbal lock at portrait upright angle!)
    const rr = e.rotationRate;
    if (rr && (rr.alpha !== null || rr.beta !== null || rr.gamma !== null)) {
      const a = rr.alpha || 0;
      const b = rr.beta || 0;
      const g = rr.gamma || 0;
      if (Math.abs(a) > 0.01 || Math.abs(b) > 0.01 || Math.abs(g) > 0.01) {
        pose.hasGyroRate = true;
      }

      const angle = window.screen?.orientation?.angle ?? window.orientation ?? 0;
      let yawRate = -b;   // Portrait: turning right = negative beta rate -> +yaw
      let pitchRate = a;  // Portrait: tilting up = positive alpha rate -> +pitch

      if (angle === 90) {
        yawRate = -a;
        pitchRate = -b;
      } else if (angle === -90 || angle === 270) {
        yawRate = a;
        pitchRate = b;
      }

      // Filter tiny idle MEMS drift (< 1.2 deg/s)
      if (Math.abs(yawRate) > 1.2) {
        pose.yaw = (pose.yaw + yawRate * dt + 360) % 360;
      }
      if (Math.abs(pitchRate) > 1.2) {
        pose.pitch = Math.max(-55, Math.min(55, pose.pitch + pitchRate * dt));
      }
    }

    // 2. Step-Forward Walk Detection (brings drones closer as you walk toward them!)
    if (state.inGame && state.mode === 'drones') {
      const acc = e.accelerationIncludingGravity || e.acceleration;
      if (acc) {
        const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
        const delta = Math.abs(mag - pose.prevAccelMag);
        pose.prevAccelMag = pose.prevAccelMag * 0.78 + mag * 0.22;

        if (delta > 1.55 && now - pose.lastStepMs > 300) {
          pose.lastStepMs = now;
          const stepMeters = 0.85;
          const rad = (pose.yaw * Math.PI) / 180;
          pose.x += Math.sin(rad) * stepMeters;
          pose.z += Math.cos(rad) * stepMeters;
        }
      }
    }
  };

  const attach = () => {
    window.addEventListener('devicemotion', onMotion, true);
  };

  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    DeviceMotionEvent.requestPermission().then((res) => {
      if (res === 'granted') attach();
    }).catch(() => {});
  } else {
    attach();
  }
}

// ---------- Fast, Dynamic 3D AR Drones ----------
function createDrone(id, angleOffsetDeg, wave = 1) {
  const pose = state.pose;
  const yawRad = ((pose.yaw + angleOffsetDeg) * Math.PI) / 180;
  const dist = 4.0 + Math.random() * 2.6;
  const speedBoost = 1 + (wave - 1) * 0.16;
  const maxHp = wave >= 3 ? 75 : 50;
  return {
    id,
    wx: pose.x + Math.sin(yawRad) * dist,
    wz: pose.z + Math.cos(yawRad) * dist,
    wy: (Math.random() - 0.5) * 1.1,
    orbitDir: Math.random() < 0.5 ? 1 : -1,
    orbitSpeed: (0.75 + Math.random() * 0.55) * speedBoost, // snappy visible strafing!
    bobSpeed: 2.2 + Math.random() * 1.4,
    approachSpeed: (0.65 + Math.random() * 0.45) * speedBoost, // dives in briskly!
    hp: maxHp,
    maxHp,
    hitFlash: 0,
    attackCharge: 0, // 0..1 when close; fires laser at 1
    pulse: Math.random() * Math.PI * 2,
    screenX: -999,
    screenY: -999,
    screenR: 28,
    visible: false,
    dist,
    relYaw: 0,
  };
}

function spawnDroneWave(wave) {
  state.wave = wave;
  state.waveKills = 0;
  state.pose.x = 0;
  state.pose.z = 0;
  const count = Math.min(5, 2 + wave);
  const spread = [0, -28, 30, -58, 62];
  state.drones = [];
  for (let i = 0; i < count; i++) {
    state.drones.push(createDrone(i + 1, spread[i] ?? (Math.random() * 140 - 70), wave));
  }
  updateHud();
  pushFeed(`WAVE ${wave} — ${count} DRONES INBOUND`, 'headshot');
}

// ---------- WebSocket Multiplayer ----------
function getPvpOrigin() {
  const custom = (serverUrlInput?.value || '').trim().replace(/\/+$/, '');
  if (custom && /^https?:\/\//i.test(custom)) return custom;
  return location.origin;
}

try {
  const savedSrv = localStorage.getItem('lightstrike_server_url');
  if (savedSrv && serverUrlInput) serverUrlInput.value = savedSrv;
} catch {}

serverUrlInput?.addEventListener('change', () => {
  try {
    localStorage.setItem('lightstrike_server_url', serverUrlInput.value.trim());
  } catch {}
});

function connectWs() {
  return new Promise((resolve, reject) => {
    if (state.ws && state.ws.readyState === 1) {
      resolve(state.ws);
      return;
    }

    const custom = (serverUrlInput?.value || '').trim().replace(/\/+$/, '');
    const useCustomWs = Boolean(custom && /^https?:\/\//i.test(custom));

    // Default to Zero-Server P2P WebRTC (works automatically on Vercel, Android APK, and cross-play!)
    const ws = useCustomWs
      ? new WebSocket(custom.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:'))
      : new P2PRoomTransport();
    state.ws = ws;

    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error('Could not connect to multiplayer room.'));
    ws.onclose = () => {
      if (state.inGame && state.mode === 'pvp' && state.roomCode && state.sessionToken) {
        pushFeed('RECONNECTING TO ROOM...', 'headshot');
        scheduleAutoReconnect();
      }
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      handleServerMessage(msg);
    };
  });
}

function scheduleAutoReconnect() {
  if (state.reconnectTimer) return;
  state.reconnectTimer = setTimeout(async () => {
    state.reconnectTimer = null;
    if (!state.inGame || state.mode !== 'pvp' || !state.roomCode || !state.sessionToken) return;
    try {
      const ws = await connectWs();
      ws.send(JSON.stringify({
        type: 'reconnect_room',
        code: state.roomCode,
        sessionToken: state.sessionToken,
      }));
    } catch {
      if (state.inGame && state.mode === 'pvp') scheduleAutoReconnect();
    }
  }, 1500);
}

// Re-acquire Wake Lock and reconnect WS if phone wakes up from sleep
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.inGame) {
    requestWakeLock();
    if (state.mode === 'pvp' && state.roomCode && state.sessionToken && (!state.ws || state.ws.readyState !== 1)) {
      scheduleAutoReconnect();
    }
  }
});

function syncRoomState(room) {
  if (!room) return;
  state.roomCode = room.code;
  state.matchMode = room.matchMode || 'ffa';
  state.winKills = room.winKills || 10;
  state.roomStarted = Boolean(room.started);
  if (typeof room.remainingSec === 'number') state.remainingSec = room.remainingSec;
  state.teamScores = room.teamScores || null;
  state.matchEnded = Boolean(room.ended);
  state.roomPlayers = room.players || [];
  const me = state.roomPlayers.find((p) => p.id === state.playerId);
  if (me) {
    state.hp = me.hp;
    state.maxHp = me.maxHp;
    state.medkits = typeof me.medkits === 'number' ? me.medkits : state.medkits;
    state.alive = me.alive;
    state.kills = me.kills;
    state.myTeam = me.team || null;
  }
  lbTeamBtn?.classList.toggle('hidden', state.matchMode !== 'teams');
  updateHud();
}

function applyPlayerDamage(amount, sourceLabel) {
  if (!state.alive) return;
  state.hp = Math.max(0, state.hp - amount);
  sound.playDamage();
  damageFlash.classList.add('active');
  setTimeout(() => damageFlash.classList.remove('active'), 160);
  pushFeed(`${sourceLabel} HIT YOU (-${amount})`, 'danger');
  updateHud();

  if (state.hp <= 0) {
    state.alive = false;
    stopAutoFire();
    respawnTitle.textContent = 'SYSTEM DOWN';
    respawnMsg.textContent = `Reached Wave ${state.wave} • ${state.kills} Drones Destroyed`;
    respawnActionBtn.classList.remove('hidden');
    respawnOverlay.classList.remove('hidden');
  }
}

let hitDirTimer = 0;
function showHitDirectionArc(deg) {
  if (!hitDirArc) return;
  hitDirArc.style.transform = `rotate(${Math.round(deg || 180)}deg)`;
  hitDirArc.classList.add('show');
  clearTimeout(hitDirTimer);
  hitDirTimer = setTimeout(() => hitDirArc.classList.remove('show'), 650);
}

let streakTimer = 0;
function showStreakBanner(streakCount) {
  const info = getKillStreakBanner(streakCount);
  if (!info || !streakBanner) return;
  streakBanner.textContent = info.title;
  streakBanner.style.color = info.color;
  streakBanner.style.borderColor = info.color;
  streakBanner.classList.remove('hidden');
  sound.playStreak();
  clearTimeout(streakTimer);
  streakTimer = setTimeout(() => streakBanner.classList.add('hidden'), 1900);
}

function selectWeapon(id, syncServer = true) {
  const w = getWeapon(id);
  state.weaponId = w.id;
  state.maxAmmo = w.maxAmmo;
  state.ammo = w.maxAmmo;
  state.reloadDurationMs = w.reloadMs;
  state.reloading = false;
  reloadRing?.classList.add('hidden');
  if (!w.allowedModes.includes(state.fireMode)) {
    state.fireMode = w.defaultFireMode;
  }
  if (state.scoped) setScoped(true);
  else if (scopeBtnLabel) scopeBtnLabel.textContent = w.scopeLabel;

  for (const chip of weaponChips) {
    chip.classList.toggle('active', chip.dataset.weapon === w.id);
  }
  updateHud();
  if (syncServer && state.ws && state.ws.readyState === 1) {
    state.ws.send(JSON.stringify({ type: 'set_weapon', weaponId: w.id }));
  }
}

function handleServerMessage(msg) {
  if (msg.type === 'welcome') {
    state.playerId = msg.playerId;
  } else if (msg.type === 'joined') {
    state.playerId = msg.playerId;
    if (msg.sessionToken) state.sessionToken = msg.sessionToken;
    syncRoomState(msg.room);
    if (msg.room?.code) {
      try {
        history.replaceState(null, '', `/?room=${msg.room.code}`);
      } catch {}
    }
    inviteBanner.classList.add('hidden');
    victoryOverlay.classList.add('hidden');
    if (!state.inGame) enterArena();
    pushFeed(msg.reconnected ? `RECONNECTED TO ROOM ${msg.room.code}!` : `ROOM ${msg.room.code} LIVE — TAP CODE TO SHARE LINK`);
  } else if (msg.type === 'reconnect_failed') {
    pushFeed('SESSION EXPIRED — RETURNING TO LOBBY', 'danger');
    exitToLobby();
  } else if (msg.type === 'shot_rejected') {
    sound.playEmpty();
    spawnPopup(viewW * 0.5, viewH * 0.43, 'NO MATCH', 'BYSTANDER?', '#94a3b8');
  } else if (msg.type === 'match_over') {
    syncRoomState(msg.room);
    stopAutoFire();
    cancelHeal();
    setScoped(false);
    const kickerEl = victoryOverlay.querySelector('.victory-kicker');
    if (kickerEl) kickerEl.textContent = 'WINNER WINNER LASER DINNER!';
    victoryHeadline.textContent = msg.winnerLabel || 'MATCH OVER';
    victorySub.textContent = msg.mvp
      ? `MVP: ${msg.mvp.name.toUpperCase()} • ${msg.mvp.kills} Kills • ${msg.mvp.headshots} Headshots`
      : 'Round finished!';
    victoryOverlay.classList.remove('hidden');
    sound.playHit(true);
  } else if (msg.type === 'room_state') {
    syncRoomState(msg.room);
  } else if (msg.type === 'player_heading') {
    const p = state.roomPlayers.find((item) => item.id === msg.playerId);
    if (p) p.headingDeg = msg.headingDeg;
  } else if (msg.type === 'error') {
    setStatus(msg.message);
    setLobbyBusy(false);
  } else if (msg.type === 'hit_event') {
    syncRoomState(msg.room);
    if (msg.targetId === state.playerId) {
      sound.playDamage();
      damageFlash.classList.add('active');
      showHitDirectionArc(msg.hitDirectionDeg);
      setTimeout(() => damageFlash.classList.remove('active'), 160);
      pushFeed(`${msg.shooterName.toUpperCase()} HIT YOU (-${msg.damage})`, 'danger');
      if (msg.eliminated) {
        respawnTitle.textContent = 'ELIMINATED';
        respawnMsg.textContent = `Tagged by ${msg.shooterName}. Respawning in 3s...`;
        respawnActionBtn.classList.add('hidden');
        respawnOverlay.classList.remove('hidden');
      }
    } else if (msg.shooterId === state.playerId) {
      sound.playHit(msg.isHeadshot);
      flashHitMarker(msg.isHeadshot);
      spawnPopup(
        viewW * 0.5 + 34,
        viewH * 0.44,
        `+${msg.damage}`,
        msg.isHeadshot ? 'CRIT' : 'HIT',
        msg.isHeadshot ? '#ffb020' : '#22d3ee'
      );
      const methodLabel = formatMatchReason(msg.matchReason);
      if (msg.eliminated) {
        showStreakBanner(msg.shooterStreak || 0);
        pushFeed(
          `${msg.shooterName.toUpperCase()} → ${msg.targetName.toUpperCase()}${msg.isHeadshot ? ' (HEADSHOT)' : ''}`,
          msg.isHeadshot ? 'headshot' : '',
          methodLabel
        );
      } else if (methodLabel && msg.matchReason !== '1v1') {
        pushFeed(`HIT ${msg.targetName.toUpperCase()} (-${msg.damage})`, msg.isHeadshot ? 'headshot' : '', methodLabel);
      }
    } else if (msg.eliminated) {
      pushFeed(`${msg.shooterName.toUpperCase()} → ${msg.targetName.toUpperCase()}`);
    }
  } else if (msg.type === 'respawn') {
    syncRoomState(msg.room);
    if (msg.playerId === state.playerId) {
      respawnOverlay.classList.add('hidden');
      pushFeed('RESPAWNED');
    }
  } else if (msg.type === 'match_reset') {
    syncRoomState(msg.room);
    respawnOverlay.classList.add('hidden');
    victoryOverlay.classList.add('hidden');
    pushFeed('NEW ROUND STARTED!', 'headshot');
  }
}

// ---------- VFX Spawners ----------
function spawnPopup(x, y, mainText, subText, color) {
  state.popups.push({ x, y, mainText, subText, color, alpha: 1, vy: -46 });
}

function spawnExplosion(x, y, color, count = 14) {
  state.shockwaves.push({ x, y, r: 8, maxR: 72, color, alpha: 1 });
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
    const spd = 95 + Math.random() * 190;
    state.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      size: 2.5 + Math.random() * 3.5,
      color: i % 3 === 0 ? '#ffffff' : color,
      alpha: 1,
    });
  }
}

function reloadAmmo() {
  if (state.reloading || state.ammo === state.maxAmmo) return;
  const w = getWeapon(state.weaponId);
  state.reloading = true;
  state.reloadStartMs = performance.now();
  state.reloadDurationMs = w.reloadMs;
  reloadRing?.classList.remove('hidden');
  sound.playReload();
  updateHud();
}

// ---------- Snappy Zero-Lag Firing ----------
function setScoped(on) {
  const w = getWeapon(state.weaponId);
  state.scoped = Boolean(on);
  videoEl.classList.toggle('scoped', state.scoped);
  if (state.scoped) {
    const mirror = state.facingMode === 'user' ? 'scaleX(-1) ' : '';
    videoEl.style.transform = `${mirror}scale(${w.scopeZoom})`;
  } else {
    videoEl.style.transform = '';
  }
  scopeVignette?.classList.toggle('hidden', !state.scoped);
  const tagEl = scopeVignette?.querySelector('.scope-tag');
  if (tagEl) tagEl.textContent = `${w.scopeLabel} ${w.name}`;
  scopeBtn?.classList.toggle('active', state.scoped);
  if (scopeBtnLabel) scopeBtnLabel.textContent = state.scoped ? '1X' : w.scopeLabel;
  if (state.inGame) {
    blasterRig.classList.toggle('hidden', state.scoped);
  }
}

function cancelHeal() {
  state.healing = false;
  healProgress?.classList.add('hidden');
}

function startMedkitHeal() {
  if (!state.inGame || !state.alive || state.healing || controlsEditor.isEditing()) return;
  if (state.medkits <= 0) {
    sound.playEmpty();
    pushFeed('NO MEDKITS LEFT THIS LIFE', 'danger');
    return;
  }
  if (state.hp >= state.maxHp) {
    pushFeed('HP ALREADY FULL');
    return;
  }
  stopAutoFire();
  setScoped(false);
  state.healing = true;
  state.healStartMs = performance.now();
  healProgress?.classList.remove('hidden');
  sound.playReload();
}

function cycleFireMode() {
  if (controlsEditor.isEditing()) return;
  const w = getWeapon(state.weaponId);
  const order = w.allowedModes;
  const idx = (order.indexOf(state.fireMode) + 1) % order.length;
  state.fireMode = order[idx];
  sound.playReload();
  updateHud();
  pushFeed(`${w.shortName}: ${state.fireMode}`);
}

async function handleFire() {
  if (!state.inGame || !state.alive || state.reloading || state.matchEnded || controlsEditor.isEditing()) return;
  if (state.healing) cancelHeal();
  const w = getWeapon(state.weaponId);
  const now = performance.now();
  const minCooldown = state.mode === 'pvp' ? w.pvpCooldownMs : w.soloCooldownMs;
  if (now - state.lastFireMs < minCooldown) return;
  state.lastFireMs = now;
  sound.unlock();

  if (state.ammo <= 0) {
    sound.playEmpty();
    reloadAmmo();
    return;
  }

  state.ammo -= 1;
  state.recoil = w.id === 'sniper' ? 1.35 : w.id === 'shotgun' ? 1.25 : 1.0;
  sound.playLaser(w.pitchHz);
  updateHud();

  const cx = viewW * 0.5;
  const cy = viewH * 0.5;
  const muzzle = getMuzzleScreenPos();

  // Animated traveling plasma bolt(s) — shotgun fires a crisp 3-bolt spread!
  const pellets = w.pellets || 1;
  let primaryBolt = null;
  for (let p = 0; p < pellets; p++) {
    const spreadX = pellets > 1 ? (p - 1) * 26 + (Math.random() - 0.5) * 10 : 0;
    const spreadY = pellets > 1 ? (Math.random() - 0.5) * 22 : 0;
    const b = {
      x1: muzzle.x,
      y1: muzzle.y,
      x2: cx + spreadX,
      y2: cy + spreadY,
      t: 0,
      alpha: 1,
      hit: false,
      color: w.boltColor,
    };
    state.bolts.push(b);
    if (p === 0) primaryBolt = b;
  }
  const bolt = primaryBolt;

  // Mode 1: Solo 360° AR Drone Invasion (Zero AI overhead)
  if (state.mode === 'drones') {
    for (let idx = 0; idx < state.drones.length; idx++) {
      const d = state.drones[idx];
      if (!d.visible) continue;
      const distPx = Math.hypot(d.screenX - cx, d.screenY - cy);
      if (distPx <= d.screenR + 28) {
        bolt.hit = true;
        bolt.x2 = d.screenX;
        bolt.y2 = d.screenY;
        const isBullseye = distPx <= d.screenR * 0.52;
        const dmg = isBullseye ? 50 : 25;
        d.hp -= dmg;
        d.hitFlash = 1.0;
        d.attackCharge = Math.max(0, d.attackCharge - 0.4);
        sound.playHit(isBullseye || d.hp <= 0);
        flashHitMarker(isBullseye || d.hp <= 0);

        if (d.hp <= 0) {
          bolt.color = '#ffb020';
          state.kills += 1;
          state.waveKills += 1;
          spawnExplosion(d.screenX, d.screenY, '#ffb020', 18);
          spawnPopup(d.screenX, d.screenY - 26, `+${dmg}`, 'DESTROYED', '#ffb020');
          pushFeed(`DRONE DESTROYED (${d.dist.toFixed(1)}m)`, isBullseye ? 'headshot' : '');

          // Check wave completion
          const needed = state.wave * 4 + 2;
          if (state.waveKills >= needed) {
            state.hp = Math.min(state.maxHp, state.hp + 20);
            spawnDroneWave(state.wave + 1);
          } else {
            const newAng = (Math.random() < 0.5 ? -1 : 1) * (25 + Math.random() * 75);
            state.drones[idx] = createDrone(d.id, newAng, state.wave);
          }
        } else {
          spawnExplosion(d.screenX, d.screenY, '#22d3ee', 7);
          spawnPopup(d.screenX + 26, d.screenY - 22, `+${dmg}`, isBullseye ? 'CRIT' : 'HIT', isBullseye ? '#ffb020' : '#22d3ee');
        }
        updateHud();
        return;
      }
    }
    return;
  }

  // Mode 2 & 3: PvP Arena or AI Target Lab (YOLO11n background worker)
  if (state.detectMode === 'trigger') {
    const res = await detector.detect(videoEl);
    if (res) {
      state.lastBoxes = res.boxes;
      perfPill.textContent = `${res.inferenceMs}ms`;
    }
  }

  const zoom = state.scoped ? w.scopeZoom : 1;
  const hitPerson = detector.checkCrosshairHit(state.lastBoxes, videoEl, viewW, viewH, w.aimRadius, state.facingMode === 'user', zoom);
  if (hitPerson) {
    bolt.hit = true;
    bolt.color = hitPerson.isHeadshot ? '#ffb020' : w.boltColor;
    spawnExplosion(cx, cy, bolt.color, 10);
    if (state.mode === 'pvp' && state.ws && state.ws.readyState === 1) {
      state.ws.send(JSON.stringify({
        type: 'shoot_hit',
        weaponId: w.id,
        isHeadshot: hitPerson.isHeadshot,
        confidence: hitPerson.score,
        targetRgb: hitPerson.torsoRgb,
        signature: hitPerson.signature || null,
        shooterHeading: compass.headingDeg,
      }));
    } else {
      const dmg = hitPerson.isHeadshot ? w.headDamage : w.bodyDamage;
      state.kills += 1;
      state.streak += 1;
      sound.playHit(hitPerson.isHeadshot);
      flashHitMarker(hitPerson.isHeadshot);
      showStreakBanner(state.streak);
      spawnPopup(cx + 34, cy - 34, `+${dmg}`, hitPerson.isHeadshot ? 'HEADSHOT' : 'HIT', bolt.color);
      pushFeed(
        `${state.playerName.toUpperCase()} → TARGET${hitPerson.isHeadshot ? ' (HEADSHOT)' : ''}`,
        hitPerson.isHeadshot ? 'headshot' : ''
      );
      updateHud();
    }
  }
}

// ---------- Detection Loop (Only active in PvP / AI Target Lab) ----------
let detectTimer = null;
function startDetectLoop() {
  stopDetectLoop();
  if (state.mode === 'drones' || state.detectMode !== 'live') return;

  const tick = async () => {
    if (!state.inGame || state.mode === 'drones' || state.detectMode !== 'live') return;
    const res = await detector.detect(videoEl);
    if (res) {
      state.lastBoxes = res.boxes;
      perfPill.textContent = `${res.inferenceMs}ms`;
      const zoom = state.scoped ? 1.75 : 1;
      const hit = detector.checkCrosshairHit(res.boxes, videoEl, viewW, viewH, 0.05, state.facingMode === 'user', zoom);
      state.lockedTarget = hit;
      crosshair.classList.toggle('locked', Boolean(hit));
      crosshair.classList.toggle('headshot', Boolean(hit && hit.isHeadshot));
      lockLabel.classList.toggle('show', Boolean(hit));
      lockLabel.classList.toggle('headshot', Boolean(hit && hit.isHeadshot));
      if (hit) {
        let lockName = '';
        if (state.mode === 'pvp') {
          const enemies = state.roomPlayers.filter((p) =>
            p.id !== state.playerId && p.alive && p.connected !== false &&
            (state.matchMode !== 'teams' || p.team !== state.myTeam)
          );
          const pred = matchTargetPlayer(hit.signature, compass.headingDeg, enemies, {
            shooterTeam: state.matchMode === 'teams' ? state.myTeam : null,
          });
          if (pred.target) lockName = `${pred.target.name.toUpperCase()} • `;
          else if (pred.rejected) lockName = 'BYSTANDER • ';
        }
        lockLabel.textContent = hit.isHeadshot ? `${lockName}HEADSHOT LOCK` : `${lockName}TARGET LOCKED`;
      }
    }
    detectTimer = setTimeout(tick, 280);
  };
  tick();
}

function stopDetectLoop() {
  if (detectTimer) {
    clearTimeout(detectTimer);
    detectTimer = null;
  }
}

// ---------- Locked 60 FPS Render Loop (Zero shadowBlur, Zero GC spikes) ----------
let lastFrameTime = performance.now();
function renderLoop(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  // Lightweight FPS readout in Drone mode
  state.fpsFrames += 1;
  if (now - state.fpsLastMs >= 600) {
    state.fpsDisplay = Math.round((state.fpsFrames * 1000) / (now - state.fpsLastMs));
    state.fpsFrames = 0;
    state.fpsLastMs = now;
    if (state.inGame && state.mode === 'drones') {
      perfPill.textContent = `${state.fpsDisplay} FPS`;
    }
  }

  ctx.clearRect(0, 0, viewW, viewH);

  if (state.inGame) {
    // 00. Circular Reload Ring Progress around Crosshair (PUBG style)
    if (state.reloading) {
      const relElapsed = now - state.reloadStartMs;
      const frac = Math.min(1, relElapsed / Math.max(1, state.reloadDurationMs));
      if (reloadRingProg) {
        reloadRingProg.style.strokeDashoffset = String((220 * (1 - frac)).toFixed(1));
      }
      if (frac >= 1) {
        state.ammo = state.maxAmmo;
        state.reloading = false;
        reloadRing?.classList.add('hidden');
        sound.vibrate(25);
        updateHud();
      }
    }

    // 0A. PUBG First-Aid Medkit 3-Second Channel Progress
    if (state.healing) {
      const elapsed = now - state.healStartMs;
      const totalMs = 3000;
      const pct = Math.min(100, (elapsed / totalMs) * 100);
      if (healBarFill) healBarFill.style.width = `${pct.toFixed(1)}%`;
      if (healText) healText.textContent = `HEALING... ${Math.max(0, (totalMs - elapsed) / 1000).toFixed(1)}s`;
      if (elapsed >= totalMs) {
        cancelHeal();
        if (state.mode === 'pvp' && state.ws && state.ws.readyState === 1) {
          state.ws.send(JSON.stringify({ type: 'heal_complete' }));
        } else {
          state.medkits = Math.max(0, state.medkits - 1);
          state.hp = Math.min(state.maxHp, state.hp + 50);
          updateHud();
        }
        sound.playHit(true);
        pushFeed('FIRST AID COMPLETE (+50 HP)', 'headshot');
      }
    }

    // 0. Smooth GPU-only Blaster Idle Sway + Spring Recoil
    state.swayT += dt * 2.2;
    if (state.recoil > 0.004) {
      state.recoil = Math.max(0, state.recoil - dt * 9.5);
    } else {
      state.recoil = 0;
    }
    const r = state.recoil;
    const swayY = Math.sin(state.swayT) * 3.5;
    const swayRot = Math.cos(state.swayT * 0.7) * 0.6;
    blasterRig.style.transform = `translate3d(${(r * 10).toFixed(1)}px, ${(swayY + r * 22).toFixed(1)}px, 0) rotate(${(swayRot + r * 6.5).toFixed(2)}deg) scale(${(1 + r * 0.04).toFixed(3)})`;
    blasterRig.classList.toggle('flash', r > 0.55);
    crosshair.style.transform = r > 0.01
      ? `translate(-50%, -50%) scale(${(1 + r * 0.22).toFixed(3)})`
      : 'translate(-50%, -50%)';

    // 1. Tactical YOLO11n Person Brackets (PvP & AI Target Lab)
    if (state.mode !== 'drones' && state.showBoxes && state.lastBoxes.length > 0 && videoEl.videoWidth > 0) {
      const w = getWeapon(state.weaponId);
      const zoom = state.scoped ? w.scopeZoom : 1;
      for (const b of state.lastBoxes) {
        const sb = detector.mapBoxToViewport(b, videoEl, viewW, viewH, state.facingMode === 'user', zoom);
        const w = sb.sx2 - sb.sx1;
        const h = sb.sy2 - sb.sy1;
        const corner = Math.min(24, w * 0.22, h * 0.22);
        const headH = h * 0.24;

        ctx.fillStyle = 'rgba(255, 176, 32, 0.14)';
        ctx.fillRect(sb.sx1, sb.sy1, w, headH);

        ctx.strokeStyle = 'rgba(255, 176, 32, 0.8)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(sb.sx1 + 4, sb.sy1 + headH);
        ctx.lineTo(sb.sx2 - 4, sb.sy1 + headH);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(sb.sx1, sb.sy1 + corner); ctx.lineTo(sb.sx1, sb.sy1); ctx.lineTo(sb.sx1 + corner, sb.sy1);
        ctx.moveTo(sb.sx2 - corner, sb.sy1); ctx.lineTo(sb.sx2, sb.sy1); ctx.lineTo(sb.sx2, sb.sy1 + corner);
        ctx.moveTo(sb.sx1, sb.sy2 - corner); ctx.lineTo(sb.sx1, sb.sy2); ctx.lineTo(sb.sx1 + corner, sb.sy2);
        ctx.moveTo(sb.sx2 - corner, sb.sy2); ctx.lineTo(sb.sx2, sb.sy2); ctx.lineTo(sb.sx2, sb.sy2 - corner);
        ctx.stroke();

        let tag = `LOCKED ${Math.round(b.score * 100)}%`;
        if (state.mode === 'pvp') {
          const enemies = state.roomPlayers.filter((p) =>
            p.id !== state.playerId && p.alive && p.connected !== false &&
            (state.matchMode !== 'teams' || p.team !== state.myTeam)
          );
          const pred = matchTargetPlayer(b.signature, compass.headingDeg, enemies, {
            shooterTeam: state.matchMode === 'teams' ? state.myTeam : null,
          });
          if (pred.target) {
            tag = `${pred.target.name.toUpperCase()} ${Math.round(pred.confidence * 100)}%`;
          } else if (pred.rejected) {
            tag = 'BYSTANDER';
          }
        }
        const tagY = Math.max(4, sb.sy1 - 24);
        const tagW = Math.max(88, tag.length * 6.8 + 26);
        ctx.fillStyle = 'rgba(9, 14, 24, 0.88)';
        ctx.fillRect(sb.sx1, tagY, tagW, 18);
        // 3 mini live zone swatches inside the target tag
        if (b.signature) {
          const zones = [b.signature.head, b.signature.shirt, b.signature.pants];
          for (let z = 0; z < 3; z++) {
            ctx.fillStyle = rgbToCss(zones[z]);
            ctx.fillRect(sb.sx1 + 4 + z * 5, tagY + 4, 4, 10);
          }
        }
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(tag, sb.sx1 + 22, tagY + 12);
      }
    }

    // 2. 3D World-Anchored Solo Drones (Gimbal-free Gyro + Optical-Flow Fallback)
    if (state.mode === 'drones' && state.alive) {
      const pose = state.pose;

      // If hardware gyro rate isn't available on this device, automatically use tiny optical-flow camera tracking!
      if (!pose.hasGyroRate) {
        const flow = sampleOpticalFlow(videoEl);
        if (flow) {
          pose.yaw = (pose.yaw + flow.dYaw + 360) % 360;
          pose.pitch = Math.max(-50, Math.min(50, pose.pitch + flow.dPitch));
        }
      }

      const w = getWeapon(state.weaponId);
      const hFov = state.scoped ? Math.round(58 / w.scopeZoom) : 58;
      const vFov = hFov * (viewH / Math.max(1, viewW));
      const cx = viewW * 0.5;
      const cy = viewH * 0.5;
      let nearestOffscreen = null;
      let droneLocked = false;

      for (const d of state.drones) {
        d.pulse += dt * 5.2;
        if (d.hitFlash > 0) d.hitFlash = Math.max(0, d.hitFlash - dt * 10);

        let rx = d.wx - pose.x;
        let rz = d.wz - pose.z;
        let dist = Math.hypot(rx, rz);

        // Dynamic strafe + dive-in behavior
        const curAngle = Math.atan2(rx, rz);
        const nextAngle = curAngle + d.orbitDir * d.orbitSpeed * dt;
        let nextDist = dist - d.approachSpeed * dt;
        if (nextDist < 1.9) {
          nextDist = 1.9;
          // Close-range hover & charge up attack!
          d.attackCharge += dt * 0.36;
          if (d.attackCharge >= 1) {
            d.attackCharge = 0;
            d.approachSpeed = -1.4; // dash back out after firing
            applyPlayerDamage(8, 'AR DRONE');
          }
        } else if (nextDist > 6.4 && d.approachSpeed < 0) {
          d.approachSpeed = 0.7 + Math.random() * 0.45;
          d.orbitDir *= -1;
        }

        d.wx = pose.x + Math.sin(nextAngle) * nextDist;
        d.wz = pose.z + Math.cos(nextAngle) * nextDist;
        d.wy = Math.sin(d.pulse * 0.45 * d.bobSpeed * 0.35) * 0.75;

        rx = d.wx - pose.x;
        rz = d.wz - pose.z;
        dist = Math.max(1.0, Math.hypot(rx, rz));
        d.dist = dist;

        const worldYawDeg = (Math.atan2(rx, rz) * 180) / Math.PI;
        const relYaw = wrapDeg180(worldYawDeg - pose.yaw);
        const worldPitchDeg = (Math.atan2(d.wy, dist) * 180) / Math.PI;
        const relPitch = worldPitchDeg - pose.pitch;
        d.relYaw = relYaw;

        const sx = cx + (relYaw / (hFov * 0.5)) * (viewW * 0.5);
        const sy = cy - (relPitch / (vFov * 0.5)) * (viewH * 0.5);
        const r = Math.max(16, Math.min(72, 138 / dist));

        d.screenX = sx;
        d.screenY = sy;
        d.screenR = r;
        d.visible = Math.abs(relYaw) < hFov * 0.65 && Math.abs(relPitch) < vFov * 0.65;

        if (!d.visible) {
          if (!nearestOffscreen || dist < nearestOffscreen.dist) nearestOffscreen = d;
          continue;
        }

        if (Math.hypot(sx - cx, sy - cy) <= r + 24) {
          droneLocked = true;
        }

        // Draw sleek multi-part sci-fi Striker Drone (zero shadowBlur!)
        ctx.save();
        ctx.translate(sx, sy);

        const isCharging = d.attackCharge > 0.15;
        const primary = d.hitFlash > 0.2 ? '#ffffff' : (isCharging ? '#ffb020' : '#ff3b5c');

        // Left & right thruster pods
        const wingSpan = r * 1.18;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-wingSpan - r * 0.28, -r * 0.34, r * 0.42, r * 0.68, 4);
        ctx.roundRect(wingSpan - r * 0.14, -r * 0.34, r * 0.42, r * 0.68, 4);
        ctx.fill();
        ctx.stroke();

        // Thruster cyan flames
        const flameH = r * (0.28 + Math.sin(d.pulse * 3) * 0.12);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.75)';
        ctx.fillRect(-wingSpan - r * 0.18, r * 0.34, r * 0.22, flameH);
        ctx.fillRect(wingSpan - r * 0.04, r * 0.34, r * 0.22, flameH);

        // Wing struts
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = Math.max(2, r * 0.1);
        ctx.beginPath();
        ctx.moveTo(-r * 0.85, 0); ctx.lineTo(r * 0.85, 0);
        ctx.stroke();

        // Hexagonal armored core
        ctx.fillStyle = d.hitFlash > 0.2 ? '#ffffff' : '#111827';
        ctx.strokeStyle = primary;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (Math.PI / 3) * k - Math.PI / 6;
          const hx = Math.cos(ang) * r * 0.66;
          const hy = Math.sin(ang) * r * 0.66;
          if (k === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Rotating tactical halo
        ctx.strokeStyle = primary;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.9, d.pulse, d.pulse + Math.PI * 1.15);
        ctx.stroke();

        // Glowing optic eye (grows when charging attack!)
        const eyeR = r * (0.22 + d.attackCharge * 0.2);
        ctx.fillStyle = isCharging ? 'rgba(255, 176, 32, 0.45)' : 'rgba(255, 59, 92, 0.4)';
        ctx.beginPath();
        ctx.arc(0, 0, eyeR * 1.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, eyeR * 0.75, 0, Math.PI * 2);
        ctx.fill();

        // Drone mini HP bar above
        const barW = r * 1.25;
        ctx.fillStyle = 'rgba(9, 14, 24, 0.85)';
        ctx.fillRect(-barW * 0.5, -r - 12, barW, 5);
        ctx.fillStyle = d.hp <= 25 ? '#ffb020' : '#ff3b5c';
        ctx.fillRect(-barW * 0.5, -r - 12, barW * Math.max(0, d.hp / d.maxHp), 5);

        // Distance label below
        ctx.fillStyle = 'rgba(9, 14, 24, 0.82)';
        ctx.fillRect(-24, r + 6, 48, 15);
        ctx.fillStyle = isCharging ? '#ffb020' : '#f8fafc';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(isCharging ? 'FIRING!' : `${dist.toFixed(1)}m`, 0, r + 17);
        ctx.restore();
      }

      // Live crosshair lock feedback on drones!
      crosshair.classList.toggle('locked', droneLocked);
      crosshair.classList.remove('headshot');
      lockLabel.classList.toggle('show', droneLocked);
      lockLabel.classList.remove('headshot');
      if (droneLocked) lockLabel.textContent = 'DRONE LOCKED';

      // Off-screen directional radar indicator
      if (nearestOffscreen) {
        const isRight = nearestOffscreen.relYaw > 0;
        const ex = isRight ? viewW - 14 : 14;
        const ey = viewH * 0.5;
        ctx.fillStyle = 'rgba(9, 14, 24, 0.85)';
        ctx.fillRect(isRight ? ex - 96 : ex, ey - 13, 96, 24);
        ctx.fillStyle = '#ff3b5c';
        ctx.font = '800 11px ui-monospace, monospace';
        ctx.textAlign = isRight ? 'right' : 'left';
        ctx.fillText(
          isRight ? `DRONE ${nearestOffscreen.dist.toFixed(1)}m ▶` : `◀ DRONE ${nearestOffscreen.dist.toFixed(1)}m`,
          isRight ? ex - 6 : ex + 6,
          ey + 3
        );
      }
    }

    // 3. Fast Traveling Plasma Bolts (visible shot travel + trail!)
    for (let i = state.bolts.length - 1; i >= 0; i--) {
      const b = state.bolts[i];
      b.t += dt * 16; // crosses screen in ~62ms
      b.alpha = Math.max(0, 1.35 - b.t * 0.9);
      if (b.alpha <= 0) {
        state.bolts.splice(i, 1);
        continue;
      }

      const headT = Math.min(1, b.t);
      const tailT = Math.max(0, headT - 0.55);
      const hx = b.x1 + (b.x2 - b.x1) * headT;
      const hy = b.y1 + (b.y2 - b.y1) * headT;
      const tx = b.x1 + (b.x2 - b.x1) * tailT;
      const ty = b.y1 + (b.y2 - b.y1) * tailT;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.globalAlpha = b.alpha * 0.3;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();

      ctx.globalAlpha = b.alpha * 0.9;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();

      ctx.globalAlpha = b.alpha;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.restore();
    }

    // 4. Shockwave Rings
    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const s = state.shockwaves[i];
      s.r += dt * 260;
      s.alpha -= dt * 3.8;
      if (s.alpha <= 0) {
        state.shockwaves.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = s.alpha;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 3 * s.alpha;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Explosion Particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.alpha -= dt * 2.6;
      if (p.alpha <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // 6. Floating Damage / Crit Popups
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const p = state.popups[i];
      p.y += p.vy * dt;
      p.alpha -= dt * 1.45;
      if (p.alpha <= 0) {
        state.popups.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#050811';
      ctx.font = '900 22px ui-monospace, monospace';
      ctx.fillText(p.mainText, p.x + 1.5, p.y + 1.5);
      ctx.fillStyle = p.color;
      ctx.fillText(p.mainText, p.x, p.y);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 11px system-ui';
      ctx.fillText(p.subText, p.x, p.y + 14);
      ctx.restore();
    }
  }

  requestAnimationFrame(renderLoop);
}
requestAnimationFrame(renderLoop);

// ---------- Entry / Exit Flow ----------
function setLobbyBusy(busy) {
  droneModeBtn.disabled = busy;
  createRoomBtn.disabled = busy;
  joinRoomBtn.disabled = busy;
  soloAiBtn.disabled = busy;
  if (mainStartBtn) mainStartBtn.disabled = busy;
}

async function prepareEngine({ needAi }) {
  state.playerName = playerNameInput.value.trim() || 'Striker';
  state.detectMode = detectModeSelect.value;
  detector.setInputSize(Number(inputSizeSelect.value));
  setLobbyBusy(true);

  try {
    setStatus('Starting camera feed...');
    await startCamera();

    if (needAi && !detector.ready) {
      await detector.init((s) => setStatus(s));
    }
    return true;
  } catch (err) {
    setStatus(`Error: ${err.message || err}`);
    setLobbyBusy(false);
    return false;
  }
}

function enterArena() {
  state.inGame = true;
  state.hp = 100;
  state.medkits = 1;
  state.alive = true;
  state.ammo = state.maxAmmo;
  state.reloading = false;
  cancelHeal();
  setScoped(false);
  state.bolts = [];
  state.particles = [];
  state.shockwaves = [];
  state.popups = [];
  lobbyOverlay.classList.add('hidden');
  respawnOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  crosshair.classList.remove('hidden');
  blasterRig.classList.remove('hidden');
  boxesBtn.classList.toggle('hidden', state.mode === 'drones');
  compassPill.classList.toggle('hidden', state.mode !== 'pvp');
  compassTapeWrap?.classList.toggle('hidden', state.mode !== 'pvp');
  if (state.mode === 'pvp') {
    compassPill.textContent = compass.headingDeg !== null ? headingToCardinal(compass.headingDeg) : 'COMPASS...';
    if (compass.headingDeg !== null) updateCompassTape(compass.headingDeg);
  }
  leaderboardBtn.classList.toggle('hidden', state.mode !== 'pvp');
  leaderboardOverlay.classList.add('hidden');
  setLobbyBusy(false);
  controlsEditor.applyAll();
  requestWakeLock();
  updateHud();
  if (state.mode === 'pvp') {
    compass.start();
  }
  startDetectLoop();
}

function exitToLobby() {
  state.inGame = false;
  state.matchEnded = false;
  state.sessionToken = null;
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
  }
  cancelHeal();
  setScoped(false);
  releaseWakeLock();
  stopAutoFire();
  stopDetectLoop();
  compass.stop();
  hud.classList.add('hidden');
  crosshair.classList.add('hidden');
  blasterRig.classList.add('hidden');
  pvpRoster.classList.add('hidden');
  timerPill?.classList.add('hidden');
  compassTapeWrap?.classList.add('hidden');
  leaderboardBtn.classList.add('hidden');
  leaderboardOverlay.classList.add('hidden');
  victoryOverlay.classList.add('hidden');
  lockLabel.classList.remove('show');
  respawnOverlay.classList.add('hidden');
  lobbyOverlay.classList.remove('hidden');
  if (state.ws) {
    state.ws.close();
    state.ws = null;
  }
  state.roomCode = null;
  try {
    history.replaceState(null, '', '/');
  } catch {}
  setStatus('Select a mission to deploy camera.');
}

// ---------- UI Event Listeners ----------
inputSizeSelect.addEventListener('change', () => {
  if (summaryVal) {
    const sz = inputSizeSelect.value;
    summaryVal.textContent = `${sz}p`;
  }
});

// PUBG-Style Lobby Mode Tabs + Giant START Button
let selectedLobbyMode = 'pvp';
function selectLobbyMode(mode) {
  selectedLobbyMode = mode;
  for (const tab of lobbyModeTabs) {
    tab.classList.toggle('active', tab.dataset.lobbyMode === mode);
  }
  pvpRulesRow?.classList.toggle('hidden', mode !== 'pvp');
  if (mainStartLabel && mainStartSub) {
    if (mode === 'pvp') {
      mainStartLabel.textContent = 'START PVP ROOM';
      mainStartSub.textContent = state.mySignature ? 'CREATE ROOM & INVITE SQUAD' : 'SCANS OUTFIT → CREATES ROOM';
    } else if (mode === 'drones') {
      mainStartLabel.textContent = 'PLAY DRONE INVASION';
      mainStartSub.textContent = 'SOLO 360° AR WAVES • 60 FPS';
    } else {
      mainStartLabel.textContent = 'LAUNCH TARGET LAB';
      mainStartSub.textContent = 'TEST YOLO11n PERSON LOCK & HEADSHOTS';
    }
  }
}

for (const tab of lobbyModeTabs) {
  tab.addEventListener('click', () => selectLobbyMode(tab.dataset.lobbyMode));
}

mainStartBtn?.addEventListener('click', () => {
  lobbySettingsPanel?.classList.add('hidden');
  if (selectedLobbyMode === 'pvp') {
    launchCreateRoom();
  } else if (selectedLobbyMode === 'drones') {
    droneModeBtn.click();
  } else {
    soloAiBtn.click();
  }
});

lobbySettingsBtn?.addEventListener('click', () => {
  lobbySettingsPanel?.classList.toggle('hidden');
});
lobbySettingsClose?.addEventListener('click', () => {
  lobbySettingsPanel?.classList.add('hidden');
});

droneModeBtn.addEventListener('click', async () => {
  sound.unlock();
  initMotionSensors();
  const ok = await prepareEngine({ needAi: false });
  if (!ok) return;
  state.mode = 'drones';
  state.kills = 0;
  enterArena();
  spawnDroneWave(1);
});

soloAiBtn.addEventListener('click', async () => {
  sound.unlock();
  const ok = await prepareEngine({ needAi: true });
  if (!ok) return;
  state.mode = 'ai_lab';
  state.kills = 0;
  enterArena();
  pushFeed('AI TARGET LAB — AIM AT A PERSON');
});

function updateCharacterCallsignTag() {
  if (!charCallsignTag) return;
  const nm = (playerNameInput.value.trim() || 'STRIKER').toUpperCase();
  const gear = state.mySignature ? 'SCANNED OUTFIT ✓' : 'DEFAULT GEAR';
  charCallsignTag.textContent = `${nm} • ${gear}`;
}

// Persist player name locally so returning players don't have to re-type
try {
  const savedName = localStorage.getItem('lightstrike_name');
  if (savedName) playerNameInput.value = savedName;
} catch {}
updateCharacterCallsignTag();

playerNameInput.addEventListener('input', () => {
  nameInputWrap?.classList.remove('missing');
  updateCharacterCallsignTag();
  try {
    localStorage.setItem('lightstrike_name', playerNameInput.value.trim());
  } catch {}
});

function requirePlayerName() {
  const name = playerNameInput.value.trim();
  if (!name) {
    nameInputWrap?.classList.add('missing');
    playerNameInput.focus();
    setStatus('Please enter your name in Step 1 first!');
    sound.playEmpty();
    return null;
  }
  state.playerName = name;
  return name;
}

async function launchCreateRoom() {
  const name = requirePlayerName();
  if (!name) return;
  if (!state.mySignature) {
    state.pendingPvpAction = { type: 'create' };
    setStatus('Outfit scan is required for PvP — scanning now...');
    openOutfitScanner();
    return;
  }
  sound.unlock();
  compass.start();
  const ok = await prepareEngine({ needAi: true });
  if (!ok) return;
  state.mode = 'pvp';
  setStatus('Creating multiplayer room...');
  try {
    const ws = await connectWs();
    ws.send(JSON.stringify({
      type: 'create_room',
      name: state.playerName,
      weaponId: state.weaponId,
      signature: state.mySignature,
      matchMode: pvpMatchModeSelect?.value || 'ffa',
      winKills: Number(pvpWinKillsSelect?.value || 10),
    }));
  } catch (err) {
    setStatus(err.message);
    setLobbyBusy(false);
  }
}

createRoomBtn.addEventListener('click', launchCreateRoom);

async function joinRoomByCode(rawCode) {
  const name = requirePlayerName();
  if (!name) return;
  const code = normalizeRoomCode(rawCode);
  if (!code) {
    roomCodeInput.focus();
    setStatus('Enter a valid 4-character room code first.');
    sound.playEmpty();
    return;
  }
  roomCodeInput.value = code;
  if (!state.mySignature) {
    state.pendingPvpAction = { type: 'join', code };
    setStatus(`Outfit scan required before joining room ${code} — scanning now...`);
    openOutfitScanner();
    return;
  }
  sound.unlock();
  compass.start();
  const ok = await prepareEngine({ needAi: true });
  if (!ok) return;
  state.mode = 'pvp';
  setStatus(`Joining room ${code}...`);
  try {
    const ws = await connectWs();
    ws.send(JSON.stringify({
      type: 'join_room',
      code,
      name: state.playerName,
      weaponId: state.weaponId,
      signature: state.mySignature,
    }));
  } catch (err) {
    setStatus(err.message);
    setLobbyBusy(false);
  }
}

joinRoomBtn.addEventListener('click', () => joinRoomByCode(roomCodeInput.value));

inviteJoinBtn.addEventListener('click', () => {
  const code = inviteJoinBtn.dataset.code || roomCodeInput.value;
  joinRoomByCode(code);
});

inviteDismissBtn.addEventListener('click', () => {
  inviteBanner.classList.add('hidden');
  try { history.replaceState(null, '', '/'); } catch {}
});

async function shareRoomInviteLink() {
  if (!state.roomCode) return;
  const inviteUrl = buildRoomInviteUrl(getPvpOrigin(), state.roomCode);

  if (navigator.share) {
    try {
      await navigator.share({
        title: `Join LightStrike Room ${state.roomCode}`,
        text: `Join my LightStrike AR Laser Tag room (${state.roomCode}):`,
        url: inviteUrl,
      });
      pushFeed(`SHARED INVITE LINK (${state.roomCode})`);
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(inviteUrl);
    } else {
      window.prompt('Copy invite link:', inviteUrl);
    }
    pushFeed(`INVITE LINK COPIED (${state.roomCode})`, 'headshot');
  } catch {
    window.prompt('Copy invite link:', inviteUrl);
  }
}

async function checkUrlRoomInvite() {
  const code = parseRoomCodeFromUrl(location.href);
  if (!code) return;

  roomCodeInput.value = code;
  inviteJoinBtn.dataset.code = code;
  inviteTitle.textContent = `JOIN ROOM ${code}`;
  inviteBanner.classList.remove('hidden', 'expired');
  inviteMeta.textContent = 'Checking live room...';
  setStatus(`Invite link detected for room ${code}. Tap JOIN NOW!`);

  try {
    const resp = await fetch(`/api/room/${code}`);
    if (!resp.ok) return;
    const info = await resp.json();
    if (info.exists) {
      const names = info.players?.length ? ` (${info.players.slice(0, 3).join(', ')})` : '';
      inviteMeta.textContent = `${info.playerCount} player${info.playerCount === 1 ? '' : 's'} live${names}`;
      inviteJoinBtn.disabled = false;
    } else {
      inviteBanner.classList.add('expired');
      inviteMeta.textContent = 'This room has ended or not started yet.';
      inviteJoinBtn.disabled = false;
    }
  } catch {
    inviteMeta.textContent = 'Tap JOIN NOW to connect with camera.';
  }
}

checkUrlRoomInvite();

// 1-Tap YOLO11n-Verified Multi-Zone Outfit Calibration
let calibActive = false;
let calibTimer = null;
let verifiedScanResult = null;
let pendingConfirmSig = null;

function applyCalibratedSwatches(sig) {
  if (!sig) return;
  state.mySignature = sig;
  if (sig.head) {
    const css = rgbToCss(sig.head);
    swatchHead.style.background = css;
    if (avatarTop) avatarTop.style.background = css;
    if (charHeadCrown) charHeadCrown.setAttribute('fill', css);
  }
  if (sig.shirt) {
    const css = rgbToCss(sig.shirt);
    swatchShirt.style.background = css;
    if (avatarMid) avatarMid.style.background = css;
    if (charShirtBody) charShirtBody.setAttribute('fill', css);
    if (charArmL) charArmL.setAttribute('fill', css);
    if (charArmR) charArmR.setAttribute('fill', css);
  }
  if (sig.pants) {
    const css = rgbToCss(sig.pants);
    swatchPants.style.background = css;
    if (avatarBot) avatarBot.style.background = css;
    if (charPantsL) charPantsL.setAttribute('fill', css);
    if (charPantsR) charPantsR.setAttribute('fill', css);
  }
  scanOutfitBtn.classList.add('calibrated');
  if (scanBtnLabel) scanBtnLabel.textContent = 'RE-SCAN';
  scanStatusHint.textContent = sig.pants ? '3/3 Zones Verified ✓' : '2/3 Zones Verified ✓';
  outfitStepCard?.classList.add('done');
  if (outfitReqBadge) {
    outfitReqBadge.textContent = 'READY ✓';
    outfitReqBadge.classList.add('ok');
  }
  updateCharacterCallsignTag();
  selectLobbyMode(selectedLobbyMode);
}

function stopCalibLoop() {
  calibActive = false;
  if (calibTimer) {
    clearTimeout(calibTimer);
    calibTimer = null;
  }
}

function setCalibUi(ok, msg, scanType = null) {
  calibStatus.textContent = msg;
  calibStatus.classList.toggle('ok', ok);
  calibFrame.classList.toggle('verified', ok);
  calibCaptureBtn.disabled = !ok;
  if (!ok) {
    calibCaptureBtn.textContent = 'WAITING FOR PERSON...';
  } else if (scanType === 'full') {
    calibCaptureBtn.textContent = 'CAPTURE ALL 3 ZONES ✓';
  } else {
    calibCaptureBtn.textContent = 'CAPTURE HEAD + SHIRT ✓';
  }
}

function startCalibLoop() {
  stopCalibLoop();
  calibActive = true;
  verifiedScanResult = null;
  calibConfirmCard.classList.add('hidden');
  calibFrame.classList.remove('hidden');
  calibLiveControls.classList.remove('hidden');
  setCalibUi(false, 'Looking for person in camera...');

  const tick = async () => {
    if (!calibActive) return;
    const res = await detector.detect(videoEl);
    if (!calibActive) return;
    if (res) {
      const check = validateScanCandidate(res.boxes);
      verifiedScanResult = check.ok ? check : null;
      setCalibUi(check.ok, check.message, check.scanType);
      // Show live sampled colors right on the lobby chips & frame while aiming
      if (check.ok && check.signature) {
        if (check.signature.head) swatchHead.style.background = rgbToCss(check.signature.head);
        if (check.signature.shirt) swatchShirt.style.background = rgbToCss(check.signature.shirt);
        if (check.signature.pants) swatchPants.style.background = rgbToCss(check.signature.pants);
      }
    }
    calibTimer = setTimeout(tick, 280);
  };
  tick();
}

async function openOutfitScanner() {
  sound.unlock();
  setStatus('Opening camera & loading YOLO11n verifier...');
  try {
    state.facingMode = 'user';
    await startCamera();
    lobbyOverlay.classList.add('hidden');
    calibOverlay.classList.remove('hidden');
    setCalibUi(false, 'Loading YOLO11n verifier...');

    if (!detector.ready) {
      detector.setInputSize(Number(inputSizeSelect.value));
      await detector.init((s) => setCalibUi(false, s));
    }
    startCalibLoop();
  } catch (err) {
    state.pendingPvpAction = null;
    calibOverlay.classList.add('hidden');
    lobbyOverlay.classList.remove('hidden');
    setStatus(`Scan error: ${err.message || err}`);
  }
}

scanOutfitBtn.addEventListener('click', () => {
  state.pendingPvpAction = null;
  openOutfitScanner();
});

calibFlipBtn.addEventListener('click', async () => {
  state.facingMode = state.facingMode === 'user' ? 'environment' : 'user';
  try { await startCamera(); } catch {}
});

calibCancelBtn.addEventListener('click', () => {
  stopCalibLoop();
  state.pendingPvpAction = null;
  calibOverlay.classList.add('hidden');
  state.facingMode = 'environment';
  if (state.inRoomRescan) {
    state.inRoomRescan = false;
    startCamera().catch(() => {});
    hud.classList.remove('hidden');
    crosshair.classList.remove('hidden');
    blasterRig.classList.remove('hidden');
    startDetectLoop();
    return;
  }
  lobbyOverlay.classList.remove('hidden');
  setStatus('Outfit scan cancelled. Scan required before PvP.');
});

calibCaptureBtn.addEventListener('click', () => {
  if (!verifiedScanResult || !verifiedScanResult.ok) {
    sound.playEmpty();
    return;
  }
  stopCalibLoop();
  pendingConfirmSig = { ...verifiedScanResult.signature };
  prevHead.style.background = rgbToCss(pendingConfirmSig.head);
  prevShirt.style.background = rgbToCss(pendingConfirmSig.shirt);
  if (pendingConfirmSig.pants) {
    prevPants.style.background = rgbToCss(pendingConfirmSig.pants);
    prevPantsLabel.textContent = 'PANTS';
    calibScanPantsBtn.classList.add('hidden');
  } else {
    prevPants.style.background = 'repeating-linear-gradient(45deg,#1e293b,#1e293b 5px,#334155 5px,#334155 10px)';
    prevPantsLabel.textContent = 'PANTS (SKIP)';
    calibScanPantsBtn.classList.remove('hidden');
  }

  calibFrame.classList.add('hidden');
  calibLiveControls.classList.add('hidden');
  calibConfirmCard.classList.remove('hidden');
  calibStatus.textContent = pendingConfirmSig.pants
    ? 'All 3 zones verified — confirm below'
    : 'Head + Shirt verified — confirm or add Pants';
  calibStatus.classList.add('ok');
  sound.playHit(true);
});

calibScanPantsBtn.addEventListener('click', async () => {
  if (!pendingConfirmSig) return;
  if (state.facingMode === 'user') {
    state.facingMode = 'environment';
    try { await startCamera(); } catch {}
    calibScanPantsBtn.querySelector('span').textContent = 'TAP AGAIN WHILE POINTING AT PANTS';
    calibStatus.textContent = 'Rear camera active — point down at your pants & tap button';
    return;
  }
  const pantsRgb = sampleCenterPatchColor(videoEl);
  if (pantsRgb) {
    pendingConfirmSig.pants = pantsRgb;
    prevPants.style.background = rgbToCss(pantsRgb);
    prevPantsLabel.textContent = 'PANTS ✓';
    calibScanPantsBtn.classList.add('hidden');
    calibStatus.textContent = 'All 3 zones verified — tap LOOKS RIGHT ✓';
    sound.playHit(true);
  }
});

calibRescanBtn.addEventListener('click', () => {
  pendingConfirmSig = null;
  startCalibLoop();
});

calibConfirmBtn.addEventListener('click', () => {
  if (!pendingConfirmSig) return;
  applyCalibratedSwatches(pendingConfirmSig);
  sound.playHit(true);
  calibOverlay.classList.add('hidden');
  state.facingMode = 'environment';
  if (state.ws && state.ws.readyState === 1) {
    state.ws.send(JSON.stringify({ type: 'set_signature', signature: pendingConfirmSig }));
  }

  if (state.inRoomRescan) {
    state.inRoomRescan = false;
    startCamera().catch(() => {});
    hud.classList.remove('hidden');
    crosshair.classList.remove('hidden');
    blasterRig.classList.remove('hidden');
    startDetectLoop();
    pushFeed('OUTFIT UPDATED LIVE!', 'headshot');
    return;
  }

  lobbyOverlay.classList.remove('hidden');
  setStatus('Outfit verified & locked!');

  // If user clicked Create/Join Room before scanning, continue straight into the room!
  const next = state.pendingPvpAction;
  state.pendingPvpAction = null;
  if (next?.type === 'create') {
    launchCreateRoom();
  } else if (next?.type === 'join' && next.code) {
    joinRoomByCode(next.code);
  }
});

respawnActionBtn.addEventListener('click', () => {
  if (state.mode === 'drones') {
    state.kills = 0;
    enterArena();
    spawnDroneWave(1);
  }
});

function stopAutoFire() {
  state.firingHeld = false;
  if (state.fireInterval) {
    clearInterval(state.fireInterval);
    state.fireInterval = null;
  }
}

function triggerFireStart(e) {
  if (controlsEditor.isEditing()) return;
  e.preventDefault();
  stopAutoFire();

  if (state.fireMode === 'SINGLE') {
    handleFire();
    return;
  }

  if (state.fireMode === 'BURST') {
    handleFire();
    const gap = state.mode === 'pvp' ? 290 : 155;
    setTimeout(() => { if (state.inGame) handleFire(); }, gap);
    setTimeout(() => { if (state.inGame) handleFire(); }, gap * 2);
    return;
  }

  // AUTO mode: hold to fire continuously
  handleFire();
  state.firingHeld = true;
  const interval = state.mode === 'pvp' ? 295 : 160;
  state.fireInterval = setInterval(() => {
    if (state.firingHeld && state.inGame) handleFire();
    else stopAutoFire();
  }, interval);
}

for (const trigger of [fireBtn, fireLeftBtn]) {
  if (!trigger) continue;
  trigger.addEventListener('pointerdown', triggerFireStart);
  trigger.addEventListener('pointerup', stopAutoFire);
  trigger.addEventListener('pointercancel', stopAutoFire);
  trigger.addEventListener('pointerleave', stopAutoFire);
}

reloadBtn.addEventListener('click', () => {
  if (!controlsEditor.isEditing()) reloadAmmo();
});

for (const chip of weaponChips) {
  chip.addEventListener('click', () => selectWeapon(chip.dataset.weapon, false));
}

weaponCycleBtn?.addEventListener('click', () => {
  if (controlsEditor.isEditing()) return;
  const idx = (WEAPON_IDS.indexOf(state.weaponId) + 1) % WEAPON_IDS.length;
  selectWeapon(WEAPON_IDS[idx], true);
  pushFeed(`EQUIPPED ${getWeapon(state.weaponId).name}`, 'headshot');
});

scopeBtn?.addEventListener('click', () => {
  if (!controlsEditor.isEditing()) setScoped(!state.scoped);
});

fireModeBtn?.addEventListener('click', cycleFireMode);
medkitBtn?.addEventListener('click', startMedkitHeal);

// Open PUBG Controls Customizer from Lobby OR In-Game Leaderboard
openControlsBtn?.addEventListener('click', () => {
  lobbyOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  crosshair.classList.remove('hidden');
  controlsEditor.open({
    onClose: () => {
      hud.classList.add('hidden');
      crosshair.classList.add('hidden');
      lobbyOverlay.classList.remove('hidden');
      setStatus('Custom PUBG controls saved!');
    },
  });
});

lbControlsBtn?.addEventListener('click', () => {
  closeLeaderboard();
  stopAutoFire();
  controlsEditor.open({
    onClose: () => {
      pushFeed('CONTROLS LAYOUT SAVED!', 'headshot');
    },
  });
});

flipCamBtn.addEventListener('click', async () => {
  state.facingMode = state.facingMode === 'environment' ? 'user' : 'environment';
  try { await startCamera(); } catch {}
});

boxesBtn.addEventListener('click', () => {
  state.showBoxes = !state.showBoxes;
  boxesBtn.classList.toggle('off', !state.showBoxes);
});

muteBtn.addEventListener('click', () => {
  sound.muted = !sound.muted;
  soundOnIcon.classList.toggle('hidden', sound.muted);
  soundOffIcon.classList.toggle('hidden', !sound.muted);
});

exitBtn.addEventListener('click', exitToLobby);

leaderboardBtn.addEventListener('click', openLeaderboard);
scorePill.addEventListener('click', () => {
  if (state.mode === 'pvp') openLeaderboard();
});
lbCloseBtn.addEventListener('click', closeLeaderboard);
lbResumeBtn.addEventListener('click', closeLeaderboard);
lbResetBtn.addEventListener('click', () => {
  if (state.ws && state.ws.readyState === 1) {
    state.ws.send(JSON.stringify({ type: 'reset_match' }));
  }
});
lbShareBtn.addEventListener('click', shareRoomInviteLink);

lbRescanBtn?.addEventListener('click', () => {
  closeLeaderboard();
  stopDetectLoop();
  hud.classList.add('hidden');
  crosshair.classList.add('hidden');
  blasterRig.classList.add('hidden');
  state.inRoomRescan = true;
  openOutfitScanner();
});

lbTeamBtn?.addEventListener('click', () => {
  if (state.ws && state.ws.readyState === 1 && state.matchMode === 'teams') {
    const nextTeam = state.myTeam === 'red' ? 'blue' : 'red';
    state.ws.send(JSON.stringify({ type: 'set_team', team: nextTeam }));
    pushFeed(`SWITCHED TO ${nextTeam.toUpperCase()} TEAM`);
  }
});

victoryRematchBtn?.addEventListener('click', () => {
  if (state.ws && state.ws.readyState === 1) {
    state.ws.send(JSON.stringify({ type: 'reset_match' }));
  }
});

victoryLobbyBtn?.addEventListener('click', exitToLobby);

roomPill.addEventListener('click', () => {
  if (state.roomCode) {
    shareRoomInviteLink();
  }
});

// Touch-drag fallback for desktop / non-gyro fine aim in Drone mode
let dragActive = false;
let dragLastX = 0;
let dragLastY = 0;
window.addEventListener('pointerdown', (e) => {
  if (!state.inGame || state.mode !== 'drones') return;
  if (e.target.closest('button')) return;
  dragActive = true;
  dragLastX = e.clientX;
  dragLastY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!dragActive || !state.inGame || state.mode !== 'drones') return;
  const dx = e.clientX - dragLastX;
  const dy = e.clientY - dragLastY;
  dragLastX = e.clientX;
  dragLastY = e.clientY;
  state.pose.yaw = (state.pose.yaw - dx * 0.22 + 360) % 360;
  state.pose.pitch = Math.max(-55, Math.min(55, state.pose.pitch + dy * 0.22));
});
window.addEventListener('pointerup', () => { dragActive = false; });

window.addEventListener('keydown', (e) => {
  if (!state.inGame) return;
  if (e.code === 'Tab' && state.mode === 'pvp') {
    e.preventDefault();
    if (leaderboardOverlay.classList.contains('hidden')) openLeaderboard();
    else closeLeaderboard();
    return;
  }
  if (e.code === 'Escape' && !leaderboardOverlay.classList.contains('hidden')) {
    closeLeaderboard();
    return;
  }
  if (e.code === 'Space') { e.preventDefault(); handleFire(); }
  if (e.code === 'KeyR') reloadAmmo();
});
