import { YoloPersonDetector } from './detector.js';
import { sound } from './sound.js';

// ---------- DOM Elements ----------
const videoEl = document.getElementById('camera');
const canvas = document.getElementById('fxCanvas');
const ctx = canvas.getContext('2d');
const damageFlash = document.getElementById('damageFlash');
const blasterRig = document.getElementById('blasterRig');
const crosshair = document.getElementById('crosshair');
const lockLabel = document.getElementById('lockLabel');
const killFeed = document.getElementById('killFeed');

const hud = document.getElementById('hud');
const lobbyOverlay = document.getElementById('lobbyOverlay');
const respawnOverlay = document.getElementById('respawnOverlay');
const respawnMsg = document.getElementById('respawnMsg');
const statusBox = document.getElementById('statusBox');

const playerNameInput = document.getElementById('playerName');
const inputSizeSelect = document.getElementById('inputSizeSelect');
const detectModeSelect = document.getElementById('detectModeSelect');
const roomCodeInput = document.getElementById('roomCodeInput');

const createRoomBtn = document.getElementById('createRoomBtn');
const joinRoomBtn = document.getElementById('joinRoomBtn');
const soloRangeBtn = document.getElementById('soloRangeBtn');

const playerLabel = document.getElementById('playerLabel');
const hpText = document.getElementById('hpText');
const hpSegmentsEl = document.getElementById('hpSegments');
const roomPill = document.getElementById('roomPill');
const scorePill = document.getElementById('scorePill');
const perfPill = document.getElementById('perfPill');
const ammoNum = document.getElementById('ammoNum');
const ammoPipsEl = document.getElementById('ammoPips');

const fireBtn = document.getElementById('fireBtn');
const reloadBtn = document.getElementById('reloadBtn');
const flipCamBtn = document.getElementById('flipCamBtn');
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

// ---------- App State ----------
const detector = new YoloPersonDetector({ inputSize: 320, confThreshold: 0.35 });

const state = {
  inGame: false,
  mode: 'solo', // 'solo' | 'pvp'
  detectMode: 'live', // 'live' | 'trigger'
  facingMode: 'environment',
  showBoxes: true,
  stream: null,

  // Player
  playerId: null,
  playerName: 'Striker',
  hp: 100,
  maxHp: 100,
  alive: true,
  kills: 0,
  ammo: 12,
  maxAmmo: 12,
  reloading: false,

  // Multiplayer
  ws: null,
  roomCode: null,
  roomPlayers: [],

  // Detection & VFX
  lastBoxes: [],
  lockedTarget: null,
  lasers: [],
  sparks: [],
  popups: [],
  recoil: 0,
  lastFireMs: 0,
  firingHeld: false,
  fireInterval: null,

  // 3D World-Anchored Solo Drones (Gyro + Step-Forward AR without ARCore)
  drones: [],
  cameraPose: {
    yaw: 0,         // degrees 0..360 (smoothed)
    pitch: 0,       // degrees -90..90 (0 = level horizon)
    targetYaw: 0,
    targetPitch: 0,
    gyroReady: false,
    x: 0,           // player virtual world X (meters)
    z: 0,           // player virtual world Z (meters)
    lastStepMs: 0,
    prevAccelMag: 9.8,
  },
};

// ---------- Canvas Resize ----------
function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// ---------- Helpers ----------
function setStatus(msg) {
  statusBox.textContent = msg;
}

function pushFeed(text, kind = '') {
  const el = document.createElement('div');
  el.className = `feed-item ${kind}`;
  el.textContent = text;
  killFeed.prepend(el);
  while (killFeed.children.length > 3) {
    killFeed.lastChild.remove();
  }
  setTimeout(() => el.remove(), 3500);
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
  for (let i = 0; i < 12; i++) {
    ammoPipNodes[i].classList.toggle('on', !state.reloading && i < state.ammo);
  }

  scorePill.innerHTML = `<strong>${state.kills}</strong> KILLS`;

  if (state.mode === 'pvp' && state.roomCode) {
    const count = state.roomPlayers.length;
    roomPill.textContent = `ROOM ${state.roomCode} • ${count}P`;
  } else {
    roomPill.textContent = 'SOLO RANGE';
  }
}

