import { HeroClass } from '../sim/PlayerStates';
import {
  BossSyncPacket,
  PvpDamagePacket,
  RemoteStatePacket,
  RoomMode,
  RoomPlayerInfo,
  RoomSnapshot
} from './Protocol';

export type TransportKind = 'disconnected' | 'connecting' | 'websocket' | 'broadcast';

export interface LocalSyncPayload {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  pState: string;
  wallSide: 'left' | 'right' | null;
  sector: number;
  hp: number;
  kills: number;
  deaths: number;
  heroClass: HeroClass;
  mapId: string;
  slashing: boolean;
  slashStyle: number;
  blocking: boolean;
  shooting: boolean;
  shotEndX: number;
  shotEndY: number;
  shotEndZ: number;
}

const TRIM_PALETTE = [0x00f0ff, 0xff2e88, 0xe6ff00, 0x22ff9a, 0xff8820, 0xb86bff];
const ROOM_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Custom Room Multiplayer Client:
 * - Connects automatically to Vite / Node WebSocket Room Hub (`/ws-mp`).
 * - Falls back seamlessly to local `BroadcastChannel` multi-tab relay if no WS endpoint is reachable.
 */
export class MultiplayerClient {
  public selfId = '';
  public room: RoomSnapshot | null = null;
  public transport: TransportKind = 'disconnected';
  public pingMs = 0;

  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private localPeerId = `loc_${Math.random().toString(36).slice(2, 8)}`;
  private pingTimer: number | null = null;
  private connectTimeout: number | null = null;
  private lastSyncSentMs = 0;
  private localRooms = new Map<string, RoomSnapshot>();

  public onRoomChanged?: (room: RoomSnapshot | null) => void;
  public onMatchStart?: (room: RoomSnapshot) => void;
  public onRemoteState?: (pkt: RemoteStatePacket) => void;
  public onPvpDamage?: (pkt: PvpDamagePacket) => void;
  public onBossSync?: (pkt: BossSyncPacket) => void;
  public onError?: (msg: string) => void;
  public onStatusChanged?: (transport: TransportKind, pingMs: number) => void;

  public connect(explicitUrl?: string): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.clearTimers();
    this.transport = 'connecting';
    this.onStatusChanged?.(this.transport, this.pingMs);

    const proto = typeof location !== 'undefined' && location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = typeof location !== 'undefined' ? location.host : '127.0.0.1:3000';
    const url = explicitUrl || `${proto}//${host}/ws-mp`;

    if (typeof WebSocket === 'undefined') {
      this.enableBroadcastFallback();
      return;
    }

