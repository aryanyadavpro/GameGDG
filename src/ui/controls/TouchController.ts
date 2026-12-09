import { BUTTONS } from '../../input/InputSampler';
import { PointerLook } from '../../input/PointerLook';
import { World } from '../../sim/World';
import { Config } from '../../core/Config';

export interface TouchControllerHandlers {
  onPause: () => void;
  onToggleFullscreen: () => void;
  onRespawn: () => void;
}

export interface TouchControllerSample {
  heldMask: number;
  pulseMask: number;
}

/**
 * Zero-allocation Multi-Touch Mobile Controller:
 * - Left floating/anchored 360-degree analog virtual stick + Auto-Run toggle pill
 * - Right multi-touch swipe lookpad + drag-to-aim on FIRE/SLASH button
 * - Ergonomic bottom-right parkour/combat button arc with tap-toggle Slide & Slow-Mo
 * - Top quick strip for Pause, Fullscreen, and Checkpoint Respawn
 */
export class TouchController {
  public readonly root: HTMLElement;

  private readonly look: PointerLook;
  private readonly handlers: TouchControllerHandlers;
  private sensitivityScale = 1.0;

  private moveZoneEl!: HTMLElement;
  private lookZoneEl!: HTMLElement;
  private stickBaseEl!: HTMLElement;
  private stickPuckEl!: HTMLElement;

  private attackBtnEl!: HTMLElement;
  private attackTitleEl!: HTMLElement;
  private attackSubEl!: HTMLElement;
  private jumpBtnEl!: HTMLElement;
  private dashBtnEl!: HTMLElement;
  private dashSubEl!: HTMLElement;
  private slideBtnEl!: HTMLElement;
  private slideSubEl!: HTMLElement;
  private blockBtnEl!: HTMLElement;
  private grappleBtnEl!: HTMLElement;
  private slowmoBtnEl!: HTMLElement;
  private slowmoFillEl!: HTMLElement;
  private autoRunBtnEl!: HTMLElement;
  private fsBtnEl!: HTMLElement;

  // Multi-touch pointer tracking (primitive state only)
  private movePointerId: number | null = null;
  private moveOriginX = 0;
  private moveOriginY = 0;
  private stickMoveMask = 0;

  private lookPointerId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;

  private attackPointerId: number | null = null;
  private attackLastX = 0;
  private attackLastY = 0;

  private slidePointerId: number | null = null;
  private slideDownMs = 0;
  private slideLatched = false;

  private slowmoPointerId: number | null = null;
  private slowmoDownMs = 0;
  private slowmoLatched = false;

  private autoRunLatched = false;
  private heldButtonsMask = 0;
  private pendingPulseMask = 0;

  // Dirty-checked HUD cache strings
  private prevVisible = false;
  private prevAttackTitle = '';
  private prevAttackText = '';
  private prevAttackColor = '';
  private prevDashText = '';
  private prevDashOpacity = '';
  private prevGrappleReady = false;
  private prevBlockActive = false;
  private prevSlideLabel = '';
  private prevSlowmoPct = -1;
  private prevAutoRun = false;
  private prevFsActive = false;

  private readonly sampleOut: TouchControllerSample = {
    heldMask: 0,
    pulseMask: 0
  };

  private static readonly STICK_RADIUS = 44;
  private static readonly LOOK_RAD_PER_PX = 0.0048;

