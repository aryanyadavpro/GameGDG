import { Config, DIFFICULTY_PROFILES, DifficultyMode } from '../core/Config';
import { EventBus } from '../core/EventBus';
import { MathUtil } from '../core/MathUtil';
import { SpatialGrid } from './Grid';
import { Player } from './Player';
import { PlayerState, SLASH_STYLE } from './PlayerStates';

export type EnemyType = 'swordsman' | 'drone' | 'sniper' | 'turret' | 'boss';

export const enum EnemyState {
  Idle = 0,
  Alert = 1,
  Telegraph = 2,
  Attack = 3,
  Recover = 4,
  Dead = 5
}

export interface EnemySpec {
  id: string;
  type: EnemyType;
  posX: number;
  posY: number;
  posZ: number;
  yaw: number;
  sectorId: number;
  fireOffset: number;
  dropEntry?: boolean;
  hardOnly?: boolean;
}

export interface EnemyEntity {
  index: number;
  id: string;
  type: EnemyType;
  sectorId: number;
  hardOnly: boolean;
  isEnabled: boolean;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnYaw: number;
  fireOffset: number;
  dropEntry: boolean;
  entryTicks: number;

  posX: number;
  posY: number;
  posZ: number;
  prevPosX: number;
  prevPosY: number;
  prevPosZ: number;
  yaw: number;
  state: EnemyState;
  stateTicks: number;
  lungeDirX: number;
  lungeDirZ: number;
  aimY: number;
  didHitPlayerThisAttack: boolean;
  hp: number;
  maxHp: number;
  hurtCooldownTicks: number;
  attackKind: number; // 0 = halberd lunge/combo, 1 = cannon twin-fan, 2 = unblockable jump shockwave, 3 = plasma lance barrage, 4 = phase-2 thermal sweep beam
  phase: number;
  posture: number;
  maxPosture: number;
  postureCooldownTicks: number;
  postureBroken: boolean;
  moveCount: number;
  comboStep: number;
  beamActive: boolean;
  beamAngle: number;
  beamRange: number;
  shockActive: boolean;
  shockX: number;
  shockY: number;
  shockZ: number;
  shockRadius: number;
  shockMaxRadius: number;
  didHitShockThisAttack: boolean;
}

export interface Projectile {
  active: boolean;
  owner: number; // 1 = enemy, 0 = player (deflected)
  posX: number;
  posY: number;
  posZ: number;
  prevPosX: number;
  prevPosY: number;
  prevPosZ: number;
  velX: number;
  velY: number;
  velZ: number;
  lifeTicks: number;
}

const MAX_PROJECTILES = 64;
// cos(50 deg) = 0.6427876 for 100-degree slash arc
const SLASH_COS_HALF_ARC = 0.6428;
const BOSS_FAN_ANGLES = [-0.28, 0, 0.28];
const BOSS_WAVE_ANGLES = [-0.46, -0.23, 0, 0.23, 0.46];
const BOSS_CLOSE_PHASE1 = [0, 2, 3, 1];
const BOSS_FAR_PHASE1 = [1, 2, 3, 0];
const BOSS_CLOSE_PHASE2 = [0, 4, 2, 0, 3, 1];
const BOSS_FAR_PHASE2 = [4, 1, 2, 3, 0, 4];

export class EnemyManager {
  public difficulty: DifficultyMode = 'normal';
  public levelShotScale = 1.0;
  public fastEnemyCadence = false;
  public readonly enemies: EnemyEntity[] = [];
  public readonly projectiles: Projectile[] = [];

  // Pre-allocated event payloads to avoid hot-loop allocations
  private readonly killPayload = {
    id: '',
    type: '',
    posX: 0,
    posY: 0,
    posZ: 0,
    wasParry: false
  };
  private readonly deflectPayload = { posX: 0, posY: 0, posZ: 0 };
  private readonly clashPayload = { posX: 0, posY: 0, posZ: 0 };
  private readonly bossDmgPayload = { id: '', hp: 0, maxHp: 0, posX: 0, posY: 0, posZ: 0 };
  private readonly phase2Payload = { id: '', posX: 0, posY: 0, posZ: 0 };
  private readonly postureBrokenPayload = { id: '', posX: 0, posY: 0, posZ: 0 };
  private readonly bossDefeatPayload = { id: '', posX: 0, posY: 0, posZ: 0 };
  private readonly bossTelPayload = { kind: 0 };
  private readonly shockSlamPayload = { posX: 0, posY: 0, posZ: 0 };
  private readonly entryStartedPayload = { id: '', posX: 0, posY: 0, posZ: 0 };
  private readonly entryImpactPayload = { posX: 0, posY: 0, posZ: 0 };
  private readonly ripostePayload = { dmg: 2 };
  private readonly gunShotPayload = {
    originX: 0,
    originY: 0,
    originZ: 0,
    endX: 0,
    endY: 0,
    endZ: 0,
    hit: false,
    range: 28,
    ammo: 0,
    maxAmmo: 16
  };

