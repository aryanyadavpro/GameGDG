import { Config, DIFFICULTY_PROFILES, DifficultyMode } from '../core/Config';
import { EventBus } from '../core/EventBus';
import { MathUtil } from '../core/MathUtil';
import { SpatialGrid } from './Grid';
import { Player } from './Player';
import { PlayerState } from './PlayerStates';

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
}

export interface EnemyEntity {
  index: number;
  id: string;
  type: EnemyType;
  sectorId: number;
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
  attackKind: number; // 0 = cleave, 1 = cannon twin-fan, 2 = unblockable jump shockwave, 3 = plasma lance barrage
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

export class EnemyManager {
  public difficulty: DifficultyMode = 'normal';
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
  private readonly bossDefeatPayload = { id: '', posX: 0, posY: 0, posZ: 0 };
  private readonly bossTelPayload = { kind: 0 };
  private readonly shockSlamPayload = { posX: 0, posY: 0, posZ: 0 };
  private readonly entryImpactPayload = { posX: 0, posY: 0, posZ: 0 };
  private readonly ripostePayload = { dmg: 2 };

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
    this.enemies.push({
      index: idx,
      id: spec.id,
      type: spec.type,
      sectorId: spec.sectorId,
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

  public hasBossLevel(): boolean {
    return this.getActiveBoss() !== null;
  }

  public snapshotPrev(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state !== EnemyState.Dead) {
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

    // 1. Update Enemies in fixed index order
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state === EnemyState.Dead) continue;
      if (e.hurtCooldownTicks > 0) e.hurtCooldownTicks--;

      const enemyChestY = e.posY + (e.type === 'drone' ? 0.0 : e.type === 'boss' ? 1.85 : e.type === 'turret' ? 0.85 : 1.15);
      const dx = player.posX - e.posX;
      const dy = (player.posY + 1.0) - enemyChestY;
      const dz = player.posZ - e.posZ;
      const dist2D = MathUtil.len2D(dx, dz);
      const dist3D = MathUtil.len3D(dx, dy, dz);
      const isBoss = e.type === 'boss';

      // Dramatic Boss Sky-Drop Intro when entering Boss Fight Arena (non-damaging entrance slam!)
      if (isBoss && e.dropEntry && e.entryTicks < 96) {
        if (currentSector < e.sectorId) {
          e.posY = e.spawnY + 26.0;
          e.prevPosY = e.posY;
          continue;
        }
        e.entryTicks++;
        if (e.entryTicks === 1 && dist2D > 0.05) {
          e.yaw = MathUtil.atan2(-dx, -dz);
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
        if (this.damageEnemy(e, false)) continue;
      }

      // B. Check Player Katana Slash (2.2m reach, 100-deg cone; extended for parry & Colossus Boss)
      if (isSlashing) {
        const invDist = dist2D > 0.001 ? 1.0 / dist2D : 0;
        const toEnemyX = -dx * invDist;
        const toEnemyZ = -dz * invDist;
        const dotFwd = toEnemyX * flatFwdX + toEnemyZ * flatFwdZ;
        const isParryWindow =
          (e.type === 'swordsman' || (isBoss && e.attackKind === 0)) &&
          isDeflecting &&
          ((e.state === EnemyState.Telegraph && e.stateTicks >= 18) || e.state === EnemyState.Attack);
        const maxReach = isBoss
          ? Config.slashReach + 1.15
          : isParryWindow
            ? Config.slashReach + 0.85
            : Config.slashReach + 0.35;
        const maxYDiff = isBoss ? 2.75 : 2.1;

        if (dist2D <= maxReach && Math.abs((player.posY + 1.0) - enemyChestY) <= maxYDiff && (dist2D < (isBoss ? 1.5 : 0.9) || dotFwd >= SLASH_COS_HALF_ARC)) {
          if (this.damageEnemy(e, isParryWindow)) continue;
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
          if (e.state === EnemyState.Dead) continue;
          const chestY = e.posY + (e.type === 'drone' ? 0.0 : e.type === 'boss' ? 2.0 : e.type === 'turret' ? 0.85 : 1.0);
          const hitRadius = e.type === 'boss' ? 1.95 : 1.15;
          const edx = p.posX - e.posX;
          const edy = p.posY - chestY;
          const edz = p.posZ - e.posZ;
          if (MathUtil.len3D(edx, edy, edz) < hitRadius) {
            p.active = false;
            this.damageEnemy(e, true);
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

        // Advance smoothly if player is at mid-range
        if (dist2D > 3.2 && dist2D < 16.0) {
          const moveSpeed = 5.2;
          const nx = e.posX + (dx / dist2D) * moveSpeed * dt;
          const nz = e.posZ + (dz / dist2D) * moveSpeed * dt;
          if (this.canStandAt(nx, e.posY, nz, grid) && !grid.isLineBlocked(e.posX, e.posY + 0.9, e.posZ, nx, e.posY + 0.9, nz)) {
            e.posX = nx;
            e.posZ = nz;
          }
        }

        // Enter 0.5s (30 tick) Telegraph when in strike range
        if (canSee && dist2D <= 10.5 && Math.abs(dy) <= 3.0 && e.stateTicks >= 12) {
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
        // Track player smoothly during first half of telegraph, lock lunge vector in second half
        if (e.stateTicks < 18 && dist2D > 0.05) {
          e.lungeDirX = dx / dist2D;
          e.lungeDirZ = dz / dist2D;
          e.yaw = MathUtil.atan2(-dx, -dz);
        }
        // 30 ticks = 0.50 s clear telegraph (> 0.4s minimum)
        if (e.stateTicks >= 30) {
          e.state = EnemyState.Attack;
          e.stateTicks = 0;
          e.didHitPlayerThisAttack = false;
        }
        break;
      }

      case EnemyState.Attack: {
        // Fast 14-tick (0.23s) sword lunge forward, stopping safely at platform ledges/walls
        if (e.stateTicks <= 10) {
          const lungeSpeed = dist2D > 1.8 ? 16.0 : 6.0;
          const nx = e.posX + e.lungeDirX * lungeSpeed * dt;
          const nz = e.posZ + e.lungeDirZ * lungeSpeed * dt;
          if (this.canStandAt(nx, e.posY, nz, grid) && !grid.isLineBlocked(e.posX, e.posY + 0.9, e.posZ, nx, e.posY + 0.9, nz)) {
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
        if (e.stateTicks >= 36) {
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
    // Engage only at fair mid-range (17m max, never sniping from across distant platforms)
    const canSee = dist3D <= 17.0 && !grid.isLineBlocked(e.posX, e.posY, e.posZ, player.posX, playerEyeY, player.posZ);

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
        // Fire cadence aligned deterministically to sectorTick + fireOffset
        if (((sectorTick + e.fireOffset) % 120) === 0 || e.stateTicks >= 60) {
          e.state = EnemyState.Telegraph;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Telegraph: {
        e.yaw = MathUtil.atan2(-dx, -dz);
        // 36 ticks = 0.60s clear visual charge before firing
        if (e.stateTicks >= 36) {
          e.state = EnemyState.Attack;
          e.stateTicks = 0;
          if (dist3D > 0.1 && dist3D <= 19.0) {
            const boltSpeed = 11.5 * DIFFICULTY_PROFILES[this.difficulty].projSpeedScale;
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
        if (e.stateTicks >= 42) {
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
        if (((sectorTick + e.fireOffset) % 150) === 0 || e.stateTicks >= 50) {
          e.state = EnemyState.Telegraph;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Telegraph: {
        // Track player during first 34 ticks, then freeze laser beam lock for final 14 ticks so dashes dodge fairly
        if (e.stateTicks <= 34) {
          const ty = (player.posY + 1.15) - muzzleY;
          const len = Math.max(0.1, MathUtil.len3D(dx, ty, dz));
          e.lungeDirX = dx / len;
          e.aimY = ty / len;
          e.lungeDirZ = dz / len;
          e.yaw = MathUtil.atan2(-dx, -dz);
        }

        if (e.stateTicks >= 48) {
          e.state = EnemyState.Attack;
          e.stateTicks = 0;
          const speed = 22.5 * DIFFICULTY_PROFILES[this.difficulty].projSpeedScale;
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
        if (e.stateTicks >= 65) {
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
        if (((sectorTick + e.fireOffset) % 135) === 0 || e.stateTicks >= 45) {
          e.state = EnemyState.Telegraph;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Telegraph: {
        e.yaw = MathUtil.atan2(-dx, -dz);
        if (e.stateTicks >= 36) {
          e.state = EnemyState.Attack;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Attack: {
        e.yaw = MathUtil.atan2(-dx, -dz);
        if ((e.stateTicks === 1 || e.stateTicks === 9 || e.stateTicks === 17) && dist3D > 0.1 && dist3D <= 27.0) {
          const boltSpeed = 13.5 * DIFFICULTY_PROFILES[this.difficulty].projSpeedScale;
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
        if (e.stateTicks >= 20) {
          e.state = EnemyState.Recover;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Recover: {
        if (e.stateTicks >= 68) {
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
    const enraged = e.hp <= Math.ceil(e.maxHp * 0.5);

    switch (e.state) {
      case EnemyState.Idle: {
        if (canSee && dist2D <= 32.0) {
          e.state = EnemyState.Alert;
          e.stateTicks = 0;
        }
        break;
      }

      case EnemyState.Alert: {
        e.posY = e.spawnY;
        if (dist2D > 0.05) {
          e.yaw = MathUtil.atan2(-dx, -dz);
        }

        // Advance relentlessly (faster in Phase 2 Overdrive <= 50% HP)
        if (dist2D > 3.6 && dist2D < 38.0) {
          const moveSpeed = enraged ? 6.6 : 5.2;
          const nx = e.posX + (dx / dist2D) * moveSpeed * dt;
          const nz = e.posZ + (dz / dist2D) * moveSpeed * dt;
          if (this.canStandAt(nx, e.spawnY, nz, grid) && !grid.isLineBlocked(e.posX, e.spawnY + 1.5, e.posZ, nx, e.spawnY + 1.5, nz)) {
            e.posX = nx;
            e.posZ = nz;
          }
        }

        const alertWindow = enraged ? 20 : 28;
        if (e.stateTicks >= alertWindow) {
          // Strict 4-move boss rotation: 1 (Cannon Twin-Volley) -> 2 (Shockwave Slam) -> 3 (Plasma Lance) -> 0 (Halberd Cleave)
          e.attackKind = (e.attackKind + 1) % 4;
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
        const trackLimit = e.attackKind === 0 || e.attackKind === 3 ? 24 : 26;
        if (e.stateTicks < trackLimit && dist2D > 0.05) {
          e.lungeDirX = dx / dist2D;
          e.lungeDirZ = dz / dist2D;
          e.yaw = MathUtil.atan2(-dx, -dz);
        }

        const telDuration = e.attackKind === 0 || e.attackKind === 3 ? (enraged ? 28 : 34) : (enraged ? 34 : 40);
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
          // Move 0: Thermal Halberd Rocket-Lunge Cleave (closes from mid-range & is Parryable!)
          if (e.stateTicks <= 16) {
            const lungeSpeed = dist2D > 8.0 ? (enraged ? 27.0 : 23.0) : dist2D > 2.6 ? 16.5 : 5.5;
            const nx = e.posX + e.lungeDirX * lungeSpeed * dt;
            const nz = e.posZ + e.lungeDirZ * lungeSpeed * dt;
            if (this.canStandAt(nx, e.spawnY, nz, grid) && !grid.isLineBlocked(e.posX, e.spawnY + 1.5, e.posZ, nx, e.spawnY + 1.5, nz)) {
              e.posX = nx;
              e.posZ = nz;
            }
          }

          if (!e.didHitPlayerThisAttack && e.stateTicks >= 4 && e.stateTicks <= 16) {
            const curDx = player.posX - e.posX;
            const curDz = player.posZ - e.posZ;
            const curDist = MathUtil.len2D(curDx, curDz);
            if (curDist <= 3.45 && Math.abs(player.posY - e.spawnY) <= 2.4) {
              e.didHitPlayerThisAttack = true;
              if (player.isBlocking) {
                if (player.blockHeldTicks <= 18) {
                  // Timed LMB Parry breaks an Armor Core & staggers the Colossus!
                  this.damageEnemy(e, true);
                  return;
                }
                e.state = EnemyState.Recover;
                e.stateTicks = -14;
                this.clashPayload.posX = (player.posX + e.posX) * 0.5;
                this.clashPayload.posY = player.posY + 1.4;
                this.clashPayload.posZ = (player.posZ + e.posZ) * 0.5;
                EventBus.emit('BlockClashed', this.clashPayload);
                return;
              }
              this.hitPlayer(player, 34, 'WARDEN HALBERD');
              return;
            }
          }

          if (e.stateTicks >= 20) {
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
          // Move 2: UNBLOCKABLE JUMP AREA SLAM (1 in 4 moves — leaps then emits ground shockwave!)
          const airTicks = 24;
          const maxJumpHeight = 4.8;
          const leapFwdSpeed = enraged ? 13.5 : 10.5;

          if (e.stateTicks < airTicks) {
            const u = e.stateTicks / airTicks;
            e.posY = e.spawnY + 4.0 * maxJumpHeight * u * (1.0 - u);
            const nx = e.posX + e.lungeDirX * leapFwdSpeed * dt;
            const nz = e.posZ + e.lungeDirZ * leapFwdSpeed * dt;
            if (this.canStandAt(nx, e.spawnY, nz, grid) && !grid.isLineBlocked(e.posX, e.spawnY + 1.5, e.posZ, nx, e.spawnY + 1.5, nz)) {
              e.posX = nx;
              e.posZ = nz;
            }
          } else if (e.stateTicks === airTicks) {
            // LANDING IMPACT! Trigger expanding UNBLOCKABLE Shockwave Ring
            e.posY = e.spawnY;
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

            // Immediate close crush radius cannot be blocked — ONLY dodged by Jump or Grapple Grab!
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
        const recDuration = enraged ? 34 : 46;
        if (e.stateTicks >= recDuration) {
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

  private damageEnemy(e: EnemyEntity, wasParry: boolean): boolean {
    if (e.type !== 'boss') {
      this.killEnemy(e, wasParry);
      return true;
    }

    if (e.hurtCooldownTicks > 0) return false;
    const isRiposte = !wasParry && e.state === EnemyState.Recover && e.stateTicks < 0;
    const dmg = isRiposte ? 2 : 1;
    e.hurtCooldownTicks = wasParry ? 18 : 34;
    e.hp = Math.max(0, e.hp - dmg);

    if (isRiposte) {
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
      this.killEnemy(e, wasParry);
      this.bossDefeatPayload.id = e.id;
      this.bossDefeatPayload.posX = e.posX;
      this.bossDefeatPayload.posY = e.posY + 2.2;
      this.bossDefeatPayload.posZ = e.posZ;
      EventBus.emit('BossDefeated', this.bossDefeatPayload);
      return true;
    }

    // Hyper-armor poise: Parry stuns Hel-Warden wide open for a follow-up x2 Katana Riposte!
    if (wasParry) {
      e.posY = e.spawnY;
      this.deflectPayload.posX = e.posX;
      this.deflectPayload.posY = e.posY + 2.0;
      this.deflectPayload.posZ = e.posZ;
      EventBus.emit('DeflectTriggered', this.deflectPayload);
      e.state = EnemyState.Recover;
      e.stateTicks = -54;
    } else if (e.state === EnemyState.Idle || e.state === EnemyState.Alert) {
      e.state = EnemyState.Recover;
      e.stateTicks = 0;
    } else if (isRiposte) {
      e.stateTicks = 0;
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
