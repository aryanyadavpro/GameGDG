/**
 * High-performance typed EventBus.
 * Preallocated event dispatching with no closures or heap allocations in hot loop.
 */
export type EventCallback<T = any> = (payload: T) => void;

export interface GameEvents {
  PlayerDied: { cause: string; deathCount: number };
  PlayerDeathScreen: { cause: string; isBossFight: boolean; bossLivesLeft: number; sector: number; deaths: number };
  PlayerDamaged: { hp: number; maxHp: number; cause: string };
  PlayerSpawned: { sectorId: number; yaw: number };
  CheckpointReached: { sectorId: number; splitTime: number };
  SectorCleared: { sectorId: number; time: number; rank: string; score: number; flowPct: number; deaths: number };
  HealthPickedUp: { amount: number; hp: number };
  BossRiposte: { dmg: number };
  JumpStarted: { isWallJump: boolean };
  DashStarted: { duration: number };
  DashEnded: Record<string, never>;
  WallRunStarted: { side: 'left' | 'right' };
  WallRunEnded: Record<string, never>;
  SlideStarted: Record<string, never>;
  SlideEnded: Record<string, never>;
  GrappleAttached: { distance: number };
  GrappleReleased: Record<string, never>;
  SlowmoToggled: { active: boolean };
  SlashFired: { comboIndex: number; style: number };
  GunShotFired: { originX: number; originY: number; originZ: number; endX: number; endY: number; endZ: number; hit: boolean; range: number; ammo: number; maxAmmo: number };
  GunEmpty: { ammo: number; maxAmmo: number };
  AmmoPickedUp: { amount: number; ammo: number; maxAmmo: number };
  DeflectTriggered: { posX: number; posY: number; posZ: number };
  BlockClashed: { posX: number; posY: number; posZ: number };
  EnemyKilled: { id: string; type: string; posX: number; posY: number; posZ: number; wasParry: boolean };
  BossDamaged: { id: string; hp: number; maxHp: number; posX: number; posY: number; posZ: number };
  BossPhase2: { id: string; posX: number; posY: number; posZ: number };
  BossPostureBroken: { id: string; posX: number; posY: number; posZ: number };
  BossDefeated: { id: string; posX: number; posY: number; posZ: number };
  BossAttackTelegraph: { kind: number };
  BossShockwaveSlam: { posX: number; posY: number; posZ: number };
  BossEntryStarted: { id: string; posX: number; posY: number; posZ: number };
  BossEntryImpact: { posX: number; posY: number; posZ: number };
  BossGameOver: { deaths: number };
  PylonDestroyed: { id: string; posX: number; posY: number; posZ: number };
  NarrationCue: { text: string };
  NarrationStop: Record<string, never>;
  NarrationFinished: Record<string, never>;
  GlassBroken: { id: string; posX: number; posY: number; posZ: number };
  GhostRecorded: { ghostId: number; duration: number };
  SpeedChanged: { speed: number; maxSpeed: number };
}

export class EventBus {
  private static listeners: { [K in keyof GameEvents]?: EventCallback<any>[] } = {};

  public static on<K extends keyof GameEvents>(event: K, cb: EventCallback<GameEvents[K]>): void {
    if (!this.listeners[event]) {
      this.listeners[event] = [];
    }
    this.listeners[event]!.push(cb);
  }

  public static off<K extends keyof GameEvents>(event: K, cb: EventCallback<GameEvents[K]>): void {
    const list = this.listeners[event];
    if (!list) return;
    const idx = list.indexOf(cb);
    if (idx !== -1) {
      list.splice(idx, 1);
    }
  }

  public static emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const list = this.listeners[event];
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      list[i](payload);
    }
  }

  public static clear(): void {
    this.listeners = {};
  }
}
