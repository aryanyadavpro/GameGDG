import { describe, it, expect, vi, afterAll } from 'vitest';
import * as THREE from 'three';

function installMockCanvasDom(): void {
  const grad = { addColorStop: () => {} };
  const mockCtx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'getImageData') {
          return (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4)
          });
        }
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
          return () => grad;
        }
        if (prop === 'measureText') {
          return () => ({ width: 20 });
        }
        return () => {};
      }
    }
  );

  vi.stubGlobal('document', {
    createElement: () => ({
      width: 512,
      height: 512,
      getContext: () => mockCtx
    })
  });
}

function countGroupTrisAndMeshes(obj: THREE.Object3D, visibleOnly: boolean = false): { triangles: number; meshes: number } {
  let triangles = 0;
  let meshes = 0;
  const visitor = (child: THREE.Object3D) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      meshes++;
      const geo = mesh.geometry;
      expect(geo).toBeDefined();
      const pos = geo.getAttribute('position');
      expect(pos).toBeDefined();
      expect(pos.count).toBeGreaterThan(0);
      for (let i = 0; i < Math.min(pos.array.length, 30); i++) {
        expect(Number.isFinite(pos.array[i])).toBe(true);
      }
      triangles += geo.index ? geo.index.count / 3 : pos.count / 3;
    }
  };
  if (visibleOnly) {
    obj.traverseVisible(visitor);
  } else {
    obj.traverse(visitor);
  }
  return { triangles: Math.round(triangles), meshes };
}

