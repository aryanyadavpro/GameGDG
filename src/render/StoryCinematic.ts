import * as THREE from 'three';
import { Materials } from './Materials';
import { createGhostrunnerHero, HeroRig, solveHumanLocomotionPose } from './HeroModel';
import { EventBus } from '../core/EventBus';

export interface StoryStats {
  time: number;
  rank: string;
  deaths: number;
}

interface IntroChapter {
  tag: string;
  beat1: string;
  beat2: string;
  showEchoes: boolean;
}

const INTRO_CHAPTERS: Record<string, IntroChapter> = {
  L1: {
    tag: 'CHAPTER 01 // THE RAIN BELOW',
    beat1: 'Cold rain... concrete. No signal left in your suit... except one faint pulse.',
    beat2: 'They threw you from the spire to erase what you knew. Stand up... pick up your blade.',
    showEchoes: false
  },
  L2: {
    tag: 'CHAPTER 02 // ABOVE THE FOG',
    beat1: 'Higher above the neon haze... nobody climbs this spine by accident.',
    beat2: 'The bridges ahead are sealed in plasma fire. Stay calm. Turn their own shots back into the dark.',
    showEchoes: false
  },
  L3: {
    tag: 'CHAPTER 03 // WHAT REMAINS',
    beat1: 'Look back down. Every shadow trapped on these ledges... was a part of you that refused to stay buried.',
    beat2: 'Beyond the city rim lies the scorched canyon. Push past the spires... toward the furnace.',
    showEchoes: true
  },
  L4: {
    tag: 'CHAPTER 04 // SOLAR ASH CANYON',
    beat1: 'No towers left to hide behind. Just basalt teeth, iron cables... and wind tearing across the gorge.',
    beat2: 'Their hunters track faster out here. Cut across the spans and break the canyon battery.',
    showEchoes: true
  },
  L5: {
    tag: 'FINAL CHAPTER // HEL\'S CRUCIBLE',
    beat1: 'Quiet now. Even the wind stops... before the crucible burns.',
    beat2: 'The Warden doesn\'t guard a door. He guards a cage. Leap his shockwaves... and break him.',
    showEchoes: false
  }
};

/**
 * Real-time 3D character story engine for both Level Opening Intros (L1-L5)
 * and the Campaign Finale Ending after defeating the Level 5 Boss.
 */
export type StoryMode = 'intro' | 'outro' | 'gameover';

export class StoryCinematic {
  public readonly camera: THREE.PerspectiveCamera;
  public isActive = false;
  public mode: StoryMode = 'intro';

  private readonly scene: THREE.Scene;
  private readonly stageGroup: THREE.Group;
  private readonly hero: HeroRig;
  private readonly relicGroup: THREE.Group;
  private readonly echoMeshes: THREE.Group[] = [];
  private readonly echoMat: THREE.ShaderMaterial;

  private readonly uiRoot: HTMLElement;
  private readonly topBar: HTMLElement;
  private readonly botBar: HTMLElement;
  private readonly subTextEl: HTMLElement;
  private readonly beatTagEl: HTMLElement;
  private readonly skipBtn: HTMLElement;
  private readonly finaleCard: HTMLElement;
  private readonly finaleStatsEl: HTMLElement;
  private readonly gameOverCard: HTMLElement;

  private currentLevelId = 'L1';
  private elapsed = 0;
  private beatIndex = 0;
  private beatElapsed = 0;
  private beatNarrationDone = false;
  private introFinishedWaitingClick = false;
  private lastBeatKey = '';
  private onComplete?: (mode: StoryMode) => void;

  private readonly narrationPayload = { text: '' };
  private readonly stopPayload: Record<string, never> = {};
  private readonly scratchCamLocal = new THREE.Vector3();
  private readonly scratchLookLocal = new THREE.Vector3();

  constructor(scene: THREE.Scene, onComplete?: (mode: StoryMode) => void) {
    this.scene = scene;
    this.onComplete = onComplete;
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 900);

    this.stageGroup = new THREE.Group();
    this.stageGroup.visible = false;
    this.scene.add(this.stageGroup);

    // 1. Hero Character Rig matching uploaded Ghostrunner cover artwork
    this.hero = createGhostrunnerHero();
    this.stageGroup.add(this.hero.root);

