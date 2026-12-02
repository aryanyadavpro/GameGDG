import fs from 'node:fs';
import path from 'node:path';
import { MongoClient } from 'mongodb';

const ROOM_TTL_MS = 3600 * 1000;
const STALE_PLAYER_MS = 20000;

const memState =
  globalThis.__ghostloopMongoMemState ||
  (globalThis.__ghostloopMongoMemState = {
    rooms: new Map(),
    leaderboard: [],
    envLoaded: false,
    indexesEnsured: false,
    lastConnectFailAt: 0,
    lastErrorMsg: '',
    testDbOverride: null
  });

function loadLocalDotEnvOnce() {
  if (memState.envLoaded) return;
  memState.envLoaded = true;
  if (process.env.MONGODB_URI || process.env.VITEST) return;
  try {
    const envPath = path.join(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore local .env read issues (e.g. serverless read-only edge envs)
  }
}

export function setMongoDbOverrideForTests(dbOverride) {
  memState.testDbOverride = dbOverride;
  memState.indexesEnsured = false;
}

export function clearMemoryMongoForTests() {
  memState.rooms.clear();
  memState.leaderboard.length = 0;
}

export function isMongoConfigured() {
  loadLocalDotEnvOnce();
  return Boolean(memState.testDbOverride || (process.env.MONGODB_URI || '').trim());
}

export async function getMongoDb() {
  loadLocalDotEnvOnce();
  if (memState.testDbOverride) {
    return memState.testDbOverride;
  }

  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) return null;
  if (memState.lastConnectFailAt > 0 && Date.now() - memState.lastConnectFailAt < 15000) {
    return null;
  }

  const dbName = (process.env.MONGODB_DB_NAME || 'ghostloop').trim() || 'ghostloop';
  if (!globalThis.__ghostloopMongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 4500,
      connectTimeoutMS: 5000
    });
    globalThis.__ghostloopMongoClientPromise = client.connect().catch((err) => {
      globalThis.__ghostloopMongoClientPromise = null;
      memState.lastConnectFailAt = Date.now();
      memState.lastErrorMsg = `${err?.name || 'MongoError'}: ${String(err?.message || 'Connection failed').replace(/mongodb\+srv:\/\/[^@]+@/gi, 'mongodb+srv://***@').slice(0, 140)}`;
      throw err;
    });
  }

  const connectedClient = await globalThis.__ghostloopMongoClientPromise;
  memState.lastErrorMsg = '';
  const db = connectedClient.db(dbName);

  if (!memState.indexesEnsured) {
    memState.indexesEnsured = true;
    try {
      const roomsCol = db.collection('rooms');
      await roomsCol.createIndex({ code: 1 }, { unique: true });
      await roomsCol.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      const lbCol = db.collection('leaderboard');
      await lbCol.createIndex({ mapId: 1, finishTime: 1 });
      await lbCol.createIndex({ createdAt: -1 });
    } catch {
      // Non-fatal if indexes already exist or limited permissions
    }
  }

  return db;
}

function stripMongoId(doc) {
  if (!doc) return null;
  const copy = { ...doc };
  delete copy._id;
  delete copy.expiresAt;
  return copy;
}

export function pruneStalePlayersFromRoom(room, now = Date.now()) {
  if (!room || !Array.isArray(room.players)) return false;
  let changed = false;
  const keep = [];
  const droppedIds = new Set();

  for (const p of room.players) {
    if (now - (p.lastSeen || now) > STALE_PLAYER_MS) {
      droppedIds.add(p.id);
      changed = true;
    } else {
      keep.push(p);
    }
  }

  if (changed) {
    room.players = keep;
    for (const id of droppedIds) {
      if (room.playerStates) delete room.playerStates[id];
      if (room.signalQueues) delete room.signalQueues[id];
      if (room.pvpQueues) delete room.pvpQueues[id];
    }
    if (room.players.length > 0 && droppedIds.has(room.hostId)) {
      room.hostId = room.players[0].id;
    }
  }
  return changed;
}

export async function getStorageInfo() {
  loadLocalDotEnvOnce();
  const configured = Boolean(memState.testDbOverride || (process.env.MONGODB_URI || '').trim());
  try {
    const db = await getMongoDb();
    if (db) {
      return { storage: 'mongodb', ok: true, mongoConfigured: true, reason: '' };
    }
  } catch (err) {
    memState.lastErrorMsg = `${err?.name || 'MongoError'}: ${String(err?.message || 'Connection failed').replace(/mongodb\+srv:\/\/[^@]+@/gi, 'mongodb+srv://***@').slice(0, 140)}`;
  }
  const reason = !configured
    ? 'MONGODB_URI not set in environment'
    : memState.lastErrorMsg || 'MongoDB unreachable (in-memory cooldown)';
  return { storage: 'memory', ok: true, mongoConfigured: configured, reason };
}

export async function loadRoomDoc(code) {
  const key = String(code || '').trim().toUpperCase();
  if (!key) return null;
  try {
    const db = await getMongoDb();
    if (db) {
      const doc = await db.collection('rooms').findOne({ code: key });
      if (doc) {
        const clean = stripMongoId(doc);
        memState.rooms.set(key, clean);
        return clean;
      }
      return null;
    }
  } catch {
    // Fallback cleanly to memory
  }
  return memState.rooms.get(key) || null;
}

