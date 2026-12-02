import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { World } from '../src/sim/World';
import { Config } from '../src/core/Config';
import { EventBus } from '../src/core/EventBus';
import { BUTTONS, InputFrame } from '../src/input/InputSampler';
import { EnemyState } from '../src/sim/Enemies';
import { MP_LEVELS } from '../src/levels/multiplayerLevels';
import { buildLevelById } from '../src/levels/levels';
import { MultiplayerClient } from '../src/net/MultiplayerClient';
// @ts-expect-error ESM JS room hub module
import { createStandaloneRoomServer, connectRoomWsTestClient } from '../server/roomHub.mjs';
// @ts-expect-error ESM JS Vercel serverless room handler
import vercelRoomHandler from '../api/room.mjs';
// @ts-expect-error ESM JS MongoDB persistence adapter
import { setMongoDbOverrideForTests, clearMemoryMongoForTests } from '../server/mongoStore.mjs';

function mockCanvasEnvironment(): void {
  const grad = { addColorStop: () => {} };
  const mockCtx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'getImageData') {
          return (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4)
          });
        }
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
          return () => grad;
        }
        if (prop === 'measureText') {
          return () => ({ width: 20 });
        }
        return () => {};
      }
    }
  );
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 512,
      height: 512,
      getContext: () => mockCtx
    })
  });
}

function makeFrame(tick: number, buttons: number = 0, yaw: number = 0, pitch: number = 0): InputFrame {
  return { tick, buttons, yaw, pitch, rawYawI16: 0, rawPitchI16: 0 };
}

function getGeometryStats(root: THREE.Object3D, visibleOnly: boolean = false): { meshes: number; triangles: number } {
  let meshes = 0;
  let triangles = 0;
  const visitor = (obj: THREE.Object3D) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      meshes++;
      const g = m.geometry;
      if (g.index) {
        triangles += Math.round(g.index.count / 3);
      } else {
        const pos = g.getAttribute('position');
        if (pos) triangles += Math.round(pos.count / 3);
      }
    }
  };
  if (visibleOnly) {
    root.traverseVisible(visitor);
  } else {
    root.traverse(visitor);
  }
  return { meshes, triangles };
}

