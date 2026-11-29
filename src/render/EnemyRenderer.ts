import * as THREE from 'three';
import { World } from '../sim/World';
import { EnemyEntity, EnemyState } from '../sim/Enemies';
import { Materials } from './Materials';
import { EventBus } from '../core/EventBus';
import { MathUtil } from '../core/MathUtil';

interface SwordsmanVisual {
  root: THREE.Group;
  torso: THREE.Group;
  rightArm: THREE.Group;
  leftArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  telegraphRing: THREE.Mesh;
  slashArc: THREE.Mesh;
}

interface DroneVisual {
  root: THREE.Group;
  body: THREE.Group;
  telegraphRing: THREE.Mesh;
}

const MAX_SPARKS = 256;

export class EnemyRenderer {
  private readonly scene: THREE.Scene;
  private readonly swordsmen = new Map<string, SwordsmanVisual>();
  private readonly drones = new Map<string, DroneVisual>();
  private readonly boltMeshes: THREE.Mesh[] = [];

  // Shared geometries for swordsmen & drones (minimal GPU footprint)
  private readonly torsoGeo = new THREE.BoxGeometry(0.46, 0.56, 0.28);
  private readonly chestStrapGeo = new THREE.BoxGeometry(0.48, 0.10, 0.30);
  private readonly headGeo = new THREE.SphereGeometry(0.16, 10, 8);
  private readonly visorGeo = new THREE.BoxGeometry(0.24, 0.09, 0.14);
  private readonly crestGeo = new THREE.BoxGeometry(0.055, 0.14, 0.28);
  private readonly respGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.11, 8);
  private readonly pauldronGeo = new THREE.BoxGeometry(0.22, 0.16, 0.24);
  private readonly limbGeo = new THREE.BoxGeometry(0.13, 0.42, 0.14);
  private readonly shinStripGeo = new THREE.BoxGeometry(0.03, 0.30, 0.03);
  private readonly thighStrapGeo = new THREE.BoxGeometry(0.15, 0.06, 0.16);
  private readonly hiltGeo = new THREE.CylinderGeometry(0.018, 0.016, 0.26, 8);
  private readonly tsubaGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.012, 12);
  private readonly swordSpineGeo = new THREE.BoxGeometry(0.02, 0.035, 1.05);
  private readonly swordEdgeGeo = new THREE.BoxGeometry(0.008, 0.014, 1.06);
  private readonly ringGeo = new THREE.TorusGeometry(0.55, 0.025, 6, 20);
  private readonly slashArcGeo = new THREE.RingGeometry(0.65, 1.15, 20, 1, -0.5, Math.PI * 0.9);
  private readonly slashArcMat = new THREE.MeshBasicMaterial({
    color: 0xff2848,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  private readonly telegraphMat = new THREE.MeshBasicMaterial({
    color: 0xff2e88,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide
  });

  // Pooled GPU-instanced spark/shard particles
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparkPos = new Float32Array(MAX_SPARKS * 3);
  private readonly sparkVel = new Float32Array(MAX_SPARKS * 3);
  private readonly sparkLife = new Float32Array(MAX_SPARKS);
  private readonly sparkMaxLife = new Float32Array(MAX_SPARKS);
  private sparkCursor = 0;
  private readonly scratchDummy = new THREE.Object3D();
  private readonly scratchColor = new THREE.Color();
  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Preallocate 64 high-visibility plasma bolt meshes (glowing shell + bright white hot core)
    const boltGeo = new THREE.BoxGeometry(0.24, 0.24, 1.15);
    const coreGeo = new THREE.SphereGeometry(0.20, 8, 8);
    for (let i = 0; i < 64; i++) {
      const m = new THREE.Mesh(boltGeo, Materials.enemyBoltMat);
      const core = new THREE.Mesh(coreGeo, Materials.boltCoreMat);
      core.position.set(0, 0, 0.35);
      m.add(core);
      m.visible = false;
      this.scene.add(m);
      this.boltMeshes.push(m);
    }

    // Preallocate 256 instanced spark/glass-shard particles (1 draw call!)
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.35);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;
    this.scratchDummy.scale.set(0, 0, 0);
    this.scratchDummy.updateMatrix();
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkMesh.setMatrixAt(i, this.scratchDummy.matrix);
      this.sparkMesh.setColorAt(i, this.scratchColor.setHex(0xff2e88));
    }
    this.scene.add(this.sparkMesh);

    this.setupEvents();
  }

  private setupEvents(): void {
    EventBus.on('EnemyKilled', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, p.wasParry ? 0xe6ff00 : 0xff2e88, 24, 11.0);
    });
    EventBus.on('DeflectTriggered', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, 0x00f0ff, 20, 13.0);
    });
    EventBus.on('BlockClashed', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, 0xffaa20, 22, 12.0);
    });
    EventBus.on('GlassBroken', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, 0x88f4ff, 28, 10.0);
    });
  }

  public clear(): void {
    for (const vis of this.swordsmen.values()) {
      this.scene.remove(vis.root);
    }
    this.swordsmen.clear();
    for (const vis of this.drones.values()) {
      this.scene.remove(vis.root);
    }
    this.drones.clear();
    for (const b of this.boltMeshes) {
      b.visible = false;
    }
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number, count: number, speed: number): void {
    this.scratchColor.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;

      const a = (i / count) * Math.PI * 2 + (idx % 7) * 0.25;
      const pitch = ((idx % 5) - 2) * 0.45;
      const spd = speed * (0.45 + ((idx * 37) % 10) * 0.08);

      this.sparkPos[idx * 3 + 0] = x;
      this.sparkPos[idx * 3 + 1] = y;
      this.sparkPos[idx * 3 + 2] = z;
      this.sparkVel[idx * 3 + 0] = Math.cos(a) * Math.cos(pitch) * spd;
      this.sparkVel[idx * 3 + 1] = Math.sin(pitch) * spd + 3.0;
      this.sparkVel[idx * 3 + 2] = Math.sin(a) * Math.cos(pitch) * spd;
      this.sparkMaxLife[idx] = 0.42;
      this.sparkLife[idx] = 0.42;
      this.sparkMesh.setColorAt(idx, this.scratchColor);
    }
    if (this.sparkMesh.instanceColor) {
      this.sparkMesh.instanceColor.needsUpdate = true;
    }
  }

  public build(world: World): void {
    for (const e of world.enemies.enemies) {
      if (e.type === 'swordsman') {
        const vis = this.createSwordsmanMesh();
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        this.scene.add(vis.root);
        this.swordsmen.set(e.id, vis);
      } else {
        const vis = this.createDroneMesh();
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        this.scene.add(vis.root);
        this.drones.set(e.id, vis);
      }
    }
  }

  private createSwordsmanMesh(): SwordsmanVisual {
    const root = new THREE.Group();
    const torso = new THREE.Group();
    torso.position.y = 0.95;
    root.add(torso);

    // Armored Torso + Yellow Tactical Hazard Straps (Screenshot 3 exact look)
    const chest = new THREE.Mesh(this.torsoGeo, Materials.enforcerDarkArmor);
    chest.position.y = 0.22;
    torso.add(chest);

    const strap = new THREE.Mesh(this.chestStrapGeo, Materials.enforcerYellowAccent);
    strap.position.set(0, 0.30, 0);
    strap.rotation.z = 0.28;
    torso.add(strap);

    const belt = new THREE.Mesh(this.chestStrapGeo, Materials.enforcerYellowAccent);
    belt.position.set(0, -0.02, 0);
    torso.add(belt);

    // Head + Glowing Amber Visor + Red Mohawk Crest + Respirator Canisters
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.62, 0);
    torso.add(headGroup);

    const helmet = new THREE.Mesh(this.headGeo, Materials.enforcerDarkArmor);
    headGroup.add(helmet);

    const visor = new THREE.Mesh(this.visorGeo, Materials.enforcerVisorGlow);
    visor.position.set(0, 0.02, -0.10);
    headGroup.add(visor);

    const crest = new THREE.Mesh(this.crestGeo, Materials.enforcerRedArmor);
    crest.position.set(0, 0.16, 0.02);
    headGroup.add(crest);

    const respL = new THREE.Mesh(this.respGeo, Materials.darkMetalPipe);
    respL.rotation.x = Math.PI * 0.5;
    respL.position.set(-0.075, -0.07, -0.13);
    headGroup.add(respL);

    const respR = new THREE.Mesh(this.respGeo, Materials.darkMetalPipe);
    respR.rotation.x = Math.PI * 0.5;
    respR.position.set(0.075, -0.07, -0.13);
    headGroup.add(respR);

    // Asymmetric Rust-Red Left Shoulder Pauldron + Dark Right Pauldron
    const leftPauldron = new THREE.Mesh(this.pauldronGeo, Materials.enforcerRedArmor);
    leftPauldron.position.set(-0.32, 0.44, 0);
    leftPauldron.rotation.z = 0.22;
    torso.add(leftPauldron);

    const rightPauldron = new THREE.Mesh(this.pauldronGeo, Materials.enforcerDarkArmor);
    rightPauldron.position.set(0.32, 0.44, 0);
    rightPauldron.rotation.z = -0.22;
    torso.add(rightPauldron);

    // Right Sword Arm + Glowing Cyber-Katana
    const rightArm = new THREE.Group();
    rightArm.position.set(0.31, 0.38, 0);
    torso.add(rightArm);

    const rUpper = new THREE.Mesh(this.limbGeo, Materials.enforcerDarkArmor);
    rUpper.position.set(0.02, -0.22, -0.08);
    rUpper.rotation.x = 0.5;
    rightArm.add(rUpper);

    const rStripe = new THREE.Mesh(this.thighStrapGeo, Materials.enforcerYellowAccent);
    rStripe.position.set(0.02, -0.16, -0.04);
    rightArm.add(rStripe);

    const swordGroup = new THREE.Group();
    swordGroup.position.set(0.03, -0.38, -0.24);
    swordGroup.rotation.set(-0.35, 0.18, 0.05);
    rightArm.add(swordGroup);

    const hilt = new THREE.Mesh(this.hiltGeo, Materials.tsukaWrap);
    hilt.rotation.x = Math.PI * 0.5;
    swordGroup.add(hilt);

    const tsuba = new THREE.Mesh(this.tsubaGeo, Materials.enforcerDarkArmor);
    tsuba.rotation.x = Math.PI * 0.5;
    tsuba.position.set(0, 0, -0.14);
    swordGroup.add(tsuba);

    const spine = new THREE.Mesh(this.swordSpineGeo, Materials.enforcerDarkArmor);
    spine.position.set(0, 0.01, -0.68);
    swordGroup.add(spine);

    const edge = new THREE.Mesh(this.swordEdgeGeo, Materials.enforcerCrimsonTrim);
    edge.position.set(0, -0.015, -0.68);
    swordGroup.add(edge);

    // Left Arm in Guard Pose
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.31, 0.38, 0);
    torso.add(leftArm);

    const lUpper = new THREE.Mesh(this.limbGeo, Materials.enforcerDarkArmor);
    lUpper.position.set(-0.02, -0.22, -0.10);
    lUpper.rotation.set(0.75, 0, -0.2);
    leftArm.add(lUpper);

    // Legs with Yellow Thigh Straps & Glowing Crimson Shin Trim
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.14, 0.88, 0);
    root.add(leftLeg);

    const lThigh = new THREE.Mesh(this.limbGeo, Materials.enforcerDarkArmor);
    lThigh.position.y = -0.22;
    leftLeg.add(lThigh);
    const lStrap = new THREE.Mesh(this.thighStrapGeo, Materials.enforcerYellowAccent);
    lStrap.position.y = -0.20;
    leftLeg.add(lStrap);
    const lShin = new THREE.Mesh(this.limbGeo, Materials.enforcerDarkArmor);
    lShin.position.y = -0.65;
    leftLeg.add(lShin);
    const lTrim = new THREE.Mesh(this.shinStripGeo, Materials.enforcerCrimsonTrim);
    lTrim.position.set(0, -0.65, -0.075);
    leftLeg.add(lTrim);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.14, 0.88, 0);
    root.add(rightLeg);

    const rThigh = new THREE.Mesh(this.limbGeo, Materials.enforcerDarkArmor);
    rThigh.position.y = -0.22;
    rightLeg.add(rThigh);
    const rStrap = new THREE.Mesh(this.thighStrapGeo, Materials.enforcerYellowAccent);
    rStrap.position.y = -0.20;
    rightLeg.add(rStrap);
    const rShin = new THREE.Mesh(this.limbGeo, Materials.enforcerDarkArmor);
    rShin.position.y = -0.65;
    rightLeg.add(rShin);
    const rTrim = new THREE.Mesh(this.shinStripGeo, Materials.enforcerCrimsonTrim);
    rTrim.position.set(0, -0.65, -0.075);
    rightLeg.add(rTrim);

    // Telegraph & Slash VFX attached to Swordsman
    const telegraphRing = new THREE.Mesh(this.ringGeo, this.telegraphMat);
    telegraphRing.position.set(0, 1.25, -0.15);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    const slashArc = new THREE.Mesh(this.slashArcGeo, this.slashArcMat);
    slashArc.position.set(0, 1.15, -0.75);
    slashArc.rotation.set(Math.PI * 0.45, 0, -0.35);
    slashArc.visible = false;
    root.add(slashArc);

    return { root, torso, rightArm, leftArm, leftLeg, rightLeg, telegraphRing, slashArc };
  }

  private createDroneMesh(): DroneVisual {
    const root = new THREE.Group();
    const body = new THREE.Group();
    body.scale.set(1.35, 1.35, 1.35);
    root.add(body);

    const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), Materials.enforcerDarkArmor);
    hull.scale.set(1.25, 0.72, 1.35);
    body.add(hull);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 10), Materials.enforcerVisorGlow);
    eye.position.set(0, 0, -0.45);
    body.add(eye);

    const wingGeo = new THREE.BoxGeometry(1.05, 0.09, 0.28);
    const wings = new THREE.Mesh(wingGeo, Materials.enforcerRedArmor);
    body.add(wings);

    const telegraphRing = new THREE.Mesh(this.ringGeo, this.telegraphMat);
    telegraphRing.position.set(0, 0, -0.52);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    return { root, body, telegraphRing };
  }

  public update(world: World, alpha: number, frameDt: number): void {
    const dt = Math.min(frameDt, 0.05);
    this.elapsed += dt;

    // 1. Update Enemy Visuals
    for (let i = 0; i < world.enemies.enemies.length; i++) {
      const e = world.enemies.enemies[i];
      if (e.type === 'swordsman') {
        const vis = this.swordsmen.get(e.id);
        if (vis) this.updateSwordsmanVisual(e, vis, alpha);
      } else {
        const vis = this.drones.get(e.id);
        if (vis) this.updateDroneVisual(e, vis, alpha);
      }
    }

    // 2. Update Pooled Projectiles
    const projs = world.enemies.projectiles;
    for (let i = 0; i < projs.length; i++) {
      const p = projs[i];
      const m = this.boltMeshes[i];
      if (p.active) {
        m.visible = true;
        const x = MathUtil.lerp(p.prevPosX, p.posX, alpha);
        const y = MathUtil.lerp(p.prevPosY, p.posY, alpha);
        const z = MathUtil.lerp(p.prevPosZ, p.posZ, alpha);
        m.position.set(x, y, z);
        m.lookAt(x + p.velX, y + p.velY, z + p.velZ);
        m.material = p.owner === 0 ? Materials.playerBoltMat : Materials.enemyBoltMat;
      } else {
        m.visible = false;
      }
    }

    // 3. Update Pooled GPU-Instanced Sparks / Shards
    let needsMatrixUpdate = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const life = this.sparkLife[i];
      if (life > 0) {
        needsMatrixUpdate = true;
        const nextLife = life - dt;
        this.sparkLife[i] = nextLife;
        if (nextLife <= 0) {
          this.scratchDummy.scale.set(0, 0, 0);
          this.scratchDummy.updateMatrix();
          this.sparkMesh.setMatrixAt(i, this.scratchDummy.matrix);
        } else {
          const i3 = i * 3;
          this.sparkVel[i3 + 1] -= 22.0 * dt;
          this.sparkPos[i3 + 0] += this.sparkVel[i3 + 0] * dt;
          this.sparkPos[i3 + 1] += this.sparkVel[i3 + 1] * dt;
          this.sparkPos[i3 + 2] += this.sparkVel[i3 + 2] * dt;

          const s = nextLife / this.sparkMaxLife[i];
          this.scratchDummy.position.set(this.sparkPos[i3], this.sparkPos[i3 + 1], this.sparkPos[i3 + 2]);
          this.scratchDummy.lookAt(
            this.sparkPos[i3] + this.sparkVel[i3],
            this.sparkPos[i3 + 1] + this.sparkVel[i3 + 1],
            this.sparkPos[i3 + 2] + this.sparkVel[i3 + 2]
          );
          this.scratchDummy.scale.set(s, s, s);
          this.scratchDummy.updateMatrix();
          this.sparkMesh.setMatrixAt(i, this.scratchDummy.matrix);
        }
      }
    }
    if (needsMatrixUpdate) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateSwordsmanVisual(e: EnemyEntity, vis: SwordsmanVisual, alpha: number): void {
    if (e.state === EnemyState.Dead) {
      vis.root.visible = false;
      return;
    }
    vis.root.visible = true;

    const x = MathUtil.lerp(e.prevPosX, e.posX, alpha);
    const y = MathUtil.lerp(e.prevPosY, e.posY, alpha);
    const z = MathUtil.lerp(e.prevPosZ, e.posZ, alpha);
    vis.root.position.set(x, y, z);
    vis.root.rotation.y = e.yaw;

    vis.telegraphRing.visible = false;
    vis.slashArc.visible = false;

    if (e.state === EnemyState.Idle || e.state === EnemyState.Alert) {
      const stride = e.state === EnemyState.Alert ? Math.sin(this.elapsed * 10.0 + e.index) * 0.35 : 0;
      vis.torso.position.y = 0.95 + Math.sin(this.elapsed * 3.0 + e.index) * 0.025;
      vis.torso.rotation.x = e.state === EnemyState.Alert ? 0.14 : 0.04;
      vis.rightArm.rotation.set(0.15, -0.2, 0.12);
      vis.leftArm.rotation.set(-0.2, 0.25, -0.15);
      vis.leftLeg.rotation.x = stride;
      vis.rightLeg.rotation.x = -stride;
    } else if (e.state === EnemyState.Telegraph) {
      // Deep samurai crouch + overhead sword windup + flashing crimson telegraph ring
      const t = Math.min(1.0, e.stateTicks / 30.0);
      vis.torso.position.y = 0.80;
      vis.torso.rotation.x = 0.32;
      vis.rightArm.rotation.set(-2.1 * t, -0.35, -0.65);
      vis.leftArm.rotation.set(0.4, 0.4, 0);
      vis.leftLeg.rotation.x = -0.35;
      vis.rightLeg.rotation.x = 0.4;

      vis.telegraphRing.visible = true;
      const pulse = 1.4 - t * 0.8;
      vis.telegraphRing.scale.set(pulse, pulse, pulse);
      vis.telegraphRing.rotation.z = this.elapsed * 8.0;
    } else if (e.state === EnemyState.Attack) {
      // Explosive forward slash arc
      const t = Math.min(1.0, e.stateTicks / 10.0);
      vis.torso.position.y = 0.88;
      vis.torso.rotation.x = 0.42;
      vis.rightArm.rotation.set(THREE.MathUtils.lerp(-2.1, 1.05, t), 0.55, 0.45);
      vis.leftLeg.rotation.x = -0.5;
      vis.rightLeg.rotation.x = 0.55;
      vis.slashArc.visible = e.stateTicks >= 2 && e.stateTicks <= 11;
    } else if (e.state === EnemyState.Recover) {
      vis.torso.position.y = 0.92;
      vis.torso.rotation.x = 0.18;
      vis.rightArm.rotation.set(0.55, 0.3, 0.2);
      vis.leftLeg.rotation.x = 0;
      vis.rightLeg.rotation.x = 0;
    }
  }

  private updateDroneVisual(e: EnemyEntity, vis: DroneVisual, alpha: number): void {
    if (e.state === EnemyState.Dead) {
      vis.root.visible = false;
      return;
    }
    vis.root.visible = true;

    const x = MathUtil.lerp(e.prevPosX, e.posX, alpha);
    const y = MathUtil.lerp(e.prevPosY, e.posY, alpha) + Math.sin(this.elapsed * 3.5 + e.index) * 0.16;
    const z = MathUtil.lerp(e.prevPosZ, e.posZ, alpha);
    vis.root.position.set(x, y, z);
    vis.root.rotation.y = e.yaw;

    if (e.state === EnemyState.Telegraph) {
      vis.telegraphRing.visible = true;
      const t = Math.min(1.0, e.stateTicks / 30.0);
      const s = 1.3 - t * 0.85;
      vis.telegraphRing.scale.set(s, s, s);
      vis.telegraphRing.rotation.z = this.elapsed * 9.0;
    } else {
      vis.telegraphRing.visible = false;
    }
  }
}
