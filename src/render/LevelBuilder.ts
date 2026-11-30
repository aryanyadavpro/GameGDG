import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { World } from '../sim/World';
import { PlayerState } from '../sim/PlayerStates';
import { Materials, LevelMaterialTheme } from './Materials';
import { EnemyRenderer } from './EnemyRenderer';
import { createGhostSilhouetteGeo, mergeGeometryParts } from './HeroModel';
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

function createSkyscraperArchetypes(): THREE.BufferGeometry[] {
  // 0: Stepped 3-Tier Corporate Megatower (unit bounds [-0.5..+0.5])
  const megatower = mergeGeometryParts([
    { geo: createWorldScaledTowerBox(0, -0.28, 0, 1.0, 0.44, 1.0, 2.2, 3.2) },
    { geo: createWorldScaledTowerBox(0, 0.14, 0, 0.78, 0.42, 0.78, 1.8, 3.0) },
    { geo: createWorldScaledTowerBox(0, 0.41, 0, 0.54, 0.18, 0.54, 1.4, 1.5) }
  ]);

  // 1: Slotted Twin-Fin Skyscraper with Side Structural Buttresses
  const twinFin = mergeGeometryParts([
    { geo: createWorldScaledTowerBox(0, -0.02, 0, 0.76, 0.96, 0.76, 1.8, 6.8) },
    { geo: createWorldScaledTowerBox(-0.41, -0.04, 0, 0.16, 0.90, 0.34, 0.6, 6.2) },
    { geo: createWorldScaledTowerBox(0.41, -0.04, 0, 0.16, 0.90, 0.34, 0.6, 6.2) },
    { geo: createWorldScaledTowerBox(0, 0.44, 0, 0.52, 0.12, 0.92, 1.2, 1.0) }
  ]);

  // 2: Industrial Octagonal Coolant Silo / Bastion Pylon
  const cylBase = new THREE.CylinderGeometry(0.48, 0.56, 0.24, 10);
  const cylMid = new THREE.CylinderGeometry(0.39, 0.42, 0.62, 10);
  const cylTop = new THREE.CylinderGeometry(0.46, 0.36, 0.14, 10);
  const scaleCylinderUV = (g: THREE.BufferGeometry, uMul: number, vMul: number) => {
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * uMul, uv.getY(i) * vMul);
    }
    return g;
  };
  const silo = mergeGeometryParts([
    { geo: scaleCylinderUV(cylBase, 3.0, 1.8), y: -0.38 },
    { geo: scaleCylinderUV(cylMid, 2.6, 4.5), y: 0.05 },
    { geo: scaleCylinderUV(cylTop, 2.8, 1.1), y: 0.43 }
  ]);

  return [megatower, twinFin, silo];
}

export class LevelBuilder {
  public readonly scene: THREE.Scene;
  public readonly levelGroup: THREE.Group;
  public readonly enemyRenderer: EnemyRenderer;
  public readonly doorMeshes: Map<string, THREE.Mesh> = new Map();
  public readonly padMeshes: Map<string, THREE.Mesh> = new Map();
  public readonly crumbMeshes: Map<string, THREE.Mesh> = new Map();
  public readonly glassMeshes: Map<string, THREE.Mesh> = new Map();
  public readonly timedLaserMeshes: Map<string, { activeGroup: THREE.Group; preWarnGroup: THREE.Group }> = new Map();
  public readonly checkpointVisuals: Map<string, { frame: THREE.Mesh[]; beam: THREE.Mesh; wasReached: boolean }> = new Map();
  public readonly grappleMeshes: THREE.Mesh[] = [];
  private readonly ghostMeshes: THREE.Group[] = [];
  private readonly healthMeshes: { id: string; group: THREE.Group }[] = [];
  private readonly windMeshes: { mesh: THREE.Mesh; minY: number; maxY: number; speed: number }[] = [];

