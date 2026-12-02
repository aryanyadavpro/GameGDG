import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { World } from '../sim/World';
import { PlayerState } from '../sim/PlayerStates';
import { Materials, LevelMaterialTheme } from './Materials';
import { EnemyRenderer } from './EnemyRenderer';
import {
  ArticulatedGhostRig,
  createArticulatedGhostRig,
  GeometryPart,
  getSharedGhostPartGeos,
  mergeGeometryParts,
  solveHumanLocomotionPose,
  applyHumanoidFootPlantIK
} from './HeroModel';
import { AssetPipeline, LoadedGlbProp } from './AssetPipeline';
import { sampleFloorHeightBelow } from './PhysicsVisuals';
import { MathUtil } from '../core/MathUtil';

/**
 * Builds an axis-aligned box geometry translated to (cx, cy, cz) with crisp
 * world-space meter-scaled UVs so textures never stretch across varying box sizes.
 */
function createWorldUVBox(
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  tileU: number,
  tileV: number
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  // BoxGeometry face vertex order: +X (0..3), -X (4..7), +Y (8..11), -Y (12..15), +Z (16..19), -Z (20..23)
  const scaleFace = (start: number, su: number, sv: number) => {
    for (let i = start; i < start + 4; i++) {
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
  };
  scaleFace(0, d / tileU, h / tileV);
  scaleFace(4, d / tileU, h / tileV);
  scaleFace(8, w / tileU, d / tileV);
  scaleFace(12, w / tileU, d / tileV);
  scaleFace(16, w / tileU, h / tileV);
  scaleFace(20, w / tileU, h / tileV);

  geo.translate(cx, cy, cz);
  return geo;
}

function createWorldScaledTowerBox(
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  uRepeat: number,
  vRepeat: number
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uRepeat, uv.getY(i) * vRepeat);
  }
  if (cx !== 0 || cy !== 0 || cz !== 0) {
    geo.translate(cx, cy, cz);
  }
  return geo;
}

function createSlumHabBlockGeo(): THREE.BufferGeometry {
  // Tiered under-city tenement block with cantilevered tin eaves, AC units & side exhaust duct (unit [-0.5..+0.5])
  return mergeGeometryParts([
    { geo: createWorldScaledTowerBox(0, -0.05, 0, 0.92, 0.90, 0.92, 2.0, 4.2) },
    { geo: createWorldScaledTowerBox(0, 0.43, 0, 1.04, 0.08, 1.04, 2.2, 0.5) },
    { geo: createWorldScaledTowerBox(0, 0.08, 0.50, 0.72, 0.16, 0.16, 1.5, 0.8) },
    { geo: createWorldScaledTowerBox(-0.49, 0.12, -0.18, 0.12, 0.14, 0.22, 0.5, 0.8) },
    { geo: createWorldScaledTowerBox(0.49, -0.10, 0.20, 0.12, 0.14, 0.22, 0.5, 0.8) },
    { geo: new THREE.CylinderGeometry(0.08, 0.08, 0.96, 10), x: 0.48, y: 0.0, z: -0.25 }
  ]);
}

function createDomeTrussArchGeo(): THREE.BufferGeometry {
  // Colossal enclosed Reactor Maintenance Bay ceiling truss + angled haunches + conduit tray (local [-0.5..+0.5])
  return mergeGeometryParts([
    { geo: new THREE.BoxGeometry(1.0, 0.09, 0.14), x: 0, y: 0.46, z: 0 },
    { geo: new THREE.BoxGeometry(0.86, 0.06, 0.10), x: 0, y: 0.34, z: 0 },
    { geo: new THREE.BoxGeometry(0.10, 0.96, 0.16), x: -0.46, y: 0.0, z: 0 },
    { geo: new THREE.BoxGeometry(0.10, 0.96, 0.16), x: 0.46, y: 0.0, z: 0 },
    { geo: new THREE.BoxGeometry(0.24, 0.08, 0.14), x: -0.34, y: 0.36, z: 0, rz: 0.52 },
    { geo: new THREE.BoxGeometry(0.24, 0.08, 0.14), x: 0.34, y: 0.36, z: 0, rz: -0.52 },
    { geo: new THREE.CylinderGeometry(0.055, 0.055, 0.96, 10), x: -0.39, y: 0.26, z: 0, rz: Math.PI * 0.5 }
  ]);
}

function createBoulevardMegablockGeo(): THREE.BufferGeometry {
  // Dense stacked neon cyberpunk commercial tower with shopfront canopies & twin roof water-tanks (Reference Image 3)
  return mergeGeometryParts([
    { geo: createWorldScaledTowerBox(0, -0.14, 0, 0.96, 0.72, 0.96, 2.2, 4.8) },
    { geo: createWorldScaledTowerBox(0, 0.32, 0, 0.76, 0.28, 0.76, 1.8, 2.0) },
    { geo: createWorldScaledTowerBox(0, -0.22, -0.52, 0.84, 0.06, 0.14, 1.8, 0.4) },
    { geo: new THREE.CylinderGeometry(0.11, 0.11, 0.16, 12), x: -0.18, y: 0.52, z: 0.12 },
    { geo: new THREE.CylinderGeometry(0.11, 0.11, 0.16, 12), x: 0.16, y: 0.52, z: -0.10 }
  ]);
}

function createToriiGateGeo(): THREE.BufferGeometry {
  // Monumental Cyber-Torii Gate matching Reference Image 4 (pillars at ±0.44x, base y=0, top kasagi y=1.0)
  return mergeGeometryParts([
    // Left & right cylindrical columns + stepped octagonal plinths
    { geo: new THREE.CylinderGeometry(0.048, 0.058, 0.92, 16), x: -0.40, y: 0.46, z: 0 },
    { geo: new THREE.CylinderGeometry(0.048, 0.058, 0.92, 16), x: 0.40, y: 0.46, z: 0 },
    { geo: new THREE.CylinderGeometry(0.088, 0.102, 0.18, 8), x: -0.40, y: 0.09, z: 0 },
    { geo: new THREE.CylinderGeometry(0.088, 0.102, 0.18, 8), x: 0.40, y: 0.09, z: 0 },
    // Lower Nuki tie-beam + center gakuzuka tablet
    { geo: new THREE.BoxGeometry(1.06, 0.065, 0.075), x: 0, y: 0.74, z: 0 },
    { geo: new THREE.BoxGeometry(0.10, 0.15, 0.065), x: 0, y: 0.84, z: 0 },
    // Upper Kasagi lintel with upward-swept temple wing tips
    { geo: new THREE.BoxGeometry(0.84, 0.095, 0.13), x: 0, y: 0.94, z: 0 },
    { geo: new THREE.BoxGeometry(0.28, 0.085, 0.13), x: -0.49, y: 0.96, z: 0, rz: -0.18 },
    { geo: new THREE.BoxGeometry(0.28, 0.085, 0.13), x: 0.49, y: 0.96, z: 0, rz: 0.18 },
    // Twin diagonal hanging V-cables holding central glowing shrine orb
    { geo: new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6), x: -0.075, y: 0.78, z: 0, rz: -0.45 },
    { geo: new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6), x: 0.075, y: 0.78, z: 0, rz: 0.45 }
  ]);
}

function createCyberPagodaGeo(): THREE.BufferGeometry {
  // Multi-tiered Cyber-Pagoda Sanctuary silhouette for L5 crimson mist skyline
  return mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.28, 0.36, 0.32, 8), x: 0, y: -0.34, z: 0 },
    { geo: new THREE.ConeGeometry(0.56, 0.12, 8), x: 0, y: -0.14, z: 0 },
    { geo: new THREE.CylinderGeometry(0.22, 0.26, 0.26, 8), x: 0, y: 0.03, z: 0 },
    { geo: new THREE.ConeGeometry(0.46, 0.11, 8), x: 0, y: 0.19, z: 0 },
    { geo: new THREE.CylinderGeometry(0.16, 0.20, 0.22, 8), x: 0, y: 0.32, z: 0 },
    { geo: new THREE.ConeGeometry(0.36, 0.16, 8), x: 0, y: 0.48, z: 0 },
    { geo: new THREE.CylinderGeometry(0.02, 0.05, 0.20, 6), x: 0, y: 0.60, z: 0 }
  ]);
}

function createBasaltCliffGeo(): THREE.BufferGeometry {
  // Stratified irregular natural volcanic rock massif (ZERO building windows!) for L4 Solar Ash Canyon
  return mergeGeometryParts([
    { geo: new THREE.CylinderGeometry(0.38, 0.62, 0.55, 7), x: 0, y: -0.22, z: 0, ry: 0.25 },
    { geo: new THREE.CylinderGeometry(0.30, 0.46, 0.42, 6), x: 0.08, y: 0.16, z: -0.06, ry: 0.9, rz: 0.06 },
    { geo: new THREE.CylinderGeometry(0.20, 0.34, 0.36, 6), x: -0.09, y: 0.44, z: 0.07, ry: 1.7, rz: -0.08 },
    { geo: new THREE.DodecahedronGeometry(0.24, 0), x: 0.14, y: 0.02, z: 0.18, sy: 1.4 },
    { geo: new THREE.DodecahedronGeometry(0.22, 0), x: -0.16, y: -0.12, z: -0.14, sx: 1.3 }
  ]);
}

function createBasaltSpireGeo(): THREE.BufferGeometry {
  // Jagged volcanic canyon needle formation
  return mergeGeometryParts([
    { geo: new THREE.ConeGeometry(0.55, 0.85, 6), x: 0, y: 0.05, z: 0, ry: 0.4 },
    { geo: new THREE.ConeGeometry(0.32, 0.55, 5), x: -0.22, y: -0.18, z: 0.15, rz: 0.16, ry: 1.1 },
    { geo: new THREE.ConeGeometry(0.28, 0.48, 5), x: 0.24, y: -0.22, z: -0.14, rz: -0.14, ry: 2.0 }
  ]);
}

function createSuspensionPylonGeo(): THREE.BufferGeometry {
  // Cantilevered industrial A-frame mag-lev viaduct suspension tower flanking wide 18m canyon decks (clear of ±9m walkways)
  return mergeGeometryParts([
    { geo: new THREE.BoxGeometry(1.1, 24.0, 1.3), x: -9.8, y: 8.0, z: 0, rz: -0.07 },
    { geo: new THREE.BoxGeometry(1.1, 24.0, 1.3), x: 9.8, y: 8.0, z: 0, rz: 0.07 },
    { geo: new THREE.BoxGeometry(21.2, 1.1, 1.2), x: 0, y: 15.8, z: 0 },
    { geo: new THREE.BoxGeometry(23.5, 0.8, 1.0), x: 0, y: 19.4, z: 0 },
    { geo: new THREE.BoxGeometry(18.5, 0.85, 1.0), x: 0, y: -3.2, z: 0 }
  ]);
}

function createTurbineRotorGeo(): THREE.BufferGeometry {
  // Tri-blade desert canyon wind generator rotor centered at hub (0,0,0) facing +Z
  return mergeGeometryParts([
    { geo: new THREE.SphereGeometry(0.85, 12, 10) },
    { geo: new THREE.BoxGeometry(0.55, 7.2, 0.18), x: 0, y: 3.8, z: 0 },
    { geo: new THREE.BoxGeometry(0.55, 7.2, 0.18), x: 3.3, y: -1.9, z: 0, rz: -2.094 },
    { geo: new THREE.BoxGeometry(0.55, 7.2, 0.18), x: -3.3, y: -1.9, z: 0, rz: 2.094 }
  ]);
}

export class LevelBuilder {
  public readonly scene: THREE.Scene;
  public readonly levelGroup: THREE.Group;
  public readonly enemyRenderer: EnemyRenderer;
  public readonly doorMeshes: Map<string, THREE.Mesh> = new Map();
  public readonly padMeshes: Map<string, THREE.Mesh> = new Map();
  public readonly crumbMeshes: Map<string, THREE.Mesh> = new Map();
  public readonly glassMeshes: Map<string, THREE.Mesh> = new Map();
  public readonly pylonMeshes: Map<string, THREE.Group> = new Map();
  public readonly timedLaserMeshes: Map<string, { activeGroup: THREE.Group; preWarnGroup: THREE.Group }> = new Map();
  public readonly checkpointVisuals: Map<string, { frame: THREE.Mesh[]; beam: THREE.Mesh; wasReached: boolean }> = new Map();
  private grappleInst: THREE.InstancedMesh | null = null;
  private grappleCoords: { x: number; y: number; z: number }[] = [];
  private readonly ghostRigs: ArticulatedGhostRig[] = [];
  private readonly ghostGaitPhases = new Float32Array(5);
  private readonly healthMeshes: { id: string; group: THREE.Group }[] = [];
  private ammoInst: THREE.InstancedMesh | null = null;
  private ammoCoreInst: THREE.InstancedMesh | null = null;
  private windInst: THREE.InstancedMesh | null = null;
  private readonly windStreaks: { x: number; y: number; z: number; minY: number; maxY: number; speed: number }[] = [];

