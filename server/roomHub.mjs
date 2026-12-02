import http from 'node:http';
import crypto from 'node:crypto';
import {
  deleteRoomDoc,
  getStorageInfo,
  loadRoomDoc,
  recordLeaderboardEntry,
  saveRoomDoc
} from './mongoStore.mjs';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const ROOM_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const TRIM_PALETTE = [0x00f0ff, 0xff2e88, 0xe6ff00, 0x22ff9a, 0xff8820, 0xb86bff];
const VALID_MODES = new Set(['race', 'coop', 'duel']);
const VALID_CLASSES = new Set(['blade', 'gunner']);
const MAX_FRAME_BYTES = 262144;

function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function createWsSession(socket, onMessage, onClose) {
  let buffer = Buffer.alloc(0);
  let closed = false;
  let fragOpcode = 0;
  let fragChunks = [];

  const sendRaw = (opcode, buf) => {
    if (closed || socket.destroyed || !socket.writable) return;
    try {
      socket.write(encodeWsFrame(opcode, buf));
    } catch {
      close();
    }
  };

  const sendJson = (obj) => {
    sendRaw(0x01, Buffer.from(JSON.stringify(obj), 'utf8'));
  };

  const close = () => {
    if (closed) return;
    closed = true;
    try {
      if (!socket.destroyed && socket.writable) {
        socket.end(encodeWsFrame(0x08, Buffer.alloc(0)));
      }
    } catch {
      // ignore close write errors
    }
    onClose();
  };

  socket.setNoDelay(true);

  socket.on('data', (chunk) => {
    buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        const bigLen = buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_FRAME_BYTES)) {
          close();
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_FRAME_BYTES) {
        close();
        return;
      }

      const maskBytes = masked ? 4 : 0;
      if (buffer.length < offset + maskBytes + payloadLen) return;

      let maskKey = null;
      if (masked) {
        maskKey = buffer.subarray(offset, offset + 4);
        offset += 4;
      }

      const payload = Buffer.from(buffer.subarray(offset, offset + payloadLen));
      buffer = buffer.subarray(offset + payloadLen);

      if (maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i & 3];
        }
      }

      if (opcode === 0x08) {
        close();
        return;
      }
      if (opcode === 0x09) {
        sendRaw(0x0a, payload);
        continue;
      }
      if (opcode === 0x0a) {
        continue;
      }

      if (opcode === 0x01 || opcode === 0x02) {
        if (fin) {
          if (opcode === 0x01) {
            onMessage(payload.toString('utf8'));
          }
        } else {
          fragOpcode = opcode;
          fragChunks = [payload];
        }
      } else if (opcode === 0x00 && fragChunks.length > 0) {
        fragChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(fragChunks);
          const op = fragOpcode;
          fragChunks = [];
          fragOpcode = 0;
          if (op === 0x01) {
            onMessage(full.toString('utf8'));
          }
        }
      }
    }
  });

  socket.on('end', close);
  socket.on('close', close);
  socket.on('error', close);

  return { sendJson, close };
}

function sanitizeName(raw) {
  const trimmed = String(raw || 'RUNNER').trim().toUpperCase().replace(/[^A-Z0-9_\- ]/g, '');
  return (trimmed || 'RUNNER').slice(0, 16);
}

function sanitizeMapId(raw) {
  const id = String(raw || 'MP1').trim().toUpperCase();
  if (/^(L[1-5]|MP[1-3])$/.test(id)) return id;
  return 'MP1';
}

function sanitizeHeroClass(raw) {
  const c = String(raw || 'blade').trim().toLowerCase();
  return VALID_CLASSES.has(c) ? c : 'blade';
}

