import * as THREE from 'three';
import { HeroClass } from '../sim/PlayerStates';
import { SpatialGrid } from '../sim/Grid';
import {
  ArticulatedGhostRig,
  applyHumanoidFootPlantIK,
  createRemoteRunnerRig,
  solveHumanLocomotionPose
} from './HeroModel';
import { RemoteStatePacket } from '../net/Protocol';
import { World } from '../sim/World';

interface RemoteRunnerEntry {
  id: string;
  name: string;
  heroClass: HeroClass;
  mapId: string;
  trimHex: number;
  rig: ArticulatedGhostRig;
  labelSprite: THREE.Sprite;
  labelTex: THREE.CanvasTexture;
  tracerMesh: THREE.Mesh;
  tracerTimer: number;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  targetYaw: number;
  pState: string;
  wallSide: 'left' | 'right' | null;
  gaitPhase: number;
  slashTimer: number;
  slashStyle: number;
  blocking: boolean;
  hp: number;
  lastHeardMs: number;
}

/**
 * Renders live remote multiplayer Blade/Gunner teammates & rivals sharing the same map,
 * using articulated 3D human locomotion + IK, floating name badges, pooled laser tracers,
 * Co-op switch-pad sync, and Duel PvP hit checks.
 */
export class RemoteRunnerRenderer {
  public readonly group = new THREE.Group();
  private readonly runners = new Map<string, RemoteRunnerEntry>();
  private readonly sharedBeamGeo = new THREE.CylinderGeometry(0.025, 0.038, 1.0, 6, 1, true);
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly tmpStart = new THREE.Vector3();
  private readonly tmpEnd = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();

  private createNameSprite(name: string, heroClass: HeroClass, trimHex: number): { sprite: THREE.Sprite; tex: THREE.CanvasTexture } {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 64);

