import * as THREE from 'three';
import { World } from '../sim/World';
import { EnemyEntity, EnemyState } from '../sim/Enemies';
import { Materials } from './Materials';
import { EventBus } from '../core/EventBus';
import { MathUtil } from '../core/MathUtil';
import { GeometryPart, mergeGeometryParts, solveHumanLocomotionPose, applyHumanoidFootPlantIK } from './HeroModel';
import { VerletClothSimulator, solveTwoBoneLegIK, sampleFloorHeightBelow, TwoBoneIkOutput } from './PhysicsVisuals';

type GeoPart = GeometryPart;
const buildMergedBoneGeometry = mergeGeometryParts;

function makeBossBevelPlate(
  halfW: number,
  halfH: number,
  topTaper: number,
  depth: number,
  bevelSize: number = 0.025,
  bevelSegments: number = 3
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const topW = halfW * topTaper;
  shape.moveTo(-halfW, -halfH);
  shape.lineTo(halfW, -halfH);
  shape.lineTo(topW, halfH);
  shape.lineTo(-topW, halfH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments,
    curveSegments: 8
  });
  geo.center();
  return geo;
}

function makeBossCurveTube(
  pts: [number, number, number][],
  radius: number,
  tubularSegments = 20,
  radialSegments = 10
): THREE.TubeGeometry {
  const vecs: THREE.Vector3[] = [];
  for (let i = 0; i < pts.length; i++) {
    vecs.push(new THREE.Vector3(pts[i][0], pts[i][1], pts[i][2]));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vecs), tubularSegments, radius, radialSegments, false);
}

function addSculptedBossSkull(
  outArmor: GeoPart[],
  outEyes: GeoPart[],
  cx: number,
  cy: number,
  cz: number,
  scale: number,
  yaw: number
): void {
  const s = scale;
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const place = (lx: number, ly: number, lz: number) => ({
    x: cx + lx * cosY + lz * sinY,
    y: cy + ly,
    z: cz - lx * sinY + lz * cosY
  });

  // 1. Cranium dome + sculpted supraorbital brow ridge + cheekbone plates + hinged iron jaw + fangs
  const pCranium = place(0, 0.04 * s, 0);
  outArmor.push({
    geo: new THREE.SphereGeometry(0.32 * s, 20, 14),
    x: pCranium.x, y: pCranium.y, z: pCranium.z, ry: yaw,
    sx: 0.86, sy: 1.16, sz: 1.02
  });

  const pBrow = place(0, 0.14 * s, -0.21 * s);
  outArmor.push({
    geo: makeBossBevelPlate(0.24 * s, 0.065 * s, 1.15, 0.14 * s, 0.02 * s, 3),
    x: pBrow.x, y: pBrow.y, z: pBrow.z, rx: 0.25, ry: yaw
  });

  const pCheeks = place(0, -0.04 * s, -0.19 * s);
  outArmor.push({
    geo: makeBossBevelPlate(0.22 * s, 0.11 * s, 1.25, 0.16 * s, 0.022 * s, 3),
    x: pCheeks.x, y: pCheeks.y, z: pCheeks.z, ry: yaw
  });

  const pJaw = place(0, -0.24 * s, -0.14 * s);
  outArmor.push({
    geo: makeBossBevelPlate(0.14 * s, 0.10 * s, 0.78, 0.20 * s, 0.018 * s, 3),
    x: pJaw.x, y: pJaw.y, z: pJaw.z, rx: 0.22, ry: yaw
  });

  // Metallic fang teeth
  for (let t = -1.5; t <= 1.5; t += 1) {
    const pt = place(t * 0.065 * s, -0.16 * s, -0.28 * s);
    outArmor.push({
      geo: new THREE.ConeGeometry(0.024 * s, 0.095 * s, 8),
      x: pt.x, y: pt.y, z: pt.z, rx: Math.PI, ry: yaw
    });
  }

  // Deep angled glowing orbital eye slits
  const pEyeL = place(-0.10 * s, 0.04 * s, -0.29 * s);
  const pEyeR = place(0.10 * s, 0.04 * s, -0.29 * s);
  outEyes.push(
    { geo: makeBossBevelPlate(0.055 * s, 0.026 * s, 0.7, 0.04 * s, 0.006 * s, 2), x: pEyeL.x, y: pEyeL.y, z: pEyeL.z, rz: 0.24, ry: yaw },
    { geo: makeBossBevelPlate(0.055 * s, 0.026 * s, 0.7, 0.04 * s, 0.006 * s, 2), x: pEyeR.x, y: pEyeR.y, z: pEyeR.z, rz: -0.24, ry: yaw }
  );
}

function buildBossCrescentAxeGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.0, -0.58);
  shape.bezierCurveTo(-0.32, -0.52, -0.58, -0.25, -0.64, 0.08);
  shape.bezierCurveTo(-0.62, 0.45, -0.34, 0.78, 0.02, 0.92);
  shape.lineTo(0.14, 0.36);
  shape.lineTo(0.22, 0.02);
  shape.lineTo(0.14, -0.34);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.10,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.028,
    bevelSegments: 3,
    curveSegments: 14
  });
  geo.center();
  return geo;
}

function buildBossAxeGlowGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.08, -0.60);
  shape.bezierCurveTo(-0.42, -0.52, -0.68, -0.22, -0.70, 0.10);
  shape.bezierCurveTo(-0.68, 0.48, -0.38, 0.84, 0.0, 0.98);
  shape.bezierCurveTo(-0.28, 0.72, -0.50, 0.40, -0.52, 0.08);
  shape.bezierCurveTo(-0.50, -0.22, -0.30, -0.45, -0.02, -0.52);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 14
  });
  geo.center();
  return geo;
}

interface RagdollBody {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  pitch: number;
  yaw: number;
  roll: number;
  angPitch: number;
  angYaw: number;
  angRoll: number;
  bounces: number;
}

function makeRagdollState(): RagdollBody {
  return {
    active: false,
    px: 0, py: 0, pz: 0,
    vx: 0, vy: 0, vz: 0,
    pitch: 0, yaw: 0, roll: 0,
    angPitch: 0, angYaw: 0, angRoll: 0,
    bounces: 0
  };
}

interface SwordsmanVisual {
  root: THREE.Group;
  torso: THREE.Group;
  upperTorso: THREE.Group;
  head: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  telegraphRing: THREE.Mesh;
  slashArc: THREE.Mesh;
  instIndex: number;
  walkPhase: number;
  walkWeight: number;
  lastX: number;
  lastZ: number;
  deathTimer: number;
  ragdoll: RagdollBody;
}

interface DroneVisual {
  root: THREE.Group;
  body: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  telegraphRing: THREE.Mesh;
  deathTimer: number;
  ragdoll: RagdollBody;
}

interface BossVisual {
  root: THREE.Group;
  pelvis: THREE.Group;
  waistSpine: THREE.Group;
  chest: THREE.Group;
  cloak: THREE.Group;
  cloakCloth: VerletClothSimulator;
  head: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  furnaceCore: THREE.Mesh;
  telegraphRing: THREE.Mesh;
  slashArc: THREE.Mesh;
  jumpWarnDisc: THREE.Mesh;
  shockRing: THREE.Mesh;
  sweepBeam: THREE.Mesh;
  fissureRing: THREE.Mesh;
  entryPortalRing: THREE.Mesh;
  entryBeam: THREE.Mesh;
  fissureTimer: number;
  walkPhase: number;
  walkWeight: number;
  lastX: number;
  lastZ: number;
  deathTimer: number;
}

interface SniperVisual {
  root: THREE.Group;
  pelvis: THREE.Group;
  upperTorso: THREE.Group;
  head: THREE.Group;
  rifleArm: THREE.Group;
  supportArm: THREE.Group;
  laserBeam: THREE.Mesh;
  telegraphRing: THREE.Mesh;
  deathTimer: number;
  ragdoll: RagdollBody;
}

interface TurretVisual {
  root: THREE.Group;
  yawHead: THREE.Group;
  pitchCradle: THREE.Group;
  barrelCluster: THREE.Group;
  telegraphRing: THREE.Mesh;
  deathTimer: number;
  ragdoll: RagdollBody;
}

const MAX_SPARKS = 256;

export class EnemyRenderer {
  private readonly scene: THREE.Scene;
  private simWorld: World | null = null;
  private readonly ikOut: TwoBoneIkOutput = { hipX: 0, kneeX: 0, ankleX: 0 };
  private readonly swordsmen = new Map<string, SwordsmanVisual>();
  private readonly swordsmanList: { enemy: EnemyEntity; vis: SwordsmanVisual }[] = [];
  private sChestInst: THREE.InstancedMesh | null = null;
  private sHeadInst: THREE.InstancedMesh | null = null;
  private sRightBicepInst: THREE.InstancedMesh | null = null;
  private sRightForeInst: THREE.InstancedMesh | null = null;
  private sLeftBicepInst: THREE.InstancedMesh | null = null;
  private sLeftForeInst: THREE.InstancedMesh | null = null;
  private sThighInst: THREE.InstancedMesh | null = null;
  private sShinBootInst: THREE.InstancedMesh | null = null;
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly drones = new Map<string, DroneVisual>();
  private readonly bosses = new Map<string, BossVisual>();
  private readonly snipers = new Map<string, SniperVisual>();
  private readonly turrets = new Map<string, TurretVisual>();
  private readonly boltMeshes: THREE.Mesh[] = [];

  // Pre-merged High-Poly Articulated Cyber-Enforcer Geometries (10 draw calls per Swordsman!)
  private readonly swordsmanBodyMat: THREE.MeshStandardMaterial;
  private readonly sChestGeo: THREE.BufferGeometry;
  private readonly sHeadGeo: THREE.BufferGeometry;
  private readonly sRightBicepGeo: THREE.BufferGeometry;
  private readonly sRightForearmBladeGeo: THREE.BufferGeometry;
  private readonly sLeftBicepGeo: THREE.BufferGeometry;
  private readonly sLeftForearmGeo: THREE.BufferGeometry;
  private readonly sThighGeo: THREE.BufferGeometry;
  private readonly sShinBootGeo: THREE.BufferGeometry;

  // Pre-merged High-Poly Articulated Hunter Drone Geometries
  private readonly dHullGeo: THREE.BufferGeometry;
  private readonly dOpticGeo: THREE.BufferGeometry;
  private readonly dWingLGeo: THREE.BufferGeometry;
  private readonly dWingRGeo: THREE.BufferGeometry;

  // Pre-merged Articulated High-Poly Colossus Boss ("Hel-Warden") Geometries (~11,500 tris)
  private readonly bPelvisGeo: THREE.BufferGeometry;
  private readonly bWaistSpineGeo: THREE.BufferGeometry;
  private readonly bChestArmorGeo: THREE.BufferGeometry;
  private readonly bChestCableGeo: THREE.BufferGeometry;
  private readonly bChestEyesGeo: THREE.BufferGeometry;
  private readonly bHeadArmorGeo: THREE.BufferGeometry;
  private readonly bHeadEyesGeo: THREE.BufferGeometry;
  private readonly bFurnaceCoreGeo: THREE.BufferGeometry;
  private readonly bCloakBroochGeo: THREE.BufferGeometry;
  private readonly bCannonBicepGeo: THREE.BufferGeometry;
  private readonly bCannonForearmArmorGeo: THREE.BufferGeometry;
  private readonly bCannonForearmGlowGeo: THREE.BufferGeometry;
  private readonly bHalberdBicepGeo: THREE.BufferGeometry;
  private readonly bHalberdForearmArmorGeo: THREE.BufferGeometry;
  private readonly bHalberdForearmGlowGeo: THREE.BufferGeometry;
  private readonly bThighGeo: THREE.BufferGeometry;
  private readonly bShinArmorGeo: THREE.BufferGeometry;
  private readonly bShinGlowGeo: THREE.BufferGeometry;
  private readonly bFootArmorGeo: THREE.BufferGeometry;

  // Pre-merged Articulated Sniper & 3-Burst Auto-Turret Geometries
  private readonly snPelvisLegsGeo: THREE.BufferGeometry;
  private readonly snTorsoArmorGeo: THREE.BufferGeometry;
  private readonly snTorsoGlowGeo: THREE.BufferGeometry;
  private readonly snHeadGeo: THREE.BufferGeometry;
  private readonly snHeadEyeGeo: THREE.BufferGeometry;
  private readonly snRifleArmGeo: THREE.BufferGeometry;
  private readonly snRifleGlowGeo: THREE.BufferGeometry;
  private readonly snSupportArmGeo: THREE.BufferGeometry;

  private readonly tuBaseGeo: THREE.BufferGeometry;
  private readonly tuYawMountGeo: THREE.BufferGeometry;
  private readonly tuPitchHousingGeo: THREE.BufferGeometry;
  private readonly tuGlowGeo: THREE.BufferGeometry;
  private readonly tuBarrelClusterGeo: THREE.BufferGeometry;

  private readonly sniperLaserGeo: THREE.BufferGeometry;
  private readonly bossSweepBeamGeo: THREE.BufferGeometry;
  private readonly bossFissureRingGeo: THREE.BufferGeometry;
  private readonly bossEntryPortalGeo: THREE.BufferGeometry;
  private readonly bossEntryBeamGeo: THREE.BufferGeometry;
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