export function attachRoomHub(httpServer, wsPath = '/ws-mp') {
  const rooms = new Map();
  const peers = new Map();
  let nextPeerSeq = 1;

  const generateRoomCode = () => {
    for (let attempt = 0; attempt < 64; attempt++) {
      let code = '';
      for (let i = 0; i < 5; i++) {
        code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
      }
      if (!rooms.has(code)) return code;
    }
    return `R${Date.now().toString(36).slice(-4).toUpperCase()}`;
  };

  const serializeRoom = (room) => {
    const players = [];
    for (const p of room.players.values()) {
      players.push({
        id: p.id,
        name: p.name,
        heroClass: p.heroClass,
        mapId: p.mapId,
        trimHex: p.trimHex,
        ready: p.ready,
        isHost: p.id === room.hostId,
        sector: p.sector,
        kills: p.kills,
        deaths: p.deaths,
        hp: p.hp,
        finished: p.finished,
        finishTime: p.finishTime
      });
    }
    return {
      code: room.code,
      hostId: room.hostId,
      mode: room.mode,
      mapId: room.mapId,
      allowIndependentMaps: room.allowIndependentMaps,
      maxPlayers: room.maxPlayers,
      state: room.state,
      startedAt: room.startedAt,
      players
    };
  };

  const broadcastRoom = (room, payload, excludePeerId = null) => {
    for (const p of room.players.values()) {
      if (excludePeerId && p.id === excludePeerId) continue;
      p.ws.sendJson(payload);
    }
  };

  const removePeerFromRoom = (peer) => {
    if (!peer.roomCode) return;
    const room = rooms.get(peer.roomCode);
    peer.roomCode = null;
    if (!room) return;
    room.players.delete(peer.id);
    if (room.players.size === 0) {
      rooms.delete(room.code);
      void deleteRoomDoc(room.code);
      return;
    }
    if (room.hostId === peer.id) {
      const nextHost = room.players.values().next().value;
      room.hostId = nextHost.id;
      broadcastRoom(room, { type: 'HOST_MIGRATED', hostId: room.hostId });
    }
    const snap = serializeRoom(room);
    void saveRoomDoc({ ...snap, playerStates: {}, signalQueues: {}, pvpQueues: {}, bossState: null });
    broadcastRoom(room, { type: 'ROOM_SNAPSHOT', room: snap });
  };

  const persistRoomAsync = (room) => {
    const snap = serializeRoom(room);
    void saveRoomDoc({
      ...snap,
      players: snap.players.map((p) => ({ ...p, lastSeen: Date.now() })),
      playerStates: {},
      signalQueues: {},
      pvpQueues: {},
      bossState: null
    });
  };

  const handleMessage = (peer, rawText) => {
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'PING': {
        peer.ws.sendJson({ type: 'PONG', t: Number(msg.t) || 0, serverTime: Date.now() });
        break;
      }

      case 'CREATE_ROOM': {
        removePeerFromRoom(peer);
        const code = generateRoomCode();
        const mode = VALID_MODES.has(msg.mode) ? msg.mode : 'race';
        const mapId = sanitizeMapId(msg.mapId || 'MP1');
        const allowIndependentMaps = msg.allowIndependentMaps !== false;
        const maxPlayers = Math.max(2, Math.min(6, Number(msg.maxPlayers) || 6));

        const room = {
          code,
          hostId: peer.id,
          mode,
          mapId,
          allowIndependentMaps,
          maxPlayers,
          state: 'lobby',
          startedAt: 0,
          players: new Map()
        };
        const player = {
          id: peer.id,
          name: sanitizeName(msg.name),
          heroClass: sanitizeHeroClass(msg.heroClass),
          mapId,
          trimHex: TRIM_PALETTE[0],
          ready: true,
          sector: 0,
          kills: 0,
          deaths: 0,
          hp: 150,
          finished: false,
          finishTime: 0,
          ws: peer.ws
        };
        room.players.set(peer.id, player);
        rooms.set(code, room);
        peer.roomCode = code;

        const snapshot = serializeRoom(room);
        persistRoomAsync(room);
        peer.ws.sendJson({ type: 'ROOM_JOINED', selfId: peer.id, room: snapshot });
        break;
      }

      case 'JOIN_ROOM': {
        const code = String(msg.code || '').trim().toUpperCase();
        const tryJoin = async () => {
          let room = rooms.get(code);
          if (!room) {
            const dbDoc = await loadRoomDoc(code);
            if (dbDoc) {
              room = {
                code: dbDoc.code,
                hostId: dbDoc.hostId,
                mode: dbDoc.mode || 'race',
                mapId: dbDoc.mapId || 'MP1',
                allowIndependentMaps: dbDoc.allowIndependentMaps !== false,
                maxPlayers: dbDoc.maxPlayers || 6,
                state: dbDoc.state || 'lobby',
                startedAt: dbDoc.startedAt || 0,
                players: new Map()
              };
              for (const dp of dbDoc.players || []) {
                const existingPeer = peers.get(dp.id);
                if (existingPeer) {
                  room.players.set(dp.id, { ...dp, ws: existingPeer.ws });
                }
              }
              rooms.set(code, room);
            }
          }
          if (!room) {
            peer.ws.sendJson({ type: 'ERROR', code: 'NOT_FOUND', roomCode: code, message: `Room ${code || '-----'} not found.` });
            return;
          }
          if (room.state === 'playing' && room.players.size > 0 && !room.players.has(peer.id) && msg.forceJoinPlaying !== true) {
            peer.ws.sendJson({
              type: 'ERROR',
              code: 'IN_PROGRESS',
              roomCode: code,
              message: `Room ${code} is currently under playing! Wait in lobby or join mid-match.`
            });
            return;
          }
          if (room.players.size >= room.maxPlayers && !room.players.has(peer.id)) {
            peer.ws.sendJson({ type: 'ERROR', code: 'FULL', roomCode: code, message: `Room ${code} is full (${room.maxPlayers}/${room.maxPlayers}).` });
            return;
          }

          removePeerFromRoom(peer);
          const usedColors = new Set([...room.players.values()].map((p) => p.trimHex));
          const trimHex = TRIM_PALETTE.find((c) => !usedColors.has(c)) ?? TRIM_PALETTE[room.players.size % TRIM_PALETTE.length];
          const chosenMap = room.allowIndependentMaps ? sanitizeMapId(msg.mapId || room.mapId) : room.mapId;

          const player = {
            id: peer.id,
            name: sanitizeName(msg.name),
            heroClass: sanitizeHeroClass(msg.heroClass),
            mapId: chosenMap,
            trimHex,
            ready: false,
            sector: 0,
            kills: 0,
            deaths: 0,
            hp: 150,
            finished: false,
            finishTime: 0,
            ws: peer.ws
          };
          if (room.players.size === 0) room.hostId = peer.id;
          room.players.set(peer.id, player);
          peer.roomCode = code;

          const snapshot = serializeRoom(room);
          persistRoomAsync(room);
          peer.ws.sendJson({ type: 'ROOM_JOINED', selfId: peer.id, room: snapshot });
          broadcastRoom(room, { type: 'ROOM_SNAPSHOT', room: snapshot }, peer.id);

          if (room.state === 'playing') {
            peer.ws.sendJson({ type: 'MATCH_START', room: snapshot });
          }
        };
        void tryJoin();
        break;
      }

      case 'PLAYER_UPDATE': {
        if (!peer.roomCode) return;
        const room = rooms.get(peer.roomCode);
        const player = room?.players.get(peer.id);
        if (!room || !player) return;

        if (msg.name !== undefined) player.name = sanitizeName(msg.name);
        if (msg.heroClass !== undefined) player.heroClass = sanitizeHeroClass(msg.heroClass);
        if (msg.mapId !== undefined) {
          player.mapId = room.allowIndependentMaps ? sanitizeMapId(msg.mapId) : room.mapId;
        }
        if (typeof msg.ready === 'boolean') player.ready = msg.ready;

        broadcastRoom(room, { type: 'ROOM_SNAPSHOT', room: serializeRoom(room) });
        persistRoomAsync(room);
        break;
      }

      case 'UPDATE_ROOM_SETTINGS': {
        if (!peer.roomCode) return;
        const room = rooms.get(peer.roomCode);
        if (!room || room.hostId !== peer.id) return;

        if (VALID_MODES.has(msg.mode)) room.mode = msg.mode;
        if (msg.mapId !== undefined) room.mapId = sanitizeMapId(msg.mapId);
        if (typeof msg.allowIndependentMaps === 'boolean') {
          room.allowIndependentMaps = msg.allowIndependentMaps;
        }
        if (!room.allowIndependentMaps || msg.applyMapToAll === true) {
          for (const p of room.players.values()) {
            p.mapId = room.mapId;
          }
        }
        broadcastRoom(room, { type: 'ROOM_SNAPSHOT', room: serializeRoom(room) });
        persistRoomAsync(room);
        break;
      }

      case 'START_MATCH': {
        if (!peer.roomCode) return;
        const room = rooms.get(peer.roomCode);
        if (!room || room.hostId !== peer.id) return;

        room.state = 'playing';
        room.startedAt = Date.now();
        for (const p of room.players.values()) {
          p.sector = 0;
          p.kills = 0;
          p.deaths = 0;
          p.hp = 150;
          p.finished = false;
          p.finishTime = 0;
        }
        const snapshot = serializeRoom(room);
        persistRoomAsync(room);
        broadcastRoom(room, { type: 'MATCH_START', room: snapshot });
        break;
      }

      case 'RETURN_TO_LOBBY': {
        if (!peer.roomCode) return;
        const room = rooms.get(peer.roomCode);
        if (!room || room.hostId !== peer.id) return;
        room.state = 'lobby';
        for (const p of room.players.values()) {
          p.ready = p.id === room.hostId;
          p.finished = false;
        }
        persistRoomAsync(room);
        broadcastRoom(room, { type: 'ROOM_SNAPSHOT', room: serializeRoom(room) });
        break;
      }

      case 'STATE_SYNC': {
        if (!peer.roomCode) return;
        const room = rooms.get(peer.roomCode);
        const player = room?.players.get(peer.id);
        if (!room || !player) return;

        player.sector = Number(msg.sector) || 0;
        player.kills = Number(msg.kills) || 0;
        player.deaths = Number(msg.deaths) || 0;
        player.hp = Number(msg.hp) || 0;
        if (msg.heroClass) player.heroClass = sanitizeHeroClass(msg.heroClass);
        if (msg.mapId) {
          player.mapId = room.allowIndependentMaps ? sanitizeMapId(msg.mapId) : room.mapId;
        }

        broadcastRoom(
          room,
          {
            type: 'REMOTE_STATE',
            id: peer.id,
            name: player.name,
            trimHex: player.trimHex,
            heroClass: player.heroClass,
            mapId: player.mapId,
            t: Date.now(),
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            vx: Number(msg.vx) || 0,
            vy: Number(msg.vy) || 0,
            vz: Number(msg.vz) || 0,
            yaw: Number(msg.yaw) || 0,
            pitch: Number(msg.pitch) || 0,
            pState: String(msg.pState || 'GROUNDED'),
            wallSide: msg.wallSide === 'left' || msg.wallSide === 'right' ? msg.wallSide : null,
            sector: player.sector,
            hp: player.hp,
            kills: player.kills,
            deaths: player.deaths,
            slashing: Boolean(msg.slashing),
            slashStyle: Number(msg.slashStyle) || 0,
            blocking: Boolean(msg.blocking),
            shooting: Boolean(msg.shooting),
            shotEndX: Number(msg.shotEndX) || 0,
            shotEndY: Number(msg.shotEndY) || 0,
            shotEndZ: Number(msg.shotEndZ) || 0
          },
          peer.id
        );
        break;
      }

      case 'PVP_HIT': {
        if (!peer.roomCode) return;
        const room = rooms.get(peer.roomCode);
        if (!room || room.mode !== 'duel') return;
        const target = room.players.get(String(msg.targetId || ''));
        const attacker = room.players.get(peer.id);
        if (!target || !attacker || target.mapId !== attacker.mapId) return;
        target.ws.sendJson({
          type: 'PVP_DAMAGE',
          attackerId: peer.id,
          attackerName: attacker.name,
          dmg: Math.max(10, Math.min(100, Number(msg.dmg) || 40)),
          weapon: sanitizeHeroClass(msg.weapon || attacker.heroClass),
          slashStyle: Number(msg.slashStyle) || 0
        });
        break;
      }

      case 'BOSS_HIT': {
        if (!peer.roomCode) return;
        const room = rooms.get(peer.roomCode);
        const sender = room?.players.get(peer.id);
        if (!room || !sender || room.mode !== 'coop') return;
        broadcastRoom(
          room,
          {
            type: 'BOSS_SYNC',
            fromId: peer.id,
            mapId: sender.mapId,
            bossId: String(msg.bossId || ''),
            hp: Number(msg.hp) || 0,
            maxHp: Number(msg.maxHp) || 1
          },
          peer.id
        );
        break;
      }

      case 'PLAYER_FINISHED': {
        if (!peer.roomCode) return;
        const room = rooms.get(peer.roomCode);
        const player = room?.players.get(peer.id);
        if (!room || !player) return;
        player.finished = true;
        player.finishTime = Number(msg.time) || 0;
        player.kills = Number(msg.kills) || player.kills;
        player.deaths = Number(msg.deaths) || player.deaths;
        persistRoomAsync(room);
        void recordLeaderboardEntry({
          code: room.code,
          mode: room.mode,
          mapId: msg.mapId || player.mapId,
          playerName: player.name,
          heroClass: player.heroClass,
          finishTime: player.finishTime,
          kills: player.kills,
          deaths: player.deaths
        });
        broadcastRoom(room, { type: 'ROOM_SNAPSHOT', room: serializeRoom(room) });
        break;
      }

      case 'LEAVE_ROOM': {
        removePeerFromRoom(peer);
        break;
      }
    }
  };

  const onUpgrade = (req, socket, head) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath !== wsPath) return;

    const key = req.headers['sec-websocket-key'];
    if (!key || typeof key !== 'string') {
      socket.destroy();
      return;
    }

    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n'
      ].join('\r\n')
    );

    if (head && head.length > 0) {
      socket.unshift(head);
    }

    const peerId = `p${nextPeerSeq++}`;
    const peer = { id: peerId, roomCode: null, ws: null };
    const ws = createWsSession(
      socket,
      (text) => handleMessage(peer, text),
      () => {
        removePeerFromRoom(peer);
        peers.delete(peerId);
      }
    );
    peer.ws = ws;
    peers.set(peerId, peer);
    ws.sendJson({ type: 'WELCOME', peerId });
  };

  httpServer.on('upgrade', onUpgrade);

  return {
    getRoomCount: () => rooms.size,
    getPeerCount: () => peers.size,
    getRoom: (code) => {
      const r = rooms.get(code);
      return r ? serializeRoom(r) : null;
    },
    dispose: () => {
      httpServer.off('upgrade', onUpgrade);
      for (const peer of peers.values()) {
        peer.ws.close();
      }
      rooms.clear();
      peers.clear();
    }
  };
}

