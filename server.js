import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import selfsigned from 'selfsigned';
import { matchTargetPlayer } from './shared/color-math.js';
import { rankPlayers } from './shared/leaderboard.js';
import { getWeapon, computeHitDirectionDeg } from './shared/weapons.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = path.join(__dirname, 'public');
const SHARED_DIR = path.join(__dirname, 'shared');
const ORT_DIR = path.join(__dirname, 'node_modules', 'onnxruntime-web', 'dist');
const CERT_DIR = path.join(__dirname, '.certs');

const HTTP_PORT = Number(process.env.PORT || 3000);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function getOrCreateCert() {
  const keyPath = path.join(CERT_DIR, 'key.pem');
  const certPath = path.join(CERT_DIR, 'cert.pem');
  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath),
    };
  }
  fs.mkdirSync(CERT_DIR, { recursive: true });
  const lanIps = getLanIps();
  const altNames = [
    { type: 2, value: 'localhost' },
    { type: 7, ip: '127.0.0.1' },
    ...lanIps.map((ip) => ({ type: 7, ip })),
  ];
  const pems = selfsigned.generate(
    [{ name: 'commonName', value: 'LightStrike Local' }],
    {
      days: 365,
      keySize: 2048,
      algorithm: 'sha256',
      extensions: [{ name: 'subjectAltName', altNames }],
    }
  );
  fs.writeFileSync(keyPath, pems.private);
  fs.writeFileSync(certPath, pems.cert);
  return { key: pems.private, cert: pems.cert };
}

function serveStatic(req, res) {
  const urlPath = (req.url || '/').split('?')[0];

  // Direct APK download endpoint so phones can install without a USB cable
  if (urlPath === '/download/LightStrike-AR.apk') {
    const apkPath = path.join(__dirname, 'dist', 'LightStrike-AR.apk');
    fs.stat(apkPath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('APK not built yet.');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': 'attachment; filename="LightStrike-AR.apk"',
        'Content-Length': stat.size,
      });
      fs.createReadStream(apkPath).pipe(res);
    });
    return;
  }

  // Health / info endpoint
  if (urlPath === '/api/info') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, lanIps: getLanIps(), httpsPort: HTTPS_PORT, httpPort: HTTP_PORT }));
    return;
  }

  // Room status lookup for invite link banners
  const roomApiMatch = urlPath.match(/^\/api\/room\/([A-Za-z0-9]{4})$/i);
  if (roomApiMatch) {
    const code = roomApiMatch[1].toUpperCase();
    const room = rooms.get(code);
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      exists: Boolean(room),
      code,
      playerCount: room ? room.players.size : 0,
      players: room ? Array.from(room.players.values()).map((p) => p.name) : [],
    }));
    return;
  }

  // Short-link redirect: /room/K7QX -> /?room=K7QX
  const shortRoomMatch = urlPath.match(/^\/room\/([A-Za-z0-9]{4})\/?$/i);
  if (shortRoomMatch) {
    const code = shortRoomMatch[1].toUpperCase();
    res.writeHead(302, { Location: `/?room=${code}` });
    res.end();
    return;
  }

  let filePath;
  if (urlPath.startsWith('/ort/')) {
    const rel = path.normalize(urlPath.slice('/ort/'.length)).replace(/^(\.\.(\/|\\|$))+/, '');
    filePath = path.join(ORT_DIR, rel);
  } else if (urlPath.startsWith('/shared/')) {
    const rel = path.normalize(urlPath.slice('/shared/'.length)).replace(/^(\.\.(\/|\\|$))+/, '');
    filePath = path.join(SHARED_DIR, rel);
  } else {
    const clean = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const rel = path.normalize(clean).replace(/^(\.\.(\/|\\|$))+/, '');
    filePath = path.join(PUBLIC_DIR, rel);
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    const compressible = ['.html', '.css', '.js', '.mjs', '.json', '.wasm', '.onnx', '.svg'].includes(ext);
    const useGzip = req.method !== 'HEAD' && compressible && acceptEnc.includes('gzip');

    const headers = {
      'Content-Type': mime,
      'Cache-Control': ext === '.onnx' || ext === '.wasm'
        ? 'public, max-age=604800'
        : 'no-cache',
      'X-Raw-Size': String(stat.size),
    };

    if (useGzip) {
      headers['Content-Encoding'] = 'gzip';
      res.writeHead(200, headers);
      fs.createReadStream(filePath).pipe(zlib.createGzip({ level: 6 })).pipe(res);
    } else {
      headers['Content-Length'] = stat.size;
      res.writeHead(200, headers);
      if (req.method === 'HEAD') {
        res.end();
      } else {
        fs.createReadStream(filePath).pipe(res);
      }
    }
  });
}