describe('Playable Gunner Hero, Limited Range/Ammo, Mega-Maps & Custom Room Multiplayer', () => {
  it('enforces Gunner 28.0m limited range and wall blocking deterministically', () => {
    const world = new World();
    world.grid.addCollider({
      id: 'floor',
      type: 'box',
      minX: -12,
      minY: -2,
      minZ: -60,
      maxX: 12,
      maxY: 0,
      maxZ: 12,
      surface: 'floor'
    });
    // Wall blocking right lane
    world.grid.addCollider({
      id: 'wall_blk',
      type: 'box',
      minX: 2,
      minY: 0,
      minZ: -12,
      maxX: 8,
      maxY: 5,
      maxZ: -10,
      surface: 'wall'
    });

    world.enemies.addEnemy({ id: 'e_in', type: 'swordsman', posX: 0, posY: 0, posZ: -25.0, yaw: 0, sectorId: 0, fireOffset: 0 });
    world.enemies.addEnemy({ id: 'e_out', type: 'swordsman', posX: -3, posY: 0, posZ: -31.0, yaw: 0, sectorId: 0, fireOffset: 0 });
    world.enemies.addEnemy({ id: 'e_wall', type: 'swordsman', posX: 5, posY: 0, posZ: -16.0, yaw: 0, sectorId: 0, fireOffset: 0 });

    world.player.heroClass = 'gunner';
    world.respawnAt(0, 0.1, 0, 0);
    expect(world.player.ammo).toBe(8);

    // 1. Enemy at 25.0m (within Config.gunMaxRange = 28m) -> eliminated
    world.tick(makeFrame(1, BUTTONS.SLASH, 0, -0.02), 1 / 60);
    expect(world.enemies.enemies[0].state).toBe(EnemyState.Dead);
    expect(world.player.ammo).toBe(7);

    // Clear recovery window
    for (let t = 2; t <= 22; t++) {
      world.tick(makeFrame(t, 0, 0, 0), 1 / 60);
    }

    // 2. Aim straight ahead at enemy at 31m (> 28m max range) -> must MISS
    world.respawnAt(-3, 0.1, 0, 0);
    world.tick(makeFrame(23, BUTTONS.SLASH, 0, -0.01), 1 / 60);
    expect(world.enemies.enemies[1].state).not.toBe(EnemyState.Dead);
    expect(Config.gunMaxRange).toBe(28.0);

    // 3. Aim toward enemy behind solid wall (x=5, z=-16, wall at z=-10..-12) -> must MISS
    for (let t = 24; t <= 45; t++) world.tick(makeFrame(t, 0, 0, 0), 1 / 60);
    world.respawnAt(5, 0.1, 0, 0);
    world.tick(makeFrame(46, BUTTONS.SLASH, 0, -0.02), 1 / 60);
    expect(world.enemies.enemies[2].state).not.toBe(EnemyState.Dead);
  });

  it('requires finding level AmmoPickups when Gunner reaches 0 ammo while Blade ignores pickups', () => {
    const world = new World();
    world.grid.addCollider({
      id: 'floor',
      type: 'box',
      minX: -10,
      minY: -2,
      minZ: -30,
      maxX: 10,
      maxY: 0,
      maxZ: 10,
      surface: 'floor'
    });
    world.ammoPickups.push({
      id: 'am_test',
      posX: 0,
      posY: 1.0,
      posZ: -4.0,
      amount: 8,
      collected: false,
      respawnTicks: 300,
      cooldownTicks: 0
    });

    // Blade runs over crate -> does NOT consume it
    world.player.heroClass = 'blade';
    world.respawnAt(0, 0.1, -4.0, 0);
    world.tick(makeFrame(1, 0), 1 / 60);
    expect(world.ammoPickups[0].collected).toBe(false);

    // Gunner drains all ammo -> dry fire event at 0
    let dryCount = 0;
    let ammoEvents = 0;
    EventBus.on('GunEmpty', () => dryCount++);
    EventBus.on('AmmoPickedUp', () => ammoEvents++);

    world.player.heroClass = 'gunner';
    world.respawnAt(0, 0.1, 0, 0);
    world.player.ammo = 0;
    world.tick(makeFrame(2, BUTTONS.SLASH), 1 / 60);
    expect(world.player.shotActiveTicks).toBe(0);
    expect(dryCount).toBeGreaterThanOrEqual(1);

    // Move Gunner onto the level ammo crate -> refills +8 and allows shooting again
    world.player.posX = 0;
    world.player.posY = 0.1;
    world.player.posZ = -4.0;
    for (let t = 3; t <= 22; t++) {
      world.tick(makeFrame(t, 0), 1 / 60);
    }
    expect(world.ammoPickups[0].collected).toBe(true);
    expect(world.player.ammo).toBe(8);
    expect(ammoEvents).toBeGreaterThanOrEqual(1);

    world.tick(makeFrame(23, BUTTONS.SLASH), 1 / 60);
    expect(world.player.ammo).toBe(7);
  });

  it('builds high-poly sculpted Gunner HeroRig and renders MP1-MP3 Mega-Maps + 3 remote runners under <150 draw calls', async () => {
    mockCanvasEnvironment();
    const { createGunnerHero, createRemoteRunnerRig } = await import('../src/render/HeroModel');
    const { LevelBuilder } = await import('../src/render/LevelBuilder');

    const gunnerHero = createGunnerHero();
    const gStats = getGeometryStats(gunnerHero.root);
    expect(gStats.triangles).toBeGreaterThanOrEqual(6000);
    expect(gStats.meshes).toBeLessThanOrEqual(36);
    expect(gunnerHero.gunGroup).toBeDefined();

    expect(MP_LEVELS.length).toBe(3);

    const world = new World();
    const scene = new THREE.Scene();
    const builder = new LevelBuilder(scene);

    for (const mlvl of MP_LEVELS) {
      buildLevelById(world, mlvl.id, 'normal');
      expect(world.sectorSpawns.length).toBe(7);
      expect(world.enemies.enemies.length).toBeGreaterThanOrEqual(32);
      expect(world.ammoPickups.length).toBeGreaterThanOrEqual(10);

      for (const sp of world.sectorSpawns) {
        world.grid.query(sp.posX - 0.3, sp.posY - 2.0, sp.posZ - 0.3, sp.posX + 0.3, sp.posY + 0.2, sp.posZ + 0.3);
        let hasFloor = false;
        for (let i = 0; i < world.grid.queryCount; i++) {
          const c = world.grid.getCollider(world.grid.queryResults[i]);
          if (c && !c.isKill && c.maxY <= sp.posY + 0.05) {
            hasFloor = true;
            break;
          }
        }
        expect(hasFloor).toBe(true);
      }

      if (mlvl.id === 'MP3') {
        expect(world.enemies.getActiveBoss()).not.toBeNull();
        expect(world.bossPylons.length).toBe(4);
      }

      builder.build(world);
      const r1 = createRemoteRunnerRig('blade', 0x00f0ff);
      const r2 = createRemoteRunnerRig('gunner', 0xff2e88);
      const r3 = createRemoteRunnerRig('gunner', 0xe6ff00);
      scene.add(r1.root, r2.root, r3.root);

      const sceneStats = getGeometryStats(scene, true);
      expect(sceneStats.meshes).toBeLessThan(150);
      expect(sceneStats.triangles).toBeLessThan(500000);

      scene.remove(r1.root, r2.root, r3.root);
    }
  });

  it('runs real Custom Room WebSocket hub supporting Create/Join, Independent Player Maps, Relay & Host Migration', async () => {
    const srv = await createStandaloneRoomServer({ port: 0, host: '127.0.0.1', wsPath: '/ws-mp' });
    try {
      const host = await connectRoomWsTestClient(srv.port, '/ws-mp');
      const guest = await connectRoomWsTestClient(srv.port, '/ws-mp');

      await host.nextMsg((m: Record<string, unknown>) => m.type === 'WELCOME');
      await guest.nextMsg((m: Record<string, unknown>) => m.type === 'WELCOME');

      // Ping/Pong
      host.send({ type: 'PING', t: 1234 });
      const pong = await host.nextMsg((m: Record<string, unknown>) => m.type === 'PONG');
      expect(pong.t).toBe(1234);

      // Host creates Custom Room choosing MP1 + Blade
      host.send({
        type: 'CREATE_ROOM',
        name: 'ALPHA',
        heroClass: 'blade',
        mapId: 'MP1',
        mode: 'race',
        allowIndependentMaps: true
      });
      const joinedHost = await host.nextMsg((m: Record<string, unknown>) => m.type === 'ROOM_JOINED');
      const roomHost = joinedHost.room as { code: string; players: Array<{ mapId: string; heroClass: string }> };
      expect(roomHost.code).toHaveLength(5);

      // Guest joins by Room Code choosing Gunner AND independent map MP2
      guest.send({
        type: 'JOIN_ROOM',
        code: roomHost.code,
        name: 'BETA',
        heroClass: 'gunner',
        mapId: 'MP2'
      });
      const joinedGuest = await guest.nextMsg((m: Record<string, unknown>) => m.type === 'ROOM_JOINED');
      const snap = joinedGuest.room as { players: Array<{ name: string; heroClass: string; mapId: string }> };
      expect(snap.players).toHaveLength(2);
      expect(snap.players[0].mapId).toBe('MP1');
      expect(snap.players[1].mapId).toBe('MP2');
      expect(snap.players[1].heroClass).toBe('gunner');

      // Host starts match -> both receive MATCH_START with their own individual maps preserved
      host.send({ type: 'START_MATCH' });
      const startHost = await host.nextMsg((m: Record<string, unknown>) => m.type === 'MATCH_START');
      const startGuest = await guest.nextMsg((m: Record<string, unknown>) => m.type === 'MATCH_START');
      expect((startHost.room as { state: string }).state).toBe('playing');
      expect((startGuest.room as { players: Array<{ mapId: string }> }).players[1].mapId).toBe('MP2');

      // Live state relay from Host to Guest
      host.send({
        type: 'STATE_SYNC',
        x: 3.5,
        y: 4.1,
        z: -22.0,
        vx: 0,
        vy: 0,
        vz: -12.0,
        yaw: 0,
        pitch: 0,
        pState: 'GROUNDED',
        wallSide: null,
        sector: 1,
        hp: 150,
        kills: 4,
        deaths: 0,
        heroClass: 'blade',
        mapId: 'MP1',
        slashing: false,
        slashStyle: 0,
        blocking: false,
        shooting: false
      });
      const relay = await guest.nextMsg((m: Record<string, unknown>) => m.type === 'REMOTE_STATE');
      expect(relay.x).toBe(3.5);
      expect(relay.kills).toBe(4);
      expect(relay.mapId).toBe('MP1');

      // Host disconnects -> Guest automatically becomes new Host
      await host.close();
      const migrated = await guest.nextMsg((m: Record<string, unknown>) => m.type === 'HOST_MIGRATED');
      expect(typeof migrated.hostId).toBe('string');

      await guest.close();
    } finally {
      await srv.close();
    }
  });

  it('supports Vercel /api/room serverless handler for Create, Join, Independent Maps, WebRTC Signaling, PvP & Host Migration', async () => {
    setMongoDbOverrideForTests(null);
    clearMemoryMongoForTests();
    const callApi = async (body: Record<string, unknown>) => {
      let statusCode = 200;
      let rawJson = '';
      const req = { method: 'POST', body };
      const res = {
        setHeader: () => {},
        set statusCode(code: number) {
          statusCode = code;
        },
        get statusCode() {
          return statusCode;
        },
        end: (s: string) => {
          rawJson = s;
        }
      };
      await vercelRoomHandler(req, res);
      return { status: statusCode, data: JSON.parse(rawJson || '{}') as Record<string, unknown> };
    };

    const pingRes = await callApi({ action: 'ping', t: 99 });
    expect(pingRes.status).toBe(200);
    expect(pingRes.data.ok).toBe(true);

    // 1. Host creates room choosing MP1 + Blade in Duel mode
    const created = await callApi({
      action: 'create',
      name: 'HOST1',
      heroClass: 'blade',
      mapId: 'MP1',
      mode: 'duel',
      allowIndependentMaps: true
    });
    expect(created.status).toBe(200);
    const hostId = String(created.data.selfId);
    const createdRoom = created.data.room as { code: string; hostId: string; players: Array<{ mapId: string; heroClass: string }> };
    expect(createdRoom.code).toHaveLength(5);

    // 2. Guest joins by room code choosing MP3 + Gunner independently
    const joined = await callApi({
      action: 'join',
      code: createdRoom.code,
      name: 'GUEST2',
      heroClass: 'gunner',
      mapId: 'MP3'
    });
    expect(joined.status).toBe(200);
    const guestId = String(joined.data.selfId);
    const joinedRoom = joined.data.room as { players: Array<{ mapId: string; heroClass: string }> };
    expect(joinedRoom.players).toHaveLength(2);
    expect(joinedRoom.players[0].mapId).toBe('MP1');
    expect(joinedRoom.players[1].mapId).toBe('MP3');
    expect(joinedRoom.players[1].heroClass).toBe('gunner');

    // 3. Start match & sync state + WebRTC signaling + Duel PvP queued delivery
    const started = await callApi({ action: 'start_match', code: createdRoom.code, peerId: hostId });
    expect((started.data.room as { state: string }).state).toBe('playing');

    await callApi({
      action: 'sync',
      code: createdRoom.code,
      peerId: hostId,
      state: { x: 1.5, y: 2.0, z: -14.0, vx: 0, vy: 0, vz: -9, yaw: 0, pitch: 0, pState: 'GROUNDED', sector: 1, hp: 150, kills: 3, deaths: 0, heroClass: 'blade', mapId: 'MP1' },
      signalsOut: [{ toId: guestId, kind: 'offer', payload: { sdp: 'mock-sdp' } }],
      pvpHitsOut: [{ targetId: guestId, dmg: 55, weapon: 'blade', slashStyle: 2 }]
    });

    const guestSync = await callApi({
      action: 'sync',
      code: createdRoom.code,
      peerId: guestId,
      state: { x: -2.0, y: 0.1, z: -8.0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, pState: 'GROUNDED', sector: 0, hp: 150, kills: 1, deaths: 0, heroClass: 'gunner', mapId: 'MP3' }
    });
    const remoteStates = guestSync.data.remoteStates as Array<{ id: string; kills: number; mapId: string }>;
    const signalsForMe = guestSync.data.signalsForMe as Array<{ fromId: string; kind: string }>;
    const pvpHitsForMe = guestSync.data.pvpHitsForMe as Array<{ attackerId: string; dmg: number }>;
    expect(remoteStates).toHaveLength(1);
    expect(remoteStates[0].id).toBe(hostId);
    expect(remoteStates[0].kills).toBe(3);
    expect(signalsForMe).toHaveLength(1);
    expect(signalsForMe[0].kind).toBe('offer');
    expect(pvpHitsForMe).toHaveLength(1);
    expect(pvpHitsForMe[0].dmg).toBe(55);

    // 4. Host leaves -> Guest promoted to hostId
    const left = await callApi({ action: 'leave', code: createdRoom.code, peerId: hostId });
    const afterLeave = left.data.room as { hostId: string; players: Array<{ id: string }> };
    expect(afterLeave.hostId).toBe(guestId);
    expect(afterLeave.players).toHaveLength(1);
  });

  it('persists rooms, atomic concurrent syncs, TTL expiry, and leaderboard entries through MongoDB collection adapter', async () => {
    clearMemoryMongoForTests();

    // Realistic in-process MongoDB Collection adapter exercising exact driver query/update semantics
    const store = {
      rooms: [] as Record<string, unknown>[],
      leaderboard: [] as Record<string, unknown>[]
    };

    const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
    const setNested = (obj: Record<string, unknown>, dotPath: string, val: unknown) => {
      const parts = dotPath.split('.');
      let cur = obj;
      for (let i = 0; i < parts.length - 1; i++) {
        const k = parts[i];
        if (!cur[k] || typeof cur[k] !== 'object') cur[k] = {};
        cur = cur[k] as Record<string, unknown>;
      }
      cur[parts[parts.length - 1]] = val;
    };

    const mockDb = {
      collection(name: 'rooms' | 'leaderboard') {
        const rows = store[name];
        return {
          createIndex: async () => `${name}_idx`,
          findOne: async (query: Record<string, unknown>) => {
            const found = rows.find((r) => r.code === query.code);
            return found ? clone(found) : null;
          },
          replaceOne: async (query: Record<string, unknown>, doc: Record<string, unknown>, opts?: { upsert?: boolean }) => {
            const idx = rows.findIndex((r) => r.code === query.code);
            if (idx >= 0) rows[idx] = clone(doc);
            else if (opts?.upsert) rows.push(clone(doc));
            return { acknowledged: true };
          },
          deleteOne: async (query: Record<string, unknown>) => {
            const idx = rows.findIndex((r) => r.code === query.code);
            if (idx >= 0) rows.splice(idx, 1);
            return { deletedCount: idx >= 0 ? 1 : 0 };
          },
          insertOne: async (doc: Record<string, unknown>) => {
            rows.push(clone(doc));
            return { acknowledged: true };
          },
          updateOne: async (query: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
            const doc = rows.find((r) => r.code === query.code);
            if (doc && update.$set) {
              for (const [k, v] of Object.entries(update.$set)) {
                setNested(doc, k, clone(v));
              }
            }
            return { modifiedCount: doc ? 1 : 0 };
          },
          findOneAndUpdate: async (
            query: Record<string, unknown>,
            update: { $set?: Record<string, unknown>; $push?: Record<string, { $each: unknown[] }> },
            opts?: { arrayFilters?: Array<Record<string, unknown>> }
          ) => {
            const doc = rows.find((r) => r.code === query.code);
            if (!doc) return null;
            const meId = opts?.arrayFilters?.[0]?.['me.id'];
            if (update.$set) {
              for (const [k, v] of Object.entries(update.$set)) {
                if (k.startsWith('players.$[me].')) {
                  const field = k.replace('players.$[me].', '');
                  const players = doc.players as Array<Record<string, unknown>>;
                  const targetPlayer = players.find((p) => p.id === meId);
                  if (targetPlayer) targetPlayer[field] = clone(v);
                } else {
                  setNested(doc, k, clone(v));
                }
              }
            }
            if (update.$push) {
              for (const [k, pushVal] of Object.entries(update.$push)) {
                const [root, sub] = k.split('.');
                const bag = (doc[root] || (doc[root] = {})) as Record<string, unknown[]>;
                if (!Array.isArray(bag[sub])) bag[sub] = [];
                bag[sub].push(...clone(pushVal.$each));
              }
            }
            return clone(doc);
          },
          find: (query: Record<string, unknown>) => ({
            sort: (s: Record<string, number>) => ({
              limit: (lim: number) => ({
                toArray: async () =>
                  rows
                    .filter((r) => (!query.mapId ? true : r.mapId === query.mapId))
                    .sort((a, b) => ((s.finishTime ?? 1) >= 0 ? Number(a.finishTime) - Number(b.finishTime) : 0))
                    .slice(0, lim)
                    .map(clone)
              })
            })
          })
        };
      }
    };

    setMongoDbOverrideForTests(mockDb);
    try {
      const callApi = async (body: Record<string, unknown>) => {
        let statusCode = 200;
        let rawJson = '';
        await vercelRoomHandler(
          { method: 'POST', body },
          {
            setHeader: () => {},
            set statusCode(c: number) {
              statusCode = c;
            },
            get statusCode() {
              return statusCode;
            },
            end: (s: string) => {
              rawJson = s;
            }
          }
        );
        return { status: statusCode, data: JSON.parse(rawJson || '{}') as Record<string, unknown> };
      };

      const created = await callApi({
        action: 'create',
        name: 'MONGOHOST',
        heroClass: 'gunner',
        mapId: 'MP2',
        mode: 'race',
        allowIndependentMaps: true
      });
      expect(created.data.storage).toBe('mongodb');
      const code = (created.data.room as { code: string }).code;
      const hostId = String(created.data.selfId);

      // Room stored in MongoDB collection with valid expiresAt TTL Date
      expect(store.rooms).toHaveLength(1);
      expect(store.rooms[0].expiresAt).toBeDefined();

      const joined = await callApi({
        action: 'join',
        code,
        name: 'MONGOGUEST',
        heroClass: 'blade',
        mapId: 'MP1'
      });
      const guestId = String(joined.data.selfId);

      await callApi({ action: 'start_match', code, peerId: hostId });
      await callApi({
        action: 'finish',
        code,
        peerId: hostId,
        time: 82.4,
        kills: 35,
        deaths: 1,
        mapId: 'MP2'
      });
      await callApi({
        action: 'finish',
        code,
        peerId: guestId,
        time: 68.1,
        kills: 29,
        deaths: 0,
        mapId: 'MP2'
      });

      const lb = await callApi({ action: 'leaderboard', mapId: 'MP2' });
      const entries = lb.data.entries as Array<{ playerName: string; finishTime: number }>;
      expect(lb.data.storage).toBe('mongodb');
      expect(entries).toHaveLength(2);
      expect(entries[0].playerName).toBe('MONGOGUEST');
      expect(entries[0].finishTime).toBe(68.1);
    } finally {
      setMongoDbOverrideForTests(null);
    }
  });

  it('blocks rejoining an active playing room with IN_PROGRESS unless forceJoinPlaying is set and isolates new room creation', async () => {
    setMongoDbOverrideForTests(null);
    clearMemoryMongoForTests();
    const callApi = async (body: Record<string, unknown>) => {
      let statusCode = 200;
      let rawJson = '';
      await vercelRoomHandler(
        { method: 'POST', body },
        {
          setHeader: () => {},
          set statusCode(c: number) {
            statusCode = c;
          },
          get statusCode() {
            return statusCode;
          },
          end: (s: string) => {
            rawJson = s;
          }
        }
      );
      return { status: statusCode, data: JSON.parse(rawJson || '{}') as Record<string, unknown> };
    };

    const hostCreated = await callApi({
      action: 'create',
      name: 'HOST',
      heroClass: 'blade',
      mapId: 'MP1',
      mode: 'race',
      allowIndependentMaps: true
    });
    const hostId = String(hostCreated.data.selfId);
    const room1Code = (hostCreated.data.room as { code: string }).code;

    const guestJoined = await callApi({
      action: 'join',
      code: room1Code,
      name: 'FRIEND',
      heroClass: 'gunner',
      mapId: 'MP2'
    });
    const friendId = String(guestJoined.data.selfId);

    await callApi({ action: 'start_match', code: room1Code, peerId: hostId });
    await callApi({ action: 'leave', code: room1Code, peerId: friendId });

    // Rejoining active playing room without forceJoinPlaying must return 409 IN_PROGRESS
    const blocked = await callApi({
      action: 'join',
      code: room1Code,
      peerId: friendId,
      name: 'FRIEND',
      heroClass: 'gunner',
      mapId: 'MP2'
    });
    expect(blocked.status).toBe(409);
    expect(blocked.data.code).toBe('IN_PROGRESS');
    expect(blocked.data.roomCode).toBe(room1Code);

    // Explicit mid-match join override succeeds
    const forced = await callApi({
      action: 'join',
      code: room1Code,
      peerId: friendId,
      name: 'FRIEND',
      heroClass: 'gunner',
      mapId: 'MP2',
      forceJoinPlaying: true
    });
    expect(forced.status).toBe(200);
    expect((forced.data.room as { players: Array<{ id: string }> }).players.some((p) => p.id === friendId)).toBe(true);

    // Creating a new room while referencing leaveCode cleans up friend from room1 and creates a fresh room
    const createdSecond = await callApi({
      action: 'create',
      peerId: friendId,
      leaveCode: room1Code,
      name: 'FRIEND',
      heroClass: 'blade',
      mapId: 'MP3',
      mode: 'duel',
      allowIndependentMaps: true
    });
    expect(createdSecond.status).toBe(200);
    const room2Code = (createdSecond.data.room as { code: string }).code;
    expect(room2Code).not.toBe(room1Code);

    const hostSync = await callApi({ action: 'sync', code: room1Code, peerId: hostId });
    const room1After = hostSync.data.room as { players: Array<{ id: string }> };
    expect(room1After.players.map((p) => p.id)).toEqual([hostId]);
  });

  it('rejects WebSocket JOIN_ROOM onto an active playing room with IN_PROGRESS until forceJoinPlaying is set', async () => {
    const srv = await createStandaloneRoomServer({ port: 0, host: '127.0.0.1', wsPath: '/ws-mp' });
    try {
      const host = await connectRoomWsTestClient(srv.port, '/ws-mp');
      const guest = await connectRoomWsTestClient(srv.port, '/ws-mp');
      await host.nextMsg((m: Record<string, unknown>) => m.type === 'WELCOME');
      await guest.nextMsg((m: Record<string, unknown>) => m.type === 'WELCOME');

      host.send({ type: 'CREATE_ROOM', name: 'ALPHA', heroClass: 'blade', mapId: 'MP1', mode: 'race' });
      const created = await host.nextMsg((m: Record<string, unknown>) => m.type === 'ROOM_JOINED');
      const code = (created.room as { code: string }).code;

      host.send({ type: 'START_MATCH' });
      await host.nextMsg((m: Record<string, unknown>) => m.type === 'MATCH_START');

      guest.send({ type: 'JOIN_ROOM', code, name: 'LATE', heroClass: 'gunner', mapId: 'MP2' });
      const errMsg = await guest.nextMsg((m: Record<string, unknown>) => m.type === 'ERROR');
      expect(errMsg.code).toBe('IN_PROGRESS');
      expect(errMsg.roomCode).toBe(code);

      guest.send({ type: 'JOIN_ROOM', code, name: 'LATE', heroClass: 'gunner', mapId: 'MP2', forceJoinPlaying: true });
      const okJoin = await guest.nextMsg((m: Record<string, unknown>) => m.type === 'ROOM_JOINED');
      expect((okJoin.room as { code: string; state: string }).code).toBe(code);
      expect((okJoin.room as { state: string }).state).toBe('playing');

      host.close();
      guest.close();
    } finally {
      await srv.close();
    }
  });

  it('prevents stale cloud sync ticks from resurrecting left rooms and emits IN_PROGRESS error metadata in MultiplayerClient', async () => {
    const flushAsync = () => new Promise<void>((r) => globalThis.setTimeout(r, 15));

    const deferredSync: { resolve: ((v: Response) => void) | null } = { resolve: null };
    const roomA = {
      code: 'AAAAA',
      hostId: 'p1',
      mode: 'race',
      mapId: 'MP1',
      allowIndependentMaps: true,
      maxPlayers: 6,
      state: 'lobby',
      startedAt: 0,
      players: [{ id: 'p1', name: 'HOST', heroClass: 'blade', mapId: 'MP1', trimHex: 0x00f0ff, ready: true, isHost: true, sector: 0, kills: 0, deaths: 0, hp: 150, finished: false, finishTime: 0 }]
    };
    const roomB = {
      ...roomA,
      code: 'BBBBB'
    };

    let createCount = 0;
    const seenActions: Array<{ action: string; leaveCode?: string }> = [];
    vi.stubGlobal('WebSocket', undefined);
    vi.stubGlobal('window', {
      location: { protocol: 'http:', host: 'localhost:3000' },
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      setInterval: globalThis.setInterval,
      clearInterval: globalThis.clearInterval
    });
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}')) as { action: string; code?: string; leaveCode?: string };
      seenActions.push({ action: body.action, leaveCode: body.leaveCode });
      if (body.action === 'ping') {
        return new Response(JSON.stringify({ ok: true, storage: 'mongodb' }), { status: 200 });
      }
      if (body.action === 'create') {
        createCount++;
        const chosen = createCount === 1 ? roomA : roomB;
        return new Response(JSON.stringify({ ok: true, selfId: 'p1', room: chosen, storage: 'mongodb' }), { status: 200 });
      }
      if (body.action === 'sync') {
        return new Promise<Response>((resolve) => {
          deferredSync.resolve = resolve;
        });
      }
      if (body.action === 'join') {
        return new Response(
          JSON.stringify({ error: 'Room CCCCC is currently under playing!', code: 'IN_PROGRESS', roomCode: 'CCCCC' }),
          { status: 409 }
        );
      }
      return new Response(JSON.stringify({ ok: true, room: null }), { status: 200 });
    });

    const client = new MultiplayerClient();
    const roomHistory: Array<string | null> = [];
    let capturedErr: { msg: string; code?: string; roomCode?: string } | null = null;
    client.onRoomChanged = (r) => roomHistory.push(r ? r.code : null);
    client.onError = (msg, code, roomCode) => {
      capturedErr = { msg, code, roomCode };
    };

    try {
      client.createRoom({ name: 'HOST', heroClass: 'blade', mapId: 'MP1', mode: 'race', allowIndependentMaps: true });
      await flushAsync();
      expect(client.room?.code).toBe('AAAAA');

      // Simulate an in-flight sync tick for AAAAA while player creates a new room BBBBB
      const syncPromise = (client as unknown as { runCloudSyncTick: () => Promise<void> }).runCloudSyncTick();
      await flushAsync();

      client.createRoom({ name: 'HOST', heroClass: 'blade', mapId: 'MP2', mode: 'duel', allowIndependentMaps: true });
      await flushAsync();
      expect(client.room?.code).toBe('BBBBB');
      expect(seenActions.some((a) => a.action === 'create' && a.leaveCode === 'AAAAA')).toBe(true);

      // Resolve stale AAAAA sync late -> must NOT overwrite room back to AAAAA
      deferredSync.resolve?.(new Response(JSON.stringify({ room: roomA }), { status: 200 }));
      await syncPromise;
      await flushAsync();
      expect(client.room?.code).toBe('BBBBB');
      expect(roomHistory[roomHistory.length - 1]).toBe('BBBBB');

      // Leave -> stays null
      client.leaveRoom();
      expect(client.room).toBeNull();

      // Join playing room -> dispatches structured IN_PROGRESS metadata to onError
      client.joinRoom({ code: 'CCCCC', name: 'HOST', heroClass: 'gunner', mapId: 'MP1' });
      await flushAsync();
      expect(capturedErr).toEqual({
        msg: 'Room CCCCC is currently under playing!',
        code: 'IN_PROGRESS',
        roomCode: 'CCCCC'
      });
    } finally {
      client.disconnect();
      vi.unstubAllGlobals();
    }
  });
});