export async function createStandaloneRoomServer({ port = 3001, host = '0.0.0.0', wsPath = '/ws-mp' } = {}) {
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/health') {
      void getStorageInfo().then((info) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, storage: info.storage, rooms: hub.getRoomCount(), peers: hub.getPeerCount() }));
      });
      return;
    }
    res.writeHead(404);
    res.end('GHOSTLOOP Room Hub');
  });
  const hub = attachRoomHub(server, wsPath);

  await new Promise((resolve) => {
    server.listen(port, host, resolve);
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  return {
    server,
    hub,
    port: actualPort,
    close: () =>
      new Promise((resolve) => {
        hub.dispose();
        server.close(() => resolve());
      })
  };
}

export async function connectRoomWsTestClient(port, path = '/ws-mp') {
  const net = await import('node:net');
  const socket = net.createConnection({ host: '127.0.0.1', port });
  const key = crypto.randomBytes(16).toString('base64');
  const queue = [];
  const waiters = [];
  let buf = Buffer.alloc(0);
  let upgraded = false;

  const encodeClientJson = (obj) => {
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    const len = payload.length;
    const mask = crypto.randomBytes(4);
    const masked = Buffer.from(payload);
    for (let i = 0; i < len; i++) masked[i] ^= mask[i & 3];
    const header =
      len < 126
        ? Buffer.from([0x81, 0x80 | len])
        : Buffer.from([0x81, 0x80 | 126, (len >> 8) & 0xff, len & 0xff]);
    return Buffer.concat([header, mask, masked]);
  };

  const pushMsg = (msg) => {
    const w = waiters.shift();
    if (w) w(msg);
    else queue.push(msg);
  };

  await new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.on('connect', () => {
      socket.write(
        [
          `GET ${path} HTTP/1.1`,
          `Host: 127.0.0.1:${port}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${key}`,
          'Sec-WebSocket-Version: 13',
          '\r\n'
        ].join('\r\n')
      );
    });
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf('\r\n\r\n');
        if (idx === -1) return;
        const head = buf.subarray(0, idx).toString('utf8');
        if (!head.includes('101 Switching Protocols')) {
          reject(new Error(`WS handshake failed: ${head}`));
          return;
        }
        upgraded = true;
        buf = buf.subarray(idx + 4);
        resolve();
      }
      while (upgraded && buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          off = 4;
        }
        if (buf.length < off + len) return;
        const payload = buf.subarray(off, off + len);
        buf = buf.subarray(off + len);
        if (opcode === 0x01) {
          pushMsg(JSON.parse(payload.toString('utf8')));
        }
      }
    });
  });

  return {
    send: (obj) => socket.write(encodeClientJson(obj)),
    nextMsg: (predicate, timeoutMs = 2500) =>
      new Promise((resolve, reject) => {
        const start = Date.now();
        for (let i = 0; i < queue.length; i++) {
          const m = queue[i];
          if (!predicate || predicate(m)) {
            queue.splice(i, 1);
            resolve(m);
            return;
          }
        }
        const timer = setTimeout(() => reject(new Error('WS message timeout')), timeoutMs);
        const onMsg = (m) => {
          if (!predicate || predicate(m)) {
            clearTimeout(timer);
            resolve(m);
          } else {
            queue.push(m);
            if (Date.now() - start > timeoutMs) {
              clearTimeout(timer);
              reject(new Error('WS predicate timeout'));
            } else {
              waiters.push(onMsg);
            }
          }
        };
        waiters.push(onMsg);
      }),
    close: () =>
      new Promise((resolve) => {
        if (socket.destroyed) {
          resolve();
          return;
        }
        socket.once('close', () => resolve());
        try {
          if (socket.writable) {
            socket.write(Buffer.from([0x88, 0x80, 0, 0, 0, 0]));
          }
          socket.end();
        } catch {
          socket.destroy();
          resolve();
        }
      })
  };
}
