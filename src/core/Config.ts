export interface ConfigEntry {
  readonly val: number;
  readonly min: number;
  readonly max: number;
  readonly unit: string;
  readonly desc: string;
}

export interface ConfigData {
  tickRate: number;
  gravity: number;
  runSpeed: number;
  sprintMax: number;
  speedCap: number;
  groundAccel: number;
  groundFriction: number;
  airAccel: number;
  jumpHeight: number;
  coyoteTime: number;
  jumpBuffer: number;
  capsuleRadius: number;
  standHeight: number;
  slideHeight: number;
  stepHeight: number;
  slopeLimit: number;
  slideMax: number;
  slideMinSpeed: number;
  slideFriction: number;
  slideBoost: number;
  wallRunMax: number;
  wallRunGravityScale: number;
  wallRunMinSpeed: number;
  wallRunSpeed: number;
  wallRunStick: number;
  wallJumpAngle: number;
  wallJumpSpeed: number;
  wallRunReattachLock: number;
  dashDistance: number;
  dashTime: number;
  dashCooldown: number;
  dashAirCharges: number;
  dashExitSpeed: number;
  grappleRange: number;
  grapplePull: number;
  grappleReleaseBoost: number;
  grappleCooldown: number;
  slowmoScale: number;
  slowmoEnergy: number;
  slowmoRecharge: number;
  slashReach: number;
  slashArc: number;
  slashRecovery: number;
  deflectWindow: number;
  jumpPadSpeed: number;
  windAccel: number;
  zipSpeed: number;
}

export const CONFIG_DEFAULTS: Readonly<ConfigData> = Object.freeze({
  tickRate: 60,
  gravity: 25,
  runSpeed: 9,
  sprintMax: 14,
  speedCap: 40,
  groundAccel: 70,
  groundFriction: 12,
  airAccel: 18,
  jumpHeight: 2.2,
  coyoteTime: 0.100,
  jumpBuffer: 0.120,
  capsuleRadius: 0.35,
  standHeight: 1.8,
  slideHeight: 1.0,
  stepHeight: 0.4,
  slopeLimit: 50,
  slideMax: 1.2,
  slideMinSpeed: 6,
  slideFriction: 2.5,
  slideBoost: 1.1,
  wallRunMax: 4.0,
  wallRunGravityScale: 0.04,
  wallRunMinSpeed: 4.5,
  wallRunSpeed: 13,
  wallRunStick: 6,
  wallJumpAngle: 45,
  wallJumpSpeed: 12,
  wallRunReattachLock: 0.25,
  dashDistance: 8,
  dashTime: 0.18,
  dashCooldown: 1.5,
  dashAirCharges: 1,
  dashExitSpeed: 0.6,
  grappleRange: 30,
  grapplePull: 35,
  grappleReleaseBoost: 1.15,
  grappleCooldown: 0.3,
  slowmoScale: 0.3,
  slowmoEnergy: 3,
  slowmoRecharge: 0.5,
  slashReach: 2.2,
  slashArc: 100,
  slashRecovery: 0.35,
  deflectWindow: 0.150,
  jumpPadSpeed: 15,
  windAccel: 40,
  zipSpeed: 20
});

export class ConfigManager {
  private static _instance: ConfigManager | null = null;
  public values: ConfigData;
  public isTuned = false;

  private constructor() {
    this.values = { ...CONFIG_DEFAULTS };
  }

  public static get instance(): ConfigManager {
    if (!this._instance) {
      this._instance = new ConfigManager();
    }
    return this._instance;
  }

  public set<K extends keyof ConfigData>(key: K, val: number): void {
    if (this.values[key] !== val) {
      this.values[key] = val;
      this.isTuned = true;
    }
  }

  public reset(): void {
    this.values = { ...CONFIG_DEFAULTS };
    this.isTuned = false;
  }

  public toJSON(): string {
    return JSON.stringify(this.values, null, 2);
  }
}

export const Config = ConfigManager.instance.values;
