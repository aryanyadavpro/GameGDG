import { Config } from '../core/Config';
import { MathUtil } from '../core/MathUtil';
import { BUTTONS, InputFrame } from '../input/InputSampler';
import { HeroClass, PlayerState, SLASH_STYLE } from './PlayerStates';
import { SpatialGrid } from './Grid';
import { EventBus } from '../core/EventBus';

export class Player {
  public id: number;
  public isGhost: boolean;

  // Position and velocity
  public posX = 0;
  public posY = 1.0;
  public posZ = 0;
  public velX = 0;
  public velY = 0;
  public velZ = 0;

  // Previous state for render interpolation
  public prevPosX = 0;
  public prevPosY = 1.0;
  public prevPosZ = 0;

  public state: PlayerState = PlayerState.Airborne;
  public isGrounded = false;
  public isCrouching = false;
  public currentHeight = 1.8;
  public eyeHeight = 1.6;

  // Timers and budgets
  public coyoteTimer = 0;
  public jumpBufferTimer = 0;
  public slideTimer = 0;
  public wallRunTimer = 0;
  public wallCoyoteTimer = 0;
  public dashTimer = 0;
  public dashCooldownTimer = 0;
  public dashAirCharges = 1;
  public grappleCooldownTimer = 0;
  public slowmoEnergyTicks = 54;
  public slashRecoveryTimer = 0;
  public slashBufferTimer = 0;

  // Combat state (integer tick counters for determinism)
  public heroClass: HeroClass = 'blade';
  public ammo = 8;
  public maxAmmo = 16;
  public shotActiveTicks = 0;
  public shotMuzzleYaw = 0;
  public shotMuzzlePitch = 0;
  public slashActiveTicks = 0;
  public slashFromStartTicks = 0;
  public slashComboIndex = 0;
  public slashStyle: number = SLASH_STYLE.FOREHAND;
  public groundComboStep = 0;
  public comboChainTicks = 0;
  public isBlocking = false;
  public blockHeldTicks = 0;
  public prevButtons = 0;

  // Jump cut flag (variable jump cut applied at most once per jump)
  private jumpCutApplied = false;

  // Wall-run info
  public wallNormalX = 0;
  public wallNormalZ = 0;
  public wallAlongX = 0;
  public wallAlongZ = 0;
  public lastWallId = '';
  public wallColIndex = -1;
  public wallReattachTimer = 0;
  public wallSide: 'left' | 'right' = 'right';

  // Dash info
  public dashDirX = 0;
  public dashDirY = 0;
  public dashDirZ = 0;
  public preDashSpeed = 0;

  // Grapple info
  public grappleAnchorX = 0;
  public grappleAnchorY = 0;
  public grappleAnchorZ = 0;
  public grappleTime = 0;
  public hasGrappleTarget = false;

  // Health & damage grace (150 HP suit health absorbs shots/glancing hits; 0 triggers death)
  public maxHp = 150;
  public hp = 150;
  public hurtInvulnTicks = 0;
  public lastDeathCause = '';

  // Statistics
  public deaths = 0;
  public timeSpent = 0;
  public topSpeed = 0;
  public wallRunTotalTime = 0;
  public grapplesUsed = 0;

  private touchedWallrunIdx = -1;

  // Pre-allocated event payloads (zero hot-loop GC)
  private readonly emptyPayload: Record<string, never> = {};
  private readonly jumpPayload = { isWallJump: false };
  private readonly dashPayload = { duration: 0 };
  private readonly wallRunPayload: { side: 'left' | 'right' } = { side: 'right' };
  private readonly slashPayload = { comboIndex: 0, style: 0 };
  private readonly gunEmptyPayload = { ammo: 0, maxAmmo: 16 };
  private readonly glassPayload = { id: '', posX: 0, posY: 0, posZ: 0 };
  private readonly diedPayload = { cause: '', deathCount: 0 };
  private readonly damagedPayload = { hp: 150, maxHp: 150, cause: '' };

  constructor(id: number = 0, isGhost: boolean = false) {
    this.id = id;
    this.isGhost = isGhost;
    this.reset(0, 1.0, 0);
  }

  public reset(x: number, y: number, z: number): void {
    this.posX = x;
    this.posY = y;
    this.posZ = z;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.prevPosX = x;
    this.prevPosY = y;
    this.prevPosZ = z;

    this.state = PlayerState.Airborne;
    this.isGrounded = false;
    this.isCrouching = false;
    this.currentHeight = Config.standHeight;
    this.eyeHeight = 1.6;

    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.slideTimer = 0;
    this.wallRunTimer = 0;
    this.wallCoyoteTimer = 0;
    this.wallColIndex = -1;
    this.lastWallId = '';
    this.dashTimer = 0;
    this.dashCooldownTimer = 0;
    this.dashAirCharges = Config.dashAirCharges;
    this.grappleCooldownTimer = 0;
    this.grappleTime = 0;
    this.slowmoEnergyTicks = Math.round(Config.slowmoEnergy * Config.tickRate * Config.slowmoScale);
    this.slashRecoveryTimer = 0;
    this.slashBufferTimer = 0;
    this.slashActiveTicks = 0;
    this.slashFromStartTicks = 0;
    this.shotActiveTicks = 0;
    this.ammo = 8;
    this.maxAmmo = 16;
    this.slashComboIndex = 0;
    this.slashStyle = SLASH_STYLE.FOREHAND;
    this.groundComboStep = 0;
    this.comboChainTicks = 0;
    this.isBlocking = false;
    this.blockHeldTicks = 0;
    this.hp = this.maxHp;
    this.hurtInvulnTicks = 0;
    this.prevButtons = 0;
    this.jumpCutApplied = false;
    this.wallReattachTimer = 0;
    this.touchedWallrunIdx = -1;
  }

  public snapshotPrev(): void {
    this.prevPosX = this.posX;
    this.prevPosY = this.posY;
    this.prevPosZ = this.posZ;
  }

