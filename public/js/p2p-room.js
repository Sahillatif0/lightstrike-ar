// Zero-Server Peer-to-Peer WebRTC PvP Room Engine (PeerJS)
// Exposes a drop-in WebSocket-compatible interface so PvP works automatically
// on Vercel, Android APK, and cross-play (Web <-> APK) with zero backend setup!

import { matchTargetPlayer } from '/shared/color-math.js';
import { rankPlayers } from '/shared/leaderboard.js';
import { getWeapon, computeHitDirectionDeg } from '/shared/weapons.js';

const PEER_PREFIX = 'ls-ar-v1-';

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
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

export class P2PRoomTransport {
  constructor() {
    this.readyState = 1; // Immediately ready to receive create_room / join_room
    this.onopen = null;
    this.onmessage = null;
    this.onclose = null;
    this.onerror = null;

    this.peer = null;
    this.isHost = false;
    this.hostConn = null;
    this.myPlayerId = 'p1';
    this.room = null;
    this._seq = 1;
    this._timerInterval = null;
    this._closed = false;

    queueMicrotask(() => {
      if (!this._closed && this.onopen) this.onopen();
    });
  }

  _emitLocal(payload) {
    if (this._closed || !this.onmessage) return;
    this.onmessage({ data: JSON.stringify(payload) });
  }

  send(raw) {
    let msg;
    try {
      msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      return;
    }

    if (msg.type === 'create_room') {
      this._startHost(msg);
      return;
    }
    if (msg.type === 'join_room' || msg.type === 'reconnect_room') {
      this._startGuest(msg);
      return;
    }

    if (this.isHost) {
      this._handleHostMessage(this.myPlayerId, msg);
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(msg);
    }
  }

  _getPeerCtor() {
    const PeerCtor = window.Peer;
    if (!PeerCtor) {
      throw new Error('PeerJS failed to load.');
    }
    return PeerCtor;
  }

  _startHost(msg) {
    const PeerCtor = this._getPeerCtor();
    const code = generateRoomCode();
    this.isHost = true;
    this.myPlayerId = `p${this._seq++}`;

    const matchMode = msg.matchMode === 'teams' ? 'teams' : 'ffa';
    const winKills = Math.max(3, Math.min(30, Number(msg.winKills) || 10));
    const durationSec = Math.max(60, Math.min(600, Number(msg.durationSec) || 180));

    this.room = {
      code,
      matchMode,
      winKills,
      durationSec,
      started: false,
      endsAt: null,
      ended: false,
      players: new Map(),
    };

    const peerId = `${PEER_PREFIX}${code}`;
    this.peer = new PeerCtor(peerId, { debug: 0 });

    this.peer.on('open', () => {
      const sig = sanitizeSignature(msg.signature);
      const hostPlayer = {
        id: this.myPlayerId,
        sessionToken: `tok-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: String(msg.name || 'Host').trim().slice(0, 16) || 'Host',
        conn: null,
        team: matchMode === 'teams' ? 'red' : null,
        weaponId: getWeapon(msg.weaponId).id,
        connected: true,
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
        shirtRgb: sig?.shirt || null,
        signature: sig,
        headingDeg: null,
      };
      this.room.players.set(hostPlayer.id, hostPlayer);

      this._timerInterval = setInterval(() => {
        if (this.room && this.room.started && !this.room.ended && this.room.endsAt && Date.now() >= this.room.endsAt) {
          this._finishMatch('time_up');
        }
      }, 1000);

      this._emitLocal({
        type: 'joined',
        playerId: hostPlayer.id,
        sessionToken: hostPlayer.sessionToken,
        room: this._serializeRoom(),
      });
    });

    this.peer.on('connection', (conn) => {
      let guestId = null;

      conn.on('data', (data) => {
        const gMsg = typeof data === 'string' ? JSON.parse(data) : data;
        if (!gMsg || typeof gMsg !== 'object') return;

        if (gMsg.type === 'join_room') {
          guestId = `p${this._seq++}`;
          const sig = sanitizeSignature(gMsg.signature);
          const guest = {
            id: guestId,
            sessionToken: `tok-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            name: String(gMsg.name || `Player ${guestId.slice(1)}`).trim().slice(0, 16) || 'Player',
            conn,
            team: this._assignBalancedTeam(),
            weaponId: getWeapon(gMsg.weaponId).id,
            connected: true,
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
            shirtRgb: sig?.shirt || null,
            signature: sig,
            headingDeg: null,
          };
          this.room.players.set(guestId, guest);

          if (!this.room.started && this.room.players.size >= 2) {
            this.room.started = true;
            this.room.endsAt = Date.now() + this.room.durationSec * 1000;
          }

          conn.send({
            type: 'joined',
            playerId: guest.id,
            sessionToken: guest.sessionToken,
            room: this._serializeRoom(),
          });
          this._broadcastRoom({ type: 'room_state', room: this._serializeRoom() });
          return;
        }

        if (guestId) {
          this._handleHostMessage(guestId, gMsg);
        }
      });

