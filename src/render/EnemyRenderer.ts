import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { World } from '../sim/World';
import { EnemyEntity, EnemyState } from '../sim/Enemies';
import { Materials } from './Materials';
import { EventBus } from '../core/EventBus';
import { MathUtil } from '../core/MathUtil';

interface GeoPart {
  geo: THREE.BufferGeometry;
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function buildMergedBoneGeometry(parts: GeoPart[]): THREE.BufferGeometry {
  const ready: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = normalizeForMerge(p.geo);
    if (p.sx !== undefined || p.sy !== undefined || p.sz !== undefined) {
      g.scale(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
    }
    if (p.rx) g.rotateX(p.rx);
    if (p.ry) g.rotateY(p.ry);
    if (p.rz) g.rotateZ(p.rz);
    if (p.x || p.y || p.z) {
      g.translate(p.x ?? 0, p.y ?? 0, p.z ?? 0);
    }
    ready.push(g);
  }
  const merged = mergeGeometries(ready, false);
  for (let i = 0; i < ready.length; i++) ready[i].dispose();
  return merged!;
}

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

interface BossVisual {
  root: THREE.Group;
  torso: THREE.Group;
  rightArm: THREE.Group;
  leftArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  furnaceCore: THREE.Mesh;
  telegraphRing: THREE.Mesh;
  slashArc: THREE.Mesh;
  jumpWarnDisc: THREE.Mesh;
  shockRing: THREE.Mesh;
}

interface SniperVisual {
  root: THREE.Group;
  laserBeam: THREE.Mesh;
  telegraphRing: THREE.Mesh;
}

interface TurretVisual {
  root: THREE.Group;
  head: THREE.Group;
  telegraphRing: THREE.Mesh;
}

const MAX_SPARKS = 256;

export class EnemyRenderer {
  private readonly scene: THREE.Scene;
  private readonly swordsmen = new Map<string, SwordsmanVisual>();
  private readonly drones = new Map<string, DroneVisual>();
  private readonly bosses = new Map<string, BossVisual>();
  private readonly snipers = new Map<string, SniperVisual>();
  private readonly turrets = new Map<string, TurretVisual>();
  private readonly boltMeshes: THREE.Mesh[] = [];

  // Pre-merged Sculpted Soldier Geometries (low draw calls, high cyber-armor detail)
  private readonly sTorsoArmorGeo: THREE.BufferGeometry;
  private readonly sTorsoCableGeo: THREE.BufferGeometry;
  private readonly sTorsoRedGeo: THREE.BufferGeometry;
  private readonly sTorsoEmberGeo: THREE.BufferGeometry;
  private readonly sTorsoCloakGeo: THREE.BufferGeometry;
  private readonly sRightArmArmorGeo: THREE.BufferGeometry;
  private readonly sRightArmGlowGeo: THREE.BufferGeometry;
  private readonly sLeftArmGeo: THREE.BufferGeometry;
  private readonly sLegArmorGeo: THREE.BufferGeometry;
  private readonly sLegGlowGeo: THREE.BufferGeometry;

  // Pre-merged Hunter Drone Geometries
  private readonly dHullGeo: THREE.BufferGeometry;
  private readonly dRedWingGeo: THREE.BufferGeometry;
  private readonly dOpticGeo: THREE.BufferGeometry;

  // Pre-merged Colossus Boss ("Hel-Warden") Geometries inspired by concept art
  private readonly bTorsoArmorGeo: THREE.BufferGeometry;
  private readonly bTorsoCableGeo: THREE.BufferGeometry;
  private readonly bTorsoEyesGeo: THREE.BufferGeometry;
  private readonly bFurnaceCoreGeo: THREE.BufferGeometry;
  private readonly bCloakGeo: THREE.BufferGeometry;
  private readonly bCannonArmArmorGeo: THREE.BufferGeometry;
  private readonly bCannonArmGlowGeo: THREE.BufferGeometry;
  private readonly bHalberdArmArmorGeo: THREE.BufferGeometry;
  private readonly bHalberdArmGlowGeo: THREE.BufferGeometry;
  private readonly bLegArmorGeo: THREE.BufferGeometry;
  private readonly bLegGlowGeo: THREE.BufferGeometry;

  // Pre-merged Sniper & Turret Geometries
  private readonly snBodyGeo: THREE.BufferGeometry;
  private readonly snGlowGeo: THREE.BufferGeometry;
  private readonly tuBaseGeo: THREE.BufferGeometry;
  private readonly tuHeadGeo: THREE.BufferGeometry;
  private readonly tuGlowGeo: THREE.BufferGeometry;
  private readonly sniperLaserGeo: THREE.BufferGeometry;
  private readonly sniperLaserMat = new THREE.MeshBasicMaterial({
    color: 0xa8050d,
    transparent: true,
    opacity: 0.90
  });

  // Shared VFX Rings & Slash Arcs
  private readonly ringGeo = new THREE.TorusGeometry(0.58, 0.03, 6, 22);
  private readonly slashArcGeo = new THREE.RingGeometry(0.65, 1.25, 22, 1, -0.5, Math.PI * 0.9);
  private readonly bossRingGeo = new THREE.TorusGeometry(1.55, 0.08, 8, 28);
  private readonly bossSlashArcGeo = new THREE.RingGeometry(1.45, 2.95, 28, 1, -0.7, Math.PI * 1.1);

