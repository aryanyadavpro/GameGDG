import { Player } from './Player';
import { SpatialGrid } from './Grid';
import { GhostPlayer } from '../ghost/Replayer';
import { GhostRecorder } from '../ghost/Recorder';
import { Hash } from '../core/Hash';
import { EventBus } from '../core/EventBus';
import { BUTTONS, InputFrame } from '../input/InputSampler';
import { PlayerState } from './PlayerStates';
import { Config, DIFFICULTY_PROFILES, DifficultyMode } from '../core/Config';
import { MathUtil } from '../core/MathUtil';
import { EnemyManager, EnemyState } from './Enemies';

export interface GhostSwitchPad {
  id: string;
  group: string;
  posX: number;
  posY: number;
  posZ: number;
  radius: number;
  isHeld: boolean;
  latchTicks?: number;
}

export interface GhostDoor {
  id: string;
  group: string;
  posX: number;
  posY: number;
  posZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  isOpen: boolean;
  closeDelayTicks: number;
  colliderIndex: number;
}

export interface CheckpointGate {
  id: string;
  sectorId: number;
  posX: number;
  posY: number;
  posZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  isReached: boolean;
}

export interface GoalPortal {
  posX: number;
  posY: number;
  posZ: number;
  radius: number;
}

export interface CrumblingPlatform {
  id: string;
  colliderIndex: number;
  posX: number;
  posY: number;
  posZ: number;
  touchTimer: number;
  isFallen: boolean;
}

export interface GlassPanel {
  id: string;
  colliderIndex: number;
  posX: number;
  posY: number;
  posZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  isBroken: boolean;
}

export interface BossPylon {
  id: string;
  colliderIndex: number;
  posX: number;
  posY: number;
  posZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  isDestroyed: boolean;
}

export interface TimedLaser {
  id: string;
  colliderIndex: number;
  posX: number;
  posY: number;
  posZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  period: number;
  onTicks: number;
  offset: number;
  isActive: boolean;
  isPreWarn?: boolean;
}

export interface WindTunnel {
  id: string;
  posX: number;
  posY: number;
  posZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  accel: number;
}

export interface HealthPickup {
  id: string;
  posX: number;
  posY: number;
  posZ: number;
  amount: number;
  collected: boolean;
  respawnTicks?: number;
  cooldownTicks?: number;
}

export interface AmmoPickup {
  id: string;
  posX: number;
  posY: number;
  posZ: number;
  amount: number;
  collected: boolean;
  respawnTicks?: number;
  cooldownTicks?: number;
}

export interface GrappleAnchor {
  id: string;
  posX: number;
  posY: number;
  posZ: number;
}

export interface JumpPad {
  id: string;
  posX: number;
  posY: number;
  posZ: number;
  sizeX: number;
  sizeZ: number;
  speed: number;
}

export interface SectorSpawn {
  sectorId: number;
  posX: number;
  posY: number;
  posZ: number;
  yaw: number;
}

export interface DecorBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'curb' | 'amberSlot' | 'fence' | 'pipe' | 'acUnit' | 'tarp' | 'crate';
}

export interface DecorBillboard {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  rotY: number;
  kind: 'bbq' | 'enhance' | 'liquor' | 'kanjiCyan' | 'kanjiOrange';
}

export interface DecorPuddleGlow {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  color: 'red' | 'cyan';
}

export interface DecorVec3 {
  x: number;
  y: number;
  z: number;
  rotY?: number;
}

export interface DecorCable {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  sag: number;
}

export class World {
  public readonly grid = new SpatialGrid(4.0);
  public readonly player = new Player(0, false);
  public readonly enemies = new EnemyManager();
  public readonly ghosts: GhostPlayer[] = [
    new GhostPlayer(1),
    new GhostPlayer(2),
    new GhostPlayer(3),
    new GhostPlayer(4),
    new GhostPlayer(5)
  ];
  public readonly recorder = new GhostRecorder();

  public tickCount = 0;
  public sectorTick = 0;
  public currentSector = 0;
  public levelDeaths = 0;
  public bossFightDeaths = 0;
  public difficulty: DifficultyMode = 'normal';
  public highFlowTicks = 0;
  public parTimeSec = 90;
  public timeScale = 1.0;
  public isSlowmoActive = false;
  private grappleNeedsRelease = false;
  public levelId = 'L1';
  public levelHash = 0x1337c0de;
  public isLevelComplete = false;
  public deferRespawnOnDeath = false;
  public awaitingRespawn = false;

