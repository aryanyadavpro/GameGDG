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
  private mouseButtons = new Map<number, boolean>();
  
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
    window.addEventListener('keydown', (e) => {
      this.keyState.set(e.code, true);
    });

    window.addEventListener('keyup', (e) => {
      this.keyState.set(e.code, false);
    });

    window.addEventListener('mousedown', (e) => {
      this.mouseButtons.set(e.button, true);
    });

    window.addEventListener('mouseup', (e) => {
      this.mouseButtons.set(e.button, false);
    });

    // Reset keys on window blur
    window.addEventListener('blur', () => {
      this.keyState.clear();
      this.mouseButtons.clear();
    });
  }

  public isKeyDown(code: string): boolean {
    return this.keyState.get(code) === true;
  }

  public isMouseDown(btn: number): boolean {
    return this.mouseButtons.get(btn) === true;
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
