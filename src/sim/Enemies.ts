import { Config } from '../core/Config';
import { EventBus } from '../core/EventBus';
import { MathUtil } from '../core/MathUtil';
import { SpatialGrid } from './Grid';
import { Player } from './Player';
import { PlayerState } from './PlayerStates';

export type EnemyType = 'swordsman' | 'drone';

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
  didHitPlayerThisAttack: boolean;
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

export class EnemyManager {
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

  public addEnemy(spec: EnemySpec): void {
    const idx = this.enemies.length;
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
      posX: spec.posX,
      posY: spec.posY,
      posZ: spec.posZ,
      prevPosX: spec.posX,
      prevPosY: spec.posY,
      prevPosZ: spec.posZ,
      yaw: spec.yaw,
      state: EnemyState.Idle,
      stateTicks: 0,
      lungeDirX: 0,
      lungeDirZ: -1,
      didHitPlayerThisAttack: false
    });
  }

  public resetSector(sectorId: number): void {
    this.clearProjectiles();
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.sectorId >= sectorId) {
        e.posX = e.spawnX;
        e.posY = e.spawnY;
        e.posZ = e.spawnZ;
        e.prevPosX = e.spawnX;
        e.prevPosY = e.spawnY;
        e.prevPosZ = e.spawnZ;
        e.yaw = e.spawnYaw;
        e.state = EnemyState.Idle;
        e.stateTicks = 0;
        e.lungeDirX = 0;
        e.lungeDirZ = -1;
        e.didHitPlayerThisAttack = false;
      }
    }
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
    grid: SpatialGrid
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

      const enemyChestY = e.posY + (e.type === 'drone' ? 0.0 : 1.15);
      const dx = player.posX - e.posX;
      const dy = (player.posY + 1.0) - enemyChestY;
      const dz = player.posZ - e.posZ;
      const dist2D = MathUtil.len2D(dx, dz);
      const dist3D = MathUtil.len3D(dx, dy, dz);

      // A. Check Dash-Slash (player dashing directly through enemy)
      if (isDashing && dist2D < 1.55 && Math.abs((player.posY + 0.9) - enemyChestY) < 1.6) {
        this.killEnemy(e, false);
        continue;
      }

      // B. Check Player Katana Slash (2.2m reach, 100-deg cone; extended 3.0m for parry clash!)
      if (isSlashing) {
        const invDist = dist2D > 0.001 ? 1.0 / dist2D : 0;
        const toEnemyX = -dx * invDist;
        const toEnemyZ = -dz * invDist;
        const dotFwd = toEnemyX * flatFwdX + toEnemyZ * flatFwdZ;
        const isParryWindow =
          e.type === 'swordsman' &&
          isDeflecting &&
          ((e.state === EnemyState.Telegraph && e.stateTicks >= 18) || e.state === EnemyState.Attack);
        const maxReach = isParryWindow ? Config.slashReach + 0.85 : Config.slashReach + 0.35;

        if (dist2D <= maxReach && Math.abs((player.posY + 1.0) - enemyChestY) <= 2.1 && (dist2D < 0.9 || dotFwd >= SLASH_COS_HALF_ARC)) {
          this.killEnemy(e, isParryWindow);
          continue;
        }
      }

      // C. Activation grace period: no AI engagement for first 60 ticks (1.0s) after respawn
      if (sectorTick < 60) continue;

      e.stateTicks++;

      if (e.type === 'swordsman') {
        this.tickSwordsman(e, dt, player, dx, dy, dz, dist2D, dist3D, grid);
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
          player.die('PLASMA BOLT');
          return;
        }
      } else {
        // Player-deflected bolt: kill any enemy it touches
        for (let ei = 0; ei < this.enemies.length; ei++) {
          const e = this.enemies[ei];
          if (e.state === EnemyState.Dead) continue;
          const chestY = e.posY + (e.type === 'drone' ? 0.0 : 1.0);
          const edx = p.posX - e.posX;
          const edy = p.posY - chestY;
          const edz = p.posZ - e.posZ;
          if (MathUtil.len3D(edx, edy, edz) < 1.15) {
            p.active = false;
            this.killEnemy(e, true);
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
            player.die('ENFORCER BLADE');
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
            const boltSpeed = 11.5;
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

  private killEnemy(e: EnemyEntity, wasParry: boolean): void {
    e.state = EnemyState.Dead;
    if (wasParry) {
      this.deflectPayload.posX = e.posX;
      this.deflectPayload.posY = e.posY + 1.1;
      this.deflectPayload.posZ = e.posZ;
      EventBus.emit('DeflectTriggered', this.deflectPayload);
    }
    this.killPayload.id = e.id;
    this.killPayload.type = e.type;
    this.killPayload.posX = e.posX;
    this.killPayload.posY = e.posY + (e.type === 'drone' ? 0.0 : 1.1);
    this.killPayload.posZ = e.posZ;
    this.killPayload.wasParry = wasParry;
    EventBus.emit('EnemyKilled', this.killPayload);
  }
}