  // Sector spawns
  public sectorSpawns: SectorSpawn[] = [];

  // Dynamic entities
  public switchPads: GhostSwitchPad[] = [];
  public doors: GhostDoor[] = [];
  public checkpoints: CheckpointGate[] = [];
  public goal: GoalPortal = { posX: 0, posY: 2, posZ: -200, radius: 2.5 };
  public crumblingPlatforms: CrumblingPlatform[] = [];
  public glassPanels: GlassPanel[] = [];
  public bossPylons: BossPylon[] = [];
  public timedLasers: TimedLaser[] = [];
  public grappleAnchors: GrappleAnchor[] = [];
  public jumpPads: JumpPad[] = [];
  public windTunnels: WindTunnel[] = [];
  public healthPickups: HealthPickup[] = [];
  public ammoPickups: AmmoPickup[] = [];
  public readonly remoteRunnerPositions: { active: boolean; x: number; y: number; z: number }[] = [
    { active: false, x: 0, y: 0, z: 0 },
    { active: false, x: 0, y: 0, z: 0 },
    { active: false, x: 0, y: 0, z: 0 },
    { active: false, x: 0, y: 0, z: 0 },
    { active: false, x: 0, y: 0, z: 0 },
    { active: false, x: 0, y: 0, z: 0 }
  ];

  // Visual scenery metadata populated by level builder (pure data, no Three.js)
  public decorBoxes: DecorBox[] = [];
  public decorBillboards: DecorBillboard[] = [];
  public decorPuddleGlows: DecorPuddleGlow[] = [];
  public decorVents: DecorVec3[] = [];
  public decorSteamPipes: DecorVec3[] = [];
  public decorBarrels: DecorVec3[] = [];
  public decorCables: DecorCable[] = [];

  // Replay hash check
  public lastHashMatch = true;
  private stateFloatBuffer = new Float32Array(6);

  // Preallocated event payloads
  private readonly slowmoPayload = { active: false };
  private readonly grapplePayload = { distance: 0 };
  private readonly cpPayload = { sectorId: 0, splitTime: 0 };
  private readonly clearPayload = { sectorId: 0, time: 0, rank: 'S', score: 0, flowPct: 100, deaths: 0 };
  private readonly healthPayload = { amount: 0, hp: 100 };
  private readonly ammoPayload = { amount: 0, ammo: 8, maxAmmo: 16 };
  private readonly ghostPayload = { ghostId: 0, duration: 0 };
  private readonly spawnPayload = { sectorId: 0, yaw: 0 };
  private readonly bossGameOverPayload = { deaths: 0 };
  private readonly deathScreenPayload = { cause: '', isBossFight: false, bossLivesLeft: 0, sector: 0, deaths: 0 };
  private readonly pylonPayload = { id: '', posX: 0, posY: 0, posZ: 0 };

  constructor() {
  }

  public applyDifficulty(mode: DifficultyMode): void {
    this.difficulty = mode;
    this.enemies.difficulty = mode;
    this.enemies.syncDifficultyGuards();
    const prof = DIFFICULTY_PROFILES[mode];
    const wasFullHp = this.player.hp === this.player.maxHp;
    this.player.maxHp = prof.playerMaxHp;
    this.player.hp = wasFullHp || this.tickCount === 0 ? prof.playerMaxHp : Math.min(this.player.hp, prof.playerMaxHp);

    for (let i = 0; i < this.healthPickups.length; i++) {
      this.healthPickups[i].amount = prof.healAmount;
      if (this.healthPickups[i].respawnTicks && this.healthPickups[i].respawnTicks! > 0) {
        this.healthPickups[i].respawnTicks = prof.healRespawnTicks;
      }
    }

    const boss = this.enemies.getActiveBoss();
    if (boss) {
      const wasBossFullHp = boss.hp === boss.maxHp;
      boss.maxHp = prof.bossMaxHp;
      boss.hp = wasBossFullHp || this.tickCount === 0 ? prof.bossMaxHp : Math.min(boss.hp, boss.maxHp);
    }
  }

  public snapshotPrev(): void {
    this.player.snapshotPrev();
    this.enemies.snapshotPrev();
    for (let i = 0; i < this.ghosts.length; i++) {
      if (this.ghosts[i].isActive) {
        this.ghosts[i].player.snapshotPrev();
      }
    }
  }

