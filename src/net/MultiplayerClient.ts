import { HeroClass } from '../sim/PlayerStates';
import {
  BossSyncPacket,
  PvpDamagePacket,
  RemoteStatePacket,
  RoomMode,
  RoomPlayerInfo,
  RoomSnapshot
} from './Protocol';

export type TransportKind =
  | 'disconnected'
  | 'connecting'
  | 'websocket'
  | 'cloud-p2p'
  | 'cloud-relay'
  | 'broadcast';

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

interface RtcPeerSlot {
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  open: boolean;
}

const TRIM_PALETTE = [0x00f0ff, 0xff2e88, 0xe6ff00, 0x22ff9a, 0xff8820, 0xb86bff];
const ROOM_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const WS_STORAGE_KEY = 'ghostloop_custom_ws_url';

/**
 * Unified Multi-Transport Multiplayer Client:
 * 1. Dedicated WebSocket (`/ws-mp` locally on Vite dev/server, or `VITE_MP_WS_URL` / custom URL).
 * 2. Vercel Cloud Hybrid (`/api/room` Serverless Room Hub + WebRTC P2P DataChannel Mesh + HTTPS relay).
 * 3. Same-origin `BroadcastChannel` local multi-tab fallback when running offline.
 */
export class MultiplayerClient {
  public selfId = '';
  public room: RoomSnapshot | null = null;
  public transport: TransportKind = 'disconnected';
  public cloudStorage: 'unknown' | 'memory' | 'mongodb' = 'unknown';
  public cloudReason = '';
  public pingMs = 0;

  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private localPeerId = `loc_${Math.random().toString(36).slice(2, 8)}`;
  private pingTimer: number | null = null;
  private connectTimeout: number | null = null;
  private cloudPollTimer: number | null = null;
  private cloudInFlight = false;
  private lastSyncSentMs = 0;
  private localRooms = new Map<string, RoomSnapshot>();

  private customWsUrl = '';
  private connectPromise: Promise<void> | null = null;
  private sessionNonce = 0;
  private cloudLatestState: LocalSyncPayload | null = null;
  private pendingSignalsOut: { toId: string; kind: string; payload: unknown }[] = [];
  private pendingPvpOut: { targetId: string; dmg: number; weapon: HeroClass; slashStyle: number }[] = [];
  private pendingBossHitOut: { mapId: string; bossId: string; hp: number; maxHp: number } | null = null;
  private readonly rtcPeers = new Map<string, RtcPeerSlot>();

  public onRoomChanged?: (room: RoomSnapshot | null) => void;
  public onMatchStart?: (room: RoomSnapshot) => void;
  public onRemoteState?: (pkt: RemoteStatePacket) => void;
  public onPvpDamage?: (pkt: PvpDamagePacket) => void;
  public onBossSync?: (pkt: BossSyncPacket) => void;
  public onError?: (msg: string, code?: string, roomCode?: string) => void;
  public onStatusChanged?: (transport: TransportKind, pingMs: number) => void;

  constructor() {
    try {
      if (typeof localStorage !== 'undefined') {
        this.customWsUrl = (localStorage.getItem(WS_STORAGE_KEY) || '').trim();
      }
    } catch {
      this.customWsUrl = '';
    }
  }

  public getCustomWsUrl(): string {
    return this.customWsUrl;
  }