  private readonly slashArcMat = new THREE.MeshBasicMaterial({
    color: 0xff4218,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  private readonly telegraphMat = new THREE.MeshBasicMaterial({
    color: 0xff2e88,
    transparent: true,
    opacity: 0.92,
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

    // 1. Build Sculpted Realistic Cyber-Soldier Geometries
    this.sTorsoArmorGeo = buildMergedBoneGeometry([
      // Core thoracic cuirass & angled chest plates
      { geo: new THREE.BoxGeometry(0.46, 0.48, 0.28), x: 0, y: 0.24, z: 0 },
      { geo: new THREE.BoxGeometry(0.22, 0.26, 0.12), x: -0.11, y: 0.34, z: -0.12, rx: -0.14, ry: 0.16 },
      { geo: new THREE.BoxGeometry(0.22, 0.26, 0.12), x: 0.11, y: 0.34, z: -0.12, rx: -0.14, ry: -0.16 },
      { geo: new THREE.BoxGeometry(0.38, 0.18, 0.24), x: 0, y: -0.02, z: 0 },
      // Dorsal spine column + vertebrae fins
      { geo: new THREE.BoxGeometry(0.14, 0.56, 0.12), x: 0, y: 0.28, z: 0.14 },
      { geo: new THREE.ConeGeometry(0.055, 0.18, 4), x: -0.10, y: 0.58, z: 0.14, rx: -0.3 },
      { geo: new THREE.ConeGeometry(0.055, 0.18, 4), x: 0.10, y: 0.58, z: 0.14, rx: -0.3 },
      // Sculpted skull-visor cranium + gaunt jaw + brow crest
      { geo: new THREE.DodecahedronGeometry(0.155, 0), x: 0, y: 0.69, z: -0.01, sx: 0.92, sy: 1.08, sz: 1.05 },
      { geo: new THREE.BoxGeometry(0.16, 0.11, 0.17), x: 0, y: 0.57, z: -0.04, rx: 0.18 },
      { geo: new THREE.ConeGeometry(0.04, 0.18, 4), x: -0.11, y: 0.82, z: 0.04, rz: 0.22, rx: -0.25 },
      { geo: new THREE.ConeGeometry(0.04, 0.18, 4), x: 0.11, y: 0.82, z: 0.04, rz: -0.22, rx: -0.25 },
      // Right heavy spiked pauldron + auxiliary shoulder skull crest
      { geo: new THREE.BoxGeometry(0.24, 0.18, 0.28), x: 0.32, y: 0.46, z: 0, rz: -0.25 },
      { geo: new THREE.DodecahedronGeometry(0.11, 0), x: 0.30, y: 0.52, z: -0.04, sy: 1.15 },
      { geo: new THREE.BoxGeometry(0.24, 0.18, 0.28), x: -0.32, y: 0.46, z: 0, rz: 0.25 }
    ]);

    this.sTorsoCableGeo = buildMergedBoneGeometry([
      // Ribbed neck & chest cables arcing from shoulder pauldrons to sternum
      { geo: new THREE.TorusGeometry(0.19, 0.032, 6, 12, Math.PI * 0.9), x: -0.14, y: 0.46, z: -0.04, rx: 0.45, rz: -0.6 },
      { geo: new THREE.TorusGeometry(0.19, 0.032, 6, 12, Math.PI * 0.9), x: 0.14, y: 0.46, z: -0.04, rx: 0.45, rz: -2.5 },
      { geo: new THREE.TorusGeometry(0.16, 0.028, 6, 12, Math.PI * 0.8), x: 0, y: 0.14, z: -0.05, rx: 0.7, rz: Math.PI },
      // Respirator twin filter canisters
      { geo: new THREE.CylinderGeometry(0.042, 0.042, 0.12, 8), x: -0.075, y: 0.57, z: -0.13, rx: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.042, 0.042, 0.12, 8), x: 0.075, y: 0.57, z: -0.13, rx: Math.PI * 0.5 }
    ]);

    this.sTorsoRedGeo = buildMergedBoneGeometry([
      // Crimson crest spine + asymmetric red left pauldron armor plate
      { geo: new THREE.BoxGeometry(0.055, 0.14, 0.26), x: 0, y: 0.84, z: 0.02 },
      { geo: new THREE.BoxGeometry(0.25, 0.09, 0.29), x: -0.33, y: 0.52, z: 0, rz: 0.26 },
      { geo: new THREE.BoxGeometry(0.16, 0.06, 0.30), x: 0, y: 0.02, z: 0 }
    ]);

    this.sTorsoEmberGeo = buildMergedBoneGeometry([
      // Dual glowing skull cyber-eyes + molten sternum core vents
      { geo: new THREE.BoxGeometry(0.048, 0.028, 0.05), x: -0.055, y: 0.69, z: -0.145, rz: -0.12 },
      { geo: new THREE.BoxGeometry(0.048, 0.028, 0.05), x: 0.055, y: 0.69, z: -0.145, rz: 0.12 },
      { geo: new THREE.BoxGeometry(0.11, 0.14, 0.05), x: 0, y: 0.25, z: -0.135 },
      { geo: new THREE.BoxGeometry(0.04, 0.04, 0.04), x: -0.29, y: 0.53, z: -0.13 }
    ]);

    this.sTorsoCloakGeo = buildMergedBoneGeometry([
      // Tattered dark cloth drape over left shoulder & upper back
      { geo: new THREE.BoxGeometry(0.32, 0.62, 0.03), x: -0.22, y: 0.22, z: 0.16, rz: 0.16, rx: 0.12 },
      { geo: new THREE.ConeGeometry(0.14, 0.35, 3), x: -0.30, y: -0.12, z: 0.19, rz: 0.18, rx: Math.PI }
    ]);

    this.sRightArmArmorGeo = buildMergedBoneGeometry([
      // Sculpted upper arm + elbow piston + forearm bracer + Cyber-Cleaver Katana spine
      { geo: new THREE.CylinderGeometry(0.075, 0.065, 0.30, 8), x: 0.02, y: -0.15, z: -0.02, rx: 0.25 },
      { geo: new THREE.BoxGeometry(0.13, 0.10, 0.13), x: 0.02, y: -0.28, z: -0.06 },
      { geo: new THREE.CylinderGeometry(0.072, 0.058, 0.28, 8), x: 0.03, y: -0.38, z: -0.16, rx: 0.78 },
      { geo: new THREE.CylinderGeometry(0.02, 0.018, 0.26, 8), x: 0.03, y: -0.45, z: -0.28, rx: 1.25 },
      { geo: new THREE.BoxGeometry(0.08, 0.09, 0.02), x: 0.03, y: -0.42, z: -0.41, rx: -0.3 },
      { geo: new THREE.BoxGeometry(0.024, 0.05, 1.06), x: 0.03, y: -0.28, z: -0.92, rx: -0.28 }
    ]);

    this.sRightArmGlowGeo = buildMergedBoneGeometry([
      // Glowing molten thermal edge along soldier's cleaver-katana
      { geo: new THREE.BoxGeometry(0.01, 0.02, 1.07), x: 0.03, y: -0.31, z: -0.92, rx: -0.28 }
    ]);

    this.sLeftArmGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.075, 0.065, 0.30, 8), x: -0.02, y: -0.15, z: -0.04, rx: 0.35, rz: -0.15 },
      { geo: new THREE.CylinderGeometry(0.07, 0.055, 0.28, 8), x: -0.01, y: -0.34, z: -0.16, rx: 0.95, rz: -0.1 }
    ]);