  public tick(frame: InputFrame, dt: number): void {
    if (this.isLevelComplete || this.awaitingRespawn) return;

    // 1. Record live input
    this.recorder.push(frame);

    // 2. Slow-mo accumulator scale state
    const wantSlowmo = (frame.buttons & BUTTONS.SLOWMO) !== 0 && this.player.slowmoEnergyTicks > 0;
    if (wantSlowmo !== this.isSlowmoActive) {
      this.isSlowmoActive = wantSlowmo;
      this.timeScale = wantSlowmo ? Config.slowmoScale : 1.0;
      this.slowmoPayload.active = wantSlowmo;
      EventBus.emit('SlowmoToggled', this.slowmoPayload);
    }

    // 3. Update Timed Lasers BEFORE player move & collide
    this.updateTimedLasers();

    // 4. Tick Player
    this.player.tick(frame, dt, this.grid);
    if ((this.player.state as PlayerState) === PlayerState.Dead) {
      this.handleDeath();
      return;
    }

    // 5. Tick Ghosts (fixed order 0..4)
    for (let i = 0; i < this.ghosts.length; i++) {
      if (this.ghosts[i].isActive) {
        this.ghosts[i].tick(this.sectorTick, dt, this.grid);
      }
    }

    // 6. Tick Enemies & Projectiles
    this.enemies.tick(this.sectorTick, dt, this.player, frame.yaw, frame.pitch, this.grid, this.currentSector);
    if ((this.player.state as PlayerState) === PlayerState.Dead) {
      this.handleDeath();
      return;
    }

    // Track deterministic flow ticks (speed >= 12 m/s) for GDD scoring
    const pSpeed = MathUtil.len3D(this.player.velX, this.player.velY, this.player.velZ);
    if (pSpeed >= 12.0) {
      this.highFlowTicks++;
    }

    // 7. Update Dynamic Objects: Switch Pads, Doors, Crumbling, Glass, Jump Pads, Wind Tunnels, Pickups, Grapple
    if (this.player.shotActiveTicks > 0) {
      this.checkGunGlassShatter(frame);
    }
    this.updateSwitchPadsAndDoors();
    this.updateCrumblingPlatforms();
    this.updateGlassState();
    this.updatePylonState();
    this.updateJumpPads();
    this.updateWindTunnels(dt);
    this.updateHealthPickups();
    this.updateAmmoPickups();
    this.updateGrappleLock(frame);

    // 8. Checkpoints & Goal
    this.checkCheckpointsAndGoal();

    // 9. Replay Hash verification every 60 ticks
    if (this.sectorTick % 60 === 0 && this.sectorTick > 0) {
      this.stateFloatBuffer[0] = this.player.posX;
      this.stateFloatBuffer[1] = this.player.posY;
      this.stateFloatBuffer[2] = this.player.posZ;
      this.stateFloatBuffer[3] = this.player.velX;
      this.stateFloatBuffer[4] = this.player.velY;
      this.stateFloatBuffer[5] = this.player.velZ;

      const hash = Hash.hashFloat32Array(this.stateFloatBuffer);
      this.recorder.addTrailerHash(hash);
    }

    this.tickCount++;
    this.sectorTick++;
  }

  private updateTimedLasers(): void {
    for (let i = 0; i < this.timedLasers.length; i++) {
      const laser = this.timedLasers[i];
      const phase = (this.sectorTick + laser.offset) % laser.period;
      const active = phase < laser.onTicks;
      laser.isActive = active;
      laser.isPreWarn = !active && phase >= laser.period - 24;
      const col = this.grid.getCollider(laser.colliderIndex);
      col.isTrigger = !active;
      col.isKill = active;
    }
  }

  private updateWindTunnels(dt: number): void {
    for (let i = 0; i < this.windTunnels.length; i++) {
      const wt = this.windTunnels[i];
      const hw = wt.sizeX * 0.5;
      const hh = wt.sizeY * 0.5;
      const hd = wt.sizeZ * 0.5;
      if (Math.abs(this.player.posX - wt.posX) <= hw + 0.3 &&
          Math.abs((this.player.posY + 0.9) - wt.posY) <= hh + 0.3 &&
          Math.abs(this.player.posZ - wt.posZ) <= hd + 0.3) {
        this.player.velX += wt.dirX * wt.accel * dt;
        this.player.velY += wt.dirY * wt.accel * dt;
        this.player.velZ += wt.dirZ * wt.accel * dt;
        if (wt.dirY > 0.25 && this.player.velY > 0.5) {
          this.player.isGrounded = false;
          if (this.player.velY > 24.0) this.player.velY = 24.0;
          this.player.dashAirCharges = Config.dashAirCharges;
        }
      }
    }
  }

