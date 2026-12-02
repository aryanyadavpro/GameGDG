import * as THREE from 'three';
import { Player } from '../sim/Player';
import { PlayerState } from '../sim/PlayerStates';
import { MathUtil } from '../core/MathUtil';
import { PointerLook } from '../input/PointerLook';
import { EventBus } from '../core/EventBus';
import { SLASH_STYLE } from '../sim/PlayerStates';

export class FPPCamera {
  public readonly camera: THREE.PerspectiveCamera;
  public baseFov = 95;
  private currentRoll = 0;
  private slashPitchKick = 0;
  private slashRollKick = 0;
  private currentDeathDrop = 0;
  private currentFov = 95;
  private shakeIntensity = 0;
  private shakeTime = 0;
  private hitStopTimer = 0;
  private frozenX = 0;
  private frozenY = 1.6;
  private frozenZ = 0;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(95, window.innerWidth / window.innerHeight, 0.05, 1000);
    this.camera.rotation.order = 'YXZ';
    this.setupEvents();
  }

  private setupEvents(): void {
    EventBus.on('EnemyKilled', (p) => {
      this.hitStopTimer = p.wasParry ? 0.075 : 0.055;
      this.shakeIntensity = Math.max(this.shakeIntensity, p.wasParry ? 0.065 : 0.045);
    });
    EventBus.on('DeflectTriggered', () => {
      this.hitStopTimer = 0.065;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.055);
    });
    EventBus.on('BlockClashed', () => {
      this.hitStopTimer = 0.035;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.045);
    });
    EventBus.on('BossRiposte', () => {
      this.hitStopTimer = 0.085;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.075);
    });
    EventBus.on('BossEntryStarted', () => {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.055);
    });
    EventBus.on('BossEntryImpact', () => {
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.065);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.24);
    });
    EventBus.on('DashStarted', () => {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.025);
    });
    EventBus.on('GunShotFired', (p) => {
      this.shakeIntensity = Math.max(this.shakeIntensity, p.hit ? 0.048 : 0.026);
    });
    EventBus.on('GlassBroken', () => {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.035);
    });
    EventBus.on('SlashFired', (p) => {
      const s = p.style ?? 0;
      if (s === SLASH_STYLE.SPIN_FINISHER) {
        this.slashRollKick = -0.10;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.045);
      } else if (s === SLASH_STYLE.THRUST) {
        this.slashPitchKick = 0.025;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.04);
      } else if (s === SLASH_STYLE.PLUNGE) {
        this.slashPitchKick = -0.075;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.05);
      } else if (s === SLASH_STYLE.UPPERCUT) {
        this.slashPitchKick = 0.068;
        this.slashRollKick = 0.05;
      } else {
        this.slashRollKick = p.comboIndex === 0 ? -0.038 : 0.038;
      }
    });
    EventBus.on('PlayerSpawned', () => {
      this.currentRoll = 0;
      this.slashPitchKick = 0;
      this.slashRollKick = 0;
      this.currentDeathDrop = 0;
      this.shakeIntensity = 0;
      this.hitStopTimer = 0;
    });
  }

  public get isInHitStop(): boolean {
    return this.hitStopTimer > 0;
  }

  public update(player: Player, alpha: number, look: PointerLook, frameDt: number = 0.016): void {
    const dt = Math.min(frameDt, 0.05);

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
    } else {
      this.frozenX = MathUtil.lerp(player.prevPosX, player.posX, alpha);
      this.frozenY = MathUtil.lerp(player.prevPosY, player.posY, alpha) + player.eyeHeight;
      this.frozenZ = MathUtil.lerp(player.prevPosZ, player.posZ, alpha);
    }

    // Micro screen shake (render-only, exponential decay)
    this.shakeTime += dt * 55.0;
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.001) {
      shakeX = Math.sin(this.shakeTime) * this.shakeIntensity;
      shakeY = Math.cos(this.shakeTime * 1.37) * this.shakeIntensity * 0.8;
      this.shakeIntensity *= Math.exp(-16.0 * dt);
    }

    const targetDrop = player.state === PlayerState.Dead ? -0.58 : 0;
    this.currentDeathDrop = MathUtil.lerp(this.currentDeathDrop, targetDrop, 1.0 - Math.exp(-10.0 * dt));

    this.camera.position.set(this.frozenX + shakeX, this.frozenY + this.currentDeathDrop + shakeY, this.frozenZ);

    // Live pointer look orientation + crisp decaying attack pitch/roll recoil
    const kickDecay = Math.exp(-16.0 * dt);
    this.slashPitchKick *= kickDecay;
    this.slashRollKick *= kickDecay;
    this.camera.rotation.y = look.yaw;
    this.camera.rotation.x = look.pitch + this.slashPitchKick;

    // Wall-run camera roll (±7 degrees = ~0.122 rad) or flatline collapse roll on death
    let targetRoll = 0;
    if (player.state === PlayerState.Dead) {
      targetRoll = 0.24;
    } else if (player.state === PlayerState.WallRun) {
      targetRoll = player.wallSide === 'left' ? -0.122 : 0.122;
    }
    const rollLerp = 1.0 - Math.exp(-12.0 * dt);
    this.currentRoll = MathUtil.lerp(this.currentRoll, targetRoll, rollLerp);
    this.camera.rotation.z = this.currentRoll + this.slashRollKick;

    // FOV kick by speed
    const speed = MathUtil.len3D(player.velX, player.velY, player.velZ);
    const targetFov = this.baseFov + Math.min(18, (speed / 40.0) * 18);
    const fovLerp = 1.0 - Math.exp(-8.0 * dt);
    this.currentFov = MathUtil.lerp(this.currentFov, targetFov, fovLerp);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  public onResize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
