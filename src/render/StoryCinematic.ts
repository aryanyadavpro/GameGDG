import * as THREE from 'three';
import { Materials } from './Materials';

export interface StoryStats {
  time: number;
  rank: string;
  deaths: number;
}

/**
 * Third-person cinematic 3D character story outro played after clearing the final Boss level.
 * Uses prebuilt meshes with zero hot-loop allocations or extra real-time lights.
 */
export class StoryCinematic {
  public readonly camera: THREE.PerspectiveCamera;
  public isActive = false;

  private readonly scene: THREE.Scene;
  private readonly stageGroup: THREE.Group;
  private readonly heroRoot: THREE.Group;
  private readonly heroTorso: THREE.Group;
  private readonly heroHead: THREE.Group;
  private readonly heroRightArm: THREE.Group;
  private readonly heroLeftArm: THREE.Group;
  private readonly heroLeftLeg: THREE.Group;
  private readonly heroRightLeg: THREE.Group;
  private readonly heroScarf: THREE.Mesh;
  private readonly echoMeshes: THREE.Group[] = [];
  private readonly echoMat: THREE.ShaderMaterial;

  private readonly uiRoot: HTMLElement;
  private readonly topBar: HTMLElement;
  private readonly botBar: HTMLElement;
  private readonly subTextEl: HTMLElement;
  private readonly beatTagEl: HTMLElement;
  private readonly finaleCard: HTMLElement;
  private readonly finaleStatsEl: HTMLElement;

  private anchorX = 0;
  private anchorY = 10;
  private anchorZ = -168;
  private elapsed = 0;
  private onComplete?: () => void;

  private readonly scratchCamPos = new THREE.Vector3();
  private readonly scratchLook = new THREE.Vector3();

  constructor(scene: THREE.Scene, onComplete?: () => void) {
    this.scene = scene;
    this.onComplete = onComplete;
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 900);

    this.stageGroup = new THREE.Group();
    this.stageGroup.visible = false;
    this.scene.add(this.stageGroup);

