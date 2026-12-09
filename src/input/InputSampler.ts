/**
 * Input buttons bitmask as defined in Doc 03 section 9
 */
export const BUTTONS = {
  NONE: 0,
  FWD: 1 << 0,     // 1
  BACK: 1 << 1,    // 2
  LEFT: 1 << 2,    // 4
  RIGHT: 1 << 3,   // 8
  JUMP: 1 << 4,    // 16
  SLIDE: 1 << 5,   // 32
  DASH: 1 << 6,    // 64
  SLASH: 1 << 7,   // 128
  GRAPPLE: 1 << 8, // 256
  SLOWMO: 1 << 9,  // 512
  DEFLECT: 1 << 10 // 1024
} as const;

/**
 * 60 Hz InputFrame representing player intentions for one tick.
 * Quantized yaw/pitch ensures bit-identical replay between live and ghost.
 */
export interface InputFrame {
  tick: number;
  buttons: number;
  yaw: number;   // Dequantized radians in [0, 2pi)
  pitch: number; // Dequantized radians in [-pi/2, pi/2]
  rawYawI16: number;   // Quantized 0..65535
  rawPitchI16: number; // Quantized -32768..32767
}

const TWO_PI = Math.PI * 2.0;

export class InputSampler {
  private keyState = new Map<string, boolean>();
  private pendingKeys = new Map<string, boolean>();
  private mouseButtons = new Map<number, boolean>();
  private pendingMouseButtons = new Map<number, boolean>();
  private externalHeldMask = 0;
  private externalLatchMask = 0;
  private lastTouchMs = -9999;
  
  // Pre-allocated single InputFrame returned per sample call to avoid heap allocations
  public readonly currentFrame: InputFrame = {
    tick: 0,
    buttons: 0,
    yaw: 0,
    pitch: 0,
    rawYawI16: 0,
    rawPitchI16: 0
  };

  constructor() {
    this.setupListeners();
  }

  private setupListeners(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    window.addEventListener('keydown', (e) => {
      this.handleKeyDown(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.handleKeyUp(e.code);
    });

    window.addEventListener('touchstart', () => {
      this.lastTouchMs = performance.now();
    }, { capture: true, passive: true });

    window.addEventListener('mousedown', (e) => {
      if (performance.now() - this.lastTouchMs < 650) {
        return;
      }
      const target = e.target;
      if (
        typeof Element !== 'undefined' &&
        target instanceof Element &&
        target.closest('#click-overlay, #pause-overlay, #death-overlay, #results-overlay, #mp-lobby-overlay, #touch-controls-root')
      ) {
        return;
      }
      if (e.button === 2) {
        e.preventDefault();
      }
      this.handleMouseDown(e.button);
    }, { capture: true });

    window.addEventListener('mouseup', (e) => {
      this.handleMouseUp(e.button, e.buttons);
    }, { capture: true });

    // Clear active & latched inputs on focus / pointer-lock loss so buttons never stick
    window.addEventListener('blur', () => {
      this.clearInputs();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearInputs();
    });
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement) this.clearInputs();
    });
  }

  public handleKeyDown(code: string): void {
    this.keyState.set(code, true);
    this.pendingKeys.set(code, true);
  }

  public handleKeyUp(code: string): void {
    this.keyState.set(code, false);
  }

  public handleMouseDown(button: number): void {
    this.mouseButtons.set(button, true);
    this.pendingMouseButtons.set(button, true);
  }

  public handleMouseUp(button: number, buttonsMask?: number): void {
    this.mouseButtons.set(button, false);
    if (typeof buttonsMask === 'number') {
      if ((buttonsMask & 1) === 0) this.mouseButtons.set(0, false);
      if ((buttonsMask & 2) === 0) this.mouseButtons.set(2, false);
    }
  }

  public setExternalButtons(heldMask: number, pulseMask: number = 0): void {
    this.externalHeldMask = heldMask;
    this.externalLatchMask |= pulseMask;
  }

  public clearInputs(): void {
    this.keyState.clear();
    this.pendingKeys.clear();
    this.mouseButtons.clear();
    this.pendingMouseButtons.clear();
    this.externalHeldMask = 0;
    this.externalLatchMask = 0;
  }

  public isKeyDown(code: string): boolean {
    return this.keyState.get(code) === true || this.pendingKeys.get(code) === true;
  }

  public isMouseDown(btn: number): boolean {
    return this.mouseButtons.get(btn) === true || this.pendingMouseButtons.get(btn) === true;
  }

  /**
   * Quantize yaw [0, 2pi) into u16 [0, 65535] and dequantize back.
   */
  public static quantizeYaw(yaw: number): { q: number; deq: number } {
    let norm = yaw % TWO_PI;
    if (norm < 0) norm += TWO_PI;
    const q = Math.round((norm / TWO_PI) * 65535) & 0xffff;
    const deq = (q / 65535) * TWO_PI;
    return { q, deq };
  }

  /**
   * Quantize pitch [-pi/2, pi/2] into i16 [-32768, 32767] and dequantize back.
   */
  public static quantizePitch(pitch: number): { q: number; deq: number } {
    const halfPi = Math.PI * 0.5;
    const clamped = Math.max(-halfPi, Math.min(halfPi, pitch));
    const normalized = clamped / halfPi; // -1 .. 1
    const q = Math.round(normalized * 32767);
    const deq = (q / 32767) * halfPi;
    return { q, deq };
  }

  /**
   * Sample active input at tick.
   */
  public sample(tick: number, liveYaw: number, livePitch: number): InputFrame {
    let btns = BUTTONS.NONE;

    if (this.isKeyDown('KeyW') || this.isKeyDown('ArrowUp')) btns |= BUTTONS.FWD;
    if (this.isKeyDown('KeyS') || this.isKeyDown('ArrowDown')) btns |= BUTTONS.BACK;
    if (this.isKeyDown('KeyA') || this.isKeyDown('ArrowLeft')) btns |= BUTTONS.LEFT;
    if (this.isKeyDown('KeyD') || this.isKeyDown('ArrowRight')) btns |= BUTTONS.RIGHT;
    if (this.isKeyDown('Space')) btns |= BUTTONS.JUMP;
    if (this.isKeyDown('KeyC') || this.isKeyDown('ControlLeft')) btns |= BUTTONS.SLIDE;
    if (this.isKeyDown('ShiftLeft') || this.isKeyDown('ShiftRight')) btns |= BUTTONS.DASH;
    if (this.isKeyDown('KeyE')) btns |= BUTTONS.GRAPPLE;
    if (this.isKeyDown('KeyQ')) btns |= BUTTONS.SLOWMO;
    if (this.isMouseDown(0)) btns |= BUTTONS.DEFLECT; // LMB = Katana Block / Parry
    if (this.isMouseDown(2)) btns |= BUTTONS.SLASH;   // RMB = Katana Attack

    btns |= this.externalHeldMask | this.externalLatchMask;

    // Consume single-tick tap latches so quick taps never fire twice across frames
    this.pendingKeys.clear();
    this.pendingMouseButtons.clear();
    this.externalLatchMask = 0;

    const y = InputSampler.quantizeYaw(liveYaw);
    const p = InputSampler.quantizePitch(livePitch);

    this.currentFrame.tick = tick;
    this.currentFrame.buttons = btns;
    this.currentFrame.rawYawI16 = y.q;
    this.currentFrame.rawPitchI16 = p.q;
    this.currentFrame.yaw = y.deq;
    this.currentFrame.pitch = p.deq;

    return this.currentFrame;
  }
}
