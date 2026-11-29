import { GhostCodec, GhostRecording } from './Codec';
import { Player } from '../sim/Player';
import { SpatialGrid } from '../sim/Grid';

export type GhostRole = 'RACE' | 'PUZZLE' | 'PACE_SETTER';

export class GhostPlayer {
  public readonly player: Player;
  public recording: GhostRecording | null = null;
  public role: GhostRole = 'RACE';
  public isActive = true;
  public playbackIndex = 0;
  public isDiverged = false;

  constructor(id: number) {
    this.player = new Player(id, true); // true = ghost mode
  }

  public load(data: Uint8Array, role: GhostRole = 'RACE'): void {
    this.recording = GhostCodec.decode(data);
    this.role = role;
    this.playbackIndex = 0;
    this.isDiverged = false;
  }

  public resetToStart(startX: number, startY: number, startZ: number): void {
    this.player.reset(startX, startY, startZ);
    this.playbackIndex = 0;
    this.isDiverged = false;
  }

  public tick(_worldTick: number, dt: number, grid: SpatialGrid): void {
    if (!this.isActive || !this.recording || this.isDiverged) return;

    if (this.playbackIndex < this.recording.frames.length) {
      const frame = this.recording.frames[this.playbackIndex];
      this.player.snapshotPrev();
      this.player.tick(frame, dt, grid);
      this.playbackIndex++;
    }
  }

  public get isFinished(): boolean {
    return !this.recording || this.playbackIndex >= this.recording.frames.length;
  }
}