    let opened = false;
    try {
      const sock = new WebSocket(url);
      this.ws = sock;

      this.connectTimeout = window.setTimeout(() => {
        if (!opened) {
          try {
            sock.close();
          } catch {
            // ignore
          }
          this.ws = null;
          this.enableBroadcastFallback();
        }
      }, 1500);

      sock.onopen = () => {
        opened = true;
        if (this.connectTimeout !== null) {
          clearTimeout(this.connectTimeout);
          this.connectTimeout = null;
        }
        this.transport = 'websocket';
        this.onStatusChanged?.(this.transport, this.pingMs);
        this.sendRaw({ type: 'PING', t: performance.now() });
        this.pingTimer = window.setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.sendRaw({ type: 'PING', t: performance.now() });
          }
        }, 2500);
      };

      sock.onmessage = (ev) => {
        this.handleServerMessage(String(ev.data || ''));
      };

      sock.onclose = () => {
        if (this.connectTimeout !== null) {
          clearTimeout(this.connectTimeout);
          this.connectTimeout = null;
        }
        if (this.ws === sock) {
          this.ws = null;
        }
        if (!opened) {
          this.enableBroadcastFallback();
        } else {
          this.transport = 'disconnected';
          this.onStatusChanged?.(this.transport, this.pingMs);
        }
      };

      sock.onerror = () => {
        if (!opened) {
          try {
            sock.close();
          } catch {
            // ignore
          }
        }
      };
    } catch {
      this.enableBroadcastFallback();
    }
  }

  public disconnect(): void {
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.bc) {
      this.bc.close();
      this.bc = null;
    }
    this.room = null;
    this.transport = 'disconnected';
    this.onRoomChanged?.(null);
    this.onStatusChanged?.(this.transport, 0);
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.connectTimeout !== null) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
  }

  private enableBroadcastFallback(): void {
    if (this.bc) {
      this.transport = 'broadcast';
      this.selfId = this.localPeerId;
      this.onStatusChanged?.(this.transport, 1);
      return;
    }
    if (typeof BroadcastChannel === 'undefined') {
      this.transport = 'disconnected';
      this.onError?.('WebSocket unavailable and BroadcastChannel unsupported.');
      return;
    }
    this.selfId = this.localPeerId;
    this.transport = 'broadcast';
    this.pingMs = 1;
    this.bc = new BroadcastChannel('ghostloop-mp-rooms-v1');
    this.bc.onmessage = (ev) => this.handleBroadcastMessage(ev.data);
    this.onStatusChanged?.('broadcast', 1);
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return;
    }
    if (this.bc && this.transport === 'broadcast') {
      this.handleLocalBroadcastSend(payload);
    }
  }

  public createRoom(opts: {
    name: string;
    heroClass: HeroClass;
    mapId: string;
    mode: RoomMode;
    allowIndependentMaps: boolean;
  }): void {
    this.connect();
    window.setTimeout(() => {
      this.sendRaw({ type: 'CREATE_ROOM', ...opts, maxPlayers: 6 });
    }, this.transport === 'websocket' || this.transport === 'broadcast' ? 0 : 120);
  }

  public joinRoom(opts: { code: string; name: string; heroClass: HeroClass; mapId: string }): void {
    this.connect();
    window.setTimeout(() => {
      this.sendRaw({ type: 'JOIN_ROOM', ...opts });
    }, this.transport === 'websocket' || this.transport === 'broadcast' ? 0 : 120);
  }

  public leaveRoom(): void {
    this.sendRaw({ type: 'LEAVE_ROOM' });
    this.room = null;
    this.onRoomChanged?.(null);
  }

  public updatePlayer(opts: { name?: string; heroClass?: HeroClass; mapId?: string; ready?: boolean }): void {
    this.sendRaw({ type: 'PLAYER_UPDATE', ...opts });
  }

  public updateRoomSettings(opts: {
    mode?: RoomMode;
    mapId?: string;
    allowIndependentMaps?: boolean;
    applyMapToAll?: boolean;
  }): void {
    this.sendRaw({ type: 'UPDATE_ROOM_SETTINGS', ...opts });
  }

  public startMatch(): void {
    this.sendRaw({ type: 'START_MATCH' });
  }

  public returnToLobby(): void {
    this.sendRaw({ type: 'RETURN_TO_LOBBY' });
  }

  public sendPlayerState(pkt: LocalSyncPayload, force: boolean = false): void {
    if (!this.room) return;
    const now = performance.now();
    if (!force && !pkt.slashing && !pkt.shooting && now - this.lastSyncSentMs < 34) {
      return;
    }
    this.lastSyncSentMs = now;
    this.sendRaw({ type: 'STATE_SYNC', ...pkt });
  }

  public sendPvpHit(targetId: string, dmg: number, weapon: HeroClass, slashStyle: number): void {
    if (!this.room || this.room.mode !== 'duel') return;
    this.sendRaw({ type: 'PVP_HIT', targetId, dmg, weapon, slashStyle });
  }

  public sendBossHit(mapId: string, bossId: string, hp: number, maxHp: number): void {
    if (!this.room || this.room.mode !== 'coop') return;
    this.sendRaw({ type: 'BOSS_HIT', mapId, bossId, hp, maxHp });
  }

  public sendFinished(time: number, kills: number, deaths: number, mapId: string): void {
    if (!this.room) return;
    this.sendRaw({ type: 'PLAYER_FINISHED', time, kills, deaths, mapId });
  }

  private handleServerMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = String(msg.type || '');
    switch (type) {
      case 'WELCOME': {
        this.selfId = String(msg.peerId || '');
        break;
      }
      case 'PONG': {
        const sentT = Number(msg.t) || 0;
        if (sentT > 0) {
          this.pingMs = Math.max(1, Math.round(performance.now() - sentT));
          this.onStatusChanged?.(this.transport, this.pingMs);
        }
        break;
      }
      case 'ROOM_JOINED': {
        this.selfId = String(msg.selfId || this.selfId);
        this.room = (msg.room as RoomSnapshot) ?? null;
        this.onRoomChanged?.(this.room);
        break;
      }
      case 'ROOM_SNAPSHOT': {
        this.room = (msg.room as RoomSnapshot) ?? null;
        this.onRoomChanged?.(this.room);
        break;
      }
      case 'MATCH_START': {
        this.room = (msg.room as RoomSnapshot) ?? this.room;
        this.onRoomChanged?.(this.room);
        if (this.room) {
          this.onMatchStart?.(this.room);
        }
        break;
      }
      case 'REMOTE_STATE': {
        this.onRemoteState?.(msg as unknown as RemoteStatePacket);
        break;
      }
      case 'PVP_DAMAGE': {
        this.onPvpDamage?.(msg as unknown as PvpDamagePacket);
        break;
      }
      case 'BOSS_SYNC': {
        this.onBossSync?.(msg as unknown as BossSyncPacket);
        break;
      }
      case 'ERROR': {
        this.onError?.(String(msg.message || 'Multiplayer error'));
        break;
      }
    }
  }

  // ---- Same-Origin Multi-Tab BroadcastChannel Fallback (when static preview has no WS) ----
  private handleLocalBroadcastSend(payload: Record<string, unknown>): void {
    const type = String(payload.type || '');
    if (type === 'CREATE_ROOM') {
      let code = '';
      for (let i = 0; i < 5; i++) code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
      const player: RoomPlayerInfo = {
        id: this.selfId,
        name: String(payload.name || 'RUNNER').slice(0, 16),
        heroClass: payload.heroClass === 'gunner' ? 'gunner' : 'blade',
        mapId: String(payload.mapId || 'MP1'),
        trimHex: TRIM_PALETTE[0],
        ready: true,
        isHost: true,
        sector: 0,
        kills: 0,
        deaths: 0,
        hp: 150,
        finished: false,
        finishTime: 0
      };
      const snap: RoomSnapshot = {
        code,
        hostId: this.selfId,
        mode: (payload.mode as RoomMode) || 'race',
        mapId: String(payload.mapId || 'MP1'),
        allowIndependentMaps: payload.allowIndependentMaps !== false,
        maxPlayers: 6,
        state: 'lobby',
        startedAt: 0,
        players: [player]
      };
      this.localRooms.set(code, snap);
      this.room = snap;
      this.onRoomChanged?.(snap);
      return;
    }

    if (type === 'JOIN_ROOM') {
      const code = String(payload.code || '').trim().toUpperCase();
      this.bc?.postMessage({
        kind: 'BC_JOIN_REQ',
        code,
        fromId: this.selfId,
        name: payload.name,
        heroClass: payload.heroClass,
        mapId: payload.mapId
      });
      return;
    }

    if (!this.room) return;
    if (type === 'PLAYER_UPDATE') {
      const me = this.room.players.find((p) => p.id === this.selfId);
      if (me) {
        if (payload.name !== undefined) me.name = String(payload.name);
        if (payload.heroClass !== undefined) me.heroClass = payload.heroClass as HeroClass;
        if (payload.mapId !== undefined) me.mapId = String(payload.mapId);
        if (typeof payload.ready === 'boolean') me.ready = payload.ready;
      }
      this.onRoomChanged?.(this.room);
      this.bc?.postMessage({ kind: 'BC_SYNC_ROOM', room: this.room });
    } else if (type === 'UPDATE_ROOM_SETTINGS' && this.room.hostId === this.selfId) {
      if (payload.mode) this.room.mode = payload.mode as RoomMode;
      if (payload.mapId) this.room.mapId = String(payload.mapId);
      if (typeof payload.allowIndependentMaps === 'boolean') {
        this.room.allowIndependentMaps = payload.allowIndependentMaps;
      }
      this.onRoomChanged?.(this.room);
      this.bc?.postMessage({ kind: 'BC_SYNC_ROOM', room: this.room });
    } else if (type === 'START_MATCH' && this.room.hostId === this.selfId) {
      this.room.state = 'playing';
      this.room.startedAt = Date.now();
      this.onRoomChanged?.(this.room);
      this.onMatchStart?.(this.room);
      this.bc?.postMessage({ kind: 'BC_MATCH_START', room: this.room });
    } else if (type === 'STATE_SYNC') {
      const me = this.room.players.find((p) => p.id === this.selfId);
      if (me) {
        me.sector = Number(payload.sector) || 0;
        me.kills = Number(payload.kills) || 0;
        me.deaths = Number(payload.deaths) || 0;
        me.hp = Number(payload.hp) || 0;
      }
      this.bc?.postMessage({
        kind: 'BC_STATE',
        code: this.room.code,
        pkt: {
          ...payload,
          type: 'REMOTE_STATE',
          id: this.selfId,
          name: me?.name || 'RUNNER',
          trimHex: me?.trimHex || TRIM_PALETTE[1],
          t: Date.now()
        }
      });
    } else if (type === 'PVP_HIT') {
      this.bc?.postMessage({ kind: 'BC_PVP', code: this.room.code, attackerId: this.selfId, ...payload });
    } else if (type === 'BOSS_HIT') {
      this.bc?.postMessage({ kind: 'BC_BOSS', code: this.room.code, fromId: this.selfId, ...payload });
    } else if (type === 'PLAYER_FINISHED') {
      const me = this.room.players.find((p) => p.id === this.selfId);
      if (me) {
        me.finished = true;
        me.finishTime = Number(payload.time) || 0;
      }
      this.onRoomChanged?.(this.room);
      this.bc?.postMessage({ kind: 'BC_SYNC_ROOM', room: this.room });
    }
  }

  private handleBroadcastMessage(data: Record<string, unknown>): void {
    if (!data || typeof data.kind !== 'string') return;
    if (data.kind === 'BC_JOIN_REQ' && this.room && this.room.hostId === this.selfId && this.room.code === data.code) {
      const incomingId = String(data.fromId);
      if (!this.room.players.some((p) => p.id === incomingId)) {
        this.room.players.push({
          id: incomingId,
          name: String(data.name || 'RUNNER').slice(0, 16),
          heroClass: data.heroClass === 'gunner' ? 'gunner' : 'blade',
          mapId: this.room.allowIndependentMaps ? String(data.mapId || this.room.mapId) : this.room.mapId,
          trimHex: TRIM_PALETTE[this.room.players.length % TRIM_PALETTE.length],
          ready: false,
          isHost: false,
          sector: 0,
          kills: 0,
          deaths: 0,
          hp: 150,
          finished: false,
          finishTime: 0
        });
      }
      this.onRoomChanged?.(this.room);
      this.bc?.postMessage({ kind: 'BC_SYNC_ROOM', room: this.room });
      if (this.room.state === 'playing') {
        this.bc?.postMessage({ kind: 'BC_MATCH_START', room: this.room });
      }
    } else if (data.kind === 'BC_SYNC_ROOM') {
      const r = data.room as RoomSnapshot;
      if (r && (this.room?.code === r.code || r.players.some((p) => p.id === this.selfId))) {
        this.room = r;
        this.onRoomChanged?.(r);
      }
    } else if (data.kind === 'BC_MATCH_START') {
      const r = data.room as RoomSnapshot;
      if (r && this.room?.code === r.code) {
        this.room = r;
        this.onRoomChanged?.(r);
        this.onMatchStart?.(r);
      }
    } else if (data.kind === 'BC_STATE') {
      const activeRoom = this.room;
      const pkt = data.pkt as RemoteStatePacket;
      if (activeRoom && activeRoom.code === data.code && pkt && pkt.id !== this.selfId) {
        const p = activeRoom.players.find((x) => x.id === pkt.id);
        if (p) {
          p.sector = pkt.sector;
          p.kills = pkt.kills;
          p.deaths = pkt.deaths;
          p.hp = pkt.hp;
          p.heroClass = pkt.heroClass;
          p.mapId = pkt.mapId;
        }
        this.onRoomChanged?.(activeRoom);
        this.onRemoteState?.(pkt);
      }
    } else if (data.kind === 'BC_PVP' && this.room?.code === data.code && data.targetId === this.selfId) {
      this.onPvpDamage?.({
        type: 'PVP_DAMAGE',
        attackerId: String(data.attackerId),
        attackerName: 'RIVAL',
        dmg: Number(data.dmg) || 40,
        weapon: (data.weapon as HeroClass) || 'blade',
        slashStyle: Number(data.slashStyle) || 0
      });
    } else if (data.kind === 'BC_BOSS' && this.room?.code === data.code && data.fromId !== this.selfId) {
      this.onBossSync?.({
        type: 'BOSS_SYNC',
        fromId: String(data.fromId),
        mapId: String(data.mapId),
        bossId: String(data.bossId),
        hp: Number(data.hp) || 0,
        maxHp: Number(data.maxHp) || 1
      });
    }
  }
}