  private updateHealthPickups(): void {
    for (let i = 0; i < this.healthPickups.length; i++) {
      const hpNode = this.healthPickups[i];
      if (hpNode.collected) {
        if (hpNode.cooldownTicks && hpNode.cooldownTicks > 0) {
          hpNode.cooldownTicks--;
          if (hpNode.cooldownTicks <= 0) {
            hpNode.collected = false;
          }
        }
        continue;
      }
      if (this.player.hp >= this.player.maxHp) continue;
      const dx = this.player.posX - hpNode.posX;
      const dy = (this.player.posY + 1.0) - hpNode.posY;
      const dz = this.player.posZ - hpNode.posZ;
      if (MathUtil.len3D(dx, dy, dz) <= 1.75) {
        hpNode.collected = true;
        hpNode.cooldownTicks = hpNode.respawnTicks ?? 0;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + hpNode.amount);
        this.healthPayload.amount = hpNode.amount;
        this.healthPayload.hp = this.player.hp;
        EventBus.emit('HealthPickedUp', this.healthPayload);
      }
    }
  }

  private updateAmmoPickups(): void {
    for (let i = 0; i < this.ammoPickups.length; i++) {
      const ammoNode = this.ammoPickups[i];
      if (ammoNode.collected) {
        if (ammoNode.cooldownTicks && ammoNode.cooldownTicks > 0) {
          ammoNode.cooldownTicks--;
          if (ammoNode.cooldownTicks <= 0) {
            ammoNode.collected = false;
          }
        }
        continue;
      }
      if (this.player.heroClass !== 'gunner' || this.player.ammo >= this.player.maxAmmo) continue;
      const dx = this.player.posX - ammoNode.posX;
      const dy = (this.player.posY + 1.0) - ammoNode.posY;
      const dz = this.player.posZ - ammoNode.posZ;
      if (MathUtil.len3D(dx, dy, dz) <= 1.85) {
        ammoNode.collected = true;
        ammoNode.cooldownTicks = ammoNode.respawnTicks ?? 0;
        this.player.ammo = Math.min(this.player.maxAmmo, this.player.ammo + ammoNode.amount);
        this.ammoPayload.amount = ammoNode.amount;
        this.ammoPayload.ammo = this.player.ammo;
        this.ammoPayload.maxAmmo = this.player.maxAmmo;
        EventBus.emit('AmmoPickedUp', this.ammoPayload);
      }
    }
  }

  private checkGunGlassShatter(frame: InputFrame): void {
    if (this.glassPanels.length === 0) return;
    const sinY = MathUtil.sin(frame.yaw);
    const cosY = MathUtil.cos(frame.yaw);
    const cosP = MathUtil.cos(frame.pitch);
    const sinP = MathUtil.sin(frame.pitch);
    const dirX = -sinY * cosP;
    const dirY = sinP;
    const dirZ = -cosY * cosP;
    const ox = this.player.posX;
    const oy = this.player.posY + this.player.eyeHeight;
    const oz = this.player.posZ;
    const wallDist = this.grid.raycastSolidDist(ox, oy, oz, dirX, dirY, dirZ, Config.gunMaxRange);
    const invX = dirX !== 0 ? 1.0 / dirX : 1e9;
    const invY = dirY !== 0 ? 1.0 / dirY : 1e9;
    const invZ = dirZ !== 0 ? 1.0 / dirZ : 1e9;

    for (let i = 0; i < this.glassPanels.length; i++) {
      const glass = this.glassPanels[i];
      if (glass.isBroken) continue;
      const col = this.grid.getCollider(glass.colliderIndex);
      if (!col || col.isTrigger) continue;

      const t1 = (col.minX - ox) * invX;
      const t2 = (col.maxX - ox) * invX;
      const t3 = (col.minY - oy) * invY;
      const t4 = (col.maxY - oy) * invY;
      const t5 = (col.minZ - oz) * invZ;
      const t6 = (col.maxZ - oz) * invZ;
      const tMin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
      const tMax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));
      if (tMax >= 0 && tMin <= tMax && tMin <= wallDist) {
        col.isTrigger = true;
        glass.isBroken = true;
      }
    }
  }

  private updateGlassState(): void {
    for (let i = 0; i < this.glassPanels.length; i++) {
      const glass = this.glassPanels[i];
      const col = this.grid.getCollider(glass.colliderIndex);
      glass.isBroken = col.isTrigger === true;
    }
  }

  private updatePylonState(): void {
    for (let i = 0; i < this.bossPylons.length; i++) {
      const pylon = this.bossPylons[i];
      if (pylon.isDestroyed) continue;
      const col = this.grid.getCollider(pylon.colliderIndex);
      if (col.isTrigger === true) {
        pylon.isDestroyed = true;
        this.pylonPayload.id = pylon.id;
        this.pylonPayload.posX = pylon.posX;
        this.pylonPayload.posY = pylon.posY;
        this.pylonPayload.posZ = pylon.posZ;
        EventBus.emit('PylonDestroyed', this.pylonPayload);
      }
    }
  }

  private updateSwitchPadsAndDoors(): void {
    for (let p = 0; p < this.switchPads.length; p++) {
      const pad = this.switchPads[p];
      let held = false;

      const dx = this.player.posX - pad.posX;
      const dz = this.player.posZ - pad.posZ;
      if (Math.abs(this.player.posY - pad.posY) < 0.7 && (dx * dx + dz * dz) <= pad.radius * pad.radius) {
        held = true;
        pad.latchTicks = 360; // Keep door open 6s so solo player can sprint right through
      } else if (pad.latchTicks && pad.latchTicks > 0) {
        pad.latchTicks--;
        held = true;
      }

      if (!held) {
        for (let g = 0; g < this.ghosts.length; g++) {
          if (this.ghosts[g].isActive) {
            const gx = this.ghosts[g].player.posX - pad.posX;
            const gz = this.ghosts[g].player.posZ - pad.posZ;
            if (Math.abs(this.ghosts[g].player.posY - pad.posY) < 0.7 && (gx * gx + gz * gz) <= pad.radius * pad.radius) {
              held = true;
              break;
            }
          }
        }
      }

      if (!held) {
        for (let r = 0; r < this.remoteRunnerPositions.length; r++) {
          const rp = this.remoteRunnerPositions[r];
          if (!rp.active) continue;
          const rx = rp.x - pad.posX;
          const rz = rp.z - pad.posZ;
          if (Math.abs(rp.y - pad.posY) < 0.85 && (rx * rx + rz * rz) <= pad.radius * pad.radius) {
            held = true;
            break;
          }
        }
      }

      pad.isHeld = held;
    }

    for (let d = 0; d < this.doors.length; d++) {
      const door = this.doors[d];
      let groupHeld = false;
      for (let p = 0; p < this.switchPads.length; p++) {
        if (this.switchPads[p].group === door.group && this.switchPads[p].isHeld) {
          groupHeld = true;
          break;
        }
      }

      if (groupHeld) {
        door.isOpen = true;
        door.closeDelayTicks = 6;
        const col = this.grid.getCollider(door.colliderIndex);
        col.isTrigger = true;
      } else {
        if (door.closeDelayTicks > 0) {
          door.closeDelayTicks--;
        } else {
          door.isOpen = false;
          const col = this.grid.getCollider(door.colliderIndex);
          col.isTrigger = false;
        }
      }
    }
  }

  private updateCrumblingPlatforms(): void {
    for (let i = 0; i < this.crumblingPlatforms.length; i++) {
      const crumb = this.crumblingPlatforms[i];
      if (crumb.isFallen) continue;

      const col = this.grid.getCollider(crumb.colliderIndex);
      if (this.player.isGrounded && Math.abs(this.player.posY - col.maxY) < 0.08 &&
          this.player.posX >= col.minX - 0.3 && this.player.posX <= col.maxX + 0.3 &&
          this.player.posZ >= col.minZ - 0.3 && this.player.posZ <= col.maxZ + 0.3) {
        crumb.touchTimer++;
        if (crumb.touchTimer >= 36) {
          crumb.isFallen = true;
          col.isTrigger = true;
        }
      }
    }
  }

  private updateJumpPads(): void {
    for (let i = 0; i < this.jumpPads.length; i++) {
      const pad = this.jumpPads[i];
      if (Math.abs(this.player.posY - pad.posY) < 0.7 &&
          Math.abs(this.player.posX - pad.posX) < pad.sizeX * 0.55 &&
          Math.abs(this.player.posZ - pad.posZ) < pad.sizeZ * 0.55) {
        if (this.player.velY < pad.speed) {
          this.player.velY = pad.speed;
          this.player.isGrounded = false;
          this.player.dashAirCharges = Config.dashAirCharges;
        }
      }
    }
  }

  private updateGrappleLock(frame: InputFrame): void {
    const grappleDown = (frame.buttons & BUTTONS.GRAPPLE) !== 0;

    // Never overwrite the active locked anchor mid-grapple (prevents hijacking onto a deeper anchor as dist drops < 2m!)
    if (this.player.state === PlayerState.Grapple) {
      this.grappleNeedsRelease = true;
      this.player.hasGrappleTarget = true;
      return;
    }

    if (!grappleDown) {
      this.grappleNeedsRelease = false;
    }

    let bestScore = -1.0;
    let bestAnchor: GrappleAnchor | null = null;
    let bestDist = 30.0;

    const eyeX = this.player.posX;
    const eyeY = this.player.posY + this.player.eyeHeight;
    const eyeZ = this.player.posZ;

    const sinY = MathUtil.sin(frame.yaw);
    const cosY = MathUtil.cos(frame.yaw);
    const cosP = MathUtil.cos(frame.pitch);
    const sinP = MathUtil.sin(frame.pitch);
    const lookX = -sinY * cosP;
    const lookY = sinP;
    const lookZ = -cosY * cosP;

    for (let i = 0; i < this.grappleAnchors.length; i++) {
      const a = this.grappleAnchors[i];
      const dx = a.posX - eyeX;
      const dy = a.posY - eyeY;
      const dz = a.posZ - eyeZ;
      const dist = MathUtil.len3D(dx, dy, dz);

      if (dist >= 2.0 && dist <= Config.grappleRange) {
        const dot = (dx * lookX + dy * lookY + dz * lookZ) / dist;
        // Must be generally in front (within ~55 deg cone so fast parkour feels crisp) and clear LOS
        if (dot > 0.55 && !this.grid.isLineBlocked(eyeX, eyeY, eyeZ, a.posX, a.posY, a.posZ)) {
          const score = dot - dist * 0.005;
          if (score > bestScore) {
            bestScore = score;
            bestAnchor = a;
            bestDist = dist;
          }
        }
      }
    }

    if (bestAnchor) {
      this.player.hasGrappleTarget = true;
      this.player.grappleAnchorX = bestAnchor.posX;
      this.player.grappleAnchorY = bestAnchor.posY;
      this.player.grappleAnchorZ = bestAnchor.posZ;

      if (grappleDown && !this.grappleNeedsRelease && this.player.grappleCooldownTimer <= 0) {
        this.player.state = PlayerState.Grapple;
        this.player.grappleTime = 0;
        this.player.dashAirCharges = Config.dashAirCharges;
        this.player.grapplesUsed++;
        this.grappleNeedsRelease = true;
        this.grapplePayload.distance = bestDist;
        EventBus.emit('GrappleAttached', this.grapplePayload);
      }
    } else {
      this.player.hasGrappleTarget = false;
    }
  }

  private checkCheckpointsAndGoal(): void {
    for (let i = 0; i < this.checkpoints.length; i++) {
      const cp = this.checkpoints[i];
      if (!cp.isReached &&
          Math.abs(this.player.posX - cp.posX) < cp.sizeX * 0.5 &&
          Math.abs((this.player.posY + 0.9) - cp.posY) < cp.sizeY * 0.5 &&
          Math.abs(this.player.posZ - cp.posZ) < cp.sizeZ * 0.5) {
        cp.isReached = true;
        // Mark any earlier checkpoints reached as well
        for (let k = 0; k < i; k++) {
          this.checkpoints[k].isReached = true;
        }
        const wasInBoss = this.isInBossFight();
        const nextSector = cp.sectorId + 1;
        if (nextSector > this.currentSector) {
          this.currentSector = nextSector;
        }
        if (!wasInBoss && this.isInBossFight()) {
          this.bossFightDeaths = 0;
        }
        this.player.hp = this.player.maxHp;
        this.player.hurtInvulnTicks = 0;
        this.cpPayload.sectorId = this.currentSector;
        this.cpPayload.splitTime = this.sectorTick / 60.0;
        EventBus.emit('CheckpointReached', this.cpPayload);
        this.bankSectorGhost(true);
      }
    }

    const gdx = this.player.posX - this.goal.posX;
    const gdy = (this.player.posY + 1.0) - this.goal.posY;
    const gdz = this.player.posZ - this.goal.posZ;
    if (this.enemies.isArenaClear() && MathUtil.len3D(gdx, gdy, gdz) <= this.goal.radius) {
      this.isLevelComplete = true;
      const clearTimeSec = Math.max(0.1, this.tickCount / 60.0);
      const timeScore = Math.min(1.5, this.parTimeSec / clearTimeSec) * 6000;
      const flowRatio = this.tickCount > 0 ? Math.min(1.0, this.highFlowTicks / this.tickCount) : 0;
      const flowScore = flowRatio * 3000;
      const deathPenalty = Math.min(this.levelDeaths * 100, 2000);
      const totalScore = Math.max(0, Math.round(timeScore + flowScore - deathPenalty));
      const rank = totalScore >= 8500 ? 'S' : totalScore >= 7000 ? 'A' : totalScore >= 5000 ? 'B' : totalScore >= 3000 ? 'C' : 'D';

      this.clearPayload.sectorId = this.currentSector;
      this.clearPayload.time = clearTimeSec;
      this.clearPayload.rank = rank;
      this.clearPayload.score = totalScore;
      this.clearPayload.flowPct = Math.round(flowRatio * 100);
      this.clearPayload.deaths = this.levelDeaths;
      EventBus.emit('SectorCleared', this.clearPayload);
      this.bankSectorGhost(true);
    }
  }

  public isInBossFight(): boolean {
    const boss = this.enemies.getActiveBoss();
    return boss !== null && boss.state !== EnemyState.Dead && this.currentSector >= boss.sectorId;
  }

  public handleDeath(): void {
    this.levelDeaths++;
    this.bankSectorGhost(false);

    // 3-Life Spawn Rule ONLY inside an active Boss Fight; outside Boss Fight player respawns freely at checkpoints
    if (this.isInBossFight()) {
      this.bossFightDeaths++;
      if (this.bossFightDeaths >= 3) {
        this.awaitingRespawn = false;
        this.bossGameOverPayload.deaths = this.bossFightDeaths;
        this.currentSector = 0;
        this.tickCount = 0;
        this.highFlowTicks = 0;
        this.levelDeaths = 0;
        this.bossFightDeaths = 0;
        this.player.deaths = 0;
        for (let i = 0; i < this.checkpoints.length; i++) {
          this.checkpoints[i].isReached = false;
        }
        const sp0 = this.getSectorSpawn(0);
        this.respawnAt(sp0.posX, sp0.posY, sp0.posZ, sp0.yaw);
        EventBus.emit('BossGameOver', this.bossGameOverPayload);
        return;
      }
    }

    if (this.deferRespawnOnDeath) {
      this.awaitingRespawn = true;
      const inBoss = this.isInBossFight();
      this.deathScreenPayload.cause = this.player.lastDeathCause || 'FLATLINED';
      this.deathScreenPayload.isBossFight = inBoss;
      this.deathScreenPayload.bossLivesLeft = inBoss ? Math.max(0, 3 - this.bossFightDeaths) : 0;
      this.deathScreenPayload.sector = this.currentSector;
      this.deathScreenPayload.deaths = this.levelDeaths;
      EventBus.emit('PlayerDeathScreen', this.deathScreenPayload);
      return;
    }

    const spawn = this.getSectorSpawn(this.currentSector);
    this.respawnAt(spawn.posX, spawn.posY, spawn.posZ, spawn.yaw);
  }

  public confirmRespawn(): void {
    if (!this.awaitingRespawn) return;
    this.awaitingRespawn = false;
    const spawn = this.getSectorSpawn(this.currentSector);
    this.respawnAt(spawn.posX, spawn.posY, spawn.posZ, spawn.yaw);
  }

  public bankSectorGhost(cleared: boolean): void {
    const ghostData = this.recorder.finish(cleared, 0x12345678);
    for (let g = 0; g < this.ghosts.length; g++) {
      if (!this.ghosts[g].recording) {
        this.ghosts[g].load(ghostData, cleared ? 'PACE_SETTER' : 'PUZZLE');
        this.ghostPayload.ghostId = g + 1;
        this.ghostPayload.duration = ghostData.length;
        EventBus.emit('GhostRecorded', this.ghostPayload);
        return;
      }
    }
    // Overwrite oldest non-best slot if all 5 slots full
    this.ghosts[0].load(ghostData, cleared ? 'PACE_SETTER' : 'PUZZLE');
    this.ghostPayload.ghostId = 1;
    this.ghostPayload.duration = ghostData.length;
    EventBus.emit('GhostRecorded', this.ghostPayload);
  }

  public setRemoteRunnerSlot(idx: number, active: boolean, x: number, y: number, z: number): void {
    if (idx < 0 || idx >= this.remoteRunnerPositions.length) return;
    const slot = this.remoteRunnerPositions[idx];
    slot.active = active;
    slot.x = x;
    slot.y = y;
    slot.z = z;
  }

  public applyExternalDamage(amount: number, cause: string, parryable: boolean = true): boolean {
    if (
      (this.player.state as PlayerState) === PlayerState.Dead ||
      this.player.hurtInvulnTicks > 0 ||
      this.isLevelComplete ||
      this.awaitingRespawn
    ) {
      return false;
    }
    if (parryable && this.player.isBlocking && this.player.blockHeldTicks <= 14) {
      this.player.hurtInvulnTicks = 12;
      return false;
    }
    this.player.hp = Math.max(0, this.player.hp - amount);
    if (this.player.hp <= 0) {
      this.player.state = PlayerState.Dead;
      this.player.lastDeathCause = cause;
      this.handleDeath();
    } else {
      this.player.hurtInvulnTicks = 22;
    }
    return true;
  }

  public respawnAt(x: number, y: number, z: number, yaw: number = 0): void {
    this.awaitingRespawn = false;
    const preserveClass = this.player.heroClass;
    const prevAmmo = this.player.ammo;
    this.player.reset(x, y, z);
    this.player.heroClass = preserveClass;
    this.player.ammo = (this.currentSector === 0 && this.tickCount === 0) ? 8 : Math.max(4, prevAmmo);
    this.sectorTick = 0;
    this.isSlowmoActive = false;
    this.grappleNeedsRelease = false;
    this.timeScale = 1.0;
    this.recorder.start(this.currentSector, this.sectorTick, this.levelHash);

    for (let c = 0; c < this.crumblingPlatforms.length; c++) {
      this.crumblingPlatforms[c].touchTimer = 0;
      this.crumblingPlatforms[c].isFallen = false;
      this.grid.getCollider(this.crumblingPlatforms[c].colliderIndex).isTrigger = false;
    }

    for (let gp = 0; gp < this.glassPanels.length; gp++) {
      this.glassPanels[gp].isBroken = false;
      this.grid.getCollider(this.glassPanels[gp].colliderIndex).isTrigger = false;
    }

    for (let bp = 0; bp < this.bossPylons.length; bp++) {
      this.bossPylons[bp].isDestroyed = false;
      this.grid.getCollider(this.bossPylons[bp].colliderIndex).isTrigger = false;
    }

    for (let p = 0; p < this.switchPads.length; p++) {
      this.switchPads[p].latchTicks = 0;
      this.switchPads[p].isHeld = false;
    }

    for (let h = 0; h < this.healthPickups.length; h++) {
      this.healthPickups[h].collected = false;
      this.healthPickups[h].cooldownTicks = 0;
    }

    for (let a = 0; a < this.ammoPickups.length; a++) {
      this.ammoPickups[a].collected = false;
      this.ammoPickups[a].cooldownTicks = 0;
    }

    this.enemies.resetSector(this.currentSector);

    const spawn = this.getSectorSpawn(this.currentSector);
    for (let g = 0; g < this.ghosts.length; g++) {
      if (this.ghosts[g].isActive && this.ghosts[g].recording) {
        if (this.ghosts[g].recording!.header.sectorId === this.currentSector) {
          this.ghosts[g].resetToStart(spawn.posX, spawn.posY, spawn.posZ);
        }
      }
    }

    this.spawnPayload.sectorId = this.currentSector;
    this.spawnPayload.yaw = yaw;
    EventBus.emit('PlayerSpawned', this.spawnPayload);
  }

  public getSectorSpawn(sectorId: number): SectorSpawn {
    for (let i = 0; i < this.sectorSpawns.length; i++) {
      if (this.sectorSpawns[i].sectorId === sectorId) {
        return this.sectorSpawns[i];
      }
    }
    return { sectorId: 0, posX: 0, posY: 0.1, posZ: 0, yaw: 0 };
  }
}
