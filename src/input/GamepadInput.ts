import { BUTTONS } from './InputSampler';
import { PointerLook } from './PointerLook';

export const GAMEPAD_MENU = {
  NONE: 0,
  CONFIRM: 1 << 0, // A / Cross
  BACK: 1 << 1,    // B / Circle
  ALT: 1 << 2,     // X / Square
  CLASS: 1 << 3,   // Y / Triangle
  PAUSE: 1 << 4,   // Start / Options
  RESTART: 1 << 5, // Select / Back
  LEFT: 1 << 6,    // D-Pad Left
  RIGHT: 1 << 7,   // D-Pad Right
  UP: 1 << 8,      // D-Pad Up
  DOWN: 1 << 9     // D-Pad Down
} as const;

export interface GamepadPollResult {
  connected: boolean;
  controllerName: string;
  heldMask: number;
  pulseMask: number;
  menuPulse: number;
  hadActivity: boolean;
}

/**
 * Standard HTML5 Gamepad API adapter (Xbox / DualSense / Backbone / Kishi / Gamesir).
 * Zero per-frame allocations in `poll()` to comply with Performance Rule 01.
 */
export class GamepadInput {
  public connected = false;
  public controllerName = '';

  private prevActionMask = 0;
  private prevMenuMask = 0;
  private prevStickLeft = false;
  private prevStickRight = false;
  private prevStickUp = false;
  private prevStickDown = false;
  private slowmoLatched = false;
  private prevSlowmoRaw = false;

  // Single preallocated return object (zero heap churn)
  private readonly result: GamepadPollResult = {
    connected: false,
    controllerName: '',
    heldMask: 0,
    pulseMask: 0,
    menuPulse: 0,
    hadActivity: false
  };