    const hexStr = '#' + trimHex.toString(16).padStart(6, '0');
    ctx.fillStyle = 'rgba(6, 12, 22, 0.84)';
    ctx.fillRect(8, 8, 240, 46);
    ctx.strokeStyle = hexStr;
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 240, 46);

    ctx.fillStyle = '#E8F1FF';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const roleTag = heroClass === 'gunner' ? 'GUN' : 'BLD';
    ctx.fillText(`${name.slice(0, 10)} [${roleTag}]`, 128, 32);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.9, 0.48, 1);
    sprite.position.set(0, 2.25, 0);
    return { sprite, tex };
  }

  public clear(): void {
    for (const entry of this.runners.values()) {
      this.group.remove(entry.rig.root);
      this.group.remove(entry.tracerMesh);
      entry.labelTex.dispose();
      (entry.labelSprite.material as THREE.SpriteMaterial).dispose();
      (entry.tracerMesh.material as THREE.MeshBasicMaterial).dispose();
    }
    this.runners.clear();
  }

  public ingestState(pkt: RemoteStatePacket): void {
    const now = performance.now();
    let entry = this.runners.get(pkt.id);
    if (!entry || entry.heroClass !== pkt.heroClass) {
      if (entry) {
        this.group.remove(entry.rig.root);
        this.group.remove(entry.tracerMesh);
        entry.labelTex.dispose();
        (entry.labelSprite.material as THREE.SpriteMaterial).dispose();
        (entry.tracerMesh.material as THREE.MeshBasicMaterial).dispose();
      }
      const rig = createRemoteRunnerRig(pkt.heroClass, pkt.trimHex);
      const { sprite, tex } = this.createNameSprite(pkt.name, pkt.heroClass, pkt.trimHex);
      rig.root.add(sprite);

      const tracerMat = new THREE.MeshBasicMaterial({
        color: pkt.trimHex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const tracerMesh = new THREE.Mesh(this.sharedBeamGeo, tracerMat);
      tracerMesh.visible = false;
      this.group.add(rig.root);
      this.group.add(tracerMesh);

      entry = {
        id: pkt.id,
        name: pkt.name,
        heroClass: pkt.heroClass,
        mapId: pkt.mapId,
        trimHex: pkt.trimHex,
        rig,
        labelSprite: sprite,
        labelTex: tex,
        tracerMesh,
        tracerTimer: 0,
        x: pkt.x,
        y: pkt.y,
        z: pkt.z,
        targetX: pkt.x,
        targetY: pkt.y,
        targetZ: pkt.z,
        vx: pkt.vx,
        vy: pkt.vy,
        vz: pkt.vz,
        yaw: pkt.yaw,
        targetYaw: pkt.yaw,
        pState: pkt.pState,
        wallSide: pkt.wallSide,
        gaitPhase: 0,
        slashTimer: 0,
        slashStyle: 0,
        blocking: pkt.blocking,
        hp: pkt.hp,
        lastHeardMs: now
      };
      this.runners.set(pkt.id, entry);
    }

    entry.mapId = pkt.mapId;
    entry.targetX = pkt.x;
    entry.targetY = pkt.y;
    entry.targetZ = pkt.z;
    entry.vx = pkt.vx;
    entry.vy = pkt.vy;
    entry.vz = pkt.vz;
    entry.targetYaw = pkt.yaw;
    entry.pState = pkt.pState;
    entry.wallSide = pkt.wallSide;
    entry.blocking = pkt.blocking;
    entry.hp = pkt.hp;
    entry.lastHeardMs = now;

    if (pkt.slashing && entry.slashTimer <= 0.04) {
      entry.slashTimer = 0.22;
      entry.slashStyle = pkt.slashStyle;
    }
    if (pkt.shooting && pkt.heroClass === 'gunner') {
      entry.tracerTimer = 0.095;
      this.tmpStart.set(pkt.x, pkt.y + 1.38, pkt.z);
      this.tmpEnd.set(pkt.shotEndX, pkt.shotEndY, pkt.shotEndZ);
      this.tmpDir.subVectors(this.tmpEnd, this.tmpStart);
      const len = Math.max(0.2, this.tmpDir.length());
      this.tmpDir.divideScalar(len);
      this.tmpMid.addVectors(this.tmpStart, this.tmpEnd).multiplyScalar(0.5);
      entry.tracerMesh.position.copy(this.tmpMid);
      entry.tracerMesh.scale.set(1, len, 1);
      entry.tracerMesh.quaternion.setFromUnitVectors(this.upVec, this.tmpDir);
      entry.tracerMesh.visible = true;
    }
  }

  public pruneMissing(activePlayerIds: Set<string>): void {
    for (const [id, entry] of this.runners.entries()) {
      if (!activePlayerIds.has(id)) {
        this.group.remove(entry.rig.root);
        this.group.remove(entry.tracerMesh);
        entry.labelTex.dispose();
        (entry.labelSprite.material as THREE.SpriteMaterial).dispose();
        (entry.tracerMesh.material as THREE.MeshBasicMaterial).dispose();
        this.runners.delete(id);
      }
    }
  }

  public update(dt: number, localMapId: string, world: World): void {
    const now = performance.now();
    const blend = Math.min(1.0, dt * 16.0);
    let slotIdx = 0;

    for (const entry of this.runners.values()) {
      const stale = now - entry.lastHeardMs > 8000;
      const onSameMap = entry.mapId === localMapId && !stale && entry.hp > 0;
      entry.rig.root.visible = onSameMap;

      if (entry.tracerTimer > 0) {
        entry.tracerTimer -= dt;
        if (entry.tracerTimer <= 0 || !onSameMap) {
          entry.tracerMesh.visible = false;
        }
      }

      if (!onSameMap) continue;

      if (slotIdx < 6) {
        world.setRemoteRunnerSlot(slotIdx++, true, entry.targetX, entry.targetY, entry.targetZ);
      }

      // Smooth velocity-assisted dead reckoning between 28Hz network snapshots
      entry.targetX += entry.vx * Math.min(dt, 0.04) * 0.45;
      entry.targetZ += entry.vz * Math.min(dt, 0.04) * 0.45;
      entry.x += (entry.targetX - entry.x) * blend;
      entry.y += (entry.targetY - entry.y) * blend;
      entry.z += (entry.targetZ - entry.z) * blend;

      let yawDiff = entry.targetYaw - entry.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      entry.yaw += yawDiff * blend;

      entry.rig.root.position.set(entry.x, entry.y, entry.z);
      entry.rig.root.rotation.y = entry.yaw;

      const horizSpeed = Math.hypot(entry.vx, entry.vz);
      const speedNorm = Math.min(1.3, horizSpeed / 11.5);
      entry.gaitPhase += Math.min(dt, 0.05) * (2.6 + horizSpeed * 0.72);
      const isAirborne = entry.pState === 'AIRBORNE' || entry.pState === 'GRAPPLE';
      const isSliding = entry.pState === 'SLIDE';

      solveHumanLocomotionPose(
        entry.rig,
        entry.gaitPhase,
        speedNorm,
        isAirborne,
        isSliding,
        entry.vy,
        entry.wallSide,
        0.92
      );
      applyHumanoidFootPlantIK(
        entry.rig,
        entry.x,
        entry.y,
        entry.z,
        entry.yaw,
        world.grid,
        0.92,
        isAirborne || isSliding ? 0.0 : 1.0
      );

      // Combat overlay poses (Blade slash swing / Gunner aimed carbine brace)
      if (entry.heroClass === 'gunner') {
        entry.rig.rightArm.rotation.x = 1.18;
        entry.rig.rightElbow.rotation.x = 0.28;
        entry.rig.leftArm.rotation.x = 1.05;
        entry.rig.leftElbow.rotation.x = 0.55;
      } else if (entry.slashTimer > 0) {
        entry.slashTimer = Math.max(0, entry.slashTimer - dt);
        const s = Math.sin((1.0 - entry.slashTimer / 0.22) * Math.PI);
        entry.rig.rightArm.rotation.x = 1.45 * s;
        entry.rig.rightArm.rotation.y = (entry.slashStyle % 2 === 0 ? -0.9 : 0.9) * s;
        entry.rig.rightElbow.rotation.x = 0.65;
      } else if (entry.blocking) {
        entry.rig.rightArm.rotation.x = 1.15;
        entry.rig.rightArm.rotation.y = 0.45;
        entry.rig.rightElbow.rotation.x = 1.05;
      }
    }

    for (let i = slotIdx; i < 6; i++) {
      world.setRemoteRunnerSlot(i, false, 0, 0, 0);
    }
  }

  public findDuelSlashTargets(px: number, py: number, pz: number, fwdX: number, fwdZ: number, localMapId: string): string[] {
    const hits: string[] = [];
    for (const entry of this.runners.values()) {
      if (entry.mapId !== localMapId || entry.hp <= 0 || !entry.rig.root.visible) continue;
      const dx = entry.x - px;
      const dy = entry.y - py;
      const dz = entry.z - pz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 3.6) continue;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const dot = (dx * fwdX + dz * fwdZ) / len;
      if (dot > 0.25 || dist < 1.5) {
        hits.push(entry.id);
      }
    }
    return hits;
  }

  public raycastDuelTarget(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
    grid: SpatialGrid,
    localMapId: string
  ): string | null {
    const wallDist = grid.raycastSolidDist(ox, oy, oz, dx, dy, dz, maxDist);
    let bestId: string | null = null;
    let bestT = wallDist;

    for (const entry of this.runners.values()) {
      if (entry.mapId !== localMapId || entry.hp <= 0 || !entry.rig.root.visible) continue;
      const ty = entry.y + 1.15;
      const rx = entry.x - ox;
      const ry = ty - oy;
      const rz = entry.z - oz;
      const tProj = rx * dx + ry * dy + rz * dz;
      if (tProj < 0 || tProj > bestT) continue;
      const cx = ox + dx * tProj;
      const cy = oy + dy * tProj;
      const cz = oz + dz * tProj;
      const perpSq = (entry.x - cx) ** 2 + (ty - cy) ** 2 + (entry.z - cz) ** 2;
      if (perpSq <= 0.78 * 0.78) {
        bestT = tProj;
        bestId = entry.id;
      }
    }
    return bestId;
  }
}