  constructor(look: PointerLook, handlers: TouchControllerHandlers) {
    this.look = look;
    this.handlers = handlers;

    this.root = document.createElement('div');
    this.root.id = 'touch-controls-root';
    this.root.style.cssText =
      'position:fixed;inset:0;z-index:58;display:none;pointer-events:none;user-select:none;-webkit-user-select:none;touch-action:none;';

    this.buildDom();
    this.bindEvents();
    document.body.appendChild(this.root);
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <!-- Right & Left Fullscreen Touch Surfaces behind Buttons -->
      <div id="tc-move-zone" style="position:fixed;left:0;top:64px;bottom:0;width:44vw;pointer-events:auto;touch-action:none;"></div>
      <div id="tc-look-zone" style="position:fixed;right:0;top:56px;bottom:0;width:56vw;pointer-events:auto;touch-action:none;"></div>

      <!-- Top Compact Phone Control Strip -->
      <div style="position:fixed;top:calc(8px + var(--safe-top));left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;pointer-events:auto;z-index:4;">
        <button id="tc-pause-btn" type="button" class="chamfer" style="height:30px;padding:0 11px;border:1px solid rgba(0,240,255,0.65);background:rgba(6,14,26,0.82);color:#00F0FF;font-family:var(--font-mono);font-size:11px;font-weight:700;">II PAUSE</button>
        <button id="tc-fs-btn" type="button" class="chamfer" style="height:30px;padding:0 10px;border:1px solid rgba(230,255,0,0.65);background:rgba(14,20,10,0.82);color:#E6FF00;font-family:var(--font-mono);font-size:11px;font-weight:700;">FULL</button>
        <button id="tc-respawn-btn" type="button" class="chamfer" style="height:30px;padding:0 10px;border:1px solid rgba(255,46,136,0.55);background:rgba(20,8,16,0.82);color:#FF8AB4;font-family:var(--font-mono);font-size:11px;font-weight:700;">RESET</button>
      </div>

      <!-- Left Analog Stick Ring -->
      <div id="tc-stick-base" style="position:fixed;left:calc(24px + var(--safe-left));bottom:calc(20px + var(--safe-bottom));width:112px;height:112px;border-radius:50%;border:2px solid rgba(0,240,255,0.48);background:rgba(6,14,26,0.46);pointer-events:none;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;inset:18px;border-radius:50%;border:1px dashed rgba(0,240,255,0.22);"></div>
        <div id="tc-stick-puck" style="width:46px;height:46px;border-radius:50%;border:2px solid #00F0FF;background:rgba(0,240,255,0.34);transform:translate3d(0px,0px,0);will-change:transform;"></div>
      </div>

      <!-- Left Utility Pills (Auto-Run & Slow-Mo) -->
      <div style="position:fixed;left:calc(22px + var(--safe-left));bottom:calc(144px + var(--safe-bottom));display:flex;gap:8px;pointer-events:auto;z-index:3;">
        <button id="tc-autorun-btn" type="button" class="chamfer" style="width:62px;height:34px;border:1px solid rgba(0,240,255,0.45);background:rgba(8,16,28,0.72);color:#9BB0CE;font-family:var(--font-mono);font-size:10px;font-weight:700;">AUTO</button>
        <button id="tc-btn-slowmo" type="button" class="chamfer" style="position:relative;overflow:hidden;width:62px;height:34px;border:1px solid rgba(0,240,255,0.55);background:rgba(8,16,28,0.72);color:#00F0FF;font-family:var(--font-mono);font-size:10px;font-weight:700;">
          <span id="tc-slowmo-fill" style="position:absolute;left:0;bottom:0;top:0;width:100%;background:rgba(0,240,255,0.20);pointer-events:none;"></span>
          <span style="position:relative;">SLOW</span>
        </button>
      </div>

      <!-- Right Ergonomic Parkour & Combat Arc -->
      <div id="tc-action-arc" style="position:fixed;right:calc(16px + var(--safe-right));bottom:calc(16px + var(--safe-bottom));width:176px;height:212px;pointer-events:none;z-index:3;">
        <!-- Primary Attack / Shoot (Corner Anchor + Drag to Aim) -->
        <button id="tc-btn-attack" type="button" class="chamfer" style="position:absolute;right:0;bottom:0;width:68px;height:68px;pointer-events:auto;touch-action:none;border:2px solid #FF2E88;background:rgba(46,10,28,0.78);color:#FFE2EE;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:var(--font-head);">
          <span id="tc-attack-title" style="font-size:12px;font-weight:700;letter-spacing:0.06em;">SLASH</span>
          <span id="tc-attack-sub" style="font-family:var(--font-mono);font-size:9px;color:#FF8DB8;">AIM+HIT</span>
        </button>

        <!-- Jump / Wall-Jump -->
        <button id="tc-btn-jump" type="button" class="chamfer" style="position:absolute;right:2px;bottom:78px;width:58px;height:58px;pointer-events:auto;touch-action:none;border:2px solid #00F0FF;background:rgba(6,24,38,0.76);color:#00F0FF;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:var(--font-head);">
          <span style="font-size:12px;font-weight:700;">JUMP</span>
          <span style="font-family:var(--font-mono);font-size:9px;color:#9EE8FF;">WALL</span>
        </button>

        <!-- Slide / Crouch Toggle -->
        <button id="tc-btn-slide" type="button" class="chamfer" style="position:absolute;right:78px;bottom:2px;width:54px;height:52px;pointer-events:auto;touch-action:none;border:1px solid rgba(0,240,255,0.65);background:rgba(8,18,32,0.76);color:#E8F1FF;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:var(--font-head);">
          <span style="font-size:11px;font-weight:700;">SLIDE</span>
          <span id="tc-slide-sub" style="font-family:var(--font-mono);font-size:9px;color:#8CE8FF;">HOLD/TAP</span>
        </button>

        <!-- Dash -->
        <button id="tc-btn-dash" type="button" class="chamfer" style="position:absolute;right:70px;bottom:64px;width:54px;height:52px;pointer-events:auto;touch-action:none;border:1px solid #00F0FF;background:rgba(6,24,38,0.76);color:#00F0FF;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:var(--font-head);">
          <span style="font-size:11px;font-weight:700;">DASH</span>
          <span id="tc-dash-sub" style="font-family:var(--font-mono);font-size:9px;color:#E8F1FF;">READY</span>
        </button>

        <!-- Block / Parry / Gunner Brace -->
        <button id="tc-btn-block" type="button" class="chamfer" style="position:absolute;right:6px;bottom:146px;width:54px;height:48px;pointer-events:auto;touch-action:none;border:1px solid rgba(0,240,255,0.7);background:rgba(8,20,34,0.76);color:#9EE8FF;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:var(--font-head);">
          <span style="font-size:11px;font-weight:700;">BLOCK</span>
          <span style="font-family:var(--font-mono);font-size:9px;color:#7C8DA8;">PARRY</span>
        </button>

        <!-- Grapple Hook (Lights up when anchor targeted) -->
        <button id="tc-btn-grapple" type="button" class="chamfer" style="position:absolute;right:68px;bottom:128px;width:54px;height:50px;pointer-events:auto;touch-action:none;border:1px solid rgba(230,255,0,0.42);background:rgba(20,24,8,0.68);color:#9EA860;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:var(--font-head);">
          <span style="font-size:11px;font-weight:700;">GRAB</span>
          <span style="font-family:var(--font-mono);font-size:9px;">HOOK</span>
        </button>
      </div>
    `;

    this.moveZoneEl = this.root.querySelector('#tc-move-zone')!;
    this.lookZoneEl = this.root.querySelector('#tc-look-zone')!;
    this.stickBaseEl = this.root.querySelector('#tc-stick-base')!;
    this.stickPuckEl = this.root.querySelector('#tc-stick-puck')!;
    this.attackBtnEl = this.root.querySelector('#tc-btn-attack')!;
    this.attackTitleEl = this.root.querySelector('#tc-attack-title')!;
    this.attackSubEl = this.root.querySelector('#tc-attack-sub')!;
    this.jumpBtnEl = this.root.querySelector('#tc-btn-jump')!;
    this.dashBtnEl = this.root.querySelector('#tc-btn-dash')!;
    this.dashSubEl = this.root.querySelector('#tc-dash-sub')!;
    this.slideBtnEl = this.root.querySelector('#tc-btn-slide')!;
    this.slideSubEl = this.root.querySelector('#tc-slide-sub')!;
    this.blockBtnEl = this.root.querySelector('#tc-btn-block')!;
    this.grappleBtnEl = this.root.querySelector('#tc-btn-grapple')!;
    this.slowmoBtnEl = this.root.querySelector('#tc-btn-slowmo')!;
    this.slowmoFillEl = this.root.querySelector('#tc-slowmo-fill')!;
    this.autoRunBtnEl = this.root.querySelector('#tc-autorun-btn')!;
    this.fsBtnEl = this.root.querySelector('#tc-fs-btn')!;
  }

  private bindEvents(): void {
    // Top Quick Action Strip
    this.root.querySelector('#tc-pause-btn')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.resetAll();
      this.handlers.onPause();
    });
    this.fsBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.handlers.onToggleFullscreen();
    });
    this.root.querySelector('#tc-respawn-btn')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.resetAll();
      this.handlers.onRespawn();
    });

    // Left Virtual Joystick
    this.moveZoneEl.addEventListener('pointerdown', (e) => {
      if (this.movePointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.movePointerId = e.pointerId;
      try {
        this.moveZoneEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors
      }
      // Re-center ring cleanly around touch point while keeping inside bottom-left screen margin
      const cx = Math.max(66, Math.min(window.innerWidth * 0.36, e.clientX));
      const cy = Math.max(window.innerHeight * 0.45, Math.min(window.innerHeight - 72, e.clientY));
      this.moveOriginX = cx;
      this.moveOriginY = cy;
      this.stickBaseEl.style.left = `${(cx - 56).toFixed(0)}px`;
      this.stickBaseEl.style.bottom = `${Math.max(12, window.innerHeight - cy - 56).toFixed(0)}px`;
      this.updateStickFromPoint(e.clientX, e.clientY);
    });

    this.moveZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.movePointerId) return;
      e.preventDefault();
      this.updateStickFromPoint(e.clientX, e.clientY);
    });

    const releaseStick = (e: PointerEvent) => {
      if (e.pointerId !== this.movePointerId) return;
      this.movePointerId = null;
      this.stickMoveMask = 0;
      this.stickPuckEl.style.transform = 'translate3d(0px,0px,0)';
    };
    this.moveZoneEl.addEventListener('pointerup', releaseStick);
    this.moveZoneEl.addEventListener('pointercancel', releaseStick);
    this.moveZoneEl.addEventListener('lostpointercapture', releaseStick);

    // Right Open-Space Touch Lookpad
    this.lookZoneEl.addEventListener('pointerdown', (e) => {
      if (this.lookPointerId !== null) return;
      e.preventDefault();
      this.lookPointerId = e.pointerId;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      try {
        this.lookZoneEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    });

    this.lookZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      e.preventDefault();
      this.applyTouchLookDelta(e.clientX - this.lookLastX, e.clientY - this.lookLastY);
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
    });

    const releaseLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
      }
    };
    this.lookZoneEl.addEventListener('pointerup', releaseLook);
    this.lookZoneEl.addEventListener('pointercancel', releaseLook);
    this.lookZoneEl.addEventListener('lostpointercapture', releaseLook);

    // Primary Attack / Shoot Button (Supports Drag-to-Aim!)
    this.attackBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.attackPointerId = e.pointerId;
      this.attackLastX = e.clientX;
      this.attackLastY = e.clientY;
      this.heldButtonsMask |= BUTTONS.SLASH;
      this.pendingPulseMask |= BUTTONS.SLASH;
      this.attackBtnEl.style.transform = 'scale(0.92)';
      try {
        this.attackBtnEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    });
    this.attackBtnEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.attackPointerId) return;
      this.applyTouchLookDelta(e.clientX - this.attackLastX, e.clientY - this.attackLastY);
      this.attackLastX = e.clientX;
      this.attackLastY = e.clientY;
    });
    const releaseAttack = (e: PointerEvent) => {
      if (e.pointerId !== this.attackPointerId) return;
      this.attackPointerId = null;
      this.heldButtonsMask &= ~BUTTONS.SLASH;
      this.attackBtnEl.style.transform = 'scale(1)';
    };
    this.attackBtnEl.addEventListener('pointerup', releaseAttack);
    this.attackBtnEl.addEventListener('pointercancel', releaseAttack);
    this.attackBtnEl.addEventListener('lostpointercapture', releaseAttack);

    // Hold-based Action Buttons: Jump, Dash, Block, Grapple
    this.bindSimpleButton(this.jumpBtnEl, BUTTONS.JUMP, () => {
      // Jumping cleanly cancels tap-toggled slide latch
      this.slideLatched = false;
    });
    this.bindSimpleButton(this.dashBtnEl, BUTTONS.DASH);
    this.bindSimpleButton(this.blockBtnEl, BUTTONS.DEFLECT);
    this.bindSimpleButton(this.grappleBtnEl, BUTTONS.GRAPPLE);

    // Slide Button: Hold >= 180ms acts as hold, quick tap toggles crouch/slide lock!
    this.slideBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.slidePointerId = e.pointerId;
      this.slideDownMs = performance.now();
      this.heldButtonsMask |= BUTTONS.SLIDE;
      this.pendingPulseMask |= BUTTONS.SLIDE;
      this.slideBtnEl.style.transform = 'scale(0.92)';
      try {
        this.slideBtnEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    });
    const releaseSlide = (e: PointerEvent) => {
      if (e.pointerId !== this.slidePointerId) return;
      this.slidePointerId = null;
      const elapsed = performance.now() - this.slideDownMs;
      if (elapsed < 185) {
        this.slideLatched = !this.slideLatched;
      } else {
        this.slideLatched = false;
      }
      this.heldButtonsMask &= ~BUTTONS.SLIDE;
      this.slideBtnEl.style.transform = 'scale(1)';
    };
    this.slideBtnEl.addEventListener('pointerup', releaseSlide);
    this.slideBtnEl.addEventListener('pointercancel', releaseSlide);
    this.slideBtnEl.addEventListener('lostpointercapture', releaseSlide);

    // Slow-Mo Button: Tap toggles on/off, hold >= 200ms holds while touched!
    this.slowmoBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.slowmoPointerId = e.pointerId;
      this.slowmoDownMs = performance.now();
      this.heldButtonsMask |= BUTTONS.SLOWMO;
      this.slowmoBtnEl.style.transform = 'scale(0.92)';
      try {
        this.slowmoBtnEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    });
    const releaseSlowmo = (e: PointerEvent) => {
      if (e.pointerId !== this.slowmoPointerId) return;
      this.slowmoPointerId = null;
      const elapsed = performance.now() - this.slowmoDownMs;
      if (elapsed < 200) {
        this.slowmoLatched = !this.slowmoLatched;
      } else {
        this.slowmoLatched = false;
      }
      this.heldButtonsMask &= ~BUTTONS.SLOWMO;
      this.slowmoBtnEl.style.transform = 'scale(1)';
    };
    this.slowmoBtnEl.addEventListener('pointerup', releaseSlowmo);
    this.slowmoBtnEl.addEventListener('pointercancel', releaseSlowmo);
    this.slowmoBtnEl.addEventListener('lostpointercapture', releaseSlowmo);

    // Auto-Run Latch Toggle
    this.autoRunBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.autoRunLatched = !this.autoRunLatched;
    });
  }

  private bindSimpleButton(el: HTMLElement, btnMask: number, onDownExtra?: () => void): void {
    let activeId: number | null = null;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      activeId = e.pointerId;
      this.heldButtonsMask |= btnMask;
      this.pendingPulseMask |= btnMask;
      el.style.transform = 'scale(0.92)';
      if (onDownExtra) onDownExtra();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      this.heldButtonsMask &= ~btnMask;
      el.style.transform = 'scale(1)';
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
  }

  private updateStickFromPoint(clientX: number, clientY: number): void {
    const dx = clientX - this.moveOriginX;
    const dy = clientY - this.moveOriginY;
    const dist = Math.hypot(dx, dy);
    const maxR = TouchController.STICK_RADIUS;
    const clampedDist = Math.min(maxR, dist);
    const inv = dist > 0.001 ? clampedDist / dist : 0;
    const px = dx * inv;
    const py = dy * inv;
    this.stickPuckEl.style.transform = `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0)`;

    const dead = 10;
    if (dist < dead) {
      this.stickMoveMask = 0;
      return;
    }

    const nx = dx / dist;
    const ny = dy / dist;
    let mask = 0;
    if (ny < -0.28) mask |= BUTTONS.FWD;
    if (ny > 0.34) mask |= BUTTONS.BACK;
    if (nx < -0.32) mask |= BUTTONS.LEFT;
    if (nx > 0.32) mask |= BUTTONS.RIGHT;

    // Manual backwards pulls out of auto-run cleanly
    if ((mask & BUTTONS.BACK) !== 0) {
      this.autoRunLatched = false;
    }
    this.stickMoveMask = mask;
  }

  private applyTouchLookDelta(dxPx: number, dyPx: number): void {
    const speedPx = Math.hypot(dxPx, dyPx);
    const accel = 1.0 + Math.min(0.65, speedPx * 0.014);
    const scale = TouchController.LOOK_RAD_PER_PX * this.sensitivityScale * accel;
    this.look.applyLookDelta(-dxPx * scale, -dyPx * scale);
  }

  public setVisible(visible: boolean): void {
    if (visible === this.prevVisible) return;
    this.prevVisible = visible;
    this.root.style.display = visible ? 'block' : 'none';
    if (!visible) {
      this.resetAll();
    }
  }

  public resetAll(): void {
    this.movePointerId = null;
    this.lookPointerId = null;
    this.attackPointerId = null;
    this.slidePointerId = null;
    this.slowmoPointerId = null;
    this.stickMoveMask = 0;
    this.heldButtonsMask = 0;
    this.pendingPulseMask = 0;
    this.slideLatched = false;
    this.slowmoLatched = false;
    this.autoRunLatched = false;
    this.stickPuckEl.style.transform = 'translate3d(0px,0px,0)';
  }

  public sample(): TouchControllerSample {
    let held = this.heldButtonsMask | this.stickMoveMask;
    if (this.autoRunLatched && (this.stickMoveMask & BUTTONS.BACK) === 0) {
      held |= BUTTONS.FWD;
    }
    if (this.slideLatched) held |= BUTTONS.SLIDE;
    if (this.slowmoLatched) held |= BUTTONS.SLOWMO;

    this.sampleOut.heldMask = held;
    this.sampleOut.pulseMask = this.pendingPulseMask;
    this.pendingPulseMask = 0;
    return this.sampleOut;
  }

  public updateVisuals(world: World, sensitivityScale: number, isFullscreenActive: boolean): void {
    this.sensitivityScale = sensitivityScale;
    if (!this.prevVisible) return;

    const p = world.player;
    if (p.slowmoEnergyTicks <= 0 && this.slowmoLatched) {
      this.slowmoLatched = false;
    }

    const attackTitle = p.heroClass === 'gunner' ? 'FIRE' : 'SLASH';
    if (attackTitle !== this.prevAttackTitle) {
      this.prevAttackTitle = attackTitle;
      this.attackTitleEl.textContent = attackTitle;
    }

    const attackText = p.heroClass === 'gunner' ? `${p.ammo}/${p.maxAmmo}` : 'KATANA';
    if (attackText !== this.prevAttackText) {
      this.prevAttackText = attackText;
      this.attackSubEl.textContent = attackText;
    }
    const attackColor = p.heroClass === 'gunner' && p.ammo === 0 ? '#FFB822' : '#FF8DB8';
    if (attackColor !== this.prevAttackColor) {
      this.prevAttackColor = attackColor;
      this.attackSubEl.style.color = attackColor;
    }

    const dashText = p.dashCooldownTimer <= 0 ? 'READY' : `${p.dashCooldownTimer.toFixed(1)}s`;
    if (dashText !== this.prevDashText) {
      this.prevDashText = dashText;
      this.dashSubEl.textContent = dashText;
    }
    const dashOpacity = dashText === 'READY' ? '1' : '0.45';
    if (dashOpacity !== this.prevDashOpacity) {
      this.prevDashOpacity = dashOpacity;
      this.dashBtnEl.style.opacity = dashOpacity;
    }

    if (p.hasGrappleTarget !== this.prevGrappleReady) {
      this.prevGrappleReady = p.hasGrappleTarget;
      this.grappleBtnEl.style.borderColor = p.hasGrappleTarget ? '#E6FF00' : 'rgba(230,255,0,0.40)';
      this.grappleBtnEl.style.background = p.hasGrappleTarget ? 'rgba(44,50,10,0.92)' : 'rgba(20,24,8,0.68)';
      this.grappleBtnEl.style.color = p.hasGrappleTarget ? '#E6FF00' : '#9EA860';
    }

    if (p.isBlocking !== this.prevBlockActive) {
      this.prevBlockActive = p.isBlocking;
      this.blockBtnEl.style.borderColor = p.isBlocking ? '#E6FF00' : 'rgba(0,240,255,0.7)';
      this.blockBtnEl.style.color = p.isBlocking ? '#E6FF00' : '#9EE8FF';
    }

    const slideLabel = this.slideLatched || p.isCrouching ? 'LOCKED' : 'HOLD/TAP';
    if (slideLabel !== this.prevSlideLabel) {
      this.prevSlideLabel = slideLabel;
      this.slideSubEl.textContent = slideLabel;
      this.slideBtnEl.style.borderColor = this.slideLatched ? '#00F0FF' : 'rgba(0,240,255,0.65)';
    }

    const maxEnergy = Math.round(Config.slowmoEnergy * Config.tickRate * Config.slowmoScale);
    const pct = Math.max(0, Math.min(100, Math.round((p.slowmoEnergyTicks / Math.max(1, maxEnergy)) * 100)));
    if (pct !== this.prevSlowmoPct) {
      this.prevSlowmoPct = pct;
      this.slowmoFillEl.style.width = `${pct}%`;
    }

    if (this.autoRunLatched !== this.prevAutoRun) {
      this.prevAutoRun = this.autoRunLatched;
      this.autoRunBtnEl.style.borderColor = this.autoRunLatched ? '#22FF9A' : 'rgba(0,240,255,0.45)';
      this.autoRunBtnEl.style.color = this.autoRunLatched ? '#22FF9A' : '#9BB0CE';
      this.autoRunBtnEl.style.background = this.autoRunLatched ? 'rgba(10,36,24,0.86)' : 'rgba(8,16,28,0.72)';
    }

    if (isFullscreenActive !== this.prevFsActive) {
      this.prevFsActive = isFullscreenActive;
      this.fsBtnEl.textContent = isFullscreenActive ? 'EXIT FS' : 'FULL';
    }
  }
}
