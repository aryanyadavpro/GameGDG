import { describe, it, expect } from 'vitest';
import { GhostCodec, GhostHeader } from '../src/ghost/Codec';
import { BUTTONS, InputFrame } from '../src/input/InputSampler';

describe('GhostCodec (GLG1 binary format)', () => {
  it('round-trips header, frames and trailer hashes without loss', () => {
    const header: GhostHeader = {
      version: 1,
      tickRate: 60,
      levelHash: 0x12345678,
      sectorId: 2,
      startTick: 120,
      tickCount: 50,
      configHash: 0x87654321,
      cleared: true
    };

    const frames: InputFrame[] = [];
    for (let i = 0; i < 50; i++) {
      frames.push({
        tick: 120 + i,
        buttons: i % 2 === 0 ? BUTTONS.FWD : BUTTONS.JUMP,
        yaw: (i * 0.1) % (Math.PI * 2),
        pitch: ((i - 25) * 0.02),
        rawYawI16: (i * 1000) & 0xffff,
        rawPitchI16: (i - 25) * 500
      });
    }

    const trailerHashes = [0xdeadbeef, 0xcafebabe, 0x1337c0de];

    const encoded = GhostCodec.encode(header, frames, trailerHashes);
    expect(encoded.length).toBeGreaterThan(28);

    const decoded = GhostCodec.decode(encoded);
    expect(decoded.header.version).toBe(1);
    expect(decoded.header.sectorId).toBe(2);
    expect(decoded.header.tickCount).toBe(50);
    expect(decoded.header.cleared).toBe(true);

    expect(decoded.frames.length).toBe(50);
    for (let i = 0; i < 50; i++) {
      expect(decoded.frames[i].buttons).toBe(frames[i].buttons);
      expect(decoded.frames[i].rawYawI16).toBe(frames[i].rawYawI16);
      expect(decoded.frames[i].rawPitchI16).toBe(frames[i].rawPitchI16);
    }

    expect(decoded.trailerHashes).toEqual(trailerHashes);
  });
});
