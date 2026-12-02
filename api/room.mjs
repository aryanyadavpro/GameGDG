import {
  atomicSyncRoomDoc,
  deleteRoomDoc,
  fetchTopLeaderboard,
  getStorageInfo,
  loadRoomDoc,
  pruneStalePlayersFromRoom,
  recordLeaderboardEntry,
  saveRoomDoc
} from '../server/mongoStore.mjs';

const ROOM_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const TRIM_PALETTE = [0x00f0ff, 0xff2e88, 0xe6ff00, 0x22ff9a, 0xff8820, 0xb86bff];
const VALID_MODES = new Set(['race', 'coop', 'duel']);
const VALID_CLASSES = new Set(['blade', 'gunner']);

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

function generateId(prefix = 'p') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

async function generateRoomCode() {
  for (let attempt = 0; attempt < 24; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
    const existing = await loadRoomDoc(code);
    if (!existing) return code;
  }
  return `R${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    mapId: room.mapId,
    allowIndependentMaps: room.allowIndependentMaps,
    maxPlayers: room.maxPlayers,
    state: room.state,
    startedAt: room.startedAt,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      heroClass: p.heroClass,
      mapId: p.mapId,
      trimHex: p.trimHex,
      ready: p.ready,
      isHost: p.id === room.hostId,
      sector: p.sector || 0,
      kills: p.kills || 0,
      deaths: p.deaths || 0,
      hp: p.hp ?? 150,
      finished: Boolean(p.finished),
      finishTime: Number(p.finishTime) || 0
    }))
  };
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(typeof c === 'string' ? Buffer.from(c) : c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.end(JSON.stringify(data));
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return;
  }

  const info = await getStorageInfo();
  if (req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      service: 'ghostloop-vercel-mongo',
      storage: info.storage,
      mongoConfigured: info.mongoConfigured,
      reason: info.reason || undefined
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const action = String(body.action || '');
  const now = Date.now();

  if (action === 'ping') {
    sendJson(res, 200, {
      ok: true,
      t: Number(body.t) || 0,
      serverTime: now,
      storage: info.storage,
      mongoConfigured: info.mongoConfigured,
      reason: info.reason || undefined
    });
    return;
  }

  if (action === 'leaderboard') {
    const entries = await fetchTopLeaderboard(sanitizeMapId(body.mapId || 'MP1'), 10);
    sendJson(res, 200, { ok: true, entries, storage: info.storage });
    return;
  }

  if (action === 'create') {
    const selfId = String(body.peerId || generateId('v'));
    const prevCode = String(body.leaveCode || '').trim().toUpperCase();
    if (prevCode) {
      const prevRoom = await loadRoomDoc(prevCode);
      if (prevRoom) {
        prevRoom.players = prevRoom.players.filter((p) => p.id !== selfId);
        if (prevRoom.playerStates) delete prevRoom.playerStates[selfId];
        if (prevRoom.signalQueues) delete prevRoom.signalQueues[selfId];
        if (prevRoom.pvpQueues) delete prevRoom.pvpQueues[selfId];
        if (prevRoom.players.length === 0) {
          await deleteRoomDoc(prevCode);
        } else {
          if (prevRoom.hostId === selfId) prevRoom.hostId = prevRoom.players[0].id;
          await saveRoomDoc(prevRoom);
        }
      }
    }

    let code = await generateRoomCode();
    if (prevCode && code === prevCode) {
      code = await generateRoomCode();
    }
    const mode = VALID_MODES.has(body.mode) ? body.mode : 'race';
    const mapId = sanitizeMapId(body.mapId || 'MP1');
    const allowIndependentMaps = body.allowIndependentMaps !== false;
    const room = {
      code,
      hostId: selfId,
      mode,
      mapId,
      allowIndependentMaps,
      maxPlayers: Math.max(2, Math.min(6, Number(body.maxPlayers) || 6)),
      state: 'lobby',
      startedAt: 0,
      players: [
        {
          id: selfId,
          name: sanitizeName(body.name),
          heroClass: sanitizeHeroClass(body.heroClass),
          mapId,
          trimHex: TRIM_PALETTE[0],
          ready: true,
          sector: 0,
          kills: 0,
          deaths: 0,
          hp: 150,
          finished: false,
          finishTime: 0,
          lastSeen: now
        }
      ],
      playerStates: {},
      signalQueues: {},
      pvpQueues: {},
      bossState: null
    };
    const usedStorage = await saveRoomDoc(room);
    sendJson(res, 200, { ok: true, selfId, room: serializeRoom(room), storage: usedStorage });
    return;
  }

  const code = String(body.code || '').trim().toUpperCase();
  let room = await loadRoomDoc(code);
  if (!room) {
    const extra = info.storage !== 'mongodb'
      ? ` [Vercel fallback: ${info.reason || 'MongoDB inactive'}]`
      : '';
    sendJson(res, 404, {
      error: `Room ${code || '-----'} not found or expired.${extra}`,
      code: 'NOT_FOUND',
      storage: info.storage
    });
    return;
  }

  pruneStalePlayersFromRoom(room, now);

  if (action === 'join') {
    const selfId = String(body.peerId || generateId('v'));
    let existing = room.players.find((p) => p.id === selfId);
    if (!existing) {
      if (room.state === 'playing' && room.players.length > 0 && body.forceJoinPlaying !== true) {
        sendJson(res, 409, {
          error: `Room ${code} is currently under playing! Wait in lobby or join mid-match.`,
          code: 'IN_PROGRESS',
          roomCode: code,
          storage: info.storage
        });
        return;
      }
      if (room.players.length >= room.maxPlayers) {
        sendJson(res, 409, { error: `Room ${code} is full.`, code: 'FULL', roomCode: code });
        return;
      }
      const usedColors = new Set(room.players.map((p) => p.trimHex));
      const trimHex = TRIM_PALETTE.find((c) => !usedColors.has(c)) ?? TRIM_PALETTE[room.players.length % TRIM_PALETTE.length];
      existing = {
        id: selfId,
        name: sanitizeName(body.name),
        heroClass: sanitizeHeroClass(body.heroClass),
        mapId: room.allowIndependentMaps ? sanitizeMapId(body.mapId || room.mapId) : room.mapId,
        trimHex,
        ready: false,
        sector: 0,
        kills: 0,
        deaths: 0,
        hp: 150,
        finished: false,
        finishTime: 0,
        lastSeen: now
      };
      room.players.push(existing);
    } else {
      existing.lastSeen = now;
    }
    const usedStorage = await saveRoomDoc(room);
    sendJson(res, 200, { ok: true, selfId, room: serializeRoom(room), storage: usedStorage });
    return;
  }

  const peerId = String(body.peerId || '');
  const me = room.players.find((p) => p.id === peerId);
  if (me) me.lastSeen = now;

  if (action === 'leave') {
    room.players = room.players.filter((p) => p.id !== peerId);
    if (room.playerStates) delete room.playerStates[peerId];
    if (room.signalQueues) delete room.signalQueues[peerId];
    if (room.pvpQueues) delete room.pvpQueues[peerId];
    if (room.players.length === 0) {
      await deleteRoomDoc(code);
      sendJson(res, 200, { ok: true, room: null });
      return;
    }
    if (room.hostId === peerId) {
      room.hostId = room.players[0].id;
    }
    await saveRoomDoc(room);
    sendJson(res, 200, { ok: true, room: serializeRoom(room) });
    return;
  }

  if (action === 'player_update' && me) {
    if (body.name !== undefined) me.name = sanitizeName(body.name);
    if (body.heroClass !== undefined) me.heroClass = sanitizeHeroClass(body.heroClass);
    if (body.mapId !== undefined) {
      me.mapId = room.allowIndependentMaps ? sanitizeMapId(body.mapId) : room.mapId;
    }
    if (typeof body.ready === 'boolean') me.ready = body.ready;
    await saveRoomDoc(room);
    sendJson(res, 200, { ok: true, room: serializeRoom(room) });
    return;
  }

  if (action === 'room_settings' && room.hostId === peerId) {
    if (VALID_MODES.has(body.mode)) room.mode = body.mode;
    if (body.mapId !== undefined) room.mapId = sanitizeMapId(body.mapId);
    if (typeof body.allowIndependentMaps === 'boolean') {
      room.allowIndependentMaps = body.allowIndependentMaps;
    }
    if (!room.allowIndependentMaps || body.applyMapToAll === true) {
      for (const p of room.players) {
        p.mapId = room.mapId;
      }
    }
    await saveRoomDoc(room);
    sendJson(res, 200, { ok: true, room: serializeRoom(room) });
    return;
  }

  if (action === 'start_match' && room.hostId === peerId) {
    room.state = 'playing';
    room.startedAt = now;
    room.bossState = null;
    for (const p of room.players) {
      p.sector = 0;
      p.kills = 0;
      p.deaths = 0;
      p.hp = 150;
      p.finished = false;
      p.finishTime = 0;
    }
    await saveRoomDoc(room);
    sendJson(res, 200, { ok: true, room: serializeRoom(room) });
    return;
  }

  if (action === 'return_to_lobby' && room.hostId === peerId) {
    room.state = 'lobby';
    for (const p of room.players) {
      p.ready = p.id === room.hostId;
      p.finished = false;
    }
    await saveRoomDoc(room);
    sendJson(res, 200, { ok: true, room: serializeRoom(room) });
    return;
  }

  if (action === 'finish' && me) {
    me.finished = true;
    me.finishTime = Number(body.time) || 0;
    me.kills = Number(body.kills) || me.kills;
    me.deaths = Number(body.deaths) || me.deaths;
    await saveRoomDoc(room);
    await recordLeaderboardEntry({
      code: room.code,
      mode: room.mode,
      mapId: body.mapId || me.mapId,
      playerName: me.name,
      heroClass: me.heroClass,
      finishTime: me.finishTime,
      kills: me.kills,
      deaths: me.deaths
    });
    sendJson(res, 200, { ok: true, room: serializeRoom(room) });
    return;
  }

  if (action === 'sync') {
    let remoteStateObj = null;
    let meFields = null;

    if (me && body.state && typeof body.state === 'object') {
      const s = body.state;
      me.sector = Number(s.sector) || 0;
      me.kills = Number(s.kills) || 0;
      me.deaths = Number(s.deaths) || 0;
      me.hp = Number(s.hp) || 0;
      if (s.heroClass) me.heroClass = sanitizeHeroClass(s.heroClass);
      if (s.mapId) {
        me.mapId = room.allowIndependentMaps ? sanitizeMapId(s.mapId) : room.mapId;
      }
      meFields = {
        sector: me.sector,
        kills: me.kills,
        deaths: me.deaths,
        hp: me.hp,
        heroClass: me.heroClass,
        mapId: me.mapId
      };
      remoteStateObj = {
        type: 'REMOTE_STATE',
        id: peerId,
        name: me.name,
        trimHex: me.trimHex,
        heroClass: me.heroClass,
        mapId: me.mapId,
        t: now,
        x: Number(s.x) || 0,
        y: Number(s.y) || 0,
        z: Number(s.z) || 0,
        vx: Number(s.vx) || 0,
        vy: Number(s.vy) || 0,
        vz: Number(s.vz) || 0,
        yaw: Number(s.yaw) || 0,
        pitch: Number(s.pitch) || 0,
        pState: String(s.pState || 'GROUNDED'),
        wallSide: s.wallSide === 'left' || s.wallSide === 'right' ? s.wallSide : null,
        sector: me.sector,
        hp: me.hp,
        kills: me.kills,
        deaths: me.deaths,
        slashing: Boolean(s.slashing),
        slashStyle: Number(s.slashStyle) || 0,
        blocking: Boolean(s.blocking),
        shooting: Boolean(s.shooting),
        shotEndX: Number(s.shotEndX) || 0,
        shotEndY: Number(s.shotEndY) || 0,
        shotEndZ: Number(s.shotEndZ) || 0
      };
    }

    const formattedPvpHits = [];
    if (room.mode === 'duel' && Array.isArray(body.pvpHitsOut) && me) {
      for (const hit of body.pvpHitsOut) {
        if (!hit || !hit.targetId) continue;
        formattedPvpHits.push({
          targetId: String(hit.targetId),
          packet: {
            type: 'PVP_DAMAGE',
            attackerId: peerId,
            attackerName: me.name,
            dmg: Math.max(10, Math.min(100, Number(hit.dmg) || 40)),
            weapon: sanitizeHeroClass(hit.weapon || me.heroClass),
            slashStyle: Number(hit.slashStyle) || 0
          }
        });
      }
    }

    let nextBossHit = null;
    if (room.mode === 'coop' && body.bossHit && me) {
      const b = body.bossHit;
      if (!room.bossState || room.bossState.bossId !== b.bossId || Number(b.hp) < room.bossState.hp) {
        nextBossHit = {
          type: 'BOSS_SYNC',
          fromId: peerId,
          mapId: me.mapId,
          bossId: String(b.bossId || ''),
          hp: Number(b.hp) || 0,
          maxHp: Number(b.maxHp) || 1
        };
      }
    }

    // Atomic MongoDB field-level update & queue drain (safe under concurrent Vercel player polls)
    const mongoRes = await atomicSyncRoomDoc(code, peerId, {
      remoteState: remoteStateObj,
      meFields,
      signalsOut: body.signalsOut,
      pvpHitsOut: formattedPvpHits,
      bossHit: nextBossHit,
      now
    });

    let signalsForMe;
    let pvpHitsForMe;
    if (mongoRes && mongoRes.room) {
      room = mongoRes.room;
      signalsForMe = mongoRes.signalsForMe;
      pvpHitsForMe = mongoRes.pvpHitsForMe;
    } else {
      // In-memory fallback sync when MONGODB_URI is not set
      if (remoteStateObj) room.playerStates[peerId] = remoteStateObj;
      if (Array.isArray(body.signalsOut)) {
        for (const sig of body.signalsOut) {
          if (!sig || !sig.toId) continue;
          const tid = String(sig.toId);
          if (!room.signalQueues[tid]) room.signalQueues[tid] = [];
          room.signalQueues[tid].push({ fromId: peerId, kind: sig.kind, payload: sig.payload });
        }
      }
      for (const h of formattedPvpHits) {
        if (!room.pvpQueues[h.targetId]) room.pvpQueues[h.targetId] = [];
        room.pvpQueues[h.targetId].push(h.packet);
      }
      if (nextBossHit) room.bossState = nextBossHit;

      signalsForMe = room.signalQueues[peerId] || [];
      room.signalQueues[peerId] = [];
      pvpHitsForMe = room.pvpQueues[peerId] || [];
      room.pvpQueues[peerId] = [];
      await saveRoomDoc(room);
    }

    const remoteStates = [];
    for (const [id, st] of Object.entries(room.playerStates || {})) {
      if (id !== peerId) remoteStates.push(st);
    }

    sendJson(res, 200, {
      ok: true,
      room: serializeRoom(room),
      remoteStates,
      signalsForMe,
      pvpHitsForMe,
      bossSync: room.bossState
    });
    return;
  }

  sendJson(res, 200, { ok: true, room: serializeRoom(room) });
}
