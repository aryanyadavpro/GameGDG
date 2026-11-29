import { InputFrame } from '../input/InputSampler';
import { GhostCodec, GhostHeader } from './Codec';

export class GhostRecorder {
  private buffer: InputFrame[] = [];
  private trailerHashes: number[] = [];
  private startTick = 0;
  private sectorId = 0;
  private levelHash = 0;
  public isRecording = false;

  constructor() {}

  public start(sectorId: number, startTick: number, levelHash: number): void {
    this.buffer = [];
    this.trailerHashes = [];
    this.sectorId = sectorId;
    this.startTick = startTick;
    this.levelHash = levelHash;
    this.isRecording = true;
  }

  public push(frame: InputFrame): void {
    if (!this.isRecording) return;
    // Copy frame struct into buffer
    this.buffer.push({
      tick: frame.tick,
      buttons: frame.buttons,
      yaw: frame.yaw,
      pitch: frame.pitch,
      rawYawI16: frame.rawYawI16,
      rawPitchI16: frame.rawPitchI16
    });
  }

  public addTrailerHash(hash: number): void {
    if (this.isRecording) {
      this.trailerHashes.push(hash);
    }
  }

  public finish(cleared: boolean, configHash: number): Uint8Array {
    this.isRecording = false;
    const header: GhostHeader = {
      version: 1,
      tickRate: 60,
      levelHash: this.levelHash,
      sectorId: this.sectorId,
      startTick: this.startTick,
      tickCount: this.buffer.length,
      configHash,
      cleared
    };

    return GhostCodec.encode(header, this.buffer, this.trailerHashes);
  }

  public get frameCount(): number {
    return this.buffer.length;
  }
}