export async function saveRoomDoc(room) {
  const key = String(room.code || '').trim().toUpperCase();
  const now = Date.now();
  const docToStore = {
    ...room,
    code: key,
    updatedAt: now,
    expiresAt: new Date(now + ROOM_TTL_MS)
  };
  memState.rooms.set(key, stripMongoId(docToStore));

  try {
    const db = await getMongoDb();
    if (db) {
      await db.collection('rooms').replaceOne({ code: key }, docToStore, { upsert: true });
      return 'mongodb';
    }
  } catch {
    // Kept in memory fallback
  }
  return 'memory';
}

export async function deleteRoomDoc(code) {
  const key = String(code || '').trim().toUpperCase();
  memState.rooms.delete(key);
  try {
    const db = await getMongoDb();
    if (db) {
      await db.collection('rooms').deleteOne({ code: key });
    }
  } catch {
    // ignore
  }
}

export async function atomicSyncRoomDoc(code, peerId, { remoteState, meFields, signalsOut, pvpHitsOut, bossHit, now }) {
  const key = String(code || '').trim().toUpperCase();
  try {
    const db = await getMongoDb();
    if (db) {
      const col = db.collection('rooms');
      const setOps = {
        updatedAt: now,
        expiresAt: new Date(now + ROOM_TTL_MS)
      };

      if (remoteState) {
        setOps[`playerStates.${peerId}`] = remoteState;
      }
      if (meFields) {
        setOps['players.$[me].sector'] = meFields.sector;
        setOps['players.$[me].kills'] = meFields.kills;
        setOps['players.$[me].deaths'] = meFields.deaths;
        setOps['players.$[me].hp'] = meFields.hp;
        setOps['players.$[me].heroClass'] = meFields.heroClass;
        setOps['players.$[me].mapId'] = meFields.mapId;
        setOps['players.$[me].lastSeen'] = now;
      } else {
        setOps['players.$[me].lastSeen'] = now;
      }

      const pushOps = {};
      if (Array.isArray(signalsOut)) {
        for (const sig of signalsOut) {
          if (!sig || !sig.toId) continue;
          const field = `signalQueues.${String(sig.toId)}`;
          if (!pushOps[field]) pushOps[field] = { $each: [] };
          pushOps[field].$each.push({ fromId: peerId, kind: sig.kind, payload: sig.payload });
        }
      }
      if (Array.isArray(pvpHitsOut)) {
        for (const hit of pvpHitsOut) {
          if (!hit || !hit.targetId) continue;
          const field = `pvpQueues.${String(hit.targetId)}`;
          if (!pushOps[field]) pushOps[field] = { $each: [] };
          pushOps[field].$each.push(hit.packet);
        }
      }

      if (bossHit) {
        setOps.bossState = bossHit;
      }

      const updateDoc = { $set: setOps };
      if (Object.keys(pushOps).length > 0) {
        updateDoc.$push = pushOps;
      }

      // First push updates and merge player's own state atomically
      const merged = await col.findOneAndUpdate(
        { code: key },
        updateDoc,
        {
          arrayFilters: [{ 'me.id': peerId }],
          returnDocument: 'after'
        }
      );

      if (!merged) return { room: null, signalsForMe: [], pvpHitsForMe: [] };

      const signalsForMe = (merged.signalQueues && merged.signalQueues[peerId]) || [];
      const pvpHitsForMe = (merged.pvpQueues && merged.pvpQueues[peerId]) || [];

      if (signalsForMe.length > 0 || pvpHitsForMe.length > 0) {
        await col.updateOne(
          { code: key },
          {
            $set: {
              [`signalQueues.${peerId}`]: [],
              [`pvpQueues.${peerId}`]: []
            }
          }
        );
      }

      const clean = stripMongoId(merged);
      memState.rooms.set(key, clean);
      return { room: clean, signalsForMe, pvpHitsForMe };
    }
  } catch {
    // Fall back to in-memory room object below
  }

  return null;
}

export async function recordLeaderboardEntry(entry) {
  const cleanEntry = {
    code: String(entry.code || ''),
    mode: String(entry.mode || 'race'),
    mapId: String(entry.mapId || 'MP1'),
    playerName: String(entry.playerName || 'RUNNER'),
    heroClass: entry.heroClass === 'gunner' ? 'gunner' : 'blade',
    finishTime: Number(entry.finishTime) || 0,
    kills: Number(entry.kills) || 0,
    deaths: Number(entry.deaths) || 0,
    createdAt: Date.now()
  };

  memState.leaderboard.push(cleanEntry);
  if (memState.leaderboard.length > 200) {
    memState.leaderboard.shift();
  }

  try {
    const db = await getMongoDb();
    if (db) {
      await db.collection('leaderboard').insertOne({ ...cleanEntry });
    }
  } catch {
    // ignore
  }
}

export async function fetchTopLeaderboard(mapId, limit = 10) {
  const cleanMap = String(mapId || 'MP1').toUpperCase();
  try {
    const db = await getMongoDb();
    if (db) {
      const docs = await db
        .collection('leaderboard')
        .find({ mapId: cleanMap })
        .sort({ finishTime: 1 })
        .limit(limit)
        .toArray();
      return docs.map((d) => stripMongoId(d));
    }
  } catch {
    // Fallback to memory
  }

  return memState.leaderboard
    .filter((e) => e.mapId === cleanMap)
    .sort((a, b) => a.finishTime - b.finishTime)
    .slice(0, limit);
}