  public setCustomWsUrl(url: string): void {
    this.customWsUrl = url.trim();
    try {
      if (typeof localStorage !== 'undefined') {
        if (this.customWsUrl) localStorage.setItem(WS_STORAGE_KEY, this.customWsUrl);
        else localStorage.removeItem(WS_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
    this.disconnect();
    this.connect(this.customWsUrl || undefined);
  }

  private resolveWsUrl(explicitUrl?: string): string {
    if (explicitUrl) return explicitUrl;
    if (this.customWsUrl) return this.customWsUrl;
    const envUrl = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_MP_WS_URL || '').trim();
    if (envUrl) return envUrl;
    if (typeof location !== 'undefined') {
      const h = location.hostname;
      if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') {
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${proto}//${location.host}/ws-mp`;
      }
    }
    return '';
  }

  public connect(explicitUrl?: string): Promise<void> {
    if (
      this.ws &&
      this.ws.readyState === WebSocket.OPEN
    ) {
      return Promise.resolve();
    }
    if (this.transport === 'cloud-relay' || this.transport === 'cloud-p2p' || this.transport === 'broadcast') {
      return Promise.resolve();
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.clearTimers();
    this.transport = 'connecting';
    this.onStatusChanged?.(this.transport, this.pingMs);

    const wsUrl = this.resolveWsUrl(explicitUrl);
    if (!wsUrl || typeof WebSocket === 'undefined') {
      this.connectPromise = this.probeCloudOrFallback().finally(() => {
        this.connectPromise = null;
      });
      return this.connectPromise;
    }

    this.connectPromise = new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          this.connectPromise = null;
          resolve();
        }
      };

      let opened = false;
      try {
        const sock = new WebSocket(wsUrl);
        this.ws = sock;

        this.connectTimeout = window.setTimeout(() => {
          if (!opened) {
            try {
              sock.close();
            } catch {
              // ignore
            }
            this.ws = null;
            void this.probeCloudOrFallback().finally(done);
          }
        }, 1100);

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
          done();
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
            void this.probeCloudOrFallback().finally(done);
          } else {
            this.transport = 'disconnected';
            this.onStatusChanged?.(this.transport, this.pingMs);
            done();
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
        void this.probeCloudOrFallback().finally(done);
      }
    });

    return this.connectPromise;
  }

  private async probeCloudOrFallback(): Promise<void> {
    if (typeof fetch === 'undefined' || (typeof location !== 'undefined' && location.protocol === 'file:')) {
      this.enableBroadcastFallback();
      return;
    }

    try {
      const t0 = performance.now();
      const res = await fetch('/api/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ping', t: t0 })
      });
      if (!res.ok) {
        this.enableBroadcastFallback();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; storage?: string; reason?: string };
      if (!data?.ok) {
        this.enableBroadcastFallback();
        return;
      }
      this.pingMs = Math.max(1, Math.round(performance.now() - t0));
      this.cloudStorage = data.storage === 'mongodb' ? 'mongodb' : 'memory';
      this.cloudReason = String(data.reason || '');
      this.transport = 'cloud-relay';
      if (!this.selfId) {
        this.selfId = this.localPeerId;
      }
      this.onStatusChanged?.(this.transport, this.pingMs);
    } catch {
      this.enableBroadcastFallback();
    }
  }

  public disconnect(): void {
    this.sessionNonce++;
    this.cloudInFlight = false;
    this.clearTimers();
    this.closeAllRtc();
    this.cloudLatestState = null;
    this.pendingSignalsOut.length = 0;
    this.pendingPvpOut.length = 0;
    this.pendingBossHitOut = null;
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
    if (this.cloudPollTimer !== null) {
      clearTimeout(this.cloudPollTimer);
      this.cloudPollTimer = null;
    }
  }

  private isCloudMode(): boolean {
    return this.transport === 'cloud-relay' || this.transport === 'cloud-p2p';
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
      this.onError?.('Multiplayer endpoint unreachable and BroadcastChannel unsupported.');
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

  private resetActiveRoomState(): string | undefined {
    const prevCode = this.room?.code;
    this.sessionNonce++;
    this.cloudInFlight = false;
    this.closeAllRtc();
    if (this.cloudPollTimer !== null) {
      clearTimeout(this.cloudPollTimer);
      this.cloudPollTimer = null;
    }
    this.cloudLatestState = null;
    this.pendingSignalsOut.length = 0;
    this.pendingPvpOut.length = 0;
    this.pendingBossHitOut = null;
    this.room = null;
    this.onRoomChanged?.(null);
    return prevCode;
  }

  public createRoom(opts: {
    name: string;
    heroClass: HeroClass;
    mapId: string;
    mode: RoomMode;
    allowIndependentMaps: boolean;
  }): void {
    const prevCode = this.resetActiveRoomState();
    const myNonce = this.sessionNonce;
    void this.connect().then(() => {
      if (myNonce !== this.sessionNonce) return;
      if (this.isCloudMode()) {
        void this.cloudPost(
          { action: 'create', peerId: this.selfId, leaveCode: prevCode, ...opts, maxPlayers: 6 },
          myNonce
        );
      } else {
        this.sendRaw({ type: 'CREATE_ROOM', ...opts, maxPlayers: 6 });
      }
    });
  }

  public joinRoom(opts: {
    code: string;
    name: string;
    heroClass: HeroClass;
    mapId: string;
    forceJoinPlaying?: boolean;
  }): void {
    const normalizedCode = opts.code.trim().toUpperCase();
    if (this.room && this.room.code !== normalizedCode) {
      this.leaveRoom();
    } else {
      this.sessionNonce++;
    }
    const myNonce = this.sessionNonce;
    void this.connect().then(() => {
      if (myNonce !== this.sessionNonce) return;
      if (this.isCloudMode()) {
        void this.cloudPost(
          {
            action: 'join',
            peerId: this.selfId,
            ...opts,
            code: normalizedCode,
            forceJoinPlaying: Boolean(opts.forceJoinPlaying)
          },
          myNonce
        );
      } else {
        this.sendRaw({
          type: 'JOIN_ROOM',
          ...opts,
          code: normalizedCode,
          forceJoinPlaying: Boolean(opts.forceJoinPlaying)
        });
      }
    });
  }

  public leaveRoom(): void {
    const code = this.room?.code;
    if (this.isCloudMode() && code) {
      void fetch('/api/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'leave', code, peerId: this.selfId })
      }).catch(() => { });
    } else if (code) {
      this.sendRaw({ type: 'LEAVE_ROOM' });
    }
    this.resetActiveRoomState();
  }

  public updatePlayer(opts: { name?: string; heroClass?: HeroClass; mapId?: string; ready?: boolean }): void {
    if (this.isCloudMode() && this.room) {
      void this.cloudPost({ action: 'player_update', code: this.room.code, peerId: this.selfId, ...opts });
      return;
    }
    this.sendRaw({ type: 'PLAYER_UPDATE', ...opts });
  }

  public updateRoomSettings(opts: {
    mode?: RoomMode;
    mapId?: string;
    allowIndependentMaps?: boolean;
    applyMapToAll?: boolean;
  }): void {
    if (this.isCloudMode() && this.room) {
      void this.cloudPost({ action: 'room_settings', code: this.room.code, peerId: this.selfId, ...opts });
      return;
    }
    this.sendRaw({ type: 'UPDATE_ROOM_SETTINGS', ...opts });
  }

  public startMatch(): void {
    if (this.isCloudMode() && this.room) {
      void this.cloudPost({ action: 'start_match', code: this.room.code, peerId: this.selfId });
      return;
    }
    this.sendRaw({ type: 'START_MATCH' });
  }

  public returnToLobby(): void {
    if (this.isCloudMode() && this.room) {
      void this.cloudPost({ action: 'return_to_lobby', code: this.room.code, peerId: this.selfId });
      return;
    }
    this.sendRaw({ type: 'RETURN_TO_LOBBY' });
  }

  public sendPlayerState(pkt: LocalSyncPayload, force: boolean = false): void {
    if (!this.room) return;
    const now = performance.now();
    if (!force && !pkt.slashing && !pkt.shooting && now - this.lastSyncSentMs < 34) {
      return;
    }
    this.lastSyncSentMs = now;

    if (this.isCloudMode()) {
      this.cloudLatestState = pkt;
      const me = this.room.players.find((p) => p.id === this.selfId);
      this.broadcastRtc({
        type: 'REMOTE_STATE',
        id: this.selfId,
        name: me?.name || 'RUNNER',
        trimHex: me?.trimHex || TRIM_PALETTE[0],
        t: Date.now(),
        ...pkt
      });
      return;
    }

    this.sendRaw({ type: 'STATE_SYNC', ...pkt });
  }

  public sendPvpHit(targetId: string, dmg: number, weapon: HeroClass, slashStyle: number): void {
    if (!this.room || this.room.mode !== 'duel') return;
    if (this.isCloudMode()) {
      const slot = this.rtcPeers.get(targetId);
      const me = this.room.players.find((p) => p.id === this.selfId);
      if (slot?.open && slot.dc) {
        slot.dc.send(
          JSON.stringify({
            type: 'PVP_DAMAGE',
            attackerId: this.selfId,
            attackerName: me?.name || 'RIVAL',
            dmg,
            weapon,
            slashStyle
          })
        );
      } else {
        this.pendingPvpOut.push({ targetId, dmg, weapon, slashStyle });
      }
      return;
    }
    this.sendRaw({ type: 'PVP_HIT', targetId, dmg, weapon, slashStyle });
  }

  public sendBossHit(mapId: string, bossId: string, hp: number, maxHp: number): void {
    if (!this.room || this.room.mode !== 'coop') return;
    if (this.isCloudMode()) {
      const sentRtc = this.broadcastRtc({
        type: 'BOSS_SYNC',
        fromId: this.selfId,
        mapId,
        bossId,
        hp,
        maxHp
      });
      if (!sentRtc) {
        this.pendingBossHitOut = { mapId, bossId, hp, maxHp };
      }
      return;
    }
    this.sendRaw({ type: 'BOSS_HIT', mapId, bossId, hp, maxHp });
  }

  public sendFinished(time: number, kills: number, deaths: number, mapId: string): void {
    if (!this.room) return;
    if (this.isCloudMode()) {
      void this.cloudPost({
        action: 'finish',
        code: this.room.code,
        peerId: this.selfId,
        time,
        kills,
        deaths,
        mapId
      });
      return;
    }
    this.sendRaw({ type: 'PLAYER_FINISHED', time, kills, deaths, mapId });
  }

  // ---- Vercel Cloud (/api/room) + WebRTC P2P Mesh ----
  private async cloudPost(body: Record<string, unknown>, expectedNonce?: number): Promise<void> {
    const nonceAtStart = expectedNonce ?? this.sessionNonce;
    try {
      const t0 = performance.now();
      const res = await fetch('/api/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        code?: string;
        roomCode?: string;
        selfId?: string;
        room?: RoomSnapshot | null;
        storage?: string;
      };
      if (nonceAtStart !== this.sessionNonce) return;
      this.pingMs = Math.max(1, Math.round(performance.now() - t0));
      if (data.storage) {
        this.cloudStorage = data.storage === 'mongodb' ? 'mongodb' : 'memory';
      }
      if (!res.ok || data.error) {
        this.onError?.(data.error || `Server error (${res.status})`, data.code, data.roomCode);
        return;
      }
      if (data.selfId) this.selfId = data.selfId;

      const prevState = this.room?.state;
      this.room = data.room ?? null;
      this.onRoomChanged?.(this.room);
      this.onStatusChanged?.(this.transport, this.pingMs);

      if (this.room) {
        if (prevState !== 'playing' && this.room.state === 'playing') {
          this.onMatchStart?.(this.room);
        } else if (body.action === 'join' && this.room.state === 'playing') {
          this.onMatchStart?.(this.room);
        }
        this.reconcileRtcMesh(this.room);
        this.scheduleCloudPoll();
      }
    } catch {
      if (nonceAtStart === this.sessionNonce) {
        this.onError?.('Network connection lost.');
      }
    }
  }

  private scheduleCloudPoll(): void {
    if (this.cloudPollTimer !== null) {
      clearTimeout(this.cloudPollTimer);
      this.cloudPollTimer = null;
    }
    if (!this.room || !this.isCloudMode()) return;

    const allPeersP2p =
      this.room.players.length > 1 &&
      this.room.players.every((p) => p.id === this.selfId || this.rtcPeers.get(p.id)?.open === true);
    const delayMs =
      this.room.state === 'playing'
        ? allPeersP2p
          ? 600
          : 105
        : 650;

    this.cloudPollTimer = window.setTimeout(() => {
      void this.runCloudSyncTick();
    }, delayMs);
  }

  private async runCloudSyncTick(): Promise<void> {
    if (!this.room || !this.isCloudMode() || this.cloudInFlight) {
      this.scheduleCloudPoll();
      return;
    }
    const myNonce = this.sessionNonce;
    const targetCode = this.room.code;
    this.cloudInFlight = true;
    const signals = this.pendingSignalsOut.splice(0);
    const pvps = this.pendingPvpOut.splice(0);
    const bossHit = this.pendingBossHitOut;
    this.pendingBossHitOut = null;

    try {
      const t0 = performance.now();
      const res = await fetch('/api/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync',
          code: targetCode,
          peerId: this.selfId,
          state: this.cloudLatestState,
          signalsOut: signals,
          pvpHitsOut: pvps,
          bossHit
        })
      });
      if (myNonce !== this.sessionNonce || !this.room || this.room.code !== targetCode) {
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          room?: RoomSnapshot | null;
          remoteStates?: RemoteStatePacket[];
          signalsForMe?: { fromId: string; kind: string; payload: unknown }[];
          pvpHitsForMe?: PvpDamagePacket[];
          bossSync?: BossSyncPacket | null;
        };
        if (myNonce !== this.sessionNonce || !this.room || this.room.code !== targetCode) {
          return;
        }
        this.pingMs = Math.max(1, Math.round(performance.now() - t0));

        const prevState = this.room?.state;
        if (data.room) {
          this.room = data.room;
          this.onRoomChanged?.(this.room);
          if (prevState !== 'playing' && this.room.state === 'playing') {
            this.onMatchStart?.(this.room);
          }
          this.reconcileRtcMesh(this.room);
        }

        if (Array.isArray(data.signalsForMe)) {
          for (const sig of data.signalsForMe) {
            void this.handleIncomingRtcSignal(sig.fromId, sig.kind, sig.payload);
          }
        }
        if (Array.isArray(data.remoteStates)) {
          for (const st of data.remoteStates) {
            if (!this.rtcPeers.get(st.id)?.open) {
              this.onRemoteState?.(st);
            }
          }
        }
        if (Array.isArray(data.pvpHitsForMe)) {
          for (const h of data.pvpHitsForMe) {
            this.onPvpDamage?.(h);
          }
        }
        if (data.bossSync && data.bossSync.fromId !== this.selfId) {
          this.onBossSync?.(data.bossSync);
        }
      }
    } catch {
      // Transient fetch error; next tick recovers
    } finally {
      if (myNonce === this.sessionNonce) {
        this.cloudInFlight = false;
        this.scheduleCloudPoll();
      }
    }
  }

  private reconcileRtcMesh(room: RoomSnapshot): void {
    if (typeof RTCPeerConnection === 'undefined') return;
    const validIds = new Set(room.players.map((p) => p.id));

    for (const [id, slot] of this.rtcPeers.entries()) {
      if (!validIds.has(id)) {
        try {
          slot.dc?.close();
          slot.pc.close();
        } catch {
          // ignore
        }
        this.rtcPeers.delete(id);
      }
    }

    for (const p of room.players) {
      if (p.id === this.selfId || this.rtcPeers.has(p.id)) continue;
      if (this.selfId < p.id) {
        void this.createRtcOfferer(p.id);
      }
    }
    this.refreshCloudTransportStatus();
  }

  private createPeerConnection(peerId: string): RtcPeerSlot {
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    });
    const slot: RtcPeerSlot = { pc, dc: null, open: false };
    this.rtcPeers.set(peerId, slot);

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.pendingSignalsOut.push({ toId: peerId, kind: 'ice', payload: ev.candidate.toJSON() });
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        slot.open = false;
        this.rtcPeers.delete(peerId);
        this.refreshCloudTransportStatus();
      }
    };
    return slot;
  }

  private attachDataChannel(slot: RtcPeerSlot, dc: RTCDataChannel): void {
    slot.dc = dc;
    dc.onopen = () => {
      slot.open = true;
      this.refreshCloudTransportStatus();
    };
    dc.onclose = () => {
      slot.open = false;
      this.refreshCloudTransportStatus();
    };
    dc.onmessage = (ev) => {
      this.handleServerMessage(String(ev.data || ''));
    };
  }

  private async createRtcOfferer(peerId: string): Promise<void> {
    try {
      const slot = this.createPeerConnection(peerId);
      const dc = slot.pc.createDataChannel('ghostloop', { ordered: false, maxRetransmits: 0 });
      this.attachDataChannel(slot, dc);
      const offer = await slot.pc.createOffer();
      await slot.pc.setLocalDescription(offer);
      this.pendingSignalsOut.push({ toId: peerId, kind: 'offer', payload: slot.pc.localDescription });
    } catch {
      this.rtcPeers.delete(peerId);
    }
  }

  private async handleIncomingRtcSignal(fromId: string, kind: string, payload: unknown): Promise<void> {
    if (typeof RTCPeerConnection === 'undefined') return;
    try {
      let slot = this.rtcPeers.get(fromId);
      if (kind === 'offer') {
        if (!slot) {
          slot = this.createPeerConnection(fromId);
          slot.pc.ondatachannel = (ev) => {
            if (slot) this.attachDataChannel(slot, ev.channel);
          };
        }
        await slot.pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
        const answer = await slot.pc.createAnswer();
        await slot.pc.setLocalDescription(answer);
        this.pendingSignalsOut.push({ toId: fromId, kind: 'answer', payload: slot.pc.localDescription });
      } else if (kind === 'answer' && slot) {
        await slot.pc.setRemoteDescription(new RTCSessionDescription(payload as RTCSessionDescriptionInit));
      } else if (kind === 'ice' && slot && payload) {
        await slot.pc.addIceCandidate(new RTCIceCandidate(payload as RTCIceCandidateInit));
      }
    } catch {
      // Ignore transient negotiation glitches
    }
  }

  private broadcastRtc(msg: Record<string, unknown>): boolean {
    let anySent = false;
    const raw = JSON.stringify(msg);
    for (const slot of this.rtcPeers.values()) {
      if (slot.open && slot.dc && slot.dc.readyState === 'open') {
        try {
          slot.dc.send(raw);
          anySent = true;
        } catch {
          // ignore
        }
      }
    }
    return anySent;
  }

  private refreshCloudTransportStatus(): void {
    if (!this.isCloudMode()) return;
    const hasOpenP2p = [...this.rtcPeers.values()].some((s) => s.open);
    const next: TransportKind = hasOpenP2p ? 'cloud-p2p' : 'cloud-relay';
    if (this.transport !== next) {
      this.transport = next;
      this.onStatusChanged?.(this.transport, this.pingMs);
    }
  }

  private closeAllRtc(): void {
    for (const slot of this.rtcPeers.values()) {
      try {
        slot.dc?.close();
        slot.pc.close();
      } catch {
        // ignore
      }
    }
    this.rtcPeers.clear();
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
        this.onError?.(
          String(msg.message || 'Multiplayer error'),
          typeof msg.code === 'string' ? msg.code : undefined,
          typeof msg.roomCode === 'string' ? msg.roomCode : undefined
        );
        break;
      }
    }
  }

  // ---- Offline Same-Origin Multi-Tab Fallback ----
  private handleLocalBroadcastSend(payload: Record<string, unknown>): void {
    const type = String(payload.type || '');
    if (type === 'CREATE_ROOM') {
      const prevCode = this.room?.code;
      let code = '';
      do {
        code = '';
        for (let i = 0; i < 5; i++) code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
      } while (prevCode && code === prevCode);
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
        mapId: payload.mapId,
        forceJoinPlaying: Boolean(payload.forceJoinPlaying)
      });
      return;
    }

    if (!this.room) return;
    if (type === 'LEAVE_ROOM') {
      const leftRoom = this.room;
      const nextPlayers = leftRoom.players.filter((p) => p.id !== this.selfId);
      if (nextPlayers.length > 0) {
        const nextHostId = leftRoom.hostId === this.selfId ? nextPlayers[0].id : leftRoom.hostId;
        const updated: RoomSnapshot = {
          ...leftRoom,
          hostId: nextHostId,
          players: nextPlayers.map((p) => ({ ...p, isHost: p.id === nextHostId }))
        };
        this.localRooms.set(leftRoom.code, updated);
        this.bc?.postMessage({ kind: 'BC_SYNC_ROOM', room: updated });
      } else {
        this.localRooms.delete(leftRoom.code);
      }
      return;
    }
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
      const alreadyIn = this.room.players.some((p) => p.id === incomingId);
      if (!alreadyIn && this.room.state === 'playing' && data.forceJoinPlaying !== true) {
        this.bc?.postMessage({
          kind: 'BC_JOIN_ERR',
          toId: incomingId,
          code: 'IN_PROGRESS',
          roomCode: this.room.code,
          message: `Room ${this.room.code} is currently under playing! Wait in lobby or join mid-match.`
        });
        return;
      }
      if (!alreadyIn && this.room.players.length >= this.room.maxPlayers) {
        this.bc?.postMessage({
          kind: 'BC_JOIN_ERR',
          toId: incomingId,
          code: 'FULL',
          roomCode: this.room.code,
          message: `Room ${this.room.code} is full (${this.room.maxPlayers}/${this.room.maxPlayers}).`
        });
        return;
      }
      if (!alreadyIn) {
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
    } else if (data.kind === 'BC_JOIN_ERR' && data.toId === this.selfId) {
      this.onError?.(
        String(data.message || 'Unable to join room.'),
        typeof data.code === 'string' ? data.code : undefined,
        typeof data.roomCode === 'string' ? data.roomCode : undefined
      );
    } else if (data.kind === 'BC_SYNC_ROOM') {
      const r = data.room as RoomSnapshot;
      if (r && r.players.some((p) => p.id === this.selfId) && (this.room?.code === r.code || !this.room)) {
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