function getMuzzleScreenPos() {
  const rect = blasterRig.getBoundingClientRect();
  if (rect.width > 0) {
    return {
      x: rect.left + rect.width * 0.22,
      y: rect.top + rect.height * 0.16,
    };
  }
  return { x: window.innerWidth * 0.58, y: window.innerHeight - 120 };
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

  const constraints = {
    audio: false,
    video: {
      facingMode: { ideal: state.facingMode },
      width: { ideal: 640, max: 960 },
      height: { ideal: 480, max: 720 },
      frameRate: { ideal: 30, max: 30 },
    },
  };

  state.stream = await navigator.mediaDevices.getUserMedia(constraints);
  videoEl.srcObject = state.stream;
  await videoEl.play();
}

function wrapDeg180(deg) {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  return d;
}

function initMotionSensors() {
  const pose = state.cameraPose;
  if (pose._bound) return;
  pose._bound = true;

  const onOrientation = (e) => {
    if (e.alpha == null || e.beta == null) return;
    // Portrait phone held upright: alpha = compass yaw, beta ~ 90 is level horizon
    const screenAngle = (window.screen?.orientation?.angle ?? window.orientation ?? 0);
    let rawYaw = e.alpha;
    let rawPitch = e.beta - 90;

    if (screenAngle === 90) {
      rawPitch = -(e.gamma || 0) - 90;
    } else if (screenAngle === -90 || screenAngle === 270) {
      rawPitch = (e.gamma || 0) - 90;
    }

    if (!pose.gyroReady) {
      pose.yaw = rawYaw;
      pose.pitch = Math.max(-75, Math.min(75, rawPitch));
      pose.gyroReady = true;
    }
    pose.targetYaw = rawYaw;
    pose.targetPitch = Math.max(-75, Math.min(75, rawPitch));
  };

  // Step / forward-walk detector using accelerometer peaks (moves player forward along aim yaw)
  const onMotion = (e) => {
    if (!state.inGame || state.mode !== 'solo') return;
    const acc = e.accelerationIncludingGravity || e.acceleration;
    if (!acc) return;
    const ax = acc.x || 0;
    const ay = acc.y || 0;
    const az = acc.z || 0;
    const mag = Math.hypot(ax, ay, az);
    const delta = Math.abs(mag - pose.prevAccelMag);
    pose.prevAccelMag = pose.prevAccelMag * 0.8 + mag * 0.2;

    const now = performance.now();
    // Detect walking stride impulse (~1.8+ m/s^2 peak, debounced 360ms)
    if (delta > 1.85 && now - pose.lastStepMs > 360) {
      pose.lastStepMs = now;
      const stepMeters = 0.65;
      const rad = (pose.yaw * Math.PI) / 180;
      // Move player world position forward in the direction the camera is facing
      pose.x += Math.sin(rad) * stepMeters;
      pose.z += Math.cos(rad) * stepMeters;
    }
  };

  const attach = () => {
    window.addEventListener('deviceorientation', onOrientation, true);
    window.addEventListener('devicemotion', onMotion, true);
  };

  // iOS 13+ requires permission inside a user gesture
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then((res) => {
      if (res === 'granted') attach();
    }).catch(() => {});
  } else {
    attach();
  }
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    DeviceMotionEvent.requestPermission().catch(() => {});
  }
}

function createDroneAroundPlayer(id, angleOffsetDeg) {
  const pose = state.cameraPose;
  const yawRad = ((pose.yaw + angleOffsetDeg) * Math.PI) / 180;
  const dist = 3.2 + Math.random() * 2.8; // 3.2m .. 6.0m away
  return {
    id,
    wx: pose.x + Math.sin(yawRad) * dist,
    wz: pose.z + Math.cos(yawRad) * dist,
    wy: (Math.random() - 0.5) * 1.4, // height offset in meters
    orbitDir: Math.random() < 0.5 ? 1 : -1,
    orbitSpeed: 0.35 + Math.random() * 0.4, // rad/sec
    approachSpeed: 0.22 + Math.random() * 0.18, // slowly swoops closer
    hp: 50,
    pulse: Math.random() * Math.PI * 2,
    screenX: -999,
    screenY: -999,
    screenR: 24,
    visible: false,
    dist,
    relYaw: 0,
  };
}

