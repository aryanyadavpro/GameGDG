/**
 * Math utilities for pure deterministic simulation.
 * Contains 4096-entry trigonometric lookup tables (LUT).
 * NEVER use Math.sin or Math.cos inside src/sim!
 */
export const LUT_SIZE = 4096;
const LUT_MASK = LUT_SIZE - 1;
const TWO_PI = Math.PI * 2.0;
const RAD_TO_INDEX = LUT_SIZE / TWO_PI;

const SIN_LUT = new Float32Array(LUT_SIZE);
const COS_LUT = new Float32Array(LUT_SIZE);

// Pre-fill lookup tables at module initialization
for (let i = 0; i < LUT_SIZE; i++) {
  const angle = (i / LUT_SIZE) * TWO_PI;
  SIN_LUT[i] = Math.sin(angle);
  COS_LUT[i] = Math.cos(angle);
}

export class MathUtil {
  public static readonly PI = Math.PI;
  public static readonly TWO_PI = TWO_PI;
  public static readonly HALF_PI = Math.PI * 0.5;

  public static sin(radians: number): number {
    const idx = Math.floor(radians * RAD_TO_INDEX) & LUT_MASK;
    return SIN_LUT[idx];
  }

  public static cos(radians: number): number {
    const idx = Math.floor(radians * RAD_TO_INDEX) & LUT_MASK;
    return COS_LUT[idx];
  }

  public static clamp(val: number, min: number, max: number): number {
    return val < min ? min : val > max ? max : val;
  }

  public static lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
  }

  public static approach(curr: number, target: number, maxDelta: number): number {
    const diff = target - curr;
    if (Math.abs(diff) <= maxDelta) return target;
    return curr + Math.sign(diff) * maxDelta;
  }

  public static normalizeAngle(rad: number): number {
    rad = rad % TWO_PI;
    if (rad < 0) rad += TWO_PI;
    return rad;
  }

  public static degToRad(deg: number): number {
    return deg * (Math.PI / 180.0);
  }

  public static radToDeg(rad: number): number {
    return rad * (180.0 / Math.PI);
  }

  public static len2D(x: number, z: number): number {
    return Math.sqrt(x * x + z * z);
  }

  public static len3D(x: number, y: number, z: number): number {
    return Math.sqrt(x * x + y * y + z * z);
  }

  /**
   * Deterministic atan2 using a minimax polynomial approximation (max error < 5e-5 rad).
   * Safe for src/sim without calling Math.atan2.
   */
  public static atan2(y: number, x: number): number {
    if (x === 0 && y === 0) return 0;
    const ax = x < 0 ? -x : x;
    const ay = y < 0 ? -y : y;
    const min = ax < ay ? ax : ay;
    const max = ax > ay ? ax : ay;
    const a = min / max;
    const s = a * a;
    let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a;
    if (ay > ax) r = 1.5707963267948966 - r;
    if (x < 0) r = Math.PI - r;
    if (y < 0) r = -r;
    return r;
  }
}