  private ventInst: THREE.InstancedMesh | null = null;
  private readonly ventCoords: { x: number; y: number; z: number; rotY: number }[] = [];
  private turbineRotorInst: THREE.InstancedMesh | null = null;
  private readonly turbineRotorCoords: { x: number; y: number; z: number; ry: number }[] = [];
  private readonly scratchDummy = new THREE.Object3D();
  private goalMesh!: THREE.Mesh;
  private portalInnerRing!: THREE.Mesh;
  private portalCoreMesh!: THREE.Mesh;
  private portalBeaconBeam!: THREE.Mesh;
  private portalLockBarrier!: THREE.Mesh;
  private portalWasUnlocked = false;
  private grappleTether!: THREE.Mesh;

  // Atmospheric rain & industrial steam particles (zero hot-loop GC)
  private rainParticles!: THREE.Points;
  private rainPositions!: Float32Array;
  private steamParticles!: THREE.Points;
  private steamPositions!: Float32Array;
  private steamVelocities!: Float32Array;
  private steamOrigins: { x: number; y: number; z: number }[] = [];

  private readonly scratchVecA = new THREE.Vector3();
  private readonly scratchVecB = new THREE.Vector3();
  private readonly slumBlockGeo: THREE.BufferGeometry;
  private readonly domeTrussGeo: THREE.BufferGeometry;
  private readonly boulevardBlockGeo: THREE.BufferGeometry;
  private readonly toriiGateGeo: THREE.BufferGeometry;
  private readonly cyberPagodaGeo: THREE.BufferGeometry;
  private readonly basaltCliffGeo: THREE.BufferGeometry;
  private readonly basaltSpireGeo: THREE.BufferGeometry;
  private readonly suspensionPylonGeo: THREE.BufferGeometry;
  private readonly turbineRotorGeo: THREE.BufferGeometry;
  private readonly glbPropGroup: THREE.Group;
  private lastBuiltWorld: World | null = null;
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];
  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.levelGroup = new THREE.Group();
    this.scene.add(this.levelGroup);
    this.glbPropGroup = new THREE.Group();
    this.enemyRenderer = new EnemyRenderer(scene);
    this.slumBlockGeo = createSlumHabBlockGeo();
    this.domeTrussGeo = createDomeTrussArchGeo();
    this.boulevardBlockGeo = createBoulevardMegablockGeo();
    this.toriiGateGeo = createToriiGateGeo();
    this.cyberPagodaGeo = createCyberPagodaGeo();
    this.basaltCliffGeo = createBasaltCliffGeo();
    this.basaltSpireGeo = createBasaltSpireGeo();
    this.suspensionPylonGeo = createSuspensionPylonGeo();
    this.turbineRotorGeo = createTurbineRotorGeo();
    getSharedGhostPartGeos(); // Warm up shared articulated ghost geometries at load

    AssetPipeline.onReady(() => {
      if (this.lastBuiltWorld) {
        this.populateGlbProps(this.lastBuiltWorld);
      }
    });
  }

  public clear(): void {
    this.lastBuiltWorld = null;
    for (let i = this.glbPropGroup.children.length - 1; i >= 0; i--) {
      this.glbPropGroup.remove(this.glbPropGroup.children[i]);
    }
    for (let i = this.levelGroup.children.length - 1; i >= 0; i--) {
      const child = this.levelGroup.children[i];
      this.levelGroup.remove(child);
    }
    for (let i = 0; i < this.disposableGeos.length; i++) {
      this.disposableGeos[i].dispose();
    }
    this.disposableGeos.length = 0;
    for (let i = 0; i < this.disposableMats.length; i++) {
      this.disposableMats[i].dispose();
    }
    this.disposableMats.length = 0;
    this.doorMeshes.clear();
    this.padMeshes.clear();
    this.crumbMeshes.clear();
    this.glassMeshes.clear();
    this.pylonMeshes.clear();
    this.timedLaserMeshes.clear();
    this.checkpointVisuals.clear();
    this.grappleInst = null;
    this.grappleCoords.length = 0;
    this.ghostRigs.length = 0;
    this.ghostGaitPhases.fill(0);
    this.healthMeshes.length = 0;
    this.ammoInst = null;
    this.ammoCoreInst = null;
    this.windInst = null;
    this.windStreaks.length = 0;
    this.ventInst = null;
    this.ventCoords.length = 0;
    this.turbineRotorInst = null;
    this.turbineRotorCoords.length = 0;
    this.steamOrigins.length = 0;
    this.enemyRenderer.clear();
  }

  private mergeAndAdd(
    geos: THREE.BufferGeometry[],
    mat: THREE.Material,
    castBorder: boolean = false,
    castShadow: boolean = true,
    receiveShadow: boolean = true
  ): void {
    if (geos.length === 0) return;
    const merged = mergeGeometries(geos, false);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    if (!merged) return;
    this.disposableGeos.push(merged);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.levelGroup.add(mesh);

    if (castBorder) {
      const edges = new THREE.EdgesGeometry(merged, 40);
      const lineMat = new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.45 });
      this.disposableGeos.push(edges);
      this.disposableMats.push(lineMat);
      this.levelGroup.add(new THREE.LineSegments(edges, lineMat));
    }
  }

  public build(world: World): void {
    this.clear();

    // 1. Bucket static colliders by material and merge for minimum draw calls
    // Track all dynamic colliders by exact colliderIndex so prefixes (e.g. `l4c_crumb0`, `l4c_glass1`)
    // NEVER bake into static floor geometry and cause z-fighting or opaque phantom glass blockers!
    const dynamicColliderIndices = new Set<number>();
    for (let k = 0; k < world.doors.length; k++) dynamicColliderIndices.add(world.doors[k].colliderIndex);
    for (let k = 0; k < world.crumblingPlatforms.length; k++) dynamicColliderIndices.add(world.crumblingPlatforms[k].colliderIndex);
    for (let k = 0; k < world.glassPanels.length; k++) dynamicColliderIndices.add(world.glassPanels[k].colliderIndex);
    for (let k = 0; k < world.bossPylons.length; k++) dynamicColliderIndices.add(world.bossPylons[k].colliderIndex);
    for (let k = 0; k < world.timedLasers.length; k++) dynamicColliderIndices.add(world.timedLasers[k].colliderIndex);

    const floorGeos: THREE.BufferGeometry[] = [];
    const wallGeos: THREE.BufferGeometry[] = [];
    const wallrunGeos: THREE.BufferGeometry[] = [];
    const killGeos: THREE.BufferGeometry[] = [];
    const curbGeos: THREE.BufferGeometry[] = [];

    for (let i = 0; i < world.grid.count; i++) {
      const col = world.grid.getCollider(i);
      if (
        dynamicColliderIndices.has(i) ||
        col.surface === 'crumbling' ||
        col.surface === 'glass' ||
        col.id === 'kill_void'
      ) {
        continue;
      }

      const w = col.maxX - col.minX;
      const h = col.maxY - col.minY;
      const d = col.maxZ - col.minZ;
      const cx = (col.minX + col.maxX) * 0.5;
      const cy = (col.minY + col.maxY) * 0.5;
      const cz = (col.minZ + col.maxZ) * 0.5;

      if (col.surface === 'wallrun') {
        wallrunGeos.push(createWorldUVBox(cx, cy, cz, w, h, d, 5.0, h));
      } else if (col.isKill) {
        // Render laser kill barriers as 5 crisp thin horizontal beams so hallways & slide gaps stay clearly visible
        const beamCount = 5;
        for (let b = 0; b < beamCount; b++) {
          const frac = (b + 0.5) / beamCount;
          const by = col.minY + frac * h;
          killGeos.push(createWorldUVBox(cx, by, cz, w, 0.08, 0.08, 2.0, 0.2));
        }
        // Bottom warning bar for slide-under lasers
        killGeos.push(createWorldUVBox(cx, col.minY + 0.04, cz, w, 0.09, 0.09, 2.0, 0.2));
      } else if (col.surface === 'wall') {
        wallGeos.push(createWorldUVBox(cx, cy, cz, w, h, d, 4.5, 4.5));
      } else {
        floorGeos.push(createWorldUVBox(cx, cy, cz, w, h, d, 5.0, 5.0));
        // Auto-trim leading/trailing edges on rooftop slabs with hazard curb accents
        if (w >= 4 && d >= 4) {
          curbGeos.push(createWorldUVBox(cx, col.maxY + 0.03, col.minZ + 0.14, w, 0.08, 0.24, 1.4, 0.4));
          curbGeos.push(createWorldUVBox(cx, col.maxY + 0.03, col.maxZ - 0.14, w, 0.08, 0.24, 1.4, 0.4));
        }
      }
    }

    // Also render deep chasm void plane far below (-34m) matching each level's horizon atmosphere
    const themeId = Materials.mapVisualThemeId(world.levelId);
    const voidHex =
      themeId === 'L5'
        ? 0x5c201b
        : themeId === 'L4'
          ? 0x3b1808
          : themeId === 'L3'
            ? 0x0a071b
            : themeId === 'L2'
              ? 0x04121e
              : 0x071510;
    const voidGeo = new THREE.PlaneGeometry(920, 920);
    voidGeo.rotateX(-Math.PI * 0.5);
    const voidMat = new THREE.MeshBasicMaterial({ color: voidHex });
    this.disposableGeos.push(voidGeo);
    this.disposableMats.push(voidMat);
    const voidMesh = new THREE.Mesh(voidGeo, voidMat);
    voidMesh.position.set(0, -34, -180);
    this.levelGroup.add(voidMesh);

    // 2. Bucket static decor boxes from level design
    const amberSlotGeos: THREE.BufferGeometry[] = [];
    const fenceGeos: THREE.BufferGeometry[] = [];
    const pipeGeos: THREE.BufferGeometry[] = [];
    const tarpGeos: THREE.BufferGeometry[] = [];

    for (const db of world.decorBoxes) {
      if (db.kind === 'curb') {
        curbGeos.push(createWorldUVBox(db.x, db.y, db.z, db.w, db.h, db.d, 1.4, 0.4));
      } else if (db.kind === 'amberSlot') {
        amberSlotGeos.push(createWorldUVBox(db.x, db.y, db.z, db.w, db.h, db.d, 2.0, 0.5));
      } else if (db.kind === 'fence') {
        fenceGeos.push(createWorldUVBox(db.x, db.y, db.z, db.w, db.h, db.d, 1.6, 1.6));
      } else if (db.kind === 'pipe' || db.kind === 'acUnit' || db.kind === 'crate') {
        pipeGeos.push(createWorldUVBox(db.x, db.y, db.z, db.w, db.h, db.d, 3.0, 3.0));
      } else if (db.kind === 'tarp') {
        tarpGeos.push(createWorldUVBox(db.x, db.y, db.z, db.w, db.h, db.d, 2.0, 2.0));
      }
    }

    const theme = Materials.getLevelTheme(world.levelId);
    this.mergeAndAdd(floorGeos, theme.floor, false, true, true);
    this.mergeAndAdd(wallGeos, theme.wall, false, true, true);
    this.mergeAndAdd(wallrunGeos, Materials.cyanWallRun, true, true, true);
    this.mergeAndAdd(killGeos, Materials.laserMagenta, false, false, false);
    this.mergeAndAdd(curbGeos, Materials.hazardStripes, false, false, true);
    this.mergeAndAdd(amberSlotGeos, Materials.amberFloorSlot, false, false, false);
    this.mergeAndAdd(fenceGeos, Materials.chainlink, false, true, true);
    this.mergeAndAdd(pipeGeos, Materials.darkMetalPipe, false, true, true);
    this.mergeAndAdd(tarpGeos, Materials.yellowTarp, false, true, true);

    // 3. Dynamic Entities (Doors, Pads, Crumbling, Glass, Timed Lasers, Jump Pads, Grapple Anchors)
    const unitBox = new THREE.BoxGeometry(1, 1, 1);

    for (const door of world.doors) {
      const mesh = new THREE.Mesh(unitBox, Materials.ghostDoorCyan);
      mesh.scale.set(door.sizeX, door.sizeY, door.sizeZ);
      mesh.position.set(door.posX, door.posY, door.posZ);
      this.levelGroup.add(mesh);
      this.doorMeshes.set(door.id, mesh);
    }

    const cylGeo = new THREE.CylinderGeometry(1, 1, 0.18, 24);
    for (const pad of world.switchPads) {
      const mesh = new THREE.Mesh(cylGeo, Materials.ghostPadCyan);
      mesh.scale.set(pad.radius, 1, pad.radius);
      mesh.position.set(pad.posX, pad.posY, pad.posZ);
      this.levelGroup.add(mesh);
      this.padMeshes.set(pad.id, mesh);
    }

    for (const crumb of world.crumblingPlatforms) {
      const col = world.grid.getCollider(crumb.colliderIndex);
      const mesh = new THREE.Mesh(unitBox, Materials.crumblingPlatform);
      mesh.scale.set(col.maxX - col.minX, col.maxY - col.minY, col.maxZ - col.minZ);
      mesh.position.set(crumb.posX, (col.minY + col.maxY) * 0.5, crumb.posZ);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.levelGroup.add(mesh);
      this.crumbMeshes.set(crumb.id, mesh);
    }

    for (const glass of world.glassPanels) {
      const mesh = new THREE.Mesh(unitBox, Materials.breakableGlass);
      mesh.scale.set(glass.sizeX, glass.sizeY, glass.sizeZ);
      mesh.position.set(glass.posX, glass.posY, glass.posZ);
      this.levelGroup.add(mesh);
      this.glassMeshes.set(glass.id, mesh);
    }

    if (world.bossPylons.length > 0) {
      const casingGeo = mergeGeometryParts([
        { geo: new THREE.BoxGeometry(2.0, 0.34, 2.0), y: -1.63 },
        { geo: new THREE.BoxGeometry(2.0, 0.34, 2.0), y: 1.63 },
        { geo: new THREE.BoxGeometry(0.45, 3.3, 0.45), x: -0.74, z: -0.74 },
        { geo: new THREE.BoxGeometry(0.45, 3.3, 0.45), x: 0.74, z: -0.74 },
        { geo: new THREE.BoxGeometry(0.45, 3.3, 0.45), x: -0.74, z: 0.74 },
        { geo: new THREE.BoxGeometry(0.45, 3.3, 0.45), x: 0.74, z: 0.74 }
      ]);
      const coreGeo = new THREE.CylinderGeometry(0.44, 0.44, 2.9, 12);
      const stumpGeos: THREE.BufferGeometry[] = [];
      this.disposableGeos.push(casingGeo, coreGeo);

      for (const pylon of world.bossPylons) {
        const grp = new THREE.Group();
        grp.position.set(pylon.posX, pylon.posY, pylon.posZ);
        const casingMesh = new THREE.Mesh(casingGeo, Materials.enforcerDarkArmor);
        casingMesh.castShadow = true;
        casingMesh.receiveShadow = true;
        grp.add(casingMesh);
        grp.add(new THREE.Mesh(coreGeo, Materials.jumpPadCyan));
        grp.visible = !pylon.isDestroyed;
        this.levelGroup.add(grp);
        this.pylonMeshes.set(pylon.id, grp);

        stumpGeos.push(createWorldUVBox(pylon.posX, pylon.posY - pylon.sizeY * 0.5 + 0.16, pylon.posZ, pylon.sizeX + 0.12, 0.32, pylon.sizeZ + 0.12, 2.0, 0.5));
      }
      this.mergeAndAdd(stumpGeos, Materials.darkMetalPipe);
    }

    for (const laser of world.timedLasers) {
      const activeGroup = new THREE.Group();
      const preWarnGroup = new THREE.Group();
      const beamParts: GeometryPart[] = [];
      const warnParts: GeometryPart[] = [];
      const beamCount = 5;
      for (let b = 0; b < beamCount; b++) {
        const frac = (b + 0.5) / beamCount;
        const by = -laser.sizeY * 0.5 + frac * laser.sizeY;
        beamParts.push({ geo: new THREE.BoxGeometry(laser.sizeX, 0.08, 0.08), x: 0, y: by, z: 0 });
        warnParts.push({ geo: new THREE.BoxGeometry(laser.sizeX, 0.03, 0.03), x: 0, y: by, z: 0 });
      }
      const activeGeo = mergeGeometryParts(beamParts);
      const warnGeo = mergeGeometryParts(warnParts);
      this.disposableGeos.push(activeGeo, warnGeo);
      activeGroup.add(new THREE.Mesh(activeGeo, Materials.laserMagenta));
      preWarnGroup.add(new THREE.Mesh(warnGeo, Materials.laserPreWarn));
      activeGroup.position.set(laser.posX, laser.posY, laser.posZ);
      preWarnGroup.position.set(laser.posX, laser.posY, laser.posZ);
      preWarnGroup.visible = false;
      this.levelGroup.add(activeGroup);
      this.levelGroup.add(preWarnGroup);
      this.timedLaserMeshes.set(laser.id, { activeGroup, preWarnGroup });
    }

    if (world.jumpPads.length > 0) {
      const jpGeos: THREE.BufferGeometry[] = [];
      for (const jp of world.jumpPads) {
        jpGeos.push(createWorldUVBox(jp.posX, jp.posY, jp.posZ, jp.sizeX, 0.18, jp.sizeZ, 2, 2));
      }
      this.mergeAndAdd(jpGeos, Materials.jumpPadCyan);
    }

    if (world.grappleAnchors.length > 0) {
      const anchorGeo = mergeGeometryParts([
        { geo: new THREE.TorusGeometry(0.75, 0.14, 8, 24) },
        { geo: new THREE.OctahedronGeometry(0.32, 0) }
      ]);
      this.disposableGeos.push(anchorGeo);
      this.grappleInst = new THREE.InstancedMesh(anchorGeo, Materials.grappleYellow, world.grappleAnchors.length);
      this.grappleInst.frustumCulled = false;
      for (let i = 0; i < world.grappleAnchors.length; i++) {
        const a = world.grappleAnchors[i];
        this.grappleCoords.push({ x: a.posX, y: a.posY, z: a.posZ });
        this.scratchDummy.position.set(a.posX, a.posY, a.posZ);
        this.scratchDummy.rotation.set(0, 0, 0);
        this.scratchDummy.scale.set(1, 1, 1);
        this.scratchDummy.updateMatrix();
        this.grappleInst.setMatrixAt(i, this.scratchDummy.matrix);
      }
      this.grappleInst.instanceMatrix.needsUpdate = true;
      this.levelGroup.add(this.grappleInst);
    }

    // Grapple tether beam (reused without allocation)
    const tetherGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.0, 6);
    tetherGeo.translate(0, 0.5, 0);
    tetherGeo.rotateX(Math.PI * 0.5);
    this.grappleTether = new THREE.Mesh(tetherGeo, Materials.grappleYellow);
    this.grappleTether.visible = false;
    this.levelGroup.add(this.grappleTether);

    // Respawn Checkpoints (merged arch frame + translucent scan beam; flips yellow -> cyan when locked!)
    for (const gate of world.checkpoints) {
      const spanX = gate.sizeX >= gate.sizeZ;
      const halfSpan = (spanX ? gate.sizeX : gate.sizeZ) * 0.48;
      const archH = Math.min(4.2, gate.sizeY * 0.75);
      const baseY = gate.posY - gate.sizeY * 0.5;

      const frameGeo = mergeGeometryParts([
        { geo: new THREE.BoxGeometry(0.32, archH, 0.32), x: gate.posX - (spanX ? halfSpan : 0), y: baseY + archH * 0.5, z: gate.posZ - (spanX ? 0 : halfSpan) },
        { geo: new THREE.BoxGeometry(0.32, archH, 0.32), x: gate.posX + (spanX ? halfSpan : 0), y: baseY + archH * 0.5, z: gate.posZ + (spanX ? 0 : halfSpan) },
        { geo: new THREE.BoxGeometry(spanX ? halfSpan * 2 + 0.32 : 0.32, 0.28, spanX ? 0.32 : halfSpan * 2 + 0.32), x: gate.posX, y: baseY + archH, z: gate.posZ },
        { geo: new THREE.BoxGeometry(spanX ? halfSpan * 1.9 : 1.2, 0.06, spanX ? 1.2 : halfSpan * 1.9), x: gate.posX, y: baseY + 0.04, z: gate.posZ }
      ]);
      this.disposableGeos.push(frameGeo);
      const frameMesh = new THREE.Mesh(frameGeo, Materials.grappleYellow);

      const beam = new THREE.Mesh(unitBox, Materials.checkpointYellow);
      beam.scale.set(spanX ? halfSpan * 1.9 : 0.08, archH - 0.15, spanX ? 0.08 : halfSpan * 1.9);
      beam.position.set(gate.posX, baseY + archH * 0.5, gate.posZ);

      this.levelGroup.add(frameMesh, beam);
      this.checkpointVisuals.set(gate.id, {
        frame: [frameMesh],
        beam,
        wasReached: gate.isReached
      });
    }

    // Extraction Goal Portal (Offline Crimson Seal while Boss lives -> Ignites into Full Cyan Vortex + Sky Beacon on Boss Kill!)
    const isClear = world.enemies.isArenaClear();
    this.portalWasUnlocked = isClear;

    const goalGeo = new THREE.TorusGeometry(world.goal.radius, 0.28, 12, 32);
    this.goalMesh = new THREE.Mesh(goalGeo, isClear ? Materials.goalRing : Materials.goalLockedRing);
    this.goalMesh.position.set(world.goal.posX, world.goal.posY, world.goal.posZ);
    this.levelGroup.add(this.goalMesh);

    const innerRingGeo = new THREE.TorusGeometry(world.goal.radius * 0.72, 0.14, 10, 28);
    this.portalInnerRing = new THREE.Mesh(innerRingGeo, Materials.grappleYellow);
    this.portalInnerRing.position.copy(this.goalMesh.position);
    this.portalInnerRing.visible = isClear;
    this.levelGroup.add(this.portalInnerRing);

    const coreGeo = new THREE.CircleGeometry(world.goal.radius * 0.92, 28);
    this.portalCoreMesh = new THREE.Mesh(coreGeo, Materials.portalVortexMat);
    this.portalCoreMesh.position.copy(this.goalMesh.position);
    this.portalCoreMesh.visible = isClear;
    this.levelGroup.add(this.portalCoreMesh);

    const beaconGeo = new THREE.CylinderGeometry(1.1, 2.2, 42, 16, 1, true);
    this.portalBeaconBeam = new THREE.Mesh(beaconGeo, Materials.portalBeaconMat);
    this.portalBeaconBeam.position.set(world.goal.posX, world.goal.posY + 21, world.goal.posZ);
    this.portalBeaconBeam.visible = isClear;
    this.levelGroup.add(this.portalBeaconBeam);

    const lockGeo = new THREE.CircleGeometry(world.goal.radius * 0.94, 12);
    this.portalLockBarrier = new THREE.Mesh(lockGeo, Materials.portalLockBarrierMat);
    this.portalLockBarrier.position.copy(this.goalMesh.position);
    this.portalLockBarrier.visible = !isClear;
    this.levelGroup.add(this.portalLockBarrier);

    // 4. Build Per-Level Distinct Architectural Environment, Props & Volumetric Shafts
    this.lastBuiltWorld = world;
    this.buildLevelEnvironment(world, theme);
    this.buildDecorProps(world);
    this.levelGroup.add(this.glbPropGroup);
    this.populateGlbProps(world);
    this.buildWindTunnels(world);
    this.buildHealthPickups(world);
    this.buildAmmoPickups(world);
    this.buildGhostRunners();
    this.buildVolumetricLightShafts(theme.holoColor, world.levelId);
    this.buildCatenaryCables(world);
    this.buildRainSystem(world.levelId);
    this.buildSteamSystem(world);

    // 5. Build Enemy Rigs & Pooled Projectiles/Sparks
    this.enemyRenderer.build(world);
  }

  private distPointToSegment2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-4) return Math.hypot(px - ax, pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
    return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
  }

  private overlapsPlayArea(world: World, x: number, z: number, halfW: number, halfD: number, pad: number): boolean {
    for (let c = 0; c < world.grid.count; c++) {
      const col = world.grid.getCollider(c);
      if (col.id === 'kill_void') continue;
      if (x + halfW + pad > col.minX && x - halfW - pad < col.maxX &&
          z + halfD + pad > col.minZ && z - halfD - pad < col.maxZ) {
        return true;
      }
    }
    const rad = Math.max(halfW, halfD) + pad;
    // Keep air-gaps, grapple lanes & sightline corridors between consecutive sectors completely unobstructed!
    for (let s = 0; s < world.sectorSpawns.length - 1; s++) {
      const a = world.sectorSpawns[s];
      const b = world.sectorSpawns[s + 1];
      if (this.distPointToSegment2D(x, z, a.posX, a.posZ, b.posX, b.posZ) < rad + 10.0) {
        return true;
      }
    }
    if (world.sectorSpawns.length > 0) {
      const last = world.sectorSpawns[world.sectorSpawns.length - 1];
      if (this.distPointToSegment2D(x, z, last.posX, last.posZ, world.goal.posX, world.goal.posZ) < rad + 10.0) {
        return true;
      }
    }
    for (let g = 0; g < world.grappleAnchors.length; g++) {
      const ga = world.grappleAnchors[g];
      if (Math.hypot(x - ga.posX, z - ga.posZ) < rad + 12.0) return true;
    }
    for (let w = 0; w < world.windTunnels.length; w++) {
      const wt = world.windTunnels[w];
      if (Math.hypot(x - wt.posX, z - wt.posZ) < rad + 10.0) return true;
    }
    return false;
  }

  private buildLevelEnvironment(world: World, theme: LevelMaterialTheme): void {
    const themeId = Materials.mapVisualThemeId(world.levelId);
    if (themeId === 'L2') {
      this.buildL2DomeReactorEnvironment(world, theme);
    } else if (themeId === 'L3') {
      this.buildL3NeonStreetEnvironment(world, theme);
    } else if (themeId === 'L4') {
      this.buildL4SolarCanyonEnvironment(world, theme);
    } else if (themeId === 'L5') {
      this.buildL5CybervoidShrineEnvironment(world, theme);
    } else {
      this.buildL1SlumsEnvironment(world, theme);
    }
  }

  /**
   * L1 — EMERALD UNDER-SLUMS BACK-ALLEY:
   * Tight slum hab-blocks right beside the alleyway, overhead tin awnings & thick green coolant pipes, fire drums, and OPEN / PARTS shopfronts.
   */
  private buildL1SlumsEnvironment(world: World, theme: LevelMaterialTheme): void {
    let seed = 10190137;
    const rand = () => {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      return ((seed >>> 0) % 10000) / 10000;
    };

    const blocks: { x: number; y: number; z: number; w: number; h: number; d: number; ry: number }[] = [];
    for (let i = 0; i < 94; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const tier = i % 3;
      const x = side * (13.5 + tier * 14 + rand() * 8) - 2;
      const z = 14 - (i / 94) * 305 + (rand() - 0.5) * 12;
      const w = 10 + rand() * 8;
      const d = 10 + rand() * 8;
      const h = 24 + rand() * 30;
      if (!this.overlapsPlayArea(world, x, z, w * 0.5, d * 0.5, 3.2)) {
        blocks.push({ x, y: -12 + h * 0.5, z, w, h, d, ry: (i % 4) * Math.PI * 0.5 });
      }
    }

    const dummy = new THREE.Object3D();
    if (blocks.length > 0) {
      const habInst = new THREE.InstancedMesh(this.slumBlockGeo, theme.skyscraper, blocks.length);
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.rotation.set(0, b.ry, 0);
        dummy.updateMatrix();
        habInst.setMatrixAt(i, dummy.matrix);
      }
      habInst.instanceMatrix.needsUpdate = true;
      habInst.castShadow = true;
      habInst.receiveShadow = true;
      habInst.frustumCulled = false;
      this.levelGroup.add(habInst);
    }

    // Tight corrugated tin alley awnings & strut overhangs flanking both sides of L1 walkways
    const awningGeo = mergeGeometryParts([
      { geo: new THREE.BoxGeometry(4.2, 0.22, 10.5), x: 0, y: 0, z: 0, rz: -0.24 },
      { geo: new THREE.BoxGeometry(0.28, 3.2, 0.28), x: 1.6, y: -1.6, z: -4.2 },
      { geo: new THREE.BoxGeometry(0.28, 3.2, 0.28), x: 1.6, y: -1.6, z: 4.2 }
    ]);
    this.disposableGeos.push(awningGeo);
    const awningSpots = [
      { x: -6.8, y: 4.8, z: -10, ry: 0 },
      { x: 6.8, y: 4.9, z: -26, ry: Math.PI },
      { x: -6.9, y: 5.2, z: -44, ry: 0 },
      { x: 34.0, y: 5.8, z: -64, ry: 0 },
      { x: 48.0, y: 6.2, z: -88, ry: Math.PI },
      { x: -16.8, y: 12.2, z: -128, ry: 0 },
      { x: -34.2, y: 12.8, z: -183, ry: 0 }
    ];
    const awnInst = new THREE.InstancedMesh(awningGeo, Materials.slumGreenPipeMat, awningSpots.length);
    for (let i = 0; i < awningSpots.length; i++) {
      const a = awningSpots[i];
      dummy.position.set(a.x, a.y, a.z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, a.ry, 0);
      dummy.updateMatrix();
      awnInst.setMatrixAt(i, dummy.matrix);
    }
    awnInst.instanceMatrix.needsUpdate = true;
    awnInst.castShadow = true;
    awnInst.receiveShadow = true;
    awnInst.frustumCulled = false;
    this.levelGroup.add(awnInst);

    // Thick green-painted overhead industrial coolant pipe bridges spanning directly above the alley view
    const pipeGeo = mergeGeometryParts([
      { geo: new THREE.CylinderGeometry(0.62, 0.62, 34, 12), rz: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.86, 0.86, 0.9, 12), x: -8, rz: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.86, 0.86, 0.9, 12), x: 8, rz: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.45, 0.45, 16, 10), x: -14, y: -8 },
      { geo: new THREE.CylinderGeometry(0.45, 0.45, 16, 10), x: 14, y: -8 }
    ]);
    this.disposableGeos.push(pipeGeo);
    const pipeZ = [-14, -36, -60, -92, -134, -188, -252];
    const pipeX = [0, 0, 41, 41, -10, -42, -42];
    const pipeY = [9.5, 10.5, 12.0, 13.0, 17.5, 18.0, 24.5];
    const pipeInst = new THREE.InstancedMesh(pipeGeo, Materials.slumGreenPipeMat, pipeZ.length);
    for (let i = 0; i < pipeZ.length; i++) {
      dummy.position.set(pipeX[i], pipeY[i], pipeZ[i]);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pipeInst.setMatrixAt(i, dummy.matrix);
    }
    pipeInst.instanceMatrix.needsUpdate = true;
    pipeInst.castShadow = true;
    pipeInst.receiveShadow = true;
    pipeInst.frustumCulled = false;
    this.levelGroup.add(pipeInst);

    // Flaming Trash Drums + Glowing OPEN & PARTS Neon Alley Signs clearly visible right at track level
    const flameGeos: THREE.BufferGeometry[] = [];
    const drumGeos: THREE.BufferGeometry[] = [];
    const openGeos: THREE.BufferGeometry[] = [];
    const partsGeos: THREE.BufferGeometry[] = [];
    const fireSpots = [
      { x: -4.2, y: 0.0, z: -11 }, { x: 4.1, y: 0.6, z: -43 },
      { x: 46.5, y: 1.2, z: -86 }, { x: -36.5, y: 8.0, z: -183 },
      { x: -48.2, y: 15.0, z: -255 }
    ];
    for (const fs of fireSpots) {
      const dg = new THREE.CylinderGeometry(0.42, 0.44, 1.15, 12);
      dg.translate(fs.x, fs.y + 0.58, fs.z);
      drumGeos.push(dg);
      const fg = new THREE.ConeGeometry(0.36, 0.85, 8);
      fg.translate(fs.x, fs.y + 1.48, fs.z);
      flameGeos.push(fg);
    }
    this.mergeAndAdd(drumGeos, Materials.darkMetalPipe);
    this.mergeAndAdd(flameGeos, Materials.barrelFlameMat, false, false, false);

    const openSpots = [
      { x: -6.8, y: 4.5, z: -14, ry: Math.PI * 0.25 },
      { x: -34.0, y: 12.2, z: -180, ry: -Math.PI * 0.22 }
    ];
    for (const s of openSpots) {
      const g = new THREE.PlaneGeometry(5.6, 2.8);
      g.rotateY(s.ry);
      g.translate(s.x, s.y, s.z);
      openGeos.push(g);
    }
    this.mergeAndAdd(openGeos, Materials.openNeonSign, false, false, false);

    const partsSpots = [
      { x: 7.0, y: 5.2, z: -22, ry: -Math.PI * 0.24 },
      { x: -49.5, y: 19.5, z: -220, ry: Math.PI * 0.2 }
    ];
    for (const s of partsSpots) {
      const g = new THREE.PlaneGeometry(2.6, 5.2);
      g.rotateY(s.ry);
      g.translate(s.x, s.y, s.z);
      partsGeos.push(g);
    }
    this.mergeAndAdd(partsGeos, Materials.partsNeonSign, false, false, false);
  }

  /**
   * L2 — ENCLOSED DOME ZONE REACTOR SERVICE VAULT:
   * Continuous vaulted ceiling shell overhead + glowing ceiling light tubes + tight bulkhead bays & giant turbine vents.
   */
  private buildL2DomeReactorEnvironment(world: World, theme: LevelMaterialTheme): void {
    const dummy = new THREE.Object3D();

    // 1. Continuous Enclosing Dome Vault Roof Plates + Structural Trusses + Recessed Light Strips (truly indoor!)
    const vaultBayGeo = mergeGeometryParts([
      { geo: new THREE.BoxGeometry(58, 1.4, 24), x: 0, y: 10.5, z: 0 },
      { geo: new THREE.BoxGeometry(16, 1.2, 24), x: -25, y: 6.2, z: 0, rz: 0.48 },
      { geo: new THREE.BoxGeometry(16, 1.2, 24), x: 25, y: 6.2, z: 0, rz: -0.48 },
      { geo: new THREE.CylinderGeometry(0.65, 0.65, 24, 10), x: -16, y: 7.4, z: 0, rx: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(0.65, 0.65, 24, 10), x: 16, y: 7.4, z: 0, rx: Math.PI * 0.5 }
    ]);
    const stripGeo = new THREE.BoxGeometry(10.0, 0.35, 1.6);
    this.disposableGeos.push(vaultBayGeo, stripGeo);

    const roofZones: { x: number; y: number; z: number }[] = [];
    for (let z = 0; z >= -48; z -= 24) roofZones.push({ x: 0, y: 12.0, z });
    for (let z = -52; z >= -114; z -= 24) roofZones.push({ x: -28, y: 15.5, z });
    for (let z = -118; z >= -190; z -= 24) roofZones.push({ x: 16, y: 20.5, z });

    const roofInst = new THREE.InstancedMesh(vaultBayGeo, Materials.domeCeilingSteel, roofZones.length);
    const stripInst = new THREE.InstancedMesh(stripGeo, Materials.domeLightStripMat, roofZones.length);
    for (let i = 0; i < roofZones.length; i++) {
      const rz = roofZones[i];
      dummy.position.set(rz.x, rz.y, rz.z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      roofInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(rz.x, rz.y + 9.4, rz.z);
      dummy.updateMatrix();
      stripInst.setMatrixAt(i, dummy.matrix);
    }
    roofInst.instanceMatrix.needsUpdate = true;
    roofInst.castShadow = true;
    roofInst.receiveShadow = true;
    roofInst.frustumCulled = false;
    stripInst.instanceMatrix.needsUpdate = true;
    stripInst.frustumCulled = false;
    this.levelGroup.add(roofInst, stripInst);

    const trussAnchors = [
      { x: 0, y: 11.5, z: -12, ry: 0 },
      { x: -14, y: 12.5, z: -36, ry: 0.45 },
      { x: -28, y: 15.5, z: -64, ry: 0 },
      { x: -28, y: 16.0, z: -96, ry: 0 },
      { x: -4, y: 19.5, z: -110, ry: -0.45 },
      { x: 16, y: 20.5, z: -138, ry: 0 },
      { x: 16, y: 21.0, z: -172, ry: 0 }
    ];
    const trussInst = new THREE.InstancedMesh(this.domeTrussGeo, Materials.domeCeilingSteel, trussAnchors.length);
    for (let i = 0; i < trussAnchors.length; i++) {
      const a = trussAnchors[i];
      dummy.position.set(a.x, a.y, a.z);
      dummy.scale.set(52, 22, 12);
      dummy.rotation.set(0, a.ry, 0);
      dummy.updateMatrix();
      trussInst.setMatrixAt(i, dummy.matrix);
    }
    trussInst.instanceMatrix.needsUpdate = true;
    trussInst.castShadow = true;
    trussInst.frustumCulled = false;
    this.levelGroup.add(trussInst);

    // 2. Massive Enclosing Reactor Bulkhead Wall Bays flanking directly outside track
    const bulkheadGeo = mergeGeometryParts([
      { geo: createWorldScaledTowerBox(0, 0, 0, 10, 44, 16, 2.0, 5.0) },
      { geo: new THREE.CylinderGeometry(1.1, 1.1, 16, 12), x: -5.4, y: 12, z: 0, rx: Math.PI * 0.5 },
      { geo: new THREE.CylinderGeometry(1.1, 1.1, 16, 12), x: 5.4, y: 12, z: 0, rx: Math.PI * 0.5 }
    ]);
    this.disposableGeos.push(bulkheadGeo);
    const bulkCoords: { x: number; y: number; z: number }[] = [];
    for (let z = 12; z >= -205; z -= 22) {
      const cx = z > -42 ? 0 : z > -112 ? -28 : 16;
      for (const side of [-1, 1]) {
        const bx = cx + side * 18;
        if (!this.overlapsPlayArea(world, bx, z, 5.5, 8.5, 2.5)) {
          bulkCoords.push({ x: bx, y: 8, z });
        }
      }
    }
    if (bulkCoords.length > 0) {
      const bulkInst = new THREE.InstancedMesh(bulkheadGeo, theme.wall, bulkCoords.length);
      for (let i = 0; i < bulkCoords.length; i++) {
        dummy.position.set(bulkCoords[i].x, bulkCoords[i].y, bulkCoords[i].z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        bulkInst.setMatrixAt(i, dummy.matrix);
      }
      bulkInst.instanceMatrix.needsUpdate = true;
      bulkInst.castShadow = true;
      bulkInst.receiveShadow = true;
      bulkInst.frustumCulled = false;
      this.levelGroup.add(bulkInst);
    }

    // 3. Giant Circular Dual Exhaust Turbines mounted up high
    const turbineGeo = mergeGeometryParts([
      { geo: new THREE.TorusGeometry(2.6, 0.32, 10, 24) },
      { geo: new THREE.CircleGeometry(2.4, 24) }
    ]);
    this.disposableGeos.push(turbineGeo);
    const fanCoords = [
      { x: -13.5, y: 12.5, z: -64, ry: Math.PI * 0.5 },
      { x: -13.5, y: 12.5, z: -78, ry: Math.PI * 0.5 },
      { x: 29.5, y: 17.5, z: -158, ry: -Math.PI * 0.5 },
      { x: 29.5, y: 17.5, z: -172, ry: -Math.PI * 0.5 }
    ];
    const fanInst = new THREE.InstancedMesh(turbineGeo, Materials.ventGrille, fanCoords.length);
    for (let i = 0; i < fanCoords.length; i++) {
      const f = fanCoords[i];
      dummy.position.set(f.x, f.y, f.z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, f.ry, 0);
      dummy.updateMatrix();
      fanInst.setMatrixAt(i, dummy.matrix);
    }
    fanInst.instanceMatrix.needsUpdate = true;
    fanInst.frustumCulled = false;
    this.levelGroup.add(fanInst);
  }

  /**
   * L3 — NEON BOULEVARD STREET CANYON:
   * Soaring glowing skyscraper canyon hugging the street track + 6 low pedestrian skybridges with QUARK signs overhead!
   */
  private buildL3NeonStreetEnvironment(world: World, theme: LevelMaterialTheme): void {
    let seed = 30390377;
    const rand = () => {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      return ((seed >>> 0) % 10000) / 10000;
    };

    const placements: { x: number; y: number; z: number; w: number; h: number; d: number; ry: number }[] = [];
    for (let i = 0; i < 96; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const ring = i % 3;
      const distOut = 17 + ring * 24 + rand() * 14;
      const x = (i > 76 ? (rand() - 0.5) * 160 : side * distOut + 10);
      const z = i > 76 ? -245 - rand() * 80 : 18 - (i / 76) * 260 + (rand() - 0.5) * 16;
      const w = 13 + rand() * 15;
      const d = 13 + rand() * 15;
      const h = 76 + rand() * 130;
      if (!this.overlapsPlayArea(world, x, z, w * 0.5, d * 0.5, 4.0)) {
        placements.push({ x, y: -55 + h * 0.5, z, w, h, d, ry: (i % 4) * Math.PI * 0.5 });
      }
    }

    const dummy = new THREE.Object3D();
    if (placements.length > 0) {
      const inst = new THREE.InstancedMesh(this.boulevardBlockGeo, theme.skyscraper, placements.length);
      for (let i = 0; i < placements.length; i++) {
        const t = placements[i];
        dummy.position.set(t.x, t.y, t.z);
        dummy.scale.set(t.w, t.h, t.d);
        dummy.rotation.set(0, t.ry, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      this.levelGroup.add(inst);
    }

    // Overhead Multi-Level Cyberpunk Skybridges + QUARK Boulevard Neon Fascias right in player forward view!
    const skybridgeGeo = mergeGeometryParts([
      { geo: new THREE.BoxGeometry(52, 3.2, 5.2) },
      { geo: new THREE.BoxGeometry(52, 1.3, 0.4), y: 2.1, z: -2.4 },
      { geo: new THREE.BoxGeometry(52, 1.3, 0.4), y: 2.1, z: 2.4 }
    ]);
    this.disposableGeos.push(skybridgeGeo);
    const bridges = [
      { x: 0, y: 10.5, z: -18 },
      { x: 0, y: 18.0, z: -48 },
      { x: 28, y: 24.0, z: -102 },
      { x: 28, y: 24.5, z: -132 },
      { x: 28, y: 25.0, z: -162 },
      { x: 28, y: 26.5, z: -186 }
    ];
    const brInst = new THREE.InstancedMesh(skybridgeGeo, theme.wall, bridges.length);
    for (let i = 0; i < bridges.length; i++) {
      dummy.position.set(bridges[i].x, bridges[i].y, bridges[i].z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      brInst.setMatrixAt(i, dummy.matrix);
    }
    brInst.instanceMatrix.needsUpdate = true;
    brInst.castShadow = true;
    brInst.receiveShadow = true;
    brInst.frustumCulled = false;
    this.levelGroup.add(brInst);

    const quarkGeos: THREE.BufferGeometry[] = [];
    for (const br of bridges) {
      const q = new THREE.PlaneGeometry(14.0, 4.6);
      q.translate(br.x, br.y + 0.3, br.z + 2.85);
      quarkGeos.push(q);
    }
    this.mergeAndAdd(quarkGeos, Materials.quarkSign, false, false, false);
  }

  /**
   * NEW L4 — SOLAR ASH CANYON (ZERO BUILDINGS!):
   * Stratified natural basalt cliffs, obsidian canyon spires, heavy mag-lev suspension pylons, cables & desert wind turbines.
   */
  private buildL4SolarCanyonEnvironment(world: World, theme: LevelMaterialTheme): void {
    let seed = 4049913;
    const rand = () => {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      return ((seed >>> 0) % 10000) / 10000;
    };

    const dummy = new THREE.Object3D();

    // 1. Stratified Volcanic Basalt Canyon Cliff Walls framing both outer gorge sides + horizon (NO buildings, zero path intrusion!)
    const cliffs: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }[] = [];
    for (let i = 0; i < 68; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const depthRow = i % 3;
      const cx = i > 54 ? (rand() - 0.5) * 200 : side * (36 + depthRow * 24 + rand() * 14);
      const cz = i > 54 ? -250 - rand() * 90 : 25 - (i / 54) * 265 + (rand() - 0.5) * 14;
      const sx = 24 + rand() * 22;
      const sz = 24 + rand() * 22;
      const sy = 55 + depthRow * 32 + rand() * 48;
      // Actual basalt base radius is 0.62 * scale: use 0.68 to ensure zero cliff overhang clips platforms/gaps
      if (!this.overlapsPlayArea(world, cx, cz, sx * 0.68, sz * 0.68, 6.0)) {
        cliffs.push({ x: cx, y: -28 + sy * 0.45, z: cz, sx, sy, sz, ry: rand() * Math.PI * 2 });
      }
    }
    if (cliffs.length > 0) {
      const cliffInst = new THREE.InstancedMesh(this.basaltCliffGeo, theme.skyscraper, cliffs.length);
      for (let i = 0; i < cliffs.length; i++) {
        const c = cliffs[i];
        dummy.position.set(c.x, c.y, c.z);
        dummy.scale.set(c.sx, c.sy, c.sz);
        dummy.rotation.set(0, c.ry, 0);
        dummy.updateMatrix();
        cliffInst.setMatrixAt(i, dummy.matrix);
      }
      cliffInst.instanceMatrix.needsUpdate = true;
      cliffInst.castShadow = true;
      cliffInst.receiveShadow = true;
      cliffInst.frustumCulled = false;
      this.levelGroup.add(cliffInst);
    }

    // 2. Jagged Natural Obsidian Spires thrusting out of the outer lower ash gorge
    const spires: { x: number; y: number; z: number; s: number; h: number; ry: number }[] = [];
    for (let i = 0; i < 36; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const x = side * (28 + rand() * 32) + (rand() - 0.5) * 10;
      const z = 12 - (i / 36) * 255 + (rand() - 0.5) * 12;
      const s = 10 + rand() * 12;
      const h = 38 + rand() * 46;
      if (!this.overlapsPlayArea(world, x, z, s * 0.62, s * 0.62, 5.5)) {
        spires.push({ x, y: -16 + h * 0.35, z, s, h, ry: rand() * Math.PI * 2 });
      }
    }
    if (spires.length > 0) {
      const spireInst = new THREE.InstancedMesh(this.basaltSpireGeo, Materials.canyonBasaltMat, spires.length);
      for (let i = 0; i < spires.length; i++) {
        const sp = spires[i];
        dummy.position.set(sp.x, sp.y, sp.z);
        dummy.scale.set(sp.s, sp.h, sp.s);
        dummy.rotation.set(0, sp.ry, 0);
        dummy.updateMatrix();
        spireInst.setMatrixAt(i, dummy.matrix);
      }
      spireInst.instanceMatrix.needsUpdate = true;
      spireInst.castShadow = true;
      spireInst.receiveShadow = true;
      spireInst.frustumCulled = false;
      this.levelGroup.add(spireInst);
    }

    // 3. Monumental Industrial Mag-Lev Suspension Pylons + Tension Cables spanning the viaducts
    const pylons = [
      { x: 0, y: 0.0, z: -12, ry: 0 },
      { x: 0, y: 3.0, z: -58, ry: 0 },
      { x: -26, y: 7.0, z: -96, ry: 0 },
      { x: 18, y: 12.0, z: -146, ry: 0 },
      { x: 18, y: 15.0, z: -196, ry: 0 }
    ];
    const pylonInst = new THREE.InstancedMesh(this.suspensionPylonGeo, Materials.canyonSuspensionSteelMat, pylons.length);
    for (let i = 0; i < pylons.length; i++) {
      const p = pylons[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, p.ry, 0);
      dummy.updateMatrix();
      pylonInst.setMatrixAt(i, dummy.matrix);
    }
    pylonInst.instanceMatrix.needsUpdate = true;
    pylonInst.castShadow = true;
    pylonInst.receiveShadow = true;
    pylonInst.frustumCulled = false;
    this.levelGroup.add(pylonInst);

    // 4. Giant Spinning Canyon Wind-Turbine Relays along upper chasm ridges
    const mastGeo = new THREE.CylinderGeometry(0.42, 0.72, 24, 10);
    this.disposableGeos.push(mastGeo);
    const turbineSpots = [
      { x: -20, y: 12, z: -32, ry: 0.35 },
      { x: 20, y: 14, z: -64, ry: -0.35 },
      { x: -46, y: 18, z: -102, ry: 0.45 },
      { x: 38, y: 24, z: -162, ry: -0.4 }
    ];
    const mastInst = new THREE.InstancedMesh(mastGeo, Materials.canyonSuspensionSteelMat, turbineSpots.length);
    this.turbineRotorInst = new THREE.InstancedMesh(this.turbineRotorGeo, Materials.enforcerDarkArmor, turbineSpots.length);
    for (let i = 0; i < turbineSpots.length; i++) {
      const tp = turbineSpots[i];
      dummy.position.set(tp.x, tp.y - 12, tp.z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, tp.ry, 0);
      dummy.updateMatrix();
      mastInst.setMatrixAt(i, dummy.matrix);

      this.turbineRotorCoords.push(tp);
      dummy.position.set(tp.x, tp.y, tp.z);
      dummy.rotation.set(0, tp.ry, 0);
      dummy.updateMatrix();
      this.turbineRotorInst.setMatrixAt(i, dummy.matrix);
    }
    mastInst.instanceMatrix.needsUpdate = true;
    mastInst.castShadow = true;
    mastInst.frustumCulled = false;
    this.turbineRotorInst.instanceMatrix.needsUpdate = true;
    this.turbineRotorInst.castShadow = true;
    this.turbineRotorInst.frustumCulled = false;
    this.levelGroup.add(mastInst, this.turbineRotorInst);
  }

  /**
   * L5 — CYBERVOID CRIMSON SUNSET SHRINE (Boss Arena):
   * Zero urban skyscrapers! Monumental curved Cyber-Torii gates with hanging golden orbs & distant Pagodas.
   */
  private buildL5CybervoidShrineEnvironment(world: World, _theme: LevelMaterialTheme): void {
    const dummy = new THREE.Object3D();

    // 1. Row of Monumental Torii Shrine Gates along L4 Bridge + Framing Hel's Crucible Perimeter
    const toriiPlacements = [
      { x: 0, y: 0.0, z: -11.5, w: 19.0, h: 12.5, d: 2.4, ry: 0 },
      { x: 0, y: 2.0, z: -42.5, w: 19.0, h: 12.5, d: 2.4, ry: 0 },
      { x: 0, y: 6.0, z: -87.0, w: 20.0, h: 13.0, d: 2.6, ry: 0 },
      { x: 0, y: 10.0, z: -127.0, w: 22.0, h: 14.0, d: 2.8, ry: 0 },
      { x: 0, y: 10.0, z: -146.0, w: 30.0, h: 17.5, d: 3.4, ry: 0 },
      { x: 0, y: 10.0, z: -183.5, w: 30.0, h: 18.0, d: 3.4, ry: 0 },
      { x: -22.0, y: 10.0, z: -164.0, w: 28.0, h: 16.5, d: 3.2, ry: Math.PI * 0.5 },
      { x: 22.0, y: 10.0, z: -164.0, w: 28.0, h: 16.5, d: 3.2, ry: Math.PI * 0.5 }
    ];

    const toriiInst = new THREE.InstancedMesh(this.toriiGateGeo, Materials.toriiShrineIronMat, toriiPlacements.length);
    const orbGeo = new THREE.SphereGeometry(1.0, 16, 12);
    this.disposableGeos.push(orbGeo);
    const orbInst = new THREE.InstancedMesh(orbGeo, Materials.shrineGoldOrbMat, toriiPlacements.length);

    for (let i = 0; i < toriiPlacements.length; i++) {
      const tp = toriiPlacements[i];
      dummy.position.set(tp.x, tp.y, tp.z);
      dummy.scale.set(tp.w, tp.h, tp.d);
      dummy.rotation.set(0, tp.ry, 0);
      dummy.updateMatrix();
      toriiInst.setMatrixAt(i, dummy.matrix);

      // Suspended glowing golden shrine orb right under the Kasagi lintel (y = 0.67 * h)
      dummy.position.set(tp.x, tp.y + tp.h * 0.67, tp.z);
      const rOrb = tp.h * 0.088;
      dummy.scale.set(rOrb, rOrb, rOrb * 0.55);
      dummy.rotation.set(0, tp.ry, 0);
      dummy.updateMatrix();
      orbInst.setMatrixAt(i, dummy.matrix);
    }
    toriiInst.instanceMatrix.needsUpdate = true;
    toriiInst.castShadow = true;
    toriiInst.receiveShadow = true;
    toriiInst.frustumCulled = false;
    orbInst.instanceMatrix.needsUpdate = true;
    orbInst.frustumCulled = false;
    this.levelGroup.add(toriiInst);
    this.levelGroup.add(orbInst);

    // 2. Distant Terraced Cyber-Pagoda Sanctuaries rising silently from the Crimson Horizon Mist
    const pagodas: { x: number; y: number; z: number; s: number; h: number }[] = [];
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const z = -22 - (i / 24) * 260;
      const x = side * (44 + (i % 3) * 26);
      if (!this.overlapsPlayArea(world, x, z, 16, 16, 8.0)) {
        pagodas.push({ x, y: -10 + (i % 4) * 3, z, s: 22 + (i % 3) * 9, h: 46 + (i % 4) * 14 });
      }
    }
    if (pagodas.length > 0) {
      const pagInst = new THREE.InstancedMesh(this.cyberPagodaGeo, Materials.toriiShrineIronMat, pagodas.length);
      for (let i = 0; i < pagodas.length; i++) {
        const pg = pagodas[i];
        dummy.position.set(pg.x, pg.y + pg.h * 0.35, pg.z);
        dummy.scale.set(pg.s, pg.h, pg.s);
        dummy.rotation.set(0, (i % 4) * Math.PI * 0.25, 0);
        dummy.updateMatrix();
        pagInst.setMatrixAt(i, dummy.matrix);
      }
      pagInst.instanceMatrix.needsUpdate = true;
      pagInst.castShadow = true;
      pagInst.receiveShadow = true;
      pagInst.frustumCulled = false;
      this.levelGroup.add(pagInst);
    }

    // 3. Radiant Solar Sanctuary Horizon Disc centered behind Hel's Crucible Portal (Reference Image 4)
    const sunGeo = new THREE.CircleGeometry(28, 32);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xffb86b, transparent: true, opacity: 0.72 });
    this.disposableGeos.push(sunGeo);
    this.disposableMats.push(sunMat);
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunMesh.position.set(0, 26, -260);
    this.levelGroup.add(sunMesh);
  }

  private buildDecorProps(world: World): void {
    // 1. Billboards & Neon Signs (batched per material kind)
    const bbEnhance: THREE.BufferGeometry[] = [];
    const bbBbq: THREE.BufferGeometry[] = [];
    const bbLiquor: THREE.BufferGeometry[] = [];
    const bbKanjiCyan: THREE.BufferGeometry[] = [];
    const bbKanjiOrange: THREE.BufferGeometry[] = [];
    for (const bb of world.decorBillboards) {
      const g = new THREE.PlaneGeometry(bb.w, bb.h);
      g.rotateY(bb.rotY);
      g.translate(bb.x, bb.y, bb.z);
      if (bb.kind === 'bbq') bbBbq.push(g);
      else if (bb.kind === 'liquor') bbLiquor.push(g);
      else if (bb.kind === 'kanjiCyan') bbKanjiCyan.push(g);
      else if (bb.kind === 'kanjiOrange') bbKanjiOrange.push(g);
      else bbEnhance.push(g);
    }
    this.mergeAndAdd(bbEnhance, Materials.enhanceBillboard, false, false, false);
    this.mergeAndAdd(bbBbq, Materials.bbqSign, false, false, false);
    this.mergeAndAdd(bbLiquor, Materials.cheapLiquor, false, false, false);
    this.mergeAndAdd(bbKanjiCyan, Materials.kanjiSign1, false, false, false);
    this.mergeAndAdd(bbKanjiOrange, Materials.kanjiSign2, false, false, false);

    // 2. Wet Puddle Neon Reflections (batched to max 2 draw calls!)
    const redPuddles: THREE.BufferGeometry[] = [];
    const cyanPuddles: THREE.BufferGeometry[] = [];
    for (const pg of world.decorPuddleGlows) {
      const g = new THREE.PlaneGeometry(pg.w, pg.d);
      g.rotateX(-Math.PI * 0.5);
      g.translate(pg.x, pg.y + 0.015, pg.z);
      if (pg.color === 'red') redPuddles.push(g);
      else cyanPuddles.push(g);
    }
    this.mergeAndAdd(redPuddles, Materials.puddleGlowRed, false, false, false);
    this.mergeAndAdd(cyanPuddles, Materials.puddleGlowCyan, false, false, false);

    // 3. Industrial Exhaust Fan Vents (1 InstancedMesh draw call!)
    if (world.decorVents.length > 0) {
      const ventGeo = new THREE.CircleGeometry(1.1, 20);
      this.disposableGeos.push(ventGeo);
      this.ventInst = new THREE.InstancedMesh(ventGeo, Materials.ventGrille, world.decorVents.length);
      this.ventInst.frustumCulled = false;
      for (let i = 0; i < world.decorVents.length; i++) {
        const v = world.decorVents[i];
        const ry = v.rotY ?? 0;
        this.ventCoords.push({ x: v.x, y: v.y, z: v.z, rotY: ry });
        this.scratchDummy.position.set(v.x, v.y, v.z);
        this.scratchDummy.rotation.set(0, ry, 0);
        this.scratchDummy.scale.set(1, 1, 1);
        this.scratchDummy.updateMatrix();
        this.ventInst.setMatrixAt(i, this.scratchDummy.matrix);
      }
      this.ventInst.instanceMatrix.needsUpdate = true;
      this.levelGroup.add(this.ventInst);
    }

    // 4. Merged Industrial Barrels
    if (world.decorBarrels.length > 0) {
      const barrelGeos: THREE.BufferGeometry[] = [];
      for (const b of world.decorBarrels) {
        const g = new THREE.CylinderGeometry(0.38, 0.38, 1.1, 10);
        g.translate(b.x, b.y + 0.55, b.z);
        barrelGeos.push(g);
      }
      this.mergeAndAdd(barrelGeos, Materials.darkMetalPipe);
    }
  }

  private populateGlbProps(world: World): void {
    for (let i = this.glbPropGroup.children.length - 1; i >= 0; i--) {
      this.glbPropGroup.remove(this.glbPropGroup.children[i]);
    }
    const pack = AssetPipeline.getPack();
    const lid = Materials.mapVisualThemeId(world.levelId);
    const prop: LoadedGlbProp =
      lid === 'L2'
        ? pack.models.cyberGenerator
        : lid === 'L4'
          ? pack.models.canyonMonolith
          : lid === 'L5'
            ? pack.models.shrineLantern
            : pack.models.industrialCrate;

    const placements: { x: number; y: number; z: number; ry: number; s: number }[] = [];
    for (let sIdx = 0; sIdx < world.sectorSpawns.length; sIdx++) {
      const sp = world.sectorSpawns[sIdx];
      const offsets =
        lid === 'L5'
          ? [
              { dx: -4.2, dz: -8.0, ry: Math.PI * 0.5, scale: 1.05 },
              { dx: 4.2, dz: -8.0, ry: -Math.PI * 0.5, scale: 1.05 }
            ]
          : lid === 'L4'
            ? [
                { dx: -12.5, dz: -12.0, ry: 0.4 + sIdx, scale: 1.45 },
                { dx: 12.5, dz: -16.0, ry: -0.7 - sIdx, scale: 1.35 }
              ]
            : [
                { dx: -3.8, dz: -5.5, ry: 0.35 * sIdx, scale: 1.0 },
                { dx: 3.8, dz: -7.5, ry: -0.45 * sIdx, scale: 1.0 }
              ];

      for (const off of offsets) {
        const px = sp.posX + off.dx;
        const pz = sp.posZ + off.dz;
        const gy = sampleFloorHeightBelow(world.grid, px, sp.posY + 0.5, pz, 4.0);
        if (gy > sp.posY - 1.5 && gy <= sp.posY + 0.5) {
          placements.push({ x: px, y: gy, z: pz, ry: off.ry, s: off.scale });
        }
      }
    }

    if (placements.length === 0) return;
    const primaryMat =
      lid === 'L2'
        ? Materials.domeCeilingSteel
        : lid === 'L4'
          ? Materials.canyonBasaltMat
          : lid === 'L5'
            ? Materials.toriiShrineIronMat
            : Materials.steelDark;
    const accentMat =
      lid === 'L5'
        ? Materials.bossMoltenHeart
        : lid === 'L2'
          ? Materials.jumpPadCyan
          : prop.accentMat;

    const primaryInst = new THREE.InstancedMesh(prop.primaryGeo, primaryMat, placements.length);
    primaryInst.castShadow = true;
    primaryInst.receiveShadow = true;
    primaryInst.frustumCulled = false;

    const accentInst =
      prop.accentGeo && accentMat
        ? new THREE.InstancedMesh(prop.accentGeo, accentMat, placements.length)
        : null;
    if (accentInst) accentInst.frustumCulled = false;

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      this.scratchDummy.position.set(p.x, p.y, p.z);
      this.scratchDummy.rotation.set(0, p.ry, 0);
      this.scratchDummy.scale.setScalar(p.s);
      this.scratchDummy.updateMatrix();
      primaryInst.setMatrixAt(i, this.scratchDummy.matrix);
      if (accentInst) {
        accentInst.setMatrixAt(i, this.scratchDummy.matrix);
      }
    }
    primaryInst.instanceMatrix.needsUpdate = true;
    this.glbPropGroup.add(primaryInst);
    if (accentInst) {
      accentInst.instanceMatrix.needsUpdate = true;
      this.glbPropGroup.add(accentInst);
    }
  }

  private buildVolumetricLightShafts(holoColor: number, rawLevelId: string): void {
    const levelId = Materials.mapVisualThemeId(rawLevelId);
    const shaftGeos: THREE.BufferGeometry[] = [];
    if (levelId === 'L2') {
      // Crisp diagonal overhead skylight shafts inside the enclosed Reactor Vault (Reference Image 2)
      const positions = [
        { x: -10, y: 14, z: -28, rotZ: 0.48 },
        { x: 10, y: 15, z: -64, rotZ: -0.45 },
        { x: -8, y: 16, z: -106, rotZ: 0.46 },
        { x: 8, y: 17, z: -158, rotZ: -0.44 }
      ];
      for (const p of positions) {
        const g = new THREE.ConeGeometry(6.8, 36, 12, 1, true);
        g.rotateZ(p.rotZ);
        g.translate(p.x, p.y, p.z);
        shaftGeos.push(g);
      }
    } else if (levelId === 'L5') {
      // Warm coral-gold solar sanctuary rays grazing the Torii corridor
      const positions = [
        { x: -24, y: 24, z: -55, rotZ: -0.26 },
        { x: 24, y: 26, z: -115, rotZ: 0.24 },
        { x: -28, y: 30, z: -185, rotZ: -0.18 },
        { x: 28, y: 30, z: -185, rotZ: 0.18 }
      ];
      for (const p of positions) {
        const g = new THREE.ConeGeometry(9.5, 48, 12, 1, true);
        g.rotateZ(p.rotZ);
        g.translate(p.x, p.y, p.z);
        shaftGeos.push(g);
      }
    } else if (levelId === 'L4') {
      // Sweeping dusk canyon golden light rays cutting through basalt cliffs
      const positions = [
        { x: -16, y: 20, z: -26, rotZ: -0.38 },
        { x: 16, y: 22, z: -86, rotZ: 0.36 },
        { x: -12, y: 25, z: -145, rotZ: -0.34 },
        { x: 26, y: 28, z: -195, rotZ: 0.34 }
      ];
      for (const p of positions) {
        const g = new THREE.ConeGeometry(8.2, 46, 12, 1, true);
        g.rotateZ(p.rotZ);
        g.translate(p.x, p.y, p.z);
        shaftGeos.push(g);
      }
    } else {
      // L1 Emerald Under-Slums & L3 Neon Canyon atmospheric alleyway shafts
      const positions = [
        { x: -34, y: 24, z: -25, rotZ: -0.25 },
        { x: 42, y: 26, z: -85, rotZ: 0.24 },
        { x: -40, y: 28, z: -155, rotZ: -0.22 },
        { x: -50, y: 30, z: -235, rotZ: 0.24 }
      ];
      for (const p of positions) {
        const g = new THREE.ConeGeometry(8.5, 48, 12, 1, true);
        g.rotateZ(p.rotZ);
        g.translate(p.x, p.y, p.z);
        shaftGeos.push(g);
      }
    }

    if (holoColor === 0x00f0ff && levelId === 'L3') {
      this.mergeAndAdd(shaftGeos, Materials.lightShaftCyan, false, false, false);
      return;
    }
    const shaftHex =
      levelId === 'L5'
        ? 0xffb36b
        : levelId === 'L4'
          ? 0xffaa44
          : levelId === 'L2'
            ? 0x9ce8ff
            : levelId === 'L1'
              ? 0x62ffaa
              : holoColor;
    const shaftMat = new THREE.MeshBasicMaterial({
      color: shaftHex,
      transparent: true,
      opacity: levelId === 'L2' ? 0.055 : levelId === 'L5' ? 0.052 : levelId === 'L4' ? 0.058 : 0.065,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.disposableMats.push(shaftMat);
    this.mergeAndAdd(shaftGeos, shaftMat, false, false, false);
  }

  private buildCatenaryCables(world: World): void {
    if (world.decorCables.length === 0) return;
    const cableGeos: THREE.BufferGeometry[] = [];
    for (const c of world.decorCables) {
      const p1 = new THREE.Vector3(c.x1, c.y1, c.z1);
      const p2 = new THREE.Vector3(c.x2, c.y2, c.z2);
      const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      mid.y -= c.sag;
      const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
      cableGeos.push(new THREE.TubeGeometry(curve, 14, 0.045, 5, false));
    }
    this.mergeAndAdd(cableGeos, Materials.darkMetalPipe);
  }

  private buildRainSystem(rawLevelId: string): void {
    const levelId = Materials.mapVisualThemeId(rawLevelId);
    const count = levelId === 'L2' ? 420 : levelId === 'L4' || levelId === 'L5' ? 540 : 900;
    this.rainPositions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      this.rainPositions[i * 3 + 0] = (Math.random() - 0.5) * 60;
      this.rainPositions[i * 3 + 1] = Math.random() * 32 - 4;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }

    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));

    const particleHex =
      levelId === 'L5'
        ? 0xffa662
        : levelId === 'L4'
          ? 0xffb866
          : levelId === 'L1'
            ? 0x8effbf
            : levelId === 'L2'
              ? 0x9ed8ff
              : 0x9cd6ff;
    const rainMat = new THREE.PointsMaterial({
      color: particleHex,
      size: levelId === 'L4' || levelId === 'L5' ? 0.14 : 0.11,
      transparent: true,
      opacity: levelId === 'L2' ? 0.22 : levelId === 'L4' || levelId === 'L5' ? 0.42 : 0.48,
      blending: THREE.AdditiveBlending
    });

    this.rainParticles = new THREE.Points(rainGeo, rainMat);
    this.rainParticles.frustumCulled = false;
    this.disposableGeos.push(rainGeo);
    this.disposableMats.push(rainMat);
    this.levelGroup.add(this.rainParticles);
  }

  private buildWindTunnels(world: World): void {
    if (world.windTunnels.length === 0) return;
    const baseGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < world.windTunnels.length; i++) {
      const wt = world.windTunnels[i];
      baseGeos.push(createWorldUVBox(wt.posX, wt.posY - wt.sizeY * 0.5 + 0.08, wt.posZ, wt.sizeX, 0.14, wt.sizeZ, 2, 2));

      const minY = wt.posY - wt.sizeY * 0.5 + 0.5;
      const maxY = wt.posY + wt.sizeY * 0.5;
      for (let s = 0; s < 8; s++) {
        const ox = ((s % 4) - 1.5) * (wt.sizeX * 0.22);
        const oz = (s < 4 ? -0.25 : 0.25) * wt.sizeZ;
        const startY = minY + ((s / 8) * (maxY - minY));
        this.windStreaks.push({ x: wt.posX + ox, y: startY, z: wt.posZ + oz, minY, maxY, speed: 9.5 + (s % 3) * 2.5 });
      }
    }
    this.mergeAndAdd(baseGeos, Materials.jumpPadCyan);

    const streakGeo = new THREE.BoxGeometry(0.08, 1.4, 0.08);
    this.disposableGeos.push(streakGeo);
    this.windInst = new THREE.InstancedMesh(streakGeo, Materials.windTunnelCyan, this.windStreaks.length);
    this.windInst.frustumCulled = false;
    for (let i = 0; i < this.windStreaks.length; i++) {
      const ws = this.windStreaks[i];
      this.scratchDummy.position.set(ws.x, ws.y, ws.z);
      this.scratchDummy.rotation.set(0, 0, 0);
      this.scratchDummy.scale.set(1, 1, 1);
      this.scratchDummy.updateMatrix();
      this.windInst.setMatrixAt(i, this.scratchDummy.matrix);
    }
    this.windInst.instanceMatrix.needsUpdate = true;
    this.levelGroup.add(this.windInst);
  }

  private buildHealthPickups(world: World): void {
    if (world.healthPickups.length === 0) return;
    const pickupGeo = mergeGeometryParts([
      { geo: new THREE.OctahedronGeometry(0.46, 0) },
      { geo: new THREE.TorusGeometry(0.64, 0.065, 6, 18), rx: Math.PI * 0.35 },
      { geo: new THREE.RingGeometry(0.45, 0.92, 20), y: -1.32, rx: -Math.PI * 0.5 }
    ]);
    this.disposableGeos.push(pickupGeo);
    for (let i = 0; i < world.healthPickups.length; i++) {
      const hp = world.healthPickups[i];
      const group = new THREE.Group();
      group.position.set(hp.posX, hp.posY, hp.posZ);
      group.add(new THREE.Mesh(pickupGeo, Materials.healthPickupGreen));
      group.visible = !hp.collected;
      this.levelGroup.add(group);
      this.healthMeshes.push({ id: hp.id, group });
    }
  }

  private buildAmmoPickups(world: World): void {
    const count = world.ammoPickups.length;
    if (count === 0) return;
    const crateGeo = mergeGeometryParts([
      { geo: new THREE.BoxGeometry(0.64, 0.42, 0.44) },
      { geo: new THREE.BoxGeometry(0.14, 0.50, 0.48), x: -0.22 },
      { geo: new THREE.BoxGeometry(0.14, 0.50, 0.48), x: 0.22 },
      { geo: new THREE.RingGeometry(0.48, 0.96, 18), y: -1.18, rx: -Math.PI * 0.5 }
    ]);
    const coreGeo = new THREE.BoxGeometry(0.32, 0.16, 0.50);
    this.disposableGeos.push(crateGeo, coreGeo);

    this.ammoInst = new THREE.InstancedMesh(crateGeo, Materials.ammoPickupAmber, count);
    this.ammoCoreInst = new THREE.InstancedMesh(coreGeo, Materials.playerBoltMat, count);
    this.ammoInst.frustumCulled = false;
    this.ammoCoreInst.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      const am = world.ammoPickups[i];
      this.scratchDummy.position.set(am.posX, am.posY, am.posZ);
      this.scratchDummy.rotation.set(0, i * 0.5, 0);
      this.scratchDummy.scale.setScalar(am.collected ? 0 : 1);
      this.scratchDummy.updateMatrix();
      this.ammoInst.setMatrixAt(i, this.scratchDummy.matrix);
      this.ammoCoreInst.setMatrixAt(i, this.scratchDummy.matrix);
    }
    this.ammoInst.instanceMatrix.needsUpdate = true;
    this.ammoCoreInst.instanceMatrix.needsUpdate = true;
    this.levelGroup.add(this.ammoInst);
    this.levelGroup.add(this.ammoCoreInst);
  }

  private buildGhostRunners(): void {
    // Pool 5 articulated hooded holographic runners (full elbow/knee human running kinematics!)
    for (let i = 0; i < 5; i++) {
      const rig = createArticulatedGhostRig(Materials.ghostRunnerCyan);
      rig.root.visible = false;
      this.levelGroup.add(rig.root);
      this.ghostRigs.push(rig);
    }
  }

  private buildSteamSystem(world: World): void {
    this.steamOrigins = world.decorSteamPipes.map((p) => ({ x: p.x, y: p.y, z: p.z }));
    if (this.steamOrigins.length === 0) return;

    const perOrigin = 18;
    const total = this.steamOrigins.length * perOrigin;
    this.steamPositions = new Float32Array(total * 3);
    this.steamVelocities = new Float32Array(total * 3);

    for (let i = 0; i < total; i++) {
      const origin = this.steamOrigins[Math.floor(i / perOrigin)];
      const phase = (i % perOrigin) / perOrigin;
      this.steamPositions[i * 3 + 0] = origin.x + ((i % 5) - 2) * 0.12;
      this.steamPositions[i * 3 + 1] = origin.y + phase * 3.5;
      this.steamPositions[i * 3 + 2] = origin.z + (((i * 3) % 5) - 2) * 0.12;
      this.steamVelocities[i * 3 + 0] = ((i % 3) - 1) * 0.35;
      this.steamVelocities[i * 3 + 1] = 1.6 + (i % 4) * 0.35;
      this.steamVelocities[i * 3 + 2] = (((i * 2) % 3) - 1) * 0.35;
    }

    const steamGeo = new THREE.BufferGeometry();
    steamGeo.setAttribute('position', new THREE.BufferAttribute(this.steamPositions, 3));
    const steamMat = new THREE.PointsMaterial({
      color: 0xc2e6f5,
      size: 0.95,
      transparent: true,
      opacity: 0.24,
      depthWrite: false
    });
    this.steamParticles = new THREE.Points(steamGeo, steamMat);
    this.steamParticles.frustumCulled = false;
    this.levelGroup.add(this.steamParticles);
  }

  public update(world: World, alpha: number, frameDt: number = 0.016): void {
    const dt = Math.min(frameDt, 0.05);
    this.elapsed += dt;

    // 1. Scroll Wall-Run Chevrons
    Materials.wallRunTex.offset.x -= 1.3 * dt;

    // 2. Rotate Goal Ring, Grapple Anchors & Exhaust Vents
    if (this.goalMesh) {
      const goalUnlocked = world.enemies.isArenaClear();
      if (goalUnlocked !== this.portalWasUnlocked) {
        this.portalWasUnlocked = goalUnlocked;
        this.goalMesh.material = goalUnlocked ? Materials.goalRing : Materials.goalLockedRing;
        this.portalInnerRing.visible = goalUnlocked;
        this.portalCoreMesh.visible = goalUnlocked;
        this.portalBeaconBeam.visible = goalUnlocked;
        this.portalLockBarrier.visible = !goalUnlocked;
      }
      if (goalUnlocked) {
        this.goalMesh.rotation.z += 1.4 * dt;
        this.portalInnerRing.rotation.z -= 2.2 * dt;
        this.portalInnerRing.rotation.y += 1.5 * dt;
        const pulse = 1.0 + Math.sin(this.elapsed * 4.5) * 0.06;
        this.portalCoreMesh.scale.set(pulse, pulse, 1);
      } else {
        this.portalLockBarrier.rotation.z -= 0.4 * dt;
      }
    }
    if (this.grappleInst && this.grappleCoords.length > 0) {
      const spinY = this.elapsed * 1.6;
      for (let i = 0; i < this.grappleCoords.length; i++) {
        const c = this.grappleCoords[i];
        this.scratchDummy.position.set(c.x, c.y, c.z);
        this.scratchDummy.rotation.set(0, spinY, 0);
        this.scratchDummy.scale.set(1, 1, 1);
        this.scratchDummy.updateMatrix();
        this.grappleInst.setMatrixAt(i, this.scratchDummy.matrix);
      }
      this.grappleInst.instanceMatrix.needsUpdate = true;
    }
    if (this.ventInst && this.ventCoords.length > 0) {
      const spinZ = -this.elapsed * 2.4;
      for (let i = 0; i < this.ventCoords.length; i++) {
        const v = this.ventCoords[i];
        this.scratchDummy.position.set(v.x, v.y, v.z);
        this.scratchDummy.rotation.set(0, v.rotY, spinZ);
        this.scratchDummy.scale.set(1, 1, 1);
        this.scratchDummy.updateMatrix();
        this.ventInst.setMatrixAt(i, this.scratchDummy.matrix);
      }
      this.ventInst.instanceMatrix.needsUpdate = true;
    }
    if (this.turbineRotorInst && this.turbineRotorCoords.length > 0) {
      const spinTurbine = this.elapsed * 1.15;
      for (let i = 0; i < this.turbineRotorCoords.length; i++) {
        const t = this.turbineRotorCoords[i];
        this.scratchDummy.position.set(t.x, t.y, t.z);
        this.scratchDummy.rotation.set(0, t.ry, spinTurbine + i * 0.7);
        this.scratchDummy.scale.set(1, 1, 1);
        this.scratchDummy.updateMatrix();
        this.turbineRotorInst.setMatrixAt(i, this.scratchDummy.matrix);
      }
      this.turbineRotorInst.instanceMatrix.needsUpdate = true;
    }

    // 3. Wrap Cyber-Rain Particles around Player World Pos (zero allocations!)
    if (this.rainParticles && this.rainPositions) {
      const px = world.player.posX;
      const py = world.player.posY;
      const pz = world.player.posZ;
      const count = this.rainPositions.length / 3;
      const fall = 38.0 * dt;

      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        this.rainPositions[i3 + 1] -= fall;

        // Keep rain volume centered around player in X, Y, Z
        let rx = this.rainPositions[i3 + 0] - px;
        let ry = this.rainPositions[i3 + 1] - py;
        let rz = this.rainPositions[i3 + 2] - pz;

        if (rx > 30) rx -= 60; else if (rx < -30) rx += 60;
        if (ry < -6) ry += 32; else if (ry > 26) ry -= 32;
        if (rz > 30) rz -= 60; else if (rz < -30) rz += 60;

        this.rainPositions[i3 + 0] = px + rx;
        this.rainPositions[i3 + 1] = py + ry;
        this.rainPositions[i3 + 2] = pz + rz;
      }
      this.rainParticles.geometry.attributes.position.needsUpdate = true;
    }

    // 4. Update Industrial Steam Plumes
    if (this.steamParticles && this.steamOrigins.length > 0) {
      const perOrigin = 18;
      const total = this.steamOrigins.length * perOrigin;
      for (let i = 0; i < total; i++) {
        const i3 = i * 3;
        const origin = this.steamOrigins[Math.floor(i / perOrigin)];
        this.steamPositions[i3 + 0] += this.steamVelocities[i3 + 0] * dt;
        this.steamPositions[i3 + 1] += this.steamVelocities[i3 + 1] * dt;
        this.steamPositions[i3 + 2] += this.steamVelocities[i3 + 2] * dt;

        if (this.steamPositions[i3 + 1] - origin.y > 4.2) {
          this.steamPositions[i3 + 0] = origin.x + ((i % 5) - 2) * 0.1;
          this.steamPositions[i3 + 1] = origin.y;
          this.steamPositions[i3 + 2] = origin.z + (((i * 3) % 5) - 2) * 0.1;
        }
      }
      this.steamParticles.geometry.attributes.position.needsUpdate = true;
    }

    // 5. Grapple Tether Beam
    if (world.player.state === PlayerState.Grapple) {
      const px = MathUtil.lerp(world.player.prevPosX, world.player.posX, alpha);
      const py = MathUtil.lerp(world.player.prevPosY, world.player.posY, alpha) + world.player.eyeHeight - 0.25;
      const pz = MathUtil.lerp(world.player.prevPosZ, world.player.posZ, alpha);
      this.scratchVecA.set(px, py, pz);
      this.scratchVecB.set(world.player.grappleAnchorX, world.player.grappleAnchorY, world.player.grappleAnchorZ);
      const dist = this.scratchVecA.distanceTo(this.scratchVecB);
      this.grappleTether.position.copy(this.scratchVecA);
      this.grappleTether.lookAt(this.scratchVecB);
      this.grappleTether.scale.set(1, 1, dist);
      this.grappleTether.visible = true;
    } else {
      this.grappleTether.visible = false;
    }

    Materials.ghostRunnerCyan.uniforms.uTime.value = this.elapsed;
    Materials.ghostRunnerGold.uniforms.uTime.value = this.elapsed;

    // 5b. Live Translucent Articulated Ghost Runners (past attempts & gold Pace-Setter)
    for (let g = 0; g < this.ghostRigs.length; g++) {
      const rig = this.ghostRigs[g];
      const ghost = world.ghosts[g];
      if (ghost && ghost.isActive && ghost.recording && !ghost.isFinished) {
        const gp = ghost.player;
        const gx = MathUtil.lerp(gp.prevPosX, gp.posX, alpha);
        const gy = MathUtil.lerp(gp.prevPosY, gp.posY, alpha);
        const gz = MathUtil.lerp(gp.prevPosZ, gp.posZ, alpha);
        rig.root.visible = true;
        rig.root.position.set(gx, gy, gz);
        const spd2 = gp.velX * gp.velX + gp.velZ * gp.velZ;
        const spd = Math.sqrt(spd2);
        if (spd > 0.45) {
          rig.root.rotation.y = Math.atan2(-gp.velX, -gp.velZ);
          this.ghostGaitPhases[g] += Math.min(18, spd) * dt * 1.15;
        }
        solveHumanLocomotionPose(
          rig,
          this.ghostGaitPhases[g],
          spd / 11.5,
          !gp.isGrounded,
          gp.state === PlayerState.Slide,
          gp.velY,
          gp.state === PlayerState.WallRun ? gp.wallSide : null,
          0.92
        );
        if (gp.isGrounded && gp.state !== PlayerState.Slide && spd < 4.5) {
          applyHumanoidFootPlantIK(rig, gx, gy, gz, rig.root.rotation.y, world.grid, 0.92, 1.0 - spd / 4.5, 0.42, 0.42);
        }
        const gMat = ghost.role === 'PACE_SETTER' ? Materials.ghostRunnerGold : Materials.ghostRunnerCyan;
        for (let c = 0; c < rig.meshes.length; c++) {
          rig.meshes[c].material = gMat;
        }
      } else {
        rig.root.visible = false;
      }
    }

    // 5c. Upward Wind Tunnel Streaks (1 instanced draw call)
    if (this.windInst && this.windStreaks.length > 0) {
      for (let w = 0; w < this.windStreaks.length; w++) {
        const ws = this.windStreaks[w];
        ws.y += ws.speed * dt;
        if (ws.y > ws.maxY) {
          ws.y = ws.minY;
        }
        this.scratchDummy.position.set(ws.x, ws.y, ws.z);
        this.scratchDummy.rotation.set(0, 0, 0);
        this.scratchDummy.scale.set(1, 1, 1);
        this.scratchDummy.updateMatrix();
        this.windInst.setMatrixAt(w, this.scratchDummy.matrix);
      }
      this.windInst.instanceMatrix.needsUpdate = true;
    }

    // 5d. Suit Repair Pickups (+25 HP glowing nodes)
    for (let h = 0; h < this.healthMeshes.length; h++) {
      const hm = this.healthMeshes[h];
      const node = world.healthPickups[h];
      if (node && !node.collected) {
        hm.group.visible = true;
        hm.group.rotation.y += 2.2 * dt;
        hm.group.position.y = node.posY + Math.sin(this.elapsed * 3.5 + h) * 0.12;
      } else {
        hm.group.visible = false;
      }
    }

    // 5e. Rail-Carbine Ammo Supply Crates (instanced amber rotating crates)
    if (this.ammoInst && this.ammoCoreInst) {
      for (let a = 0; a < world.ammoPickups.length; a++) {
        const ammoNode = world.ammoPickups[a];
        if (!ammoNode.collected) {
          this.scratchDummy.position.set(
            ammoNode.posX,
            ammoNode.posY + Math.sin(this.elapsed * 3.1 + a * 1.3) * 0.10,
            ammoNode.posZ
          );
          this.scratchDummy.rotation.set(0, -this.elapsed * 1.9 + a * 0.5, 0);
          this.scratchDummy.scale.setScalar(1);
        } else {
          this.scratchDummy.scale.setScalar(0);
        }
        this.scratchDummy.updateMatrix();
        this.ammoInst.setMatrixAt(a, this.scratchDummy.matrix);
        this.ammoCoreInst.setMatrixAt(a, this.scratchDummy.matrix);
      }
      this.ammoInst.instanceMatrix.needsUpdate = true;
      this.ammoCoreInst.instanceMatrix.needsUpdate = true;
    }

    // 6. Update Doors, Crumbling (with pre-fall shake & warning color), Glass, Timed Lasers
    for (let d = 0; d < world.doors.length; d++) {
      const door = world.doors[d];
      const mesh = this.doorMeshes.get(door.id);
      if (mesh) mesh.visible = !door.isOpen;
    }

    for (let c = 0; c < world.crumblingPlatforms.length; c++) {
      const crumb = world.crumblingPlatforms[c];
      const mesh = this.crumbMeshes.get(crumb.id);
      if (mesh) {
        mesh.visible = !crumb.isFallen;
        if (!crumb.isFallen) {
          const shaking = crumb.touchTimer > 0;
          mesh.material = shaking ? Materials.crumbWarning : Materials.crumblingPlatform;
          mesh.position.x = crumb.posX + (shaking ? Math.sin(this.elapsed * 46.0) * 0.055 : 0);
        }
      }
    }

    for (let g = 0; g < world.glassPanels.length; g++) {
      const gp = world.glassPanels[g];
      const mesh = this.glassMeshes.get(gp.id);
      if (mesh) mesh.visible = !gp.isBroken;
    }

    for (let bp = 0; bp < world.bossPylons.length; bp++) {
      const pylon = world.bossPylons[bp];
      const grp = this.pylonMeshes.get(pylon.id);
      if (grp) grp.visible = !pylon.isDestroyed;
    }

    for (let l = 0; l < world.timedLasers.length; l++) {
      const tl = world.timedLasers[l];
      const pair = this.timedLaserMeshes.get(tl.id);
      if (pair) {
        pair.activeGroup.visible = tl.isActive;
        pair.preWarnGroup.visible = Boolean(tl.isPreWarn);
      }
    }

    for (let cp = 0; cp < world.checkpoints.length; cp++) {
      const gate = world.checkpoints[cp];
      const vis = this.checkpointVisuals.get(gate.id);
      if (vis && gate.isReached !== vis.wasReached) {
        vis.wasReached = gate.isReached;
        const fMat = gate.isReached ? Materials.checkpointActiveFrame : Materials.grappleYellow;
        for (let f = 0; f < vis.frame.length; f++) {
          vis.frame[f].material = fMat;
        }
        vis.beam.material = gate.isReached ? Materials.checkpointActiveCyan : Materials.checkpointYellow;
      }
    }

    // 7. Update Enemies, Projectiles, Sparks
    this.enemyRenderer.update(world, alpha, dt);
  }
}