    this.sLegArmorGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.085, 0.07, 0.42, 8), x: 0, y: -0.21, z: 0 },
      { geo: new THREE.BoxGeometry(0.14, 0.11, 0.14), x: 0, y: -0.43, z: -0.03 },
      { geo: new THREE.BoxGeometry(0.13, 0.40, 0.15), x: 0, y: -0.64, z: 0 },
      { geo: new THREE.BoxGeometry(0.15, 0.10, 0.24), x: 0, y: -0.84, z: -0.04 }
    ]);

    this.sLegGlowGeo = buildMergedBoneGeometry([
      { geo: new THREE.BoxGeometry(0.035, 0.28, 0.03), x: 0, y: -0.64, z: -0.08 }
    ]);

    // 2. Build Hunter Skull-Optic Drone Geometries
    this.dHullGeo = buildMergedBoneGeometry([
      { geo: new THREE.OctahedronGeometry(0.50, 0), sx: 1.25, sy: 0.68, sz: 1.38 },
      { geo: new THREE.BoxGeometry(0.68, 0.20, 0.55), x: 0, y: 0.14, z: 0.05 },
      { geo: new THREE.TorusGeometry(0.28, 0.04, 6, 12, Math.PI), x: 0, y: -0.16, z: -0.12, rx: 1.2 }
    ]);
    this.dRedWingGeo = buildMergedBoneGeometry([
      { geo: new THREE.BoxGeometry(1.18, 0.10, 0.30), x: 0, y: 0.04, z: 0.04 },
      { geo: new THREE.ConeGeometry(0.10, 0.34, 4), x: -0.58, y: 0.04, z: -0.12, rx: Math.PI * 0.5 },
      { geo: new THREE.ConeGeometry(0.10, 0.34, 4), x: 0.58, y: 0.04, z: -0.12, rx: Math.PI * 0.5 }
    ]);
    this.dOpticGeo = buildMergedBoneGeometry([
      { geo: new THREE.BoxGeometry(0.32, 0.09, 0.14), x: 0, y: 0.0, z: -0.52 },
      { geo: new THREE.SphereGeometry(0.11, 8, 8), x: 0, y: 0.0, z: -0.55 }
    ]);

    // 3. Build Colossus Boss ("HEL-WARDEN") Geometries from Uploaded Reference Image
    const bArmorParts: GeoPart[] = [
      // Central Gaunt Skull Cranium + Hollow Cheekbones + Jaw
      { geo: new THREE.DodecahedronGeometry(0.34, 0), x: 0, y: 1.56, z: -0.12, sx: 0.85, sy: 1.18, sz: 1.02 },
      { geo: new THREE.BoxGeometry(0.28, 0.24, 0.30), x: 0, y: 1.30, z: -0.18, rx: 0.22 },
      // Left & Right Auxiliary Pauldron Skulls flanking center head (signature triple-skull look!)
      { geo: new THREE.DodecahedronGeometry(0.28, 0), x: 0.66, y: 1.28, z: -0.32, sx: 0.86, sy: 1.18, sz: 0.95, ry: -0.25 },
      { geo: new THREE.BoxGeometry(0.22, 0.18, 0.22), x: 0.64, y: 1.08, z: -0.34, rx: 0.2, ry: -0.25 },
      { geo: new THREE.DodecahedronGeometry(0.28, 0), x: -0.66, y: 1.28, z: -0.32, sx: 0.86, sy: 1.18, sz: 0.95, ry: 0.25 },
      { geo: new THREE.BoxGeometry(0.22, 0.18, 0.22), x: -0.64, y: 1.08, z: -0.34, rx: 0.2, ry: 0.25 },
      // Heavy Backplate, Hip Pelvis & Shoulder Yoke framing molten core
      { geo: new THREE.BoxGeometry(1.36, 1.05, 0.54), x: 0, y: 0.72, z: 0.32 },
      { geo: new THREE.BoxGeometry(1.16, 0.38, 0.64), x: 0, y: -0.05, z: 0.04 },
      { geo: new THREE.BoxGeometry(0.45, 1.35, 0.42), x: 0.78, y: 0.76, z: 0.08, rz: -0.12 },
      { geo: new THREE.BoxGeometry(0.45, 1.35, 0.42), x: -0.78, y: 0.76, z: 0.08, rz: 0.12 }
    ];
    // Add 9 jagged crown spikes erupting behind the center skull!
    for (let s = -4; s <= 4; s++) {
      bArmorParts.push({
        geo: new THREE.ConeGeometry(0.085, 0.72 - Math.abs(s) * 0.06, 4),
        x: s * 0.14,
        y: 1.88 - Math.abs(s) * 0.05,
        z: 0.22,
        rz: -s * 0.14,
        rx: -0.22
      });
    }
    this.bTorsoArmorGeo = buildMergedBoneGeometry(bArmorParts);

    // Massive Curved Ribbed Armor Cable Bundles wrapping across shoulders & open thoracic cage
    const bCableParts: GeoPart[] = [];
    for (let r = 0; r < 4; r++) {
      const yOff = 1.04 - r * 0.22;
      const rad = 0.56 - r * 0.04;
      bCableParts.push(
        { geo: new THREE.TorusGeometry(rad, 0.075, 7, 14, Math.PI * 0.85), x: 0.46, y: yOff, z: -0.14, rx: 0.55, ry: 0.2, rz: -2.45 },
        { geo: new THREE.TorusGeometry(rad, 0.075, 7, 14, Math.PI * 0.85), x: -0.46, y: yOff, z: -0.14, rx: 0.55, ry: -0.2, rz: -0.70 }
      );
    }
    // Thick shoulder-to-chest collar conduits
    bCableParts.push(
      { geo: new THREE.CylinderGeometry(0.12, 0.12, 0.82, 8), x: 0.40, y: 1.28, z: -0.10, rz: 0.82 },
      { geo: new THREE.CylinderGeometry(0.12, 0.12, 0.82, 8), x: -0.40, y: 1.28, z: -0.10, rz: -0.82 }
    );
    this.bTorsoCableGeo = buildMergedBoneGeometry(bCableParts);

    // 6 Glowing Red-Orange Skull Eyes across Triple Skulls
    this.bTorsoEyesGeo = buildMergedBoneGeometry([
      { geo: new THREE.SphereGeometry(0.05, 6, 6), x: -0.09, y: 1.56, z: -0.42 },
      { geo: new THREE.SphereGeometry(0.05, 6, 6), x: 0.09, y: 1.56, z: -0.42 },
      { geo: new THREE.SphereGeometry(0.045, 6, 6), x: 0.56, y: 1.28, z: -0.56 },
      { geo: new THREE.SphereGeometry(0.045, 6, 6), x: 0.72, y: 1.28, z: -0.52 },
      { geo: new THREE.SphereGeometry(0.045, 6, 6), x: -0.56, y: 1.28, z: -0.56 },
      { geo: new THREE.SphereGeometry(0.045, 6, 6), x: -0.72, y: 1.28, z: -0.52 }
    ]);

    // Exposed Jagged Molten Reactor Furnace Core inside Ribcage
    this.bFurnaceCoreGeo = buildMergedBoneGeometry([
      { geo: new THREE.OctahedronGeometry(0.38, 1), x: 0, y: 0.62, z: -0.06, sx: 1.05, sy: 1.45, sz: 0.72 },
      { geo: new THREE.OctahedronGeometry(0.24, 0), x: -0.14, y: 0.45, z: -0.14, sy: 1.3 },
      { geo: new THREE.OctahedronGeometry(0.24, 0), x: 0.14, y: 0.78, z: -0.14, sy: 1.3 }
    ]);

    // Asymmetric Tattered Grey Cloak billowing over right shoulder (+X side)
    this.bCloakGeo = buildMergedBoneGeometry([
      { geo: new THREE.BoxGeometry(1.15, 1.65, 0.05), x: 0.92, y: 0.85, z: 0.36, rz: -0.32, ry: -0.25, rx: 0.16 },
      { geo: new THREE.ConeGeometry(0.42, 0.95, 3), x: 1.35, y: 0.02, z: 0.42, rz: -0.35, rx: Math.PI },
      { geo: new THREE.ConeGeometry(0.32, 0.80, 3), x: 0.82, y: 0.08, z: 0.48, rz: -0.20, rx: Math.PI }
    ]);

    // Right Arm (+X): Huge Heavy Plasma Siege Cannon + Armored Gauntlet
    this.bCannonArmArmorGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.22, 0.19, 0.85, 8), x: 0.08, y: -0.38, z: -0.08, rx: 0.32, rz: -0.16 },
      { geo: new THREE.BoxGeometry(0.52, 0.48, 1.55), x: 0.18, y: -0.82, z: -0.62, rx: 0.12 },
      { geo: new THREE.BoxGeometry(0.40, 0.32, 0.65), x: 0.18, y: -0.86, z: -1.48, rx: 0.12 },
      { geo: new THREE.CylinderGeometry(0.11, 0.13, 0.55, 8), x: 0.08, y: -0.84, z: -1.68, rx: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.11, 0.13, 0.55, 8), x: 0.28, y: -0.84, z: -1.68, rx: Math.PI * 0.5 }
    ]);
    this.bCannonArmGlowGeo = buildMergedBoneGeometry([
      { geo: new THREE.BoxGeometry(0.14, 0.16, 1.10), x: 0.18, y: -0.64, z: -0.78, rx: 0.12 },
      { geo: new THREE.SphereGeometry(0.14, 8, 8), x: 0.18, y: -0.86, z: -1.85 }
    ]);

    // Left Arm (-X): Armored Limb + Massive 4.4m Two-Handed Thermal Cleaver Halberd
    this.bHalberdArmArmorGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.21, 0.18, 0.82, 8), x: -0.06, y: -0.35, z: -0.10, rx: 0.42, rz: 0.15 },
      { geo: new THREE.BoxGeometry(0.28, 0.32, 0.68), x: -0.14, y: -0.74, z: -0.36, rx: 0.32 },
      // Halberd polearm shaft extending diagonally forward (-Z) & upward (+Y)
      { geo: new THREE.CylinderGeometry(0.055, 0.055, 4.4, 8), x: -0.25, y: -0.35, z: -1.35, rx: 1.15, ry: 0.28 },
      // Layered jagged armored axe head at tip
      { geo: new THREE.BoxGeometry(0.14, 1.15, 0.92), x: -0.62, y: 0.42, z: -2.92, rx: 0.35, ry: 0.28 },
      { geo: new THREE.BoxGeometry(0.16, 0.85, 0.68), x: -0.65, y: 0.68, z: -3.15, rx: 0.45, ry: 0.28 }
    ]);
    this.bHalberdArmGlowGeo = buildMergedBoneGeometry([
      // Glowing molten heating strip along the giant axe cleaver blade
      { geo: new THREE.BoxGeometry(0.06, 1.24, 0.24), x: -0.66, y: 0.40, z: -3.28, rx: 0.35, ry: 0.28 },
      { geo: new THREE.BoxGeometry(0.06, 0.28, 0.56), x: -0.64, y: 0.98, z: -3.22, rx: 0.35, ry: 0.28 }
    ]);

    // Boss Hydraulic Legs & Clawed Stompers
    this.bLegArmorGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.26, 0.21, 0.88, 8), x: 0, y: -0.44, z: 0 },
      { geo: new THREE.BoxGeometry(0.42, 0.34, 0.46), x: 0, y: -0.92, z: -0.06 },
      { geo: new THREE.BoxGeometry(0.38, 0.84, 0.44), x: 0, y: -1.42, z: 0.02 },
      { geo: new THREE.BoxGeometry(0.50, 0.22, 0.72), x: 0, y: -1.82, z: -0.10 },
      { geo: new THREE.ConeGeometry(0.09, 0.32, 4), x: -0.14, y: -1.85, z: -0.52, rx: -Math.PI * 0.5 },
      { geo: new THREE.ConeGeometry(0.09, 0.32, 4), x: 0.14, y: -1.85, z: -0.52, rx: -Math.PI * 0.5 }
    ]);
    this.bLegGlowGeo = buildMergedBoneGeometry([
      { geo: new THREE.BoxGeometry(0.10, 0.56, 0.06), x: 0, y: -1.40, z: -0.22 }
    ]);

    // 3b. Sculpted Laser Sniper & 3-Burst Auto-Turret Geometries
    this.snBodyGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.16, 0.22, 1.05, 7), x: 0, y: 0.55, z: 0 },
      { geo: new THREE.BoxGeometry(0.42, 0.44, 0.26), x: 0, y: 1.24, z: 0 },
      { geo: new THREE.DodecahedronGeometry(0.17, 0), x: 0, y: 1.62, z: -0.02 },
      // Long anti-materiel plasma sniper barrel extending along -Z
      { geo: new THREE.BoxGeometry(0.12, 0.14, 1.45), x: 0.16, y: 1.35, z: -0.58 }
    ]);
    this.snGlowGeo = buildMergedBoneGeometry([
      { geo: new THREE.BoxGeometry(0.18, 0.06, 0.06), x: 0, y: 1.62, z: -0.16 },
      { geo: new THREE.BoxGeometry(0.06, 0.08, 0.72), x: 0.16, y: 1.35, z: -0.92 }
    ]);

    this.tuBaseGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.42, 0.58, 0.56, 6), x: 0, y: 0.28, z: 0 },
      { geo: new THREE.CylinderGeometry(0.22, 0.26, 0.42, 8), x: 0, y: 0.66, z: 0 }
    ]);
    this.tuHeadGeo = buildMergedBoneGeometry([
      { geo: new THREE.BoxGeometry(0.62, 0.44, 0.72), x: 0, y: 0, z: 0 },
      { geo: new THREE.CylinderGeometry(0.055, 0.055, 0.78, 6), x: -0.14, y: 0.06, z: -0.52, rx: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.055, 0.055, 0.78, 6), x: 0.14, y: 0.06, z: -0.52, rx: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.055, 0.055, 0.78, 6), x: 0, y: -0.09, z: -0.52, rx: Math.PI * 0.5 }
    ]);
    this.tuGlowGeo = buildMergedBoneGeometry([
      { geo: new THREE.SphereGeometry(0.14, 8, 8), x: 0, y: 0.14, z: -0.34 }
    ]);

    this.sniperLaserGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6);
    this.sniperLaserGeo.rotateX(Math.PI * 0.5);
    this.sniperLaserGeo.translate(0, 0, 0.5);

    // Preallocate 64 high-visibility plasma bolt meshes (glowing shell + bright white hot core)
    const boltGeo = new THREE.BoxGeometry(0.26, 0.26, 1.20);
    const coreGeo = new THREE.SphereGeometry(0.21, 8, 8);
    for (let i = 0; i < 64; i++) {
      const m = new THREE.Mesh(boltGeo, Materials.enemyBoltMat);
      const core = new THREE.Mesh(coreGeo, Materials.boltCoreMat);
      core.position.set(0, 0, 0.36);
      m.add(core);
      m.visible = false;
      this.scene.add(m);
      this.boltMeshes.push(m);
    }

    // Preallocate 256 instanced spark/glass-shard particles (1 draw call!)
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.36);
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
      const count = p.type === 'boss' ? 72 : 30;
      const spd = p.type === 'boss' ? 16.0 : 12.0;
      this.spawnBurst(p.posX, p.posY, p.posZ, p.wasParry ? 0xe6ff00 : 0xff4818, count, spd);
    });
    EventBus.on('BossRiposte', () => {
      for (const vis of this.bosses.values()) {
        this.spawnBurst(vis.root.position.x, vis.root.position.y + 2.2, vis.root.position.z, 0x00f8ff, 44, 15.0);
      }
    });
    EventBus.on('BossDamaged', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, 0xff8c20, 32, 13.5);
    });
    EventBus.on('BossShockwaveSlam', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, 0xff1638, 48, 16.5);
    });
    EventBus.on('DeflectTriggered', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, 0x00f0ff, 22, 13.0);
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
    for (const vis of this.snipers.values()) {
      this.scene.remove(vis.root);
      this.scene.remove(vis.laserBeam);
    }
    this.snipers.clear();
    for (const vis of this.turrets.values()) {
      this.scene.remove(vis.root);
    }
    this.turrets.clear();
    for (const vis of this.bosses.values()) {
      this.scene.remove(vis.root);
      this.scene.remove(vis.jumpWarnDisc);
      this.scene.remove(vis.shockRing);
    }
    this.bosses.clear();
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
      this.sparkMaxLife[idx] = 0.45;
      this.sparkLife[idx] = 0.45;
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
      } else if (e.type === 'boss') {
        const vis = this.createBossMesh();
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        this.scene.add(vis.root);
        this.scene.add(vis.jumpWarnDisc);
        this.scene.add(vis.shockRing);
        this.bosses.set(e.id, vis);
      } else if (e.type === 'sniper') {
        const vis = this.createSniperMesh();
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        this.scene.add(vis.root);
        this.scene.add(vis.laserBeam);
        this.snipers.set(e.id, vis);
      } else if (e.type === 'turret') {
        const vis = this.createTurretMesh();
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        this.scene.add(vis.root);
        this.turrets.set(e.id, vis);
      } else {
        const vis = this.createDroneMesh();
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        this.scene.add(vis.root);
        this.drones.set(e.id, vis);
      }
    }
  }

  private createSniperMesh(): SniperVisual {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(this.snBodyGeo, Materials.enforcerDarkArmor));
    root.add(new THREE.Mesh(this.snGlowGeo, Materials.enforcerCrimsonTrim));

    const telegraphRing = new THREE.Mesh(this.ringGeo, this.telegraphMat);
    telegraphRing.position.set(0.16, 1.35, -1.25);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    const laserBeam = new THREE.Mesh(this.sniperLaserGeo, this.sniperLaserMat);
    laserBeam.visible = false;

    return { root, laserBeam, telegraphRing };
  }

  private createTurretMesh(): TurretVisual {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(this.tuBaseGeo, Materials.enforcerDarkArmor));

    const head = new THREE.Group();
    head.position.set(0, 0.95, 0);
    head.add(new THREE.Mesh(this.tuHeadGeo, Materials.enforcerDarkArmor));
    head.add(new THREE.Mesh(this.tuGlowGeo, Materials.bossFurnaceCore));
    root.add(head);

    const telegraphRing = new THREE.Mesh(this.ringGeo, this.telegraphMat);
    telegraphRing.position.set(0, 0.95, -0.78);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    return { root, head, telegraphRing };
  }

  private createSwordsmanMesh(): SwordsmanVisual {
    const root = new THREE.Group();
    const torso = new THREE.Group();
    torso.position.y = 0.94;
    root.add(torso);

    torso.add(new THREE.Mesh(this.sTorsoArmorGeo, Materials.enforcerDarkArmor));
    torso.add(new THREE.Mesh(this.sTorsoCableGeo, Materials.ribbedCableMetal));
    torso.add(new THREE.Mesh(this.sTorsoRedGeo, Materials.enforcerRedArmor));
    torso.add(new THREE.Mesh(this.sTorsoEmberGeo, Materials.bossFurnaceCore));
    torso.add(new THREE.Mesh(this.sTorsoCloakGeo, Materials.tatteredMantle));

    const rightArm = new THREE.Group();
    rightArm.position.set(0.30, 0.42, 0);
    rightArm.add(new THREE.Mesh(this.sRightArmArmorGeo, Materials.enforcerDarkArmor));
    rightArm.add(new THREE.Mesh(this.sRightArmGlowGeo, Materials.enforcerCrimsonTrim));
    torso.add(rightArm);

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.30, 0.42, 0);
    leftArm.add(new THREE.Mesh(this.sLeftArmGeo, Materials.enforcerDarkArmor));
    torso.add(leftArm);

    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.14, 0.90, 0);
    leftLeg.add(new THREE.Mesh(this.sLegArmorGeo, Materials.enforcerDarkArmor));
    leftLeg.add(new THREE.Mesh(this.sLegGlowGeo, Materials.enforcerCrimsonTrim));
    root.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.14, 0.90, 0);
    rightLeg.add(new THREE.Mesh(this.sLegArmorGeo, Materials.enforcerDarkArmor));
    rightLeg.add(new THREE.Mesh(this.sLegGlowGeo, Materials.enforcerCrimsonTrim));
    root.add(rightLeg);

    const telegraphRing = new THREE.Mesh(this.ringGeo, this.telegraphMat);
    telegraphRing.position.set(0, 1.32, -0.22);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    const slashArc = new THREE.Mesh(this.slashArcGeo, this.slashArcMat);
    slashArc.position.set(0, 1.18, -0.78);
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

    body.add(new THREE.Mesh(this.dHullGeo, Materials.enforcerDarkArmor));
    body.add(new THREE.Mesh(this.dRedWingGeo, Materials.enforcerRedArmor));
    body.add(new THREE.Mesh(this.dOpticGeo, Materials.bossFurnaceCore));

    const telegraphRing = new THREE.Mesh(this.ringGeo, this.telegraphMat);
    telegraphRing.position.set(0, 0, -0.58);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    return { root, body, telegraphRing };
  }

  private createBossMesh(): BossVisual {
    const root = new THREE.Group();
    const torso = new THREE.Group();
    torso.position.y = 2.15;
    root.add(torso);

    torso.add(new THREE.Mesh(this.bTorsoArmorGeo, Materials.enforcerDarkArmor));
    torso.add(new THREE.Mesh(this.bTorsoCableGeo, Materials.ribbedCableMetal));
    torso.add(new THREE.Mesh(this.bTorsoEyesGeo, Materials.bossMoltenHeart));
    torso.add(new THREE.Mesh(this.bCloakGeo, Materials.tatteredMantle));

    const furnaceCore = new THREE.Mesh(this.bFurnaceCoreGeo, Materials.bossFurnaceCore);
    torso.add(furnaceCore);

    const rightArm = new THREE.Group();
    rightArm.position.set(1.06, 1.02, 0.02);
    rightArm.add(new THREE.Mesh(this.bCannonArmArmorGeo, Materials.enforcerDarkArmor));
    rightArm.add(new THREE.Mesh(this.bCannonArmGlowGeo, Materials.bossMoltenHeart));
    torso.add(rightArm);

    const leftArm = new THREE.Group();
    leftArm.position.set(-1.06, 1.02, 0.02);
    leftArm.add(new THREE.Mesh(this.bHalberdArmArmorGeo, Materials.enforcerDarkArmor));
    leftArm.add(new THREE.Mesh(this.bHalberdArmGlowGeo, Materials.bossMoltenHeart));
    torso.add(leftArm);

    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.56, 1.92, 0);
    leftLeg.add(new THREE.Mesh(this.bLegArmorGeo, Materials.enforcerDarkArmor));
    leftLeg.add(new THREE.Mesh(this.bLegGlowGeo, Materials.bossFurnaceCore));
    root.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.56, 1.92, 0);
    rightLeg.add(new THREE.Mesh(this.bLegArmorGeo, Materials.enforcerDarkArmor));
    rightLeg.add(new THREE.Mesh(this.bLegGlowGeo, Materials.bossFurnaceCore));
    root.add(rightLeg);

    const telegraphRing = new THREE.Mesh(this.bossRingGeo, this.telegraphMat);
    telegraphRing.position.set(0, 2.55, -0.85);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    const slashArc = new THREE.Mesh(this.bossSlashArcGeo, this.slashArcMat);
    slashArc.position.set(0, 2.0, -1.6);
    slashArc.rotation.set(Math.PI * 0.45, 0, -0.35);
    slashArc.visible = false;
    root.add(slashArc);

    const jumpWarnDisc = new THREE.Mesh(new THREE.RingGeometry(0.4, 3.6, 28), Materials.unblockableFloorAuraMat);
    jumpWarnDisc.rotation.x = -Math.PI * 0.5;
    jumpWarnDisc.visible = false;

    const shockRing = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.24, 10, 42), Materials.unblockableShockMat);
    shockRing.rotation.x = Math.PI * 0.5;
    shockRing.visible = false;

    return { root, torso, rightArm, leftArm, leftLeg, rightLeg, furnaceCore, telegraphRing, slashArc, jumpWarnDisc, shockRing };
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
      } else if (e.type === 'boss') {
        const vis = this.bosses.get(e.id);
        if (vis) this.updateBossVisual(e, vis, alpha);
      } else if (e.type === 'sniper') {
        const vis = this.snipers.get(e.id);
        if (vis) this.updateSniperVisual(e, vis, alpha);
      } else if (e.type === 'turret') {
        const vis = this.turrets.get(e.id);
        if (vis) this.updateTurretVisual(e, vis, alpha);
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
      const stride = e.state === EnemyState.Alert ? Math.sin(this.elapsed * 10.0 + e.index) * 0.38 : 0;
      vis.torso.position.y = 0.94 + Math.sin(this.elapsed * 3.0 + e.index) * 0.025;
      vis.torso.rotation.x = e.state === EnemyState.Alert ? 0.16 : 0.06;
      vis.rightArm.rotation.set(0.22, -0.22, 0.14);
      vis.leftArm.rotation.set(0.32, 0.25, -0.15);
      vis.leftLeg.rotation.x = stride;
      vis.rightLeg.rotation.x = -stride;
    } else if (e.state === EnemyState.Telegraph) {
      const t = Math.min(1.0, e.stateTicks / 30.0);
      vis.torso.position.y = 0.80;
      vis.torso.rotation.x = 0.30;
      // Raise katana high in front/overhead cleanly along +X axis rotation
      vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.25, 2.25, t), -0.35, -0.45);
      vis.leftArm.rotation.set(0.65, 0.4, 0);
      vis.leftLeg.rotation.x = -0.35;
      vis.rightLeg.rotation.x = 0.4;

      vis.telegraphRing.visible = true;
      const pulse = 1.4 - t * 0.8;
      vis.telegraphRing.scale.set(pulse, pulse, pulse);
      vis.telegraphRing.rotation.z = this.elapsed * 8.0;
    } else if (e.state === EnemyState.Attack) {
      const t = Math.min(1.0, e.stateTicks / 10.0);
      vis.torso.position.y = 0.88;
      vis.torso.rotation.x = 0.42;
      vis.rightArm.rotation.set(THREE.MathUtils.lerp(2.25, 0.22, t), 0.55, 0.42);
      vis.leftLeg.rotation.x = -0.5;
      vis.rightLeg.rotation.x = 0.55;
      vis.slashArc.visible = e.stateTicks >= 2 && e.stateTicks <= 11;
    } else if (e.state === EnemyState.Recover) {
      vis.torso.position.y = 0.90;
      vis.torso.rotation.x = 0.22;
      vis.rightArm.rotation.set(0.15, 0.3, 0.2);
      vis.leftLeg.rotation.x = 0;
      vis.rightLeg.rotation.x = 0;
    }
  }

  private updateBossVisual(e: EnemyEntity, vis: BossVisual, alpha: number): void {
    if (e.state === EnemyState.Dead) {
      vis.root.visible = false;
      vis.jumpWarnDisc.visible = false;
      vis.shockRing.visible = false;
      return;
    }
    vis.root.visible = true;

    const x = MathUtil.lerp(e.prevPosX, e.posX, alpha);
    const y = MathUtil.lerp(e.prevPosY, e.posY, alpha);
    const z = MathUtil.lerp(e.prevPosZ, e.posZ, alpha);
    vis.root.position.set(x, y, z);
    vis.root.rotation.y = e.yaw;

    // Expanding Unblockable Floor Shockwave Ring (must Jump over!)
    if (e.shockActive) {
      vis.shockRing.visible = true;
      vis.shockRing.position.set(e.shockX, e.shockY + 0.35, e.shockZ);
      vis.shockRing.scale.set(e.shockRadius, e.shockRadius, 1.8);
    } else {
      vis.shockRing.visible = false;
    }

    // Pulse molten reactor furnace core inside open chest ribs
    const hurtFlash = e.hurtCooldownTicks > 0 && (e.hurtCooldownTicks % 4 < 2);
    const corePulse = (hurtFlash ? 1.28 : 1.0) + Math.sin(this.elapsed * 6.5) * 0.12;
    vis.furnaceCore.scale.set(corePulse, corePulse, corePulse);

    vis.telegraphRing.visible = false;
    vis.slashArc.visible = false;
    vis.jumpWarnDisc.visible = false;

    if (e.state === EnemyState.Idle || e.state === EnemyState.Alert) {
      const stride = e.state === EnemyState.Alert ? Math.sin(this.elapsed * 5.8) * 0.30 : 0;
      vis.torso.position.y = 2.15 + Math.sin(this.elapsed * 2.5) * 0.05;
      vis.torso.rotation.x = e.state === EnemyState.Alert ? 0.16 : 0.08;
      vis.rightArm.rotation.set(0.28, 0.12, -0.06);
      vis.leftArm.rotation.set(0.32, -0.15, 0.08);
      vis.leftLeg.rotation.x = stride;
      vis.rightLeg.rotation.x = -stride;
    } else if (e.state === EnemyState.Telegraph) {
      const t = Math.min(1.0, e.stateTicks / 36.0);
      vis.telegraphRing.visible = true;
      const pulse = 1.65 - t * 0.95;
      vis.telegraphRing.scale.set(pulse, pulse, pulse);
      vis.telegraphRing.rotation.z = this.elapsed * 7.0;

      if (e.attackKind === 1) {
        // Forearm Siege Cannon aiming forward & glowing!
        vis.torso.position.y = 2.08;
        vis.torso.rotation.x = 0.12;
        vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.28, 1.35, t), -0.1, 0);
        vis.leftArm.rotation.set(0.18, -0.1, 0.15);
      } else if (e.attackKind === 2 || e.attackKind === 3) {
        // Squat & charge bright UNBLOCKABLE crimson warning aura on ground
        vis.torso.position.y = 1.78;
        vis.torso.rotation.x = 0.35;
        vis.leftArm.rotation.set(THREE.MathUtils.lerp(0.32, 2.45, t), 0, 0.25);
        vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.28, 1.75, t), 0, -0.25);
        vis.jumpWarnDisc.visible = true;
        vis.jumpWarnDisc.position.set(x, e.spawnY + 0.08, z);
        const ws = 0.7 + t * 0.65;
        vis.jumpWarnDisc.scale.set(ws, ws, 1);
      } else {
        // Giant Thermal Halberd raised overhead!
        vis.torso.position.y = 1.98;
        vis.torso.rotation.x = 0.24;
        vis.leftArm.rotation.set(THREE.MathUtils.lerp(0.32, 2.35, t), -0.2, 0.35);
        vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.28, 1.45, t), 0.25, -0.2);
      }
      vis.leftLeg.rotation.x = -0.25;
      vis.rightLeg.rotation.x = 0.30;
    } else if (e.state === EnemyState.Attack) {
      if (e.attackKind === 0) {
        const t = Math.min(1.0, e.stateTicks / 14.0);
        vis.torso.position.y = 2.04;
        vis.torso.rotation.x = 0.38;
        vis.leftArm.rotation.set(THREE.MathUtils.lerp(2.35, 0.15, t), 0.38, -0.35);
        vis.rightArm.rotation.set(0.45, 0.15, -0.1);
        vis.leftLeg.rotation.x = -0.45;
        vis.rightLeg.rotation.x = 0.48;
        vis.slashArc.visible = e.stateTicks >= 3 && e.stateTicks <= 14;
      } else if (e.attackKind === 2 || e.attackKind === 3) {
        const airTicks = e.attackKind === 3 ? 28 : 24;
        if (e.stateTicks < airTicks) {
          // Airborne Leap Slam pose + target ground ring underneath!
          vis.torso.position.y = 2.25;
          vis.torso.rotation.x = -0.18;
          vis.leftArm.rotation.set(2.45, 0, 0.2);
          vis.rightArm.rotation.set(2.10, 0, -0.2);
          vis.leftLeg.rotation.x = 0.45;
          vis.rightLeg.rotation.x = -0.35;
          vis.jumpWarnDisc.visible = true;
          vis.jumpWarnDisc.position.set(x, e.spawnY + 0.08, z);
          vis.jumpWarnDisc.scale.set(1.3, 1.3, 1);
        } else {
          // Heavy ground slam follow-through!
          vis.torso.position.y = 1.65;
          vis.torso.rotation.x = 0.55;
          vis.leftArm.rotation.set(0.15, 0, 0);
          vis.rightArm.rotation.set(0.30, 0, 0);
          vis.leftLeg.rotation.x = -0.5;
          vis.rightLeg.rotation.x = 0.5;
        }
      } else {
        vis.torso.position.y = 2.06;
        vis.torso.rotation.x = 0.08;
        vis.rightArm.rotation.set(1.42, -0.05, 0);
      }
    } else if (e.state === EnemyState.Recover) {
      // Staggered / kneeling vent opening exposing glowing furnace core!
      vis.torso.position.y = 1.72;
      vis.torso.rotation.x = 0.45;
      vis.leftArm.rotation.set(0.05, -0.1, 0.25);
      vis.rightArm.rotation.set(0.08, 0.1, -0.25);
      vis.leftLeg.rotation.x = -0.55;
      vis.rightLeg.rotation.x = 0.50;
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
      const t = Math.min(1.0, e.stateTicks / 36.0);
      const s = 1.35 - t * 0.85;
      vis.telegraphRing.scale.set(s, s, s);
      vis.telegraphRing.rotation.z = this.elapsed * 9.0;
    } else {
      vis.telegraphRing.visible = false;
    }
  }

  private updateSniperVisual(e: EnemyEntity, vis: SniperVisual, alpha: number): void {
    if (e.state === EnemyState.Dead) {
      vis.root.visible = false;
      vis.laserBeam.visible = false;
      return;
    }
    vis.root.visible = true;

    const x = MathUtil.lerp(e.prevPosX, e.posX, alpha);
    const y = MathUtil.lerp(e.prevPosY, e.posY, alpha);
    const z = MathUtil.lerp(e.prevPosZ, e.posZ, alpha);
    vis.root.position.set(x, y, z);
    vis.root.rotation.y = e.yaw;

    if (e.state === EnemyState.Telegraph) {
      const t = Math.min(1.0, e.stateTicks / 48.0);
      vis.telegraphRing.visible = true;
      const s = 1.45 - t * 0.9;
      vis.telegraphRing.scale.set(s, s, s);
      vis.telegraphRing.rotation.z = this.elapsed * 10.0;

      const mx = x + e.lungeDirX * 0.9;
      const my = y + 1.35 + e.aimY * 0.9;
      const mz = z + e.lungeDirZ * 0.9;
      vis.laserBeam.visible = true;
      vis.laserBeam.position.set(mx, my, mz);
      vis.laserBeam.lookAt(mx + e.lungeDirX * 42.0, my + e.aimY * 42.0, mz + e.lungeDirZ * 42.0);
      const pulseW = e.stateTicks > 34 ? 1.8 : 0.9;
      vis.laserBeam.scale.set(pulseW, pulseW, 42.0);
    } else {
      vis.telegraphRing.visible = false;
      vis.laserBeam.visible = false;
    }
  }

  private updateTurretVisual(e: EnemyEntity, vis: TurretVisual, alpha: number): void {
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

    if (e.state === EnemyState.Telegraph || e.state === EnemyState.Attack) {
      vis.head.rotation.z = this.elapsed * 16.0;
    } else {
      vis.head.rotation.z *= 0.9;
    }

    if (e.state === EnemyState.Telegraph) {
      vis.telegraphRing.visible = true;
      const t = Math.min(1.0, e.stateTicks / 36.0);
      const s = 1.4 - t * 0.85;
      vis.telegraphRing.scale.set(s, s, s);
      vis.telegraphRing.rotation.z = -this.elapsed * 11.0;
    } else {
      vis.telegraphRing.visible = false;
    }
  }
}
