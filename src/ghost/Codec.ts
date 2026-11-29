import { InputFrame } from '../input/InputSampler';

export interface GhostHeader {
  version: number;
  tickRate: number;
  levelHash: number;
  sectorId: number;
  startTick: number;
  tickCount: number;
  configHash: number;
  cleared: boolean;
}

export interface GhostRecording {
  header: GhostHeader;
  frames: InputFrame[];
  trailerHashes: number[];
}

const MAGIC = 0x31474c47; // 'GLG1' in little endian

export class GhostCodec {
  /**
   * Encode frames into binary format.
   */
  public static encode(
    header: GhostHeader,
    frames: InputFrame[],
    trailerHashes: number[]
  ): Uint8Array {
    // Generous buffer size estimation (each escaped frame run takes up to 9 bytes)
    const buffer = new ArrayBuffer(256 + frames.length * 10 + trailerHashes.length * 4);
    const view = new DataView(buffer);

    // 1. Write Header (28 bytes)
    view.setUint32(0, MAGIC, true);
    view.setUint16(4, header.version, true);
    view.setUint16(6, header.tickRate, true);
    view.setUint32(8, header.levelHash, true);
    view.setUint16(12, header.sectorId, true);
    view.setUint32(14, header.startTick, true);
    view.setUint32(18, header.tickCount, true);
    view.setUint32(22, header.configHash, true);
    view.setUint8(26, header.cleared ? 1 : 0);
    view.setUint8(27, 0); // reserved

    let offset = 28;
    let prevYaw = 0;
    let prevPitch = 0;

    // 2. Write RLE Compressed Frames
    let i = 0;
    while (i < frames.length) {
      const startFrame = frames[i];
      let runLen = 1;

      const dyaw = (startFrame.rawYawI16 - prevYaw) | 0;
      const dpitch = (startFrame.rawPitchI16 - prevPitch) | 0;

      // Group identical runs
      while (
        i + runLen < frames.length &&
        runLen < 255 &&
        frames[i + runLen].buttons === startFrame.buttons &&
        frames[i + runLen].rawYawI16 === startFrame.rawYawI16 &&
        frames[i + runLen].rawPitchI16 === startFrame.rawPitchI16
      ) {
        runLen++;
      }

      view.setUint8(offset++, runLen);
      view.setUint16(offset, startFrame.buttons, true);
      offset += 2;

      // Yaw delta or escape
      if (dyaw >= -127 && dyaw <= 127) {
        view.setInt8(offset++, dyaw);
      } else {
        view.setInt8(offset++, -128); // Escape byte
        view.setUint16(offset, startFrame.rawYawI16, true);
        offset += 2;
      }

      // Pitch delta or escape
      if (dpitch >= -127 && dpitch <= 127) {
        view.setInt8(offset++, dpitch);
      } else {
        view.setInt8(offset++, -128); // Escape byte
        view.setInt16(offset, startFrame.rawPitchI16, true);
        offset += 2;
      }

      prevYaw = startFrame.rawYawI16;
      prevPitch = startFrame.rawPitchI16;
      i += runLen;
    }

    // 3. Write Trailer Hashes
    view.setUint32(offset, trailerHashes.length, true);
    offset += 4;
    for (let h = 0; h < trailerHashes.length; h++) {
      view.setUint32(offset, trailerHashes[h], true);
      offset += 4;
    }

    return new Uint8Array(buffer, 0, offset);
  }

  /**
   * Decode binary ghost recording back into frames and header.
   */
  public static decode(bytes: Uint8Array): GhostRecording {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    const magic = view.getUint32(0, true);
    if (magic !== MAGIC) {
      throw new Error('Invalid ghost recording magic header');
    }

    const header: GhostHeader = {
      version: view.getUint16(4, true),
      tickRate: view.getUint16(6, true),
      levelHash: view.getUint32(8, true),
      sectorId: view.getUint16(12, true),
      startTick: view.getUint32(14, true),
      tickCount: view.getUint32(18, true),
      configHash: view.getUint32(22, true),
      cleared: view.getUint8(26) === 1
    };

    const frames: InputFrame[] = [];
    let offset = 28;
    let prevYaw = 0;
    let prevPitch = 0;
    let currentTick = header.startTick;

    const twoPi = Math.PI * 2.0;
    const halfPi = Math.PI * 0.5;

    while (frames.length < header.tickCount && offset < bytes.length - 4) {
      const runLen = view.getUint8(offset++);
      const buttons = view.getUint16(offset, true);
      offset += 2;

      // Decode Yaw
      let dyaw = view.getInt8(offset++);
      let yawI16: number;
      if (dyaw === -128) {
        yawI16 = view.getUint16(offset, true);
        offset += 2;
      } else {
        yawI16 = (prevYaw + dyaw) & 0xffff;
      }

      // Decode Pitch
      let dpitch = view.getInt8(offset++);
      let pitchI16: number;
      if (dpitch === -128) {
        pitchI16 = view.getInt16(offset, true);
        offset += 2;
      } else {
        pitchI16 = (prevPitch + dpitch) | 0;
      }

      prevYaw = yawI16;
      prevPitch = pitchI16;

      const yawRad = (yawI16 / 65535) * twoPi;
      const pitchRad = (pitchI16 / 32767) * halfPi;

      for (let r = 0; r < runLen; r++) {
        frames.push({
          tick: currentTick++,
          buttons,
          rawYawI16: yawI16,
          rawPitchI16: pitchI16,
          yaw: yawRad,
          pitch: pitchRad
        });
      }
    }

    // Read trailer
    const trailerCount = view.getUint32(offset, true);
    offset += 4;
    const trailerHashes: number[] = [];
    for (let h = 0; h < trailerCount; h++) {
      trailerHashes.push(view.getUint32(offset, true));
      offset += 4;
    }

    return {
      header,
      frames,
      trailerHashes
    };
  }
}