// ---------- Multiplayer Room State ----------
const rooms = new Map(); // code -> { code, players: Map<id, player> }
let nextPlayerSeq = 1;

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function sendJson(ws, payload) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room, payload, excludeId = null) {
  for (const player of room.players.values()) {
    if (player.id !== excludeId) {
      sendJson(player.ws, payload);
    }
  }
}

function sanitizeRgb(rgb) {
  if (!Array.isArray(rgb) || rgb.length !== 3) return null;
  return rgb.map((v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0))));
}

function sanitizeSignature(sig) {
  if (!sig || typeof sig !== 'object') return null;
  const head = sanitizeRgb(sig.head);
  const shirt = sanitizeRgb(sig.shirt);
  const pants = sanitizeRgb(sig.pants);
  if (!head && !shirt && !pants) return null;
  const out = {};
  if (head) out.head = head;
  if (shirt) out.shirt = shirt;
  if (pants) out.pants = pants;
  if (typeof sig.aspectRatio === 'number' && Number.isFinite(sig.aspectRatio)) {
    out.aspectRatio = Math.max(0.15, Math.min(2.0, sig.aspectRatio));
  }
  return out;
}

function assignBalancedTeam(room) {
  if (room.matchMode !== 'teams') return null;
  let red = 0, blue = 0;
  for (const p of room.players.values()) {
    if (p.team === 'red') red++;
    else if (p.team === 'blue') blue++;
  }
  return red <= blue ? 'red' : 'blue';
}

function getTeamScores(room) {
  let red = 0, blue = 0;
  for (const p of room.players.values()) {
    if (p.team === 'red') red += p.kills;
    else if (p.team === 'blue') blue += p.kills;
  }
  return { red, blue };
}

function finishMatch(room, reason) {
  if (!room || room.ended) return;
  room.ended = true;
  const serialized = serializeRoom(room);
  const ranked = rankPlayers(serialized.players);
  let winnerLabel = ranked[0] ? `${ranked[0].name.toUpperCase()} WINS!` : 'MATCH COMPLETE';
  let winnerTeam = null;

  if (room.matchMode === 'teams') {
    const ts = getTeamScores(room);
    if (ts.red > ts.blue) {
      winnerTeam = 'red';
      winnerLabel = `RED TEAM WINS (${ts.red} - ${ts.blue})`;
    } else if (ts.blue > ts.red) {
      winnerTeam = 'blue';
      winnerLabel = `BLUE TEAM WINS (${ts.blue} - ${ts.red})`;
    } else {
      winnerLabel = `DRAW (${ts.red} - ${ts.blue})`;
    }
  }

  broadcastRoom(room, {
    type: 'match_over',
    reason,
    winnerLabel,
    winnerTeam,
    mvp: ranked[0] || null,
    room: serialized,
  });
}

function resetRoomMatch(room) {
  room.ended = false;
  const activeCount = Array.from(room.players.values()).filter((p) => p.connected !== false).length;
  room.started = activeCount >= 2;
  room.endsAt = room.started ? Date.now() + room.durationSec * 1000 : null;
  for (const p of room.players.values()) {
    p.hp = p.maxHp;
    p.alive = true;
    p.medkits = 1;
    p.kills = 0;
    p.deaths = 0;
    p.headshots = 0;
    p.hits = 0;
    p.damageDealt = 0;
    p.score = 0;
    p.streak = 0;
  }
}

// Check match countdown timers once per second (only when match has started with 2+ players)
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.started && !room.ended && room.endsAt && now >= room.endsAt) {
      finishMatch(room, 'time_up');
    }
  }
}, 1000);

