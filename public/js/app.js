import { YoloPersonDetector } from './detector.js';
import { sound } from './sound.js';

// ---------- DOM Elements ----------
const videoEl = document.getElementById('camera');
const canvas = document.getElementById('fxCanvas');
const ctx = canvas.getContext('2d');
const damageFlash = document.getElementById('damageFlash');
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
const hpFill = document.getElementById('hpFill');
const roomPill = document.getElementById('roomPill');
const scorePill = document.getElementById('scorePill');
const perfPill = document.getElementById('perfPill');
const ammoNum = document.getElementById('ammoNum');

const fireBtn = document.getElementById('fireBtn');
const reloadBtn = document.getElementById('reloadBtn');
const flipCamBtn = document.getElementById('flipCamBtn');
const boxesBtn = document.getElementById('boxesBtn');
const muteBtn = document.getElementById('muteBtn');
const exitBtn = document.getElementById('exitBtn');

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
  popups: [],
  recoilAmt: 0,

  // Solo Gyro Drones
  drones: [],
  gyro: { yaw: 0, pitch: 0, active: false },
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
  while (killFeed.children.length > 4) {
    killFeed.lastChild.remove();
  }
  setTimeout(() => el.remove(), 3500);
}

function updateHud() {
  playerLabel.textContent = state.playerName.toUpperCase();
  hpText.textContent = `${state.hp} HP`;
  hpFill.style.width = `${Math.max(0, Math.min(100, (state.hp / state.maxHp) * 100))}%`;
  hpFill.classList.toggle('low', state.hp <= 35);
  ammoNum.textContent = state.reloading ? '...' : String(state.ammo);
  scorePill.textContent = `KILLS: ${state.kills}`;

  if (state.mode === 'pvp' && state.roomCode) {
    const count = state.roomPlayers.length;
    roomPill.textContent = `ROOM ${state.roomCode} (${count}P)`;
  } else {
    roomPill.textContent = 'SOLO RANGE';
  }
}

// ---------- Camera ----------
async function startCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Camera API unavailable. Open via HTTPS (port 3443) on mobile.');
  }

  // Cap at 640x480 for crisp live view with minimal RAM on 2-3GB devices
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

// ---------- Gyroscope (Solo Drones) ----------
function initGyro() {
  const onOrient = (e) => {
    if (e.alpha == null || e.beta == null) return;
    state.gyro.active = true;
    state.gyro.yaw = e.alpha; // 0..360
    state.gyro.pitch = e.beta; // -180..180
  };
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then((res) => {
      if (res === 'granted') window.addEventListener('deviceorientation', onOrient);
    }).catch(() => {});
  } else {
    window.addEventListener('deviceorientation', onOrient);
  }
}

function spawnSoloDrones() {
  state.drones = [];
  for (let i = 0; i < 3; i++) {
    state.drones.push({
      id: i + 1,
      x: 0.2 + Math.random() * 0.6,
      y: 0.25 + Math.random() * 0.35,
      vx: (Math.random() - 0.5) * 0.14,
      vy: (Math.random() - 0.5) * 0.08,
      hp: 50,
      radius: 26,
      pulse: Math.random() * Math.PI * 2,
    });
  }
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
    pushFeed(`Joined room ${msg.room.code}!`);
  } else if (msg.type === 'room_state') {
    syncRoomState(msg.room);
  } else if (msg.type === 'error') {
    setStatus(msg.message);
  } else if (msg.type === 'hit_event') {
    syncRoomState(msg.room);
    if (msg.targetId === state.playerId) {
      // I got hit!
      sound.playDamage();
      damageFlash.classList.add('active');
      setTimeout(() => damageFlash.classList.remove('active'), 180);
      pushFeed(`${msg.shooterName} hit you (-${msg.damage} HP)`, 'danger');
      if (msg.eliminated) {
        respawnMsg.textContent = `Tagged by ${msg.shooterName}. Respawning in 3s...`;
        respawnOverlay.classList.remove('hidden');
      }
    } else if (msg.shooterId === state.playerId) {
      // My shot connected!
      sound.playHit(msg.isHeadshot);
      const label = msg.isHeadshot ? `HEADSHOT -${msg.damage}` : `HIT -${msg.damage}`;
      spawnPopup(window.innerWidth * 0.5, window.innerHeight * 0.43, label, msg.isHeadshot ? '#f59e0b' : '#22d3ee');
      if (msg.eliminated) {
        pushFeed(`ELIMINATED ${msg.targetName}!`, msg.isHeadshot ? 'headshot' : '');
      }
    } else if (msg.eliminated) {
      pushFeed(`${msg.shooterName} tagged ${msg.targetName}`);
    }
  } else if (msg.type === 'respawn') {
    syncRoomState(msg.room);
    if (msg.playerId === state.playerId) {
      respawnOverlay.classList.add('hidden');
      pushFeed('Respawned! Back in action.');
    }
  } else if (msg.type === 'match_reset') {
    syncRoomState(msg.room);
    respawnOverlay.classList.add('hidden');
    pushFeed('Match reset!');
  }
}