  public tick(frame: InputFrame, dt: number, grid: SpatialGrid): void {
    if (this.state === PlayerState.Dead) return;

    // 1. Read Input
    const btns = frame.buttons;
    const yaw = frame.yaw;
    const sinY = MathUtil.sin(yaw);
    const cosY = MathUtil.cos(yaw);

    let wishX = 0;
    let wishZ = 0;

    if (btns & BUTTONS.FWD) {
      wishX -= sinY;
      wishZ -= cosY;
    }
    if (btns & BUTTONS.BACK) {
      wishX += sinY;
      wishZ += cosY;
    }
    if (btns & BUTTONS.LEFT) {
      wishX -= cosY;
      wishZ += sinY;
    }
    if (btns & BUTTONS.RIGHT) {
      wishX += cosY;
      wishZ -= sinY;
    }

    const wishLen = MathUtil.len2D(wishX, wishZ);
    if (wishLen > 0.001) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    // 2. Update Timers
    if (this.coyoteTimer > 0) this.coyoteTimer -= dt;
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= dt;
    if (this.dashCooldownTimer > 0) this.dashCooldownTimer -= dt;
    if (this.grappleCooldownTimer > 0) this.grappleCooldownTimer -= dt;
    if (this.wallReattachTimer > 0) this.wallReattachTimer -= dt;
    if (this.wallCoyoteTimer > 0) this.wallCoyoteTimer -= dt;
    if (this.slashRecoveryTimer > 0) this.slashRecoveryTimer -= dt;
    if (this.slashBufferTimer > 0) this.slashBufferTimer -= dt;
    if (this.hurtInvulnTicks > 0) this.hurtInvulnTicks--;

    if (this.slashActiveTicks > 0) this.slashActiveTicks--;
    if (this.shotActiveTicks > 0) this.shotActiveTicks--;
    if (this.comboChainTicks > 0) this.comboChainTicks--;
    if (this.slashFromStartTicks > 0) {
      this.slashFromStartTicks++;
      if (this.slashFromStartTicks > 15) {
        this.slashFromStartTicks = 0;
      }
    }

    const jumpJustPressed = (btns & BUTTONS.JUMP) !== 0 && (this.prevButtons & BUTTONS.JUMP) === 0;
    if (jumpJustPressed || ((btns & BUTTONS.JUMP) !== 0 && this.isGrounded)) {
      this.jumpBufferTimer = Config.jumpBuffer;
    }

    // Weapon Attack initiation (RMB edge triggered + 100ms buffer)
    const slashJustPressed = (btns & BUTTONS.SLASH) !== 0 && (this.prevButtons & BUTTONS.SLASH) === 0;
    if (slashJustPressed) {
      this.slashBufferTimer = 0.10;
    }
    if (this.slashBufferTimer > 0 && this.slashRecoveryTimer <= 0) {
      this.slashBufferTimer = 0;

      if (this.heroClass === 'gunner') {
        const isMeleeBash = (btns & BUTTONS.DEFLECT) !== 0;
        if (isMeleeBash) {
          this.slashActiveTicks = 5;
          this.slashFromStartTicks = 1;
          this.slashStyle = SLASH_STYLE.THRUST;
          this.slashComboIndex = 0;
          this.groundComboStep = 0;
          this.comboChainTicks = 0;
          this.slashRecoveryTimer = Config.slashRecovery;
          if (this.isGrounded) {
            const fwdX = -MathUtil.sin(frame.yaw);
            const fwdZ = -MathUtil.cos(frame.yaw);
            this.velX += fwdX * 2.4;
            this.velZ += fwdZ * 2.4;
          }
          this.isBlocking = false;
          this.blockHeldTicks = 0;
          if (!this.isGhost) {
            this.slashPayload.comboIndex = this.slashComboIndex;
            this.slashPayload.style = this.slashStyle;
            EventBus.emit('SlashFired', this.slashPayload);
          }
        } else if (this.ammo > 0) {
          this.ammo--;
          this.shotActiveTicks = 1;
          this.shotMuzzleYaw = frame.yaw;
          this.shotMuzzlePitch = frame.pitch;
          this.slashRecoveryTimer = Config.gunRecovery;
          this.isBlocking = false;
          this.blockHeldTicks = 0;
        } else {
          this.slashRecoveryTimer = 0.20;
          this.isBlocking = false;
          this.blockHeldTicks = 0;
          if (!this.isGhost) {
            this.gunEmptyPayload.ammo = 0;
            this.gunEmptyPayload.maxAmmo = this.maxAmmo;
            EventBus.emit('GunEmpty', this.gunEmptyPayload);
          }
        }
      } else {
        this.slashActiveTicks = 6;
        this.slashFromStartTicks = 1;

        const isCounterThrust = (btns & BUTTONS.DEFLECT) !== 0;
        if (this.state === PlayerState.Dash || this.state === PlayerState.Grapple || isCounterThrust) {
          this.slashStyle = SLASH_STYLE.THRUST;
          this.groundComboStep = 0;
          this.comboChainTicks = 0;
          this.slashRecoveryTimer = Config.slashRecovery;
          if (isCounterThrust && this.isGrounded) {
            const fwdX = -MathUtil.sin(frame.yaw);
            const fwdZ = -MathUtil.cos(frame.yaw);
            this.velX += fwdX * 3.2;
            this.velZ += fwdZ * 3.2;
          }
        } else if (this.state === PlayerState.Airborne && this.velY < -2.2) {
          this.slashStyle = SLASH_STYLE.PLUNGE;
          this.groundComboStep = 0;
          this.comboChainTicks = 0;
          this.slashRecoveryTimer = Config.slashRecovery;
        } else if (this.state === PlayerState.Slide || this.state === PlayerState.WallRun) {
          this.slashStyle = SLASH_STYLE.UPPERCUT;
          this.groundComboStep = 0;
          this.comboChainTicks = 0;
          this.slashRecoveryTimer = Config.slashRecovery;
        } else {
          const step = this.comboChainTicks > 0 ? this.groundComboStep : 0;
          if (step === 0) {
            this.slashStyle = SLASH_STYLE.FOREHAND;
            this.groundComboStep = 1;
            this.comboChainTicks = 38;
            this.slashRecoveryTimer = Config.slashRecovery;
          } else if (step === 1) {
            this.slashStyle = SLASH_STYLE.BACKHAND;
            this.groundComboStep = 2;
            this.comboChainTicks = 38;
            this.slashRecoveryTimer = 0.25;
          } else {
            this.slashStyle = SLASH_STYLE.SPIN_FINISHER;
            this.groundComboStep = 0;
            this.comboChainTicks = 0;
            this.slashRecoveryTimer = 0.38;
          }
        }

        this.slashComboIndex = (this.slashStyle === SLASH_STYLE.BACKHAND || this.slashStyle === SLASH_STYLE.UPPERCUT) ? 1 : 0;
        this.isBlocking = false;
        this.blockHeldTicks = 0;
        if (!this.isGhost) {
          this.slashPayload.comboIndex = this.slashComboIndex;
          this.slashPayload.style = this.slashStyle;
          EventBus.emit('SlashFired', this.slashPayload);
        }
      }
    }

    // Katana Block / Parry (LMB held, paused during active attack swing)
    if ((btns & BUTTONS.DEFLECT) !== 0 && this.slashActiveTicks === 0) {
      this.isBlocking = true;
      this.blockHeldTicks++;
    } else {
      this.isBlocking = false;
      this.blockHeldTicks = 0;
    }

    // Slow-mo energy management (integer tick budget)
    if (btns & BUTTONS.SLOWMO) {
      if (this.slowmoEnergyTicks > 0) {
        this.slowmoEnergyTicks--;
      }
    } else {
      const maxEnergy = Math.round(Config.slowmoEnergy * Config.tickRate * Config.slowmoScale);
      if (this.slowmoEnergyTicks < maxEnergy) {
        if ((frame.tick & 1) === 0) {
          this.slowmoEnergyTicks++;
        }
      }
    }

    // 3. State Transitions & Actions
    const currentSpeed2D = MathUtil.len2D(this.velX, this.velZ);
    if (currentSpeed2D > this.topSpeed) this.topSpeed = currentSpeed2D;

    // Check DASH completion from previous tick
    if (this.state === PlayerState.Dash && this.dashTimer <= 0) {
      const exitSpeed = Math.max(this.preDashSpeed, Config.runSpeed) * Config.dashExitSpeed;
      this.velX = this.dashDirX * exitSpeed;
      this.velY = this.dashDirY * exitSpeed * 0.5;
      this.velZ = this.dashDirZ * exitSpeed;
      this.state = this.isGrounded ? PlayerState.Grounded : PlayerState.Airborne;
      if (!this.isGhost) EventBus.emit('DashEnded', this.emptyPayload);
    }

    // DASH initiation
    if ((btns & BUTTONS.DASH) && this.dashCooldownTimer <= 0 && this.state !== PlayerState.Dash) {
      const canDash = this.isGrounded || this.dashAirCharges > 0;
      if (canDash) {
        this.state = PlayerState.Dash;
        this.grappleTime = 0;
        this.dashTimer = Config.dashTime;
        this.dashCooldownTimer = Config.dashCooldown;
        this.preDashSpeed = currentSpeed2D;

        // Only expand to standing collider height if headroom is clear and not holding crouch
        if (!(btns & BUTTONS.SLIDE) && this.hasHeadroomToStand(grid)) {
          this.isCrouching = false;
          this.currentHeight = Config.standHeight;
          this.eyeHeight = 1.6;
        } else {
          this.isCrouching = true;
          this.currentHeight = Config.slideHeight;
          this.eyeHeight = 0.8;
        }

        if (!this.isGrounded) {
          this.dashAirCharges--;
        }

        if (wishLen > 0.1) {
          this.dashDirX = wishX;
          this.dashDirY = 0;
          this.dashDirZ = wishZ;
        } else {
          this.dashDirX = -sinY;
          this.dashDirY = this.isGrounded ? 0 : MathUtil.sin(frame.pitch);
          this.dashDirZ = -cosY;
        }

        const dirLen = MathUtil.len3D(this.dashDirX, this.dashDirY, this.dashDirZ);
        if (dirLen > 0.001) {
          this.dashDirX /= dirLen;
          this.dashDirY /= dirLen;
          this.dashDirZ /= dirLen;
        }

        if (!this.isGhost) {
          this.dashPayload.duration = Config.dashTime;
          EventBus.emit('DashStarted', this.dashPayload);
        }
      }
    }

    // DASH active state
    if (this.state === PlayerState.Dash) {
      const dashSpeed = Config.dashDistance / Config.dashTime;
      this.velX = this.dashDirX * dashSpeed;
      this.velY = this.dashDirY * dashSpeed;
      this.velZ = this.dashDirZ * dashSpeed;
      this.dashTimer -= dt;

      if (this.dashTimer <= 0.0001) {
        this.dashTimer = 0;
      }
    } else if (this.state === PlayerState.Grapple) {
      // GRAPPLE active state: crisp controlled zip toward anchor without catapulting out of bounds
      this.grappleTime += dt;
      const dx = this.grappleAnchorX - this.posX;
      const dy = this.grappleAnchorY - (this.posY + this.eyeHeight);
      const dz = this.grappleAnchorZ - this.posZ;
      const dist = MathUtil.len3D(dx, dy, dz);
      const jumpCancel = (btns & BUTTONS.JUMP) !== 0;
      const holdReleased = this.grappleTime >= 0.14 && !(btns & BUTTONS.GRAPPLE);
      const passedAnchor =
        this.grappleTime > 0.18 &&
        dist < 4.5 &&
        dx * this.velX + dy * this.velY + dz * this.velZ < 0;

      if (dist < 2.2 || holdReleased || jumpCancel || passedAnchor || this.grappleTime >= 1.6) {
        this.state = PlayerState.Airborne;
        const horizSpeed = MathUtil.len2D(this.velX, this.velZ);
        if (horizSpeed > 0.5) {
          const targetHoriz = MathUtil.clamp(horizSpeed, 16.5, 18.0);
          const hScale = targetHoriz / horizSpeed;
          this.velX *= hScale;
          this.velZ *= hScale;
        }
        this.velY = jumpCancel
          ? MathUtil.clamp(this.velY, 7.0, 9.2)
          : MathUtil.clamp(this.velY, 6.8, 8.2);
        this.grappleTime = 0;
        this.grappleCooldownTimer = Config.grappleCooldown;
        this.jumpBufferTimer = 0;
        this.jumpCutApplied = false;
        if (!this.isGhost) EventBus.emit('GrappleReleased', this.emptyPayload);
      } else {
        const pullDirX = dx / dist;
        const pullDirY = dy / dist;
        const pullDirZ = dz / dist;
        const arrivalScale = dist < 5.0 ? MathUtil.clamp(0.62 + ((dist - 2.0) / 3.0) * 0.38, 0.62, 1.0) : 1.0;
        const pullSpeed = Config.grapplePull * arrivalScale;
        const desiredX = pullDirX * pullSpeed;
        const desiredY = pullDirY * pullSpeed;
        const desiredZ = pullDirZ * pullSpeed;

        this.velX = MathUtil.approach(this.velX, desiredX, 80 * dt);
        this.velY = MathUtil.approach(this.velY, desiredY, 80 * dt);
        this.velZ = MathUtil.approach(this.velZ, desiredZ, 80 * dt);
      }
    } else if (this.state === PlayerState.WallRun) {
      // WALL-RUN active state
      this.wallRunTimer += dt;
      this.wallRunTotalTime += dt;
      this.dashAirCharges = Config.dashAirCharges;
      this.isCrouching = false;
      this.currentHeight = Config.standHeight;
      this.eyeHeight = 1.6;

      const col = this.wallColIndex >= 0 && this.wallColIndex < grid.count ? grid.getCollider(this.wallColIndex) : null;
      const radius = Config.capsuleRadius;

      let wallEnded = false;
      if (!col || col.surface !== 'wallrun') {
        wallEnded = true;
      } else {
        if (this.wallNormalX !== 0) {
          if (this.posZ < col.minZ - 0.35 || this.posZ > col.maxZ + 0.35 ||
              this.posY + this.currentHeight < col.minY - 0.2 || this.posY > col.maxY + 0.5) {
            wallEnded = true;
          }
        } else {
          if (this.posX < col.minX - 0.35 || this.posX > col.maxX + 0.35 ||
              this.posY + this.currentHeight < col.minY - 0.2 || this.posY > col.maxY + 0.5) {
            wallEnded = true;
          }
        }
      }

      if (wallEnded && ((btns & BUTTONS.FWD) || wishLen > 0.1) && this.wallRunTimer < Config.wallRunMax) {
        if (this.tryAttachWallRun(frame, grid, false)) {
          wallEnded = false;
        }
      }

      if (this.jumpBufferTimer > 0) {
        this.executeWallJump();
      } else if (this.wallRunTimer >= Config.wallRunMax || (!(btns & BUTTONS.FWD) && wishLen < 0.1) || (btns & BUTTONS.SLIDE) || wallEnded) {
        this.state = PlayerState.Airborne;
        this.wallReattachTimer = 0.18;
        this.wallCoyoteTimer = 0.14;
        if (!this.isGhost) EventBus.emit('WallRunEnded', this.emptyPayload);
      } else {
        const holdSpeed = Math.max(currentSpeed2D, Config.wallRunSpeed);
        this.velX = this.wallAlongX * holdSpeed;
        this.velZ = this.wallAlongZ * holdSpeed;
        this.velY -= Config.gravity * Config.wallRunGravityScale * dt;
        if (this.velY < -1.0) this.velY = -1.0;

        if (col) {
          if (this.wallNormalX !== 0) {
            this.posX = (this.wallNormalX > 0 ? col.maxX : col.minX) + this.wallNormalX * (radius + 0.02);
          }
          if (this.wallNormalZ !== 0) {
            this.posZ = (this.wallNormalZ > 0 ? col.maxZ : col.minZ) + this.wallNormalZ * (radius + 0.02);
          }
        }
      }
    } else if (this.state === PlayerState.Slide) {
      // SLIDE active state (apply gravity cleanly if sliding off a ledge!)
      this.slideTimer += dt;
      this.isCrouching = true;
      this.currentHeight = Config.slideHeight;
      this.eyeHeight = 0.8;

      if (!this.isGrounded) {
        this.velY -= Config.gravity * dt;
      }

      this.velX *= Math.max(0, 1.0 - Config.slideFriction * dt);
      this.velZ *= Math.max(0, 1.0 - Config.slideFriction * dt);

      if (this.jumpBufferTimer > 0 && (this.isGrounded || this.coyoteTimer > 0)) {
        const clearStand = this.hasHeadroomToStand(grid);
        this.jumpBufferTimer = 0;
        this.coyoteTimer = 0;
        this.jumpCutApplied = false;
        this.state = PlayerState.Airborne;
        this.velY = Math.sqrt(2 * Config.gravity * Config.jumpHeight) * (clearStand ? 1.1 : 0.75);
        if (clearStand && !(btns & BUTTONS.SLIDE)) {
          this.isCrouching = false;
          this.currentHeight = Config.standHeight;
          this.eyeHeight = 1.6;
        }
        this.isGrounded = false;
        if (!this.isGhost) {
          EventBus.emit('SlideEnded', this.emptyPayload);
          this.jumpPayload.isWallJump = false;
          EventBus.emit('JumpStarted', this.jumpPayload);
        }
      } else if (!this.isGrounded && this.coyoteTimer <= 0) {
        // Slid off a ledge cleanly into Airborne (stay crouched if C held or ceiling low)
        this.state = PlayerState.Airborne;
        if (!(btns & BUTTONS.SLIDE) && this.hasHeadroomToStand(grid)) {
          this.isCrouching = false;
          this.currentHeight = Config.standHeight;
          this.eyeHeight = 1.6;
        }
        if (!this.isGhost) EventBus.emit('SlideEnded', this.emptyPayload);
      } else if (this.slideTimer >= Config.slideMax || currentSpeed2D < 4.0 || !(btns & BUTTONS.SLIDE)) {
        if (!(btns & BUTTONS.SLIDE) && this.hasHeadroomToStand(grid)) {
          this.isCrouching = false;
          this.currentHeight = Config.standHeight;
          this.eyeHeight = 1.6;
          this.state = this.isGrounded ? PlayerState.Grounded : PlayerState.Airborne;
          if (!this.isGhost) EventBus.emit('SlideEnded', this.emptyPayload);
        } else {
          // Transition seamlessly to grounded crouch walk (under ceiling or C held)
          this.state = PlayerState.Grounded;
          this.isCrouching = true;
          this.currentHeight = Config.slideHeight;
          this.eyeHeight = 0.8;
          if (!this.isGhost) EventBus.emit('SlideEnded', this.emptyPayload);
        }
      }
    } else {
      // Grounded or Airborne movement

      // Check SLIDE vs CROUCH start on ground
      if ((btns & BUTTONS.SLIDE) && this.isGrounded && !this.isCrouching && currentSpeed2D >= Config.slideMinSpeed) {
        this.state = PlayerState.Slide;
        this.slideTimer = 0;
        this.isCrouching = true;
        this.currentHeight = Config.slideHeight;
        this.eyeHeight = 0.8;
        const boost = Math.min(currentSpeed2D * Config.slideBoost, Config.sprintMax * 1.2);
        if (currentSpeed2D > 0.001) {
          this.velX = (this.velX / currentSpeed2D) * boost;
          this.velZ = (this.velZ / currentSpeed2D) * boost;
        }
        if (!this.isGhost) EventBus.emit('SlideStarted', this.emptyPayload);
      } else if (this.isGrounded) {
        this.state = PlayerState.Grounded;
        this.coyoteTimer = Config.coyoteTime;
        this.dashAirCharges = Config.dashAirCharges;
        this.wallCoyoteTimer = 0;

        // Crouch state management while grounded (works at any speed!)
        if ((btns & BUTTONS.SLIDE) || !this.hasHeadroomToStand(grid)) {
          this.isCrouching = true;
          this.currentHeight = Config.slideHeight;
          this.eyeHeight = 0.8;
        } else {
          this.isCrouching = false;
          this.currentHeight = Config.standHeight;
          this.eyeHeight = 1.6;
        }

        const moveMaxSpeed = this.isCrouching ? 5.5 : Config.runSpeed;
        if (wishLen > 0.01) {
          const targetVelX = wishX * moveMaxSpeed;
          const targetVelZ = wishZ * moveMaxSpeed;
          this.velX = MathUtil.approach(this.velX, targetVelX, Config.groundAccel * dt);
          this.velZ = MathUtil.approach(this.velZ, targetVelZ, Config.groundAccel * dt);
        } else {
          this.velX *= Math.max(0, 1.0 - Config.groundFriction * dt);
          this.velZ *= Math.max(0, 1.0 - Config.groundFriction * dt);
        }

        if (currentSpeed2D > Config.sprintMax) {
          this.velX *= 1.0 - 3.0 * dt;
          this.velZ *= 1.0 - 3.0 * dt;
        }

        if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
          const clearStand = this.hasHeadroomToStand(grid);
          this.jumpBufferTimer = 0;
          this.coyoteTimer = 0;
          this.jumpCutApplied = false;
          this.state = PlayerState.Airborne;
          this.velY = Math.sqrt(2 * Config.gravity * Config.jumpHeight) - 0.5 * Config.gravity * dt;
          if (!clearStand) {
            this.velY *= 0.6;
            this.isCrouching = true;
            this.currentHeight = Config.slideHeight;
            this.eyeHeight = 0.8;
          }
          this.isGrounded = false;
          if (!this.isGhost) {
            this.jumpPayload.isWallJump = false;
            EventBus.emit('JumpStarted', this.jumpPayload);
          }
        }
      } else {
        // Airborne state
        this.state = PlayerState.Airborne;

        // Air crouch: keep capsule tucked if C held or ceiling is low
        if ((btns & BUTTONS.SLIDE) || !this.hasHeadroomToStand(grid)) {
          this.isCrouching = true;
          this.currentHeight = Config.slideHeight;
          this.eyeHeight = 0.8;
        } else {
          this.isCrouching = false;
          this.currentHeight = Config.standHeight;
          this.eyeHeight = 1.6;
        }

        if (wishLen > 0.01) {
          const a = Config.airAccel * dt;
          const curAlongWish = this.velX * wishX + this.velZ * wishZ;
          const add = MathUtil.clamp(Config.runSpeed - curAlongWish, 0, a);
          this.velX += wishX * add;
          this.velZ += wishZ * add;
        }

        this.velY -= Config.gravity * dt;

        // Variable jump height cut applied AT MOST ONCE per jump release while ascending
        if (!(btns & BUTTONS.JUMP) && this.velY > 0 && !this.jumpCutApplied) {
          this.velY *= 0.68;
          this.jumpCutApplied = true;
        }

        if (this.jumpBufferTimer > 0) {
          if (this.coyoteTimer > 0) {
            this.jumpBufferTimer = 0;
            this.coyoteTimer = 0;
            this.jumpCutApplied = false;
            this.velY = Math.sqrt(2 * Config.gravity * Config.jumpHeight) - 0.5 * Config.gravity * dt;
            if (!this.isGhost) {
              this.jumpPayload.isWallJump = false;
              EventBus.emit('JumpStarted', this.jumpPayload);
            }
          } else if (this.wallCoyoteTimer > 0) {
            this.executeWallJump();
          }
        }

        if (((btns & BUTTONS.FWD) || wishLen > 0.1) && currentSpeed2D >= Config.wallRunMinSpeed) {
          this.tryAttachWallRun(frame, grid, true);
        }
      }
    }

