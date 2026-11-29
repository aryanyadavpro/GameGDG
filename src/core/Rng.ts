/**
 * Deterministic seeded 32-bit random number generator (xorshift32).
 * Fast, pure, zero allocations.
 */
export class Rng {
  private state: number;

  constructor(seed: number = 1337) {
    // State must be non-zero
    this.state = (seed | 0) === 0 ? 1 : (seed | 0);
  }

  public setSeed(seed: number): void {
    this.state = (seed | 0) === 0 ? 1 : (seed | 0);
  }

  public getSeed(): number {
    return this.state;
  }

  /**
   * Returns next unsigned 32-bit integer.
   */
  public nextU32(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state;
  }

  /**
   * Returns float in [0, 1).
   */
  public nextFloat(): number {
    return (this.nextU32() >>> 0) / 4294967296.0;
  }

  /**
   * Returns integer in [min, max] inclusive.
   */
  public nextInt(min: number, max: number): number {
    return Math.floor(min + this.nextFloat() * (max - min + 1));
  }

  /**
   * Returns float in [min, max).
   */
  public nextRange(min: number, max: number): number {
    return min + this.nextFloat() * (max - min);
  }
}