  private readonly ventFans: THREE.Mesh[] = [];
  private goalMesh!: THREE.Mesh;
  private portalInnerRing!: THREE.Mesh;
  private portalCoreMesh!: THREE.Mesh;
  private portalBeaconBeam!: THREE.Mesh;
  private portalLockBarrier!: THREE.Mesh;
  private portalWasUnlocked = false;
  private grappleTether!: THREE.Mesh;
  private holoPolyhedron!: THREE.Mesh;

  // Atmospheric rain & industrial steam particles (zero hot-loop GC)
  private rainParticles!: THREE.Points;
  private rainPositions!: Float32Array;
  private steamParticles!: THREE.Points;
  private steamPositions!: Float32Array;
  private steamVelocities!: Float32Array;
  private steamOrigins: { x: number; y: number; z: number }[] = [];

  private readonly scratchVecA = new THREE.Vector3();
  private readonly scratchVecB = new THREE.Vector3();
  private readonly buildingArchetypes: THREE.BufferGeometry[];
  private readonly ghostSilhouetteGeo: THREE.BufferGeometry;
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];
  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.levelGroup = new THREE.Group();
    this.scene.add(this.levelGroup);
    this.enemyRenderer = new EnemyRenderer(scene);
    this.buildingArchetypes = createSkyscraperArchetypes();
    this.ghostSilhouetteGeo = createGhostSilhouetteGeo();
  }

  public clear(): void {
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
    this.timedLaserMeshes.clear();
    this.checkpointVisuals.clear();
    this.grappleMeshes.length = 0;
    this.ghostMeshes.length = 0;
    this.healthMeshes.length = 0;
    this.windMeshes.length = 0;
    this.ventFans.length = 0;
    this.steamOrigins.length = 0;
    this.enemyRenderer.clear();
  }

  private mergeAndAdd(geos: THREE.BufferGeometry[], mat: THREE.Material, castBorder: boolean = false): void {
    if (geos.length === 0) return;
    const merged = mergeGeometries(geos, false);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    if (!merged) return;
    this.disposableGeos.push(merged);
    const mesh = new THREE.Mesh(merged, mat);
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
    const floorGeos: THREE.BufferGeometry[] = [];
    const wallGeos: THREE.BufferGeometry[] = [];
    const wallrunGeos: THREE.BufferGeometry[] = [];
    const killGeos: THREE.BufferGeometry[] = [];
    const curbGeos: THREE.BufferGeometry[] = [];

    for (let i = 0; i < world.grid.count; i++) {
      const col = world.grid.getCollider(i);
      if (col.id.startsWith('door_') || col.id.startsWith('crumb') || col.id.startsWith('glass_') || col.id.startsWith('tlaser_') || col.id === 'kill_void') {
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

    // Also render deep chasm void plane far below (-35m) with dark abyss + subtle magenta rim
    const voidGeo = new THREE.PlaneGeometry(600, 600);
    voidGeo.rotateX(-Math.PI * 0.5);
    const voidMat = new THREE.MeshBasicMaterial({ color: 0x02060c });
    const voidMesh = new THREE.Mesh(voidGeo, voidMat);
    voidMesh.position.set(0, -34, -130);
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
    this.mergeAndAdd(floorGeos, theme.floor);
    this.mergeAndAdd(wallGeos, theme.wall);
    this.mergeAndAdd(wallrunGeos, Materials.cyanWallRun, true);
    this.mergeAndAdd(killGeos, Materials.laserMagenta);
    this.mergeAndAdd(curbGeos, Materials.hazardStripes);
    this.mergeAndAdd(amberSlotGeos, Materials.amberFloorSlot);
    this.mergeAndAdd(fenceGeos, Materials.chainlink);
    this.mergeAndAdd(pipeGeos, Materials.darkMetalPipe);
    this.mergeAndAdd(tarpGeos, Materials.yellowTarp);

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

    for (const laser of world.timedLasers) {
      const activeGroup = new THREE.Group();
      const preWarnGroup = new THREE.Group();
      const beamCount = 5;
      for (let b = 0; b < beamCount; b++) {
        const frac = (b + 0.5) / beamCount;
        const by = -laser.sizeY * 0.5 + frac * laser.sizeY;
        const beam = new THREE.Mesh(unitBox, Materials.laserMagenta);
        beam.scale.set(laser.sizeX, 0.08, 0.08);
        beam.position.set(0, by, 0);
        activeGroup.add(beam);

        const warn = new THREE.Mesh(unitBox, Materials.laserPreWarn);
        warn.scale.set(laser.sizeX, 0.03, 0.03);
        warn.position.set(0, by, 0);
        preWarnGroup.add(warn);
      }
      activeGroup.position.set(laser.posX, laser.posY, laser.posZ);
      preWarnGroup.position.set(laser.posX, laser.posY, laser.posZ);
      preWarnGroup.visible = false;
      this.levelGroup.add(activeGroup);
      this.levelGroup.add(preWarnGroup);
      this.timedLaserMeshes.set(laser.id, { activeGroup, preWarnGroup });
    }

    for (const jp of world.jumpPads) {
      const padMesh = new THREE.Mesh(unitBox, Materials.jumpPadCyan);
      padMesh.scale.set(jp.sizeX, 0.18, jp.sizeZ);
      padMesh.position.set(jp.posX, jp.posY, jp.posZ);
      this.levelGroup.add(padMesh);
    }

    const torusGeo = new THREE.TorusGeometry(0.75, 0.14, 8, 24);
    const coreDiamondGeo = new THREE.OctahedronGeometry(0.32, 0);
    for (const anchor of world.grappleAnchors) {
      const mesh = new THREE.Mesh(torusGeo, Materials.grappleYellow);
      mesh.position.set(anchor.posX, anchor.posY, anchor.posZ);
      const inner = new THREE.Mesh(coreDiamondGeo, Materials.grappleYellow);
      mesh.add(inner);
      this.levelGroup.add(mesh);
      this.grappleMeshes.push(mesh);
    }

    // Grapple tether beam (reused without allocation)
    const tetherGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.0, 6);
    tetherGeo.translate(0, 0.5, 0);
    tetherGeo.rotateX(Math.PI * 0.5);
    this.grappleTether = new THREE.Mesh(tetherGeo, Materials.grappleYellow);
    this.grappleTether.visible = false;
    this.levelGroup.add(this.grappleTether);

    // Respawn Checkpoints (arch frame + floor beacon strip + translucent scan beam; flips yellow -> cyan when locked!)
    for (const gate of world.checkpoints) {
      const spanX = gate.sizeX >= gate.sizeZ;
      const halfSpan = (spanX ? gate.sizeX : gate.sizeZ) * 0.48;
      const archH = Math.min(4.2, gate.sizeY * 0.75);
      const baseY = gate.posY - gate.sizeY * 0.5;

      const p1 = new THREE.Mesh(unitBox, Materials.grappleYellow);
      p1.scale.set(0.32, archH, 0.32);
      p1.position.set(gate.posX - (spanX ? halfSpan : 0), baseY + archH * 0.5, gate.posZ - (spanX ? 0 : halfSpan));

      const p2 = new THREE.Mesh(unitBox, Materials.grappleYellow);
      p2.scale.set(0.32, archH, 0.32);
      p2.position.set(gate.posX + (spanX ? halfSpan : 0), baseY + archH * 0.5, gate.posZ + (spanX ? 0 : halfSpan));

      const top = new THREE.Mesh(unitBox, Materials.grappleYellow);
      top.scale.set(spanX ? halfSpan * 2 + 0.32 : 0.32, 0.28, spanX ? 0.32 : halfSpan * 2 + 0.32);
      top.position.set(gate.posX, baseY + archH, gate.posZ);

      const pad = new THREE.Mesh(unitBox, Materials.grappleYellow);
      pad.scale.set(spanX ? halfSpan * 1.9 : 1.2, 0.06, spanX ? 1.2 : halfSpan * 1.9);
      pad.position.set(gate.posX, baseY + 0.04, gate.posZ);

      const beam = new THREE.Mesh(unitBox, Materials.checkpointYellow);
      beam.scale.set(spanX ? halfSpan * 1.9 : 0.08, archH - 0.15, spanX ? 0.08 : halfSpan * 1.9);
      beam.position.set(gate.posX, baseY + archH * 0.5, gate.posZ);

      this.levelGroup.add(p1, p2, top, pad, beam);
      this.checkpointVisuals.set(gate.id, {
        frame: [p1, p2, top, pad],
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

    // 4. Build Per-Level Skyline Silhouettes, Neon Signs, Industrial Props & Volumetric Shafts
    this.buildDharmaSkyline(world, theme);
    this.buildDecorProps(world);
    this.buildWindTunnels(world);
    this.buildHealthPickups(world);
    this.buildGhostRunners();
    this.buildVolumetricLightShafts(theme.holoColor);
    this.buildCatenaryCables(world);
    this.buildRainSystem();
    this.buildSteamSystem(world);

    // 5. Build Enemy Rigs & Pooled Projectiles/Sparks
    this.enemyRenderer.build(world);
  }

  private buildDharmaSkyline(world: World, theme: LevelMaterialTheme): void {
    const levelId = world.levelId;
    const isL2 = levelId === 'L2';
    const isL3 = levelId === 'L3';
    const isL4 = levelId === 'L4';

    // Distinct per-level procedural skyline layout, tower proportions, archetype mix & mega-landmarks
    let seed = isL2 ? 20260291 : isL3 ? 30390377 : isL4 ? 40490453 : 10190137;
    const rand = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) % 10000) / 10000;
    };

    const placementsByArch: { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number }[][] = [[], [], []];
    const allPlacements: { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number }[] = [];

    for (let i = 0; i < 114; i++) {
      const side = (i % 2 === 0 ? 1 : -1);
      const ring = i % 3;
      const distBase = isL2 ? 32 : isL4 ? 34 : 28;
      const distOut = distBase + ring * 34 + rand() * 24;
      const xShift = isL2 ? -6 : isL3 ? 8 : 0;
      const x = (i > 90 ? (rand() - 0.5) * 200 : side * distOut + xShift - 8);
      const z = i > 90 ? -290 - rand() * 90 : 30 - (i / 90) * 335 + (rand() - 0.5) * 20;

      const widthMul = isL2 ? 0.84 : isL3 ? 1.18 : isL4 ? 1.12 : 1.0;
      const heightMul = isL2 ? 1.20 : isL4 ? 1.14 : 1.0;
      const w = (13 + rand() * 20) * widthMul;
      const d = (13 + rand() * 20) * widthMul;
      const h = (72 + rand() * 145) * heightMul;
      const baseBottom = -65;

      let overlapsPlay = false;
      for (let c = 0; c < world.grid.count; c++) {
        const col = world.grid.getCollider(c);
        if (col.id === 'kill_void') continue;
        if (x + w * 0.5 + 9 > col.minX && x - w * 0.5 - 9 < col.maxX &&
            z + d * 0.5 + 9 > col.minZ && z - d * 0.5 - 9 < col.maxZ) {
          overlapsPlay = true;
          break;
        }
      }
      if (!overlapsPlay) {
        const rArch = rand();
        let archIdx = 0;
        if (isL2) {
          archIdx = rArch < 0.56 ? 1 : rArch < 0.88 ? 0 : 2;
        } else if (isL3) {
          archIdx = rArch < 0.54 ? 2 : rArch < 0.84 ? 0 : 1;
        } else if (isL4) {
          archIdx = rArch < 0.48 ? 2 : rArch < 0.80 ? 1 : 0;
        } else {
          archIdx = rArch < 0.50 ? 0 : rArch < 0.84 ? 1 : 2;
        }
        const yaw = archIdx === 1 ? (i % 4) * (Math.PI * 0.25) : 0;
        const item = { x, y: baseBottom + h * 0.5, z, w, h, d, yaw };
        placementsByArch[archIdx].push(item);
        allPlacements.push(item);
      }
    }

    if (allPlacements.length === 0) return;

    const dummy = new THREE.Object3D();
    for (let arch = 0; arch < 3; arch++) {
      const list = placementsByArch[arch];
      if (list.length === 0) continue;
      const inst = new THREE.InstancedMesh(this.buildingArchetypes[arch], theme.skyscraper, list.length);
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        dummy.position.set(t.x, t.y, t.z);
        dummy.scale.set(t.w, t.h, t.d);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.frustumCulled = false;
      this.levelGroup.add(inst);
    }

    const spireGeo = isL4 ? new THREE.ConeGeometry(0.42, 1, 6) : new THREE.CylinderGeometry(0.14, 0.36, 1, 6);
    const beaconGeo = isL3 || isL4 ? new THREE.CylinderGeometry(0.46, 0.46, 0.10, 10) : new THREE.BoxGeometry(0.78, 0.08, 0.78);
    const beaconMat = new THREE.MeshBasicMaterial({ color: theme.beaconColor });
    this.disposableGeos.push(spireGeo, beaconGeo);
    this.disposableMats.push(beaconMat);

    const spireInst = new THREE.InstancedMesh(spireGeo, Materials.darkMetalPipe, allPlacements.length);
    const beaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, allPlacements.length);

    for (let i = 0; i < allPlacements.length; i++) {
      const t = allPlacements[i];
      const spireH = 11 + (i % 5) * 4;
      dummy.position.set(t.x, t.y + t.h * 0.5 + spireH * 0.5, t.z);
      dummy.scale.set(1, spireH, 1);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.updateMatrix();
      spireInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + t.h * 0.5 - 2.0, t.z);
      dummy.scale.set(t.w * 0.82, 5.5, t.d * 0.82);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.updateMatrix();
      beaconInst.setMatrixAt(i, dummy.matrix);
    }

    spireInst.instanceMatrix.needsUpdate = true;
    spireInst.frustumCulled = false;
    beaconInst.instanceMatrix.needsUpdate = true;
    beaconInst.frustumCulled = false;
    this.levelGroup.add(spireInst);
    this.levelGroup.add(beaconInst);

    // Per-level signature floating holographic mega-structure
    const holoGeo = isL2
      ? new THREE.TorusKnotGeometry(3.8, 0.65, 48, 8)
      : isL3
        ? new THREE.DodecahedronGeometry(4.8, 1)
        : isL4
          ? new THREE.IcosahedronGeometry(5.2, 1)
          : new THREE.OctahedronGeometry(4.5, 1);
    const holoMat = new THREE.MeshBasicMaterial({
      color: theme.holoColor,
      wireframe: true,
      transparent: true,
      opacity: 0.52
    });
    this.disposableGeos.push(holoGeo);
    this.disposableMats.push(holoMat);
    this.holoPolyhedron = new THREE.Mesh(holoGeo, holoMat);
    if (isL2) {
      this.holoPolyhedron.position.set(46, 36, -125);
    } else if (isL3) {
      this.holoPolyhedron.position.set(-40, 40, -160);
    } else if (isL4) {
      this.holoPolyhedron.position.set(0, 48, -225);
    } else {
      this.holoPolyhedron.position.set(-42, 28, -90);
    }
    this.levelGroup.add(this.holoPolyhedron);
  }

  private buildDecorProps(world: World): void {
    // 1. Billboards & Neon Signs
    for (const bb of world.decorBillboards) {
      let mat: THREE.Material = Materials.enhanceBillboard;
      if (bb.kind === 'bbq') mat = Materials.bbqSign;
      else if (bb.kind === 'liquor') mat = Materials.cheapLiquor;
      else if (bb.kind === 'kanjiCyan') mat = Materials.kanjiSign1;
      else if (bb.kind === 'kanjiOrange') mat = Materials.kanjiSign2;

      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(bb.w, bb.h), mat);
      mesh.position.set(bb.x, bb.y, bb.z);
      mesh.rotation.y = bb.rotY;
      this.levelGroup.add(mesh);
    }

    // 2. Wet Puddle Neon Reflections (Screenshot 1 red/pink/cyan puddle glow!)
    for (const pg of world.decorPuddleGlows) {
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(pg.w, pg.d),
        pg.color === 'red' ? Materials.puddleGlowRed : Materials.puddleGlowCyan
      );
      plane.rotation.x = -Math.PI * 0.5;
      plane.position.set(pg.x, pg.y + 0.015, pg.z);
      this.levelGroup.add(plane);
    }

    // 3. Industrial Exhaust Fan Vents (Screenshot 2)
    const ventGeo = new THREE.CircleGeometry(1.1, 20);
    for (const v of world.decorVents) {
      const vent = new THREE.Mesh(ventGeo, Materials.ventGrille);
      vent.position.set(v.x, v.y, v.z);
      if (v.rotY !== undefined) vent.rotation.y = v.rotY;
      this.levelGroup.add(vent);
      this.ventFans.push(vent);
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

  private buildVolumetricLightShafts(holoColor: number): void {
    // Place atmospheric light beams strictly in exterior skyline abyss so corridors stay crystal clear
    const shaftGeos: THREE.BufferGeometry[] = [];
    const positions = [
      { x: -58, y: 26, z: -25, rotZ: -0.25 },
      { x: 72, y: 28, z: -85, rotZ: 0.24 },
      { x: -64, y: 28, z: -155, rotZ: -0.22 },
      { x: -82, y: 30, z: -245, rotZ: 0.24 }
    ];
    for (const p of positions) {
      const g = new THREE.ConeGeometry(8.5, 48, 12, 1, true);
      g.rotateZ(p.rotZ);
      g.translate(p.x, p.y, p.z);
      shaftGeos.push(g);
    }
    if (holoColor === 0x00f0ff) {
      this.mergeAndAdd(shaftGeos, Materials.lightShaftCyan);
      return;
    }
    const shaftMat = new THREE.MeshBasicMaterial({
      color: holoColor,
      transparent: true,
      opacity: 0.065,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.disposableMats.push(shaftMat);
    this.mergeAndAdd(shaftGeos, shaftMat);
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

  private buildRainSystem(): void {
    const count = 900;
    this.rainPositions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      this.rainPositions[i * 3 + 0] = (Math.random() - 0.5) * 60;
      this.rainPositions[i * 3 + 1] = Math.random() * 32 - 4;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }

    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));

    const rainMat = new THREE.PointsMaterial({
      color: 0x8cecff,
      size: 0.11,
      transparent: true,
      opacity: 0.48,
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
    const streakGeo = new THREE.BoxGeometry(0.08, 1.4, 0.08);
    for (let i = 0; i < world.windTunnels.length; i++) {
      const wt = world.windTunnels[i];
      const baseGeo = new THREE.BoxGeometry(wt.sizeX, 0.14, wt.sizeZ);
      const baseMesh = new THREE.Mesh(baseGeo, Materials.jumpPadCyan);
      baseMesh.position.set(wt.posX, wt.posY - wt.sizeY * 0.5 + 0.08, wt.posZ);
      this.levelGroup.add(baseMesh);

      const minY = wt.posY - wt.sizeY * 0.5 + 0.5;
      const maxY = wt.posY + wt.sizeY * 0.5;
      for (let s = 0; s < 8; s++) {
        const ox = ((s % 4) - 1.5) * (wt.sizeX * 0.22);
        const oz = (s < 4 ? -0.25 : 0.25) * wt.sizeZ;
        const m = new THREE.Mesh(streakGeo, Materials.windTunnelCyan);
        const startY = minY + ((s / 8) * (maxY - minY));
        m.position.set(wt.posX + ox, startY, wt.posZ + oz);
        this.levelGroup.add(m);
        this.windMeshes.push({ mesh: m, minY, maxY, speed: 9.5 + (s % 3) * 2.5 });
      }
    }
  }

  private buildHealthPickups(world: World): void {
    if (world.healthPickups.length === 0) return;
    const coreGeo = new THREE.OctahedronGeometry(0.46, 0);
    const ringGeo = new THREE.TorusGeometry(0.64, 0.065, 6, 18);
    const baseHaloGeo = new THREE.RingGeometry(0.45, 0.92, 20);
    baseHaloGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < world.healthPickups.length; i++) {
      const hp = world.healthPickups[i];
      const group = new THREE.Group();
      group.position.set(hp.posX, hp.posY, hp.posZ);
      group.add(new THREE.Mesh(coreGeo, Materials.healthPickupGreen));
      const ring = new THREE.Mesh(ringGeo, Materials.healthPickupGreen);
      ring.rotation.x = Math.PI * 0.35;
      group.add(ring);
      const baseHalo = new THREE.Mesh(baseHaloGeo, Materials.healthPickupGreen);
      baseHalo.position.y = -1.32;
      group.add(baseHalo);
      group.visible = !hp.collected;
      this.levelGroup.add(group);
      this.healthMeshes.push({ id: hp.id, group });
    }
  }

  private buildGhostRunners(): void {
    // Pool 5 translucent high-detail hooded holographic runners (1 merged mesh / 1 draw call per ghost)
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(this.ghostSilhouetteGeo, Materials.ghostRunnerCyan);
      g.add(body);
      g.visible = false;
      this.levelGroup.add(g);
      this.ghostMeshes.push(g);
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

    // 2. Rotate Holo Polyhedron, Goal Ring, Grapple Anchors & Exhaust Vents
    if (this.holoPolyhedron) {
      this.holoPolyhedron.rotation.x += 0.35 * dt;
      this.holoPolyhedron.rotation.y += 0.55 * dt;
    }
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
    for (let i = 0; i < this.grappleMeshes.length; i++) {
      this.grappleMeshes[i].rotation.y += 1.6 * dt;
    }
    for (let i = 0; i < this.ventFans.length; i++) {
      this.ventFans[i].rotation.z -= 2.4 * dt;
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

    // 5b. Live Translucent Ghost Runners (past attempts & gold Pace-Setter)
    for (let g = 0; g < this.ghostMeshes.length; g++) {
      const gm = this.ghostMeshes[g];
      const ghost = world.ghosts[g];
      if (ghost && ghost.isActive && ghost.recording && !ghost.isFinished) {
        const gp = ghost.player;
        const gx = MathUtil.lerp(gp.prevPosX, gp.posX, alpha);
        const gy = MathUtil.lerp(gp.prevPosY, gp.posY, alpha);
        const gz = MathUtil.lerp(gp.prevPosZ, gp.posZ, alpha);
        gm.visible = true;
        gm.position.set(gx, gy, gz);
        const spd2 = gp.velX * gp.velX + gp.velZ * gp.velZ;
        if (spd2 > 0.25) {
          gm.rotation.y = Math.atan2(-gp.velX, -gp.velZ);
        }
        const gMat = ghost.role === 'PACE_SETTER' ? Materials.ghostRunnerGold : Materials.ghostRunnerCyan;
        for (let c = 0; c < gm.children.length; c++) {
          (gm.children[c] as THREE.Mesh).material = gMat;
        }
      } else {
        gm.visible = false;
      }
    }

    // 5c. Upward Wind Tunnel Streaks
    for (let w = 0; w < this.windMeshes.length; w++) {
      const wm = this.windMeshes[w];
      wm.mesh.position.y += wm.speed * dt;
      if (wm.mesh.position.y > wm.maxY) {
        wm.mesh.position.y = wm.minY;
      }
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