  private static readonly STICK_DEADZONE = 0.20;
  private static readonly LOOK_DEADZONE = 0.14;
  private static readonly YAW_SPEED_RAD = 3.15;
  private static readonly PITCH_SPEED_RAD = 2.25;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('gamepadconnected', (ev: Event) => {
        const gp = (ev as GamepadEvent).gamepad;
        this.connected = true;
        this.controllerName = gp?.id || 'CONTROLLER';
      });
      window.addEventListener('gamepaddisconnected', () => {
        this.refreshConnectionState();
      });
    }
  }

  private refreshConnectionState(): void {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      this.connected = false;
      this.controllerName = '';
      return;
    }
    const pads = navigator.getGamepads();
    let found: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      const g = pads[i];
      if (g && g.connected) {
        found = g;
        break;
      }
    }
    this.connected = found !== null;
    this.controllerName = found ? found.id : '';
  }

  private isPressed(gp: Gamepad, idx: number, analogThreshold: number = 0.35): boolean {
    const b = gp.buttons[idx];
    if (!b) return false;
    return b.pressed || b.value >= analogThreshold;
  }

  public resetSlowmoLatch(): void {
    this.slowmoLatched = false;
  }

  public poll(
    dt: number,
    sensitivityScale: number,
    look: PointerLook,
    isPlayingGameplay: boolean
  ): GamepadPollResult {
    const pads = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
      ? navigator.getGamepads()
      : null;

    let activeGp: Gamepad | null = null;
    if (pads) {
      for (let i = 0; i < pads.length; i++) {
        const g = pads[i];
        if (!g || !g.connected) continue;
        if (!activeGp) activeGp = g;
        // Prefer whichever connected pad currently has stick/button input
        for (let a = 0; a < Math.min(4, g.axes.length); a++) {
          if (Math.abs(g.axes[a]) > 0.25) {
            activeGp = g;
            break;
          }
        }
        for (let b = 0; b < Math.min(16, g.buttons.length); b++) {
          if (g.buttons[b]?.pressed) {
            activeGp = g;
            break;
          }
        }
      }
    }

    if (!activeGp) {
      this.connected = false;
      this.controllerName = '';
      this.prevActionMask = 0;
      this.prevMenuMask = 0;
      this.slowmoLatched = false;
      this.prevSlowmoRaw = false;
      this.result.connected = false;
      this.result.controllerName = '';
      this.result.heldMask = 0;
      this.result.pulseMask = 0;
      this.result.menuPulse = 0;
      this.result.hadActivity = false;
      return this.result;
    }

    this.connected = true;
    this.controllerName = activeGp.id || 'CONTROLLER';

    // 1. Menu / Navigation edge-triggered inputs (work both in menus & gameplay)
    let menuRaw = GAMEPAD_MENU.NONE;
    if (this.isPressed(activeGp, 0)) menuRaw |= GAMEPAD_MENU.CONFIRM; // A / Cross
    if (this.isPressed(activeGp, 1)) menuRaw |= GAMEPAD_MENU.BACK;    // B / Circle
    if (this.isPressed(activeGp, 2)) menuRaw |= GAMEPAD_MENU.ALT;     // X / Square
    if (this.isPressed(activeGp, 3)) menuRaw |= GAMEPAD_MENU.CLASS;   // Y / Triangle
    if (this.isPressed(activeGp, 9)) menuRaw |= GAMEPAD_MENU.PAUSE;   // Start / Options
    if (this.isPressed(activeGp, 8)) menuRaw |= GAMEPAD_MENU.RESTART; // Select / View
    if (this.isPressed(activeGp, 14)) menuRaw |= GAMEPAD_MENU.LEFT;   // D-Pad Left
    if (this.isPressed(activeGp, 15)) menuRaw |= GAMEPAD_MENU.RIGHT;  // D-Pad Right
    if (this.isPressed(activeGp, 12)) menuRaw |= GAMEPAD_MENU.UP;     // D-Pad Up
    if (this.isPressed(activeGp, 13)) menuRaw |= GAMEPAD_MENU.DOWN;   // D-Pad Down

    // Allow Left Stick flicks to step left/right/up/down when not in active combat
    const lx = activeGp.axes.length > 0 ? activeGp.axes[0] : 0;
    const ly = activeGp.axes.length > 1 ? activeGp.axes[1] : 0;
    const flickLeft = lx < -0.65;
    const flickRight = lx > 0.65;
    const flickUp = ly < -0.65;
    const flickDown = ly > 0.65;
    if (!isPlayingGameplay) {
      if (flickLeft && !this.prevStickLeft) menuRaw |= GAMEPAD_MENU.LEFT;
      if (flickRight && !this.prevStickRight) menuRaw |= GAMEPAD_MENU.RIGHT;
      if (flickUp && !this.prevStickUp) menuRaw |= GAMEPAD_MENU.UP;
      if (flickDown && !this.prevStickDown) menuRaw |= GAMEPAD_MENU.DOWN;
    }
    this.prevStickLeft = flickLeft;
    this.prevStickRight = flickRight;
    this.prevStickUp = flickUp;
    this.prevStickDown = flickDown;

    const menuPulse = menuRaw & ~this.prevMenuMask;
    this.prevMenuMask = menuRaw;

    // 2. Gameplay Actions & Dual-Stick Control
    let heldMask = BUTTONS.NONE;
    let hadActivity = menuRaw !== 0;

    if (isPlayingGameplay) {
      // Left Analog Stick -> 8-way movement (+ D-Pad backup)
      const lMag = Math.hypot(lx, ly);
      if (lMag > GamepadInput.STICK_DEADZONE) {
        hadActivity = true;
        const nx = lx / Math.max(1, lMag);
        const ny = ly / Math.max(1, lMag);
        if (ny < -0.28) heldMask |= BUTTONS.FWD;
        if (ny > 0.34) heldMask |= BUTTONS.BACK;
        if (nx < -0.32) heldMask |= BUTTONS.LEFT;
        if (nx > 0.32) heldMask |= BUTTONS.RIGHT;
      }

      // Standard Bumper-Jumper + Face Mapping:
      // LB (4) or A (0) -> JUMP (wall-run & turn effortlessly!)
      if (this.isPressed(activeGp, 0) || this.isPressed(activeGp, 4)) heldMask |= BUTTONS.JUMP;
      // B (1) or R3 (11) -> SLIDE / CROUCH
      if (this.isPressed(activeGp, 1) || this.isPressed(activeGp, 11)) heldMask |= BUTTONS.SLIDE;
      // RB (5) -> DASH
      if (this.isPressed(activeGp, 5)) heldMask |= BUTTONS.DASH;
      // Y (3) -> GRAPPLE
      if (this.isPressed(activeGp, 3)) heldMask |= BUTTONS.GRAPPLE;
      // LT (6) -> BLOCK / PARRY / BRACE
      if (this.isPressed(activeGp, 6, 0.25)) heldMask |= BUTTONS.DEFLECT;
      // RT (7) -> SLASH / RAIL SHOT
      if (this.isPressed(activeGp, 7, 0.25)) heldMask |= BUTTONS.SLASH;

      // X (2) or L3 (10) -> Toggle/Hold SLOW-MO cleanly
      const slowmoRaw = this.isPressed(activeGp, 2) || this.isPressed(activeGp, 10);
      if (slowmoRaw && !this.prevSlowmoRaw) {
        this.slowmoLatched = !this.slowmoLatched;
      }
      this.prevSlowmoRaw = slowmoRaw;
      if (this.slowmoLatched) heldMask |= BUTTONS.SLOWMO;

      // Right Analog Stick -> Precision Curved Aim Look
      const rx = activeGp.axes.length > 2 ? activeGp.axes[2] : 0;
      const ry = activeGp.axes.length > 3 ? activeGp.axes[3] : 0;
      const rMag = Math.hypot(rx, ry);
      if (rMag > GamepadInput.LOOK_DEADZONE) {
        hadActivity = true;
        const scaledMag = Math.min(1, (rMag - GamepadInput.LOOK_DEADZONE) / (1 - GamepadInput.LOOK_DEADZONE));
        const curve = Math.pow(scaledMag, 1.75) / rMag;
        const lookX = rx * curve;
        const lookY = ry * curve;
        const safeDt = Math.min(dt, 0.05);
        const deltaYaw = -lookX * GamepadInput.YAW_SPEED_RAD * sensitivityScale * safeDt;
        const deltaPitch = -lookY * GamepadInput.PITCH_SPEED_RAD * sensitivityScale * safeDt;
        look.applyLookDelta(deltaYaw, deltaPitch);
      }
    } else {
      this.prevSlowmoRaw = false;
    }

    const pulseMask = heldMask & ~this.prevActionMask;
    this.prevActionMask = heldMask;

    this.result.connected = true;
    this.result.controllerName = this.controllerName;
    this.result.heldMask = heldMask;
    this.result.pulseMask = pulseMask;
    this.result.menuPulse = menuPulse;
    this.result.hadActivity = hadActivity;
    return this.result;
  }
}
