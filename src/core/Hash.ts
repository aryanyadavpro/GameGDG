/**
 * FNV-1a 32-bit hash implementation over Float32Array and integers.
 * Used for deterministic replay verification and state hashing.
 */
const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;

export class Hash {
  /**
   * Hashes a Float32Array into a 32-bit unsigned integer.
   */
  public static hashFloat32Array(arr: Float32Array): number {
    const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    let hash = FNV_OFFSET_BASIS;
    for (let i = 0; i < u8.length; i++) {
      hash ^= u8[i];
      hash = Math.imul(hash, FNV_PRIME);
    }
    return hash >>> 0;
  }

  /**
   * Hashes string into 32-bit unsigned integer.
   */
  public static hashString(str: string): number {
    let hash = FNV_OFFSET_BASIS;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, FNV_PRIME);
    }
    return hash >>> 0;
  }

  /**
   * Combines two hashes.
   */
  public static combine(a: number, b: number): number {
    return ((a ^ (b + 0x9e3779b9 + (a << 6) + (a >> 2))) >>> 0);
  }
}