      conn.on('close', () => {
        if (guestId && this.room?.players.has(guestId)) {
          this.room.players.delete(guestId);
          this._broadcastRoom({ type: 'room_state', room: this._serializeRoom() });
        }
      });
    });

    this.peer.on('error', (err) => {
      this._emitLocal({ type: 'error', message: `P2P host error: ${err?.message || err?.type || 'connection failed'}` });
    });
  }

  _startGuest(msg) {
    const PeerCtor = this._getPeerCtor();
    const code = String(msg.code || '').trim().toUpperCase();
    this.isHost = false;

    this.peer = new PeerCtor(undefined, { debug: 0 });
    let connected = false;

    const timeout = setTimeout(() => {
      if (!connected && !this._closed) {
        this._emitLocal({ type: 'error', message: `Room "${code}" not found or host offline.` });
        this.close();
      }
    }, 10000);

    this.peer.on('open', () => {
      const conn = this.peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        connected = true;
        clearTimeout(timeout);
        conn.send({ ...msg, type: 'join_room', code });
      });

      conn.on('data', (data) => {
        const payload = typeof data === 'string' ? JSON.parse(data) : data;
        if (payload?.type === 'joined' && payload.playerId) {
          this.myPlayerId = payload.playerId;
        }
        this._emitLocal(payload);
      });

      conn.on('close', () => {
        if (!this._closed && this.onclose) this.onclose();
      });

      conn.on('error', () => {
        clearTimeout(timeout);
        this._emitLocal({ type: 'error', message: `Could not connect to room "${code}".` });
      });
    });

    this.peer.on('error', (err) => {
      clearTimeout(timeout);
      const hint = err?.type === 'peer-unavailable'
        ? `Room "${code}" not found.`
        : `P2P error: ${err?.message || err?.type || 'network error'}`;
      this._emitLocal({ type: 'error', message: hint });
    });
  }

  _assignBalancedTeam() {
    if (!this.room || this.room.matchMode !== 'teams') return null;
    let red = 0, blue = 0;
    for (const p of this.room.players.values()) {
      if (p.team === 'red') red++;
      else if (p.team === 'blue') blue++;
    }
    return red <= blue ? 'red' : 'blue';
  }

  _getTeamScores() {
    let red = 0, blue = 0;
    for (const p of this.room.players.values()) {
      if (p.team === 'red') red += p.kills;
      else if (p.team === 'blue') blue += p.kills;
    }
    return { red, blue };
  }

  _serializeRoom() {
    const r = this.room;
    const remainingSec = r.started && r.endsAt
      ? Math.max(0, Math.ceil((r.endsAt - Date.now()) / 1000))
      : r.durationSec;
    return {
      code: r.code,
      matchMode: r.matchMode,
      winKills: r.winKills,
      durationSec: r.durationSec,
      remainingSec,
      started: Boolean(r.started),
      ended: Boolean(r.ended),
      teamScores: r.matchMode === 'teams' ? this._getTeamScores() : null,
      players: Array.from(r.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        team: p.team,
        weaponId: p.weaponId,
        hp: p.hp,
        maxHp: p.maxHp,
        medkits: p.medkits,
        alive: p.alive,
        connected: p.connected !== false,
        kills: p.kills,
        deaths: p.deaths,
        streak: p.streak,
        headshots: p.headshots,
        hits: p.hits,
        damageDealt: p.damageDealt,
        score: p.score,
        shirtRgb: p.shirtRgb,
        signature: p.signature,
        headingDeg: p.headingDeg,
        calibrated: Boolean(p.signature),
      })),
    };
  }

  _broadcastRoom(payload, excludeId = null) {
    if (!this.room) return;
    for (const p of this.room.players.values()) {
      if (p.id === excludeId) continue;
      if (p.id === this.myPlayerId) {
        this._emitLocal(payload);
      } else if (p.conn && p.conn.open) {
        p.conn.send(payload);
      }
    }
  }

  _sendToPlayer(player, payload) {
    if (player.id === this.myPlayerId) this._emitLocal(payload);
    else if (player.conn && player.conn.open) player.conn.send(payload);
  }

  _finishMatch(reason) {
    if (!this.room || this.room.ended) return;
    this.room.ended = true;
    const serialized = this._serializeRoom();
    const ranked = rankPlayers(serialized.players);
    let winnerLabel = ranked[0] ? `${ranked[0].name.toUpperCase()} WINS!` : 'MATCH COMPLETE';
    let winnerTeam = null;
    if (this.room.matchMode === 'teams') {
      const ts = this._getTeamScores();
      if (ts.red > ts.blue) { winnerTeam = 'red'; winnerLabel = `RED TEAM WINS (${ts.red} - ${ts.blue})`; }
      else if (ts.blue > ts.red) { winnerTeam = 'blue'; winnerLabel = `BLUE TEAM WINS (${ts.blue} - ${ts.red})`; }
      else { winnerLabel = `DRAW (${ts.red} - ${ts.blue})`; }
    }
    this._broadcastRoom({
      type: 'match_over',
      reason,
      winnerLabel,
      winnerTeam,
      mvp: ranked[0] || null,
      room: serialized,
    });
  }

  _handleHostMessage(senderId, msg) {
    if (!this.room) return;
    const shooter = this.room.players.get(senderId);
    if (!shooter) return;

    if (msg.type === 'set_signature') {
      const clean = sanitizeSignature(msg.signature);
      if (clean) {
        shooter.signature = clean;
        shooter.shirtRgb = clean.shirt || shooter.shirtRgb;
        this._broadcastRoom({ type: 'room_state', room: this._serializeRoom() });
      }
      return;
    }

    if (msg.type === 'set_weapon') {
      shooter.weaponId = getWeapon(msg.weaponId).id;
      this._broadcastRoom({ type: 'room_state', room: this._serializeRoom() });
      return;
    }

    if (msg.type === 'set_team' && (msg.team === 'red' || msg.team === 'blue') && this.room.matchMode === 'teams') {
      shooter.team = msg.team;
      this._broadcastRoom({ type: 'room_state', room: this._serializeRoom() });
      return;
    }

    if (msg.type === 'heal_complete') {
      if (!shooter.alive || this.room.ended || shooter.medkits <= 0 || shooter.hp >= shooter.maxHp) return;
      shooter.medkits -= 1;
      shooter.hp = Math.min(shooter.maxHp, shooter.hp + 50);
      this._broadcastRoom({ type: 'room_state', room: this._serializeRoom() });
      return;
    }

    if (msg.type === 'heading_update' && typeof msg.headingDeg === 'number' && Number.isFinite(msg.headingDeg)) {
      shooter.headingDeg = ((msg.headingDeg % 360) + 360) % 360;
      this._broadcastRoom({ type: 'player_heading', playerId: shooter.id, headingDeg: shooter.headingDeg }, shooter.id);
      return;
    }

    if (msg.type === 'shoot_hit') {
      if (!shooter.alive || this.room.ended) return;
      const weapon = getWeapon(msg.weaponId || shooter.weaponId);
      const nowMs = Date.now();
      if (nowMs - (shooter.lastShotMs || 0) < Math.floor(weapon.pvpCooldownMs * 0.88)) return;
      shooter.lastShotMs = nowMs;

      const enemies = Array.from(this.room.players.values()).filter(
        (p) => p.id !== shooter.id && p.alive && (this.room.matchMode !== 'teams' || p.team !== shooter.team)
      );
      if (enemies.length === 0) return;

      const shotSig = sanitizeSignature(msg.signature) || (sanitizeRgb(msg.targetRgb) ? { shirt: sanitizeRgb(msg.targetRgb) } : null);
      const shooterHeading = typeof msg.shooterHeading === 'number' && Number.isFinite(msg.shooterHeading)
        ? ((msg.shooterHeading % 360) + 360) % 360
        : shooter.headingDeg;
      const match = matchTargetPlayer(shotSig, shooterHeading, enemies, {
        shooterTeam: this.room.matchMode === 'teams' ? shooter.team : null,
        maxVisualDistance: 0.44,
      });

      if (match.rejected || !match.target) {
        this._sendToPlayer(shooter, { type: 'shot_rejected', reason: match.reason || 'bystander-rejected' });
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
        shooter.streak += 1;
        shooter.score += 100;

        const ts = this.room.matchMode === 'teams' ? this._getTeamScores() : null;
        const reached = this.room.matchMode === 'teams'
          ? (ts.red >= this.room.winKills || ts.blue >= this.room.winKills)
          : shooter.kills >= this.room.winKills;

        if (!reached) {
          setTimeout(() => {
            if (!this.room || !this.room.players.has(target.id) || this.room.ended) return;
            target.hp = target.maxHp;
            target.alive = true;
            target.medkits = 1;
            this._broadcastRoom({ type: 'respawn', playerId: target.id, room: this._serializeRoom() });
          }, 3000);
        } else {
          setTimeout(() => this._finishMatch('kill_limit'), 250);
        }
      }

      this._broadcastRoom({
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
        shooterStreak: shooter.streak,
        matchConfidence: match.confidence,
        matchReason: match.reason,
        room: this._serializeRoom(),
      });
      return;
    }

    if (msg.type === 'reset_match') {
      this.room.ended = false;
      this.room.started = this.room.players.size >= 2;
      this.room.endsAt = this.room.started ? Date.now() + this.room.durationSec * 1000 : null;
      for (const p of this.room.players.values()) {
        p.hp = p.maxHp;
        p.alive = true;
        p.medkits = 1;
        p.kills = 0;
        p.deaths = 0;
        p.streak = 0;
        p.headshots = 0;
        p.hits = 0;
        p.damageDealt = 0;
        p.score = 0;
      }
      this._broadcastRoom({ type: 'match_reset', room: this._serializeRoom() });
    }
  }

  close() {
    this._closed = true;
    this.readyState = 3;
    if (this._timerInterval) {
      clearInterval(this._timerInterval);
      this._timerInterval = null;
    }
    try { this.hostConn?.close(); } catch {}
    try { this.peer?.destroy(); } catch {}
  }
}