    // 1. Cyber-Hero Protagonist (Ghostrunner Unit G-71)
    this.heroRoot = new THREE.Group();
    this.heroTorso = new THREE.Group();
    this.heroTorso.position.y = 0.96;
    this.heroRoot.add(this.heroTorso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.50, 0.24), Materials.enforcerDarkArmor);
    chest.position.y = 0.25;
    this.heroTorso.add(chest);

    const cyberBlueMat = Materials.playerBoltMat;
    const spineStrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.04), cyberBlueMat);
    spineStrip.position.set(0, 0.26, 0.13);
    this.heroTorso.add(spineStrip);

    // Flowing cyan-edged tactical neck scarf
    this.heroScarf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.025), Materials.tatteredMantle);
    this.heroScarf.position.set(-0.08, 0.34, 0.22);
    this.heroScarf.rotation.x = 0.42;
    this.heroTorso.add(this.heroScarf);

    this.heroHead = new THREE.Group();
    this.heroHead.position.set(0, 0.64, 0);
    this.heroTorso.add(this.heroHead);

    const helm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.145, 0), Materials.enforcerDarkArmor);
    this.heroHead.add(helm);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.055, 0.12), cyberBlueMat);
    visor.position.set(0, 0.01, -0.10);
    this.heroHead.add(visor);

    this.heroRightArm = new THREE.Group();
    this.heroRightArm.position.set(0.28, 0.42, 0);
    const rArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.46, 8), Materials.enforcerDarkArmor);
    rArmMesh.position.y = -0.22;
    this.heroRightArm.add(rArmMesh);
    // Hero's signature Cyber-Katana
    const heroBlade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, 1.05), Materials.katanaBlade);
    heroBlade.position.set(0.02, -0.45, -0.48);
    heroBlade.rotation.x = -0.25;
    this.heroRightArm.add(heroBlade);
    const bladeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.015, 1.06), cyberBlueMat);
    bladeEdge.position.set(0.02, -0.47, -0.48);
    bladeEdge.rotation.x = -0.25;
    this.heroRightArm.add(bladeEdge);
    this.heroTorso.add(this.heroRightArm);

    this.heroLeftArm = new THREE.Group();
    this.heroLeftArm.position.set(-0.28, 0.42, 0);
    const lArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.46, 8), Materials.enforcerDarkArmor);
    lArmMesh.position.y = -0.22;
    this.heroLeftArm.add(lArmMesh);
    this.heroTorso.add(this.heroLeftArm);

    this.heroLeftLeg = new THREE.Group();
    this.heroLeftLeg.position.set(-0.12, 0.92, 0);
    const lLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.88, 0.15), Materials.enforcerDarkArmor);
    lLegMesh.position.y = -0.44;
    this.heroLeftLeg.add(lLegMesh);
    this.heroRoot.add(this.heroLeftLeg);

    this.heroRightLeg = new THREE.Group();
    this.heroRightLeg.position.set(0.12, 0.92, 0);
    const rLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.88, 0.15), Materials.enforcerDarkArmor);
    rLegMesh.position.y = -0.44;
    this.heroRightLeg.add(rLegMesh);
    this.heroRoot.add(this.heroRightLeg);

    this.stageGroup.add(this.heroRoot);

    // 2. Defeated Dread Warden Skull Relic & Shattered Halberd on the floor beside Hero
    const relicGroup = new THREE.Group();
    relicGroup.position.set(1.85, 0.25, -0.6);
    const bossSkull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), Materials.enforcerDarkArmor);
    bossSkull.rotation.set(0.45, -0.7, 0.35);
    relicGroup.add(bossSkull);
    const dimEmber = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), Materials.enforcerRedArmor);
    dimEmber.position.set(-0.22, -0.05, 0.15);
    relicGroup.add(dimEmber);
    const brokenHalberd = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 8), Materials.ribbedCableMetal);
    brokenHalberd.rotation.set(Math.PI * 0.48, 0.4, 0.9);
    brokenHalberd.position.set(0.4, -0.1, 0.5);
    relicGroup.add(brokenHalberd);
    this.stageGroup.add(relicGroup);

    // 3. Holographic Memory Echoes (Act II)
    this.echoMat = Materials.createGhostMaterial(0x00f0ff);
    const echoBodyGeo = new THREE.CapsuleGeometry(0.28, 1.05, 4, 8);
    const offsets = [
      { x: -1.8, z: 1.4 },
      { x: 1.9, z: 1.6 },
      { x: 0.0, z: 2.3 }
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

    // 4. Letterbox Cinema UI & Campaign Finale Overlay (no backdrop-filter)
    this.uiRoot = document.createElement('div');
    this.uiRoot.id = 'story-root';
    this.uiRoot.style.cssText = 'position:fixed;inset:0;z-index:150;display:none;pointer-events:none;font-family:var(--font-ui);';
    this.uiRoot.innerHTML = `
      <div id="story-bar-top" style="position:fixed;top:0;left:0;right:0;height:68px;background:#04070D;border-bottom:1px solid rgba(0,240,255,0.28);display:flex;align-items:center;justify-content:space-between;padding:0 28px;transition:transform 0.5s ease-out;">
        <span id="story-beat-tag" style="font-family:var(--font-mono);font-size:11px;color:#00F0FF;letter-spacing:0.18em;">ARCHIVE // MEMORY SEQUENCE 01</span>
        <button id="story-skip-btn" style="pointer-events:auto;background:rgba(0,240,255,0.12);border:1px solid rgba(0,240,255,0.5);color:#00F0FF;padding:6px 14px;font-family:var(--font-mono);font-size:11px;cursor:pointer;letter-spacing:0.12em;">SKIP STORY [ESC]</button>
      </div>
      <div id="story-bar-bot" style="position:fixed;bottom:0;left:0;right:0;height:88px;background:#04070D;border-top:1px solid rgba(0,240,255,0.28);display:flex;align-items:center;justify-content:center;padding:0 36px;transition:transform 0.5s ease-out;">
        <p id="story-sub" style="margin:0;font-family:var(--font-head);font-size:17px;font-weight:600;color:#E8F1FF;letter-spacing:0.08em;text-align:center;"></p>
      </div>
      <div id="story-finale-card" class="chamfer" style="position:fixed;inset:0;margin:auto;width:460px;height:fit-content;background:rgba(6,12,22,0.94);border:1px solid #00F0FF;padding:28px;display:none;flex-direction:column;align-items:center;gap:14px;pointer-events:auto;text-align:center;">
        <div style="font-family:var(--font-mono);font-size:11px;color:#E6FF00;letter-spacing:0.2em;">PROTOCOL COMPLETE</div>
        <h2 style="margin:0;font-family:var(--font-head);font-size:32px;color:#E8F1FF;letter-spacing:0.14em;text-shadow:0 0 14px rgba(0,240,255,0.55);">GHOSTLOOP ASCENDED</h2>
        <div id="story-finale-stats" style="font-family:var(--font-mono);font-size:13px;color:#8CE8FF;line-height:1.7;"></div>
        <div style="display:flex;gap:10px;margin-top:8px;">
          <button id="story-replay-btn" class="chamfer" style="background:rgba(0,240,255,0.16);border:1px solid #00F0FF;color:#00F0FF;padding:10px 18px;font-family:var(--font-head);font-size:13px;font-weight:700;cursor:pointer;letter-spacing:0.1em;">REPLAY STORY</button>
          <button id="story-exit-btn" class="chamfer" style="background:rgba(230,255,0,0.16);border:1px solid #E6FF00;color:#E6FF00;padding:10px 18px;font-family:var(--font-head);font-size:13px;font-weight:700;cursor:pointer;letter-spacing:0.1em;">CONTINUE MENU</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.uiRoot);

    this.topBar = document.getElementById('story-bar-top')!;
    this.botBar = document.getElementById('story-bar-bot')!;
    this.subTextEl = document.getElementById('story-sub')!;
    this.beatTagEl = document.getElementById('story-beat-tag')!;
    this.finaleCard = document.getElementById('story-finale-card')!;
    this.finaleStatsEl = document.getElementById('story-finale-stats')!;

    document.getElementById('story-skip-btn')!.addEventListener('click', () => this.stop());
    document.getElementById('story-exit-btn')!.addEventListener('click', () => this.stop());
    document.getElementById('story-replay-btn')!.addEventListener('click', () => {
      this.elapsed = 0;
      this.finaleCard.style.display = 'none';
    });

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
    });
  }

  public start(anchorX: number, anchorY: number, anchorZ: number, stats?: StoryStats): void {
    this.anchorX = anchorX;
    this.anchorY = anchorY;
    this.anchorZ = anchorZ;
    this.elapsed = 0;
    this.isActive = true;

    this.stageGroup.position.set(anchorX, anchorY, anchorZ);
    this.stageGroup.visible = true;
    this.uiRoot.style.display = 'block';
    this.topBar.style.transform = 'translateY(0)';
    this.botBar.style.transform = 'translateY(0)';
    this.finaleCard.style.display = 'none';

    if (stats) {
      this.finaleStatsEl.textContent = `CRUCIBLE CLEAR: ${stats.time.toFixed(2)}s  //  RANK ${stats.rank}  //  DEATHS ${stats.deaths}`;
    } else {
      this.finaleStatsEl.textContent = 'HEL-WARDEN DEFEATED  //  DHARMA TOWER LIBERATED';
    }
  }

  public stop(): void {
    if (!this.isActive) return;
    this.isActive = false;
    this.stageGroup.visible = false;
    this.uiRoot.style.display = 'none';
    this.finaleCard.style.display = 'none';
    for (const em of this.echoMeshes) em.visible = false;
    if (this.onComplete) this.onComplete();
  }

  public update(frameDt: number): void {
    if (!this.isActive) return;
    const dt = Math.min(frameDt, 0.05);
    this.elapsed += dt;
    const t = this.elapsed;

    this.echoMat.uniforms.uTime.value = t;
    this.heroScarf.rotation.x = 0.42 + Math.sin(t * 5.2) * 0.14;

    if (t < 4.5) {
      // ACT I: Standing over defeated Hel-Warden relic, blade lowered after decisive strike
      const p = t / 4.5;
      this.beatTagEl.textContent = 'ARCHIVE 01 // THE FALL OF HEL-WARDEN';
      this.subTextEl.textContent = 'ARCHITECT ARCHIVE: "THE CRUCIBLE GUARDIAN IS SILENCED. ONLY YOU REMAIN, G-71."';

      this.heroRoot.position.set(0, 0, 0);
      this.heroRoot.rotation.y = 0.35;
      this.heroTorso.rotation.set(0.10, 0, 0);
      this.heroHead.rotation.set(0.18, -0.35, 0);
      this.heroRightArm.rotation.set(-0.35, 0.25, -0.15);
      this.heroLeftArm.rotation.set(0.15, -0.1, 0.12);
      this.heroLeftLeg.rotation.x = -0.12;
      this.heroRightLeg.rotation.x = 0.14;
      for (const em of this.echoMeshes) em.visible = false;

      // Low dramatic sweep from fallen boss skull up to hero silhouette
      this.scratchCamPos.set(
        this.anchorX + THREE.MathUtils.lerp(2.9, 1.8, p),
        this.anchorY + THREE.MathUtils.lerp(0.65, 1.55, p),
        this.anchorZ + THREE.MathUtils.lerp(-2.2, -3.1, p)
      );
      this.scratchLook.set(this.anchorX + 0.3, this.anchorY + 1.25, this.anchorZ - 0.1);
    } else if (t < 9.5) {
      // ACT II: Echoes of previous deaths appear & salute before dissolving into memory
      const p = (t - 4.5) / 5.0;
      this.beatTagEl.textContent = 'ARCHIVE 02 // ECHOES OF THE LOOP';
      this.subTextEl.textContent = '"EVERY FALL WROTE YOUR REFLEXES. EVERY GHOST CARRIED YOU TO THE SUMMIT."';

      this.heroRoot.position.set(0, 0, -p * 0.6);
      this.heroRoot.rotation.y = THREE.MathUtils.lerp(0.35, 0.0, Math.min(1, p * 2.0));
      this.heroTorso.rotation.set(0.04, 0, 0);
      this.heroHead.rotation.set(-0.04, 0, 0);
      // Sheathe / rest katana horizontally at side
      this.heroRightArm.rotation.set(0.35, 0.1, 0.1);
      this.heroLeftLeg.rotation.x = 0;
      this.heroRightLeg.rotation.x = 0;

      const echoRise = Math.max(0, p - 0.55) * 4.5;
      for (let i = 0; i < this.echoMeshes.length; i++) {
        const em = this.echoMeshes[i];
        em.visible = p < 0.92;
        em.position.y = echoRise * (0.8 + i * 0.25);
        const s = Math.max(0.01, 1.0 - Math.max(0, p - 0.6) * 2.2);
        em.scale.set(s, s, s);
      }

      // Orbit behind hero revealing glowing cyan neural spine & cyber ghosts
      const angle = THREE.MathUtils.lerp(-0.4, Math.PI * 0.85, p);
      this.scratchCamPos.set(
        this.anchorX + Math.sin(angle) * 3.4,
        this.anchorY + 1.65 + p * 0.35,
        this.anchorZ - Math.cos(angle) * 3.4
      );
      this.scratchLook.set(this.anchorX, this.anchorY + 1.35, this.anchorZ - 0.3);
    } else if (t < 15.0) {
      // ACT III: Hero walks to Dharma edge and leaps freely toward the neon skyline!
      const p = (t - 9.5) / 5.5;
      this.beatTagEl.textContent = 'ARCHIVE 03 // BEYOND THE CITADEL';
      this.subTextEl.textContent = '"THE LOOP IS BROKEN. DHARMA TOWER IS YOURS TO RUN FREE."';
      for (const em of this.echoMeshes) em.visible = false;

      if (p < 0.55) {
        const wp = p / 0.55;
        const stride = Math.sin(wp * Math.PI * 4.0) * 0.42;
        this.heroRoot.position.set(0, 0, -0.6 - wp * 4.2);
        this.heroRoot.rotation.y = 0;
        this.heroTorso.rotation.set(0.08, 0, 0);
        this.heroLeftLeg.rotation.x = stride;
        this.heroRightLeg.rotation.x = -stride;
        this.heroRightArm.rotation.set(-stride * 0.6, 0.1, 0.08);
        this.heroLeftArm.rotation.set(stride * 0.6, 0, -0.08);
      } else {
        // Soaring cyber-parkour leap out toward the neon city!
        const jp = (p - 0.55) / 0.45;
        this.heroRoot.position.set(
          0,
          Math.sin(jp * Math.PI * 0.72) * 3.8 + jp * 0.6,
          -4.8 - jp * 14.5
        );
        this.heroTorso.rotation.set(0.52, 0, 0);
        this.heroRightArm.rotation.set(-0.65, -0.35, -0.3);
        this.heroLeftArm.rotation.set(-0.55, 0.25, 0.2);
        this.heroLeftLeg.rotation.x = 0.55;
        this.heroRightLeg.rotation.x = -0.35;
      }

      this.scratchCamPos.set(
        this.anchorX + 2.4,
        this.anchorY + 1.7 + p * 1.4,
        this.anchorZ - 2.6 - p * 3.5
      );
      this.scratchLook.set(
        this.heroRoot.position.x + this.anchorX,
        this.heroRoot.position.y + this.anchorY + 1.15,
        this.heroRoot.position.z + this.anchorZ
      );
    } else {
      // ACT IV: Hold serene skyline overlook & present Campaign Completion Card
      this.beatTagEl.textContent = 'CAMPAIGN FINALE // LIBERATION';
      this.subTextEl.textContent = 'GHOSTLOOP PROTOCOL TERMINATED // FREEDOM ACHIEVED';
      if (this.finaleCard.style.display !== 'flex') {
        this.finaleCard.style.display = 'flex';
      }
      const sway = Math.sin(t * 0.35) * 1.4;
      this.scratchCamPos.set(this.anchorX + sway, this.anchorY + 3.4, this.anchorZ - 6.0);
      this.scratchLook.set(this.anchorX, this.anchorY + 5.5, this.anchorZ - 48.0);
    }

    this.camera.position.copy(this.scratchCamPos);
    this.camera.lookAt(this.scratchLook);
  }
}
