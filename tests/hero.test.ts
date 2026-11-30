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

function countGroupTrisAndMeshes(obj: THREE.Object3D): { triangles: number; meshes: number } {
  let triangles = 0;
  let meshes = 0;
  obj.traverse((child) => {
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
  });
  return { triangles: Math.round(triangles), meshes };
}

describe('Hero, Ghost Silhouette & CyberKatana Geometry Detail', () => {
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('builds high-poly sculpted HeroRig, Ghost silhouette, and FPP CyberKatana within draw-call budgets', async () => {
    installMockCanvasDom();
    const { createGhostrunnerHero, createGhostSilhouetteGeo } = await import('../src/render/HeroModel');
    const { CyberKatana } = await import('../src/render/Katana');

    const hero = createGhostrunnerHero();
    const heroStats = countGroupTrisAndMeshes(hero.root);
    expect(heroStats.triangles).toBeGreaterThanOrEqual(6000);
    expect(heroStats.triangles).toBeLessThan(100000);
    expect(heroStats.meshes).toBeLessThanOrEqual(30);

    const ghostGeo = createGhostSilhouetteGeo();
    const ghostTris = ghostGeo.index ? ghostGeo.index.count / 3 : ghostGeo.getAttribute('position').count / 3;
    expect(ghostTris).toBeGreaterThanOrEqual(2000);
    expect(ghostTris).toBeLessThan(25000);

    const katana = new CyberKatana();
    const katanaStats = countGroupTrisAndMeshes(katana.group);
    expect(katanaStats.triangles).toBeGreaterThanOrEqual(2000);
    expect(katanaStats.meshes).toBeLessThanOrEqual(10);
  });

  it('builds distinct architectural textures, sky-tower archetypes, and tight draw calls across L1-L4', async () => {
    installMockCanvasDom();
    const { Materials } = await import('../src/render/Materials');
    const { LevelBuilder } = await import('../src/render/LevelBuilder');
    const { World } = await import('../src/sim/World');
    const { buildLevel } = await import('../src/levels/levels');

    const t1 = Materials.getLevelTheme('L1');
    const t2 = Materials.getLevelTheme('L2');
    const t3 = Materials.getLevelTheme('L3');
    const t4 = Materials.getLevelTheme('L4');

    // Every level must use distinct floor, wall, skyscraper, beacon & hologram visuals
    expect(new Set([t1.floor, t2.floor, t3.floor, t4.floor]).size).toBe(4);
    expect(new Set([t1.wall, t2.wall, t3.wall, t4.wall]).size).toBe(4);
    expect(new Set([t1.skyscraper, t2.skyscraper, t3.skyscraper, t4.skyscraper]).size).toBe(4);
    expect(new Set([t1.beaconColor, t2.beaconColor, t3.beaconColor, t4.beaconColor]).size).toBe(4);

    // Caching check: repeated calls return identical material instances with zero regeneration
    expect(Materials.getLevelTheme('L2')).toBe(t2);

    const scene = new THREE.Scene();
    const builder = new LevelBuilder(scene);
    const world = new World();

    const perLevelCounts: number[] = [];
    for (let lvl = 0; lvl < 4; lvl++) {
      buildLevel(world, lvl, 'normal');
      builder.build(world);
      const stats = countGroupTrisAndMeshes(builder.levelGroup);
      expect(stats.meshes).toBeLessThan(120); // Strictly well below Rule 01's 150 draw call budget!
      expect(stats.triangles).toBeGreaterThan(2500);
      perLevelCounts.push(stats.triangles);
    }

    // Diverse level geometry across all 4 levels
    expect(new Set(perLevelCounts).size).toBe(4);
  });
});