// ---------- Shooting & Hit Detection ----------
function spawnPopup(x, y, text, color) {
  state.popups.push({ x, y, text, color, alpha: 1, vy: -45 });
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
  }, 900);
}

async function handleFire() {
  if (!state.inGame || !state.alive || state.reloading) return;
  sound.unlock();

  if (state.ammo <= 0) {
    sound.playEmpty();
    reloadAmmo();
    return;
  }

  state.ammo -= 1;
  state.recoilAmt = 1;
  sound.playLaser();
  updateHud();

  crosshair.classList.add('recoil');
  setTimeout(() => crosshair.classList.remove('recoil'), 90);

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cx = vw * 0.5;
  const cy = vh * 0.5;

  // Laser beam VFX from blaster muzzle to center crosshair
  state.lasers.push({
    x1: vw * 0.56,
    y1: vh - 68,
    x2: cx,
    y2: cy,
    alpha: 1,
    hit: false,
  });
  const laser = state.lasers[state.lasers.length - 1];

  // If in On-Fire Only mode, run YOLO11n right now on trigger pull!
  let hitPerson = null;
  if (state.detectMode === 'trigger') {
    const res = await detector.detect(videoEl);
    if (res) {
      state.lastBoxes = res.boxes;
      perfPill.textContent = `AI: ${res.inferenceMs} ms`;
    }
  }
  hitPerson = detector.checkCrosshairHit(state.lastBoxes, videoEl, vw, vh, 0.045);

  if (hitPerson) {
    laser.hit = true;
    if (state.mode === 'pvp' && state.ws && state.ws.readyState === 1) {
      state.ws.send(JSON.stringify({
        type: 'shoot_hit',
        isHeadshot: hitPerson.isHeadshot,
        confidence: hitPerson.score,
        targetRgb: hitPerson.torsoRgb,
      }));
    } else {
      // Solo Range hit on real person
      const dmg = hitPerson.isHeadshot ? 50 : 25;
      state.kills += 1;
      sound.playHit(hitPerson.isHeadshot);
      spawnPopup(cx, cy - 35, hitPerson.isHeadshot ? `HEADSHOT +${dmg}` : `PERSON HIT +${dmg}`, hitPerson.isHeadshot ? '#f59e0b' : '#22d3ee');
      pushFeed(hitPerson.isHeadshot ? 'Headshot on target!' : 'Target tagged!', hitPerson.isHeadshot ? 'headshot' : '');
      updateHud();
    }
    return;
  }

  // In Solo mode, also check floating AR drones!
  if (state.mode === 'solo') {
    for (const d of state.drones) {
      const dx = d.x * vw - cx;
      const dy = d.y * vh - cy;
      if (Math.hypot(dx, dy) <= d.radius + 22) {
        laser.hit = true;
        d.hp -= 25;
        sound.playHit(d.hp <= 0);
        if (d.hp <= 0) {
          state.kills += 1;
          spawnPopup(cx, cy - 30, 'DRONE DESTROYED!', '#10b981');
          pushFeed('Drone destroyed!');
          d.x = 0.15 + Math.random() * 0.7;
          d.y = 0.2 + Math.random() * 0.4;
          d.hp = 50;
        } else {
          spawnPopup(cx, cy - 30, 'DRONE -25', '#22d3ee');
        }
        updateHud();
        break;
      }
    }
  }
}