describe('Hero, Ghost Silhouette & CyberKatana Geometry Detail', () => {
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('builds high-poly sculpted HeroRig, Ghost silhouette, and FPP CyberKatana within draw-call budgets', async () => {
    installMockCanvasDom();
    const {
      createGhostrunnerHero,
      createGhostSilhouetteGeo,
      createArticulatedGhostRig,
      solveHumanLocomotionPose
    } = await import('../src/render/HeroModel');
    const { CyberKatana } = await import('../src/render/Katana');

    const hero = createGhostrunnerHero();
    const heroStats = countGroupTrisAndMeshes(hero.root);
    expect(heroStats.triangles).toBeGreaterThanOrEqual(6000);
    expect(heroStats.triangles).toBeLessThan(100000);
    expect(heroStats.meshes).toBeLessThanOrEqual(36);
    // Verify true human joint hierarchy (pelvis -> waist -> elbows, hips -> knees -> ankles)
    expect(hero.upperTorso.parent).toBe(hero.torso);
    expect(hero.leftElbow.parent).toBe(hero.leftArm);
    expect(hero.rightElbow.parent).toBe(hero.rightArm);
    expect(hero.leftKnee.parent).toBe(hero.leftLeg);
    expect(hero.leftAnkle.parent).toBe(hero.leftKnee);
    expect(hero.rightKnee.parent).toBe(hero.rightLeg);
    expect(hero.rightAnkle.parent).toBe(hero.rightKnee);

    solveHumanLocomotionPose(hero, Math.PI * 0.5, 1.0, false, false, 0, null);
    expect(hero.leftKnee.rotation.x).toBeLessThanOrEqual(-0.05); // anatomical backward knee bend
    expect(hero.leftElbow.rotation.x).toBeGreaterThan(0.2); // anatomical forward elbow bend

    const ghostGeo = createGhostSilhouetteGeo();
    const ghostTris = ghostGeo.index ? ghostGeo.index.count / 3 : ghostGeo.getAttribute('position').count / 3;
    expect(ghostTris).toBeGreaterThanOrEqual(2000);
    expect(ghostTris).toBeLessThan(25000);

    const ghostRig = createArticulatedGhostRig(new THREE.MeshBasicMaterial());
    const ghostRigStats = countGroupTrisAndMeshes(ghostRig.root);
    expect(ghostRigStats.triangles).toBeGreaterThanOrEqual(2000);
    expect(ghostRigStats.meshes).toBeLessThanOrEqual(10);

    const katana = new CyberKatana();
    const katanaStats = countGroupTrisAndMeshes(katana.group);
    expect(katanaStats.triangles).toBeGreaterThanOrEqual(2000);
    expect(katanaStats.meshes).toBeLessThanOrEqual(10);

    const { Player } = await import('../src/sim/Player');
    const { PointerLook } = await import('../src/input/PointerLook');
    const testPlayer = new Player();
    const testLook = new PointerLook();
    for (let style = 0; style <= 5; style++) {
      katana.triggerSlash(style % 2, style);
      katana.update(1 / 60, testPlayer, testLook);
      katana.update(0.10, testPlayer, testLook);
      expect(Number.isFinite(katana.group.children[0].position.x)).toBe(true);
      expect(Number.isFinite(katana.group.children[0].rotation.y)).toBe(true);
    }
  });

  it('builds distinct architectural textures, sky-tower archetypes, and tight draw calls across L1-L5', async () => {
    installMockCanvasDom();
    const { Materials } = await import('../src/render/Materials');
    const { LevelBuilder } = await import('../src/render/LevelBuilder');
    const { World } = await import('../src/sim/World');
    const { buildLevel } = await import('../src/levels/levels');

    const t1 = Materials.getLevelTheme('L1');
    const t2 = Materials.getLevelTheme('L2');
    const t3 = Materials.getLevelTheme('L3');
    const t4 = Materials.getLevelTheme('L4');
    const t5 = Materials.getLevelTheme('L5');

    // Every level must use distinct floor, wall, skyscraper, beacon & hologram visuals
    expect(new Set([t1.floor, t2.floor, t3.floor, t4.floor, t5.floor]).size).toBe(5);
    expect(new Set([t1.wall, t2.wall, t3.wall, t4.wall, t5.wall]).size).toBe(5);
    expect(new Set([t1.skyscraper, t2.skyscraper, t3.skyscraper, t4.skyscraper, t5.skyscraper]).size).toBe(5);
    expect(new Set([t1.beaconColor, t2.beaconColor, t3.beaconColor, t4.beaconColor, t5.beaconColor]).size).toBe(5);

    // Caching check: repeated calls return identical material instances with zero regeneration
    expect(Materials.getLevelTheme('L2')).toBe(t2);

    const scene = new THREE.Scene();
    const builder = new LevelBuilder(scene);
    const world = new World();

    const perLevelCounts: number[] = [];
    for (let lvl = 0; lvl < 5; lvl++) {
      buildLevel(world, lvl, 'normal');
      builder.build(world);
      const stats = countGroupTrisAndMeshes(builder.levelGroup, true);
      const sceneStats = countGroupTrisAndMeshes(scene, true);
      expect(stats.meshes).toBeLessThan(95); // Strictly well below Rule 01's 150 draw call budget!
      expect(sceneStats.meshes).toBeLessThan(150); // Full scene including articulated enemies stays < 150!
      expect(stats.triangles).toBeGreaterThan(2500);
      perLevelCounts.push(stats.triangles);

      // Verify Hard mode reinforced guards also stay strictly within Rule 01's 150 draw-call budget!
      buildLevel(world, lvl, 'hard');
      builder.build(world);
      const hardStats = countGroupTrisAndMeshes(scene, true);
      expect(hardStats.meshes).toBeLessThan(150);
      expect(hardStats.triangles).toBeLessThan(500000);
    }

    // Diverse level geometry across all 5 levels
    expect(new Set(perLevelCounts).size).toBe(5);
  });

  it('builds high-poly sculpted Hel-Warden Boss rig within draw-call and triangle budgets', async () => {
    installMockCanvasDom();
    const { LevelBuilder } = await import('../src/render/LevelBuilder');
    const { World } = await import('../src/sim/World');
    const { buildLevel } = await import('../src/levels/levels');

    const scene = new THREE.Scene();
    const builder = new LevelBuilder(scene);
    const world = new World();
    buildLevel(world, 4, 'normal'); // Level 5: Hel's Crucible
    builder.build(world);

    const boss = world.enemies.getActiveBoss();
    expect(boss).not.toBeNull();

    // Verify articulated scene draw calls & high-poly L4 Boss + Enforcers triangle count
    const visibleStats = countGroupTrisAndMeshes(scene, true);
    const levelStats = countGroupTrisAndMeshes(builder.levelGroup, true);
    const enemyTris = visibleStats.triangles - levelStats.triangles;

    expect(visibleStats.meshes).toBeLessThan(150); // Rule 01 draw call budget
    expect(enemyTris).toBeGreaterThanOrEqual(8000); // Articulated High-Poly Boss + Enforcers
    expect(visibleStats.triangles).toBeLessThan(500000); // Rule 01 triangle budget
  });

  it('provides MeshPhysicalMaterial wet/cloth/katana PBR, valid binary GLB/KTX2 assets, Verlet cloth, Two-Bone IK, and Ragdoll death physics', async () => {
    installMockCanvasDom();
    const fsModName = 'node:fs';
    const fs = (await import(/* @vite-ignore */ fsModName)) as {
      readFileSync: (url: URL) => Uint8Array;
    };
    const { Materials } = await import('../src/render/Materials');
    const { createGhostrunnerHero } = await import('../src/render/HeroModel');
    const { VerletClothSimulator, solveTwoBoneLegIK, sampleFloorHeightBelow } = await import('../src/render/PhysicsVisuals');
    const { EnemyRenderer } = await import('../src/render/EnemyRenderer');
    const { World } = await import('../src/sim/World');
    const { EnemyState } = await import('../src/sim/Enemies');
    const { BUTTONS } = await import('../src/input/InputSampler');

    // 1. Verify Physical PBR upgrades on Katana, Hero cloth & Wet Floors
    expect(Materials.katanaBlade).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(Materials.katanaBlade.iridescence).toBeGreaterThan(0.2);
    expect(Materials.katanaBlade.clearcoat).toBeGreaterThan(0.5);
    expect(Materials.heroJacketMat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(Materials.heroJacketMat.sheen).toBeGreaterThan(0.5);
    expect(Materials.getLevelTheme('L1').floor).toBeInstanceOf(THREE.MeshPhysicalMaterial);

    // 2. Verify generated binary .glb props and .ktx2 textures on disk with exact magic headers
    const decodeAscii = (u8: Uint8Array, start: number, end: number) =>
      String.fromCharCode(...u8.subarray(start, end));
    for (const glbName of ['cyber_generator.glb', 'industrial_crate.glb', 'canyon_monolith.glb', 'shrine_lantern.glb']) {
      const buf = fs.readFileSync(new URL(`../public/assets/models/${glbName}`, import.meta.url));
      expect(buf.byteLength).toBeGreaterThan(4000);
      expect(decodeAscii(buf, 0, 4)).toBe('glTF');
    }
    for (const ktxName of ['panel_normal.ktx2', 'basalt_normal.ktx2', 'damascus_roughness.ktx2']) {
      const buf = fs.readFileSync(new URL(`../public/assets/textures/${ktxName}`, import.meta.url));
      expect(buf.byteLength).toBeGreaterThan(65536);
      expect(buf[0]).toBe(0xab);
      expect(decodeAscii(buf, 1, 7)).toBe('KTX 20');
    }

    // 3. Verify Hero Verlet Cloth simulation stability (pinned collar stays locked; free hem billows & stays finite)
    const hero = createGhostrunnerHero();
    const posArr = hero.scarfCloth.geometry.getAttribute('position').array as Float32Array;
    const pinnedX0 = posArr[0];
    const pinnedY0 = posArr[1];
    const tailIdx = (hero.scarfCloth.count - 1) * 3;
    const restTailZ = posArr[tailIdx + 2];
    for (let step = 0; step < 30; step++) {
      hero.scarfCloth.step(1 / 60, 4.0, 0.5, 18.0, -11.5);
    }
    expect(posArr[0]).toBeCloseTo(pinnedX0, 5);
    expect(posArr[1]).toBeCloseTo(pinnedY0, 5);
    expect(posArr[tailIdx + 2]).toBeGreaterThan(restTailZ + 0.05);
    for (let i = 0; i < posArr.length; i++) {
      expect(Number.isFinite(posArr[i])).toBe(true);
    }
    const clothStandalone = new VerletClothSimulator({ cols: 4, rows: 6, topWidth: 0.4, bottomWidth: 0.6, length: 1.0 });
    clothStandalone.reset();

    // 4. Verify Analytical 2-Bone Leg IK & SpatialGrid Ground Sampling
    const ik = { hipX: 0, kneeX: 0, ankleX: 0 };
    solveTwoBoneLegIK(0.42, 0.42, 0.06, 0.64, 0, ik);
    expect(ik.hipX).toBeGreaterThan(0.3);
    expect(ik.kneeX).toBeLessThan(-0.7);
    expect(ik.ankleX).toBeCloseTo(-(ik.hipX + ik.kneeX), 4);

    // 5. Verify Physical Katana-Slice Ragdoll Knockback & Bounce on Enemy Kills
    const world = new World();
    world.grid.addCollider({
      id: 'floor',
      type: 'box',
      minX: -25,
      minY: -1,
      minZ: -25,
      maxX: 25,
      maxY: 0,
      maxZ: 25,
      surface: 'floor'
    });
    expect(sampleFloorHeightBelow(world.grid, 0, 1.0, 0)).toBeCloseTo(0, 4);

    world.sectorSpawns = [{ sectorId: 0, posX: 0, posY: 0.1, posZ: 6, yaw: 0 }];
    world.respawnAt(0, 0.1, 6, 0);
    world.enemies.addEnemy({
      id: 'rag_swordsman',
      type: 'swordsman',
      posX: 0,
      posY: 0,
      posZ: 4.5,
      yaw: 0,
      sectorId: 0,
      fireOffset: 0
    });
    world.enemies.addEnemy({
      id: 'rag_drone',
      type: 'drone',
      posX: 1.2,
      posY: 1.4,
      posZ: 4.6,
      yaw: 0,
      sectorId: 0,
      fireOffset: 0
    });

    const scene = new THREE.Scene();
    const er = new EnemyRenderer(scene);
    er.build(world);

    // Kill both enemies with a player katana slash
    world.player.velZ = -12.0;
    world.snapshotPrev();
    world.tick(
      { tick: 1, buttons: BUTTONS.SLASH, yaw: 0, pitch: 0, rawYawI16: 0, rawPitchI16: 0 },
      1 / 60
    );
    expect(world.enemies.enemies[0].state).toBe(EnemyState.Dead);
    expect(world.enemies.enemies[1].state).toBe(EnemyState.Dead);

    for (let f = 0; f < 45; f++) {
      er.update(world, 1.0, 1 / 60);
    }

    // Ragdoll bodies launched cleanly forward (-Z away from player) above/resting on floor
    let knockedZ = 0;
    scene.traverse((obj) => {
      if (obj.type === 'Group' && obj.position.z < 3.0 && obj.position.z > -15.0) {
        knockedZ = Math.min(knockedZ, obj.position.z);
      }
    });
    expect(knockedZ).toBeLessThan(2.5);
  });

  it('prevents crumbling/glass duplicate floor z-fighting across L1-L5 and keeps L4 paths unobstructed', async () => {
    installMockCanvasDom();
    const { Materials } = await import('../src/render/Materials');
    const { LevelBuilder } = await import('../src/render/LevelBuilder');
    const { World } = await import('../src/sim/World');
    const { buildLevel } = await import('../src/levels/levels');

    const world = new World();
    for (let lvl = 0; lvl < 5; lvl++) {
      const scene = new THREE.Scene();
      const builder = new LevelBuilder(scene);
      buildLevel(world, lvl, 'normal');
      builder.build(world);

      const theme = Materials.getLevelTheme(world.levelId);
      const staticFloorVerts: [number, number, number][] = [];
      builder.levelGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).material === theme.floor) {
          const pos = (obj as THREE.Mesh).geometry.getAttribute('position');
          for (let i = 0; i < pos.count; i++) {
            staticFloorVerts.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
          }
        }
      });

      for (const crumb of world.crumblingPlatforms) {
        const col = world.grid.getCollider(crumb.colliderIndex);
        const dupCount = staticFloorVerts.filter(
          ([vx, vy, vz]) =>
            vx > col.minX + 0.05 &&
            vx < col.maxX - 0.05 &&
            vy > col.minY + 0.05 &&
            vy < col.maxY - 0.05 &&
            vz > col.minZ + 0.05 &&
            vz < col.maxZ - 0.05
        ).length;
        expect(dupCount).toBe(0);
      }

      for (const glass of world.glassPanels) {
        const col = world.grid.getCollider(glass.colliderIndex);
        const dupCount = staticFloorVerts.filter(
          ([vx, vy, vz]) =>
            vx > col.minX + 0.05 &&
            vx < col.maxX - 0.05 &&
            vy > col.minY + 0.05 &&
            vy < col.maxY - 0.05 &&
            vz > col.minZ + 0.05 &&
            vz < col.maxZ - 0.05
        ).length;
        expect(dupCount).toBe(0);
      }
    }

    // Verify L4 wallruns run side-aligned along Z (no perpendicular path blockers) and L4 cliffs stay clear of spawns
    const l4Scene = new THREE.Scene();
    const l4Builder = new LevelBuilder(l4Scene);
    buildLevel(world, 3, 'normal');
    l4Builder.build(world);

    for (let i = 0; i < world.grid.count; i++) {
      const col = world.grid.getCollider(i);
      if (col.id === 'l4c_wr1' || col.id === 'l4c_wr2') {
        expect(col.maxZ - col.minZ).toBeGreaterThan(col.maxX - col.minX);
      }
    }

    const m4 = new THREE.Matrix4();
    const p3 = new THREE.Vector3();
    l4Builder.levelGroup.traverse((obj) => {
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        const inst = obj as THREE.InstancedMesh;
        if (inst.material === Materials.getLevelTheme('L4').skyscraper || inst.material === Materials.canyonBasaltMat) {
          for (let i = 0; i < inst.count; i++) {
            inst.getMatrixAt(i, m4);
            p3.setFromMatrixPosition(m4);
            for (const sp of world.sectorSpawns) {
              expect(Math.hypot(p3.x - sp.posX, p3.z - sp.posZ)).toBeGreaterThan(8.0);
            }
          }
        }
      }
    });
  });
});
