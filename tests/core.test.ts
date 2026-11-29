import { describe, it, expect } from 'vitest';
import { Rng } from '../src/core/Rng';
import { MathUtil } from '../src/core/MathUtil';
import { Hash } from '../src/core/Hash';

describe('Rng (xorshift32)', () => {
  it('produces identical sequences for identical seeds', () => {
    const rng1 = new Rng(42);
    const rng2 = new Rng(42);

    for (let i = 0; i < 100; i++) {
      expect(rng1.nextU32()).toBe(rng2.nextU32());
    }
  });

  it('generates floats in range [0, 1)', () => {
    const rng = new Rng(1337);
    for (let i = 0; i < 100; i++) {
      const f = rng.nextFloat();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
    }
  });
});

describe('MathUtil LUT accuracy', () => {
  it('sin/cos LUT error is under 0.002 radians compared to standard Math', () => {
    const step = (Math.PI * 2) / 1000;
    for (let a = 0; a < Math.PI * 2; a += step) {
      const lutSin = MathUtil.sin(a);
      const mathSin = Math.sin(a);
      expect(Math.abs(lutSin - mathSin)).toBeLessThan(0.002);

      const lutCos = MathUtil.cos(a);
      const mathCos = Math.cos(a);
      expect(Math.abs(lutCos - mathCos)).toBeLessThan(0.002);
    }
  });
});

describe('Hash (FNV-1a)', () => {
  it('generates consistent hashes for identical Float32Arrays', () => {
    const a1 = new Float32Array([1.0, 2.5, -9.8, 120.0]);
    const a2 = new Float32Array([1.0, 2.5, -9.8, 120.0]);
    expect(Hash.hashFloat32Array(a1)).toBe(Hash.hashFloat32Array(a2));
  });

  it('generates different hashes for different data', () => {
    const a1 = new Float32Array([1.0, 2.5, -9.8, 120.0]);
    const a2 = new Float32Array([1.0, 2.5, -9.8, 120.1]);
    expect(Hash.hashFloat32Array(a1)).not.toBe(Hash.hashFloat32Array(a2));
  });
});