// ---------- Detection Loop (Throttled for Low RAM) ----------
let detectTimer = null;
function startDetectLoop() {
  stopDetectLoop();
  if (state.detectMode !== 'live') return;

  const tick = async () => {
    if (!state.inGame || state.detectMode !== 'live') return;
    const res = await detector.detect(videoEl);
    if (res) {
      state.lastBoxes = res.boxes;
      perfPill.textContent = `AI: ${res.inferenceMs} ms`;
      const hit = detector.checkCrosshairHit(res.boxes, videoEl, window.innerWidth, window.innerHeight, 0.045);
      state.lockedTarget = hit;
      crosshair.classList.toggle('locked', Boolean(hit));
      crosshair.classList.toggle('headshot', Boolean(hit && hit.isHeadshot));
      lockLabel.classList.toggle('show', Boolean(hit));
      lockLabel.classList.toggle('headshot', Boolean(hit && hit.isHeadshot));
      lockLabel.textContent = hit?.isHeadshot ? 'HEADSHOT LOCK' : 'TARGET LOCKED';
    }
    // ~4-5 FPS target (220ms pause between runs keeps phone cool & RAM flat)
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

// ---------- Render Loop (60 FPS lightweight 2D Canvas) ----------
let lastFrameTime = performance.now();
function renderLoop(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  ctx.clearRect(0, 0, vw, vh);

  if (state.inGame) {
    // 1. Tactical Person Target Brackets
    if (state.showBoxes && state.lastBoxes.length > 0 && videoEl.videoWidth > 0) {
      for (const b of state.lastBoxes) {
        const sb = detector.mapBoxToViewport(b, videoEl, vw, vh);
        const w = sb.sx2 - sb.sx1;
        const h = sb.sy2 - sb.sy1;
        const corner = Math.min(20, w * 0.22, h * 0.22);

        ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        // Top-left
        ctx.moveTo(sb.sx1, sb.sy1 + corner); ctx.lineTo(sb.sx1, sb.sy1); ctx.lineTo(sb.sx1 + corner, sb.sy1);
        // Top-right
        ctx.moveTo(sb.sx2 - corner, sb.sy1); ctx.lineTo(sb.sx2, sb.sy1); ctx.lineTo(sb.sx2, sb.sy1 + corner);
        // Bottom-left
        ctx.moveTo(sb.sx1, sb.sy2 - corner); ctx.lineTo(sb.sx1, sb.sy2); ctx.lineTo(sb.sx1 + corner, sb.sy2);
        // Bottom-right
        ctx.moveTo(sb.sx2 - corner, sb.sy2); ctx.lineTo(sb.sx2, sb.sy2); ctx.lineTo(sb.sx2, sb.sy2 - corner);
        ctx.stroke();

        // Subtle headzone line (top 24%)
        const headY = sb.sy1 + h * 0.24;
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(sb.sx1 + 4, headY);
        ctx.lineTo(sb.sx2 - 4, headY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Confidence label
        ctx.fillStyle = 'rgba(7, 11, 18, 0.72)';
        ctx.fillRect(sb.sx1, Math.max(0, sb.sy1 - 20), 96, 18);
        ctx.fillStyle = '#22d3ee';
        ctx.font = '700 11px system-ui';
        ctx.fillText(`PERSON ${Math.round(b.score * 100)}%`, sb.sx1 + 5, Math.max(13, sb.sy1 - 7));
      }
    }

    // 2. Solo Drones
    if (state.mode === 'solo') {
      for (const d of state.drones) {
        d.pulse += dt * 4;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.x < 0.12 || d.x > 0.88) d.vx *= -1;
        if (d.y < 0.18 || d.y > 0.65) d.vy *= -1;

        const px = d.x * vw;
        const py = d.y * vh;
        const r = d.radius + Math.sin(d.pulse) * 2.5;

        // Outer neon ring
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.stroke();

        // Core
        ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
        ctx.beginPath();
        ctx.arc(px, py, r * 0.55, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Laser Beams
    for (let i = state.lasers.length - 1; i >= 0; i--) {
      const l = state.lasers[i];
      l.alpha -= dt * 5.5;
      if (l.alpha <= 0) {
        state.lasers.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = l.alpha;
      ctx.strokeStyle = l.hit ? '#f59e0b' : '#22d3ee';
      ctx.lineWidth = 6 * l.alpha;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * l.alpha;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();

      // Impact ring
      ctx.beginPath();
      ctx.arc(l.x2, l.y2, (1 - l.alpha) * 28 + 6, 0, Math.PI * 2);
      ctx.strokeStyle = l.hit ? '#f59e0b' : '#22d3ee';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Lightweight 2D Sci-Fi Blaster Silhouette (bottom center-right)
    state.recoilAmt = Math.max(0, state.recoilAmt - dt * 6);
    const kickY = state.recoilAmt * 18;
    const gx = vw * 0.54;
    const gy = vh - 12 + kickY;

    ctx.save();
    ctx.translate(gx, gy);
    // Barrel
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-22, 10);
    ctx.lineTo(-10, -72);
    ctx.lineTo(14, -72);
    ctx.lineTo(30, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing energy strip
    ctx.fillStyle = state.recoilAmt > 0.2 ? '#f59e0b' : '#22d3ee';
    ctx.fillRect(-3, -64, 8, 42);

    // Muzzle flash
    if (state.recoilAmt > 0.45) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.65)';
      ctx.beginPath();
      ctx.arc(2, -78, 18 * state.recoilAmt, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 5. Floating Damage Popups
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const p = state.popups[i];
      p.y += p.vy * dt;
      p.alpha -= dt * 1.4;
      if (p.alpha <= 0) {
        state.popups.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.font = '900 18px system-ui';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText(p.text, p.x + 1, p.y + 1);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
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
  const ok = await prepareEngine();
  if (!ok) return;
  state.mode = 'solo';
  state.kills = 0;
  initGyro();
  spawnSoloDrones();
  enterArena();
  pushFeed('Solo Range ready — aim at a person or neon drone!');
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

fireBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  handleFire();
});

reloadBtn.addEventListener('click', reloadAmmo);

flipCamBtn.addEventListener('click', async () => {
  state.facingMode = state.facingMode === 'environment' ? 'user' : 'environment';
  try { await startCamera(); } catch {}
});

boxesBtn.addEventListener('click', () => {
  state.showBoxes = !state.showBoxes;
  boxesBtn.textContent = state.showBoxes ? 'BOX: ON' : 'BOX: OFF';
});

muteBtn.addEventListener('click', () => {
  sound.muted = !sound.muted;
  muteBtn.textContent = sound.muted ? 'MUTE' : 'SFX';
});

exitBtn.addEventListener('click', exitToLobby);

roomPill.addEventListener('click', () => {
  if (state.roomCode && navigator.clipboard) {
    navigator.clipboard.writeText(state.roomCode).catch(() => {});
    pushFeed(`Copied room code: ${state.roomCode}`);
  }
});

// Keyboard support for quick desktop webcam testing (Space = Fire, R = Reload)
window.addEventListener('keydown', (e) => {
  if (!state.inGame) return;
  if (e.code === 'Space') { e.preventDefault(); handleFire(); }
  if (e.code === 'KeyR') reloadAmmo();
});
