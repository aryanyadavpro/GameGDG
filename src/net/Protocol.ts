import { HeroClass } from '../sim/PlayerStates';

export type RoomMode = 'race' | 'coop' | 'duel';

export interface RoomPlayerInfo {
  id: string;
  name: string;
  heroClass: HeroClass;
  mapId: string;
  trimHex: number;
  ready: boolean;
  isHost: boolean;
  sector: number;
  kills: number;
  deaths: number;
  hp: number;
  finished: boolean;
  finishTime: number;
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  mode: RoomMode;
  mapId: string;
  allowIndependentMaps: boolean;
  maxPlayers: number;
  state: 'lobby' | 'playing';
  startedAt: number;
  players: RoomPlayerInfo[];
}

export interface RemoteStatePacket {
  type: 'REMOTE_STATE';
  id: string;
  name: string;
  trimHex: number;
  heroClass: HeroClass;
  mapId: string;
  t: number;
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
  slashing: boolean;
  slashStyle: number;
  blocking: boolean;
  shooting: boolean;
  shotEndX: number;
  shotEndY: number;
  shotEndZ: number;
}

export interface PvpDamagePacket {
  type: 'PVP_DAMAGE';
  attackerId: string;
  attackerName: string;
  dmg: number;
  weapon: HeroClass;
  slashStyle: number;
}

export interface BossSyncPacket {
  type: 'BOSS_SYNC';
  fromId: string;
  mapId: string;
  bossId: string;
  hp: number;
  maxHp: number;
}