  constructor() {
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.projectiles.push({
        active: false,
        owner: 1,
        posX: 0,
        posY: 0,
        posZ: 0,
        prevPosX: 0,
        prevPosY: 0,
        prevPosZ: 0,
        velX: 0,
        velY: 0,
        velZ: 0,
        lifeTicks: 0
      });
    }
  }

  public clear(): void {
    this.enemies.length = 0;
    this.levelShotScale = 1.0;
    this.fastEnemyCadence = false;
    this.clearProjectiles();
  }

  public clearProjectiles(): void {
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.projectiles[i].active = false;
    }
  }

  private hitPlayer(player: Player, baseDmg: number, cause: string): void {
    const scale = DIFFICULTY_PROFILES[this.difficulty].damageScale;
    player.takeDamage(Math.max(1, Math.round(baseDmg * scale)), cause);
  }

  public addEnemy(spec: EnemySpec): void {
    const idx = this.enemies.length;
    const maxHp = spec.type === 'boss' ? DIFFICULTY_PROFILES[this.difficulty].bossMaxHp : 1;
    const dropEntry = spec.type === 'boss' && spec.dropEntry === true;
    const startY = dropEntry ? spec.posY + 26.0 : spec.posY;
    const hardOnly = spec.hardOnly === true;
    this.enemies.push({
      index: idx,
      id: spec.id,
      type: spec.type,
      sectorId: spec.sectorId,
      hardOnly,
      isEnabled: !hardOnly || this.difficulty === 'hard',
      spawnX: spec.posX,
      spawnY: spec.posY,
      spawnZ: spec.posZ,
      spawnYaw: spec.yaw,
      fireOffset: spec.fireOffset,
      dropEntry,
      entryTicks: 0,
      posX: spec.posX,
      posY: startY,
      posZ: spec.posZ,
      prevPosX: spec.posX,
      prevPosY: startY,
      prevPosZ: spec.posZ,
      yaw: spec.yaw,
      state: EnemyState.Idle,
      stateTicks: 0,
      lungeDirX: 0,
      lungeDirZ: -1,
      aimY: 0,
      didHitPlayerThisAttack: false,
      hp: maxHp,
      maxHp,
      hurtCooldownTicks: 0,
      attackKind: 0,
      phase: 1,
      posture: 0,
      maxPosture: spec.type === 'boss' ? 100 : 0,
      postureCooldownTicks: 0,
      postureBroken: false,
      moveCount: 0,
      comboStep: 0,
      beamActive: false,
      beamAngle: spec.yaw,
      beamRange: 24.0,
      shockActive: false,
      shockX: spec.posX,
      shockY: spec.posY,
      shockZ: spec.posZ,
      shockRadius: 0,
      shockMaxRadius: 17.5,
      didHitShockThisAttack: false
    });
  }

  public resetSector(sectorId: number): void {
    this.clearProjectiles();
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.sectorId >= sectorId) {
        const startY = e.dropEntry ? e.spawnY + 26.0 : e.spawnY;
        e.posX = e.spawnX;
        e.posY = startY;
        e.posZ = e.spawnZ;
        e.prevPosX = e.spawnX;
        e.prevPosY = startY;
        e.prevPosZ = e.spawnZ;
        e.yaw = e.spawnYaw;
        e.state = EnemyState.Idle;
        e.stateTicks = 0;
        e.entryTicks = 0;
        e.lungeDirX = 0;
        e.lungeDirZ = -1;
        e.aimY = 0;
        e.didHitPlayerThisAttack = false;
        e.hp = e.maxHp;
        e.hurtCooldownTicks = 0;
        e.attackKind = 0;
        e.phase = 1;
        e.posture = 0;
        e.postureCooldownTicks = 0;
        e.postureBroken = false;
        e.moveCount = 0;
        e.comboStep = 0;
        e.beamActive = false;
        e.beamAngle = e.spawnYaw;
        e.shockActive = false;
        e.shockRadius = 0;
        e.didHitShockThisAttack = false;
      }
    }
  }

  public getActiveBoss(): EnemyEntity | null {
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].type === 'boss') {
        return this.enemies[i];
      }
    }
    return null;
  }

  public isArenaClear(): boolean {
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].type === 'boss' && this.enemies[i].state !== EnemyState.Dead) {
        return false;
      }
    }
    return true;
  }

  public getKilledCount(): number {
    let killed = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].isEnabled && this.enemies[i].state === EnemyState.Dead) {
        killed++;
      }
    }
    return killed;
  }

  public hasBossLevel(): boolean {
    return this.getActiveBoss() !== null;
  }

  public syncDifficultyGuards(): void {
    const isHard = this.difficulty === 'hard';
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      e.isEnabled = !e.hardOnly || isHard;
    }
  }

  public snapshotPrev(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.isEnabled && e.state !== EnemyState.Dead) {
        e.prevPosX = e.posX;
        e.prevPosY = e.posY;
        e.prevPosZ = e.posZ;
      }
    }
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const p = this.projectiles[i];
      if (p.active) {
        p.prevPosX = p.posX;
        p.prevPosY = p.posY;
        p.prevPosZ = p.posZ;
      }
    }
  }

  public tick(
    sectorTick: number,
    dt: number,
    player: Player,
    lookYaw: number,
    lookPitch: number,
    grid: SpatialGrid,
    currentSector: number = 0
  ): void {
    if (player.state === PlayerState.Dead) return;

    const sinY = MathUtil.sin(lookYaw);
    const cosY = MathUtil.cos(lookYaw);
    const cosP = MathUtil.cos(lookPitch);
    const sinP = MathUtil.sin(lookPitch);
    const lookDirX = -sinY * cosP;
    const lookDirY = sinP;
    const lookDirZ = -cosY * cosP;

    const flatFwdX = -sinY;
    const flatFwdZ = -cosY;

    const isSlashing = player.slashActiveTicks > 0;
    const isDeflecting = player.slashFromStartTicks > 0 && player.slashFromStartTicks <= Math.round(Config.deflectWindow * 60);
    const isDashing = player.state === PlayerState.Dash;
    const playerEyeY = player.posY + player.eyeHeight;

    // 0. Gunner Rail-Carbine limited-range deterministic raycast (capped at Config.gunMaxRange = 28m, wall-blocked)
    if (player.shotActiveTicks > 0) {
      const maxRange = Config.gunMaxRange;
      const originX = player.posX;
      const originY = playerEyeY;
      const originZ = player.posZ;
      const wallDist = grid.raycastSolidDist(originX, originY, originZ, lookDirX, lookDirY, lookDirZ, maxRange);

      let bestEnemy: EnemyEntity | null = null;
      let bestDist = wallDist;

      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e.isEnabled || e.state === EnemyState.Dead) continue;
        if (e.type === 'boss' && e.dropEntry && e.entryTicks < 96) continue;

        const targetY = e.posY + (e.type === 'drone' ? 0.0 : e.type === 'boss' ? 1.85 : e.type === 'turret' ? 0.85 : 1.15);
        const rx = e.posX - originX;
        const ry = targetY - originY;
        const rz = e.posZ - originZ;
        const tProj = rx * lookDirX + ry * lookDirY + rz * lookDirZ;
        if (tProj < 0 || tProj > bestDist) continue;

        const cx = originX + lookDirX * tProj;
        const cy = originY + lookDirY * tProj;
        const cz = originZ + lookDirZ * tProj;
        const px = e.posX - cx;
        const py = targetY - cy;
        const pz = e.posZ - cz;
        const perpSq = px * px + py * py + pz * pz;
        const hitRadius = e.type === 'boss' ? 1.55 : e.type === 'turret' ? 0.85 : 0.72;
        if (perpSq <= hitRadius * hitRadius) {
          bestDist = tProj;
          bestEnemy = e;
        }
      }

      let didHit = false;
      if (bestEnemy) {
        if (bestEnemy.type === 'boss') {
          bestEnemy.posture = Math.min(bestEnemy.maxPosture, bestEnemy.posture + 25);
        }
        didHit = this.damageEnemy(bestEnemy, false, false, player, grid);
      }

      if (!player.isGhost) {
        this.gunShotPayload.originX = originX;
        this.gunShotPayload.originY = originY;
        this.gunShotPayload.originZ = originZ;
        this.gunShotPayload.endX = originX + lookDirX * bestDist;
        this.gunShotPayload.endY = originY + lookDirY * bestDist;
        this.gunShotPayload.endZ = originZ + lookDirZ * bestDist;
        this.gunShotPayload.hit = didHit;
        this.gunShotPayload.range = maxRange;
        this.gunShotPayload.ammo = player.ammo;
        this.gunShotPayload.maxAmmo = player.maxAmmo;
        EventBus.emit('GunShotFired', this.gunShotPayload);
      }
    }

    // 1. Update Enemies in fixed index order
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.isEnabled || e.state === EnemyState.Dead) continue;
      if (e.hurtCooldownTicks > 0) e.hurtCooldownTicks--;

      const enemyChestY = e.posY + (e.type === 'drone' ? 0.0 : e.type === 'boss' ? 1.85 : e.type === 'turret' ? 0.85 : 1.15);
      const dx = player.posX - e.posX;
      const dy = (player.posY + 1.0) - enemyChestY;
      const dz = player.posZ - e.posZ;
      const dist2D = MathUtil.len2D(dx, dz);
      const dist3D = MathUtil.len3D(dx, dy, dz);
      const isBoss = e.type === 'boss';

      // Dramatic Boss Sky-Drop Intro triggered as soon as player jumps into Arena approach or enters Sector 4!
      if (isBoss && e.dropEntry && e.entryTicks < 96) {
        const enteredBossZone = currentSector >= e.sectorId || (e.sectorId === 4 && player.posZ <= -138.0 && player.posY >= 7.5);
        if (!enteredBossZone && e.entryTicks === 0) {
          e.posY = e.spawnY + 26.0;
          e.prevPosY = e.posY;
          continue;
        }
        e.entryTicks++;
        if (e.entryTicks === 1) {
          if (dist2D > 0.05) {
            e.yaw = MathUtil.atan2(-dx, -dz);
          }
          this.entryStartedPayload.id = e.id;
          this.entryStartedPayload.posX = e.posX;
          this.entryStartedPayload.posY = e.spawnY;
          this.entryStartedPayload.posZ = e.posZ;
          EventBus.emit('BossEntryStarted', this.entryStartedPayload);
        }
        if (e.entryTicks <= 44) {
          const u = e.entryTicks / 44.0;
          e.posY = e.spawnY + 26.0 * (1.0 - u * u);
          if (e.entryTicks === 44) {
            e.posY = e.spawnY;
            this.entryImpactPayload.posX = e.posX;
            this.entryImpactPayload.posY = e.spawnY + 0.35;
            this.entryImpactPayload.posZ = e.posZ;
            EventBus.emit('BossEntryImpact', this.entryImpactPayload);
          }
        } else {
          e.posY = e.spawnY;
        }
        if (e.entryTicks >= 96) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        continue;
      }

      // A. Check Dash-Slash (player dashing directly through enemy)
      const dashReach = isBoss ? 2.2 : 1.55;
      const dashYReach = isBoss ? 2.5 : 1.6;
      if (isDashing && dist2D < dashReach && Math.abs((player.posY + 0.9) - enemyChestY) < dashYReach) {
        if (this.damageEnemy(e, false, false, player, grid)) continue;
      }

      // B. Check Player Katana Slash (style-aware reach & cleave arc across 6 attack actions!)
      if (isSlashing) {
        const invDist = dist2D > 0.001 ? 1.0 / dist2D : 0;
        const toEnemyX = -dx * invDist;
        const toEnemyZ = -dz * invDist;
        const dotFwd = toEnemyX * flatFwdX + toEnemyZ * flatFwdZ;
        const isParryWindow =
          (e.type === 'swordsman' || (isBoss && e.attackKind === 0)) &&
          isDeflecting &&
          ((e.state === EnemyState.Telegraph && e.stateTicks >= 18) || e.state === EnemyState.Attack);
        const sStyle = player.slashStyle;
        const styleReachBonus =
          sStyle === SLASH_STYLE.THRUST
            ? 0.95
            : sStyle === SLASH_STYLE.SPIN_FINISHER
              ? 0.55
              : sStyle === SLASH_STYLE.PLUNGE
                ? 0.45
                : sStyle === SLASH_STYLE.UPPERCUT
                  ? 0.35
                  : 0.0;
        const baseReach = isBoss
          ? Config.slashReach + 1.15
          : isParryWindow
            ? Config.slashReach + 0.85
            : Config.slashReach + 0.35;
        const maxReach = baseReach + styleReachBonus;
        const maxYDiff = isBoss
          ? 2.85
          : sStyle === SLASH_STYLE.PLUNGE
            ? 3.1
            : sStyle === SLASH_STYLE.UPPERCUT
              ? 2.65
              : 2.1;
        const minArcCos =
          sStyle === SLASH_STYLE.SPIN_FINISHER
            ? 0.25
            : sStyle === SLASH_STYLE.THRUST && !isParryWindow
              ? 0.72
              : SLASH_COS_HALF_ARC;

        if (dist2D <= maxReach && Math.abs((player.posY + 1.0) - enemyChestY) <= maxYDiff && (dist2D < (isBoss ? 1.5 : 0.95) || dotFwd >= minArcCos)) {
          if (this.damageEnemy(e, isParryWindow, false, player, grid)) continue;
        }
      }

      // C. Activation grace period: no AI engagement for first 60 ticks (1.0s) after respawn
      if (sectorTick < 60) continue;

      e.stateTicks++;

      if (e.type === 'swordsman') {
        this.tickSwordsman(e, dt, player, dx, dy, dz, dist2D, dist3D, grid);
      } else if (e.type === 'boss') {
        this.tickBoss(e, dt, player, dx, dy, dz, dist2D, dist3D, grid);
      } else if (e.type === 'sniper') {
        this.tickSniper(e, sectorTick, player, playerEyeY, dx, dz, dist3D, grid);
      } else if (e.type === 'turret') {
        this.tickTurret(e, sectorTick, player, playerEyeY, dx, dz, dist3D, grid);
      } else {
        this.tickDrone(e, sectorTick, player, playerEyeY, dx, dz, dist3D, grid);
      }
    }

    // 1b. Solid deterministic player-vs-enemy body separation (prevents clipping inside meshes)
    this.resolvePlayerCollisions(player, grid);

    // 2. Update Pooled Projectiles
    const boltRadius = 0.45;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;

      p.lifeTicks--;
      if (p.lifeTicks <= 0) {
        p.active = false;
        continue;
      }

      const nextX = p.posX + p.velX * dt;
      const nextY = p.posY + p.velY * dt;
      const nextZ = p.posZ + p.velZ * dt;

      if (grid.isLineBlocked(p.posX, p.posY, p.posZ, nextX, nextY, nextZ)) {
        p.active = false;
        continue;
      }

      p.posX = nextX;
      p.posY = nextY;
      p.posZ = nextZ;

      if (p.owner === 1) {
        // Enemy bolt: check player Katana Block / Deflect FIRST
        const pdx = p.posX - player.posX;
        const pdy = p.posY - playerEyeY;
        const pdz = p.posZ - player.posZ;
        const pDist = MathUtil.len3D(pdx, pdy, pdz);

        const canParryReflect = (isDeflecting || (player.isBlocking && player.blockHeldTicks <= 14)) && pDist <= 2.75;
        if (canParryReflect) {
          p.owner = 0;
          const speed = MathUtil.len3D(p.velX, p.velY, p.velZ) * 1.5;
          p.velX = lookDirX * speed;
          p.velY = lookDirY * speed;
          p.velZ = lookDirZ * speed;
          p.lifeTicks = 120;
          this.deflectPayload.posX = p.posX;
          this.deflectPayload.posY = p.posY;
          this.deflectPayload.posZ = p.posZ;
          EventBus.emit('DeflectTriggered', this.deflectPayload);
          continue;
        }

        // Sustained LMB Block intercepts and destroys bolt safely
        if (player.isBlocking && pDist <= 2.45) {
          p.active = false;
          this.clashPayload.posX = p.posX;
          this.clashPayload.posY = p.posY;
          this.clashPayload.posZ = p.posZ;
          EventBus.emit('BlockClashed', this.clashPayload);
          continue;
        }

        // Check player hit (slightly forgiving capsule radius)
        if (MathUtil.len2D(pdx, pdz) < Config.capsuleRadius + boltRadius &&
            p.posY >= player.posY + 0.1 && p.posY <= player.posY + player.currentHeight) {
          p.active = false;
          this.hitPlayer(player, 25, 'PLASMA BOLT');
          return;
        }
      } else {
        // Player-deflected bolt: damage or kill any enemy it touches
        for (let ei = 0; ei < this.enemies.length; ei++) {
          const e = this.enemies[ei];
          if (!e.isEnabled || e.state === EnemyState.Dead) continue;
          const chestY = e.posY + (e.type === 'drone' ? 0.0 : e.type === 'boss' ? 2.0 : e.type === 'turret' ? 0.85 : 1.0);
          const hitRadius = e.type === 'boss' ? 1.95 : 1.15;
          const edx = p.posX - e.posX;
          const edy = p.posY - chestY;
          const edz = p.posZ - e.posZ;
          if (MathUtil.len3D(edx, edy, edz) < hitRadius) {
            p.active = false;
            this.damageEnemy(e, true, true, player, grid);
            break;
          }
        }
      }
    }
  }

  private tickSwordsman(
    e: EnemyEntity,
    dt: number,
    player: Player,
    dx: number,
    dy: number,
    dz: number,
    dist2D: number,
    dist3D: number,
    grid: SpatialGrid
  ): void {
    const canSee = dist3D <= 22.0 && Math.abs(dy) <= 6.5 && !grid.isLineBlocked(e.posX, e.posY + 1.4, e.posZ, player.posX, player.posY + 1.2, player.posZ);

    switch (e.state) {
      case EnemyState.Idle: {
        if (canSee && dist2D <= 18.0) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Alert: {
        if (!canSee && dist2D > 20.0) {
          e.state = EnemyState.Idle;
          e.stateTicks = 0;
          break;
        }
        if (dist2D > 0.05) {
          e.yaw = MathUtil.atan2(-dx, -dz);
        }

        const isQuick = this.fastEnemyCadence || this.difficulty === 'hard';
        // Advance smoothly if player is at mid-range
        if (dist2D > 3.2 && dist2D < 16.0) {
          const moveSpeed = isQuick ? 6.6 : 5.2;
          const nx = e.posX + (dx / dist2D) * moveSpeed * dt;
          const nz = e.posZ + (dz / dist2D) * moveSpeed * dt;
          if (this.canStandAt(nx, e.posY, nz, grid) && !grid.isLineBlocked(e.posX, e.posY + 0.9, e.posZ, nx, e.posY + 0.9, nz)) {
            e.posX = nx;
            e.posZ = nz;
          }
        }

        // Enter Telegraph (>= 0.43s) when in strike range
        if (canSee && dist2D <= 10.5 && Math.abs(dy) <= 3.0 && e.stateTicks >= (isQuick ? 8 : 12)) {
          e.state = EnemyState.Telegraph;
          e.stateTicks = 0;
          if (dist2D > 0.05) {
            e.lungeDirX = dx / dist2D;
            e.lungeDirZ = dz / dist2D;
            e.yaw = MathUtil.atan2(-dx, -dz);
          }
        }
        break;
      }

      case EnemyState.Telegraph: {
        const isQuick = this.fastEnemyCadence || this.difficulty === 'hard';
        const telDuration = isQuick ? 26 : 30;
        // Track player smoothly during first half of telegraph, lock lunge vector in second half
        if (e.stateTicks < (isQuick ? 14 : 18) && dist2D > 0.05) {
          e.lungeDirX = dx / dist2D;
          e.lungeDirZ = dz / dist2D;
          e.yaw = MathUtil.atan2(-dx, -dz);
        }
        // >= 0.43 s clear telegraph (> 0.4s minimum)
        if (e.stateTicks >= telDuration) {
          e.state = EnemyState.Attack;
          e.stateTicks = 0;
          e.didHitPlayerThisAttack = false;
        }
        break;
      }

      case EnemyState.Attack: {
        // Fast 14-tick (0.23s) sword lunge forward, stopping safely before clipping inside player or platform edges
        if (e.stateTicks <= 10) {
          const lungeSpeed = dist2D > 1.8 ? 16.0 : 6.0;
          const nx = e.posX + e.lungeDirX * lungeSpeed * dt;
          const nz = e.posZ + e.lungeDirZ * lungeSpeed * dt;
          const nextDist = MathUtil.len2D(player.posX - nx, player.posZ - nz);
          if ((nextDist >= 0.85 || nextDist > dist2D) &&
              this.canStandAt(nx, e.posY, nz, grid) &&
              !grid.isLineBlocked(e.posX, e.posY + 0.9, e.posZ, nx, e.posY + 0.9, nz)) {
            e.posX = nx;
            e.posZ = nz;
          }
        }

        // Lethal blade arc check during swing frames (ticks 3..10)
        if (!e.didHitPlayerThisAttack && e.stateTicks >= 3 && e.stateTicks <= 10) {
          const curDx = player.posX - e.posX;
          const curDz = player.posZ - e.posZ;
          const curDist = MathUtil.len2D(curDx, curDz);
          if (curDist <= 1.85 && Math.abs(player.posY - e.posY) <= 1.8) {
            e.didHitPlayerThisAttack = true;
            if (player.isBlocking) {
              if (player.blockHeldTicks <= 14) {
                // Timed LMB Parry kills the attacker cleanly
                this.killEnemy(e, true);
                return;
              }
              // Sustained LMB Block deflects the sword strike and staggers attacker open
              e.state = EnemyState.Recover;
              e.stateTicks = -24;
              this.clashPayload.posX = (player.posX + e.posX) * 0.5;
              this.clashPayload.posY = player.posY + 1.25;
              this.clashPayload.posZ = (player.posZ + e.posZ) * 0.5;
              EventBus.emit('BlockClashed', this.clashPayload);
              return;
            }
            this.hitPlayer(player, 34, 'ENFORCER BLADE');
            return;
          }
        }

        if (e.stateTicks >= 14) {
          e.state = EnemyState.Recover;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Recover: {
        if (e.stateTicks >= (this.fastEnemyCadence || this.difficulty === 'hard' ? 24 : 36)) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }
    }
  }

  private tickDrone(
    e: EnemyEntity,
    sectorTick: number,
    player: Player,
    playerEyeY: number,
    dx: number,
    dz: number,
    dist3D: number,
    grid: SpatialGrid
  ): void {
    const isQuick = this.fastEnemyCadence || this.difficulty === 'hard';
    // Engage only at fair mid-range (17m normal, 21m in quick mode)
    const maxSight = isQuick ? 21.0 : 17.0;
    const canSee = dist3D <= maxSight && !grid.isLineBlocked(e.posX, e.posY, e.posZ, player.posX, playerEyeY, player.posZ);

    switch (e.state) {
      case EnemyState.Idle: {
        if (canSee) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Alert: {
        e.yaw = MathUtil.atan2(-dx, -dz);
        if (!canSee) {
          e.state = EnemyState.Idle;
          e.stateTicks = 0;
          break;
        }
        // Fire cadence aligned deterministically to sectorTick + fireOffset (accelerated on L4 Canyon & Hard)
        const period = isQuick ? 75 : 120;
        const capTicks = isQuick ? 36 : 60;
        if (((sectorTick + e.fireOffset) % period) === 0 || e.stateTicks >= capTicks) {
          e.state = EnemyState.Telegraph;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Telegraph: {
        e.yaw = MathUtil.atan2(-dx, -dz);
        const telTicks = isQuick ? 28 : 36;
        if (e.stateTicks >= telTicks) {
          e.state = EnemyState.Attack;
          e.stateTicks = 0;
          if (dist3D > 0.1 && dist3D <= maxSight + 2.0) {
            const boltSpeed = 11.5 * DIFFICULTY_PROFILES[this.difficulty].projSpeedScale * this.levelShotScale;
            const ty = (player.posY + 1.15) - e.posY;
            const len = MathUtil.len3D(dx, ty, dz);
            this.spawnProjectile(
              e.posX + (dx / len) * 0.85,
              e.posY,
              e.posZ + (dz / len) * 0.85,
              (dx / len) * boltSpeed,
              (ty / len) * boltSpeed,
              (dz / len) * boltSpeed
            );
          }
        }
        break;
      }

      case EnemyState.Attack: {
        if (e.stateTicks >= 6) {
          e.state = EnemyState.Recover;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Recover: {
        if (e.stateTicks >= (isQuick ? 26 : 42)) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }
    }
  }

  private tickSniper(
    e: EnemyEntity,
    sectorTick: number,
    player: Player,
    playerEyeY: number,
    dx: number,
    dz: number,
    dist3D: number,
    grid: SpatialGrid
  ): void {
    const isQuick = this.fastEnemyCadence || this.difficulty === 'hard';
    const muzzleY = e.posY + 1.35;
    const canSee = dist3D <= 42.0 && !grid.isLineBlocked(e.posX, muzzleY, e.posZ, player.posX, playerEyeY, player.posZ);

    switch (e.state) {
      case EnemyState.Idle: {
        if (canSee) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Alert: {
        e.yaw = MathUtil.atan2(-dx, -dz);
        if (!canSee) {
          e.state = EnemyState.Idle;
          e.stateTicks = 0;
          break;
        }
        const period = isQuick ? 100 : 150;
        const capTicks = isQuick ? 32 : 50;
        if (((sectorTick + e.fireOffset) % period) === 0 || e.stateTicks >= capTicks) {
          e.state = EnemyState.Telegraph;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Telegraph: {
        const trackEnd = isQuick ? 24 : 34;
        const fireTick = isQuick ? 36 : 48;
        if (e.stateTicks <= trackEnd) {
          const ty = (player.posY + 1.15) - muzzleY;
          const len = Math.max(0.1, MathUtil.len3D(dx, ty, dz));
          e.lungeDirX = dx / len;
          e.aimY = ty / len;
          e.lungeDirZ = dz / len;
          e.yaw = MathUtil.atan2(-dx, -dz);
        }

        if (e.stateTicks >= fireTick) {
          e.state = EnemyState.Attack;
          e.stateTicks = 0;
          const speed = 22.5 * DIFFICULTY_PROFILES[this.difficulty].projSpeedScale * this.levelShotScale;
          this.spawnProjectile(
            e.posX + e.lungeDirX * 0.9,
            muzzleY + e.aimY * 0.9,
            e.posZ + e.lungeDirZ * 0.9,
            e.lungeDirX * speed,
            e.aimY * speed,
            e.lungeDirZ * speed
          );
        }
        break;
      }

      case EnemyState.Attack: {
        if (e.stateTicks >= 8) {
          e.state = EnemyState.Recover;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Recover: {
        if (e.stateTicks >= (isQuick ? 42 : 65)) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }
    }
  }

  private tickTurret(
    e: EnemyEntity,
    sectorTick: number,
    player: Player,
    playerEyeY: number,
    dx: number,
    dz: number,
    dist3D: number,
    grid: SpatialGrid
  ): void {
    const isQuick = this.fastEnemyCadence || this.difficulty === 'hard';
    const muzzleY = e.posY + 0.95;
    const canSee = dist3D <= 24.0 && !grid.isLineBlocked(e.posX, muzzleY, e.posZ, player.posX, playerEyeY, player.posZ);

    switch (e.state) {
      case EnemyState.Idle: {
        if (canSee) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Alert: {
        e.yaw = MathUtil.atan2(-dx, -dz);
        if (!canSee) {
          e.state = EnemyState.Idle;
          e.stateTicks = 0;
          break;
        }
        const period = isQuick ? 85 : 135;
        const capTicks = isQuick ? 28 : 45;
        if (((sectorTick + e.fireOffset) % period) === 0 || e.stateTicks >= capTicks) {
          e.state = EnemyState.Telegraph;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Telegraph: {
        e.yaw = MathUtil.atan2(-dx, -dz);
        if (e.stateTicks >= (isQuick ? 28 : 36)) {
          e.state = EnemyState.Attack;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Attack: {
        e.yaw = MathUtil.atan2(-dx, -dz);
        const burst = isQuick
          ? (e.stateTicks === 1 || e.stateTicks === 7 || e.stateTicks === 13)
          : (e.stateTicks === 1 || e.stateTicks === 9 || e.stateTicks === 17);
        if (burst && dist3D > 0.1 && dist3D <= 27.0) {
          const boltSpeed = 13.5 * DIFFICULTY_PROFILES[this.difficulty].projSpeedScale * this.levelShotScale;
          const ty = (player.posY + 1.1) - muzzleY;
          const len = MathUtil.len3D(dx, ty, dz);
          this.spawnProjectile(
            e.posX + (dx / len) * 0.95,
            muzzleY,
            e.posZ + (dz / len) * 0.95,
            (dx / len) * boltSpeed,
            (ty / len) * boltSpeed,
            (dz / len) * boltSpeed
          );
        }
        if (e.stateTicks >= (isQuick ? 16 : 20)) {
          e.state = EnemyState.Recover;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Recover: {
        if (e.stateTicks >= (isQuick ? 42 : 68)) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }
    }
  }

  private spawnProjectile(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const p = this.projectiles[i];
      if (!p.active) {
        p.active = true;
        p.owner = 1;
        p.posX = x;
        p.posY = y;
        p.posZ = z;
        p.prevPosX = x;
        p.prevPosY = y;
        p.prevPosZ = z;
        p.velX = vx;
        p.velY = vy;
        p.velZ = vz;
        p.lifeTicks = 240;
        return;
      }
    }
  }

  private canStandAt(x: number, y: number, z: number, grid: SpatialGrid): boolean {
    grid.query(x - 0.35, y - 0.6, z - 0.35, x + 0.35, y + 0.2, z + 0.35);
    for (let i = 0; i < grid.queryCount; i++) {
      const col = grid.getCollider(grid.queryResults[i]);
      if (col.isTrigger || col.isKill) continue;
      if (Math.abs(col.maxY - y) <= 0.45 &&
          x >= col.minX + 0.35 && x <= col.maxX - 0.35 &&
          z >= col.minZ + 0.35 && z <= col.maxZ - 0.35) {
        return true;
      }
    }
    return false;
  }

  private canPlayerOccupyXZ(x: number, y: number, z: number, height: number, grid: SpatialGrid): boolean {
    const r = Config.capsuleRadius;
    const footClearY = y + 0.05;
    grid.query(x - r, footClearY, z - r, x + r, y + height - 0.02, z + r);
    for (let i = 0; i < grid.queryCount; i++) {
      const col = grid.getCollider(grid.queryResults[i]);
      if (col.isTrigger || col.isKill || col.surface === 'glass') continue;
      if (x + r > col.minX && x - r < col.maxX &&
          y + height - 0.02 > col.minY && footClearY < col.maxY &&
          z + r > col.minZ && z - r < col.maxZ) {
        return false;
      }
    }
    return true;
  }

  private resolvePlayerCollisions(player: Player, grid: SpatialGrid): void {
    const pTop = player.posY + player.currentHeight;
    const pBot = player.posY;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.isEnabled || e.state === EnemyState.Dead) continue;
      if (e.type === 'boss' && e.dropEntry && e.entryTicks < 44) continue;

      let bodyRadius = 0.50;
      let minY = e.posY;
      let maxY = e.posY + 1.85;
      if (e.type === 'boss') {
        bodyRadius = 1.25;
        minY = e.posY;
        maxY = e.posY + 4.25;
      } else if (e.type === 'turret') {
        bodyRadius = 0.67;
        minY = e.posY;
        maxY = e.posY + 1.35;
      } else if (e.type === 'drone') {
        bodyRadius = 0.60;
        minY = e.posY - 0.60;
        maxY = e.posY + 0.60;
      }

      if (pTop <= minY + 0.05 || pBot >= maxY) continue;

      const minSep = Config.capsuleRadius + bodyRadius;
      const dx = player.posX - e.posX;
      const dz = player.posZ - e.posZ;
      const dist2D = MathUtil.len2D(dx, dz);
      if (dist2D >= minSep) continue;

      let nx = 0;
      let nz = 1;
      if (dist2D > 0.001) {
        nx = dx / dist2D;
        nz = dz / dist2D;
      } else {
        nx = -MathUtil.sin(e.yaw);
        nz = -MathUtil.cos(e.yaw);
      }

      const targetX = e.posX + nx * minSep;
      const targetZ = e.posZ + nz * minSep;

      if (this.canPlayerOccupyXZ(targetX, player.posY, targetZ, player.currentHeight, grid)) {
        player.posX = targetX;
        player.posZ = targetZ;
      } else if (this.canPlayerOccupyXZ(targetX, player.posY, player.posZ, player.currentHeight, grid)) {
        player.posX = targetX;
      } else if (this.canPlayerOccupyXZ(player.posX, player.posY, targetZ, player.currentHeight, grid)) {
        player.posZ = targetZ;
      } else if (e.type !== 'turret' && e.type !== 'drone') {
        // Player pinned against wall: push mobile enemy backward safely
        const push = minSep - dist2D + 0.02;
        const ex = e.posX - nx * push;
        const ez = e.posZ - nz * push;
        if (this.canStandAt(ex, e.spawnY, ez, grid)) {
          e.posX = ex;
          e.posZ = ez;
        }
      }

      // Remove inward velocity component so camera glides smoothly around enemy silhouette
      const vDot = player.velX * nx + player.velZ * nz;
      if (vDot < 0) {
        player.velX -= vDot * nx;
        player.velZ -= vDot * nz;
      }
    }
  }

  private smashBossPylons(e: EnemyEntity, grid: SpatialGrid, radius: number): void {
    const rSq = (radius + 1.05) * (radius + 1.05);
    grid.query(e.posX - radius - 1.2, e.spawnY - 0.5, e.posZ - radius - 1.2, e.posX + radius + 1.2, e.spawnY + 4.5, e.posZ + radius + 1.2);
    for (let i = 0; i < grid.queryCount; i++) {
      const col = grid.getCollider(grid.queryResults[i]);
      if (col.isTrigger || !col.id.startsWith('boss_pylon_')) continue;
      const cx = (col.minX + col.maxX) * 0.5;
      const cz = (col.minZ + col.maxZ) * 0.5;
      const dx = cx - e.posX;
      const dz = cz - e.posZ;
      if (dx * dx + dz * dz <= rSq) {
        col.isTrigger = true;
      }
    }
  }

  private addBossPosture(e: EnemyEntity, amount: number): boolean {
    if (e.type !== 'boss' || e.hp <= 0 || e.maxPosture <= 0) return false;
    e.postureCooldownTicks = 180;
    e.posture = Math.min(e.maxPosture, e.posture + amount);
    if (e.posture >= e.maxPosture) {
      e.posture = 0;
      e.postureBroken = true;
      e.posY = e.spawnY;
      e.shockActive = false;
      e.beamActive = false;
      e.state = EnemyState.Recover;
      e.stateTicks = -78;
      e.hurtCooldownTicks = Math.min(e.hurtCooldownTicks, 18);
      this.postureBrokenPayload.id = e.id;
      this.postureBrokenPayload.posX = e.posX;
      this.postureBrokenPayload.posY = e.posY + 2.2;
      this.postureBrokenPayload.posZ = e.posZ;
      EventBus.emit('BossPostureBroken', this.postureBrokenPayload);
      return true;
    }
    return false;
  }

  private pickNextBossAttack(e: EnemyEntity, dist2D: number): number {
    // Keep opening 4-move Phase 1 sequence deterministic [1 -> 2 -> 3 -> 0]
    if (e.phase === 1 && e.moveCount < 4) {
      return (e.attackKind + 1) % 4;
    }
    const candidates = e.phase >= 2
      ? (dist2D <= 8.5 ? BOSS_CLOSE_PHASE2 : BOSS_FAR_PHASE2)
      : (dist2D <= 8.5 ? BOSS_CLOSE_PHASE1 : BOSS_FAR_PHASE1);
    let idx = e.moveCount % candidates.length;
    let nextKind = candidates[idx];
    if (nextKind === e.attackKind) {
      idx = (idx + 1) % candidates.length;
      nextKind = candidates[idx];
    }
    return nextKind;
  }

  private tickBoss(
    e: EnemyEntity,
    dt: number,
    player: Player,
    dx: number,
    dy: number,
    dz: number,
    dist2D: number,
    dist3D: number,
    grid: SpatialGrid
  ): void {
    // Deterministic slow posture decay when unpressed for >3s
    if (e.postureCooldownTicks > 0) {
      e.postureCooldownTicks--;
    } else if (e.posture > 0 && e.state !== EnemyState.Recover && e.stateTicks % 6 === 0) {
      e.posture--;
    }

    // Update active expanding Unblockable Shockwave Ring (CANNOT be blocked; ONLY dodged by Jumping or Grapple-Grabbing on time!)
    if (e.shockActive) {
      e.shockRadius += 20.5 * dt;
      const sdx = player.posX - e.shockX;
      const sdz = player.posZ - e.shockZ;
      const sr = MathUtil.len2D(sdx, sdz);
      const isDodgedByJumpOrGrab = player.posY > e.shockY + 1.15 || player.state === PlayerState.Grapple;
      if (!e.didHitShockThisAttack && Math.abs(sr - e.shockRadius) <= 1.25 && !isDodgedByJumpOrGrab) {
        e.didHitShockThisAttack = true;
        e.shockActive = false;
        this.hitPlayer(player, 60, 'SHOCKWAVE SLAM — JUMP OR GRAB!');
        return;
      }
      if (e.shockRadius >= e.shockMaxRadius) {
        e.shockActive = false;
      }
    }

    const canSee = dist3D <= 40.0 && Math.abs(dy) <= 14.0;
    const enraged = e.phase >= 2 || e.hp <= Math.ceil(e.maxHp * 0.5);

    switch (e.state) {
      case EnemyState.Idle: {
        e.beamActive = false;
        if (canSee && dist2D <= 32.0) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Alert: {
        e.posY = e.spawnY;
        e.beamActive = false;
        e.comboStep = 0;
        if (dist2D > 0.05) {
          e.yaw = MathUtil.atan2(-dx, -dz);
        }

        // Advance relentlessly, steering laterally around intact Coolant Pylons
        if (dist2D > 3.6 && dist2D < 38.0) {
          const moveSpeed = enraged ? 6.8 : 5.2;
          const dirX = dx / dist2D;
          const dirZ = dz / dist2D;
          const nx = e.posX + dirX * moveSpeed * dt;
          const nz = e.posZ + dirZ * moveSpeed * dt;
          if (this.canStandAt(nx, e.spawnY, nz, grid) && !grid.isLineBlocked(e.posX, e.spawnY + 1.5, e.posZ, nx, e.spawnY + 1.5, nz)) {
            e.posX = nx;
            e.posZ = nz;
          } else {
            const steerSign = (e.moveCount + e.index) % 2 === 0 ? 1 : -1;
            const sx1 = e.posX + (-dirZ * steerSign) * moveSpeed * dt;
            const sz1 = e.posZ + (dirX * steerSign) * moveSpeed * dt;
            if (this.canStandAt(sx1, e.spawnY, sz1, grid) && !grid.isLineBlocked(e.posX, e.spawnY + 1.5, e.posZ, sx1, e.spawnY + 1.5, sz1)) {
              e.posX = sx1;
              e.posZ = sz1;
            }
          }
        }

        const alertWindow = enraged ? 20 : 28;
        if (e.stateTicks >= alertWindow) {
          e.attackKind = this.pickNextBossAttack(e, dist2D);
          e.moveCount++;
          e.comboStep = 0;
          e.state = EnemyState.Telegraph;
          e.stateTicks = 0;
          e.didHitPlayerThisAttack = false;
          if (dist2D > 0.05) {
            e.lungeDirX = dx / dist2D;
            e.lungeDirZ = dz / dist2D;
            e.yaw = MathUtil.atan2(-dx, -dz);
          }
          this.bossTelPayload.kind = e.attackKind;
          EventBus.emit('BossAttackTelegraph', this.bossTelPayload);
        }
        break;
      }

      case EnemyState.Telegraph: {
        const trackLimit = e.attackKind === 4 ? 22 : e.attackKind === 0 || e.attackKind === 3 ? 24 : 26;
        if (e.stateTicks < trackLimit && dist2D > 0.05) {
          e.lungeDirX = dx / dist2D;
          e.lungeDirZ = dz / dist2D;
          e.yaw = MathUtil.atan2(-dx, -dz);
        }

        const telDuration = e.attackKind === 4 ? 40 : e.attackKind === 0 || e.attackKind === 3 ? (enraged ? 28 : 34) : (enraged ? 34 : 40);
        if (e.stateTicks >= telDuration) {
          e.state = EnemyState.Attack;
          e.stateTicks = 0;
          e.didHitPlayerThisAttack = false;

          if (e.attackKind === 1 && dist2D > 0.1) {
            this.fireBossCannonFan(e, player, dx, dz, dist2D, enraged);
          }
        }
        break;
      }

      case EnemyState.Attack: {
        if (e.attackKind === 0) {
          // Move 0: Thermal Halberd Rocket-Lunge (1-hit in Phase 1; 2-hit rapid combo in Phase 2!)
          if (enraged && e.stateTicks === 18) {
            e.comboStep = 1;
            e.didHitPlayerThisAttack = false;
            if (dist2D > 0.05) {
              e.lungeDirX = dx / dist2D;
              e.lungeDirZ = dz / dist2D;
              e.yaw = MathUtil.atan2(-dx, -dz);
            }
          }

          const inFirstLunge = e.stateTicks <= 14;
          const inSecondLunge = enraged && e.stateTicks >= 19 && e.stateTicks <= 31;
          if (inFirstLunge || inSecondLunge) {
            const lungeSpeed = dist2D > 8.0 ? (enraged ? 27.0 : 23.0) : dist2D > 2.6 ? 16.5 : 5.5;
            const nx = e.posX + e.lungeDirX * lungeSpeed * dt;
            const nz = e.posZ + e.lungeDirZ * lungeSpeed * dt;
            this.smashBossPylons(e, grid, 3.2);
            const nextDist = MathUtil.len2D(player.posX - nx, player.posZ - nz);
            if ((nextDist >= 1.55 || nextDist > dist2D) &&
                this.canStandAt(nx, e.spawnY, nz, grid) &&
                !grid.isLineBlocked(e.posX, e.spawnY + 1.5, e.posZ, nx, e.spawnY + 1.5, nz)) {
              e.posX = nx;
              e.posZ = nz;
            }
          }

          const inHit1 = e.stateTicks >= 4 && e.stateTicks <= 15;
          const inHit2 = enraged && e.stateTicks >= 20 && e.stateTicks <= 32;
          if (!e.didHitPlayerThisAttack && (inHit1 || inHit2)) {
            const curDx = player.posX - e.posX;
            const curDz = player.posZ - e.posZ;
            const curDist = MathUtil.len2D(curDx, curDz);
            const swingReach = e.comboStep > 0 ? 3.8 : 3.45;
            if (curDist <= swingReach && Math.abs(player.posY - e.spawnY) <= 2.4) {
              e.didHitPlayerThisAttack = true;
              if (player.isBlocking) {
                if (player.blockHeldTicks <= 18) {
                  this.damageEnemy(e, true, false, player, grid);
                  return;
                }
                if (!this.addBossPosture(e, 30)) {
                  e.state = EnemyState.Recover;
                  e.stateTicks = -14;
                }
                this.clashPayload.posX = (player.posX + e.posX) * 0.5;
                this.clashPayload.posY = player.posY + 1.4;
                this.clashPayload.posZ = (player.posZ + e.posZ) * 0.5;
                EventBus.emit('BlockClashed', this.clashPayload);
                return;
              }
              this.hitPlayer(player, 34, e.comboStep > 0 ? 'WARDEN CROSS-CLEAVE' : 'WARDEN HALBERD');
              return;
            }
          }

          const endTick = enraged ? 36 : 20;
          if (e.stateTicks >= endTick) {
            e.comboStep = 0;
            e.state = EnemyState.Recover;
            e.stateTicks = 0;
          }
        } else if (e.attackKind === 1) {
          // Move 1: Siege Cannon Twin-Volley (second fanned volley mid-attack)
          if (e.stateTicks === 14 && dist2D > 0.1) {
            this.fireBossCannonFan(e, player, dx, dz, dist2D, enraged);
          }
          if (e.stateTicks >= 24) {
            e.state = EnemyState.Recover;
            e.stateTicks = 0;
          }
        } else if (e.attackKind === 2) {
          // Move 2: UNBLOCKABLE JUMP AREA SLAM (smashes cover pylons on touchdown + emits ground shockwave!)
          const airTicks = 24;
          const maxJumpHeight = 4.8;
          const leapFwdSpeed = enraged ? 13.5 : 10.5;

          if (e.stateTicks < airTicks) {
            const u = e.stateTicks / airTicks;
            e.posY = e.spawnY + 4.0 * maxJumpHeight * u * (1.0 - u);
            const nx = e.posX + e.lungeDirX * leapFwdSpeed * dt;
            const nz = e.posZ + e.lungeDirZ * leapFwdSpeed * dt;
            const nextDist = MathUtil.len2D(player.posX - nx, player.posZ - nz);
            if ((nextDist >= 1.45 || nextDist > dist2D || player.posY > e.posY + 0.5) &&
                this.canStandAt(nx, e.spawnY, nz, grid) &&
                !grid.isLineBlocked(e.posX, e.spawnY + 1.5, e.posZ, nx, e.spawnY + 1.5, nz)) {
              e.posX = nx;
              e.posZ = nz;
            }
          } else if (e.stateTicks === airTicks) {
            // LANDING IMPACT! Smash nearby pylons + trigger expanding UNBLOCKABLE Shockwave Ring
            e.posY = e.spawnY;
            this.smashBossPylons(e, grid, 4.2);
            e.shockActive = true;
            e.shockX = e.posX;
            e.shockY = e.spawnY;
            e.shockZ = e.posZ;
            e.shockRadius = 1.6;
            e.shockMaxRadius = enraged ? 19.5 : 17.5;
            e.didHitShockThisAttack = false;

            this.shockSlamPayload.posX = e.posX;
            this.shockSlamPayload.posY = e.spawnY + 0.3;
            this.shockSlamPayload.posZ = e.posZ;
            EventBus.emit('BossShockwaveSlam', this.shockSlamPayload);

            const stompDist = MathUtil.len2D(player.posX - e.posX, player.posZ - e.posZ);
            if (stompDist <= 3.6 && player.state !== PlayerState.Grapple && player.posY <= e.spawnY + 1.15) {
              e.didHitShockThisAttack = true;
              this.hitPlayer(player, 60, 'CRUSH SLAM — JUMP OR GRAB!');
              return;
            }
          } else {
            e.posY = e.spawnY;
            if (e.stateTicks >= airTicks + 14) {
              e.state = EnemyState.Recover;
              e.stateTicks = 0;
            }
          }
        } else if (e.attackKind === 4) {
          // Move 4 (Phase 2 Signature): Sweeping Thermal Beam (duck/slide under or block LoS with Coolant Pylons!)
          const sweepDur = 38;
          const baseYaw = MathUtil.atan2(-e.lungeDirX, -e.lungeDirZ);
          const sweepSign = (e.moveCount % 2 === 0) ? 1 : -1;
          e.beamAngle = baseYaw + sweepSign * ((e.stateTicks / sweepDur) - 0.5) * 1.9;
          e.beamActive = e.stateTicks >= 3 && e.stateTicks <= 35;
          e.yaw = e.beamAngle;

          if (e.beamActive && !e.didHitPlayerThisAttack) {
            const bx = -MathUtil.sin(e.beamAngle);
            const bz = -MathUtil.cos(e.beamAngle);
            const relX = player.posX - e.posX;
            const relZ = player.posZ - e.posZ;
            const proj = relX * bx + relZ * bz;
            const perp = Math.abs(relX * (-bz) + relZ * bx);
            const playerTop = player.posY + player.currentHeight;
            const beamY = e.spawnY + 2.25;
            const hitsVertical = playerTop > e.spawnY + 1.50 && player.posY < beamY + 0.35;
            if (proj > 1.2 && proj <= e.beamRange && perp <= 0.95 && hitsVertical &&
                !grid.isLineBlocked(e.posX, beamY, e.posZ, player.posX, beamY, player.posZ)) {
              e.didHitPlayerThisAttack = true;
              this.hitPlayer(player, 42, 'THERMAL SWEEP BEAM — SLIDE OR COVER!');
              return;
            }
          }

          if (e.stateTicks >= sweepDur) {
            e.beamActive = false;
            e.state = EnemyState.Recover;
            e.stateTicks = 0;
          }
        } else {
          // Move 3: Crimson Plasma Lance Barrage (3 rapid aimed high-speed shots, deflectable!)
          if (dist2D > 0.05) {
            e.yaw = MathUtil.atan2(-dx, -dz);
          }
          if ((e.stateTicks === 1 || e.stateTicks === 11 || e.stateTicks === 21) && dist2D > 0.1) {
            const speed = (enraged ? 21.5 : 18.5) * DIFFICULTY_PROFILES[this.difficulty].projSpeedScale;
            const ty = (player.posY + 1.15) - (e.spawnY + 2.15);
            const len = Math.max(0.1, MathUtil.len3D(dx, ty, dz));
            this.spawnProjectile(
              e.posX + (dx / Math.max(0.05, dist2D)) * 1.4,
              e.spawnY + 2.15,
              e.posZ + (dz / Math.max(0.05, dist2D)) * 1.4,
              (dx / len) * speed,
              (ty / len) * speed,
              (dz / len) * speed
            );
          }
          if (e.stateTicks >= 28) {
            e.state = EnemyState.Recover;
            e.stateTicks = 0;
          }
        }
        break;
      }

      case EnemyState.Recover: {
        e.posY = e.spawnY;
        e.beamActive = false;
        e.comboStep = 0;
        const recDuration = enraged ? 32 : 46;
        if (e.stateTicks >= recDuration) {
          e.postureBroken = false;
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }
    }
  }

  private fireBossCannonFan(
    e: EnemyEntity,
    player: Player,
    dx: number,
    dz: number,
    dist2D: number,
    enraged: boolean
  ): void {
    const angles = enraged ? BOSS_WAVE_ANGLES : BOSS_FAN_ANGLES;
    const speed = (enraged ? 14.5 : 12.5) * DIFFICULTY_PROFILES[this.difficulty].projSpeedScale;
    const ty = (player.posY + 1.15) - (e.spawnY + 2.1);
    const len = Math.max(0.1, MathUtil.len3D(dx, ty, dz));
    const vy = (ty / len) * speed;
    const horizLen = Math.max(0.05, dist2D);
    const baseX = dx / horizLen;
    const baseZ = dz / horizLen;
    const horizSpeed = (horizLen / len) * speed;

    for (let a = 0; a < angles.length; a++) {
      const ang = angles[a];
      const s = MathUtil.sin(ang);
      const c = MathUtil.cos(ang);
      const vx = (baseX * c - baseZ * s) * horizSpeed;
      const vz = (baseX * s + baseZ * c) * horizSpeed;
      this.spawnProjectile(e.posX + baseX * 1.4, e.spawnY + 2.1, e.posZ + baseZ * 1.4, vx, vy, vz);
    }
  }

  private damageEnemy(
    e: EnemyEntity,
    wasParry: boolean,
    isProjectileReflect: boolean = false,
    player?: Player,
    grid?: SpatialGrid
  ): boolean {
    if (e.type !== 'boss') {
      this.killEnemy(e, wasParry);
      return true;
    }

    if (e.hurtCooldownTicks > 0) return false;
    const isRiposte = !wasParry && e.state === EnemyState.Recover && e.stateTicks < 0;
    const dmg = isRiposte ? (e.postureBroken ? 3 : 2) : 1;
    e.hurtCooldownTicks = wasParry ? 18 : 34;
    e.hp = Math.max(0, e.hp - dmg);

    if (isRiposte) {
      e.postureBroken = false;
      this.ripostePayload.dmg = dmg;
      EventBus.emit('BossRiposte', this.ripostePayload);
    }

    this.bossDmgPayload.id = e.id;
    this.bossDmgPayload.hp = e.hp;
    this.bossDmgPayload.maxHp = e.maxHp;
    this.bossDmgPayload.posX = e.posX;
    this.bossDmgPayload.posY = e.posY + 2.2;
    this.bossDmgPayload.posZ = e.posZ;
    EventBus.emit('BossDamaged', this.bossDmgPayload);

    if (e.hp <= 0) {
      e.posY = e.spawnY;
      e.shockActive = false;
      e.beamActive = false;
      this.killEnemy(e, wasParry);
      this.bossDefeatPayload.id = e.id;
      this.bossDefeatPayload.posX = e.posX;
      this.bossDefeatPayload.posY = e.posY + 2.2;
      this.bossDefeatPayload.posZ = e.posZ;
      EventBus.emit('BossDefeated', this.bossDefeatPayload);
      return true;
    }

    // Trigger Phase 2 Overdrive Meltdown once HP reaches <= 50%
    if (e.phase < 2 && e.hp <= Math.ceil(e.maxHp * 0.5)) {
      e.phase = 2;
      if (grid) {
        this.smashBossPylons(e, grid, 5.2);
      }
      if (player) {
        const pdx = player.posX - e.posX;
        const pdz = player.posZ - e.posZ;
        const pDist = MathUtil.len2D(pdx, pdz);
        if (pDist > 0.05 && pDist <= 6.5) {
          player.velX += (pdx / pDist) * 10.5;
          player.velZ += (pdz / pDist) * 10.5;
          player.velY = Math.max(player.velY, 4.2);
        }
      }
      this.phase2Payload.id = e.id;
      this.phase2Payload.posX = e.posX;
      this.phase2Payload.posY = e.posY + 2.2;
      this.phase2Payload.posZ = e.posZ;
      EventBus.emit('BossPhase2', this.phase2Payload);
    }

    // Posture buildup & Stagger Break + Hyper-Armor Riposte openings
    if (wasParry) {
      e.posY = e.spawnY;
      e.beamActive = false;
      this.deflectPayload.posX = e.posX;
      this.deflectPayload.posY = e.posY + 2.0;
      this.deflectPayload.posZ = e.posZ;
      EventBus.emit('DeflectTriggered', this.deflectPayload);
      if (!this.addBossPosture(e, isProjectileReflect ? 35 : 50)) {
        e.state = EnemyState.Recover;
        e.stateTicks = -54;
      }
    } else if (isRiposte) {
      e.stateTicks = 0;
    } else {
      if (!this.addBossPosture(e, 25)) {
        if (e.state === EnemyState.Idle || e.state === EnemyState.Alert) {
          e.state = EnemyState.Recover;
          e.stateTicks = 0;
        }
      }
    }
    return false;
  }

  private killEnemy(e: EnemyEntity, wasParry: boolean): void {
    e.state = EnemyState.Dead;
    if (wasParry) {
      this.deflectPayload.posX = e.posX;
      this.deflectPayload.posY = e.posY + (e.type === 'boss' ? 2.0 : 1.1);
      this.deflectPayload.posZ = e.posZ;
      EventBus.emit('DeflectTriggered', this.deflectPayload);
    }
    this.killPayload.id = e.id;
    this.killPayload.type = e.type;
    this.killPayload.posX = e.posX;
    this.killPayload.posY = e.posY + (e.type === 'drone' ? 0.0 : e.type === 'boss' ? 2.2 : 1.1);
    this.killPayload.posZ = e.posZ;
    this.killPayload.wasParry = wasParry;
    EventBus.emit('EnemyKilled', this.killPayload);
  }
}