    // 4. Hard Speed Cap
    if (this.state !== PlayerState.Dash) {
      const totalSpeed = MathUtil.len3D(this.velX, this.velY, this.velZ);
      if (totalSpeed > Config.speedCap) {
        const scale = Config.speedCap / totalSpeed;
        this.velX *= scale;
        this.velY *= scale;
        this.velZ *= scale;
      }
    }

    // 5. Move & Collide (Axis-separated sweep with floor-seam safety, ledge mantle, & glass break)
    this.touchedWallrunIdx = -1;
    this.moveAndCollide(dt, btns, grid);

    if (this.state === PlayerState.Airborne && !this.isGrounded && this.touchedWallrunIdx >= 0 && ((btns & BUTTONS.FWD) || wishLen > 0.1)) {
      this.tryAttachWallRun(frame, grid, true);
    }

    // 6. Ground Probe
    this.checkGrounded(grid);

    this.prevButtons = btns;
    this.timeSpent += dt;
  }

  private executeWallJump(): void {
    this.jumpBufferTimer = 0;
    this.coyoteTimer = 0;
    this.wallCoyoteTimer = 0;
    this.jumpCutApplied = false;
    this.isCrouching = false;
    this.currentHeight = Config.standHeight;
    this.eyeHeight = 1.6;
    this.state = PlayerState.Airborne;
    const a = MathUtil.degToRad(Config.wallJumpAngle);
    const sinA = MathUtil.sin(a);
    const cosA = MathUtil.cos(a);

    this.velX = (this.wallNormalX * sinA + this.wallAlongX * cosA) * Config.wallJumpSpeed;
    this.velZ = (this.wallNormalZ * sinA + this.wallAlongZ * cosA) * Config.wallJumpSpeed;
    this.velY = Math.sqrt(2 * Config.gravity * Config.jumpHeight) * 0.95;
    this.wallReattachTimer = Config.wallRunReattachLock;
    this.dashAirCharges = Config.dashAirCharges;

    if (!this.isGhost) {
      EventBus.emit('WallRunEnded', this.emptyPayload);
      this.jumpPayload.isWallJump = true;
      EventBus.emit('JumpStarted', this.jumpPayload);
    }
  }

  private hasHeadroomToStand(grid: SpatialGrid): boolean {
    const r = Config.capsuleRadius * 0.9;
    grid.query(this.posX - r, this.posY + Config.slideHeight, this.posZ - r,
               this.posX + r, this.posY + Config.standHeight, this.posZ + r);
    for (let i = 0; i < grid.queryCount; i++) {
      const col = grid.getCollider(grid.queryResults[i]);
      if (col.isTrigger) continue;
      if (this.posX + r > col.minX && this.posX - r < col.maxX &&
          this.posZ + r > col.minZ && this.posZ - r < col.maxZ &&
          this.posY + Config.standHeight > col.minY && this.posY + Config.slideHeight < col.maxY) {
        return false;
      }
    }
    return true;
  }

  private tryAttachWallRun(frame: InputFrame, grid: SpatialGrid, resetTimer: boolean): boolean {
    const probeDist = Config.capsuleRadius + 0.72;
    const radius = Config.capsuleRadius;

    grid.query(this.posX - probeDist, this.posY, this.posZ - probeDist,
               this.posX + probeDist, this.posY + this.currentHeight, this.posZ + probeDist);

    let bestIdx = -1;
    let bestNormX = 0;
    let bestNormZ = 0;
    let bestDist = 999;

    for (let i = 0; i < grid.queryCount; i++) {
      const idx = grid.queryResults[i];
      const col = grid.getCollider(idx);
      if (col.isTrigger || col.surface !== 'wallrun') continue;
      if (this.wallReattachTimer > 0 && col.id === this.lastWallId) continue;
      if (!resetTimer && col.id === this.lastWallId) continue;

      if (this.posY + this.currentHeight <= col.minY || this.posY >= col.maxY) continue;

      const toMinX = this.posX - col.minX;
      const toMaxX = this.posX - col.maxX;
      const toMinZ = this.posZ - col.minZ;
      const toMaxZ = this.posZ - col.maxZ;

      let normX = 0;
      let normZ = 0;
      let minDist = 999;

      if (toMaxX >= -radius && this.posZ >= col.minZ - 0.25 && this.posZ <= col.maxZ + 0.25) {
        const d = Math.abs(toMaxX);
        if (d < minDist) { minDist = d; normX = 1; normZ = 0; }
      }
      if (toMinX <= radius && this.posZ >= col.minZ - 0.25 && this.posZ <= col.maxZ + 0.25) {
        const d = Math.abs(toMinX);
        if (d < minDist) { minDist = d; normX = -1; normZ = 0; }
      }
      if (toMaxZ >= -radius && this.posX >= col.minX - 0.25 && this.posX <= col.maxX + 0.25) {
        const d = Math.abs(toMaxZ);
        if (d < minDist) { minDist = d; normX = 0; normZ = 1; }
      }
      if (toMinZ <= radius && this.posX >= col.minX - 0.25 && this.posX <= col.maxX + 0.25) {
        const d = Math.abs(toMinZ);
        if (d < minDist) { minDist = d; normX = 0; normZ = -1; }
      }

      if (minDist <= probeDist && (normX !== 0 || normZ !== 0) && minDist < bestDist) {
        bestDist = minDist;
        bestIdx = idx;
        bestNormX = normX;
        bestNormZ = normZ;
      }
    }

    if (bestIdx < 0) return false;

    const col = grid.getCollider(bestIdx);
    let alongX = -bestNormZ;
    let alongZ = bestNormX;

    const sinY = MathUtil.sin(frame.yaw);
    const cosY = MathUtil.cos(frame.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;

    const currentSpeed = MathUtil.len2D(this.velX, this.velZ);
    const moveX = currentSpeed > 0.5 ? this.velX : fwdX;
    const moveZ = currentSpeed > 0.5 ? this.velZ : fwdZ;
    const dot = moveX * alongX + moveZ * alongZ;
    if (dot < 0) {
      alongX = -alongX;
      alongZ = -alongZ;
    }

    const cross = fwdX * bestNormZ - fwdZ * bestNormX;
    this.wallSide = cross > 0 ? 'right' : 'left';

    this.state = PlayerState.WallRun;
    if (resetTimer) {
      this.wallRunTimer = 0;
    }
    this.wallCoyoteTimer = 0;
    this.isCrouching = false;
    this.currentHeight = Config.standHeight;
    this.eyeHeight = 1.6;
    this.lastWallId = col.id;
    this.wallColIndex = bestIdx;
    this.wallNormalX = bestNormX;
    this.wallNormalZ = bestNormZ;
    this.wallAlongX = alongX;
    this.wallAlongZ = alongZ;
    this.dashAirCharges = Config.dashAirCharges;

    if (bestNormX !== 0) {
      this.posX = (bestNormX > 0 ? col.maxX : col.minX) + bestNormX * (radius + 0.02);
    }
    if (bestNormZ !== 0) {
      this.posZ = (bestNormZ > 0 ? col.maxZ : col.minZ) + bestNormZ * (radius + 0.02);
    }

    const holdSpeed = Math.max(currentSpeed, Config.wallRunSpeed);
    this.velX = this.wallAlongX * holdSpeed;
    this.velZ = this.wallAlongZ * holdSpeed;
    if (resetTimer) {
      this.velY = Math.max(this.velY * 0.25, 1.4);
    }

    if (!this.isGhost) {
      this.wallRunPayload.side = this.wallSide;
      EventBus.emit('WallRunStarted', this.wallRunPayload);
    }
    return true;
  }

  private tryLedgeStepUp(targetTopY: number, grid: SpatialGrid): boolean {
    const r = Config.capsuleRadius;
    const h = this.currentHeight;
    const newY = targetTopY + 0.005;
    grid.query(this.posX - r, newY, this.posZ - r,
               this.posX + r, newY + h, this.posZ + r);
    for (let i = 0; i < grid.queryCount; i++) {
      const col = grid.getCollider(grid.queryResults[i]);
      if (col.isTrigger || col.isKill) continue;
      if (this.posX + r > col.minX && this.posX - r < col.maxX &&
          newY + h > col.minY && newY < col.maxY &&
          this.posZ + r > col.minZ && this.posZ - r < col.maxZ) {
        return false;
      }
    }
    this.posY = targetTopY;
    if (this.velY < 0) this.velY = 0;
    return true;
  }

  private tryBreakGlass(col: { id: string; minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number; surface: string; isTrigger?: boolean }): boolean {
    if (col.surface === 'glass' && (this.state === PlayerState.Dash || this.slashActiveTicks > 0)) {
      col.isTrigger = true;
      if (!this.isGhost) {
        this.glassPayload.id = col.id;
        this.glassPayload.posX = (col.minX + col.maxX) * 0.5;
        this.glassPayload.posY = (col.minY + col.maxY) * 0.5;
        this.glassPayload.posZ = (col.minZ + col.maxZ) * 0.5;
        EventBus.emit('GlassBroken', this.glassPayload);
      }
      return true;
    }
    return false;
  }

  private moveAndCollide(dt: number, btns: number, grid: SpatialGrid): void {
    const totalDist = MathUtil.len3D(this.velX, this.velY, this.velZ) * dt;
    const substeps = Math.max(1, Math.ceil(totalDist / 0.3));
    const subDt = dt / substeps;
    const radius = Config.capsuleRadius;
    const height = this.currentHeight;
    const skin = 0.01;
    const maxStep = this.isGrounded ? Config.stepHeight : 0.55;
    // Allow smooth chest-height ledge mantling when pressing forward/jump while airborne
    const mantleReach = !this.isGrounded && !this.isCrouching && (btns & (BUTTONS.FWD | BUTTONS.JUMP)) !== 0 ? 0.88 : maxStep;

    for (let s = 0; s < substeps; s++) {
      // 1. Move X
      this.posX += this.velX * subDt;
      grid.query(this.posX - radius, this.posY, this.posZ - radius,
                 this.posX + radius, this.posY + height, this.posZ + radius);

      for (let i = 0; i < grid.queryCount; i++) {
        const colIdx = grid.queryResults[i];
        const col = grid.getCollider(colIdx);
        if (col.isTrigger) continue;
        if (this.state === PlayerState.WallRun && col.id === this.lastWallId) continue;

        if (col.isKill) {
          this.die(col.id.startsWith('laser_') ? 'LASER — CROUCH [C] UNDER' : col.id.startsWith('tlaser_') ? 'TIMED LASER GATE' : col.id === 'kill_void' ? 'VOID' : 'HAZARD');
          return;
        }

        if (this.posX + radius > col.minX && this.posX - radius < col.maxX &&
            this.posY + height > col.minY && this.posY < col.maxY &&
            this.posZ + radius > col.minZ && this.posZ - radius < col.maxZ) {
          if (this.tryBreakGlass(col)) continue;

          const stepDelta = col.maxY - this.posY;
          // Smooth coplanar floor seam tolerance (no stopping on flush seams)
          if (stepDelta >= 0 && stepDelta <= 0.025) {
            this.posY = col.maxY;
            continue;
          }
          if ((col.surface === 'floor' || col.surface === 'crumbling') &&
              stepDelta > 0.025 && stepDelta <= mantleReach && this.velY >= -5.5) {
            if (this.tryLedgeStepUp(col.maxY, grid)) {
              if (stepDelta > maxStep) this.isGrounded = true;
              continue;
            }
          }

          if (col.surface === 'wallrun') {
            this.touchedWallrunIdx = colIdx;
          }

          if (this.velX > 0) {
            this.posX = col.minX - radius - skin;
          } else if (this.velX < 0) {
            this.posX = col.maxX + radius + skin;
          }
          this.velX = 0;
        }
      }

      // 2. Move Z
      this.posZ += this.velZ * subDt;
      grid.query(this.posX - radius, this.posY, this.posZ - radius,
                 this.posX + radius, this.posY + height, this.posZ + radius);

      for (let i = 0; i < grid.queryCount; i++) {
        const colIdx = grid.queryResults[i];
        const col = grid.getCollider(colIdx);
        if (col.isTrigger) continue;
        if (this.state === PlayerState.WallRun && col.id === this.lastWallId) continue;

        if (col.isKill) {
          this.die(col.id.startsWith('laser_') ? 'LASER — CROUCH [C] UNDER' : col.id.startsWith('tlaser_') ? 'TIMED LASER GATE' : col.id === 'kill_void' ? 'VOID' : 'HAZARD');
          return;
        }

        if (this.posX + radius > col.minX && this.posX - radius < col.maxX &&
            this.posY + height > col.minY && this.posY < col.maxY &&
            this.posZ + radius > col.minZ && this.posZ - radius < col.maxZ) {
          if (this.tryBreakGlass(col)) continue;

          const stepDelta = col.maxY - this.posY;
          if (stepDelta >= 0 && stepDelta <= 0.025) {
            this.posY = col.maxY;
            continue;
          }
          if ((col.surface === 'floor' || col.surface === 'crumbling') &&
              stepDelta > 0.025 && stepDelta <= mantleReach && this.velY >= -5.5) {
            if (this.tryLedgeStepUp(col.maxY, grid)) {
              if (stepDelta > maxStep) this.isGrounded = true;
              continue;
            }
          }

          if (col.surface === 'wallrun') {
            this.touchedWallrunIdx = colIdx;
          }

          if (this.velZ > 0) {
            this.posZ = col.minZ - radius - skin;
          } else if (this.velZ < 0) {
            this.posZ = col.maxZ + radius + skin;
          }
          this.velZ = 0;
        }
      }

      // 3. Move Y
      this.posY += this.velY * subDt;
      grid.query(this.posX - radius, this.posY, this.posZ - radius,
                 this.posX + radius, this.posY + height, this.posZ + radius);

      for (let i = 0; i < grid.queryCount; i++) {
        const col = grid.getCollider(grid.queryResults[i]);
        if (col.isTrigger) continue;

        if (col.isKill) {
          this.die(col.id.startsWith('laser_') ? 'LASER — CROUCH [C] UNDER' : col.id.startsWith('tlaser_') ? 'TIMED LASER GATE' : col.id === 'kill_void' ? 'VOID' : 'HAZARD');
          return;
        }

        if (this.posX + radius > col.minX && this.posX - radius < col.maxX &&
            this.posY + height > col.minY && this.posY < col.maxY &&
            this.posZ + radius > col.minZ && this.posZ - radius < col.maxZ) {
          if (this.tryBreakGlass(col)) continue;

          if (this.velY > 0) {
            this.posY = col.minY - height - skin;
            this.velY = 0;
          } else if (this.velY < 0) {
            this.posY = col.maxY;
            this.velY = 0;
            this.isGrounded = true;
          }
        }
      }
    }
  }

  private checkGrounded(grid: SpatialGrid): void {
    if (this.state === PlayerState.WallRun || this.velY > 0.5) {
      this.isGrounded = false;
      return;
    }

    const radius = Config.capsuleRadius * 0.8;
    const probeDown = 0.08;

    grid.query(this.posX - radius, this.posY - probeDown, this.posZ - radius,
               this.posX + radius, this.posY + 0.05, this.posZ + radius);

    let groundedThisTick = false;
    for (let i = 0; i < grid.queryCount; i++) {
      const col = grid.getCollider(grid.queryResults[i]);
      if (col.isTrigger || col.isKill) continue;

      if (this.posY - probeDown <= col.maxY && this.posY + 0.1 >= col.maxY &&
          this.posX + radius > col.minX && this.posX - radius < col.maxX &&
          this.posZ + radius > col.minZ && this.posZ - radius < col.maxZ) {
        groundedThisTick = true;
        this.posY = col.maxY;
        break;
      }
    }

    this.isGrounded = groundedThisTick;
  }

  public takeDamage(amount: number, cause: string): boolean {
    if (this.state === PlayerState.Dead || this.hurtInvulnTicks > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) {
      this.die(cause);
      return true;
    }
    this.hurtInvulnTicks = 40; // ~0.67s brief hit grace so burst projectiles don't shred all HP in 1 frame
    if (!this.isGhost) {
      this.damagedPayload.hp = this.hp;
      this.damagedPayload.maxHp = this.maxHp;
      this.damagedPayload.cause = cause;
      EventBus.emit('PlayerDamaged', this.damagedPayload);
    }
    return true;
  }

  public die(cause: string): void {
    if (this.state === PlayerState.Dead) return;
    this.hp = 0;
    this.lastDeathCause = cause;
    this.state = PlayerState.Dead;
    this.deaths++;
    if (!this.isGhost) {
      this.diedPayload.cause = cause;
      this.diedPayload.deathCount = this.deaths;
      EventBus.emit('PlayerDied', this.diedPayload);
    }
  }
}
