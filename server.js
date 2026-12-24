import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import selfsigned from 'selfsigned';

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

  // Health / info endpoint
  if (urlPath === '/api/info') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, lanIps: getLanIps(), httpsPort: HTTPS_PORT, httpPort: HTTP_PORT }));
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

function serializeRoom(room) {
  return {
    code: room.code,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      hp: p.hp,
      maxHp: p.maxHp,
      alive: p.alive,
      kills: p.kills,
      deaths: p.deaths,
      shirtRgb: p.shirtRgb || p.signature?.shirt || null,
      signature: p.signature || null,
      headingDeg: typeof p.headingDeg === 'number' ? p.headingDeg : null,
      calibrated: Boolean(p.signature),
    })),
  };
}

function colorDistanceSq(a, b) {
  if (!a || !b) return Infinity;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function attachWebSocket(server) {
  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws) => {
    const playerId = `p${nextPlayerSeq++}`;
    let currentRoom = null;

    sendJson(ws, { type: 'welcome', playerId });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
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
          room = { code, players: new Map() };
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
        const player = {
          id: playerId,
          name,
          ws,
          hp: 100,
          maxHp: 100,
          alive: true,
          kills: 0,
          deaths: 0,
          shirtRgb: sanitizeRgb(msg.shirtRgb) || signature?.shirt || null,
          signature,
          headingDeg: null,
        };
        room.players.set(playerId, player);
        currentRoom = room;

        sendJson(ws, { type: 'joined', playerId, room: serializeRoom(room) });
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

      if (msg.type === 'shoot_hit') {
        if (!shooter.alive) return;
        const enemies = Array.from(currentRoom.players.values()).filter(
          (p) => p.id !== shooter.id && p.alive
        );
        if (enemies.length === 0) return;

        // Pick best matching enemy: in 1v1 it's automatic; in 3+ players match closest calibrated shirt RGB if available
        let target = enemies[0];
        if (enemies.length > 1 && Array.isArray(msg.targetRgb)) {
          let bestDist = Infinity;
          for (const e of enemies) {
            const d = colorDistanceSq(msg.targetRgb, e.shirtRgb);
            if (d < bestDist) {
              bestDist = d;
              target = e;
            }
          }
        }

        const isHeadshot = Boolean(msg.isHeadshot);
        const damage = isHeadshot ? 50 : 25;
        target.hp = Math.max(0, target.hp - damage);

        const eliminated = target.hp === 0;
        if (eliminated) {
          target.alive = false;
          target.deaths += 1;
          shooter.kills += 1;

          setTimeout(() => {
            if (!currentRoom || !currentRoom.players.has(target.id)) return;
            target.hp = target.maxHp;
            target.alive = true;
            broadcastRoom(currentRoom, {
              type: 'respawn',
              playerId: target.id,
              room: serializeRoom(currentRoom),
            });
          }, 3000);
        }

        broadcastRoom(currentRoom, {
          type: 'hit_event',
          shooterId: shooter.id,
          shooterName: shooter.name,
          targetId: target.id,
          targetName: target.name,
          damage,
          isHeadshot,
          eliminated,
          room: serializeRoom(currentRoom),
        });
        return;
      }

      if (msg.type === 'reset_match') {
        for (const p of currentRoom.players.values()) {
          p.hp = p.maxHp;
          p.alive = true;
          p.kills = 0;
          p.deaths = 0;
        }
        broadcastRoom(currentRoom, { type: 'match_reset', room: serializeRoom(currentRoom) });
      }
    });

    ws.on('close', () => {
      if (!currentRoom) return;
      currentRoom.players.delete(playerId);
      if (currentRoom.players.size === 0) {
        rooms.delete(currentRoom.code);
      } else {
        broadcastRoom(currentRoom, { type: 'room_state', room: serializeRoom(currentRoom) });
      }
    });
  });
}

const httpServer = http.createServer(serveStatic);
attachWebSocket(httpServer);

const certs = getOrCreateCert();
const httpsServer = https.createServer(certs, serveStatic);
attachWebSocket(httpsServer);

httpServer.listen(HTTP_PORT, '0.0.0.0', () => {
  console.log(`HTTP  server: http://localhost:${HTTP_PORT}`);
});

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