    // 2. Defeated Dread Warden Skull Relic & Broken Halberd (visible in Outro only)
    this.relicGroup = new THREE.Group();
    this.relicGroup.position.set(1.9, 0.28, -0.65);
    const bossSkull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), Materials.enforcerDarkArmor);
    bossSkull.rotation.set(0.45, -0.7, 0.35);
    this.relicGroup.add(bossSkull);
    const dimEmber = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), Materials.enforcerRedArmor);
    dimEmber.position.set(-0.22, -0.04, 0.14);
    this.relicGroup.add(dimEmber);
    const brokenHalberd = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 8), Materials.ribbedCableMetal);
    brokenHalberd.rotation.set(Math.PI * 0.48, 0.4, 0.9);
    brokenHalberd.position.set(0.4, -0.1, 0.5);
    this.relicGroup.add(brokenHalberd);
    this.relicGroup.visible = false;
    this.stageGroup.add(this.relicGroup);

    // 3. Holographic Cyan Memory Echoes
    this.echoMat = Materials.createGhostMaterial(0x00f0ff);
    const echoBodyGeo = new THREE.CapsuleGeometry(0.26, 1.0, 4, 8);
    const offsets = [
      { x: -1.65, z: 1.3 },
      { x: 1.75, z: 1.45 },
      { x: 0.0, z: 2.1 }
    ];
    for (const off of offsets) {
      const eg = new THREE.Group();
      const mesh = new THREE.Mesh(echoBodyGeo, this.echoMat);
      mesh.position.y = 0.95;
      eg.add(mesh);
      eg.position.set(off.x, 0, off.z);
      eg.visible = false;
      this.stageGroup.add(eg);
      this.echoMeshes.push(eg);
    }

    // 4. Letterbox Cinema UI & Campaign Finale Overlay (zero backdrop-filter)
    this.uiRoot = document.createElement('div');
    this.uiRoot.id = 'story-root';
    this.uiRoot.style.cssText = 'position:fixed;inset:0;z-index:150;display:none;pointer-events:none;font-family:var(--font-ui);';
    this.uiRoot.innerHTML = `
      <div id="story-bar-top" style="position:fixed;top:0;left:0;right:0;height:66px;background:#04070D;border-bottom:1px solid rgba(0,240,255,0.28);display:flex;align-items:center;justify-content:space-between;padding:0 28px;">
        <span id="story-beat-tag" style="font-family:var(--font-mono);font-size:12px;color:#00F0FF;letter-spacing:0.16em;">CHAPTER 01</span>
        <button id="story-skip-btn" style="pointer-events:auto;background:rgba(0,240,255,0.14);border:1px solid rgba(0,240,255,0.6);color:#00F0FF;padding:7px 16px;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer;letter-spacing:0.12em;">SKIP &amp; DEPLOY [SPACE]</button>
      </div>
      <div id="story-bar-bot" style="position:fixed;bottom:0;left:0;right:0;height:96px;background:#04070D;border-top:1px solid rgba(0,240,255,0.28);display:flex;align-items:center;justify-content:center;padding:0 40px;">
        <p id="story-sub" style="margin:0;font-family:var(--font-head);font-size:17px;font-weight:600;color:#E8F1FF;letter-spacing:0.07em;text-align:center;max-width:980px;"></p>
      </div>
      <div id="story-finale-card" class="chamfer" style="position:fixed;inset:0;margin:auto;width:540px;height:fit-content;background:rgba(6,12,22,0.95);border:1px solid #00F0FF;padding:30px;display:none;flex-direction:column;align-items:center;gap:14px;pointer-events:auto;text-align:center;">
        <div style="font-family:var(--font-mono);font-size:11px;color:#E6FF00;letter-spacing:0.22em;">CAMPAIGN COMPLETE // THE LOOP IS BROKEN</div>
        <h2 style="margin:0;font-family:var(--font-head);font-size:34px;color:#E8F1FF;letter-spacing:0.14em;text-shadow:0 0 14px rgba(0,240,255,0.55);">GHOSTLOOP ASCENDED</h2>
        <blockquote style="margin:4px 0;padding:12px 16px;border-left:2px solid #00F0FF;background:rgba(0,240,255,0.06);font-family:var(--font-head);font-size:15px;font-style:italic;color:#D6ECFF;line-height:1.55;">
          "We are not the falls that broke us. We are what stood back up in the rain... and kept climbing until the sky opened."
        </blockquote>
        <div id="story-finale-stats" style="font-family:var(--font-mono);font-size:12px;color:#8CE8FF;line-height:1.7;"></div>
        <div style="display:flex;gap:10px;margin-top:6px;">
          <button id="story-replay-btn" class="chamfer" style="background:rgba(0,240,255,0.16);border:1px solid #00F0FF;color:#00F0FF;padding:10px 18px;font-family:var(--font-head);font-size:13px;font-weight:700;cursor:pointer;letter-spacing:0.1em;">REPLAY ENDING STORY</button>
          <button id="story-exit-btn" class="chamfer" style="background:rgba(230,255,0,0.16);border:1px solid #E6FF00;color:#E6FF00;padding:10px 18px;font-family:var(--font-head);font-size:13px;font-weight:700;cursor:pointer;letter-spacing:0.1em;">COMMAND MENU</button>
        </div>
      </div>
      <div id="story-gameover-card" class="chamfer" style="position:fixed;inset:0;margin:auto;width:480px;height:fit-content;background:rgba(20,4,8,0.92);border:1px solid #FF1E40;padding:26px;display:none;flex-direction:column;align-items:center;gap:10px;pointer-events:none;text-align:center;">
        <div style="font-family:var(--font-mono);font-size:11px;color:#FF7088;letter-spacing:0.22em;">3 BOSS LIVES LOST // SYSTEM OVERLOAD</div>
        <h2 style="margin:0;font-family:var(--font-head);font-size:38px;color:#FF2848;letter-spacing:0.16em;">GAME OVER</h2>
        <div style="font-family:var(--font-mono);font-size:12px;color:#FFD0D8;">RESTARTING HEL'S CRUCIBLE FROM SECTOR 01...</div>
      </div>
    `;
    document.body.appendChild(this.uiRoot);

    this.topBar = document.getElementById('story-bar-top')!;
    this.botBar = document.getElementById('story-bar-bot')!;
    this.subTextEl = document.getElementById('story-sub')!;
    this.beatTagEl = document.getElementById('story-beat-tag')!;
    this.skipBtn = document.getElementById('story-skip-btn')!;
    this.finaleCard = document.getElementById('story-finale-card')!;
    this.finaleStatsEl = document.getElementById('story-finale-stats')!;
    this.gameOverCard = document.getElementById('story-gameover-card')!;

    this.skipBtn.addEventListener('click', () => this.stop());
    document.getElementById('story-exit-btn')!.addEventListener('click', () => this.stop());
    document.getElementById('story-replay-btn')!.addEventListener('click', () => {
      this.elapsed = 0;
      this.beatIndex = 0;
      this.beatElapsed = 0;
      this.beatNarrationDone = false;
      this.lastBeatKey = '';
      this.finaleCard.style.display = 'none';
      this.speakBeat('outro_1', 'The furnace goes dark. Heavy steel hits wet concrete... and for the first time, silence.');
    });

    EventBus.on('NarrationFinished', () => {
      if (this.isActive) {
        this.beatNarrationDone = true;
      }
    });

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
    });
  }

  private speakBeat(key: string, text: string): void {
    if (this.lastBeatKey === key) return;
    this.lastBeatKey = key;
    this.beatElapsed = 0;
    this.beatNarrationDone = false;
    this.narrationPayload.text = text;
    EventBus.emit('NarrationCue', this.narrationPayload);
  }

  private isBeatComplete(minVisualSec: number, spokenText: string): boolean {
    const fallbackCap = Math.max(9.0, Math.min(18.0, 2.5 + spokenText.length * 0.11));
    return (this.beatNarrationDone && this.beatElapsed >= minVisualSec) || this.beatElapsed >= fallbackCap;
  }

  public startIntro(levelId: string, anchorX: number, anchorY: number, anchorZ: number, yaw: number = 0): void {
    this.mode = 'intro';
    this.currentLevelId = levelId;
    this.elapsed = 0;
    this.beatIndex = 0;
    this.beatElapsed = 0;
    this.beatNarrationDone = false;
    this.introFinishedWaitingClick = false;
    this.lastBeatKey = '';
    this.isActive = true;

    this.stageGroup.position.set(anchorX, anchorY, anchorZ);
    this.stageGroup.rotation.set(0, yaw, 0);
    this.stageGroup.visible = true;
    this.relicGroup.visible = false;
    this.finaleCard.style.display = 'none';
    this.gameOverCard.style.display = 'none';
    this.uiRoot.style.display = 'block';
    this.topBar.style.display = 'flex';
    this.botBar.style.display = 'flex';
    this.topBar.style.borderBottomColor = 'rgba(0,240,255,0.28)';
    this.botBar.style.borderTopColor = 'rgba(0,240,255,0.28)';
    this.skipBtn.textContent = 'SKIP & DEPLOY [SPACE]';

    const ch = INTRO_CHAPTERS[levelId] || INTRO_CHAPTERS.L1;
    this.speakBeat(`intro_${levelId}_1`, ch.beat1);
  }

  public startGameOver(anchorX: number, anchorY: number, anchorZ: number, yaw: number = 0): void {
    this.mode = 'gameover';
    this.elapsed = 0;
    this.beatIndex = 0;
    this.beatElapsed = 0;
    this.beatNarrationDone = false;
    this.introFinishedWaitingClick = false;
    this.lastBeatKey = '';
    this.isActive = true;

    this.stageGroup.position.set(anchorX, anchorY, anchorZ);
    this.stageGroup.rotation.set(0, yaw, 0);
    this.stageGroup.visible = true;
    this.relicGroup.visible = false;
    this.finaleCard.style.display = 'none';
    this.gameOverCard.style.display = 'none';
    this.uiRoot.style.display = 'block';
    this.topBar.style.display = 'flex';
    this.botBar.style.display = 'flex';
    this.topBar.style.borderBottomColor = '#FF1E40';
    this.botBar.style.borderTopColor = '#FF1E40';
    this.skipBtn.textContent = 'RESTART BOSS LEVEL [SPACE]';

    this.speakBeat('gameover_1', 'The steel gives out... darkness closes over your visor. Breathe... back from the start. We go again.');
  }

  public startOutro(anchorX: number, anchorY: number, anchorZ: number, stats?: StoryStats): void {
    this.mode = 'outro';
    this.elapsed = 0;
    this.beatIndex = 0;
    this.beatElapsed = 0;
    this.beatNarrationDone = false;
    this.introFinishedWaitingClick = false;
    this.lastBeatKey = '';
    this.isActive = true;

    this.stageGroup.position.set(anchorX, anchorY, anchorZ);
    this.stageGroup.rotation.set(0, 0, 0);
    this.stageGroup.visible = true;
    this.relicGroup.visible = true;
    this.uiRoot.style.display = 'block';
    this.topBar.style.display = 'flex';
    this.botBar.style.display = 'flex';
    this.topBar.style.borderBottomColor = 'rgba(0,240,255,0.28)';
    this.botBar.style.borderTopColor = 'rgba(0,240,255,0.28)';
    this.finaleCard.style.display = 'none';
    this.gameOverCard.style.display = 'none';
    this.skipBtn.textContent = 'SKIP STORY [ESC]';

    if (stats) {
      this.finaleStatsEl.textContent = `CRUCIBLE CLEAR: ${stats.time.toFixed(2)}s  //  RANK ${stats.rank}  //  DEATHS ${stats.deaths}`;
    } else {
      this.finaleStatsEl.textContent = 'HEL-WARDEN DEFEATED  //  DHARMA TOWER LIBERATED';
    }

    this.speakBeat('outro_1', 'The furnace goes dark. Heavy steel hits wet concrete... and for the first time, silence.');
  }

  public stop(): void {
    if (!this.isActive) return;
    const endedMode = this.mode;
    this.isActive = false;
    this.lastBeatKey = '';
    EventBus.emit('NarrationStop', this.stopPayload);
    this.stageGroup.visible = false;
    this.uiRoot.style.display = 'none';
    this.finaleCard.style.display = 'none';
    this.gameOverCard.style.display = 'none';
    this.camera.rotation.z = 0;
    for (const em of this.echoMeshes) em.visible = false;
    if (this.onComplete) this.onComplete(endedMode);
  }

  private setCoverArtPose(shoulderBlend: number): void {
    // 1.0 = iconic Ghostrunner cover art shoulder-katana pose, 0.0 = drawn combat pose
    this.hero.rightArm.rotation.set(
      THREE.MathUtils.lerp(0.28, 1.38, shoulderBlend),
      THREE.MathUtils.lerp(-0.15, -0.52, shoulderBlend),
      THREE.MathUtils.lerp(0.14, 0.40, shoulderBlend)
    );
    this.hero.rightElbow.rotation.set(THREE.MathUtils.lerp(0.55, 1.48, shoulderBlend), 0, 0);
    this.hero.katanaGroup.rotation.set(
      THREE.MathUtils.lerp(-0.15, -0.35, shoulderBlend),
      THREE.MathUtils.lerp(0.05, 1.25, shoulderBlend),
      THREE.MathUtils.lerp(0, 0.25, shoulderBlend)
    );
    this.hero.leftArm.rotation.set(
      THREE.MathUtils.lerp(0.25, 0.12, shoulderBlend),
      THREE.MathUtils.lerp(0.15, -0.15, shoulderBlend),
      THREE.MathUtils.lerp(-0.12, -0.22, shoulderBlend)
    );
    this.hero.leftElbow.rotation.set(THREE.MathUtils.lerp(0.62, 0.42, shoulderBlend), 0, 0);
  }

  private setStandingFlexPose(flex: number = 1.0): void {
    this.hero.leftLeg.rotation.set(0.24 * flex, 0, -0.04);
    this.hero.leftKnee.rotation.x = -0.36 * flex;
    this.hero.leftAnkle.rotation.x = 0.12 * flex;
    this.hero.rightLeg.rotation.set(-0.22 * flex, 0, 0.04);
    this.hero.rightKnee.rotation.x = -0.28 * flex;
    this.hero.rightAnkle.rotation.x = 0.50 * flex;
  }

  private applyCameraFromLocal(): void {
    this.stageGroup.updateMatrixWorld();
    this.camera.position.copy(this.scratchCamLocal).applyMatrix4(this.stageGroup.matrixWorld);
    this.scratchLookLocal.applyMatrix4(this.stageGroup.matrixWorld);
    this.camera.lookAt(this.scratchLookLocal);
  }

  public update(frameDt: number): void {
    if (!this.isActive) return;
    const dt = Math.min(frameDt, 0.05);
    this.elapsed += dt;
    this.beatElapsed += dt;
    const t = this.elapsed;

    this.echoMat.uniforms.uTime.value = t;
    const windZ = this.mode === 'outro' ? 16.0 + Math.sin(t * 2.4) * 5.0 : 9.0 + Math.sin(t * 2.0) * 3.0;
    const windX = Math.cos(t * 1.8) * 3.5;
    this.hero.scarfCloth.step(dt, windX, 0.8, windZ, -10.5);

    if (this.mode === 'intro') {
      this.updateIntro();
    } else if (this.mode === 'gameover') {
      this.updateGameOver();
    } else {
      this.updateOutro(t);
    }
    this.applyCameraFromLocal();
  }

  private updateGameOver(): void {
    const t = this.beatElapsed;
    const line = 'The steel gives out... darkness closes over your visor. Breathe... back from the start. We go again.';
    this.beatTagEl.textContent = 'SYSTEM CRITICAL // BOSS FIGHT FAILED';
    this.subTextEl.textContent = line;
    for (const em of this.echoMeshes) em.visible = false;

    const collapse = Math.min(1.0, t / 1.4);
    this.hero.root.position.set(0, 0, 0);
    this.hero.root.rotation.y = 0.25;
    this.hero.torso.position.y = THREE.MathUtils.lerp(0.92, 0.44, collapse);
    this.hero.torso.rotation.set(-0.12 - collapse * 0.35, 0, 0);
    this.hero.upperTorso.rotation.set(-0.15 - collapse * 0.38, 0.12 * collapse, 0);
    this.hero.head.rotation.set(-0.35 * collapse, 0, 0);
    this.setCoverArtPose(0);
    this.hero.rightArm.rotation.set(0.35, -0.2, 0.35);
    this.hero.rightElbow.rotation.x = 0.95;
    this.hero.leftArm.rotation.set(0.55, 0, -0.45);
    this.hero.leftElbow.rotation.x = 1.15;
    // Knee-drop collapse onto concrete
    this.hero.leftLeg.rotation.set(0.95 * collapse, 0, -0.08);
    this.hero.leftKnee.rotation.x = -1.95 * collapse;
    this.hero.leftAnkle.rotation.x = -0.55 * collapse;
    this.hero.rightLeg.rotation.set(-0.25 * collapse, 0, 0.08);
    this.hero.rightKnee.rotation.x = -1.65 * collapse;
    this.hero.rightAnkle.rotation.x = -0.35 * collapse;

    if (t >= 0.9 && this.gameOverCard.style.display !== 'flex') {
      this.gameOverCard.style.display = 'flex';
    }

    const orbit = THREE.MathUtils.lerp(0.35, 1.35, Math.min(1, t / 5.4));
    this.scratchCamLocal.set(Math.sin(orbit) * 2.8, 1.35 - collapse * 0.45, -Math.cos(orbit) * 2.8);
    this.scratchLookLocal.set(0, 0.72, 0);

    if (this.isBeatComplete(4.4, line) && !this.introFinishedWaitingClick) {
      this.introFinishedWaitingClick = true;
      this.stop();
    }
  }

  private updateIntro(): void {
    const ch = INTRO_CHAPTERS[this.currentLevelId] || INTRO_CHAPTERS.L1;
    this.beatTagEl.textContent = ch.tag;

    const breathe = Math.sin(this.elapsed * 2.4) * 0.02;
    this.hero.root.position.set(0, 0, 0);
    this.hero.root.rotation.y = 0;
    this.hero.torso.position.y = 0.92 + breathe;
    this.hero.torso.rotation.set(-0.06, -0.10, 0);
    this.hero.upperTorso.rotation.set(-0.08 + breathe, 0.14, 0);
    this.hero.head.rotation.set(-0.04, 0, 0);
    this.setStandingFlexPose(0.8);

    if (this.beatIndex === 0) {
      this.subTextEl.textContent = ch.beat1;
      this.speakBeat(`intro_${this.currentLevelId}_1`, ch.beat1);
      for (let i = 0; i < this.echoMeshes.length; i++) {
        this.echoMeshes[i].visible = ch.showEchoes && this.beatElapsed >= 1.2;
      }

      const p = Math.min(1.0, this.beatElapsed / 5.3);
      this.setCoverArtPose(1.0);
      const ang = THREE.MathUtils.lerp(0.28, -0.45, p);
      this.scratchCamLocal.set(Math.sin(ang) * 2.5, 1.48 + p * 0.15, -Math.cos(ang) * 2.5);
      this.scratchLookLocal.set(0, 1.32, 0);

      if (this.isBeatComplete(3.8, ch.beat1)) {
        this.beatIndex = 1;
        this.speakBeat(`intro_${this.currentLevelId}_2`, ch.beat2);
      }
    } else {
      this.subTextEl.textContent = ch.beat2;
      for (let i = 0; i < this.echoMeshes.length; i++) {
        this.echoMeshes[i].visible = ch.showEchoes && this.beatElapsed < 3.4;
      }

      const p = Math.min(1.0, this.beatElapsed / 5.2);
      this.setCoverArtPose(Math.max(0, 1.0 - p * 1.4));
      const ang = THREE.MathUtils.lerp(-0.45, -Math.PI, p);
      const radius = THREE.MathUtils.lerp(2.5, 3.1, p);
      this.scratchCamLocal.set(Math.sin(ang) * radius, 1.62 + p * 0.15, -Math.cos(ang) * radius);
      this.scratchLookLocal.set(0, 1.38, -2.5 * p);

      if (this.isBeatComplete(3.8, ch.beat2) && !this.introFinishedWaitingClick) {
        this.introFinishedWaitingClick = true;
        this.stop();
      }
    }
  }

  private updateOutro(t: number): void {
    const line1 = 'The furnace goes dark. Heavy steel hits wet concrete... and for the first time, silence.';
    const line2 = 'No more voices shouting orders. All those fallen echoes of who you used to be... can finally rest.';
    const line3 = 'You didn\'t survive just to stay a weapon. You survived... to choose where tomorrow begins.';
    const thought = 'We are not the falls that broke us. We are what stood back up in the rain... and kept climbing until the sky opened.';

    if (this.beatIndex === 0) {
      // ACT I
      const p = Math.min(1.0, this.beatElapsed / 5.6);
      this.beatTagEl.textContent = 'EPILOGUE 01 // SILENCE OVER THE FORGE';
      this.subTextEl.textContent = line1;
      this.speakBeat('outro_1', line1);

      this.hero.root.position.set(0, 0, 0);
      this.hero.root.rotation.y = 0.35;
      this.hero.torso.position.y = 0.92;
      this.hero.torso.rotation.set(-0.08, 0, 0);
      this.hero.upperTorso.rotation.set(-0.06, 0.12, 0);
      this.hero.head.rotation.set(-0.10, -0.28, 0);
      this.setCoverArtPose(p < 0.4 ? p * 2.5 : 1.0);
      this.setStandingFlexPose(0.65);
      for (const em of this.echoMeshes) em.visible = false;

      this.scratchCamLocal.set(
        THREE.MathUtils.lerp(2.9, 1.7, p),
        THREE.MathUtils.lerp(0.68, 1.55, p),
        THREE.MathUtils.lerp(-2.2, -2.9, p)
      );
      this.scratchLookLocal.set(0.25, 1.28, -0.1);

      if (this.isBeatComplete(4.4, line1)) {
        this.beatIndex = 1;
        this.speakBeat('outro_2', line2);
      }
    } else if (this.beatIndex === 1) {
      // ACT II
      const p = Math.min(1.0, this.beatElapsed / 5.6);
      this.beatTagEl.textContent = 'EPILOGUE 02 // NO MORE SHADOWS';
      this.subTextEl.textContent = line2;

      this.hero.root.position.set(0, 0, -p * 0.6);
      this.hero.root.rotation.y = THREE.MathUtils.lerp(0.35, 0.0, Math.min(1, p * 2.0));
      this.hero.torso.position.y = 0.92;
      this.hero.torso.rotation.set(-0.04, 0, 0);
      this.hero.upperTorso.rotation.set(-0.04, 0, 0);
      this.hero.head.rotation.set(0.04, 0, 0);
      this.setCoverArtPose(Math.max(0, 1.0 - p * 1.6));
      this.setStandingFlexPose(0.25);

      const echoRise = Math.max(0, p - 0.52) * 4.6;
      for (let i = 0; i < this.echoMeshes.length; i++) {
        const em = this.echoMeshes[i];
        em.visible = p < 0.92;
        em.position.y = echoRise * (0.8 + i * 0.25);
        const s = Math.max(0.01, 1.0 - Math.max(0, p - 0.58) * 2.2);
        em.scale.set(s, s, s);
      }

      const angle = THREE.MathUtils.lerp(-0.4, Math.PI * 0.88, p);
      this.scratchCamLocal.set(Math.sin(angle) * 3.3, 1.65 + p * 0.35, -Math.cos(angle) * 3.3);
      this.scratchLookLocal.set(0, 1.36, -0.3);

      if (this.isBeatComplete(4.4, line2)) {
        this.beatIndex = 2;
        this.speakBeat('outro_3', line3);
      }
    } else if (this.beatIndex === 2) {
      // ACT III: Full articulated athletic sprint & rooftop leap
      const p = Math.min(1.0, this.beatElapsed / 5.6);
      this.beatTagEl.textContent = 'EPILOGUE 03 // TOMORROW';
      this.subTextEl.textContent = line3;
      for (const em of this.echoMeshes) em.visible = false;

      this.setCoverArtPose(0);
      if (p < 0.55) {
        const wp = p / 0.55;
        this.hero.root.position.set(0, 0, -0.6 - wp * 5.2);
        this.hero.root.rotation.y = 0;
        solveHumanLocomotionPose(this.hero, wp * Math.PI * 5.5, 0.95, false, false, 0, null, 0.94);
      } else {
        const jp = (p - 0.55) / 0.45;
        this.hero.root.position.set(
          0,
          Math.sin(jp * Math.PI * 0.72) * 3.8 + jp * 0.6,
          -5.8 - jp * 14.5
        );
        solveHumanLocomotionPose(this.hero, 0, 1.0, true, false, 6.0 * (0.5 - jp), null, 0.94);
      }

      this.scratchCamLocal.set(2.4, 1.7 + p * 1.4, -2.6 - p * 3.5);
      this.scratchLookLocal.set(
        this.hero.root.position.x,
        this.hero.root.position.y + 1.15,
        this.hero.root.position.z
      );

      if (this.isBeatComplete(4.4, line3)) {
        this.beatIndex = 3;
        this.speakBeat('outro_4', thought);
      }
    } else {
      // ACT IV: Great final thought
      this.beatTagEl.textContent = 'GHOSTLOOP // FINAL THOUGHT';
      this.subTextEl.textContent = thought;
      if (this.finaleCard.style.display !== 'flex') {
        this.finaleCard.style.display = 'flex';
      }
      const sway = Math.sin(t * 0.35) * 1.4;
      this.scratchCamLocal.set(sway, 3.4, -6.0);
      this.scratchLookLocal.set(0, 5.5, -48.0);
    }
  }
}
