import { World } from '../sim/World';
import { InputSampler } from '../input/InputSampler';
import { PointerLook } from '../input/PointerLook';
import { FPPCamera } from '../render/Camera';
import { CyberKatana } from '../render/Katana';
import { GameRenderer } from '../render/Renderer';
import { LevelBuilder } from '../render/LevelBuilder';
import { Hud } from '../ui/hud/Hud';
import { TutorialSystem } from '../ui/tutorial/Tutorial';
import { StoryCinematic } from '../render/StoryCinematic';
import { AudioEngine } from '../audio/AudioEngine';

export class GameLoop {
  public static readonly DT = 1.0 / 60.0;
  private readonly maxFrameTime = 0.1;
  public isPaused = false;

  private world: World;
  private input: InputSampler;
  private look: PointerLook;
  private camera: FPPCamera;
  private katana: CyberKatana;
  private renderer: GameRenderer;
  private levelBuilder: LevelBuilder;
  private hud: Hud;
  private tutorial: TutorialSystem;
  private story?: StoryCinematic;
  private audio?: AudioEngine;
  private onFramePerf?: (frameMs: number, simMs: number) => void;
  private onPostSimFrame?: (dt: number) => void;
  public onBeforeFrame?: (dt: number) => void;

  private isRunning = false;
  private lastTime = 0;
  private accumulator = 0;

  constructor(
    world: World,
    input: InputSampler,
    look: PointerLook,
    camera: FPPCamera,
    katana: CyberKatana,
    renderer: GameRenderer,
    levelBuilder: LevelBuilder,
    hud: Hud,
    tutorial: TutorialSystem,
    onFramePerf?: (frameMs: number, simMs: number) => void,
    story?: StoryCinematic,
    audio?: AudioEngine,
    onPostSimFrame?: (dt: number) => void
  ) {
    this.world = world;
    this.input = input;
    this.look = look;
    this.camera = camera;
    this.katana = katana;
    this.renderer = renderer;
    this.levelBuilder = levelBuilder;
    this.hud = hud;
    this.tutorial = tutorial;
    this.onFramePerf = onFramePerf;
    this.story = story;
    this.audio = audio;
    this.onPostSimFrame = onPostSimFrame;
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    requestAnimationFrame((t) => this.onFrame(t));
  }

  public stop(): void {
    this.isRunning = false;
  }

  private onFrame(now: number): void {
    if (!this.isRunning) return;
    requestAnimationFrame((t) => this.onFrame(t));

    const frameStart = performance.now();
    let frameTime = (now - this.lastTime) * 0.001;
    if (frameTime > this.maxFrameTime) frameTime = this.maxFrameTime;
    if (frameTime < 0) frameTime = 0;
    this.lastTime = now;

    if (this.onBeforeFrame) {
      this.onBeforeFrame(frameTime);
    }

    // Character Story Ending Cutscene Mode
    if (this.story && this.story.isActive) {
      this.accumulator = 0;
      this.hud.setVisible(false);
      this.levelBuilder.update(this.world, 1.0, frameTime);
      this.story.update(frameTime);
      this.renderer.render(this.story.camera, frameTime);
      if (this.onFramePerf) {
        this.onFramePerf(performance.now() - frameStart, 0);
      }
      return;
    }

    if (this.isPaused) {
      this.accumulator = 0;
      if (this.world.awaitingRespawn) {
        this.camera.update(this.world.player, 1.0, this.look, frameTime);
      }
      if (this.onPostSimFrame) {
        this.onPostSimFrame(frameTime);
      }
      this.renderer.setSpeedFactor(0);
      this.renderer.render(this.camera.camera, frameTime);
      return;
    }

    // Slow-mo scales the accumulator rate, NEVER dt!
    this.accumulator += frameTime * this.world.timeScale;

    const simStart = performance.now();
    let catchupTicks = 0;
    while (this.accumulator >= GameLoop.DT && catchupTicks < 6) {
      const frame = this.input.sample(this.world.tickCount, this.look.yaw, this.look.pitch);
      this.world.snapshotPrev();
      this.world.tick(frame, GameLoop.DT);
      this.accumulator -= GameLoop.DT;
      catchupTicks++;
    }
    const simMs = performance.now() - simStart;

    const alpha = this.accumulator / GameLoop.DT;
    const playerSpeed = Math.hypot(this.world.player.velX, this.world.player.velY, this.world.player.velZ);
    const activeBoss = this.world.enemies.getActiveBoss();
    const isBossPhase2 = activeBoss !== null && activeBoss.hp > 0 && activeBoss.hp <= Math.ceil(activeBoss.maxHp * 0.5) && this.world.isInBossFight();

    this.camera.update(this.world.player, alpha, this.look, frameTime);
    if (!this.camera.isInHitStop) {
      this.katana.update(frameTime * this.world.timeScale, this.world.player, this.look);
    }
    this.katana.group.visible = this.world.player.heroClass !== 'gunner';
    if (this.onPostSimFrame) {
      this.onPostSimFrame(frameTime);
    }
    this.levelBuilder.update(this.world, alpha, frameTime * this.world.timeScale);
    this.renderer.setSpeedFactor(playerSpeed);
    this.renderer.render(this.camera.camera, frameTime);
    if (this.audio) {
      this.audio.updateDynamicMix(playerSpeed, isBossPhase2);
    }

    this.hud.flush(this.world, frameTime, this.camera.camera);
    this.tutorial.update(this.world);

    if (this.onFramePerf) {
      this.onFramePerf(performance.now() - frameStart, simMs);
    }
  }
}
