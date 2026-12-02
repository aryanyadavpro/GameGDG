import * as THREE from 'three';
import { Player } from '../sim/Player';
import { PlayerState } from '../sim/PlayerStates';
import { Materials } from './Materials';

/**
 * First-person articulated Cyber-Rail Carbine viewmodel & pooled world-space laser tracer.
 * - Matches Gunner 28.0 m max range raycast with zero hot-loop allocations.
 * - Renders crisp barrel recoil, dry-fire click tremor, guard brace & close bash swing.
 */
export class GunnerWeapon {
  public readonly group = new THREE.Group();
  public readonly gunRoot = new THREE.Group();
  public readonly tracerGroup = new THREE.Group();

  private readonly muzzlePoint = new THREE.Object3D();
  private readonly tracerBeam: THREE.Mesh;
  private readonly impactSpark: THREE.Mesh;
  private readonly muzzleFlash: THREE.Mesh;
  private readonly coilMat: THREE.MeshBasicMaterial;

  private readonly tmpStart = new THREE.Vector3();
  private readonly tmpEnd = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3(0, 1, 0);

  private recoilT = 0;
  private dryFireT = 0;
  private tracerTimer = 0;
  private bobTime = 0;
  private bashTimer = 0;

  constructor(worldScene: THREE.Scene) {
    this.group.position.set(0.28, -0.28, -0.46);
    this.gunRoot.rotation.set(0.04, -0.04, 0.02);
    this.group.add(this.gunRoot);

    this.coilMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });

    // Sculpted receiver, rail shroud, holo-optic & vertical foregrip
    const receiverGeo = new THREE.BoxGeometry(0.056, 0.072, 0.44);
    const receiver = new THREE.Mesh(receiverGeo, Materials.enforcerDarkArmor);
    this.gunRoot.add(receiver);

    const upperShroud = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.036, 0.48), Materials.heroChromeMat);
    upperShroud.position.set(0, 0.042, -0.05);
    this.gunRoot.add(upperShroud);

    const barrelCore = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.46, 12), Materials.heroChromeMat);
    barrelCore.rotation.x = Math.PI * 0.5;
    barrelCore.position.set(0, 0.015, -0.34);
    this.gunRoot.add(barrelCore);

    const coilStrip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.012, 0.36), this.coilMat);
    coilStrip.position.set(0, 0.048, -0.18);
    this.gunRoot.add(coilStrip);

    const holoFrame = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.08), Materials.enforcerDarkArmor);
    holoFrame.position.set(0, 0.078, 0.02);
    this.gunRoot.add(holoFrame);

    const holoReticle = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.022), this.coilMat);
    holoReticle.position.set(0, 0.080, 0.02);
    this.gunRoot.add(holoReticle);

    const magMesh = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.125, 0.058), Materials.ammoPickupAmber);
    magMesh.position.set(0, -0.085, -0.06);
    magMesh.rotation.x = 0.20;
    this.gunRoot.add(magMesh);

    const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.11, 10), Materials.enforcerDarkArmor);
    foregrip.position.set(0, -0.075, -0.24);
    foregrip.rotation.x = -0.15;
    this.gunRoot.add(foregrip);

    // Armored right gauntlet + left support palm
    const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.066, 0.11), Materials.heroJacketMat);
    rightHand.position.set(0.0, -0.055, 0.12);
    this.gunRoot.add(rightHand);

    const leftSupport = new THREE.Mesh(new THREE.BoxGeometry(0.070, 0.058, 0.095), Materials.enforcerRedArmor);
    leftSupport.position.set(-0.045, -0.070, -0.23);
    this.gunRoot.add(leftSupport);

    this.muzzlePoint.position.set(0, 0.02, -0.58);
    this.gunRoot.add(this.muzzlePoint);

    this.muzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), Materials.ammoPickupAmber);
    this.muzzleFlash.position.copy(this.muzzlePoint.position);
    this.muzzleFlash.visible = false;
    this.gunRoot.add(this.muzzleFlash);

    // Pooled world-space tracer + impact spark (zero hot-loop allocations)
    const beamGeo = new THREE.CylinderGeometry(0.022, 0.036, 1.0, 8, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.tracerBeam = new THREE.Mesh(beamGeo, beamMat);
    this.tracerBeam.visible = false;
    this.tracerGroup.add(this.tracerBeam);

    this.impactSpark = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({
        color: 0xffb822,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.impactSpark.visible = false;
    this.tracerGroup.add(this.impactSpark);

    worldScene.add(this.tracerGroup);
  }

  public triggerShot(
    originX: number,
    originY: number,
    originZ: number,
    endX: number,
    endY: number,
    endZ: number,
    hit: boolean
  ): void {
    this.recoilT = 1.0;
    this.tracerTimer = 0.085;
    this.muzzleFlash.visible = true;
    this.muzzleFlash.rotation.z += 1.1;

    this.muzzlePoint.getWorldPosition(this.tmpStart);
    // Fallback if camera hasn't flushed matrix yet
    if (this.tmpStart.lengthSq() < 1e-4) {
      this.tmpStart.set(originX, originY - 0.14, originZ);
    }
    this.tmpEnd.set(endX, endY, endZ);
    this.tmpDir.subVectors(this.tmpEnd, this.tmpStart);
    const len = Math.max(0.2, this.tmpDir.length());
    this.tmpDir.divideScalar(len);

    this.tmpMid.addVectors(this.tmpStart, this.tmpEnd).multiplyScalar(0.5);
    this.tracerBeam.position.copy(this.tmpMid);
    this.tracerBeam.scale.set(1, len, 1);
    this.tracerBeam.quaternion.setFromUnitVectors(this.upVec, this.tmpDir);
    this.tracerBeam.visible = true;

    this.impactSpark.position.copy(this.tmpEnd);
    this.impactSpark.scale.setScalar(hit ? 1.55 : 0.75);
    this.impactSpark.visible = true;
  }

  public triggerEmpty(): void {
    this.dryFireT = 1.0;
  }

  public triggerBash(): void {
    this.bashTimer = 0.22;
  }

  public update(dt: number, player: Player): void {
    const isGunner = player.heroClass === 'gunner';
    this.group.visible = isGunner;
    if (!isGunner) {
      this.tracerBeam.visible = false;
      this.impactSpark.visible = false;
      this.muzzleFlash.visible = false;
      return;
    }

    // Glow amber/red when out of ammo, bright cyan when charged
    if (player.ammo <= 0) {
      this.coilMat.color.setHex(0xff3850);
    } else if (player.ammo <= 3) {
      this.coilMat.color.setHex(0xffb822);
    } else {
      this.coilMat.color.setHex(0x00f0ff);
    }

    if (this.tracerTimer > 0) {
      this.tracerTimer -= dt;
      const u = Math.max(0, this.tracerTimer / 0.085);
      (this.tracerBeam.material as THREE.MeshBasicMaterial).opacity = u * 0.92;
      (this.impactSpark.material as THREE.MeshBasicMaterial).opacity = u;
      this.muzzleFlash.visible = u > 0.45;
      if (this.tracerTimer <= 0) {
        this.tracerBeam.visible = false;
        this.impactSpark.visible = false;
        this.muzzleFlash.visible = false;
      }
    }

    const speed = Math.hypot(player.velX, player.velZ);
    if (player.isGrounded && speed > 1.2) {
      this.bobTime += dt * Math.min(18, speed * 0.92);
    } else {
      this.bobTime += dt * 1.4;
    }

    const bobAmp = player.isGrounded ? Math.min(0.020, speed * 0.0014) : 0.005;
    let tx = 0.28 + Math.cos(this.bobTime * 0.5) * bobAmp;
    let ty = -0.28 + Math.sin(this.bobTime) * bobAmp;
    let tz = -0.46;
    let rx = 0.04;
    let ry = -0.04;
    let rz = 0.02;

    if (player.state === PlayerState.WallRun) {
      rz += player.wallNormalX !== 0 ? 0.14 : -0.14;
    }

    if (this.recoilT > 0) {
      const k = this.recoilT * this.recoilT;
      tz += k * 0.095;
      rx += k * 0.24;
      this.recoilT = Math.max(0, this.recoilT - dt * 7.5);
    }

    if (this.dryFireT > 0) {
      tx += Math.sin(this.dryFireT * 28.0) * 0.012;
      rz += 0.08 * this.dryFireT;
      this.dryFireT = Math.max(0, this.dryFireT - dt * 6.0);
    }

    if (this.bashTimer > 0) {
      const p = 1.0 - this.bashTimer / 0.22;
      const swing = Math.sin(p * Math.PI);
      tx -= swing * 0.22;
      tz -= swing * 0.16;
      ry += swing * 0.78;
      this.bashTimer = Math.max(0, this.bashTimer - dt);
    } else if (player.isBlocking) {
      // Tactical Guard / Brace alignment
      tx = 0.21;
      ty = -0.23;
      ry = 0.22;
      rz = -0.18;
    }

    const blend = Math.min(1, dt * 18);
    this.group.position.x += (tx - this.group.position.x) * blend;
    this.group.position.y += (ty - this.group.position.y) * blend;
    this.group.position.z += (tz - this.group.position.z) * blend;
    this.gunRoot.rotation.x += (rx - this.gunRoot.rotation.x) * blend;
    this.gunRoot.rotation.y += (ry - this.gunRoot.rotation.y) * blend;
    this.gunRoot.rotation.z += (rz - this.gunRoot.rotation.z) * blend;
  }
}