    // 1. High-Poly Articulated Swordsman (Reference Image 3 Cyborg Katana Enforcer)
    // Uses HDR vertexColors (> 1.0 self-illuminates eyes, chest core vents & thermal sword edge in 1 pass!)
    this.swordsmanBodyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.72
    });
    this.swordsmanBodyMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#ifdef USE_COLOR
            diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);
          #endif`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          #ifdef USE_COLOR
            totalEmissiveRadiance += max(vec3(0.0), vColor.rgb - vec3(1.0));
          #endif`
        );
    };

    const cArmor: [number, number, number] = [0.22, 0.27, 0.34];
    const cDarkWeave: [number, number, number] = [0.09, 0.11, 0.14];
    const cMuscle: [number, number, number] = [0.62, 0.42, 0.38];
    const cCable: [number, number, number] = [0.36, 0.42, 0.50];
    const cCrimson: [number, number, number] = [0.68, 0.10, 0.16];
    const cEmberGlow: [number, number, number] = [3.6, 2.1, 0.6];
    const cBladeGlow: [number, number, number] = [4.0, 1.12, 1.22];

    const sTorsoPts: THREE.Vector2[] = [
      new THREE.Vector2(0.01, -0.05),
      new THREE.Vector2(0.165, 0.0),
      new THREE.Vector2(0.175, 0.12),
      new THREE.Vector2(0.225, 0.28),
      new THREE.Vector2(0.242, 0.40),
      new THREE.Vector2(0.165, 0.48),
      new THREE.Vector2(0.01, 0.49)
    ];
    this.sChestGeo = buildMergedBoneGeometry([
      // Sculpted biomechanical torso + belt overlap + hip tasset plates
      { geo: new THREE.LatheGeometry(sTorsoPts, 20), x: 0, y: 0, z: 0, sz: 0.68, color: cMuscle },
      { geo: new THREE.TorusGeometry(0.165, 0.032, 10, 20), x: 0, y: -0.04, z: 0, rx: Math.PI * 0.5, sz: 0.74, color: cArmor },
      { geo: makeBossBevelPlate(0.055, 0.09, 0.75, 0.14, 0.010, 2), x: -0.18, y: -0.08, z: -0.02, ry: 0.25, color: cArmor },
      { geo: makeBossBevelPlate(0.055, 0.09, 0.75, 0.14, 0.010, 2), x: 0.18, y: -0.08, z: -0.02, ry: -0.25, color: cArmor },
      // Asymmetrical right cyborg shoulder/chest carapace & titanium cables
      { geo: makeBossBevelPlate(0.13, 0.15, 1.15, 0.10, 0.014, 3), x: 0.12, y: 0.30, z: -0.11, rx: -0.12, ry: -0.18, color: cArmor },
      { geo: makeBossBevelPlate(0.09, 0.10, 1.05, 0.07, 0.010, 2), x: -0.12, y: 0.34, z: -0.09, rx: -0.12, ry: 0.22, color: cArmor },
      { geo: new THREE.SphereGeometry(0.138, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), x: 0.27, y: 0.40, z: 0, rz: -0.45, sy: 0.82, color: cArmor },
      { geo: new THREE.SphereGeometry(0.115, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), x: -0.26, y: 0.40, z: 0, rz: 0.42, sy: 0.80, color: cCrimson },
      { geo: makeBossBevelPlate(0.14, 0.16, 0.82, 0.08, 0.012, 2), x: 0, y: 0.28, z: 0.13, color: cArmor },
      { geo: new THREE.TorusGeometry(0.125, 0.032, 10, 20), x: 0, y: 0.48, z: 0, rx: Math.PI * 0.48, color: cArmor },
      { geo: new THREE.TorusGeometry(0.19, 0.028, 10, 18, Math.PI * 0.85), x: -0.12, y: 0.39, z: -0.03, rx: 0.45, rz: -0.6, color: cCable },
      { geo: new THREE.TorusGeometry(0.19, 0.028, 10, 18, Math.PI * 0.85), x: 0.12, y: 0.39, z: -0.03, rx: 0.45, rz: -2.5, color: cCable },
      { geo: makeBossCurveTube([[0, 0.04, 0.14], [0, 0.24, 0.17], [0, 0.45, 0.12]], 0.034, 14, 8), color: cCable },
      // Glowing molten amber abdominal core slats & rear jet vent
      { geo: makeBossBevelPlate(0.085, 0.025, 0.9, 0.035, 0.005, 2), x: 0, y: 0.18, z: -0.138, color: cEmberGlow },
      { geo: makeBossBevelPlate(0.075, 0.022, 0.9, 0.035, 0.005, 2), x: 0, y: 0.11, z: -0.135, color: cEmberGlow },
      { geo: makeBossBevelPlate(0.065, 0.020, 0.9, 0.035, 0.005, 2), x: 0, y: 0.04, z: -0.130, color: cEmberGlow },
      { geo: new THREE.CylinderGeometry(0.038, 0.038, 0.06, 10), x: 0, y: 0.34, z: 0.175, rx: Math.PI * 0.5, color: cEmberGlow }
    ]);

    const sHeadParts: GeoPart[] = [];
    const sEyeParts: GeoPart[] = [];
    addSculptedBossSkull(sHeadParts, sEyeParts, 0, 0.04, -0.01, 0.44, 0);
    for (let i = 0; i < sHeadParts.length; i++) sHeadParts[i].color = cArmor;
    for (let i = 0; i < sEyeParts.length; i++) sEyeParts[i].color = cEmberGlow;
    sHeadParts.push(
      { geo: new THREE.CylinderGeometry(0.032, 0.032, 0.08, 10), x: -0.065, y: -0.06, z: -0.11, rx: Math.PI * 0.5, color: cCable },
      { geo: new THREE.CylinderGeometry(0.032, 0.032, 0.08, 10), x: 0.065, y: -0.06, z: -0.11, rx: Math.PI * 0.5, color: cCable },
      ...sEyeParts
    );
    this.sHeadGeo = buildMergedBoneGeometry(sHeadParts);

    this.sRightBicepGeo = buildMergedBoneGeometry([
      { geo: new THREE.CapsuleGeometry(0.068, 0.15, 6, 14), x: 0, y: -0.13, z: 0, color: cArmor },
      { geo: new THREE.SphereGeometry(0.056, 12, 10), x: 0, y: -0.24, z: 0, color: cCable }
    ]);
    this.sRightForearmBladeGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.062, 0.048, 0.24, 14), x: 0, y: -0.12, z: -0.01, color: cArmor },
      { geo: makeBossBevelPlate(0.050, 0.065, 0.85, 0.08, 0.008, 2), x: 0, y: -0.17, z: -0.035, color: cCable },
      { geo: new THREE.CylinderGeometry(0.018, 0.016, 0.26, 12), x: 0, y: -0.26, z: -0.06, rx: Math.PI * 0.5, color: cDarkWeave },
      { geo: new THREE.TorusGeometry(0.048, 0.009, 8, 18), x: 0, y: -0.26, z: -0.19, color: cCable },
      { geo: makeBossBevelPlate(0.014, 0.026, 0.9, 1.08, 0.004, 2), x: 0, y: -0.25, z: -0.74, color: cCable },
      { geo: makeBossBevelPlate(0.007, 0.016, 0.95, 1.09, 0.003, 2), x: 0, y: -0.275, z: -0.74, color: cBladeGlow }
    ]);

    this.sLeftBicepGeo = buildMergedBoneGeometry([
      { geo: new THREE.CapsuleGeometry(0.066, 0.15, 6, 14), x: 0, y: -0.13, z: 0, color: cMuscle },
      { geo: new THREE.SphereGeometry(0.054, 12, 10), x: 0, y: -0.24, z: 0, color: cArmor }
    ]);
    const sLeftForeParts: GeoPart[] = [
      { geo: new THREE.CylinderGeometry(0.058, 0.044, 0.24, 14), x: 0, y: -0.12, z: -0.01, color: cMuscle },
      { geo: makeBossBevelPlate(0.046, 0.055, 0.88, 0.075, 0.008, 2), x: 0, y: -0.18, z: -0.03, color: cArmor }
    ];
    for (let f = 0; f < 4; f++) {
      sLeftForeParts.push({
        geo: new THREE.CapsuleGeometry(0.010, 0.045, 5, 8),
        x: 0.012 - f * 0.010, y: -0.28, z: -0.01 - f * 0.014, rx: 0.25, color: cCable
      });
    }
    this.sLeftForearmGeo = buildMergedBoneGeometry(sLeftForeParts);

    const sThighPts: THREE.Vector2[] = [
      new THREE.Vector2(0.01, -0.44),
      new THREE.Vector2(0.072, -0.41),
      new THREE.Vector2(0.088, -0.22),
      new THREE.Vector2(0.096, -0.04),
      new THREE.Vector2(0.01, 0.0)
    ];
    this.sThighGeo = buildMergedBoneGeometry([
      { geo: new THREE.LatheGeometry(sThighPts, 16), x: 0, y: 0, z: 0, color: cDarkWeave },
      { geo: new THREE.SphereGeometry(0.070, 12, 10), x: 0, y: -0.42, z: 0, color: cArmor }
    ]);
    const sShinPts: THREE.Vector2[] = [
      new THREE.Vector2(0.01, -0.40),
      new THREE.Vector2(0.062, -0.37),
      new THREE.Vector2(0.076, -0.16),
      new THREE.Vector2(0.068, 0.0),
      new THREE.Vector2(0.01, 0.02)
    ];
    this.sShinBootGeo = buildMergedBoneGeometry([
      { geo: new THREE.LatheGeometry(sShinPts, 16), x: 0, y: 0, z: 0, color: cDarkWeave },
      { geo: makeBossBevelPlate(0.062, 0.072, 0.82, 0.048, 0.008, 2), x: 0, y: 0.01, z: -0.068, color: cArmor },
      { geo: makeBossBevelPlate(0.054, 0.145, 0.80, 0.05, 0.008, 2), x: 0, y: -0.18, z: -0.062, color: cArmor },
      { geo: makeBossBevelPlate(0.072, 0.048, 0.82, 0.22, 0.010, 2), x: 0, y: -0.43, z: -0.045, color: cArmor },
      { geo: new THREE.CylinderGeometry(0.014, 0.014, 0.18, 10), x: 0, y: -0.32, z: 0.075, rx: 0.12, color: cCable }
    ]);

    // 2. High-Poly Articulated Hunter Drone (Fuselage + Banking Thruster Wing Pods)
    this.dHullGeo = buildMergedBoneGeometry([
      { geo: new THREE.SphereGeometry(0.36, 18, 14), sx: 1.25, sy: 0.72, sz: 1.48 },
      { geo: makeBossBevelPlate(0.28, 0.10, 0.75, 0.52, 0.02, 2), x: 0, y: 0.16, z: 0.04 },
      { geo: new THREE.TorusGeometry(0.28, 0.045, 10, 20, Math.PI), x: 0, y: -0.16, z: -0.12, rx: 1.2 },
      { geo: makeBossCurveTube([[-0.18, -0.10, 0.12], [0, -0.22, 0.28], [0.18, -0.10, 0.12]], 0.035, 14, 8) }
    ]);
    this.dOpticGeo = buildMergedBoneGeometry([
      { geo: new THREE.SphereGeometry(0.14, 16, 12), x: 0, y: 0.0, z: -0.50 },
      { geo: new THREE.TorusGeometry(0.17, 0.028, 10, 20), x: 0, y: 0.0, z: -0.48 }
    ]);
    const makeDroneWingGeo = (side: number) => buildMergedBoneGeometry([
      { geo: makeBossBevelPlate(0.26, 0.055, 0.68, 0.34, 0.015, 2), x: side * 0.24, y: 0.02, z: 0.04, rz: side * -0.15 },
      { geo: new THREE.CylinderGeometry(0.085, 0.105, 0.42, 16), x: side * 0.46, y: 0.02, z: 0.02, rx: Math.PI * 0.5 },
      { geo: new THREE.ConeGeometry(0.085, 0.28, 12), x: side * 0.46, y: 0.02, z: -0.28, rx: -Math.PI * 0.5 }
    ]);
    this.dWingLGeo = makeDroneWingGeo(-1);
    this.dWingRGeo = makeDroneWingGeo(1);

    // 3. Articulated High-Poly Sculpted Colossus Boss ("HEL-WARDEN")
    // 3a. Pelvis Girdle + Hip Tassets
    this.bPelvisGeo = buildMergedBoneGeometry([
      { geo: makeBossBevelPlate(0.58, 0.22, 0.78, 0.56, 0.035, 3), x: 0, y: 0.0, z: 0.04 },
      { geo: new THREE.TorusGeometry(0.52, 0.08, 14, 28), x: 0, y: 0.05, z: 0, rx: Math.PI * 0.5, sz: 0.75 },
      { geo: makeBossBevelPlate(0.24, 0.26, 0.72, 0.14, 0.025, 3), x: -0.46, y: -0.14, z: -0.18, ry: 0.32, rx: -0.12 },
      { geo: makeBossBevelPlate(0.24, 0.26, 0.72, 0.14, 0.025, 3), x: 0.46, y: -0.14, z: -0.18, ry: -0.32, rx: -0.12 },
      { geo: new THREE.SphereGeometry(0.32, 18, 12), x: 0, y: 0.22, z: 0 }
    ]);

    // 3b. Articulated Waist / Abdominal Spine Core
    this.bWaistSpineGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.38, 0.36, 0.34, 22), x: 0, y: 0.06, z: 0, sz: 0.78 },
      { geo: new THREE.TorusGeometry(0.40, 0.052, 12, 24), x: 0, y: 0.02, z: 0, rx: Math.PI * 0.5, sz: 0.76 },
      { geo: new THREE.TorusGeometry(0.42, 0.052, 12, 24), x: 0, y: 0.14, z: 0, rx: Math.PI * 0.5, sz: 0.76 }
    ]);

    // 3c. Chest Cuirass + Shoulder Pauldrons + Flanking Skulls + Crown Halo (shifted to waist-local)
    const bArmorParts: GeoPart[] = [];
    const bEyesParts: GeoPart[] = [];
    addSculptedBossSkull(bArmorParts, bEyesParts, 0.68, 0.94, -0.32, 0.88, -0.28);
    addSculptedBossSkull(bArmorParts, bEyesParts, -0.68, 0.94, -0.32, 0.88, 0.28);

    bArmorParts.push(
      { geo: makeBossBevelPlate(0.68, 0.56, 0.86, 0.44, 0.04, 3), x: 0, y: 0.38, z: 0.34 },
      { geo: makeBossBevelPlate(0.46, 0.48, 0.76, 0.24, 0.03, 3), x: 0, y: 0.48, z: 0.50 },
      { geo: new THREE.SphereGeometry(0.46, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.58), x: 0.86, y: 0.94, z: -0.04, rz: -0.42, sy: 0.82 },
      { geo: new THREE.SphereGeometry(0.46, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.58), x: -0.86, y: 0.94, z: -0.04, rz: 0.42, sy: 0.82 },
      { geo: makeBossBevelPlate(0.24, 0.65, 0.84, 0.34, 0.03, 3), x: 0.80, y: 0.40, z: 0.08, rz: -0.12 },
      { geo: makeBossBevelPlate(0.24, 0.65, 0.84, 0.34, 0.03, 3), x: -0.80, y: 0.40, z: 0.08, rz: 0.12 }
    );
    for (let s = -4; s <= 4; s++) {
      const h = 0.78 - Math.abs(s) * 0.06;
      bArmorParts.push(
        { geo: new THREE.CylinderGeometry(0.11, 0.12, 0.10, 12), x: s * 0.15, y: 1.22 - Math.abs(s) * 0.04, z: 0.18, rz: -s * 0.14, rx: -0.22 },
        { geo: new THREE.ConeGeometry(0.085, h, 10), x: s * 0.15, y: 1.60 - Math.abs(s) * 0.05, z: 0.25, rz: -s * 0.14, rx: -0.22 }
      );
    }
    this.bChestArmorGeo = buildMergedBoneGeometry(bArmorParts);
    this.bChestEyesGeo = buildMergedBoneGeometry(bEyesParts);

    // Independent Central Dread Skull Head (rotates to glare at player!)
    const bHeadArmor: GeoPart[] = [];
    const bHeadEyes: GeoPart[] = [];
    addSculptedBossSkull(bHeadArmor, bHeadEyes, 0, 0.08, 0, 1.08, 0);
    bHeadArmor.push({ geo: new THREE.CylinderGeometry(0.20, 0.24, 0.26, 16), x: 0, y: -0.18, z: 0.04 });
    this.bHeadArmorGeo = buildMergedBoneGeometry(bHeadArmor);
    this.bHeadEyesGeo = buildMergedBoneGeometry(bHeadEyes);

    const bCableParts: GeoPart[] = [];
    for (let r = 0; r < 5; r++) {
      const yOff = 0.74 - r * 0.19;
      const rad = 0.58 - r * 0.04;
      bCableParts.push(
        { geo: new THREE.TorusGeometry(rad, 0.068, 12, 24, Math.PI * 0.88), x: 0.45, y: yOff, z: -0.14, rx: 0.55, ry: 0.2, rz: -2.45 },
        { geo: new THREE.TorusGeometry(rad, 0.068, 12, 24, Math.PI * 0.88), x: -0.45, y: yOff, z: -0.14, rx: 0.55, ry: -0.2, rz: -0.70 }
      );
    }
    bCableParts.push(
      { geo: makeBossCurveTube([[0.46, 1.04, -0.02], [0.22, 0.68, -0.34], [0.06, -0.08, -0.22]], 0.085, 22, 12) },
      { geo: makeBossCurveTube([[-0.46, 1.04, -0.02], [-0.22, 0.68, -0.34], [-0.06, -0.08, -0.22]], 0.085, 22, 12) },
      { geo: makeBossCurveTube([[0.32, 1.10, 0.46], [0.40, 0.38, 0.62], [0.24, -0.28, 0.42]], 0.075, 20, 12) },
      { geo: makeBossCurveTube([[-0.32, 1.10, 0.46], [-0.40, 0.38, 0.62], [-0.24, -0.28, 0.42]], 0.075, 20, 12) }
    );
    this.bChestCableGeo = buildMergedBoneGeometry(bCableParts);

    const furnaceParts: GeoPart[] = [
      { geo: new THREE.IcosahedronGeometry(0.37, 2), x: 0, y: 0.30, z: -0.06, sx: 1.02, sy: 1.38, sz: 0.76 },
      { geo: new THREE.TorusGeometry(0.44, 0.048, 12, 28), x: 0, y: 0.30, z: -0.10 },
      { geo: new THREE.TorusGeometry(0.30, 0.036, 10, 24), x: 0, y: 0.30, z: -0.14, rx: 0.35 }
    ];
    for (let f = 0; f < 6; f++) {
      const ang = (f * Math.PI) / 3;
      furnaceParts.push({
        geo: new THREE.ConeGeometry(0.08, 0.32, 8),
        x: Math.cos(ang) * 0.32,
        y: 0.30 + Math.sin(ang) * 0.40,
        z: -0.12,
        rz: ang - Math.PI * 0.5
      });
    }
    this.bFurnaceCoreGeo = buildMergedBoneGeometry(furnaceParts);

    // Shoulder Cloak Brooch Anchor (Cape cloth itself is dynamically simulated via VerletClothSimulator per Boss)
    this.bCloakBroochGeo = new THREE.SphereGeometry(0.16, 14, 10);

    // 3d. Boss Right Arm: Bicep -> True Elbow Hinge -> Twin-Barrel Siege Cannon
    this.bCannonBicepGeo = buildMergedBoneGeometry([
      { geo: new THREE.CapsuleGeometry(0.22, 0.44, 8, 20), x: 0.04, y: -0.26, z: -0.02 },
      { geo: new THREE.SphereGeometry(0.20, 18, 12), x: 0.08, y: -0.56, z: -0.04 }
    ]);
    const cannonForeArmor: GeoPart[] = [
      { geo: new THREE.CylinderGeometry(0.19, 0.19, 0.34, 20), x: 0.08, y: -0.08, z: -0.10, rz: Math.PI * 0.5 },
      { geo: makeBossBevelPlate(0.27, 0.25, 0.85, 1.45, 0.035, 3), x: 0.10, y: -0.22, z: -0.54, rx: 0.08 },
      { geo: makeBossBevelPlate(0.21, 0.17, 0.82, 0.62, 0.025, 3), x: 0.10, y: -0.26, z: -1.36, rx: 0.08 },
      { geo: new THREE.CylinderGeometry(0.11, 0.13, 0.72, 20), x: 0.00, y: -0.24, z: -1.64, rx: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.11, 0.13, 0.72, 20), x: 0.20, y: -0.24, z: -1.64, rx: Math.PI * 0.5 },
      { geo: new THREE.TorusGeometry(0.125, 0.028, 10, 20), x: 0.00, y: -0.24, z: -1.94 },
      { geo: new THREE.TorusGeometry(0.125, 0.028, 10, 20), x: 0.20, y: -0.24, z: -1.94 },
      { geo: new THREE.CylinderGeometry(0.20, 0.20, 0.52, 20), x: 0.10, y: -0.48, z: -0.60, rx: Math.PI * 0.5 }
    ];
    for (let fin = 0; fin < 7; fin++) {
      cannonForeArmor.push({
        geo: makeBossBevelPlate(0.20, 0.055, 0.72, 0.06, 0.012, 2),
        x: 0.10, y: 0.04, z: -0.22 - fin * 0.17
      });
    }
    this.bCannonForearmArmorGeo = buildMergedBoneGeometry(cannonForeArmor);

    const cannonForeGlow: GeoPart[] = [
      { geo: new THREE.SphereGeometry(0.12, 14, 10), x: 0.00, y: -0.24, z: -1.98 },
      { geo: new THREE.SphereGeometry(0.12, 14, 10), x: 0.20, y: -0.24, z: -1.98 }
    ];
    for (let coil = 0; coil < 5; coil++) {
      cannonForeGlow.push({
        geo: new THREE.TorusGeometry(0.19, 0.028, 10, 22),
        x: 0.10, y: -0.18 + coil * 0.015, z: -0.28 - coil * 0.22
      });
    }
    this.bCannonForearmGlowGeo = buildMergedBoneGeometry(cannonForeGlow);

    // 3e. Boss Left Arm: Bicep -> True Elbow Hinge -> Gauntlet & Crescent Imperial Halberd
    this.bHalberdBicepGeo = buildMergedBoneGeometry([
      { geo: new THREE.CapsuleGeometry(0.20, 0.44, 8, 20), x: -0.04, y: -0.26, z: -0.02 },
      { geo: new THREE.SphereGeometry(0.19, 18, 12), x: -0.08, y: -0.56, z: -0.04 }
    ]);
    const halberdFore: GeoPart[] = [
      { geo: makeBossBevelPlate(0.15, 0.17, 0.85, 0.64, 0.025, 3), x: -0.06, y: -0.16, z: -0.32, rx: 0.16 },
      { geo: new THREE.CylinderGeometry(0.058, 0.058, 4.5, 18), x: -0.16, y: 0.22, z: -1.30, rx: 1.15, ry: 0.22 },
      { geo: new THREE.ConeGeometry(0.08, 0.42, 12), x: 0.30, y: -0.68, z: 0.52, rx: -1.98, ry: 0.22 },
      { geo: buildBossCrescentAxeGeo(), x: -0.52, y: 1.08, z: -2.96, rx: 0.35, ry: 0.22 + Math.PI * 0.5 },
      { geo: new THREE.ConeGeometry(0.14, 0.72, 12), x: -0.48, y: 1.64, z: -2.99, rx: 0.38, ry: 0.22 },
      { geo: new THREE.ConeGeometry(0.10, 0.56, 10), x: -0.28, y: 1.00, z: -2.59, rx: -Math.PI * 0.45, ry: 0.22 }
    ];
    for (let f = 0; f < 4; f++) {
      halberdFore.push({
        geo: new THREE.CapsuleGeometry(0.032, 0.12, 6, 10),
        x: -0.08 - f * 0.02, y: -0.16, z: -0.48 - f * 0.04, rz: 0.65
      });
    }
    this.bHalberdForearmArmorGeo = buildMergedBoneGeometry(halberdFore);
    this.bHalberdForearmGlowGeo = buildMergedBoneGeometry([
      { geo: buildBossAxeGlowGeo(), x: -0.56, y: 1.10, z: -3.08, rx: 0.35, ry: 0.22 + Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.042, 0.042, 0.62, 12), x: -0.48, y: 1.58, z: -3.02, rx: 0.38, ry: 0.22 }
    ]);

    // 3f. Boss Legs: Thigh -> True Knee Hinge -> Hydraulic Shin/Piston -> True Ankle Hinge -> 3-Talon Stomper Foot
    const bThighPts: THREE.Vector2[] = [
      new THREE.Vector2(0.02, -0.92),
      new THREE.Vector2(0.20, -0.82),
      new THREE.Vector2(0.25, -0.48),
      new THREE.Vector2(0.28, -0.16),
      new THREE.Vector2(0.02, 0.0)
    ];
    this.bThighGeo = buildMergedBoneGeometry([
      { geo: new THREE.LatheGeometry(bThighPts, 24), x: 0, y: 0, z: 0 },
      { geo: makeBossBevelPlate(0.20, 0.32, 0.84, 0.18, 0.025, 3), x: 0, y: -0.42, z: -0.18 },
      { geo: new THREE.SphereGeometry(0.22, 18, 14), x: 0, y: -0.88, z: 0 }
    ]);
    this.bShinArmorGeo = buildMergedBoneGeometry([
      { geo: makeBossBevelPlate(0.22, 0.20, 0.78, 0.42, 0.03, 3), x: 0, y: -0.02, z: -0.06 },
      { geo: new THREE.ConeGeometry(0.11, 0.32, 10), x: 0, y: -0.02, z: -0.34, rx: -Math.PI * 0.48 },
      { geo: makeBossBevelPlate(0.21, 0.42, 0.88, 0.40, 0.03, 3), x: 0, y: -0.52, z: 0.02 },
      { geo: new THREE.CylinderGeometry(0.075, 0.075, 0.78, 16), x: 0, y: -0.42, z: 0.24, rx: 0.14 },
      { geo: new THREE.SphereGeometry(0.18, 16, 12), x: 0, y: -0.90, z: 0 }
    ]);
    this.bShinGlowGeo = buildMergedBoneGeometry([
      { geo: makeBossBevelPlate(0.045, 0.28, 0.8, 0.04, 0.008, 2), x: 0, y: -0.52, z: -0.22 },
      { geo: new THREE.TorusGeometry(0.13, 0.024, 10, 20), x: 0, y: -0.02, z: -0.22 }
    ]);
    this.bFootArmorGeo = buildMergedBoneGeometry([
      { geo: makeBossBevelPlate(0.26, 0.12, 0.85, 0.68, 0.025, 3), x: 0, y: 0.0, z: -0.08 },
      { geo: new THREE.ConeGeometry(0.085, 0.38, 12), x: -0.16, y: -0.03, z: -0.52, rx: -Math.PI * 0.48 },
      { geo: new THREE.ConeGeometry(0.095, 0.42, 12), x: 0.0, y: -0.03, z: -0.55, rx: -Math.PI * 0.48 },
      { geo: new THREE.ConeGeometry(0.085, 0.38, 12), x: 0.16, y: -0.03, z: -0.52, rx: -Math.PI * 0.48 }
    ]);

    // 4. Articulated High-Poly Laser Sniper & Multi-Axis Auto-Turret Geometries
    this.snPelvisLegsGeo = buildMergedBoneGeometry([
      // Left & right armored greaves, thigh plates, boots & hip girdle
      { geo: new THREE.CapsuleGeometry(0.085, 0.36, 6, 12), x: -0.14, y: 0.68, z: 0.04, rx: 0.32 },
      { geo: new THREE.CapsuleGeometry(0.075, 0.36, 6, 12), x: -0.14, y: 0.28, z: 0.02, rx: -0.22 },
      { geo: makeBossBevelPlate(0.068, 0.05, 0.8, 0.22, 0.01, 2), x: -0.14, y: 0.06, z: -0.04 },
      { geo: new THREE.CapsuleGeometry(0.085, 0.36, 6, 12), x: 0.14, y: 0.68, z: -0.04, rx: -0.24 },
      { geo: new THREE.CapsuleGeometry(0.075, 0.36, 6, 12), x: 0.14, y: 0.28, z: -0.02, rx: 0.18 },
      { geo: makeBossBevelPlate(0.068, 0.05, 0.8, 0.22, 0.01, 2), x: 0.14, y: 0.06, z: -0.04 },
      { geo: makeBossBevelPlate(0.18, 0.08, 0.9, 0.22, 0.015, 2), x: 0, y: 0.88, z: 0 }
    ]);
    this.snTorsoArmorGeo = buildMergedBoneGeometry([
      { geo: makeBossBevelPlate(0.22, 0.24, 1.08, 0.24, 0.022, 3), x: 0, y: 0.25, z: 0 },
      { geo: makeBossBevelPlate(0.16, 0.20, 0.85, 0.18, 0.018, 2), x: 0, y: 0.28, z: 0.18 },
      { geo: new THREE.SphereGeometry(0.11, 14, 10), x: 0.25, y: 0.42, z: 0 },
      { geo: new THREE.SphereGeometry(0.11, 14, 10), x: -0.25, y: 0.42, z: 0 }
    ]);
    this.snTorsoGlowGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.032, 0.032, 0.32, 10), x: -0.08, y: 0.30, z: 0.27 },
      { geo: new THREE.CylinderGeometry(0.032, 0.032, 0.32, 10), x: 0.08, y: 0.30, z: 0.27 }
    ]);
    this.snHeadGeo = buildMergedBoneGeometry([
      { geo: new THREE.SphereGeometry(0.14, 18, 14), x: 0, y: 0.05, z: 0, sx: 0.88, sy: 1.05, sz: 1.15 },
      { geo: makeBossBevelPlate(0.11, 0.08, 0.72, 0.12, 0.015, 2), x: 0, y: 0.03, z: -0.10 }
    ]);
    this.snHeadEyeGeo = buildMergedBoneGeometry([
      { geo: makeBossBevelPlate(0.075, 0.022, 0.85, 0.04, 0.004, 2), x: 0, y: 0.04, z: -0.165 },
      { geo: new THREE.CylinderGeometry(0.032, 0.032, 0.05, 12), x: 0.04, y: 0.05, z: -0.175, rx: Math.PI * 0.5 }
    ]);
    this.snRifleArmGeo = buildMergedBoneGeometry([
      { geo: new THREE.CapsuleGeometry(0.055, 0.26, 6, 12), x: -0.02, y: -0.12, z: -0.08, rx: 0.85 },
      { geo: makeBossBevelPlate(0.065, 0.08, 0.85, 1.56, 0.012, 2), x: -0.04, y: -0.16, z: -0.56 },
      { geo: new THREE.CylinderGeometry(0.035, 0.035, 0.24, 12), x: -0.04, y: -0.06, z: -0.36, rx: Math.PI * 0.5 }
    ]);
    this.snRifleGlowGeo = buildMergedBoneGeometry([
      { geo: new THREE.BoxGeometry(0.045, 0.06, 0.85), x: -0.04, y: -0.16, z: -0.92 },
      { geo: new THREE.SphereGeometry(0.05, 12, 10), x: 0, y: 0.02, z: -0.30 }
    ]);
    this.snSupportArmGeo = buildMergedBoneGeometry([
      { geo: new THREE.CapsuleGeometry(0.052, 0.28, 6, 12), x: 0.06, y: -0.12, z: -0.14, rx: 1.05, ry: -0.35 },
      { geo: new THREE.CapsuleGeometry(0.046, 0.26, 6, 12), x: 0.22, y: -0.16, z: -0.36, rx: 1.25, ry: -0.45 }
    ]);

    this.tuBaseGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.42, 0.60, 0.52, 12), x: 0, y: 0.26, z: 0 },
      { geo: new THREE.CylinderGeometry(0.24, 0.28, 0.36, 12), x: 0, y: 0.64, z: 0 },
      { geo: new THREE.TorusGeometry(0.48, 0.05, 8, 20), x: 0, y: 0.10, z: 0, rx: Math.PI * 0.5 }
    ]);
    this.tuYawMountGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.32, 0.34, 0.20, 14), x: 0, y: 0.0, z: 0 },
      { geo: makeBossBevelPlate(0.06, 0.22, 0.8, 0.26, 0.015, 2), x: -0.34, y: 0.14, z: 0 },
      { geo: makeBossBevelPlate(0.06, 0.22, 0.8, 0.26, 0.015, 2), x: 0.34, y: 0.14, z: 0 }
    ]);
    this.tuPitchHousingGeo = buildMergedBoneGeometry([
      { geo: makeBossBevelPlate(0.28, 0.22, 0.88, 0.68, 0.025, 3), x: 0, y: 0, z: 0.04 },
      { geo: new THREE.CylinderGeometry(0.16, 0.16, 0.24, 14), x: 0, y: 0.20, z: -0.05, rx: Math.PI * 0.5 }
    ]);
    this.tuGlowGeo = buildMergedBoneGeometry([
      { geo: new THREE.SphereGeometry(0.13, 14, 12), x: 0, y: 0.20, z: -0.18 },
      { geo: new THREE.TorusGeometry(0.20, 0.024, 8, 18), x: 0, y: 0, z: -0.34 }
    ]);
    this.tuBarrelClusterGeo = buildMergedBoneGeometry([
      { geo: new THREE.CylinderGeometry(0.048, 0.048, 0.82, 12), x: -0.10, y: 0.06, z: 0, rx: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.048, 0.048, 0.82, 12), x: 0.10, y: 0.06, z: 0, rx: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.048, 0.048, 0.82, 12), x: 0, y: -0.09, z: 0, rx: Math.PI * 0.5 },
      { geo: new THREE.TorusGeometry(0.14, 0.025, 8, 18), x: 0, y: 0, z: -0.26 },
      { geo: new THREE.TorusGeometry(0.14, 0.025, 8, 18), x: 0, y: 0, z: 0.22 }
    ]);

    this.sniperLaserGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6);
    this.sniperLaserGeo.rotateX(Math.PI * 0.5);
    this.sniperLaserGeo.translate(0, 0, 0.5);

    this.bossSweepBeamGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.0, 10);
    this.bossSweepBeamGeo.rotateX(-Math.PI * 0.5);
    this.bossSweepBeamGeo.translate(0, 0, -0.5);

    this.bossFissureRingGeo = new THREE.RingGeometry(0.75, 1.30, 32);
    this.bossFissureRingGeo.rotateX(-Math.PI * 0.5);

    this.bossEntryPortalGeo = new THREE.TorusGeometry(4.4, 0.24, 10, 40);
    this.bossEntryPortalGeo.rotateX(Math.PI * 0.5);

    this.bossEntryBeamGeo = new THREE.CylinderGeometry(1.15, 2.2, 26.5, 18, 1, true);
    this.bossEntryBeamGeo.translate(0, 13.25, 0);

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
      for (const vis of this.bosses.values()) {
        vis.fissureTimer = 0.95;
        vis.fissureRing.position.set(p.posX, p.posY - 0.22, p.posZ);
        vis.fissureRing.visible = true;
      }
    });
    EventBus.on('BossPhase2', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, 0xff3010, 80, 19.0);
    });
    EventBus.on('BossPostureBroken', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, 0xffe040, 64, 15.0);
    });
    EventBus.on('PylonDestroyed', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, 0x30f0ff, 42, 13.0);
    });
    EventBus.on('BossEntryImpact', (p) => {
      this.spawnBurst(p.posX, p.posY, p.posZ, 0xff5a18, 96, 19.5);
      for (const vis of this.bosses.values()) {
        vis.fissureTimer = 1.15;
        vis.fissureRing.position.set(p.posX, p.posY - 0.22, p.posZ);
        vis.fissureRing.visible = true;
      }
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
    this.simWorld = null;
    for (const vis of this.swordsmen.values()) {
      this.scene.remove(vis.root);
    }
    this.swordsmen.clear();
    this.swordsmanList.length = 0;
    const clearInst = (inst: THREE.InstancedMesh | null): null => {
      if (inst) {
        this.scene.remove(inst);
        inst.dispose();
      }
      return null;
    };
    this.sChestInst = clearInst(this.sChestInst);
    this.sHeadInst = clearInst(this.sHeadInst);
    this.sRightBicepInst = clearInst(this.sRightBicepInst);
    this.sRightForeInst = clearInst(this.sRightForeInst);
    this.sLeftBicepInst = clearInst(this.sLeftBicepInst);
    this.sLeftForeInst = clearInst(this.sLeftForeInst);
    this.sThighInst = clearInst(this.sThighInst);
    this.sShinBootInst = clearInst(this.sShinBootInst);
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
      this.scene.remove(vis.sweepBeam);
      this.scene.remove(vis.fissureRing);
      this.scene.remove(vis.entryPortalRing);
      this.scene.remove(vis.entryBeam);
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

  private isEnemyInRenderRange(e: EnemyEntity, world: World): boolean {
    if (Math.abs(e.sectorId - world.currentSector) <= 1) return true;
    const dx = e.posX - world.player.posX;
    const dz = e.posZ - world.player.posZ;
    return dx * dx + dz * dz <= 72 * 72;
  }

  public build(world: World): void {
    this.simWorld = world;
    for (const e of world.enemies.enemies) {
      if (e.type === 'swordsman') {
        const instIdx = this.swordsmanList.length;
        const vis = this.createSwordsmanMesh(instIdx);
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        vis.root.visible = e.isEnabled && e.state !== EnemyState.Dead;
        this.scene.add(vis.root);
        this.swordsmen.set(e.id, vis);
        this.swordsmanList.push({ enemy: e, vis });
      } else if (e.type === 'boss') {
        const vis = this.createBossMesh();
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        vis.root.visible = !(e.dropEntry && e.entryTicks === 0);
        this.scene.add(vis.root);
        this.scene.add(vis.jumpWarnDisc);
        this.scene.add(vis.shockRing);
        this.scene.add(vis.sweepBeam);
        this.scene.add(vis.fissureRing);
        this.scene.add(vis.entryPortalRing);
        this.scene.add(vis.entryBeam);
        this.bosses.set(e.id, vis);
      } else if (e.type === 'sniper') {
        const vis = this.createSniperMesh();
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        vis.root.visible = e.isEnabled && e.state !== EnemyState.Dead && this.isEnemyInRenderRange(e, world);
        vis.laserBeam.visible = false;
        this.scene.add(vis.root);
        this.scene.add(vis.laserBeam);
        this.snipers.set(e.id, vis);
      } else if (e.type === 'turret') {
        const vis = this.createTurretMesh();
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        vis.root.visible = e.isEnabled && e.state !== EnemyState.Dead && this.isEnemyInRenderRange(e, world);
        this.scene.add(vis.root);
        this.turrets.set(e.id, vis);
      } else {
        const vis = this.createDroneMesh();
        vis.root.position.set(e.posX, e.posY, e.posZ);
        vis.root.rotation.y = e.yaw;
        vis.root.visible = e.isEnabled && e.state !== EnemyState.Dead && this.isEnemyInRenderRange(e, world);
        this.scene.add(vis.root);
        this.drones.set(e.id, vis);
      }
    }

    const sCount = this.swordsmanList.length;
    if (sCount > 0) {
      const makeInst = (geo: THREE.BufferGeometry, count: number): THREE.InstancedMesh => {
        const inst = new THREE.InstancedMesh(geo, this.swordsmanBodyMat, count);
        inst.frustumCulled = false;
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(inst);
        return inst;
      };
      this.sChestInst = makeInst(this.sChestGeo, sCount);
      this.sHeadInst = makeInst(this.sHeadGeo, sCount);
      this.sRightBicepInst = makeInst(this.sRightBicepGeo, sCount);
      this.sRightForeInst = makeInst(this.sRightForearmBladeGeo, sCount);
      this.sLeftBicepInst = makeInst(this.sLeftBicepGeo, sCount);
      this.sLeftForeInst = makeInst(this.sLeftForearmGeo, sCount);
      this.sThighInst = makeInst(this.sThighGeo, sCount * 2);
      this.sShinBootInst = makeInst(this.sShinBootGeo, sCount * 2);
      this.syncSwordsmanInstances();
    }
  }

  private syncSwordsmanInstances(): void {
    const sCount = this.swordsmanList.length;
    if (sCount === 0 || !this.sChestInst) return;
    for (let i = 0; i < sCount; i++) {
      const { enemy, vis } = this.swordsmanList[i];
      if (!enemy.isEnabled || !vis.root.visible) {
        this.sChestInst.setMatrixAt(i, this.zeroMatrix);
        this.sHeadInst!.setMatrixAt(i, this.zeroMatrix);
        this.sRightBicepInst!.setMatrixAt(i, this.zeroMatrix);
        this.sRightForeInst!.setMatrixAt(i, this.zeroMatrix);
        this.sLeftBicepInst!.setMatrixAt(i, this.zeroMatrix);
        this.sLeftForeInst!.setMatrixAt(i, this.zeroMatrix);
        this.sThighInst!.setMatrixAt(i * 2, this.zeroMatrix);
        this.sThighInst!.setMatrixAt(i * 2 + 1, this.zeroMatrix);
        this.sShinBootInst!.setMatrixAt(i * 2, this.zeroMatrix);
        this.sShinBootInst!.setMatrixAt(i * 2 + 1, this.zeroMatrix);
      } else {
        vis.root.updateMatrixWorld(true);
        this.sChestInst.setMatrixAt(i, vis.upperTorso.matrixWorld);
        this.sHeadInst!.setMatrixAt(i, vis.head.matrixWorld);
        this.sRightBicepInst!.setMatrixAt(i, vis.rightArm.matrixWorld);
        this.sRightForeInst!.setMatrixAt(i, vis.rightElbow.matrixWorld);
        this.sLeftBicepInst!.setMatrixAt(i, vis.leftArm.matrixWorld);
        this.sLeftForeInst!.setMatrixAt(i, vis.leftElbow.matrixWorld);
        this.sThighInst!.setMatrixAt(i * 2, vis.leftLeg.matrixWorld);
        this.sThighInst!.setMatrixAt(i * 2 + 1, vis.rightLeg.matrixWorld);
        this.sShinBootInst!.setMatrixAt(i * 2, vis.leftKnee.matrixWorld);
        this.sShinBootInst!.setMatrixAt(i * 2 + 1, vis.rightKnee.matrixWorld);
      }
    }
    this.sChestInst.instanceMatrix.needsUpdate = true;
    this.sHeadInst!.instanceMatrix.needsUpdate = true;
    this.sRightBicepInst!.instanceMatrix.needsUpdate = true;
    this.sRightForeInst!.instanceMatrix.needsUpdate = true;
    this.sLeftBicepInst!.instanceMatrix.needsUpdate = true;
    this.sLeftForeInst!.instanceMatrix.needsUpdate = true;
    this.sThighInst!.instanceMatrix.needsUpdate = true;
    this.sShinBootInst!.instanceMatrix.needsUpdate = true;
  }

  private enableShadowCasting(group: THREE.Object3D): void {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
  }

  private createSniperMesh(): SniperVisual {
    const root = new THREE.Group();
    const pelvis = new THREE.Group();
    pelvis.add(new THREE.Mesh(this.snPelvisLegsGeo, Materials.enforcerDarkArmor));
    root.add(pelvis);

    const upperTorso = new THREE.Group();
    upperTorso.position.set(0, 0.94, 0);
    upperTorso.add(new THREE.Mesh(this.snTorsoArmorGeo, Materials.enforcerDarkArmor));
    upperTorso.add(new THREE.Mesh(this.snTorsoGlowGeo, Materials.enforcerCrimsonTrim));
    pelvis.add(upperTorso);

    const head = new THREE.Group();
    head.position.set(0, 0.56, -0.02);
    head.add(new THREE.Mesh(this.snHeadGeo, Materials.enforcerDarkArmor));
    head.add(new THREE.Mesh(this.snHeadEyeGeo, Materials.enforcerCrimsonTrim));
    upperTorso.add(head);

    const rifleArm = new THREE.Group();
    rifleArm.position.set(0.24, 0.40, 0);
    rifleArm.add(new THREE.Mesh(this.snRifleArmGeo, Materials.enforcerDarkArmor));
    rifleArm.add(new THREE.Mesh(this.snRifleGlowGeo, Materials.enforcerCrimsonTrim));
    upperTorso.add(rifleArm);

    const supportArm = new THREE.Group();
    supportArm.position.set(-0.24, 0.40, 0);
    supportArm.add(new THREE.Mesh(this.snSupportArmGeo, Materials.enforcerDarkArmor));
    upperTorso.add(supportArm);

    this.enableShadowCasting(pelvis);

    const telegraphRing = new THREE.Mesh(this.ringGeo, this.telegraphMat);
    telegraphRing.position.set(0.16, 1.35, -1.25);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    const laserBeam = new THREE.Mesh(this.sniperLaserGeo, this.sniperLaserMat);
    laserBeam.visible = false;

    return { root, pelvis, upperTorso, head, rifleArm, supportArm, laserBeam, telegraphRing, deathTimer: 0, ragdoll: makeRagdollState() };
  }

  private createTurretMesh(): TurretVisual {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(this.tuBaseGeo, Materials.enforcerDarkArmor));

    const yawHead = new THREE.Group();
    yawHead.position.set(0, 0.84, 0);
    yawHead.add(new THREE.Mesh(this.tuYawMountGeo, Materials.enforcerDarkArmor));
    root.add(yawHead);

    const pitchCradle = new THREE.Group();
    pitchCradle.position.set(0, 0.14, 0);
    pitchCradle.add(new THREE.Mesh(this.tuPitchHousingGeo, Materials.enforcerDarkArmor));
    pitchCradle.add(new THREE.Mesh(this.tuGlowGeo, Materials.bossFurnaceCore));
    yawHead.add(pitchCradle);

    const barrelCluster = new THREE.Group();
    barrelCluster.position.set(0, 0, -0.58);
    barrelCluster.add(new THREE.Mesh(this.tuBarrelClusterGeo, Materials.ribbedCableMetal));
    pitchCradle.add(barrelCluster);

    this.enableShadowCasting(root);

    const telegraphRing = new THREE.Mesh(this.ringGeo, this.telegraphMat);
    telegraphRing.position.set(0, 0.98, -0.92);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    return { root, yawHead, pitchCradle, barrelCluster, telegraphRing, deathTimer: 0, ragdoll: makeRagdollState() };
  }

  private createSwordsmanMesh(instIndex: number): SwordsmanVisual {
    const root = new THREE.Group();
    const torso = new THREE.Group();
    torso.position.y = 0.92;
    root.add(torso);

    const upperTorso = new THREE.Group();
    upperTorso.position.y = 0.06;
    torso.add(upperTorso);

    const head = new THREE.Group();
    head.position.set(0, 0.56, -0.02);
    upperTorso.add(head);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.28, 0.36, 0);
    const rightElbow = new THREE.Group();
    rightElbow.position.set(0, -0.24, 0);
    rightArm.add(rightElbow);
    upperTorso.add(rightArm);

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.28, 0.36, 0);
    const leftElbow = new THREE.Group();
    leftElbow.position.set(0, -0.24, 0);
    leftArm.add(leftElbow);
    upperTorso.add(leftArm);

    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.14, 0.90, 0);
    const leftKnee = new THREE.Group();
    leftKnee.position.set(0, -0.42, 0);
    leftLeg.add(leftKnee);
    root.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.14, 0.90, 0);
    const rightKnee = new THREE.Group();
    rightKnee.position.set(0, -0.42, 0);
    rightLeg.add(rightKnee);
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

    return {
      root, torso, upperTorso, head,
      rightArm, rightElbow, leftArm, leftElbow,
      leftLeg, leftKnee, rightLeg, rightKnee,
      telegraphRing, slashArc, instIndex,
      walkPhase: 0, walkWeight: 0, lastX: Number.NaN, lastZ: Number.NaN, deathTimer: 0,
      ragdoll: makeRagdollState()
    };
  }

  private createDroneMesh(): DroneVisual {
    const root = new THREE.Group();
    const body = new THREE.Group();
    body.scale.set(1.35, 1.35, 1.35);
    root.add(body);

    body.add(new THREE.Mesh(this.dHullGeo, Materials.enforcerDarkArmor));
    body.add(new THREE.Mesh(this.dOpticGeo, Materials.bossFurnaceCore));

    const leftWing = new THREE.Group();
    leftWing.position.set(-0.24, 0.04, 0.02);
    leftWing.add(new THREE.Mesh(this.dWingLGeo, Materials.enforcerRedArmor));
    body.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(0.24, 0.04, 0.02);
    rightWing.add(new THREE.Mesh(this.dWingRGeo, Materials.enforcerRedArmor));
    body.add(rightWing);

    this.enableShadowCasting(body);

    const telegraphRing = new THREE.Mesh(this.ringGeo, this.telegraphMat);
    telegraphRing.position.set(0, 0, -0.58);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    return { root, body, leftWing, rightWing, telegraphRing, deathTimer: 0, ragdoll: makeRagdollState() };
  }

  private createBossMesh(): BossVisual {
    const root = new THREE.Group();

    const pelvis = new THREE.Group();
    pelvis.position.y = 2.02;
    pelvis.add(new THREE.Mesh(this.bPelvisGeo, Materials.enforcerDarkArmor));
    root.add(pelvis);

    const waistSpine = new THREE.Group();
    waistSpine.position.y = 0.22;
    waistSpine.add(new THREE.Mesh(this.bWaistSpineGeo, Materials.ribbedCableMetal));
    pelvis.add(waistSpine);

    const chest = new THREE.Group();
    chest.position.y = 0.14;
    chest.add(new THREE.Mesh(this.bChestArmorGeo, Materials.enforcerDarkArmor));
    chest.add(new THREE.Mesh(this.bChestCableGeo, Materials.ribbedCableMetal));
    chest.add(new THREE.Mesh(this.bChestEyesGeo, Materials.bossMoltenHeart));
    waistSpine.add(chest);

    const furnaceCore = new THREE.Mesh(this.bFurnaceCoreGeo, Materials.bossFurnaceCore);
    chest.add(furnaceCore);

    const cloakCloth = new VerletClothSimulator({
      cols: 10,
      rows: 14,
      topWidth: 1.52,
      bottomWidth: 2.08,
      length: 2.38,
      taperNotch: 0.28,
      backCurveZ: 0.34,
      minBackZ: 0.08
    });
    const cloak = new THREE.Group();
    cloak.position.set(0.08, 1.12, 0.24);
    cloak.add(new THREE.Mesh(this.bCloakBroochGeo, Materials.enforcerDarkArmor));
    cloak.add(new THREE.Mesh(cloakCloth.geometry, Materials.tatteredMantle));
    chest.add(cloak);

    const head = new THREE.Group();
    head.position.set(0, 1.24, -0.10);
    head.add(new THREE.Mesh(this.bHeadArmorGeo, Materials.enforcerDarkArmor));
    head.add(new THREE.Mesh(this.bHeadEyesGeo, Materials.bossMoltenHeart));
    chest.add(head);

    const rightArm = new THREE.Group();
    rightArm.position.set(1.04, 0.72, 0.02);
    rightArm.add(new THREE.Mesh(this.bCannonBicepGeo, Materials.enforcerDarkArmor));
    const rightElbow = new THREE.Group();
    rightElbow.position.set(0.08, -0.56, -0.04);
    rightElbow.add(new THREE.Mesh(this.bCannonForearmArmorGeo, Materials.enforcerDarkArmor));
    rightElbow.add(new THREE.Mesh(this.bCannonForearmGlowGeo, Materials.bossMoltenHeart));
    rightArm.add(rightElbow);
    chest.add(rightArm);

    const leftArm = new THREE.Group();
    leftArm.position.set(-1.04, 0.72, 0.02);
    leftArm.add(new THREE.Mesh(this.bHalberdBicepGeo, Materials.enforcerDarkArmor));
    const leftElbow = new THREE.Group();
    leftElbow.position.set(-0.08, -0.56, -0.04);
    leftElbow.add(new THREE.Mesh(this.bHalberdForearmArmorGeo, Materials.enforcerDarkArmor));
    leftElbow.add(new THREE.Mesh(this.bHalberdForearmGlowGeo, Materials.bossMoltenHeart));
    leftArm.add(leftElbow);
    chest.add(leftArm);

    const buildBossLeg = (hipX: number) => {
      const leg = new THREE.Group();
      leg.position.set(hipX, 1.88, 0);
      leg.add(new THREE.Mesh(this.bThighGeo, Materials.enforcerDarkArmor));
      const knee = new THREE.Group();
      knee.position.set(0, -0.88, 0);
      knee.add(new THREE.Mesh(this.bShinArmorGeo, Materials.enforcerDarkArmor));
      knee.add(new THREE.Mesh(this.bShinGlowGeo, Materials.bossFurnaceCore));
      const ankle = new THREE.Group();
      ankle.position.set(0, -0.90, 0);
      ankle.add(new THREE.Mesh(this.bFootArmorGeo, Materials.enforcerDarkArmor));
      knee.add(ankle);
      leg.add(knee);
      root.add(leg);
      return { leg, knee, ankle };
    };
    const leftLegBuilt = buildBossLeg(-0.56);
    const rightLegBuilt = buildBossLeg(0.56);

    this.enableShadowCasting(pelvis);
    this.enableShadowCasting(leftLegBuilt.leg);
    this.enableShadowCasting(rightLegBuilt.leg);

    const telegraphRing = new THREE.Mesh(this.bossRingGeo, this.telegraphMat);
    telegraphRing.position.set(0, 2.55, -0.85);
    telegraphRing.visible = false;
    root.add(telegraphRing);

    const slashArc = new THREE.Mesh(this.bossSlashArcGeo, this.slashArcMat);
    slashArc.position.set(0, 2.0, -1.6);
    slashArc.rotation.set(Math.PI * 0.45, 0, -0.35);
    slashArc.visible = false;
    root.add(slashArc);

    const jumpWarnDisc = new THREE.Mesh(new THREE.RingGeometry(0.4, 3.6, 48), Materials.unblockableFloorAuraMat);
    jumpWarnDisc.rotation.x = -Math.PI * 0.5;
    jumpWarnDisc.visible = false;

    const shockRing = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.24, 14, 64), Materials.unblockableShockMat);
    shockRing.rotation.x = Math.PI * 0.5;
    shockRing.visible = false;

    const sweepBeam = new THREE.Mesh(this.bossSweepBeamGeo, Materials.laserMagenta);
    sweepBeam.visible = false;

    const fissureRing = new THREE.Mesh(this.bossFissureRingGeo, Materials.unblockableFloorAuraMat);
    fissureRing.visible = false;

    const entryPortalRing = new THREE.Mesh(this.bossEntryPortalGeo, Materials.unblockableShockMat);
    entryPortalRing.visible = false;

    const entryBeam = new THREE.Mesh(this.bossEntryBeamGeo, Materials.unblockableFloorAuraMat);
    entryBeam.visible = false;

    return {
      root, pelvis, waistSpine, chest, cloak, cloakCloth, head,
      rightArm, rightElbow, leftArm, leftElbow,
      leftLeg: leftLegBuilt.leg, leftKnee: leftLegBuilt.knee, leftAnkle: leftLegBuilt.ankle,
      rightLeg: rightLegBuilt.leg, rightKnee: rightLegBuilt.knee, rightAnkle: rightLegBuilt.ankle,
      furnaceCore, telegraphRing, slashArc, jumpWarnDisc, shockRing, sweepBeam, fissureRing,
      entryPortalRing, entryBeam,
      fissureTimer: 0, walkPhase: 0, walkWeight: 0, lastX: Number.NaN, lastZ: Number.NaN, deathTimer: 0
    };
  }

  public update(world: World, alpha: number, frameDt: number): void {
    const dt = Math.min(frameDt, 0.05);
    this.elapsed += dt;

    // 1. Update Enemy Visuals
    for (let i = 0; i < world.enemies.enemies.length; i++) {
      const e = world.enemies.enemies[i];
      if (e.type === 'swordsman') {
        const vis = this.swordsmen.get(e.id);
        if (vis) this.updateSwordsmanVisual(e, vis, alpha, dt);
      } else if (e.type === 'boss') {
        const vis = this.bosses.get(e.id);
        if (vis) this.updateBossVisual(e, vis, alpha, dt);
      } else if (e.type === 'sniper') {
        const vis = this.snipers.get(e.id);
        if (vis) this.updateSniperVisual(e, vis, alpha, dt);
      } else if (e.type === 'turret') {
        const vis = this.turrets.get(e.id);
        if (vis) this.updateTurretVisual(e, vis, alpha, dt);
      } else {
        const vis = this.drones.get(e.id);
        if (vis) this.updateDroneVisual(e, vis, alpha, dt);
      }
    }
    this.syncSwordsmanInstances();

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

  private initRagdollLaunch(
    r: RagdollBody,
    ex: number,
    ey: number,
    ez: number,
    yaw: number,
    horizSpeed: number,
    liftVel: number,
    spinSign: number
  ): void {
    let kx = -Math.sin(yaw);
    let kz = -Math.cos(yaw);
    if (this.simWorld) {
      const p = this.simWorld.player;
      const dx = ex - p.posX;
      const dz = ez - p.posZ;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        kx = dx / d;
        kz = dz / d;
      } else {
        const vSpd = Math.hypot(p.velX, p.velZ);
        if (vSpd > 0.2) {
          kx = p.velX / vSpd;
          kz = p.velZ / vSpd;
        }
      }
      const pSpd = Math.hypot(p.velX, p.velZ);
      horizSpeed += Math.min(8.0, pSpd * 0.35);
    }

    r.active = true;
    r.px = ex;
    r.py = ey;
    r.pz = ez;
    r.vx = kx * horizSpeed;
    r.vy = liftVel;
    r.vz = kz * horizSpeed;
    r.pitch = 0;
    r.yaw = yaw;
    r.roll = 0;
    r.angPitch = -5.8;
    r.angYaw = spinSign * 4.8;
    r.angRoll = spinSign * 3.8;
    r.bounces = 0;
  }

  private stepRagdollBody(r: RagdollBody, dt: number, floorClearance: number, restitution: number, fallbackGroundY: number): boolean {
    const safeDt = Math.min(dt, 0.033);
    r.vy -= 25.5 * safeDt;
    r.px += r.vx * safeDt;
    r.py += r.vy * safeDt;
    r.pz += r.vz * safeDt;
    r.pitch += r.angPitch * safeDt;
    r.yaw += r.angYaw * safeDt;
    r.roll += r.angRoll * safeDt;

    const minGroundY = this.simWorld
      ? sampleFloorHeightBelow(this.simWorld.grid, r.px, r.py + 0.65, r.pz, 22.0)
      : fallbackGroundY;

    let bounced = false;
    if (r.py <= minGroundY + floorClearance) {
      r.py = minGroundY + floorClearance;
      if (r.vy < -1.8) {
        r.vy = -r.vy * restitution;
        r.bounces++;
        bounced = true;
      } else {
        r.vy = 0;
      }
      const friction = Math.exp(-9.5 * safeDt);
      r.vx *= friction;
      r.vz *= friction;
      r.angPitch *= friction;
      r.angYaw *= friction;
      r.angRoll *= friction;
    } else {
      const airDamp = Math.exp(-1.4 * safeDt);
      r.vx *= airDamp;
      r.vz *= airDamp;
    }
    return bounced;
  }

  private updateSwordsmanVisual(e: EnemyEntity, vis: SwordsmanVisual, alpha: number, dt: number): void {
    if (!e.isEnabled) {
      vis.root.visible = false;
      vis.telegraphRing.visible = false;
      vis.slashArc.visible = false;
      return;
    }
    const x = MathUtil.lerp(e.prevPosX, e.posX, alpha);
    const y = MathUtil.lerp(e.prevPosY, e.posY, alpha);
    const z = MathUtil.lerp(e.prevPosZ, e.posZ, alpha);

    if (e.state === EnemyState.Dead) {
      vis.telegraphRing.visible = false;
      vis.slashArc.visible = false;
      if (!vis.ragdoll.active) {
        const sign = e.index % 2 === 0 ? 1 : -1;
        this.initRagdollLaunch(vis.ragdoll, x, y + 0.12, z, e.yaw, 9.2 + (e.index % 3) * 1.4, 3.8, sign);
      }
      vis.deathTimer += dt;
      const totalDur = 2.6;
      if (vis.deathTimer >= totalDur) {
        vis.root.visible = false;
        return;
      }
      const bounced = this.stepRagdollBody(vis.ragdoll, dt, 0.22, 0.28, e.spawnY);
      if (bounced && vis.ragdoll.bounces <= 2) {
        this.spawnBurst(vis.ragdoll.px, vis.ragdoll.py + 0.15, vis.ragdoll.pz, 0xff5a18, 10, 6.5);
      }
      const sinkOut = vis.deathTimer > 2.1 ? ((vis.deathTimer - 2.1) / 0.5) * 0.55 : 0;
      vis.root.visible = true;
      vis.root.position.set(vis.ragdoll.px, vis.ragdoll.py - sinkOut, vis.ragdoll.pz);
      vis.root.rotation.set(0, vis.ragdoll.yaw, 0);

      const impactSnap = Math.min(1.0, vis.deathTimer / 0.28);
      vis.torso.position.y = THREE.MathUtils.lerp(0.86, 0.20, impactSnap);
      vis.torso.rotation.set(
        THREE.MathUtils.clamp(vis.ragdoll.pitch * 0.35 - 1.38 * impactSnap, -1.65, 1.4),
        vis.ragdoll.yaw * 0.15,
        THREE.MathUtils.clamp(vis.ragdoll.roll * 0.45, -0.9, 0.9)
      );
      vis.upperTorso.rotation.set(-0.32 + Math.sin(vis.deathTimer * 9.0) * 0.12 * Math.exp(-3.0 * vis.deathTimer), 0.35 * impactSnap, 0);
      vis.head.rotation.set(-0.42 * impactSnap, 0.3 * impactSnap, 0.25 * impactSnap);
      vis.leftLeg.rotation.set(0.65 * impactSnap, 0.12, -0.22);
      vis.leftKnee.rotation.x = -1.65 * impactSnap;
      vis.rightLeg.rotation.set(-0.38 * impactSnap, -0.14, 0.24);
      vis.rightKnee.rotation.x = -1.15 * impactSnap;
      vis.rightArm.rotation.set(0.35, -0.55, 0.95 * impactSnap);
      vis.rightElbow.rotation.x = 0.55;
      vis.leftArm.rotation.set(0.62, 0.35, -0.88 * impactSnap);
      vis.leftElbow.rotation.x = 0.72;
      return;
    }

    vis.ragdoll.active = false;
    vis.deathTimer = 0;
    vis.root.visible = true;
    vis.root.position.set(x, y, z);
    vis.root.rotation.set(0, e.yaw, 0);
    vis.torso.rotation.set(0, 0, 0);

    if (Number.isNaN(vis.lastX)) {
      vis.lastX = x;
      vis.lastZ = z;
    }
    const moveDist = Math.hypot(x - vis.lastX, z - vis.lastZ);
    vis.lastX = x;
    vis.lastZ = z;
    const speed = dt > 0.0001 ? Math.min(18.0, moveDist / dt) : 0;
    const targetWeight = Math.min(1.0, speed / 5.0);
    vis.walkWeight = THREE.MathUtils.lerp(vis.walkWeight, targetWeight, 1.0 - Math.exp(-14.0 * dt));
    vis.walkPhase += Math.max(0.0, speed) * dt * 1.45 + dt * 1.2 * (1.0 - vis.walkWeight);

    vis.telegraphRing.visible = false;
    vis.slashArc.visible = false;

    if (e.state === EnemyState.Idle || e.state === EnemyState.Alert) {
      solveHumanLocomotionPose(vis, vis.walkPhase, vis.walkWeight, false, false, 0, null, 0.92);
      if (this.simWorld && vis.walkWeight < 0.35) {
        applyHumanoidFootPlantIK(vis, x, y, z, e.yaw, this.simWorld.grid, 0.92, 1.0 - vis.walkWeight / 0.35, 0.42, 0.42);
      }
      const alertWeight = e.state === EnemyState.Alert ? 1.0 : 0.25;
      vis.head.rotation.set(0.08 * alertWeight, -vis.upperTorso.rotation.y * 0.6, 0);
      if (e.state === EnemyState.Alert) {
        // Match Reference Image 3 dynamic cyber-enforcer blade chase pose
        vis.upperTorso.rotation.x = -0.22;
        vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.15, -0.35, vis.walkWeight), -0.45, 0.42);
        vis.rightElbow.rotation.x = 0.68;
        vis.leftArm.rotation.set(THREE.MathUtils.lerp(0.25, 0.85, vis.walkWeight), 0.25, -0.48);
        vis.leftElbow.rotation.x = 0.42;
      }
    } else if (e.state === EnemyState.Telegraph) {
      const t = Math.min(1.0, e.stateTicks / 30.0);
      const ease = 1.0 - (1.0 - t) * (1.0 - t);
      // Coiled lunge crouch: bend knees & twist torso back, chambering blade overhead!
      vis.torso.position.y = THREE.MathUtils.lerp(0.92, 0.72, ease);
      vis.torso.rotation.set(-0.22 * ease, -0.35 * ease, 0);
      vis.upperTorso.rotation.set(-0.24 * ease, -0.48 * ease, 0);
      vis.head.rotation.set(0.18 * ease, 0.52 * ease, 0);
      vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.25, 2.35, ease), -0.35, -0.42);
      vis.rightElbow.rotation.x = THREE.MathUtils.lerp(0.55, 1.35, ease);
      vis.leftArm.rotation.set(0.75, 0.42, -0.25);
      vis.leftElbow.rotation.x = 1.05;
      vis.leftLeg.rotation.set(0.68 * ease, 0, -0.05);
      vis.leftKnee.rotation.x = -1.25 * ease;
      vis.rightLeg.rotation.set(-0.32 * ease, 0, 0.05);
      vis.rightKnee.rotation.x = -0.58 * ease;

      vis.telegraphRing.visible = true;
      const pulse = 1.4 - t * 0.8;
      vis.telegraphRing.scale.set(pulse, pulse, pulse);
      vis.telegraphRing.rotation.z = this.elapsed * 8.0;
    } else if (e.state === EnemyState.Attack) {
      const t = Math.min(1.0, e.stateTicks / 10.0);
      const snap = 1.0 - Math.pow(1.0 - t, 3);
      // Explosive twist cleave with front knee drive & full elbow snap extension
      vis.torso.position.y = 0.78;
      vis.torso.rotation.set(-0.28, THREE.MathUtils.lerp(-0.35, 0.35, snap), 0);
      vis.upperTorso.rotation.set(-0.28, THREE.MathUtils.lerp(-0.48, 0.62, snap), 0);
      vis.head.rotation.set(0.14, THREE.MathUtils.lerp(0.52, -0.45, snap), 0);
      vis.rightArm.rotation.set(THREE.MathUtils.lerp(2.35, 0.25, snap), THREE.MathUtils.lerp(-0.35, 0.58, snap), 0.38);
      vis.rightElbow.rotation.x = THREE.MathUtils.lerp(1.35, 0.14, snap);
      vis.leftArm.rotation.set(-0.45, 0.25, -0.35);
      vis.leftElbow.rotation.x = 0.75;
      vis.leftLeg.rotation.set(0.82, 0, -0.05);
      vis.leftKnee.rotation.x = -1.10;
      vis.rightLeg.rotation.set(-0.55, 0, 0.05);
      vis.rightKnee.rotation.x = -0.42;
      vis.slashArc.visible = e.stateTicks >= 2 && e.stateTicks <= 11;
    } else if (e.state === EnemyState.Recover) {
      const stagger = e.stateTicks < 0 ? 1.0 : 0.45;
      vis.torso.position.y = 0.80;
      vis.torso.rotation.set(0.18 * stagger, 0.22 * stagger, 0);
      vis.upperTorso.rotation.set(0.28 * stagger, 0.25 * stagger, 0);
      vis.head.rotation.set(-0.25 * stagger, 0, 0);
      vis.rightArm.rotation.set(0.15, 0.45, 0.45);
      vis.rightElbow.rotation.x = 0.92;
      vis.leftArm.rotation.set(0.42, 0.25, -0.35);
      vis.leftElbow.rotation.x = 1.05;
      vis.leftLeg.rotation.set(0.45, 0, -0.05);
      vis.leftKnee.rotation.x = -0.92;
      vis.rightLeg.rotation.set(-0.25, 0, 0.05);
      vis.rightKnee.rotation.x = -0.68;
    }
  }

  private applyBossSquat(vis: BossVisual, squatBlend: number, pelvisPitch: number, waistPitch: number): void {
    // True analytical 2-bone Law-of-Cosines IK keeps 3-talon boots planted at y=0 across squats, staggers & slams
    const b = Math.max(0, Math.min(1, squatBlend));
    const pelvisY = THREE.MathUtils.lerp(2.02, 1.44, b);
    const drop = Math.max(0.95, pelvisY - 0.16);
    solveTwoBoneLegIK(0.88, 0.90, 0.14 * b, drop, 0, this.ikOut);
    vis.pelvis.position.y = pelvisY;
    vis.pelvis.rotation.set(pelvisPitch, 0, 0);
    vis.waistSpine.rotation.set(waistPitch, 0, 0);
    vis.leftLeg.rotation.set(this.ikOut.hipX, 0, -0.06 * b);
    vis.leftKnee.rotation.x = this.ikOut.kneeX;
    vis.leftAnkle.rotation.x = this.ikOut.ankleX;
    vis.rightLeg.rotation.set(this.ikOut.hipX, 0, 0.06 * b);
    vis.rightKnee.rotation.x = this.ikOut.kneeX;
    vis.rightAnkle.rotation.x = this.ikOut.ankleX;
  }

  private stepBossVerletCloak(e: EnemyEntity, vis: BossVisual, dt: number): void {
    const safeDt = Math.max(0.001, Math.min(dt, 0.05));
    const dvx = (e.posX - e.prevPosX) / safeDt;
    const dvy = (e.posY - e.prevPosY) / safeDt;
    const dvz = (e.posZ - e.prevPosZ) / safeDt;
    const sinY = Math.sin(e.yaw);
    const cosY = Math.cos(e.yaw);
    const localWindX = -(dvx * cosY - dvz * sinY) * 1.4;
    const localWindZ = 7.5 + Math.abs(dvx * sinY + dvz * cosY) * 1.6 + (e.state === EnemyState.Attack ? 10.5 : 0);
    const localWindY = 1.2 - dvy * 1.35;
    vis.cloakCloth.step(dt, localWindX, localWindY, localWindZ, -13.5);
  }

  private updateBossVisual(e: EnemyEntity, vis: BossVisual, alpha: number, dt: number): void {
    const x = MathUtil.lerp(e.prevPosX, e.posX, alpha);
    const y = MathUtil.lerp(e.prevPosY, e.posY, alpha);
    const z = MathUtil.lerp(e.prevPosZ, e.posZ, alpha);

    if (e.state === EnemyState.Dead) {
      vis.jumpWarnDisc.visible = false;
      vis.shockRing.visible = false;
      vis.sweepBeam.visible = false;
      vis.fissureRing.visible = false;
      vis.entryPortalRing.visible = false;
      vis.entryBeam.visible = false;
      vis.telegraphRing.visible = false;
      vis.slashArc.visible = false;
      vis.deathTimer += dt;
      const dp = Math.min(1.0, vis.deathTimer / 1.05);
      if (dp >= 1.0) {
        vis.root.visible = false;
        return;
      }
      vis.root.visible = true;
      vis.root.position.set(x, e.spawnY, z);
      vis.root.rotation.y = e.yaw;
      const coreOut = Math.max(0.01, 1.0 - dp);
      vis.furnaceCore.scale.set(coreOut, coreOut, coreOut);
      // Theatrical 2-stage Boss knee-drop collapse
      this.applyBossSquat(vis, Math.min(1.0, dp * 1.35), -0.35 * dp, -0.62 * dp);
      vis.head.rotation.set(-0.48 * dp, 0.28 * dp, 0);
      vis.rightArm.rotation.set(0.32, 0.15, -0.35 * dp);
      vis.rightElbow.rotation.x = 0.85;
      vis.leftArm.rotation.set(0.45, -0.15, 0.42 * dp);
      vis.leftElbow.rotation.x = 0.72;
      vis.cloakCloth.step(dt, 1.5, 0.5, 4.5, -15.0);
      return;
    }

    vis.deathTimer = 0;

    if (e.dropEntry && e.entryTicks === 0) {
      vis.root.visible = false;
      vis.jumpWarnDisc.visible = false;
      vis.shockRing.visible = false;
      vis.sweepBeam.visible = false;
      vis.fissureRing.visible = false;
      vis.entryPortalRing.visible = false;
      vis.entryBeam.visible = false;
      return;
    }
    vis.root.visible = true;
    vis.root.position.set(x, y, z);
    vis.root.rotation.y = e.yaw;
    this.stepBossVerletCloak(e, vis, dt);

    if (Number.isNaN(vis.lastX)) {
      vis.lastX = x;
      vis.lastZ = z;
    }
    const moveDist = Math.hypot(x - vis.lastX, z - vis.lastZ);
    vis.lastX = x;
    vis.lastZ = z;
    const speed = dt > 0.0001 ? Math.min(24.0, moveDist / dt) : 0;
    vis.walkWeight = THREE.MathUtils.lerp(vis.walkWeight, Math.min(1.0, speed / 4.2), 1.0 - Math.exp(-12.0 * dt));
    vis.walkPhase += speed * dt * 0.82;

    if (e.dropEntry && e.entryTicks < 96) {
      const entryPulse = 1.25 + Math.sin(this.elapsed * 10.0) * 0.16;
      vis.furnaceCore.scale.set(entryPulse, entryPulse, entryPulse);
      vis.telegraphRing.visible = false;
      vis.slashArc.visible = false;

      if (e.entryTicks <= 44) {
        // Overhead Orbital Warp Ring + Narrowing Drop Lance + Two-Hand Halberd Dunk Plunge!
        const u = e.entryTicks / 44.0;
        const pOpen = Math.min(1.0, e.entryTicks / 22.0);
        const sPortal = 0.35 + (1.0 - (1.0 - pOpen) * (1.0 - pOpen)) * 1.1;
        vis.entryPortalRing.visible = true;
        vis.entryPortalRing.position.set(x, e.spawnY + 26.2, z);
        vis.entryPortalRing.scale.set(sPortal, 1, sPortal);
        vis.entryPortalRing.rotation.y = this.elapsed * 5.0;

        vis.entryBeam.visible = true;
        vis.entryBeam.position.set(x, e.spawnY, z);
        const wBeam = 1.35 - 0.92 * u;
        vis.entryBeam.scale.set(wBeam, 1, wBeam);

        vis.pelvis.position.y = 2.08;
        vis.pelvis.rotation.set(-0.18, 0, 0);
        vis.waistSpine.rotation.set(-0.24, 0, 0);
        vis.head.rotation.set(0.22, 0, 0);
        vis.leftArm.rotation.set(2.55, 0, 0.22);
        vis.leftElbow.rotation.x = 0.42;
        vis.rightArm.rotation.set(2.28, 0, -0.22);
        vis.rightElbow.rotation.x = 0.52;
        vis.leftLeg.rotation.set(0.76, 0, -0.06);
        vis.leftKnee.rotation.x = -1.32;
        vis.leftAnkle.rotation.x = 0.25;
        vis.rightLeg.rotation.set(0.28, 0, 0.06);
        vis.rightKnee.rotation.x = -0.88;
        vis.rightAnkle.rotation.x = -0.15;
        vis.cloak.rotation.x = -0.96 - Math.sin(this.elapsed * 20.0) * 0.08;

        vis.jumpWarnDisc.visible = true;
        vis.jumpWarnDisc.position.set(x, e.spawnY + 0.08, z);
        const ds = 0.65 + u * 1.05;
        vis.jumpWarnDisc.scale.set(ds, ds, 1);
        vis.shockRing.visible = false;
      } else {
        // Superhero 3-point impact landing -> Ground Fissure Shockwave -> Halberd Sweep Flourish Rise
        vis.jumpWarnDisc.visible = false;
        vis.entryBeam.visible = false;
        if (e.entryTicks <= 60) {
          const sPortal = Math.max(0.01, 1.45 * (1.0 - (e.entryTicks - 44) / 16.0));
          vis.entryPortalRing.visible = true;
          vis.entryPortalRing.scale.set(sPortal, 1, sPortal);
        } else {
          vis.entryPortalRing.visible = false;
        }
        if (e.entryTicks <= 74) {
          const r = 1.6 + (e.entryTicks - 44) * 0.62;
          vis.shockRing.visible = true;
          vis.shockRing.position.set(x, e.spawnY + 0.35, z);
          vis.shockRing.scale.set(r, r, 2.0);
        } else {
          vis.shockRing.visible = false;
        }
        if (vis.fissureTimer > 0) {
          vis.fissureTimer -= dt;
          if (vis.fissureTimer <= 0) {
            vis.fissureRing.visible = false;
          } else {
            const fs = 1.8 + (1.0 - vis.fissureTimer / 1.15) * 5.2;
            vis.fissureRing.visible = true;
            vis.fissureRing.scale.set(fs, 1, fs);
          }
        }

        const rise = Math.max(0, Math.min(1, (e.entryTicks - 56) / 40.0));
        const easeRise = rise * rise * (3.0 - 2.0 * rise);
        this.applyBossSquat(vis, 1.12 - easeRise * 1.0, THREE.MathUtils.lerp(-0.24, -0.04, easeRise), THREE.MathUtils.lerp(-0.36, -0.06, easeRise));
        vis.waistSpine.rotation.y = THREE.MathUtils.lerp(-0.52, 0.0, easeRise);
        vis.head.rotation.set(THREE.MathUtils.lerp(0.35, 0.04, easeRise), THREE.MathUtils.lerp(0.32, 0.0, easeRise), 0);
        vis.leftArm.rotation.set(THREE.MathUtils.lerp(1.42, 0.32, easeRise), THREE.MathUtils.lerp(-0.35, -0.15, easeRise), THREE.MathUtils.lerp(0.45, 0.08, easeRise));
        vis.leftElbow.rotation.x = THREE.MathUtils.lerp(0.45, 0.68, easeRise);
        vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.48, 0.28, easeRise), 0.12, THREE.MathUtils.lerp(-0.32, -0.06, easeRise));
        vis.rightElbow.rotation.x = THREE.MathUtils.lerp(0.95, 0.58, easeRise);
        vis.cloak.rotation.x = THREE.MathUtils.lerp(-0.58, -0.14, easeRise);
      }
      return;
    }

    vis.entryPortalRing.visible = false;
    vis.entryBeam.visible = false;

    if (e.shockActive) {
      vis.shockRing.visible = true;
      vis.shockRing.position.set(e.shockX, e.shockY + 0.35, e.shockZ);
      vis.shockRing.scale.set(e.shockRadius, e.shockRadius, 1.8);
    } else {
      vis.shockRing.visible = false;
    }

    if (vis.fissureTimer > 0) {
      vis.fissureTimer -= dt;
      if (vis.fissureTimer <= 0) {
        vis.fissureRing.visible = false;
      } else {
        const fs = 1.6 + (1.0 - vis.fissureTimer / 0.95) * 4.2;
        vis.fissureRing.visible = true;
        vis.fissureRing.scale.set(fs, 1, fs);
      }
    }

    const enraged = e.phase >= 2 || e.hp <= Math.ceil(e.maxHp * 0.5);
    const hurtFlash = e.hurtCooldownTicks > 0 && (e.hurtCooldownTicks % 4 < 2);
    const corePulse = (hurtFlash ? 1.32 : enraged ? 1.24 : 1.0) + Math.sin(this.elapsed * (enraged ? 11.5 : 6.5)) * (enraged ? 0.16 : 0.12);
    vis.furnaceCore.scale.set(corePulse, corePulse, corePulse);

    vis.telegraphRing.visible = false;
    vis.slashArc.visible = false;
    vis.jumpWarnDisc.visible = false;
    vis.sweepBeam.visible = false;

    if (e.state === EnemyState.Idle || e.state === EnemyState.Alert) {
      // Heavy Colossus Walk Solver driven by actual distance covered + knee/ankle planting
      const w = e.state === EnemyState.Alert ? vis.walkWeight : 0;
      const sinP = Math.sin(vis.walkPhase);
      const cosP = Math.cos(vis.walkPhase);
      const breathe = Math.sin(this.elapsed * 2.4) * 0.035;

      const lHipX = sinP * 0.42 * w + 0.10 * (1 - w);
      const rHipX = -sinP * 0.42 * w + 0.10 * (1 - w);
      const lKneeX = -(0.16 + (Math.max(0, cosP) * 0.72 + Math.max(0, sinP) * 0.18) * w);
      const rKneeX = -(0.16 + (Math.max(0, -cosP) * 0.72 + Math.max(0, -sinP) * 0.18) * w);

      vis.pelvis.position.y = 2.00 - Math.abs(sinP) * 0.10 * w + breathe;
      vis.pelvis.rotation.set(-0.08 * w, -sinP * 0.08 * w, 0);
      vis.waistSpine.rotation.set(-0.08 - 0.10 * w, sinP * 0.16 * w, 0);
      vis.head.rotation.set(0.06 + 0.08 * w, -sinP * 0.14 * w, 0);

      vis.leftLeg.rotation.set(lHipX, 0, -0.04);
      vis.leftKnee.rotation.x = lKneeX;
      vis.leftAnkle.rotation.x = -(lHipX + lKneeX) * 0.8;

      vis.rightLeg.rotation.set(rHipX, 0, 0.04);
      vis.rightKnee.rotation.x = rKneeX;
      vis.rightAnkle.rotation.x = -(rHipX + rKneeX) * 0.8;

      vis.rightArm.rotation.set(0.28 + sinP * 0.18 * w, 0.12, -0.08);
      vis.rightElbow.rotation.x = 0.56 + Math.max(0, sinP) * 0.18 * w;
      vis.leftArm.rotation.set(0.32 - sinP * 0.22 * w, -0.15, 0.10);
      vis.leftElbow.rotation.x = 0.68 + Math.max(0, -sinP) * 0.20 * w;
      vis.cloak.rotation.x = -0.14 - 0.18 * w - Math.sin(this.elapsed * 4.5) * 0.05;
    } else if (e.state === EnemyState.Telegraph) {
      const t = Math.min(1.0, e.stateTicks / 36.0);
      const ease = 1.0 - (1.0 - t) * (1.0 - t);
      vis.telegraphRing.visible = true;
      const pulse = 1.65 - t * 0.95;
      vis.telegraphRing.scale.set(pulse, pulse, pulse);
      vis.telegraphRing.rotation.z = this.elapsed * 7.0;

      if (e.attackKind === 1) {
        // Forearm Siege Cannon bracing stance
        this.applyBossSquat(vis, 0.28 * ease, -0.06, -0.10);
        vis.waistSpine.rotation.y = -0.22 * ease;
        vis.head.rotation.set(0.08, 0.22 * ease, 0);
        vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.28, 1.18, ease), -0.08, 0);
        vis.rightElbow.rotation.x = THREE.MathUtils.lerp(0.56, 0.36, ease);
        vis.leftArm.rotation.set(0.35, -0.12, 0.18);
        vis.leftElbow.rotation.x = 0.92;
        vis.cloak.rotation.x = -0.22;
      } else if (e.attackKind === 2) {
        // Deep IK power squat coiling for Leap Shockwave Slam!
        this.applyBossSquat(vis, 0.92 * ease, -0.16 * ease, -0.26 * ease);
        vis.head.rotation.set(0.28 * ease, 0, 0);
        vis.leftArm.rotation.set(THREE.MathUtils.lerp(0.32, 2.15, ease), 0, 0.25);
        vis.leftElbow.rotation.x = THREE.MathUtils.lerp(0.68, 0.95, ease);
        vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.28, 1.55, ease), 0, -0.25);
        vis.rightElbow.rotation.x = THREE.MathUtils.lerp(0.56, 0.85, ease);
        vis.cloak.rotation.x = -0.28 - 0.18 * ease;
        vis.jumpWarnDisc.visible = true;
        vis.jumpWarnDisc.position.set(x, e.spawnY + 0.08, z);
        const ws = 0.7 + t * 0.65;
        vis.jumpWarnDisc.scale.set(ws, ws, 1);
      } else if (e.attackKind === 3) {
        // Two-hand braced Plasma Lance lock-on
        this.applyBossSquat(vis, 0.36 * ease, -0.08, -0.14);
        vis.waistSpine.rotation.y = -0.32 * ease;
        vis.head.rotation.set(0.12, 0.32 * ease, 0);
        vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.35, 1.24, ease), -0.05, 0);
        vis.rightElbow.rotation.x = 0.32;
        vis.leftArm.rotation.set(THREE.MathUtils.lerp(0.25, 0.82, ease), 0.28, 0.14);
        vis.leftElbow.rotation.x = 1.15;
        vis.cloak.rotation.x = -0.24;
      } else if (e.attackKind === 4) {
        // Phase 2 Signature Thermal Sweep Beam windup + aiming guide sight
        this.applyBossSquat(vis, 0.40 * ease, -0.08, -0.14);
        vis.waistSpine.rotation.y = 0.45 * ease;
        vis.head.rotation.set(0.10, -0.35 * ease, 0);
        vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.32, 1.48, ease), -0.45 * ease, -0.25);
        vis.rightElbow.rotation.x = THREE.MathUtils.lerp(0.56, 0.18, ease);
        vis.leftArm.rotation.set(0.42, 0.15, 0.22);
        vis.leftElbow.rotation.x = 0.92;
        vis.cloak.rotation.x = -0.32;
        vis.sweepBeam.visible = true;
        vis.sweepBeam.position.set(x, e.spawnY + 2.25, z);
        vis.sweepBeam.rotation.set(0, e.yaw, 0);
        vis.sweepBeam.scale.set(0.18, 0.18, e.beamRange);
      } else {
        // Halberd Cleave Windup: twist waist left & chamber elbow back over shoulder!
        this.applyBossSquat(vis, 0.48 * ease, -0.10, -0.18);
        vis.waistSpine.rotation.y = 0.58 * ease;
        vis.head.rotation.set(0.14, -0.52 * ease, 0);
        vis.leftArm.rotation.set(THREE.MathUtils.lerp(0.32, 2.05, ease), -0.18, 0.35);
        vis.leftElbow.rotation.x = THREE.MathUtils.lerp(0.68, 1.28, ease);
        vis.rightArm.rotation.set(THREE.MathUtils.lerp(0.28, 1.15, ease), 0.22, -0.18);
        vis.rightElbow.rotation.x = 0.85;
        vis.cloak.rotation.x = -0.32;
      }
    } else if (e.state === EnemyState.Attack) {
      if (e.attackKind === 0) {
        // Whip Halberd through wide diagonal cleave (Hit 1 forward slash, Hit 2 Phase-2 reverse backhand!)
        const isSecondSwing = e.comboStep > 0 && e.stateTicks >= 18;
        const localTick = isSecondSwing ? Math.max(0, e.stateTicks - 18) : e.stateTicks;
        const t = Math.min(1.0, localTick / 14.0);
        const snap = 1.0 - Math.pow(1.0 - t, 3);
        const dir = isSecondSwing ? -1 : 1;
        vis.pelvis.position.y = 1.72;
        vis.pelvis.rotation.set(-0.18, dir * THREE.MathUtils.lerp(0.25, -0.32, snap), 0);
        vis.waistSpine.rotation.set(-0.26, dir * THREE.MathUtils.lerp(0.58, -0.68, snap), 0);
        vis.head.rotation.set(0.22, dir * THREE.MathUtils.lerp(-0.52, 0.58, snap), 0);
        vis.leftArm.rotation.set(THREE.MathUtils.lerp(2.05, 0.22, snap), dir * THREE.MathUtils.lerp(-0.18, 0.45, snap), -0.35 * dir);
        vis.leftElbow.rotation.x = THREE.MathUtils.lerp(1.28, 0.14, snap);
        vis.rightArm.rotation.set(-0.25, 0.22, -0.25);
        vis.rightElbow.rotation.x = 0.72;
        // Wide combat lunge stance with front knee bent
        vis.leftLeg.rotation.set(-0.42, 0, -0.08);
        vis.leftKnee.rotation.x = -0.52;
        vis.leftAnkle.rotation.x = 0.75;
        vis.rightLeg.rotation.set(0.76, 0, 0.08);
        vis.rightKnee.rotation.x = -1.18;
        vis.rightAnkle.rotation.x = 0.42;
        vis.cloak.rotation.x = -0.45;
        vis.slashArc.visible = localTick >= 3 && localTick <= 13;
      } else if (e.attackKind === 4) {
        // Phase 2 Sweeping Thermal Beam: broad planted stance firing 24m molten crimson laser arc!
        this.applyBossSquat(vis, 0.44, -0.10, -0.18);
        vis.waistSpine.rotation.y = 0;
        vis.head.rotation.set(0.08, 0, 0);
        vis.rightArm.rotation.set(1.52, 0, -0.06);
        vis.rightElbow.rotation.x = 0.08;
        vis.leftArm.rotation.set(0.45, -0.25, 0.35);
        vis.leftElbow.rotation.x = 0.95;
        vis.cloak.rotation.x = -0.48;
        if (e.beamActive) {
          vis.sweepBeam.visible = true;
          vis.sweepBeam.position.set(x, e.spawnY + 2.25, z);
          vis.sweepBeam.rotation.set(0, e.beamAngle, 0);
          const pulseW = 1.0 + Math.sin(this.elapsed * 28.0) * 0.14;
          vis.sweepBeam.scale.set(pulseW, pulseW, e.beamRange);
        }
      } else if (e.attackKind === 2) {
        const airTicks = 24;
        if (e.stateTicks < airTicks) {
          // Airborne tucked leap pose + trailing cloak
          vis.pelvis.position.y = 2.08;
          vis.pelvis.rotation.set(-0.15, 0, 0);
          vis.waistSpine.rotation.set(-0.22, 0, 0);
          vis.head.rotation.set(0.12, 0, 0);
          vis.leftArm.rotation.set(2.25, 0, 0.22);
          vis.leftElbow.rotation.x = 0.75;
          vis.rightArm.rotation.set(1.95, 0, -0.22);
          vis.rightElbow.rotation.x = 0.82;
          vis.leftLeg.rotation.set(0.85, 0, -0.05);
          vis.leftKnee.rotation.x = -1.35;
          vis.leftAnkle.rotation.x = 0.15;
          vis.rightLeg.rotation.set(0.25, 0, 0.05);
          vis.rightKnee.rotation.x = -0.95;
          vis.rightAnkle.rotation.x = -0.2;
          vis.cloak.rotation.x = -0.72;
          vis.jumpWarnDisc.visible = true;
          vis.jumpWarnDisc.position.set(x, e.spawnY + 0.08, z);
          vis.jumpWarnDisc.scale.set(1.3, 1.3, 1);
        } else {
          // Deep bent-knee impact smash!
          this.applyBossSquat(vis, 0.96, -0.24, -0.34);
          vis.head.rotation.set(0.35, 0, 0);
          vis.leftArm.rotation.set(0.25, 0.12, 0.15);
          vis.leftElbow.rotation.x = 0.45;
          vis.rightArm.rotation.set(0.35, -0.12, -0.15);
          vis.rightElbow.rotation.x = 0.55;
          vis.cloak.rotation.x = -0.58;
        }
      } else {
        const recoil = e.attackKind === 3 ? (e.stateTicks % 10 < 4 ? 0.26 : 0) : (e.stateTicks % 13 < 4 ? 0.22 : 0);
        this.applyBossSquat(vis, 0.34, -0.06, -0.10 + recoil * 0.35);
        vis.waistSpine.rotation.y = -0.26;
        vis.head.rotation.set(0.10, 0.26, 0);
        vis.rightArm.rotation.set(1.22 + recoil, -0.05, 0);
        vis.rightElbow.rotation.x = 0.32 + recoil * 0.9;
        if (e.attackKind === 3) {
          vis.leftArm.rotation.set(0.82, 0.28, 0.14);
          vis.leftElbow.rotation.x = 1.15;
        }
        vis.cloak.rotation.x = -0.26 - recoil * 0.4;
      }
    } else if (e.state === EnemyState.Recover) {
      // Heavy kneeling stagger exposing furnace core cleanly (deep collapse when Posture Broken!)
      const isParryStun = e.stateTicks < 0;
      const b = e.postureBroken ? 1.04 : isParryStun ? 0.96 : 0.62;
      this.applyBossSquat(vis, b, -0.22 * b, -0.38 * b);
      vis.waistSpine.rotation.y = e.postureBroken ? Math.sin(this.elapsed * 22.0) * 0.08 : isParryStun ? -0.25 : 0;
      vis.head.rotation.set(-0.36 * b, isParryStun ? 0.25 : 0, 0);
      vis.leftArm.rotation.set(0.15, -0.25, e.postureBroken ? 0.52 : 0.35);
      vis.leftElbow.rotation.x = 0.95;
      vis.rightArm.rotation.set(0.20, 0.20, e.postureBroken ? -0.48 : -0.32);
      vis.rightElbow.rotation.x = 0.90;
      vis.cloak.rotation.x = -0.18;
    }
  }

  private updateDroneVisual(e: EnemyEntity, vis: DroneVisual, alpha: number, dt: number): void {
    if (!e.isEnabled || (e.state !== EnemyState.Dead && this.simWorld && !this.isEnemyInRenderRange(e, this.simWorld))) {
      vis.root.visible = false;
      vis.telegraphRing.visible = false;
      return;
    }
    const x = MathUtil.lerp(e.prevPosX, e.posX, alpha);
    const y = MathUtil.lerp(e.prevPosY, e.posY, alpha);
    const z = MathUtil.lerp(e.prevPosZ, e.posZ, alpha);

    if (e.state === EnemyState.Dead) {
      vis.telegraphRing.visible = false;
      if (!vis.ragdoll.active) {
        const sign = e.index % 2 === 0 ? 1 : -1;
        this.initRagdollLaunch(vis.ragdoll, x, y, z, e.yaw, 13.5, 4.6, sign);
        vis.ragdoll.angPitch = 8.8;
        vis.ragdoll.angRoll = sign * 12.5;
      }
      vis.deathTimer += dt;
      if (vis.deathTimer >= 1.9) {
        vis.root.visible = false;
        return;
      }
      const bounced = this.stepRagdollBody(vis.ragdoll, dt, 0.28, 0.44, e.spawnY - 1.5);
      if (bounced && vis.ragdoll.bounces <= 2) {
        this.spawnBurst(vis.ragdoll.px, vis.ragdoll.py + 0.12, vis.ragdoll.pz, 0xffaa20, 14, 9.0);
      }
      const fadeScale = vis.deathTimer > 1.45 ? Math.max(0.05, 1.0 - (vis.deathTimer - 1.45) / 0.45) : 1.0;
      vis.root.visible = true;
      vis.root.position.set(vis.ragdoll.px, vis.ragdoll.py, vis.ragdoll.pz);
      vis.root.rotation.set(vis.ragdoll.pitch, vis.ragdoll.yaw, vis.ragdoll.roll);
      vis.body.scale.setScalar(1.35 * fadeScale);
      return;
    }

    vis.ragdoll.active = false;
    vis.deathTimer = 0;
    vis.body.scale.set(1.35, 1.35, 1.35);
    vis.root.visible = true;
    const hoverY = y + Math.sin(this.elapsed * 3.5 + e.index) * 0.16;
    vis.root.position.set(x, hoverY, z);
    vis.root.rotation.set(
      e.state === EnemyState.Telegraph ? -0.18 : 0,
      e.yaw,
      Math.sin(this.elapsed * 2.4 + e.index) * 0.08
    );

    const wingFlap = e.state === EnemyState.Telegraph ? 0.32 : Math.sin(this.elapsed * 6.0 + e.index) * 0.12;
    vis.leftWing.rotation.set(0, e.state === EnemyState.Telegraph ? -0.25 : 0, wingFlap);
    vis.rightWing.rotation.set(0, e.state === EnemyState.Telegraph ? 0.25 : 0, -wingFlap);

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

  private updateSniperVisual(e: EnemyEntity, vis: SniperVisual, alpha: number, dt: number): void {
    if (!e.isEnabled || (e.state !== EnemyState.Dead && this.simWorld && !this.isEnemyInRenderRange(e, this.simWorld))) {
      vis.root.visible = false;
      vis.telegraphRing.visible = false;
      vis.laserBeam.visible = false;
      return;
    }
    const x = MathUtil.lerp(e.prevPosX, e.posX, alpha);
    const y = MathUtil.lerp(e.prevPosY, e.posY, alpha);
    const z = MathUtil.lerp(e.prevPosZ, e.posZ, alpha);

    if (e.state === EnemyState.Dead) {
      vis.telegraphRing.visible = false;
      vis.laserBeam.visible = false;
      if (!vis.ragdoll.active) {
        const sign = e.index % 2 === 0 ? 1 : -1;
        this.initRagdollLaunch(vis.ragdoll, x, y + 0.1, z, e.yaw, 9.6, 3.6, sign);
      }
      vis.deathTimer += dt;
      if (vis.deathTimer >= 2.5) {
        vis.root.visible = false;
        return;
      }
      const bounced = this.stepRagdollBody(vis.ragdoll, dt, 0.24, 0.25, e.spawnY);
      if (bounced && vis.ragdoll.bounces <= 2) {
        this.spawnBurst(vis.ragdoll.px, vis.ragdoll.py + 0.2, vis.ragdoll.pz, 0xff4818, 10, 6.0);
      }
      const impactSnap = Math.min(1.0, vis.deathTimer / 0.30);
      const sink = vis.deathTimer > 2.0 ? ((vis.deathTimer - 2.0) / 0.5) * 0.45 : 0;
      vis.root.visible = true;
      vis.root.position.set(vis.ragdoll.px, vis.ragdoll.py - sink, vis.ragdoll.pz);
      vis.root.rotation.set(
        THREE.MathUtils.clamp(-1.45 * impactSnap + vis.ragdoll.pitch * 0.15, -1.58, 1.2),
        vis.ragdoll.yaw,
        THREE.MathUtils.clamp(vis.ragdoll.roll * 0.35, -0.7, 0.7)
      );
      vis.pelvis.position.y = 0;
      vis.upperTorso.rotation.set(-0.48 * impactSnap, 0.28 * impactSnap, 0);
      vis.rifleArm.rotation.set(0.85 * impactSnap, 0.35, -0.45 * impactSnap);
      return;
    }

    vis.ragdoll.active = false;
    vis.deathTimer = 0;
    vis.root.visible = true;
    vis.root.position.set(x, y, z);
    vis.root.rotation.set(0, e.yaw, 0);
    vis.pelvis.position.y = 0;

    const aimPitch = Math.max(-0.55, Math.min(0.55, e.aimY));
    const brace = e.state === EnemyState.Telegraph || e.state === EnemyState.Attack ? 1.0 : 0.25;
    vis.upperTorso.rotation.set(-0.14 * brace, -0.22 * brace, 0);
    vis.head.rotation.set(aimPitch * 0.5, 0.18 * brace, 0);
    const kick = e.state === EnemyState.Attack ? (1.0 - Math.min(1.0, e.stateTicks / 8.0)) * 0.28 : 0;
    vis.rifleArm.rotation.set(aimPitch + kick, 0.08, 0);
    vis.supportArm.rotation.set(aimPitch * 0.8 + kick * 0.4, 0, 0);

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

  private updateTurretVisual(e: EnemyEntity, vis: TurretVisual, alpha: number, dt: number): void {
    if (!e.isEnabled || (e.state !== EnemyState.Dead && this.simWorld && !this.isEnemyInRenderRange(e, this.simWorld))) {
      vis.root.visible = false;
      vis.telegraphRing.visible = false;
      return;
    }
    const x = MathUtil.lerp(e.prevPosX, e.posX, alpha);
    const y = MathUtil.lerp(e.prevPosY, e.posY, alpha);
    const z = MathUtil.lerp(e.prevPosZ, e.posZ, alpha);

    if (e.state === EnemyState.Dead) {
      vis.telegraphRing.visible = false;
      if (!vis.ragdoll.active) {
        const sign = e.index % 2 === 0 ? 1 : -1;
        this.initRagdollLaunch(vis.ragdoll, x, y + 0.84, z, e.yaw, 5.2, 7.6, sign);
        vis.ragdoll.angPitch = 7.5;
        vis.ragdoll.angRoll = sign * 8.2;
      }
      vis.deathTimer += dt;
      if (vis.deathTimer >= 2.2) {
        vis.root.visible = false;
        return;
      }
      const bounced = this.stepRagdollBody(vis.ragdoll, dt, 0.26, 0.38, e.spawnY);
      if (bounced && vis.ragdoll.bounces <= 2) {
        this.spawnBurst(vis.ragdoll.px, vis.ragdoll.py + 0.1, vis.ragdoll.pz, 0xff8028, 12, 8.5);
      }
      const sink = vis.deathTimer > 1.75 ? ((vis.deathTimer - 1.75) / 0.45) * 0.45 : 0;
      vis.root.visible = true;
      vis.root.position.set(x, y, z);
      vis.root.rotation.set(0, e.yaw, 0);
      // Severed turret head blows upward off anchored tripod base & bounces across ground!
      vis.yawHead.position.set(vis.ragdoll.px - x, vis.ragdoll.py - y - sink, vis.ragdoll.pz - z);
      vis.yawHead.rotation.set(vis.ragdoll.pitch, vis.ragdoll.yaw - e.yaw, vis.ragdoll.roll);
      return;
    }

    vis.ragdoll.active = false;
    vis.deathTimer = 0;
    vis.root.visible = true;
    vis.root.position.set(x, y, z);
    vis.root.rotation.set(0, e.yaw, 0);
    vis.yawHead.position.set(0, 0.84, 0);
    vis.yawHead.rotation.set(0, 0, 0);

    vis.pitchCradle.rotation.x = Math.max(-0.45, Math.min(0.45, e.aimY * 0.7));
    if (e.state === EnemyState.Telegraph || e.state === EnemyState.Attack) {
      vis.barrelCluster.rotation.z += 16.0 * dt;
    }
    const burstKick = e.state === EnemyState.Attack && (e.stateTicks % 8 < 3) ? 0.08 : 0;
    vis.barrelCluster.position.z = -0.58 + burstKick;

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