function spawnSoloDrones() {
  state.cameraPose.x = 0;
  state.cameraPose.z = 0;
  // Place 1 right in front of you and 2 flanking left/right so you immediately see movement + turn to hunt
  state.drones = [
    createDroneAroundPlayer(1, 0),
    createDroneAroundPlayer(2, -42),
    createDroneAroundPlayer(3, 46),
  ];
}

// ---------- WebSocket Multiplayer ----------
function connectWs() {
  return new Promise((resolve, reject) => {
    if (state.ws && state.ws.readyState === 1) {
      resolve(state.ws);
      return;
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}`);
    state.ws = ws;

    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error('Could not connect to game server.'));
    ws.onclose = () => {
      if (state.inGame && state.mode === 'pvp') {
        pushFeed('Disconnected from room', 'danger');
      }
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      handleServerMessage(msg);
    };
  });
}

function syncRoomState(room) {
  if (!room) return;
  state.roomCode = room.code;
  state.roomPlayers = room.players || [];
  const me = state.roomPlayers.find((p) => p.id === state.playerId);
  if (me) {
    state.hp = me.hp;
    state.maxHp = me.maxHp;
    state.alive = me.alive;
    state.kills = me.kills;
  }
  updateHud();
}

function handleServerMessage(msg) {
  if (msg.type === 'welcome') {
    state.playerId = msg.playerId;
  } else if (msg.type === 'joined') {
    state.playerId = msg.playerId;
    syncRoomState(msg.room);
    enterArena();
    pushFeed(`ROOM ${msg.room.code} READY`);
  } else if (msg.type === 'room_state') {
    syncRoomState(msg.room);
  } else if (msg.type === 'error') {
    setStatus(msg.message);
  } else if (msg.type === 'hit_event') {
    syncRoomState(msg.room);
    if (msg.targetId === state.playerId) {
      sound.playDamage();
      damageFlash.classList.add('active');
      setTimeout(() => damageFlash.classList.remove('active'), 180);
      pushFeed(`${msg.shooterName.toUpperCase()} HIT YOU (-${msg.damage})`, 'danger');
      if (msg.eliminated) {
        respawnMsg.textContent = `Tagged by ${msg.shooterName}. Respawning in 3s...`;
        respawnOverlay.classList.remove('hidden');
      }
    } else if (msg.shooterId === state.playerId) {
      sound.playHit(msg.isHeadshot);
      spawnPopup(
        window.innerWidth * 0.5 + 34,
        window.innerHeight * 0.44,
        `+${msg.damage}`,
        msg.isHeadshot ? 'CRIT' : 'HIT',
        msg.isHeadshot ? '#ffb020' : '#22d3ee'
      );
      if (msg.eliminated) {
        pushFeed(
          `${msg.shooterName.toUpperCase()} → ${msg.targetName.toUpperCase()}${msg.isHeadshot ? ' (HEADSHOT)' : ''}`,
          msg.isHeadshot ? 'headshot' : ''
        );
      }
    } else if (msg.eliminated) {
      pushFeed(`${msg.shooterName.toUpperCase()} → ${msg.targetName.toUpperCase()}`);
    }
  } else if (msg.type === 'respawn') {
    syncRoomState(msg.room);
    if (msg.playerId === state.playerId) {
      respawnOverlay.classList.add('hidden');
      pushFeed('RESPAWNED — BACK IN ACTION');
    }
  } else if (msg.type === 'match_reset') {
    syncRoomState(msg.room);
    respawnOverlay.classList.add('hidden');
    pushFeed('MATCH RESET');
  }
}

// ---------- Shooting & Hit Detection ----------
function spawnPopup(x, y, mainText, subText, color) {
  state.popups.push({ x, y, mainText, subText, color, alpha: 1, vy: -38 });
}

function spawnSparks(x, y, color) {
  for (let i = 0; i < 8; i++) {
    const ang = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
    const spd = 70 + Math.random() * 110;
    state.sparks.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      color,
      alpha: 1,
    });
  }
}

function reloadAmmo() {
  if (state.reloading || state.ammo === state.maxAmmo) return;
  state.reloading = true;
  sound.playReload();
  updateHud();
  setTimeout(() => {
    state.ammo = state.maxAmmo;
    state.reloading = false;
    updateHud();
  }, 850);
}

async function handleFire() {
  if (!state.inGame || !state.alive || state.reloading) return;
  const now = performance.now();
  if (now - state.lastFireMs < 155) return; // smooth 6.4 shots/sec cadence
  state.lastFireMs = now;
  sound.unlock();

  if (state.ammo <= 0) {
    sound.playEmpty();
    reloadAmmo();
    return;
  }

  state.ammo -= 1;
  state.recoil = 1.0; // spring-driven in requestAnimationFrame for silky 60fps recoil
  sound.playLaser();
  updateHud();

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cx = vw * 0.5;
  const cy = vh * 0.5;
  const muzzle = getMuzzleScreenPos();

  state.lasers.push({
    x1: muzzle.x,
    y1: muzzle.y,
    x2: cx,
    y2: cy,
    alpha: 1,
    hit: false,
  });
  const laser = state.lasers[state.lasers.length - 1];

  if (state.detectMode === 'trigger') {
    const res = await detector.detect(videoEl);
    if (res) {
      state.lastBoxes = res.boxes;
      perfPill.textContent = `${res.inferenceMs}ms`;
    }
  }

  const hitPerson = detector.checkCrosshairHit(state.lastBoxes, videoEl, vw, vh, 0.045);

  if (hitPerson) {
    laser.hit = true;
    spawnSparks(cx, cy, hitPerson.isHeadshot ? '#ffb020' : '#22d3ee');
    if (state.mode === 'pvp' && state.ws && state.ws.readyState === 1) {
      state.ws.send(JSON.stringify({
        type: 'shoot_hit',
        isHeadshot: hitPerson.isHeadshot,
        confidence: hitPerson.score,
        targetRgb: hitPerson.torsoRgb,
      }));
    } else {
      const dmg = hitPerson.isHeadshot ? 50 : 25;
      state.kills += 1;
      sound.playHit(hitPerson.isHeadshot);
      spawnPopup(
        cx + 36,
        cy - 36,
        `+${dmg}`,
        hitPerson.isHeadshot ? 'CRIT' : 'HIT',
        hitPerson.isHeadshot ? '#ffb020' : '#22d3ee'
      );
      pushFeed(
        `${state.playerName.toUpperCase()} → TARGET${hitPerson.isHeadshot ? ' (HEADSHOT)' : ''}`,
        hitPerson.isHeadshot ? 'headshot' : ''
      );
      updateHud();
    }
    return;
  }

  if (state.mode === 'solo') {
    for (let idx = 0; idx < state.drones.length; idx++) {
      const d = state.drones[idx];
      if (!d.visible) continue;
      const dx = d.screenX - cx;
      const dy = d.screenY - cy;
      if (Math.hypot(dx, dy) <= d.screenR + 24) {
        laser.hit = true;
        d.hp -= 25;
        sound.playHit(d.hp <= 0);
        spawnSparks(cx, cy, '#34d399');
        if (d.hp <= 0) {
          state.kills += 1;
          spawnPopup(cx + 34, cy - 30, '+50', 'DRONE', '#34d399');
          pushFeed(`${state.playerName.toUpperCase()} → DRONE DOWN (${d.dist.toFixed(1)}m)`);
          // Respawn a fresh drone flanking at a new angle
          const newAngle = (Math.random() < 0.5 ? -1 : 1) * (35 + Math.random() * 85);
          state.drones[idx] = createDroneAroundPlayer(d.id, newAngle);
        } else {
          spawnPopup(cx + 34, cy - 30, '+25', 'HIT', '#22d3ee');
        }
        updateHud();
        break;
      }
    }
  }
}

// ---------- Detection Loop ----------
let detectTimer = null;
function startDetectLoop() {
  stopDetectLoop();
  if (state.detectMode !== 'live') return;

  const tick = async () => {
    if (!state.inGame || state.detectMode !== 'live') return;
    const res = await detector.detect(videoEl);
    if (res) {
      state.lastBoxes = res.boxes;
      perfPill.textContent = `${res.inferenceMs}ms`;
      const hit = detector.checkCrosshairHit(res.boxes, videoEl, window.innerWidth, window.innerHeight, 0.045);
      state.lockedTarget = hit;
      crosshair.classList.toggle('locked', Boolean(hit));
      crosshair.classList.toggle('headshot', Boolean(hit && hit.isHeadshot));
      lockLabel.classList.toggle('show', Boolean(hit));
      lockLabel.classList.toggle('headshot', Boolean(hit && hit.isHeadshot));
      lockLabel.textContent = hit?.isHeadshot ? 'HEADSHOT LOCK' : 'TARGET LOCKED';
    }
    detectTimer = setTimeout(tick, 200);
  };
  tick();
}

function stopDetectLoop() {
  if (detectTimer) {
    clearTimeout(detectTimer);
    detectTimer = null;
  }
}

// ---------- Render Loop (Lightweight 2D Canvas) ----------
let lastFrameTime = performance.now();
function renderLoop(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  ctx.clearRect(0, 0, vw, vh);

  if (state.inGame) {
    // 0. Smooth 60 FPS Spring-Damped Blaster & Crosshair Recoil (zero setTimeout jitter)
    if (state.recoil > 0.005) {
      state.recoil = Math.max(0, state.recoil - dt * 8.5);
      const r = state.recoil;
      blasterRig.style.animation = 'none';
      blasterRig.style.transform = `translate3d(${(r * 10).toFixed(1)}px, ${(r * 22).toFixed(1)}px, 0) rotate(${(r * 6.5).toFixed(2)}deg) scale(${(1 + r * 0.04).toFixed(3)})`;
      blasterRig.classList.toggle('recoil', r > 0.45);
      crosshair.style.transform = `translate(-50%, -50%) scale(${(1 + r * 0.24).toFixed(3)})`;
    } else if (blasterRig.style.transform) {
      blasterRig.style.transform = '';
      blasterRig.style.animation = '';
      blasterRig.classList.remove('recoil');
      crosshair.style.transform = '';
    }
    // 1. Tactical Target Brackets + Warm Amber Headshot Zone
    if (state.showBoxes && state.lastBoxes.length > 0 && videoEl.videoWidth > 0) {
      for (const b of state.lastBoxes) {
        const sb = detector.mapBoxToViewport(b, videoEl, vw, vh);
        const w = sb.sx2 - sb.sx1;
        const h = sb.sy2 - sb.sy1;
        const corner = Math.min(24, w * 0.22, h * 0.22);
        const headH = h * 0.24;

        // Subtle warm amber headshot zone tint
        const headGrad = ctx.createLinearGradient(0, sb.sy1, 0, sb.sy1 + headH);
        headGrad.addColorStop(0, 'rgba(255, 176, 32, 0.16)');
        headGrad.addColorStop(1, 'rgba(255, 176, 32, 0.04)');
        ctx.fillStyle = headGrad;
        ctx.fillRect(sb.sx1, sb.sy1, w, headH);

        // Dashed amber headshot line
        ctx.strokeStyle = 'rgba(255, 176, 32, 0.75)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(sb.sx1 + 4, sb.sy1 + headH);
        ctx.lineTo(sb.sx2 - 4, sb.sy1 + headH);
        ctx.stroke();
        ctx.setLineDash([]);

        // Glowing electric cyan corner brackets (zero shadowBlur for 60 FPS mobile)
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(sb.sx1, sb.sy1 + corner); ctx.lineTo(sb.sx1, sb.sy1); ctx.lineTo(sb.sx1 + corner, sb.sy1);
        ctx.moveTo(sb.sx2 - corner, sb.sy1); ctx.lineTo(sb.sx2, sb.sy1); ctx.lineTo(sb.sx2, sb.sy1 + corner);
        ctx.moveTo(sb.sx1, sb.sy2 - corner); ctx.lineTo(sb.sx1, sb.sy2); ctx.lineTo(sb.sx1 + corner, sb.sy2);
        ctx.moveTo(sb.sx2 - corner, sb.sy2); ctx.lineTo(sb.sx2, sb.sy2); ctx.lineTo(sb.sx2, sb.sy2 - corner);
        ctx.stroke();

        // Compact floating LOCKED badge
        const tag = `LOCKED ${Math.round(b.score * 100)}%`;
        const tagW = 86;
        const tagY = Math.max(4, sb.sy1 - 24);
        ctx.fillStyle = 'rgba(9, 14, 23, 0.8)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(sb.sx1, tagY, tagW, 19, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#e2e8f0';
        ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(tag, sb.sx1 + 7, tagY + 13);
      }
    }

    // 2. 3D World-Anchored Solo Drones (Gyro + Step-Approach AR)
    if (state.mode === 'solo') {
      const pose = state.cameraPose;
      if (pose.gyroReady) {
        const dYaw = wrapDeg180(pose.targetYaw - pose.yaw);
        pose.yaw = (pose.yaw + dYaw * Math.min(1, dt * 12) + 360) % 360;
        pose.pitch += (pose.targetPitch - pose.pitch) * Math.min(1, dt * 12);
      }

      const hFov = 62; // horizontal FOV in degrees
      const vFov = hFov * (vh / Math.max(1, vw));
      let nearestOffscreen = null;

      for (const d of state.drones) {
        d.pulse += dt * 4.2;

        // Vector from player world pos to drone
        let rx = d.wx - pose.x;
        let rz = d.wz - pose.z;
        let dist = Math.hypot(rx, rz);

        // Orbit around player + gently swoop closer (stays between 1.6m and 7.5m)
        const curAngle = Math.atan2(rx, rz);
        const nextAngle = curAngle + d.orbitDir * d.orbitSpeed * dt;
        const targetDist = Math.max(1.6, Math.min(7.5, dist - d.approachSpeed * dt));
        if (targetDist <= 1.75) {
          // Swoop back out after buzzing close
          d.approachSpeed = -0.55;
        } else if (targetDist >= 5.8 && d.approachSpeed < 0) {
          d.approachSpeed = 0.24 + Math.random() * 0.16;
        }
        d.wx = pose.x + Math.sin(nextAngle) * targetDist;
        d.wz = pose.z + Math.cos(nextAngle) * targetDist;
        d.wy = Math.sin(d.pulse * 0.6) * 0.65;

        rx = d.wx - pose.x;
        rz = d.wz - pose.z;
        dist = Math.max(0.8, Math.hypot(rx, rz));
        d.dist = dist;

        // Convert world direction to relative camera yaw/pitch
        const worldYawDeg = (Math.atan2(rx, rz) * 180) / Math.PI;
        const relYaw = wrapDeg180(worldYawDeg - pose.yaw);
        const worldPitchDeg = (Math.atan2(d.wy, dist) * 180) / Math.PI;
        const relPitch = worldPitchDeg - pose.pitch;
        d.relYaw = relYaw;

        // Project to screen coordinates
        const sx = vw * 0.5 + (relYaw / (hFov * 0.5)) * (vw * 0.5);
        const sy = vh * 0.5 - (relPitch / (vFov * 0.5)) * (vh * 0.5);
        // Perspective scale: closer drones appear dramatically larger!
        const r = Math.max(14, Math.min(68, (115 / dist) + Math.sin(d.pulse) * 2.5));

        d.screenX = sx;
        d.screenY = sy;
        d.screenR = r;
        d.visible = Math.abs(relYaw) < hFov * 0.62 && Math.abs(relPitch) < vFov * 0.62;

        if (!d.visible) {
          if (!nearestOffscreen || dist < nearestOffscreen.dist) {
            nearestOffscreen = d;
          }
          continue;
        }

        // Draw layered holographic AR drone
        ctx.save();
        ctx.translate(sx, sy);

        // Outer rotating rotor ring
        ctx.strokeStyle = d.hp <= 25 ? '#ffb020' : '#ff3b5c';
        ctx.lineWidth = Math.max(2, r * 0.08);
        ctx.beginPath();
        ctx.arc(0, 0, r, d.pulse, d.pulse + Math.PI * 1.45);
        ctx.stroke();

        // Inner wing brackets
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-r * 1.15, -r * 0.25); ctx.lineTo(-r * 0.72, 0); ctx.lineTo(-r * 1.15, r * 0.25);
        ctx.moveTo(r * 1.15, -r * 0.25); ctx.lineTo(r * 0.72, 0); ctx.lineTo(r * 1.15, r * 0.25);
        ctx.stroke();

        // Glowing eye core
        ctx.fillStyle = 'rgba(255, 59, 92, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(4, r * 0.18), 0, Math.PI * 2);
        ctx.fill();

        // Distance readout below drone
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(9, 14, 23, 0.78)';
        ctx.fillRect(-26, r + 6, 52, 16);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${dist.toFixed(1)}m`, 0, r + 17);
        ctx.restore();
      }

      // Edge-of-screen radar cue when a drone is outside your current view
      if (nearestOffscreen) {
        const isRight = nearestOffscreen.relYaw > 0;
        const ex = isRight ? vw - 18 : 18;
        const ey = vh * 0.5;
        ctx.save();
        ctx.fillStyle = 'rgba(255, 59, 92, 0.9)';
        ctx.font = '800 11px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = isRight ? 'right' : 'left';
        ctx.fillText(
          isRight ? `DRONE ${nearestOffscreen.dist.toFixed(1)}m ▶` : `◀ DRONE ${nearestOffscreen.dist.toFixed(1)}m`,
          ex,
          ey
        );
        ctx.restore();
      }
    }

    // 3. Laser Beams (Zero shadowBlur — fast multi-pass glow for locked 60 FPS on mobile)
    for (let i = state.lasers.length - 1; i >= 0; i--) {
      const l = state.lasers[i];
      l.alpha -= dt * 6.5;
      if (l.alpha <= 0) {
        state.lasers.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.lineCap = 'round';

      // Soft outer halo
      ctx.globalAlpha = l.alpha * 0.28;
      ctx.strokeStyle = l.hit ? '#ffb020' : '#22d3ee';
      ctx.lineWidth = 16 * l.alpha;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();

      // Mid plasma beam
      ctx.globalAlpha = l.alpha * 0.85;
      ctx.strokeStyle = l.hit ? '#38bdf8' : '#22d3ee';
      ctx.lineWidth = 6.5 * l.alpha;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();

      // Bright white core
      ctx.globalAlpha = l.alpha;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4 * l.alpha;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();

      // Impact ring
      const rad = (1 - l.alpha) * 24 + 8;
      ctx.globalAlpha = l.alpha * 0.85;
      ctx.strokeStyle = l.hit ? '#ffb020' : '#22d3ee';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(l.x2, l.y2, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Impact Sparks
    for (let i = state.sparks.length - 1; i >= 0; i--) {
      const s = state.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.alpha -= dt * 3.2;
      if (s.alpha <= 0) {
        state.sparks.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. Two-Line Crit / Hit Popups
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const p = state.popups[i];
      p.y += p.vy * dt;
      p.alpha -= dt * 1.35;
      if (p.alpha <= 0) {
        state.popups.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = p.color;
      ctx.font = '900 22px ui-monospace, SFMono-Regular, monospace';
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
async function prepareEngine() {
  state.playerName = playerNameInput.value.trim() || 'Striker';
  state.detectMode = detectModeSelect.value;
  detector.setInputSize(Number(inputSizeSelect.value));

  createRoomBtn.disabled = true;
  joinRoomBtn.disabled = true;
  soloRangeBtn.disabled = true;

  try {
    setStatus('Requesting camera permission...');
    await startCamera();

    if (!detector.ready) {
      await detector.init((s) => setStatus(s));
    }
    return true;
  } catch (err) {
    setStatus(`Error: ${err.message || err}`);
    createRoomBtn.disabled = false;
    joinRoomBtn.disabled = false;
    soloRangeBtn.disabled = false;
    return false;
  }
}

function enterArena() {
  state.inGame = true;
  state.hp = 100;
  state.alive = true;
  state.ammo = state.maxAmmo;
  state.reloading = false;
  lobbyOverlay.classList.add('hidden');
  respawnOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  crosshair.classList.remove('hidden');
  blasterRig.classList.remove('hidden');
  createRoomBtn.disabled = false;
  joinRoomBtn.disabled = false;
  soloRangeBtn.disabled = false;
  updateHud();
  startDetectLoop();
}

function exitToLobby() {
  state.inGame = false;
  stopDetectLoop();
  hud.classList.add('hidden');
  crosshair.classList.add('hidden');
  blasterRig.classList.add('hidden');
  lockLabel.classList.remove('show');
  respawnOverlay.classList.add('hidden');
  lobbyOverlay.classList.remove('hidden');
  if (state.ws) {
    state.ws.close();
    state.ws = null;
  }
  setStatus('Back in lobby. Ready to play.');
}

// ---------- UI Event Listeners ----------
soloRangeBtn.addEventListener('click', async () => {
  sound.unlock();
  initMotionSensors();
  const ok = await prepareEngine();
  if (!ok) return;
  state.mode = 'solo';
  state.kills = 0;
  spawnSoloDrones();
  enterArena();
  pushFeed('TURN & WALK TO HUNT 3D DRONES');
});

createRoomBtn.addEventListener('click', async () => {
  sound.unlock();
  const ok = await prepareEngine();
  if (!ok) return;
  state.mode = 'pvp';
  setStatus('Creating multiplayer room...');
  try {
    const ws = await connectWs();
    ws.send(JSON.stringify({ type: 'create_room', name: state.playerName }));
  } catch (err) {
    setStatus(err.message);
    createRoomBtn.disabled = false;
    joinRoomBtn.disabled = false;
    soloRangeBtn.disabled = false;
  }
});

joinRoomBtn.addEventListener('click', async () => {
  const code = roomCodeInput.value.trim().toUpperCase();
  if (code.length < 4) {
    setStatus('Enter a 4-letter room code first.');
    return;
  }
  sound.unlock();
  const ok = await prepareEngine();
  if (!ok) return;
  state.mode = 'pvp';
  setStatus(`Joining room ${code}...`);
  try {
    const ws = await connectWs();
    ws.send(JSON.stringify({ type: 'join_room', code, name: state.playerName }));
  } catch (err) {
    setStatus(err.message);
    createRoomBtn.disabled = false;
    joinRoomBtn.disabled = false;
    soloRangeBtn.disabled = false;
  }
});

function stopAutoFire() {
  state.firingHeld = false;
  if (state.fireInterval) {
    clearInterval(state.fireInterval);
    state.fireInterval = null;
  }
}

fireBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  handleFire();
  stopAutoFire();
  state.firingHeld = true;
  state.fireInterval = setInterval(() => {
    if (state.firingHeld && state.inGame) handleFire();
    else stopAutoFire();
  }, 170);
});
fireBtn.addEventListener('pointerup', stopAutoFire);
fireBtn.addEventListener('pointercancel', stopAutoFire);
fireBtn.addEventListener('pointerleave', stopAutoFire);

reloadBtn.addEventListener('click', reloadAmmo);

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

roomPill.addEventListener('click', () => {
  if (state.roomCode && navigator.clipboard) {
    navigator.clipboard.writeText(state.roomCode).catch(() => {});
    pushFeed(`COPIED ROOM CODE: ${state.roomCode}`);
  }
});

window.addEventListener('keydown', (e) => {
  if (!state.inGame) return;
  if (e.code === 'Space') { e.preventDefault(); handleFire(); }
  if (e.code === 'KeyR') reloadAmmo();
});