function serializeRoom(room) {
  const remainingSec = room.started && room.endsAt
    ? Math.max(0, Math.ceil((room.endsAt - Date.now()) / 1000))
    : room.durationSec;
  return {
    code: room.code,
    matchMode: room.matchMode || 'ffa',
    winKills: room.winKills || 10,
    durationSec: room.durationSec || 180,
    remainingSec,
    started: Boolean(room.started),
    ended: Boolean(room.ended),
    teamScores: room.matchMode === 'teams' ? getTeamScores(room) : null,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      team: p.team || null,
      weaponId: p.weaponId || 'rifle',
      hp: p.hp,
      maxHp: p.maxHp,
      medkits: p.medkits ?? 1,
      alive: p.alive,
      connected: p.connected !== false,
      kills: p.kills,
      deaths: p.deaths,
      streak: p.streak || 0,
      headshots: p.headshots || 0,
      hits: p.hits || 0,
      damageDealt: p.damageDealt || 0,
      score: p.score || 0,
      shirtRgb: p.shirtRgb || p.signature?.shirt || null,
      signature: p.signature || null,
      headingDeg: typeof p.headingDeg === 'number' ? p.headingDeg : null,
      calibrated: Boolean(p.signature),
    })),
  };
}

function attachWebSocket(server) {
  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws) => {
    let playerId = `p${nextPlayerSeq++}`;
    let currentRoom = null;

    sendJson(ws, { type: 'welcome', playerId });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      if (msg.type === 'reconnect_room') {
        const code = String(msg.code || '').trim().toUpperCase();
        const token = String(msg.sessionToken || '');
        const room = rooms.get(code);
        if (!room || !token) {
          sendJson(ws, { type: 'reconnect_failed', message: 'Session expired.' });
          return;
        }
        let found = null;
        for (const p of room.players.values()) {
          if (p.sessionToken === token) {
            found = p;
            break;
          }
        }
        if (!found) {
          sendJson(ws, { type: 'reconnect_failed', message: 'Player slot expired.' });
          return;
        }
        if (found.disconnectTimer) {
          clearTimeout(found.disconnectTimer);
          found.disconnectTimer = null;
        }
        found.ws = ws;
        found.connected = true;
        playerId = found.id;
        currentRoom = room;
        sendJson(ws, {
          type: 'joined',
          playerId: found.id,
          sessionToken: found.sessionToken,
          reconnected: true,
          room: serializeRoom(room),
        });
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        return;
      }

      if (msg.type === 'create_room' || msg.type === 'join_room') {
        if (currentRoom) {
          currentRoom.players.delete(playerId);
          if (currentRoom.players.size === 0) rooms.delete(currentRoom.code);
          else broadcastRoom(currentRoom, { type: 'room_state', room: serializeRoom(currentRoom) });
        }

        const name = String(msg.name || `Player ${playerId.slice(1)}`).trim().slice(0, 16) || 'Player';
        let room;
        if (msg.type === 'create_room') {
          const code = generateRoomCode();
          const matchMode = msg.matchMode === 'teams' ? 'teams' : 'ffa';
          const winKills = Math.max(3, Math.min(30, Number(msg.winKills) || 10));
          const durationSec = Math.max(60, Math.min(600, Number(msg.durationSec) || 180));
          room = {
            code,
            matchMode,
            winKills,
            durationSec,
            started: false,
            endsAt: null,
            ended: false,
            players: new Map(),
          };
          rooms.set(code, room);
        } else {
          const code = String(msg.code || '').trim().toUpperCase();
          room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'error', message: `Room "${code}" not found.` });
            return;
          }
        }

        const signature = sanitizeSignature(msg.signature);
        const requestedTeam = msg.team === 'red' || msg.team === 'blue' ? msg.team : null;
        const sessionToken = crypto.randomBytes(12).toString('hex');
        const player = {
          id: playerId,
          sessionToken,
          name,
          ws,
          team: room.matchMode === 'teams' ? (requestedTeam || assignBalancedTeam(room)) : null,
          weaponId: getWeapon(msg.weaponId).id,
          connected: true,
          disconnectTimer: null,
          lastShotMs: 0,
          medkits: 1,
          hp: 100,
          maxHp: 100,
          alive: true,
          kills: 0,
          deaths: 0,
          streak: 0,
          headshots: 0,
          hits: 0,
          damageDealt: 0,
          score: 0,
          shirtRgb: sanitizeRgb(msg.shirtRgb) || signature?.shirt || null,
          signature,
          headingDeg: null,
        };
        room.players.set(playerId, player);
        currentRoom = room;

        // Auto-start match timer as soon as a 2nd player joins the room!
        if (!room.started && room.players.size >= 2) {
          room.started = true;
          room.endsAt = Date.now() + room.durationSec * 1000;
        }

        sendJson(ws, { type: 'joined', playerId, sessionToken, room: serializeRoom(room) });
        broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        return;
      }

      if (!currentRoom) return;
      const shooter = currentRoom.players.get(playerId);
      if (!shooter) return;

      if (msg.type === 'set_shirt_color' && Array.isArray(msg.rgb) && msg.rgb.length === 3) {
        shooter.shirtRgb = sanitizeRgb(msg.rgb);
        broadcastRoom(currentRoom, { type: 'room_state', room: serializeRoom(currentRoom) });
        return;
      }

      if (msg.type === 'set_signature') {
        const cleanSig = sanitizeSignature(msg.signature);
        if (cleanSig) {
          shooter.signature = cleanSig;
          shooter.shirtRgb = cleanSig.shirt || shooter.shirtRgb;
          broadcastRoom(currentRoom, { type: 'room_state', room: serializeRoom(currentRoom) });
        }
        return;
      }

      if (msg.type === 'heading_update' && typeof msg.headingDeg === 'number' && Number.isFinite(msg.headingDeg)) {
        shooter.headingDeg = ((msg.headingDeg % 360) + 360) % 360;
        broadcastRoom(
          currentRoom,
          { type: 'player_heading', playerId: shooter.id, headingDeg: shooter.headingDeg },
          shooter.id
        );
        return;
      }

      if (msg.type === 'set_team' && (msg.team === 'red' || msg.team === 'blue') && currentRoom.matchMode === 'teams') {
        shooter.team = msg.team;
        broadcastRoom(currentRoom, { type: 'room_state', room: serializeRoom(currentRoom) });
        return;
      }

      if (msg.type === 'heal_complete') {
        if (!shooter.alive || currentRoom.ended || shooter.medkits <= 0 || shooter.hp >= shooter.maxHp) return;
        shooter.medkits -= 1;
        shooter.hp = Math.min(shooter.maxHp, shooter.hp + 50);
        broadcastRoom(currentRoom, { type: 'room_state', room: serializeRoom(currentRoom) });
        return;
      }

      if (msg.type === 'set_weapon') {
        shooter.weaponId = getWeapon(msg.weaponId).id;
        broadcastRoom(currentRoom, { type: 'room_state', room: serializeRoom(currentRoom) });
        return;
      }

      if (msg.type === 'shoot_hit') {
        if (!shooter.alive || currentRoom.ended) return;

        const weapon = getWeapon(msg.weaponId || shooter.weaponId);
        shooter.weaponId = weapon.id;

        // Server-side per-weapon fire-rate anti-spam
        const nowMs = Date.now();
        if (nowMs - (shooter.lastShotMs || 0) < Math.floor(weapon.pvpCooldownMs * 0.88)) return;
        shooter.lastShotMs = nowMs;

        const enemies = Array.from(currentRoom.players.values()).filter(
          (p) => p.id !== shooter.id && p.alive && p.connected !== false &&
            (currentRoom.matchMode !== 'teams' || p.team !== shooter.team)
        );
        if (enemies.length === 0) return;

        // Match opponent using multi-zone visual signature (head/shirt/pants) + compass tie-breaker
        const shotSig = sanitizeSignature(msg.signature) || (sanitizeRgb(msg.targetRgb) ? { shirt: sanitizeRgb(msg.targetRgb) } : null);
        const shooterHeading = typeof msg.shooterHeading === 'number' && Number.isFinite(msg.shooterHeading)
          ? ((msg.shooterHeading % 360) + 360) % 360
          : shooter.headingDeg;
        const match = matchTargetPlayer(shotSig, shooterHeading, enemies, {
          shooterTeam: currentRoom.matchMode === 'teams' ? shooter.team : null,
          maxVisualDistance: 0.44,
        });

        if (match.rejected || !match.target) {
          sendJson(ws, { type: 'shot_rejected', reason: match.reason || 'bystander-rejected' });
          return;
        }
        const target = match.target;

        const isHeadshot = Boolean(msg.isHeadshot);
        const damage = isHeadshot ? weapon.headDamage : weapon.bodyDamage;
        const hitDirectionDeg = computeHitDirectionDeg(target.headingDeg, shooterHeading);
        target.hp = Math.max(0, target.hp - damage);
        shooter.hits += 1;
        shooter.damageDealt += damage;
        if (isHeadshot) shooter.headshots += 1;
        shooter.score += isHeadshot ? 25 : 10;

        const eliminated = target.hp === 0;
        if (eliminated) {
          target.alive = false;
          target.deaths += 1;
          target.streak = 0;
          shooter.kills += 1;
          shooter.streak = (shooter.streak || 0) + 1;
          shooter.score += 100;

          // Check kill-limit victory condition
          const teamScores = currentRoom.matchMode === 'teams' ? getTeamScores(currentRoom) : null;
          const reachedLimit = currentRoom.matchMode === 'teams'
            ? (teamScores.red >= currentRoom.winKills || teamScores.blue >= currentRoom.winKills)
            : shooter.kills >= currentRoom.winKills;

          if (!reachedLimit) {
            setTimeout(() => {
              if (!currentRoom || !currentRoom.players.has(target.id) || currentRoom.ended) return;
              target.hp = target.maxHp;
              target.alive = true;
              target.medkits = 1;
              broadcastRoom(currentRoom, {
                type: 'respawn',
                playerId: target.id,
                room: serializeRoom(currentRoom),
              });
            }, 3000);
          } else {
            setTimeout(() => finishMatch(currentRoom, 'kill_limit'), 250);
          }
        }

        broadcastRoom(currentRoom, {
          type: 'hit_event',
          shooterId: shooter.id,
          shooterName: shooter.name,
          targetId: target.id,
          targetName: target.name,
          weaponId: weapon.id,
          damage,
          isHeadshot,
          eliminated,
          hitDirectionDeg,
          shooterStreak: shooter.streak || 0,
          matchConfidence: match.confidence,
          matchReason: match.reason,
          room: serializeRoom(currentRoom),
        });
        return;
      }

      if (msg.type === 'reset_match') {
        resetRoomMatch(currentRoom);
        broadcastRoom(currentRoom, { type: 'match_reset', room: serializeRoom(currentRoom) });
      }
    });

    ws.on('close', () => {
      if (!currentRoom) return;
      const room = currentRoom;
      const p = room.players.get(playerId);
      if (!p || p.ws !== ws) return;

      // Hold player slot & score for 30s so phone sleep / app switch doesn't kick them!
      p.connected = false;
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
      p.disconnectTimer = setTimeout(() => {
        if (p.connected) return;
        room.players.delete(playerId);
        if (room.players.size === 0) {
          rooms.delete(room.code);
        } else {
          broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
        }
      }, 30000);
    });
  });
}

const httpServer = http.createServer(serveStatic);
attachWebSocket(httpServer);

httpServer.listen(HTTP_PORT, '0.0.0.0', () => {
  console.log(`HTTP  server: http://localhost:${HTTP_PORT}`);
});

const isManagedCloud = Boolean(
  process.env.DISABLE_LOCAL_HTTPS === '1' ||
  process.env.RENDER ||
  process.env.RAILWAY_ENVIRONMENT ||
  process.env.FLY_APP_NAME
);

if (!isManagedCloud) {
  const certs = getOrCreateCert();
  const httpsServer = https.createServer(certs, serveStatic);
  attachWebSocket(httpsServer);

  httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
    console.log(`HTTPS server: https://localhost:${HTTPS_PORT}`);
    const ips = getLanIps();
    if (ips.length) {
      console.log('\nOpen on your phone (same Wi-Fi / hotspot) for camera access:');
      for (const ip of ips) {
        console.log(`  -> https://${ip}:${HTTPS_PORT}`);
      }
      console.log('  (Tap "Advanced" -> "Proceed" once for the local self-signed cert)\n');
    }
  });
}
